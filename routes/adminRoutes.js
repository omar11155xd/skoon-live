// routes/adminRoutes.js
const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const db = require('../database/db');
const { authenticateToken, requireAdmin } = require('../middleware/authMiddleware');

// جميع المسارات التالية محمية للأدمن فقط
router.use(authenticateToken, requireAdmin);

// 1. إحصائيات سريعة للوحة الأدمن
router.get('/stats', (req, res) => {
  try {
    const totalUsers = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
    const activeCodes = db.prepare('SELECT COUNT(*) AS count FROM redeem_codes WHERE is_active = 1').get().count;
    const usedCodes = db.prepare('SELECT COALESCE(SUM(used_count), 0) AS count FROM redeem_codes').get().count;

    res.json({
      success: true,
      stats: { totalUsers, activeCodes, usedCodes }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'تعذر جلب الإحصائيات' });
  }
});

// 2. جلب قائمة المستخدمين
router.get('/users', (req, res) => {
  try {
    const users = db.prepare(`
      SELECT id, username, email, role, is_active, created_at
      FROM users
      ORDER BY id DESC
      LIMIT 100
    `).all();

    res.json({ success: true, users });
  } catch (err) {
    res.status(500).json({ success: false, message: 'تعذر جلب المستخدمين' });
  }
});

// 3. جلب جميع أكواد التفعيل
router.get('/codes', (req, res) => {
  try {
    const codes = db.prepare(`
      SELECT * FROM redeem_codes
      ORDER BY id DESC
    `).all();

    res.json({ success: true, codes });
  } catch (err) {
    res.status(500).json({ success: false, message: 'تعذر جلب الأكواد' });
  }
});

// 4. توليد كود تفعيل جديد (مخصص أو عشوائي)
router.post('/codes', (req, res) => {
  try {
    const {
      customCode,
      reward_type = 'subscription',
      reward_value = '30_days',
      max_uses = 1,
      expires_at = null
    } = req.body || {};

    const code = (customCode && String(customCode).trim().length > 0)
      ? String(customCode).trim().toUpperCase()
      : 'SKN-' + crypto.randomBytes(4).toString('hex').toUpperCase();

    db.prepare(`
      INSERT INTO redeem_codes (code, reward_type, reward_value, max_uses, created_by, expires_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(code, reward_type, reward_value, Number(max_uses) || 1, req.user.username || 'admin', expires_at || null);

    const created = db.prepare('SELECT * FROM redeem_codes WHERE code = ?').get(code);
    res.status(201).json({ success: true, code: created });
  } catch (err) {
    if (err.message && err.message.includes('UNIQUE')) {
      return res.status(409).json({ success: false, message: 'هذا الكود موجود مسبقاً' });
    }
    res.status(500).json({ success: false, message: 'تعذر إنشاء الكود' });
  }
});

// 5. تعطيل أو تفعيل كود
router.patch('/codes/:id/toggle', (req, res) => {
  try {
    const row = db.prepare('SELECT is_active FROM redeem_codes WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ success: false, message: 'الكود غير موجود' });

    const newStatus = row.is_active ? 0 : 1;
    db.prepare('UPDATE redeem_codes SET is_active = ? WHERE id = ?').run(newStatus, req.params.id);

    res.json({ success: true, is_active: newStatus });
  } catch (err) {
    res.status(500).json({ success: false, message: 'تعذر تحديث حالة الكود' });
  }
});

// 6. حذف كود نهائياً
router.delete('/codes/:id', (req, res) => {
  try {
    const result = db.prepare('DELETE FROM redeem_codes WHERE id = ?').run(req.params.id);
    if (result.changes === 0) {
      return res.status(404).json({ success: false, message: 'الكود غير موجود' });
    }
    res.json({ success: true, message: 'تم حذف الكود' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'تعذر حذف الكود' });
  }
});

module.exports = router;
