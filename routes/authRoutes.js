// routes/authRoutes.js
const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const router = express.Router();
const db = require('../database/db');
const { authenticateToken } = require('../middleware/authMiddleware');

const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_change_in_production';
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const googleClient = GOOGLE_CLIENT_ID ? new OAuth2Client(GOOGLE_CLIENT_ID) : null;

function signToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, role: user.role },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

// 1. تسجيل الدخول (اسم المستخدم أو البريد + كلمة المرور)
router.post('/login', (req, res) => {
  try {
    const { identifier, username, email, password } = req.body || {};
    const loginKey = (identifier || username || email || '').trim();

    if (!loginKey || !password) {
      return res.status(400).json({ success: false, message: 'يرجى إدخال الحساب وكلمة المرور' });
    }

    const user = db.prepare(`
      SELECT id, username, email, password_hash, role, is_active
      FROM users
      WHERE lower(username) = lower(?) OR lower(email) = lower(?)
      LIMIT 1
    `).get(loginKey, loginKey);

    if (!user || !user.password_hash) {
      return res.status(401).json({ success: false, message: 'بيانات الدخول غير صحيحة' });
    }

    if (!user.is_active) {
      return res.status(403).json({ success: false, message: 'الحساب معطّل' });
    }

    const valid = bcrypt.compareSync(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ success: false, message: 'بيانات الدخول غير صحيحة' });
    }

    const token = signToken(user);
    const redirectTo = user.role === 'admin' ? '/admin.html' : '/profile/';

    return res.json({
      success: true,
      token,
      redirectTo,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'حدث خطأ أثناء تسجيل الدخول' });
  }
});

// 2. تسجيل حساب ستريمر جديد
router.post('/register', (req, res) => {
  try {
    const { username, email, password } = req.body || {};
    const cleanUsername = (username || '').trim();
    const cleanEmail = (email || '').trim().toLowerCase() || null;

    if (!cleanUsername || !password || password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'اسم المستخدم وكلمة المرور (6 أحرف على الأقل) مطلوبة'
      });
    }

    const exists = db.prepare(`
      SELECT id FROM users
      WHERE lower(username) = lower(?) OR (? IS NOT NULL AND lower(email) = lower(?))
      LIMIT 1
    `).get(cleanUsername, cleanEmail, cleanEmail);

    if (exists) {
      return res.status(409).json({ success: false, message: 'اسم المستخدم أو البريد مستخدم مسبقاً' });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const info = db.prepare(`
      INSERT INTO users (username, email, password_hash, role, is_active)
      VALUES (?, ?, ?, 'streamer', 1)
    `).run(cleanUsername, cleanEmail, passwordHash);

    const user = {
      id: info.lastInsertRowid,
      username: cleanUsername,
      email: cleanEmail,
      role: 'streamer'
    };

    return res.status(201).json({
      success: true,
      token: signToken(user),
      redirectTo: '/profile/',
      user
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'تعذر إنشاء الحساب' });
  }
});

// 3. تسجيل الدخول عبر Google OAuth
router.post('/google', async (req, res) => {
  try {
    if (!googleClient) {
      return res.status(503).json({ success: false, message: 'Google Sign-In غير مهيأ على الخادم' });
    }

    const { idToken } = req.body || {};
    if (!idToken) {
      return res.status(400).json({ success: false, message: 'رمز Google مطلوب' });
    }

    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: GOOGLE_CLIENT_ID
    });
    const payload = ticket.getPayload();
    const email = (payload && payload.email ? payload.email : '').trim().toLowerCase();

    if (!email) {
      return res.status(400).json({ success: false, message: 'تعذر قراءة البريد من Google' });
    }

    let user = db.prepare(`
      SELECT id, username, email, role, is_active
      FROM users WHERE lower(email) = lower(?) LIMIT 1
    `).get(email);

    if (!user) {
      const baseName = email.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 18) || 'user';
      const uniqueUsername = `${baseName}_${crypto.randomBytes(2).toString('hex')}`;
      const info = db.prepare(`
        INSERT INTO users (username, email, password_hash, role, is_active)
        VALUES (?, ?, NULL, 'streamer', 1)
      `).run(uniqueUsername, email);

      user = {
        id: info.lastInsertRowid,
        username: uniqueUsername,
        email,
        role: 'streamer',
        is_active: 1
      };
    }

    if (!user.is_active) {
      return res.status(403).json({ success: false, message: 'الحساب معطّل' });
    }

    const token = signToken(user);
    const redirectTo = user.role === 'admin' ? '/admin.html' : '/profile/';

    return res.json({
      success: true,
      token,
      redirectTo,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role
      }
    });
  } catch (err) {
    return res.status(401).json({ success: false, message: 'فشل التحقق من حساب Google' });
  }
});

// 4. فحص الجلسة الحالية
router.get('/me', authenticateToken, (req, res) => {
  return res.json({ success: true, user: req.user });
});

module.exports = router;
