// Standalone server: used for local dev (API only, Vite serves the UI) and for
// Render / any Node host (serves the built UI from dist/ as well).
import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import app from '@server/core/app.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); // project root
const dist = path.join(root, 'dist');

if (fs.existsSync(path.join(dist, 'index.html'))) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.use((req, res, next) => {
    // A missing file under /assets (old version after an update) is a real 404, not the page.
    if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/assets/')) return next();
    res.sendFile(path.join(dist, 'index.html'));
  });
}

const port = Number(process.env.PORT) || 8787;
app.listen(port, () => {
  console.log(`Exam Prep Studio API listening on http://localhost:${port}`);
});
