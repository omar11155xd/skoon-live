// routes/adminRoutes.js
const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const db = require('../database/db');
const { authenticateToken } = require('../middleware/authMiddleware');

// حماية صارمة: يتحقق من التوكن ثم يطابق الدور والنشاط من قاعدة البيانات مباشرة
function requireAdmin(req, res, next) {
  if (!req.user || !req.user.id) {
    return res.status(401).json({ success: false, message: 'تسجيل الدخول مطلوب' });
  }

  try {
    const freshUser = db
      .prepare('SELECT id, role, is_active FROM users WHERE id = ? LIMIT 1')
      .get(req.user.id);

    if (!freshUser || !freshUser.is_active) {
      return res.status(403).json({ success: false, message: 'الحساب غير نشط أو غير موجود' });
    }

    if (freshUser.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'صلاحيات الأدمن مطلوبة' });
    }

    req.user.role = freshUser.role;
    return next();
  } catch (err) {
    return res.status(500).json({ success: false, message: 'تعذر التحقق من الصلاحيات' });
  }
}

router.use(authenticateToken, requireAdmin);

function safeCount(sql, params = []) {
  try {
    const row = db.prepare(sql).get(...params);
    return Number(row?.cnt ?? row?.total ?? 0);
  } catch (_) {
    return 0;
  }
}

function tableExists(name) {
  try {
    const row = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ? LIMIT 1")
      .get(name);
    return Boolean(row);
  } catch (_) {
    return false;
  }
}

function ensureCodesTable() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS redeem_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      reward_type TEXT NOT NULL DEFAULT 'subscription',
      reward_value TEXT NOT NULL DEFAULT '30_days',
      max_uses INTEGER NOT NULL DEFAULT 1,
      used_count INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);
}

// 1. إحصائيات لوحة الإدارة (مطابقة لـ admin.html)
router.get('/stats', (req, res) => {
  try {
    const totalUsers = safeCount('SELECT COUNT(*) AS cnt FROM users');

    let activeCodes = 0;
    let usedCodes = 0;

    if (tableExists('redeem_codes')) {
      activeCodes = safeCount(
        'SELECT COUNT(*) AS cnt FROM redeem_codes WHERE is_active = 1 AND used_count < max_uses'
      );
      usedCodes = safeCount(
        'SELECT COALESCE(SUM(used_count), 0) AS cnt FROM redeem_codes'
      );
    }

    return res.json({
      success: true,
      stats: {
        totalUsers,
        activeCodes,
        usedCodes
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'تعذر جلب الإحصائيات' });
  }
});

// 2. عرض آخر المستخدمين
router.get('/users', (req, res) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const rows = db
      .prepare(`
        SELECT id, username, email, role, is_active, created_at
        FROM users
        ORDER BY id DESC
        LIMIT ?
      `)
      .all(limit);

    return res.json({ success: true, users: rows });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'تعذر جلب المستخدمين' });
  }
});

// 3. عرض الأكواد
router.get('/codes', (req, res) => {
  try {
    if (!tableExists('redeem_codes')) {
      return res.json({ success: true, codes: [] });
    }

    const codes = db
      .prepare(`
        SELECT id, code, reward_type, reward_value, max_uses, used_count, is_active, created_at
        FROM redeem_codes
        ORDER BY id DESC
        LIMIT 200
      `)
      .all();

    return res.json({ success: true, codes });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'تعذر جلب الأكواد' });
  }
});

// 4. إنشاء كود جديد (مخصص أو تلقائي)
router.post('/codes', (req, res) => {
  try {
    ensureCodesTable();

    const { customCode, reward_type, reward_value, max_uses } = req.body || {};
    const cleanRewardType = ['subscription', 'frame', 'coins'].includes(reward_type)
      ? reward_type
      : 'subscription';
    const cleanRewardValue = String(reward_value || '30_days').trim() || '30_days';
    const cleanMaxUses = Math.min(Math.max(Number(max_uses) || 1, 1), 100000);

    let code = String(customCode || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');

    if (!code) {
      code = `SKOON-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    }

    const existing = db.prepare('SELECT id FROM redeem_codes WHERE code = ? LIMIT 1').get(code);
    if (existing) {
      return res.status(409).json({ success: false, message: 'هذا الكود موجود مسبقاً' });
    }

    const info = db
      .prepare(`
        INSERT INTO redeem_codes (code, reward_type, reward_value, max_uses, used_count, is_active, created_by)
        VALUES (?, ?, ?, ?, 0, 1, ?)
      `)
      .run(code, cleanRewardType, cleanRewardValue, cleanMaxUses, req.user.id);

    const created = db
      .prepare(`
        SELECT id, code, reward_type, reward_value, max_uses, used_count, is_active, created_at
        FROM redeem_codes
        WHERE id = ?
      `)
      .get(info.lastInsertRowid);

    return res.status(201).json({ success: true, code: created });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'تعذر إنشاء الكود' });
  }
});

// 5. تفعيل أو تعطيل كود
router.patch('/codes/:id/toggle', (req, res) => {
  try {
    if (!tableExists('redeem_codes')) {
      return res.status(404).json({ success: false, message: 'جدول الأكواد غير موجود' });
    }

    const codeId = Number(req.params.id);
    if (!Number.isInteger(codeId) || codeId <= 0) {
      return res.status(400).json({ success: false, message: 'معرّف كود غير صالح' });
    }

    const row = db.prepare('SELECT id, is_active FROM redeem_codes WHERE id = ?').get(codeId);
    if (!row) {
      return res.status(404).json({ success: false, message: 'الكود غير موجود' });
    }

    const nextActive = row.is_active ? 0 : 1;
    db.prepare('UPDATE redeem_codes SET is_active = ? WHERE id = ?').run(nextActive, codeId);

    return res.json({ success: true, id: codeId, is_active: nextActive });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'تعذر تحديث حالة الكود' });
  }
});

// 6. حذف كود
router.delete('/codes/:id', (req, res) => {
  try {
    if (!tableExists('redeem_codes')) {
      return res.status(404).json({ success: false, message: 'جدول الأكواد غير موجود' });
    }

    const codeId = Number(req.params.id);
    if (!Number.isInteger(codeId) || codeId <= 0) {
      return res.status(400).json({ success: false, message: 'معرّف كود غير صالح' });
    }

    const result = db.prepare('DELETE FROM redeem_codes WHERE id = ?').run(codeId);
    if (!result.changes) {
      return res.status(404).json({ success: false, message: 'الكود غير موجود' });
    }

    return res.json({ success: true, deletedId: codeId });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'تعذر حذف الكود' });
  }
});

module.exports = router;
