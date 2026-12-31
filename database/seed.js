// database/seed.js
require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('./db');

const adminUsername = (process.env.ADMIN_USER || 'keyo.27').trim();
const adminPassword = process.env.ADMIN_PASS;

if (!adminPassword) {
  console.error('يرجى تعيين ADMIN_PASS في متغيرات البيئة قبل تشغيل seed.');
  process.exit(1);
}

const existing = db.prepare('SELECT id, role FROM users WHERE username = ?').get(adminUsername);
const passwordHash = bcrypt.hashSync(adminPassword, 10);

if (!existing) {
  db.prepare(`
    INSERT INTO users (username, email, password_hash, role, is_active)
    VALUES (?, ?, ?, 'admin', 1)
  `).run(adminUsername, `${adminUsername}@skoon.local`, passwordHash);
  console.log(`تم إنشاء حساب الأدمن: ${adminUsername}`);
} else {
  db.prepare(`
    UPDATE users SET password_hash = ?, role = 'admin', is_active = 1 WHERE id = ?
  `).run(passwordHash, existing.id);
  console.log(`تم تحديث حساب الأدمن: ${adminUsername}`);
}
