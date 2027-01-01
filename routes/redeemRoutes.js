// routes/redeemRoutes.js
const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { authenticateToken } = require('../middleware/authMiddleware');

// استرداد كود من قِبل مستخدم مسجّل دخول
router.post('/', authenticateToken, (req, res) => {
  try {
    const rawCode = req.body && req.body.code;
    if (!rawCode || typeof rawCode !== 'string') {
      return res.status(400).json({ success: false, message: 'يرجى إدخال كود صحيح' });
    }

    const code = rawCode.trim().toUpperCase();
    const userId = req.user.id;

    const tx = db.transaction(() => {
      const row = db.prepare('SELECT * FROM redeem_codes WHERE code = ?').get(code);
      if (!row) {
        return { status: 404, body: { success: false, message: 'الكود غير موجود' } };
      }

      if (!row.is_active) {
        return { status: 400, body: { success: false, message: 'هذا الكود معطّل حالياً' } };
      }

      if (row.expires_at && new Date(row.expires_at) < new Date()) {
        return { status: 400, body: { success: false, message: 'انتهت صلاحية هذا الكود' } };
      }

      if (row.used_count >= row.max_uses) {
        return { status: 400, body: { success: false, message: 'تم استنفاد الحد الأقصى لاستخدام الكود' } };
      }

      const alreadyUsed = db
        .prepare('SELECT id FROM redeem_redemptions WHERE code_id = ? AND user_id = ?')
        .get(row.id, userId);

      if (alreadyUsed) {
        return { status: 409, body: { success: false, message: 'لقد استخدمت هذا الكود مسبقاً' } };
      }

      db.prepare('INSERT INTO redeem_redemptions (code_id, user_id) VALUES (?, ?)').run(row.id, userId);
      db.prepare('UPDATE redeem_codes SET used_count = used_count + 1 WHERE id = ?').run(row.id);

      return {
        status: 200,
        body: {
          success: true,
          message: 'تم تفعيل الكود بنجاح',
          reward: {
            type: row.reward_type,
            value: row.reward_value
          }
        }
      };
    });

    const result = tx();
    return res.status(result.status).json(result.body);
  } catch (err) {
    return res.status(500).json({ success: false, message: 'تعذر التحقق من الكود' });
  }
});

module.exports = router;
