const express = require('express');
const multer = require('multer');
const path = require('path');
const { supabaseAdmin, BUCKET_NAME, DOCUMENTS_TABLE } = require('../config/supabase');
const { authenticateUser } = require('../middleware/auth');

const router = express.Router();

const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
  },
});

function sanitizeFilename(filename) {
  const ext = path.extname(filename);
  const base = path.basename(filename, ext);
  const cleanBase = base.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'document';
  const cleanExt = ext.replace(/[^a-zA-Z0-9.]/g, '').slice(0, 15);
  return `${cleanBase}${cleanExt}`;
}

function canAccessDocument(req, doc) {
  return req.userRole === 'admin' || doc.user_id === req.user.id;
}

async function fetchScopedDocuments(req) {
  let query = supabaseAdmin
    .from(DOCUMENTS_TABLE)
    .select('*')
    .order('created_at', { ascending: false });

  if (req.userRole !== 'admin') {
    query = query.eq('user_id', req.user.id);
  }

  return query;
}

// List documents (user sees own documents, admin sees all)
router.get('/', authenticateUser, async (req, res) => {
  try {
    const { data, error } = await fetchScopedDocuments(req);

    if (error) {
      return res.status(500).json({ error: `Gagal mengambil data dokumen: ${error.message}` });
    }

    return res.json({
      role: req.userRole,
      documents: data || [],
    });
  } catch (err) {
    return res.status(500).json({ error: 'Terjadi kesalahan saat memuat daftar dokumen.' });
  }
});

// Data Virtualization endpoint: merge PostgreSQL metadata with real-time Supabase Storage object status
router.get('/virtualized', authenticateUser, async (req, res) => {
  try {
    const { data: dbDocs, error: dbError } = await fetchScopedDocuments(req);
    if (dbError) {
      return res.status(500).json({ error: `Gagal membaca tabel documents: ${dbError.message}` });
    }

    const documents = dbDocs || [];
    const ownerIds = [...new Set(documents.map((doc) => doc.user_id).filter(Boolean))];
    if (ownerIds.length === 0) {
      ownerIds.push(req.user.id);
    }

    const storageMap = new Map();
    const storageListResults = await Promise.all(
      ownerIds.map(async (ownerId) => {
        const { data: files, error: storageError } = await supabaseAdmin.storage
          .from(BUCKET_NAME)
          .list(ownerId, {
            limit: 1000,
            sortBy: { column: 'created_at', order: 'desc' },
          });

        if (storageError || !Array.isArray(files)) {
          return [];
        }

        return files
          .filter((item) => item.name && item.id)
          .map((item) => ({
            fullPath: `${ownerId}/${item.name}`,
            item,
          }));
      })
    );

    for (const group of storageListResults) {
      for (const entry of group) {
        storageMap.set(entry.fullPath, entry.item);
      }
    }

    let syncedCount = 0;
    let missingCount = 0;
    let totalDbBytes = 0;
    let totalStorageBytes = 0;

    const virtualizedDocuments = documents.map((doc) => {
      const storageObj = storageMap.get(doc.file_path);
      const existsInStorage = Boolean(storageObj);
      const storageSize = storageObj?.metadata?.size ?? null;
      const dbSize = Number(doc.file_size) || 0;

      totalDbBytes += dbSize;
      if (existsInStorage) {
        syncedCount += 1;
        totalStorageBytes += Number(storageSize) || 0;
      } else {
        missingCount += 1;
      }

      return {
        id: doc.id,
        title: doc.title,
        file_path: doc.file_path,
        mime_type: doc.mime_type,
        user_id: doc.user_id,
        owner_email: doc.owner_email,
        created_at: doc.created_at,
        db_file_size: dbSize,
        storage_bucket: BUCKET_NAME,
        storage_status: existsInStorage ? 'SYNCED' : 'MISSING_IN_STORAGE',
        storage_file_size: storageSize,
        storage_updated_at: storageObj?.updated_at || null,
        storage_last_accessed_at: storageObj?.last_accessed_at || null,
        size_match: existsInStorage && storageSize !== null ? Number(storageSize) === dbSize : false,
        virtualization_source: 'PostgreSQL (documents) + Supabase Storage (bucket: document)',
      };
    });

    return res.json({
      role: req.userRole,
      summary: {
        total_documents: virtualizedDocuments.length,
        synced_count: syncedCount,
        missing_count: missingCount,
        total_db_bytes: totalDbBytes,
        total_storage_bytes: totalStorageBytes,
        generated_at: new Date().toISOString(),
      },
      documents: virtualizedDocuments,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Gagal membangun tampilan data virtualization.' });
  }
});

// Upload file via multer (memoryStorage) directly to Supabase Storage bucket "document"
router.post('/upload', authenticateUser, upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'File wajib dipilih untuk diupload.' });
  }

  const title = (req.body.title || '').trim() || req.file.originalname;
  const safeName = sanitizeFilename(req.file.originalname);
  const filePath = `${req.user.id}/${Date.now()}-${safeName}`;

  try {
    const { error: uploadError } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .upload(filePath, req.file.buffer, {
        contentType: req.file.mimetype,
        upsert: false,
      });

    if (uploadError) {
      return res.status(500).json({ error: `Gagal upload ke Supabase Storage: ${uploadError.message}` });
    }

    const metadata = {
      title,
      file_path: filePath,
      file_size: req.file.size,
      mime_type: req.file.mimetype || 'application/octet-stream',
      user_id: req.user.id,
      owner_email: req.user.email,
    };

    const { data: insertedDoc, error: insertError } = await supabaseAdmin
      .from(DOCUMENTS_TABLE)
      .insert(metadata)
      .select()
      .single();

    if (insertError) {
      await supabaseAdmin.storage.from(BUCKET_NAME).remove([filePath]);
      return res.status(500).json({ error: `Gagal menyimpan metadata ke database: ${insertError.message}` });
    }

    return res.status(201).json({
      message: 'Dokumen berhasil diupload.',
      document: insertedDoc,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Terjadi kesalahan saat mengupload dokumen.' });
  }
});

// Generate temporary Signed URL for secure download/preview
router.get('/:id/download', authenticateUser, async (req, res) => {
  const { id } = req.params;

  try {
    const { data: doc, error: fetchError } = await supabaseAdmin
      .from(DOCUMENTS_TABLE)
      .select('*')
      .eq('id', id)
      .single();

    if (fetchError || !doc) {
      return res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
    }

    if (!canAccessDocument(req, doc)) {
      return res.status(403).json({ error: 'Anda tidak memiliki izin mengakses dokumen ini.' });
    }

    const expiresInSeconds = 60;
    const { data: signedData, error: signedError } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .createSignedUrl(doc.file_path, expiresInSeconds);

    if (signedError || !signedData?.signedUrl) {
      return res.status(500).json({
        error: `Gagal membuat Signed URL: ${signedError?.message || 'File tidak ditemukan di storage.'}`,
      });
    }

    return res.json({
      signedUrl: signedData.signedUrl,
      expiresIn: expiresInSeconds,
      title: doc.title,
      filePath: doc.file_path,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Terjadi kesalahan saat membuat Signed URL.' });
  }
});

// Delete document from both Supabase Storage and PostgreSQL
router.delete('/:id', authenticateUser, async (req, res) => {
  const { id } = req.params;

  try {
    const { data: doc, error: fetchError } = await supabaseAdmin
      .from(DOCUMENTS_TABLE)
      .select('*')
      .eq('id', id)
      .single();

    if (fetchError || !doc) {
      return res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
    }

    if (!canAccessDocument(req, doc)) {
      return res.status(403).json({ error: 'Anda tidak memiliki izin menghapus dokumen ini.' });
    }

    const { error: storageDeleteError } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .remove([doc.file_path]);

    if (storageDeleteError) {
      return res.status(500).json({
        error: `Gagal menghapus file dari Supabase Storage: ${storageDeleteError.message}`,
      });
    }

    const { error: dbDeleteError } = await supabaseAdmin
      .from(DOCUMENTS_TABLE)
      .delete()
      .eq('id', id);

    if (dbDeleteError) {
      return res.status(500).json({
        error: `File terhapus dari storage, tetapi gagal menghapus metadata: ${dbDeleteError.message}`,
      });
    }

    return res.json({ message: 'Dokumen berhasil dihapus.' });
  } catch (err) {
    return res.status(500).json({ error: 'Terjadi kesalahan saat menghapus dokumen.' });
  }
});

module.exports = router;
