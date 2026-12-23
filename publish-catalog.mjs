import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.join(root, 'hosting-site');
const movies = JSON.parse(fs.readFileSync(path.join(root, 'data.json'), 'utf8'));
const posterOutput = path.join(siteDir, 'media', 'posters');
fs.mkdirSync(siteDir, { recursive: true });
fs.mkdirSync(posterOutput, { recursive: true });
fs.copyFileSync(path.join(root, 'index.html'), path.join(siteDir, 'index.html'));

const publicMovies = movies.map(movie => {
  let poster = null;
  if (movie.poster) {
    const filename = path.basename(movie.poster);
    const source = path.join(root, 'uploads', filename);
    if (fs.existsSync(source)) {
      fs.copyFileSync(source, path.join(posterOutput, filename));
      poster = filename;
    }
  }
  return {
    id: Number(movie.id),
    title: String(movie.title || ''),
    description: String(movie.description || ''),
    year: String(movie.year || ''),
    genre: String(movie.genre || ''),
    poster,
    videoUrl: movie.videoUrl || null
  };
});

fs.writeFileSync(path.join(siteDir, 'catalog.json'), `${JSON.stringify(publicMovies, null, 2)}\n`, 'utf8');
process.stdout.write(`Catálogo público preparado: ${publicMovies.length} película(s).\n`);
