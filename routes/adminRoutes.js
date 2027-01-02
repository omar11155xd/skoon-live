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

// 1. إحصائيات سريعة للوحة الإدارة
router.get('/stats', (req, res) => {
  try {
    const totalUsers = safeCount('SELECT COUNT(*) AS cnt FROM users');
    const activeUsers = safeCount('SELECT COUNT(*) AS cnt FROM users WHERE is_active = 1');
    const adminsCount = safeCount("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'");
    const activeSubscriptions = tableExists('subscriptions')
      ? safeCount(
          "SELECT COUNT(*) AS cnt FROM subscriptions WHERE status = 'active' AND (expires_at IS NULL OR datetime(expires_at) > datetime('now'))"
        )
      : 0;
    const unusedCodes = tableExists('redeem_codes')
      ? safeCount('SELECT COUNT(*) AS cnt FROM redeem_codes WHERE is_used = 0')
      : 0;

    return res.json({
      success: true,
      stats: {
        totalUsers,
        activeUsers,
        adminsCount,
        activeSubscriptions,
        unusedCodes
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'تعذر جلب الإحصائيات' });
  }
});

// 2. عرض المستخدمين (مع بحث اختياري)
router.get('/users', (req, res) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);

    let rows;
    if (q) {
      const like = `%${q}%`;
      rows = db
        .prepare(`
          SELECT id, username, email, role, is_active, created_at
          FROM users
          WHERE lower(username) LIKE ? OR lower(COALESCE(email, '')) LIKE ?
          ORDER BY id DESC
          LIMIT ?
        `)
        .all(like, like, limit);
    } else {
      rows = db
        .prepare(`
          SELECT id, username, email, role, is_active, created_at
          FROM users
          ORDER BY id DESC
          LIMIT ?
        `)
        .all(limit);
    }

    return res.json({ success: true, users: rows });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'تعذر جلب المستخدمين' });
  }
});

// 3. تعديل الدور أو حالة التفعيل لمستخدم
router.patch('/users/:id', (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ success: false, message: 'معرّف مستخدم غير صالح' });
    }

    const existing = db.prepare('SELECT id, role, is_active FROM users WHERE id = ?').get(userId);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'المستخدم غير موجود' });
    }

    const { role, is_active } = req.body || {};
    const nextRole = role === 'admin' || role === 'streamer' ? role : existing.role;
    const nextActive =
      typeof is_active === 'boolean'
        ? is_active ? 1 : 0
        : is_active === 0 || is_active === 1
          ? is_active
          : existing.is_active;

    // منع الأدمن من تعطيل نفسه أو سحب صلاحيته بالغلط
    if (userId === req.user.id && (nextActive === 0 || nextRole !== 'admin')) {
      return res.status(400).json({
        success: false,
        message: 'لا يمكنك تعطيل حسابك الحالي أو إزالة صلاحية الأدمن عنه'
      });
    }

    db.prepare('UPDATE users SET role = ?, is_active = ? WHERE id = ?').run(nextRole, nextActive, userId);

    return res.json({
      success: true,
      user: { id: userId, role: nextRole, is_active: nextActive }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'تعذر تحديث المستخدم' });
  }
});

// 4. تفعيل أو تمديد اشتراك مستخدم (بالأيام)
router.post('/users/:id/subscription', (req, res) => {
  try {
    if (!tableExists('subscriptions')) {
      return res.status(501).json({ success: false, message: 'جدول الاشتراكات غير مهيأ بعد' });
    }

    const userId = Number(req.params.id);
    const days = Number(req.body?.days);
    if (!Number.isInteger(userId) || userId <= 0 || !Number.isFinite(days) || days <= 0 || days > 3650) {
      return res.status(400).json({ success: false, message: 'بيانات الاشتراك غير صالحة' });
    }

    const user = db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'المستخدم غير موجود' });
    }

    const current = db
      .prepare(`
        SELECT id, expires_at FROM subscriptions
        WHERE user_id = ? AND status = 'active'
        ORDER BY id DESC LIMIT 1
      `)
      .get(userId);

    const nowMs = Date.now();
    const currentExpMs = current?.expires_at ? Date.parse(current.expires_at) : 0;
    const baseMs = currentExpMs > nowMs ? currentExpMs : nowMs;
    const nextExpiresAt = new Date(baseMs + days * 24 * 60 * 60 * 1000).toISOString();

    if (current) {
      db.prepare('UPDATE subscriptions SET expires_at = ?, status = ? WHERE id = ?')
        .run(nextExpiresAt, 'active', current.id);
    } else {
      db.prepare('INSERT INTO subscriptions (user_id, status, expires_at) VALUES (?, ?, ?)')
        .run(userId, 'active', nextExpiresAt);
    }

    return res.json({
      success: true,
      subscription: { user_id: userId, status: 'active', expires_at: nextExpiresAt }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'تعذر تحديث الاشتراك' });
  }
});

// 5. توليد أكواد استرداد جماعية
router.post('/redeem-codes', (req, res) => {
  try {
    if (!tableExists('redeem_codes')) {
      return res.status(501).json({ success: false, message: 'جدول الأكواد غير مهيأ بعد' });
    }

    const count = Math.min(Math.max(Number(req.body?.count) || 1, 1), 100);
    const days = Math.min(Math.max(Number(req.body?.days) || 30, 1), 3650);
    const prefix = String(req.body?.prefix || 'SKOON')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8) || 'SKOON';

    const insert = db.prepare(`
      INSERT INTO redeem_codes (code, duration_days, is_used, created_by)
      VALUES (?, ?, 0, ?)
    `);

    const generated = [];
    const tx = db.transaction(() => {
      for (let i = 0; i < count; i++) {
        const part = crypto.randomBytes(4).toString('hex').toUpperCase();
        const code = `${prefix}-${part}`;
        insert.run(code, days, req.user.id);
        generated.push(code);
      }
    });
    tx();

    return res.status(201).json({ success: true, days, codes: generated });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'تعذر إنشاء الأكواد' });
  }
});

module.exports = router;
