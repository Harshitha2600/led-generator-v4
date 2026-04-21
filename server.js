require('dotenv').config();
const express  = require('express');
const cors     = require('cors');
const path     = require('path');
const fs       = require('fs');
const crypto   = require('crypto');
const mongoose = require('mongoose');

const app = express();
const PORT = process.env.PORT || 3000;
const Board = require('./models/Board');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

function normalizeImageUrl(value) {
  const raw = String(value || '').trim().replace(/\\/g, '/');
  if (!raw) return '';
  if (/^(data:|https?:\/\/|\/)/i.test(raw)) return raw;

  const parts = raw.split('/').filter(Boolean);
  const uploadsIndex = parts.findIndex((part) => part.toLowerCase() === 'uploads');
  const relativeParts = uploadsIndex >= 0 ? parts.slice(uploadsIndex + 1) : parts;

  return `/uploads/${relativeParts.map(encodeURIComponent).join('/')}`;
}

function pickUploadExtension(fileName, contentType) {
  const fromName = path.extname(String(fileName || '')).toLowerCase();
  if (/^\.[a-z0-9]+$/.test(fromName)) return fromName;
  if (contentType === 'video/mp4') return '.mp4';
  if (contentType === 'video/webm') return '.webm';
  if (contentType === 'video/quicktime') return '.mov';
  if (contentType === 'image/png') return '.png';
  if (contentType === 'image/webp') return '.webp';
  if (contentType === 'image/gif') return '.gif';
  return '.jpg';
}

/* MongoDB */
console.log('Mongo URI:', process.env.MONGO_URI ? 'Loaded' : 'Missing');
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('✅ MongoDB connected'))
  .catch(err => console.log('❌ MongoDB connection failed:', err.message));

mongoose.connection.on('error', (err) => {
  console.log('❌ MongoDB runtime error:', err.message);
});

/* Middleware */
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(UPLOADS_DIR));

app.post('/api/uploads', (req, res) => {
  try {
    const kind = String(req.query.type || '').toLowerCase();
    const contentType = String(req.headers['content-type'] || 'application/octet-stream').toLowerCase();
    const originalName = String(req.headers['x-file-name'] || '');
    const allowedImage = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    const allowedVideo = ['video/mp4', 'video/webm', 'video/quicktime', 'application/octet-stream'];
    if (kind === 'image' && !allowedImage.includes(contentType)) {
      return res.status(400).json({ success: false, error: 'Unsupported image type.' });
    }
    if (kind === 'video' && !allowedVideo.includes(contentType)) {
      return res.status(400).json({ success: false, error: 'Unsupported video type.' });
    }

    const ext = pickUploadExtension(originalName, contentType);
    const fileName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
    const filePath = path.join(UPLOADS_DIR, fileName);
    const maxBytes = 2 * 1024 * 1024 * 1024;
    let received = 0;
    let failed = false;
    const out = fs.createWriteStream(filePath);

    req.on('data', (chunk) => {
      received += chunk.length;
      if (received > maxBytes) {
        failed = true;
        req.destroy();
        out.destroy();
      }
    });
    req.pipe(out);
    out.on('finish', () => {
      if (failed || !received) {
        fs.rm(filePath, { force: true }, () => {});
        if (!res.headersSent) res.status(400).json({ success: false, error: failed ? 'File exceeds 2GB limit.' : 'No file data received.' });
        return;
      }
      res.status(201).json({ success: true, fileName, url: `/uploads/${fileName}` });
    });
    out.on('error', (err) => {
      fs.rm(filePath, { force: true }, () => {});
      if (!res.headersSent) res.status(500).json({ success: false, error: err.message });
    });
    req.on('error', () => {
      fs.rm(filePath, { force: true }, () => {});
      if (!res.headersSent) res.status(400).json({ success: false, error: 'Upload interrupted.' });
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/* Routes */
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/boards', require('./routes/boards'));

app.get('/api/board', async (req, res) => {
  try {
    const querySlug = String(req.query.slug || '').trim();
    const board = querySlug
      ? await Board.findOne({ slug: querySlug }).lean()
      : await Board.findOne().sort({ updatedAt: -1 }).lean();
    if (!board) {
      return res.json({ lines: [], pitch: 10, ledOn: '#ff3b3b', ledOff: '#0f0f0f', anim: 'static', animSpeed: 4, boardW: 8, boardH: 4, slug: '' });
    }
    const lines = (board.textLines?.length ? board.textLines : board.lines || []).map((line) => ({ text: line.text, color: line.color }));
    const imageUrl = normalizeImageUrl(board.imageData);
    const videoUrl = normalizeImageUrl(board.videoData);
    return res.json({
      name: board.name,
      slug: board.slug,
      type: board.type || 'text',
      displayMode: board.displayMode || 'led',
      imageData: board.imageData || '',
      imageUrl,
      videoData: board.videoData || '',
      videoUrl,
      textLines: lines,
      lines,
      scrollDirection: board.scrollDirection || 'left',
      scrollSpeed: board.scrollSpeed || 5,
      scrollLoop: board.scrollLoop !== false,
      fontColor: board.fontColor || '#ffffff',
      ledArt: board.ledArt || {},
      pitch: board.pixelPitch,
      ledOn: board.ledOn,
      ledOff: board.ledOff,
      anim: board.animation,
      animSpeed: board.animationSpeed,
      width: board.width || board.widthFt,
      height: board.height || board.heightFt,
      boardW: board.width || board.widthFt,
      boardH: board.height || board.heightFt,
      updatedAt: board.updatedAt,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/board/:slug', async (req, res) => {
  try {
    const board = await Board.findOneAndUpdate(
      { slug: String(req.params.slug || '').trim() },
      { $inc: { views: 1 } },
      { new: true }
    ).lean();
    if (!board) return res.status(404).json({ success: false, error: 'Board not found' });

    const lines = (board.textLines?.length ? board.textLines : board.lines || []).map((line) => ({ text: line.text, color: line.color }));
    const imageUrl = normalizeImageUrl(board.imageData);
    const videoUrl = normalizeImageUrl(board.videoData);
    return res.json({
      success: true,
      board: {
        name: board.name,
        slug: board.slug,
        type: board.type || 'text',
        displayMode: board.displayMode || 'led',
        imageData: board.imageData || '',
        imageUrl,
        videoData: board.videoData || '',
        videoUrl,
        textLines: lines,
        lines,
        scrollDirection: board.scrollDirection || 'left',
        scrollSpeed: board.scrollSpeed || 5,
        scrollLoop: board.scrollLoop !== false,
        fontColor: board.fontColor || '#ffffff',
        ledArt: board.ledArt || {},
        pitch: board.pixelPitch,
        ledOn: board.ledOn,
        ledOff: board.ledOff,
        anim: board.animation,
        animSpeed: board.animationSpeed,
        width: board.width || board.widthFt,
        height: board.height || board.heightFt,
        boardW: board.width || board.widthFt,
        boardH: board.height || board.heightFt,
        updatedAt: board.updatedAt,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/* Admin/login routes */
app.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'editor.html'));
});

app.get('/editor', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'editor.html'));
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.get('/display', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'display.html'));
});

app.get('/board/:slug', async (req, res) => {
  try {
    const board = await Board.findOne({ slug: String(req.params.slug || '').trim() });
    if (!board) return res.status(404).send('Board not found');
    res.sendFile(path.join(__dirname, 'public', 'display.html'));
  } catch (err) {
    res.status(500).send(err.message);
  }
});

/* Static files */
app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`Login page  : http://localhost:${PORT}/login`);
});
