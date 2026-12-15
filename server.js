require('dotenv').config();

const express = require('express');
const multer = require('multer');
const path = require('path');

const { isSupabaseConfigured } = require('./src/config/supabase');
const authRoutes = require('./src/routes/auth');
const documentRoutes = require('./src/routes/documents');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'cloud-document-manager',
    supabaseConfigured: isSupabaseConfigured(),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/documents', documentRoutes);

// Fallback for non-API routes to serve frontend
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Global error handler (including Multer upload errors)
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'Ukuran file maksimal adalah 20 MB.' });
    }
    return res.status(400).json({ error: `Upload error: ${err.message}` });
  }

  if (err) {
    return res.status(500).json({ error: err.message || 'Terjadi kesalahan internal server.' });
  }

  return next();
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Cloud Document Manager berjalan di http://localhost:${PORT}`);
    if (!isSupabaseConfigured()) {
      console.warn(
        '[PERINGATAN] Kredensial Supabase di .env belum diisi. Endpoint /api/* membutuhkan SUPABASE_URL, SUPABASE_ANON_KEY, dan SUPABASE_SERVICE_ROLE_KEY.'
      );
    }
  });
}

module.exports = app;
