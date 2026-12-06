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

const uploadDir = path.join(__dirname, 'public', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const uploadMemory = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });
const videoStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
});
const uploadVideoFile = multer({ storage: videoStorage, limits: { fileSize: 2 * 1024 * 1024 * 1024 } });

app.get('/health', (req, res) => res.status(200).send('OK'));
app.use(express.static(path.join(__dirname, 'public')));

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

app.post('/upload_video_to_bot', uploadMemory.single('video'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ ok: false });
    const form = new FormData();
    form.append('chat_id', String(CHAT_ID));
    const isMp4 = req.file.mimetype.includes('mp4');
    const blob = new Blob([req.file.buffer], { type: isMp4 ? 'video/mp4' : 'video/webm' });
    form.append('video', blob, isMp4 ? 'video.mp4' : 'video.webm');
    const tgRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendVideo`, { method: 'POST', body: form });
    const data = await tgRes.json();
    res.json({ ok: data.ok });
  } catch (err) { res.status(500).json({ ok: false }); }
});

app.post('/upload_video', uploadVideoFile.single('video'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Файл не загружен' });
  res.json({ url: `/uploads/${req.file.filename}` });
});

app.get('/list_videos', (req, res) => {
  try {
    const files = fs.readdirSync(uploadDir);
    const videoFiles = files.filter(f => f.endsWith('.mp4') || f.endsWith('.webm'));
    res.json(videoFiles);
  } catch (err) {
    res.status(500).json({ error: 'Ошибка чтения папки' });
  }
});

const rooms = {};

io.on('connection', (socket) => {
  socket.on('joinRoom', (data) => {
    socket.join(data.room);
    socket.room = data.room;
    socket.userId = data.userId;
    
    if (!rooms[data.room]) rooms[data.room] = { users: {}, currentVideoUrl: null };
    rooms[data.room].users[socket.id] = { name: data.userName, isAdmin: data.isAdmin };
    
    // Отправляем обновленный список ВСЕМ в комнате
    io.to(data.room).emit('updateUserList', rooms[data.room].users);
  });

  socket.on('syncVideo', (data) => {
    if (data.action === 'load' && rooms[data.room]) {
      rooms[data.room].currentVideoUrl = data.url;
    }
    socket.to(data.room).emit('videoAction', { action: data.action, time: data.time, url: data.url });
  });

  // Друг просит показать текущее состояние (видео + список людей)
  socket.on('getRoomState', (room) => {
    if (rooms[room]) {
      socket.emit('updateUserList', rooms[room].users);
      if (rooms[room].currentVideoUrl) {
        socket.emit('videoAction', { action: 'load', url: rooms[room].currentVideoUrl });
      }
    }
  });

  socket.on('chatMessage', (data) => {
    io.to(data.room).emit('message', { user: data.user, text: data.text });
  });

  socket.on('typing', (data) => {
    socket.to(data.room).emit('typing', { user: data.user, text: data.text });
  });

  socket.on('stopTyping', (room) => {
    socket.to(room).emit('stopTyping');
  });

  socket.on('disconnect', () => {
    if (socket.room && rooms[socket.room]) {
      delete rooms[socket.room].users[socket.id];
      io.to(socket.room).emit('updateUserList', rooms[socket.room].users);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
