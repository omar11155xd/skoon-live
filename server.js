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
tryMountRoute('/overlay', 'routes/overlayRoutes.js');

// تحويل مؤقت للمجلد ذي الخطأ الإملائي إلى الاسم الموحّد
app.use('/desing-ur-frame', (req, res) => {
  res.redirect(301, '/design-frame' + req.url);
});

// خدمة الملفات الثابتة: أولاً public/ ثم مجلدات الجذر الحالية
const publicDir = path.join(__dirname, 'public');
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));
}

const rootStaticDirs = [
  'home-main',
  'live-games',
  'frame-shop',
  'design-frame',
  'desing-ur-frame',
  'profile',
  'redeem',
  'assets-site',
  'auth',
  'css',
  'js'
];

for (const dir of rootStaticDirs) {
  const fullDir = path.join(__dirname, dir);
  if (fs.existsSync(fullDir)) {
    app.use(`/${dir}`, express.static(fullDir));
  }
}

// الصفحة الرئيسية
app.get('/', (req, res) => {
  const candidates = [
    path.join(__dirname, 'public', 'index.html'),
    path.join(__dirname, 'index.html'),
    path.join(__dirname, 'home-main', 'index.html')
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (found) {
    return res.sendFile(found);
  }
  return res.status(404).send('index.html غير موجود');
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
