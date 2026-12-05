const express = require('express');
const multer = require('multer');
const path = require('path');

const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 } // 20 MB
});

const BOT_TOKEN = process.env.BOT_TOKEN;
const CHAT_ID = process.env.CHAT_ID;
const RENDER_URL = process.env.RENDER_EXTERNAL_URL; // Автоматически на Render

// 1. Health-check (важно для keep-alive)
app.get('/health', (req, res) => res.status(200).send('OK'));

// 2. Раздача статики (Mini App)
app.use(express.static(path.join(__dirname, 'public')));

// 3. Приём фото и отправка в Telegram
app.post('/upload', upload.single('photo'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ ok: false, error: 'No file provided' });
    }

    // Проверка переменных окружения
    if (!BOT_TOKEN || !CHAT_ID) {
      console.error('Missing BOT_TOKEN or CHAT_ID');
      return res.status(500).json({ ok: false, error: 'Server misconfigured' });
    }

    const form = new FormData();
    form.append('chat_id', String(CHAT_ID));
    const blob = new Blob([req.file.buffer], {
      type: req.file.mimetype || 'image/jpeg'
    });
    form.append('photo', blob, 'photo.jpg');

    const tgRes = await fetch(
      `https://api.telegram.org/bot${BOT_TOKEN}/sendPhoto`,
      { method: 'POST', body: form }
    );
    const data = await tgRes.json();

    if (!data.ok) {
      console.error('Telegram API error:', data);
      return res.status(500).json({ ok: false, error: 'Telegram error', details: data });
    }

    console.log('Photo sent successfully');
    res.json({ ok: true });
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ ok: false, error: 'Internal server error' });
  }
});

// 4. Самопинг для предотвращения засыпания на Render Free
if (RENDER_URL) {
  const https = require('https');
  setInterval(() => {
    https.get(`${RENDER_URL}/health`, (res) => {
      console.log(`Keep-alive ping: ${res.statusCode}`);
    }).on('error', (err) => {
      console.error('Keep-alive ping failed:', err.message);
    });
  }, 10 * 60 * 1000); // Каждые 10 минут
  console.log('Keep-alive pinger started');
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
