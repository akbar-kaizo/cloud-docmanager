const { supabaseAdmin, isSupabaseConfigured } = require('../config/supabase');

function getAdminEmails() {
  const raw = process.env.ADMIN_EMAILS || '';
  return raw
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

function isAdminUser(user) {
  if (!user) return false;
  const userMetaRole = user.user_metadata?.role;
  const appMetaRole = user.app_metadata?.role;
  if (userMetaRole === 'admin' || appMetaRole === 'admin') {
    return true;
  }
  const email = (user.email || '').toLowerCase();
  return getAdminEmails().includes(email);
}

function requireSupabase(req, res, next) {
  if (!isSupabaseConfigured() || !supabaseAdmin) {
    return res.status(503).json({
      error:
        'Supabase belum dikonfigurasi. Lengkapi SUPABASE_URL, SUPABASE_ANON_KEY, dan SUPABASE_SERVICE_ROLE_KEY di file .env.',
    });
  }
  return next();
}

async function authenticateUser(req, res, next) {
  if (!isSupabaseConfigured() || !supabaseAdmin) {
    return res.status(503).json({
      error:
        'Supabase belum dikonfigurasi. Lengkapi SUPABASE_URL, SUPABASE_ANON_KEY, dan SUPABASE_SERVICE_ROLE_KEY di file .env.',
    });
  }

  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token autentikasi tidak ditemukan.' });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Token autentikasi kosong.' });
  }

  try {
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data?.user) {
      return res.status(401).json({ error: 'Sesi tidak valid atau sudah kedaluwarsa.' });
    }

    req.user = data.user;
    req.accessToken = token;
    req.userRole = isAdminUser(data.user) ? 'admin' : 'user';
    return next();
  } catch (err) {
    return res.status(500).json({ error: 'Gagal memverifikasi token pengguna.' });
  }
}

module.exports = {
  isAdminUser,
  requireSupabase,
  authenticateUser,
};
