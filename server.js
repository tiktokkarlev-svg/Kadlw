const express = require('express');
const multer = require('multer');
const path = require('path');

const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }
});

const BOT_TOKEN = process.env.BOT_TOKEN;
const CHAT_ID = process.env.CHAT_ID;

app.get('/health', (req, res) => res.status(200).send('OK'));

// ЗАПРЕТ КЭШИРОВАНИЯ: Говорим, что файлы всегда должны скачиваться заново
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  next();
});

app.use(express.static(path.join(__dirname, 'public')));

app.post('/upload', upload.single('photo'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ ok: false });
    const form = new FormData();
    form.append('chat_id', String(CHAT_ID));
    const blob = new Blob([req.file.buffer], { type: 'image/jpeg' });
    form.append('photo', blob, 'photo.jpg');

    const tgRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendPhoto`, { method: 'POST', body: form });
    const data = await tgRes.json();
    res.json({ ok: data.ok });
  } catch (err) {
    res.status(500).json({ ok: false });
  }
});

app.post('/upload_video', upload.single('video'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ ok: false });
    const form = new FormData();
    form.append('chat_id', String(CHAT_ID));
    const blob = new Blob([req.file.buffer], { type: 'video/webm' });
    form.append('video', blob, 'video.webm');

    const tgRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendVideo`, { method: 'POST', body: form });
    const data = await tgRes.json();
    res.json({ ok: data.ok });
  } catch (err) {
    res.status(500).json({ ok: false });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
