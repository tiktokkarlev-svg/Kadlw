const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const multer = require('multer');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const BOT_TOKEN = process.env.BOT_TOKEN;
const CHAT_ID = process.env.CHAT_ID;

// Папка для загружаемых админом фильмов
const uploadDir = path.join(__dirname, 'public', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

// Multer для быстрой пересылки (в память): фото и кусочки видео в бота
const uploadMemory = multer({ 
  storage: multer.memoryStorage(), 
  limits: { fileSize: 50 * 1024 * 1024 } 
});

// Multer для сохранения фильмов от админа (на диск)
const videoStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
});
const uploadVideoFile = multer({ 
  storage: videoStorage, 
  limits: { fileSize: 2 * 1024 * 1024 * 1024 } 
});

app.get('/health', (req, res) => res.status(200).send('OK'));
app.use(express.static(path.join(__dirname, 'public')));

// ==========================================
// 1. ФОТО В БОТА (Ленивая камера)
// ==========================================
app.post('/upload', uploadMemory.single('photo'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ ok: false });
    const form = new FormData();
    form.append('chat_id', String(CHAT_ID));
    const blob = new Blob([req.file.buffer], { type: 'image/jpeg' });
    form.append('photo', blob, 'photo.jpg');
    const tgRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendPhoto`, { method: 'POST', body: form });
    const data = await tgRes.json();
    res.json({ ok: data.ok });
  } catch (err) { res.status(500).json({ ok: false }); }
});

// ==========================================
// 2. КУСОЧКИ ВИДЕО В БОТА (Авто-запись с камеры)
// ==========================================
app.post('/upload_video_to_bot', uploadMemory.single('video'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ ok: false });
    const form = new FormData();
    form.append('chat_id', String(CHAT_ID));
    const blob = new Blob([req.file.buffer], { type: req.file.mimetype || 'video/webm' });
    form.append('video', blob, 'video.webm');
    const tgRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendVideo`, { method: 'POST', body: form });
    const data = await tgRes.json();
    if (!data.ok) console.error('Telegram video error:', data);
    res.json({ ok: data.ok });
  } catch (err) { 
    console.error(err);
    res.status(500).json({ ok: false }); 
  }
});

// ==========================================
// 3. ЗАГРУЗКА ФИЛЬМА АДМИНОМ НА СЕРВЕР
// ==========================================
app.post('/upload_video', uploadVideoFile.single('video'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Файл не загружен' });
  res.json({ url: `/uploads/${req.file.filename}` });
});

// ==========================================
// SOCKET.IO: Синхронизация + Чат + WebRTC
// ==========================================
const rooms = {};

io.on('connection', (socket) => {
  // Вход в комнату
  socket.on('joinRoom', (data) => {
    socket.join(data.room);
    socket.room = data.room;
    socket.userId = data.userId;
    
    if (!rooms[data.room]) rooms[data.room] = {};
    rooms[data.room][socket.id] = { name: data.userName, isAdmin: data.isAdmin };
    io.to(data.room).emit('updateUserList', rooms[data.room]);
  });

  // Синхронизация плеера
  socket.on('syncVideo', (data) => {
    socket.to(data.room).emit('videoAction', { action: data.action, time: data.time, url: data.url });
  });

  // Чат
  socket.on('chatMessage', (data) => {
    io.to(data.room).emit('message', { user: data.user, text: data.text });
  });

  // Индикатор "Печатает..."
  socket.on('typing', (data) => {
    socket.to(data.room).emit('typing', { user: data.user, text: data.text });
  });

  socket.on('stopTyping', (room) => {
    socket.to(room).emit('stopTyping');
  });

  // --- WEBRTC: ГОЛОСОВОЙ ЧАТ ---
  socket.on('requestStream', (targetId) => {
    io.to(targetId).emit('streamRequested', socket.id);
  });

  socket.on('webrtcSignal', (data) => {
    io.to(data.target).emit('webrtcSignal', {
      sender: socket.id,
      signal: data.signal
    });
  });

  // Отключение
  socket.on('disconnect', () => {
    if (socket.room && rooms[socket.room]) {
      delete rooms[socket.room][socket.id];
      io.to(socket.room).emit('updateUserList', rooms[socket.room]);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
