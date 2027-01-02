// server.js
require('dotenv').config();
const path = require('path');
const fs = require('fs');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: true, credentials: true }
});

const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1);
app.set('io', io);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// فحص صحة الخدمة لـ Render
app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'skoon-live', timestamp: new Date().toISOString() });
});

// ربط الـ Routes الاختيارية بأمان (لو أحد الملفات غير مرفوع بعد لا يوقف السيرفر)
function tryMountRoute(mountPath, filePath) {
  const fullPath = path.join(__dirname, filePath);
  if (fs.existsSync(fullPath)) {
    const router = require(fullPath);
    app.use(mountPath, router);
    console.log(`Mounted ${mountPath} -> ${filePath}`);
  }
}

tryMountRoute('/api/auth', 'routes/authRoutes.js');
tryMountRoute('/api/admin', 'routes/adminRoutes.js');
tryMountRoute('/api/redeem', 'routes/redeemRoutes.js');
tryMountRoute('/api/streamer', 'routes/streamerRoutes.js');
tryMountRoute('/api/integrations', 'routes/integrationsRoutes.js');
tryMountRoute('/api/site-settings', 'routes/siteSettingsRoutes.js');
tryMountRoute('/overlay', 'routes/overlayRoutes.js');

// مساعد لاختيار أول ملف موجود
function sendFirstExisting(res, candidates, notFoundMsg = 'الصفحة غير موجودة') {
  const found = candidates.find((p) => fs.existsSync(p));
  if (found) return res.sendFile(found);
  return res.status(404).send(notFoundMsg);
}

// مسارات صفحات صريحة (تمنع 404 على الروابط المباشرة)
app.get(['/games', '/games/', '/games.html'], (req, res) => {
  return sendFirstExisting(res, [
    path.join(__dirname, 'live-games', 'games.html'),
    path.join(__dirname, 'live-games', 'index.html'),
    path.join(__dirname, 'public', 'games.html'),
    path.join(__dirname, 'games.html')
  ]);
});

app.get(['/discord-games', '/discord-games.html'], (req, res) => {
  return sendFirstExisting(res, [
    path.join(__dirname, 'live-games', 'discord-games.html'),
    path.join(__dirname, 'public', 'discord-games.html'),
    path.join(__dirname, 'discord-games.html')
  ]);
});

app.get(['/challenge', '/challenge.html'], (req, res) => {
  return sendFirstExisting(res, [
    path.join(__dirname, 'live-games', 'challenge.html'),
    path.join(__dirname, 'public', 'challenge.html'),
    path.join(__dirname, 'challenge.html')
  ]);
});

app.get(['/frames', '/frames.html', '/frame-shop', '/frame-shop/'], (req, res) => {
  return sendFirstExisting(res, [
    path.join(__dirname, 'frame-shop', 'frames.html'),
    path.join(__dirname, 'frame-shop', 'index.html'),
    path.join(__dirname, 'public', 'frames.html'),
    path.join(__dirname, 'frames.html')
  ]);
});

app.get(
  [
    '/design-ur-frame',
    '/design-ur-frame/',
    '/design-frame',
    '/design-frame/',
    '/desing-ur-frame',
    '/desing-ur-frame/'
  ],
  (req, res) => {
    return sendFirstExisting(res, [
      path.join(__dirname, 'design-ur-frame', 'index.html'),
      path.join(__dirname, 'design-ur-frame', 'design-frame.html'),
      path.join(__dirname, 'design-frame', 'index.html'),
      path.join(__dirname, 'design-frame', 'design-frame.html'),
      path.join(__dirname, 'desing-ur-frame', 'index.html'),
      path.join(__dirname, 'frame-shop', 'custom-design.html'),
      path.join(__dirname, 'frame-shop', 'design-frame.html'),
      path.join(__dirname, 'public', 'design-frame.html'),
      path.join(__dirname, 'design-frame.html')
    ]);
  }
);

app.get(['/pricing', '/pricing.html'], (req, res) => {
  return sendFirstExisting(res, [
    path.join(__dirname, 'public', 'pricing.html'),
    path.join(__dirname, 'pricing.html')
  ]);
});

app.get(['/redeem', '/redeem/', '/redeem.html'], (req, res) => {
  return sendFirstExisting(res, [
    path.join(__dirname, 'redeem', 'redeem.html'),
    path.join(__dirname, 'public', 'redeem.html'),
    path.join(__dirname, 'redeem.html')
  ]);
});

app.get(['/login', '/login.html'], (req, res) => {
  return sendFirstExisting(res, [
    path.join(__dirname, 'public', 'login.html'),
    path.join(__dirname, 'auth', 'login.html'),
    path.join(__dirname, 'login.html')
  ]);
});

app.get(['/admin', '/admin.html'], (req, res) => {
  return sendFirstExisting(res, [
    path.join(__dirname, 'public', 'admin.html'),
    path.join(__dirname, 'admin.html')
  ]);
});

// تحويل مؤقت لو فيه روابط قديمة تطلب /desing-ur-frame (بالغلط الإملائي)
app.use('/desing-ur-frame', (req, res, next) => {
  const actualDir = path.join(__dirname, 'desing-ur-frame');
  if (fs.existsSync(actualDir)) {
    return express.static(actualDir)(req, res, next);
  }
  return res.redirect(301, '/design-ur-frame' + req.url);
});

// ربط /assets بالمجلدات المحتملة (قبل static العام وقبل 404)
const assetMountDirs = [
  path.join(__dirname, 'assets'),
  path.join(__dirname, 'assets-site'),
  path.join(__dirname, 'public', 'assets'),
  path.join(__dirname, 'home-main', 'assets')
];
for (const dir of assetMountDirs) {
  if (fs.existsSync(dir)) {
    app.use('/assets', express.static(dir));
  }
}

// استدعاء تلقائي لكل المجلدات الفرعية في الجذر (ما عدا المجلدات الخلفية/النظامية)
const ignoredRootDirs = new Set([
  'node_modules',
  '.git',
  '.github',
  'routes',
  'middleware',
  'controllers',
  'models',
  'config',
  'scripts',
  'docs'
]);

const discoveredRootDirs = fs
  .readdirSync(__dirname, { withFileTypes: true })
  .filter(
    (entry) =>
      entry.isDirectory() &&
      !entry.name.startsWith('.') &&
      !ignoredRootDirs.has(entry.name)
  )
  .map((entry) => entry.name);

const preferredRootDirs = [
  'home-main',
  'live-games',
  'frame-shop',
  'design-ur-frame',
  'design-frame',
  'profile',
  'redeem',
  'assets-site',
  'auth',
  'css',
  'js'
];

const allRootDirs = [...new Set([...preferredRootDirs, ...discoveredRootDirs])];

for (const dir of allRootDirs) {
  const fullDir = path.join(__dirname, dir);
  if (fs.existsSync(fullDir)) {
    app.use(`/${dir}`, express.static(fullDir));
  }
}

// خدمة public/ وملفات الجذر (مع تعطيل index التلقائي حتى نتحكم بـ '/' بدقة)
const publicDir = path.join(__dirname, 'public');
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir, { index: false }));
}
app.use(express.static(__dirname, { index: false }));

// احتياط للروابط النسبية داخل المجلدات الفرعية (بدون كسر '/')
for (const dir of ['home-main', 'live-games', 'frame-shop', 'redeem', 'design-ur-frame', 'design-frame']) {
  const fullDir = path.join(__dirname, dir);
  if (fs.existsSync(fullDir)) {
    app.use(express.static(fullDir, { index: false }));
  }
}

// بحث تكراري محدود (مع منع Path Traversal)
function findFileRecursive(baseDir, targetName, depth = 0, maxDepth = 4) {
  if (depth > maxDepth || !fs.existsSync(baseDir)) return null;

  const entries = fs.readdirSync(baseDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const fullPath = path.join(baseDir, entry.name);
    if (entry.isFile() && entry.name === targetName) {
      return fullPath;
    }
    if (entry.isDirectory()) {
      const found = findFileRecursive(fullPath, targetName, depth + 1, maxDepth);
      if (found) return found;
    }
  }
  return null;
}

// fallback عام لأي ملف ثابت أو بيانات يُطلب من الجذر
app.get(/^\/[^?#]+\.(html|json|js|css|png|jpe?g|webp|svg|ico|woff2?)$/i, (req, res, next) => {
  const rawName = path.basename(req.path);
  const fileName = path.basename(rawName || '');
  if (!fileName || fileName !== rawName) return next();

  const searchDirs = [
    path.join(__dirname, 'live-games'),
    path.join(__dirname, 'assets'),
    path.join(__dirname, 'assets-site'),
    path.join(__dirname, 'home-main'),
    path.join(__dirname, 'public'),
    path.join(__dirname, 'redeem'),
    ...allRootDirs.map((d) => path.join(__dirname, d))
  ];

  const uniqueSearchDirs = [...new Set(searchDirs)];
  for (const dir of uniqueSearchDirs) {
    const found = findFileRecursive(dir, fileName);
    if (found && fs.statSync(found).isFile()) {
      return res.sendFile(found);
    }
  }
  return next();
});

// الصفحة الرئيسية
app.get('/', (req, res) => {
  return sendFirstExisting(
    res,
    [
      path.join(__dirname, 'index.html'),
      path.join(__dirname, 'home-main', 'index.html'),
      path.join(__dirname, 'public', 'index.html')
    ],
    'index.html غير موجود'
  );
});

// ربط Socket.IO للغرف المعزولة
io.on('connection', (socket) => {
  socket.on('join-room', (roomId) => {
    if (typeof roomId === 'string' && roomId.trim()) {
      socket.join(roomId.trim());
    }
  });

  socket.on('room-event', ({ roomId, event, payload } = {}) => {
    if (typeof roomId === 'string' && roomId.trim() && event) {
      io.to(roomId.trim()).emit(event, payload);
    }
  });
});

// معالجة 404 للمسارات غير الموجودة
app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ success: false, message: 'المسار غير موجود' });
  }
  return res.status(404).send('الصفحة غير موجودة');
});

server.listen(PORT, () => {
  console.log(`Skoon Live running on port ${PORT}`);
});
