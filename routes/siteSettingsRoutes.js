// routes/siteSettingsRoutes.js
const express = require('express');
const fs = require('fs');
const path = require('path');
const { authenticateToken, requireAdmin } = require('../middleware/authMiddleware');

const router = express.Router();
const DATA_FILE = path.join(__dirname, '..', 'data', 'site-settings.json');
const FL_REGEX = /^FL-\d{5,15}$/i;

const DEFAULT_SETTINGS = {
  brandName: 'سكون لايف',
  siteOrigin: '',
  frameUrl: '/design-frame/',
  telegramUrl: 'https://t.me/',
  supportUrl: 'https://creators.sa/keyo27',
  termsUrl: '/terms.html',
  refundUrl: '/refund-policy.html',
  privacyUrl: '/privacy-policy.html',
  dataDeletionUrl: '/data-deletion.html',
  suggestUrl: '/suggest-ideas.html',
  tiktokHandle: '@skoon.live',
  tiktokUrl: 'https://www.tiktok.com/@skoon.live',
  whatsappDisplay: '0598908166',
  whatsappPhone: '966598908166',
  email: 'skoon.live@gmail.com',
  freelanceDoc: 'FL-775437223'
};

function readSettings() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) };
    }
  } catch (_) {}
  return { ...DEFAULT_SETTINGS };
}

function writeSettings(next) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(next, null, 2), 'utf8');
}

// قراءة الإعدادات (متاحة للجميع لتعبئة الفوتر والروابط)
router.get('/', (req, res) => {
  res.json({ ok: true, settings: readSettings() });
});

// حفظ وتعديل الإعدادات (محمي للأدمن فقط)
router.put('/', authenticateToken, requireAdmin, (req, res) => {
  const current = readSettings();
  const body = req.body || {};
  const freelanceDoc = String(body.freelanceDoc || current.freelanceDoc).trim().toUpperCase();

  if (!FL_REGEX.test(freelanceDoc)) {
    return res.status(400).json({
      ok: false,
      message: 'رقم وثيقة العمل الحر يجب أن يبدأ بـ FL- متبوعاً بأرقام (مثال: FL-701621249)'
    });
  }

  const rawFrameUrl = String(body.frameUrl ?? current.frameUrl).trim();
  const frameUrl = rawFrameUrl === '/design-frame/' ? '/design-ur-frame/' : rawFrameUrl;

  const next = {
    ...current,
    brandName: String(body.brandName ?? current.brandName).trim(),
    frameUrl,
    telegramUrl: String(body.telegramUrl ?? current.telegramUrl).trim(),
    supportUrl: String(body.supportUrl ?? current.supportUrl).trim(),
    termsUrl: String(body.termsUrl ?? current.termsUrl).trim(),
    refundUrl: String(body.refundUrl ?? current.refundUrl).trim(),
    privacyUrl: String(body.privacyUrl ?? current.privacyUrl).trim(),
    dataDeletionUrl: String(body.dataDeletionUrl ?? current.dataDeletionUrl).trim(),
    suggestUrl: String(body.suggestUrl ?? current.suggestUrl).trim(),
    tiktokHandle: String(body.tiktokHandle ?? current.tiktokHandle).trim(),
    tiktokUrl: String(body.tiktokUrl ?? current.tiktokUrl).trim(),
    whatsappDisplay: String(body.whatsappDisplay ?? current.whatsappDisplay).trim(),
    whatsappPhone: String(body.whatsappPhone ?? current.whatsappPhone).replace(/\D/g, ''),
    email: String(body.email ?? current.email).trim(),
    freelanceDoc
  };

  writeSettings(next);
  return res.json({ ok: true, settings: next });
});

module.exports = router;
