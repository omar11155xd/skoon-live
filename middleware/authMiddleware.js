// middleware/authMiddleware.js
const jwt = require('jsonwebtoken');
const db = require('../database/db');

const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_change_in_production';

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : null;

  if (!token) {
    return res.status(401).json({ success: false, message: 'مطلوب تسجيل الدخول أولاً' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = db
      .prepare('SELECT id, username, email, role, is_active FROM users WHERE id = ?')
      .get(decoded.id);

    if (!user || !user.is_active) {
      return res.status(401).json({ success: false, message: 'الحساب غير صالح أو معطّل' });
    }

    req.user = user;
    return next();
  } catch (err) {
    return res.status(403).json({ success: false, message: 'الجلسة منتهية أو غير صحيحة' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'هذه الصلاحية للأدمن فقط' });
  }
  return next();
}

module.exports = { authenticateToken, requireAdmin };
