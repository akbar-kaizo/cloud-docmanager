const express = require('express');
const { supabaseAnon, supabaseAdmin } = require('../config/supabase');
const { authenticateUser, isAdminUser, requireSupabase } = require('../middleware/auth');

const router = express.Router();

router.post('/register', requireSupabase, async (req, res) => {
  const { email, password, fullName } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email dan password wajib diisi.' });
  }

  if (password.length < 6) {
    return res.status(400).json({ error: 'Password minimal 6 karakter.' });
  }

  try {
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: email.trim(),
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName ? fullName.trim() : '',
        role: 'user',
      },
    });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.status(201).json({
      message: 'Registrasi berhasil! Silakan login menggunakan email dan password Anda.',
      needsEmailConfirmation: false,
      user: data.user
        ? {
            id: data.user.id,
            email: data.user.email,
            role: isAdminUser(data.user) ? 'admin' : 'user',
          }
        : null,
      session: null,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Terjadi kesalahan saat registrasi.' });
  }
});

router.post('/login', requireSupabase, async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email dan password wajib diisi.' });
  }

  try {
    const { data, error } = await supabaseAnon.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error || !data.session) {
      return res.status(401).json({ error: error?.message || 'Email atau password salah.' });
    }

    return res.json({
      message: 'Login berhasil.',
      user: {
        id: data.user.id,
        email: data.user.email,
        fullName: data.user.user_metadata?.full_name || '',
        role: isAdminUser(data.user) ? 'admin' : 'user',
      },
      session: {
        access_token: data.session.access_token,
        expires_at: data.session.expires_at,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: 'Terjadi kesalahan saat login.' });
  }
});

router.post('/logout', requireSupabase, async (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (token) {
    try {
      await supabaseAdmin.auth.admin.signOut(token);
    } catch {
      // Token may already be expired; client still clears local session.
    }
  }

  return res.json({ message: 'Logout berhasil.' });
});

router.get('/me', authenticateUser, (req, res) => {
  return res.json({
    user: {
      id: req.user.id,
      email: req.user.email,
      fullName: req.user.user_metadata?.full_name || '',
      role: req.userRole,
    },
  });
});

module.exports = router;
