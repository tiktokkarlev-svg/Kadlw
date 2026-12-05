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
const RENDER_URL = process.env.RENDER_EXTERNAL_URL;

app.get('/health', (req, res) => res.status(200).send('OK'));
app.use(express.static(path.join(__dirname, 'public')));

app.post('/upload', upload.single('photo'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ ok: false, error: 'No file provided' });
    if (!BOT_TOKEN || !CHAT_ID) return res.status(500).json({ ok: false, error: 'Server misconfigured' });

    const form = new FormData();
    form.append('chat_id', String(CHAT_ID));
    const blob = new Blob([req.file.buffer], { type: req.file.mimetype || 'image/jpeg' });
    form.append('photo', blob, 'photo.jpg');

    let attempts = 0;
    const maxAttempts = 3;
    let success = false;
    let lastError = null;

    // Пытаемся отправить до 3 раз (защита от тайм-аутов)
    while (attempts < maxAttempts && !success) {
      try {
        attempts++;
        const tgRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendPhoto`, {
          method: 'POST', 
          body: form 
        });
        const data = await tgRes.json();

        if (data.ok) {
          success = true;
          console.log('Photo sent successfully (attempt ' + attempts + ')');
        } else {
          // Если ошибка логическая (например, chat not found), нет смысла повторять
          console.error('Telegram API error:', data);
          return res.status(500).json({ ok: false, error: 'Telegram error', details: data });
        }
      } catch (err) {
        console.error(`Attempt ${attempts} failed:`, err.message);
        lastError = err;
        // Ждем 2 секунды перед следующей попыткой
        if (attempts < maxAttempts) await new Promise(r => setTimeout(r, 2000));
      }
    }

    if (success) {
      res.json({ ok: true });
    } else {
      res.status(500).json({ ok: false, error: 'Network timeout', details: lastError?.message });
    }
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ ok: false, error: 'Internal server error' });
  }
});

if (RENDER_URL) {
  const https = require('https');
  setInterval(() => {
    https.get(`${RENDER_URL}/health`, (res) => {}).on('error', () => {});
  }, 10 * 60 * 1000); 
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
