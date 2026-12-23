import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);
const ADMIN_KEY = process.env.MOVIE_ADMIN_KEY;
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const DATA_FILE = path.join(__dirname, 'data.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_FILE_SIZE = 20 * 1024 * 1024 * 1024;

if (!ADMIN_KEY || ADMIN_KEY.length < 16 || ADMIN_KEY.startsWith('cambia-')) {
  console.error('Configura MOVIE_ADMIN_KEY (mínimo 16 caracteres) en server/.env antes de iniciar.');
  process.exit(1);
}
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, '[]\n');

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Key');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: '1mb' }));
app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/bienvenida.html', (_req, res) => res.sendFile(path.join(__dirname, 'bienvenida.html')));
app.get('/admin', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index (1).html')));
app.use('/assets', express.static(path.join(__dirname, 'assets')));
app.use(express.static(PUBLIC_DIR));

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, UPLOADS_DIR),
  filename: (_req, file, callback) => callback(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`)
});
const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE, files: 2 },
  fileFilter: (_req, file, callback) => {
    if (file.fieldname === 'video' && file.mimetype.startsWith('video/')) return callback(null, true);
    if (file.fieldname === 'poster' && file.mimetype.startsWith('image/')) return callback(null, true);
    callback(new Error(file.fieldname === 'video' ? 'Selecciona un archivo de video.' : 'La portada debe ser una imagen.'));
  }
});

function readMovies() {
  try {
    const movies = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return Array.isArray(movies) ? movies : [];
  } catch {
    throw new Error('No se pudo leer server/data.json.');
  }
}
function saveMovies(movies) {
  const temp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(movies, null, 2)}\n`);
  fs.renameSync(temp, DATA_FILE);
}
function requireAdmin(req, res, next) {
  if (req.get('X-Admin-Key') !== ADMIN_KEY) return res.status(401).json({ error: 'Clave de administrador incorrecta.' });
  next();
}
function findMovie(id) {
  return readMovies().find(movie => movie.id === id);
}
function removeFile(filename) {
  if (filename) fs.rmSync(path.join(UPLOADS_DIR, path.basename(filename)), { force: true });
}

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.get('/api/movies', (_req, res) => res.json(readMovies()));

app.get('/api/public-films/search', async (req, res) => {
  const words = String(req.query.q || '').normalize('NFKC').replace(/[^\p{L}\p{N}\s-]/gu, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 6);
  if (!words.length) return res.status(400).json({ error: 'Escribe un título para buscar.' });
  try {
    const url = new URL('https://archive.org/advancedsearch.php');
    url.searchParams.set('q', `mediatype:movies AND ${words.map(word => `title:${word}`).join(' AND ')}`);
    for (const field of ['identifier', 'title', 'description', 'year', 'creator', 'licenseurl', 'rights']) url.searchParams.append('fl[]', field);
    url.searchParams.set('rows', '12');
    url.searchParams.set('page', '1');
    url.searchParams.set('output', 'json');
    url.searchParams.append('sort[]', 'downloads desc');
    const response = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'VenecesMedia/1.0 (public catalog search)' } });
    if (!response.ok) throw new Error(`Internet Archive respondió ${response.status}.`);
    const data = await response.json();
    res.json({ total: data.response?.numFound || 0, items: data.response?.docs || [] });
  } catch (error) {
    res.status(502).json({ error: error.message || 'No se pudo consultar Internet Archive.' });
  }
});

app.get('/api/public-films/:identifier', async (req, res) => {
  const identifier = req.params.identifier;
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(identifier)) return res.status(400).json({ error: 'Identificador no válido.' });
  try {
    const response = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`Internet Archive respondió ${response.status}.`);
    const data = await response.json();
    if (data.error || !data.metadata) return res.status(404).json({ error: 'No se encontró ese registro.' });
    const extensions = new Set(['.mp4', '.m4v', '.webm', '.mov', '.ogv', '.avi', '.mkv']);
    const files = (data.files || []).filter(file => {
      const ext = path.extname(file.name || '').toLowerCase();
      return extensions.has(ext) && !file.name.startsWith('__') && file.source !== 'metadata';
    }).slice(0, 12).map(file => ({
      name: file.name,
      format: file.format || path.extname(file.name).slice(1).toUpperCase(),
      size: Number(file.size) || 0,
      downloadUrl: `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(file.name)}`
    }));
    res.json({
      identifier,
      title: data.metadata.title || identifier,
      creator: data.metadata.creator || '',
      year: data.metadata.year || '',
      licenseUrl: data.metadata.licenseurl || '',
      rights: data.metadata.rights || '',
      files
    });
  } catch (error) {
    res.status(502).json({ error: error.message || 'No se pudieron consultar los archivos.' });
  }
});

app.post('/api/movies', requireAdmin, upload.fields([{ name: 'video', maxCount: 1 }, { name: 'poster', maxCount: 1 }]), (req, res) => {
  const video = req.files?.video?.[0];
  const rawVideoUrl = String(req.body.videoUrl || '').trim();
  if (!video && !rawVideoUrl) return res.status(400).json({ error: 'Selecciona un archivo o pega un enlace directo al video.' });
  if (video && rawVideoUrl) {
    removeFile(video.filename);
    removeFile(req.files?.poster?.[0]?.filename);
    return res.status(400).json({ error: 'Elige un archivo o un enlace, no ambos.' });
  }
  let videoUrl = null;
  if (rawVideoUrl) {
    try {
      const parsed = new URL(rawVideoUrl);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password || !parsed.hostname) throw new Error();
      videoUrl = parsed.href;
    } catch {
      removeFile(req.files?.poster?.[0]?.filename);
      return res.status(400).json({ error: 'Pega un enlace HTTPS directo y válido al archivo de video.' });
    }
  }
  const poster = req.files?.poster?.[0];
  let linkedFilename = 'video';
  if (videoUrl) {
    try { linkedFilename = path.parse(path.basename(new URL(videoUrl).pathname)).name || linkedFilename; } catch {}
  }
  const movie = {
    id: Date.now(),
    title: String(req.body.title || (video ? path.parse(video.originalname).name : linkedFilename)).trim().slice(0, 120),
    description: String(req.body.description || '').trim().slice(0, 2000),
    year: String(req.body.year || '').slice(0, 4),
    genre: String(req.body.genre || 'Película').trim().slice(0, 60),
    filename: video?.filename || null,
    originalName: video?.originalname || linkedFilename,
    mimeType: video?.mimetype || null,
    size: video?.size || 0,
    videoUrl,
    poster: poster?.filename || null,
    createdAt: new Date().toISOString()
  };
  const movies = readMovies();
  movies.unshift(movie);
  saveMovies(movies);
  res.status(201).json(movie);
});

app.put('/api/movies/:id', requireAdmin, (req, res) => {
  const movies = readMovies();
  const movie = movies.find(item => String(item.id) === req.params.id);
  if (!movie) return res.status(404).json({ error: 'Película no encontrada.' });
  for (const field of ['title', 'description', 'year', 'genre']) {
    if (req.body[field] !== undefined) movie[field] = String(req.body[field]).trim().slice(0, field === 'description' ? 2000 : 120);
  }
  saveMovies(movies);
  res.json(movie);
});

app.delete('/api/movies/:id', requireAdmin, (req, res) => {
  const movies = readMovies();
  const index = movies.findIndex(item => String(item.id) === req.params.id);
  if (index < 0) return res.status(404).json({ error: 'Película no encontrada.' });
  const [movie] = movies.splice(index, 1);
  saveMovies(movies);
  removeFile(movie.filename);
  removeFile(movie.poster);
  res.sendStatus(204);
});

app.get('/api/movies/:id/download', (req, res) => {
  const movie = findMovie(Number(req.params.id));
  if (!movie) return res.status(404).send('Video no encontrado.');
  if (movie.videoUrl) return res.redirect(302, movie.videoUrl);
  const filePath = path.join(UPLOADS_DIR, path.basename(movie.filename));
  if (!fs.existsSync(filePath)) return res.status(404).send('El archivo de video no está disponible.');
  const safeName = path.basename(movie.originalName || `${movie.title}.mp4`).replace(/[\r\n"\\]/g, '_');
  res.download(filePath, safeName);
});

app.get('/api/movies/:id/stream', (req, res) => {
  const movie = findMovie(Number(req.params.id));
  if (!movie) return res.status(404).send('Video no encontrado.');
  if (movie.videoUrl) return res.redirect(302, movie.videoUrl);
  const filePath = path.join(UPLOADS_DIR, path.basename(movie.filename));
  if (!fs.existsSync(filePath)) return res.status(404).send('El archivo de video no está disponible.');
  const { size } = fs.statSync(filePath);
  const range = req.headers.range;
  res.setHeader('Content-Type', movie.mimeType || 'application/octet-stream');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'no-store');
  if (!range) {
    res.setHeader('Content-Length', size);
    return fs.createReadStream(filePath).pipe(res);
  }
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match) return res.status(416).set('Content-Range', `bytes */${size}`).end();
  let start = match[1] ? Number(match[1]) : null;
  let end = match[2] ? Number(match[2]) : null;
  if (start === null) {
    const suffix = end;
    if (!suffix || suffix < 1) return res.status(416).set('Content-Range', `bytes */${size}`).end();
    start = Math.max(size - suffix, 0);
    end = size - 1;
  } else if (end === null || end >= size) end = size - 1;
  if (start >= size || start > end) return res.status(416).set('Content-Range', `bytes */${size}`).end();
  res.status(206);
  res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
  res.setHeader('Content-Length', end - start + 1);
  fs.createReadStream(filePath, { start, end }).pipe(res);
});

app.get('/media/posters/:filename', (req, res) => {
  const filename = path.basename(req.params.filename);
  if (!/^[\w-]+\.(png|jpe?g|webp|gif)$/i.test(filename)) return res.sendStatus(404);
  res.sendFile(path.join(UPLOADS_DIR, filename), error => { if (error && !res.headersSent) res.sendStatus(404); });
});

app.use((error, _req, res, _next) => {
  const status = error instanceof multer.MulterError ? (error.code === 'LIMIT_FILE_SIZE' ? 413 : 400) : 400;
  res.status(status).json({ error: error.message || 'Error en la solicitud.' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Administrador: http://127.0.0.1:${PORT}`);
  console.log(`Servidor de medios listo en el puerto ${PORT}; accesible desde la red local.`);
});
