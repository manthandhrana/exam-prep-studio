// Packs extension/ into public/exam-prep-extension.zip, which the website offers as a
// download (Settings → AI bridge). Runs before every build and dev start.
//
// The zipped copy only talks to the public website addresses: the built-in one, plus
//   APP_URL                         your own address(es), comma-separated
//   VERCEL_PROJECT_PRODUCTION_URL   set by Vercel during the build
//   RENDER_EXTERNAL_URL             set by Render
// Developer-only addresses (this PC) are removed from it.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'extension');
const outDir = path.join(root, 'public');
const out = path.join(outDir, 'exam-prep-extension.zip');
const FOLDER = 'exam-prep-extension';

// ---- manifest for the download
const manifest = JSON.parse(fs.readFileSync(path.join(src, 'manifest.json'), 'utf8'));
const origins = [process.env.APP_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.RENDER_EXTERNAL_URL]
  .flatMap((v) => String(v || '').split(','))
  .map((v) => v.trim())
  .filter(Boolean)
  .map((v) => {
    try {
      return new URL(/^https?:\/\//.test(v) ? v : `https://${v}`).origin;
    } catch {
      return null;
    }
  })
  .filter((o) => o && o.startsWith('https://'));
const isPublic = (m) => !/^https?:\/\/(localhost|127\.0\.0\.1)\b/.test(m);
for (const cs of manifest.content_scripts) {
  cs.matches = [...new Set([...cs.matches.filter(isPublic), ...origins.map((o) => `${o}/*`)])];
}
manifest.host_permissions = manifest.host_permissions.filter(isPublic);

// ---- files
const files = fs
  .readdirSync(src)
  .filter((f) => fs.statSync(path.join(src, f)).isFile() && !f.startsWith('.'))
  .map((f) => ({
    name: `${FOLDER}/${f}`,
    data: f === 'manifest.json' ? Buffer.from(JSON.stringify(manifest, null, 2) + '\n') : fs.readFileSync(path.join(src, f)),
  }));
files.push({
  name: `${FOLDER}/HOW-TO-INSTALL.txt`,
  data: Buffer.from(
    [
      'Exam Prep Studio – AI bridge: install once in Chrome (also works in Edge and Brave)',
      '',
      '1. Keep this folder somewhere safe, e.g. Documents\\exam-prep-extension. Chrome loads the extension from it.',
      '2. Open chrome://extensions in the address bar.',
      '3. Turn on "Developer mode" (top right).',
      '4. Click "Load unpacked" and choose this exam-prep-extension folder.',
      '5. Reload the Exam Prep Studio website. It shows "Connected".',
      '',
      'Log in to ChatGPT, DeepSeek, Claude or Gemini in the same Chrome once. The extension uses those logins;',
      'it never sees or sends your passwords, and no API key is needed.',
      '',
    ].join('\r\n')
  ),
});

// ---- minimal zip writer (deflate)
const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const crc32 = (buf) => {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
const now = new Date();
const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

const locals = [];
const centrals = [];
let offset = 0;
for (const f of files) {
  const name = Buffer.from(f.name, 'utf8');
  const packed = zlib.deflateRawSync(f.data, { level: 9 });
  const crc = crc32(f.data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4); // version needed
  local.writeUInt16LE(0x0800, 6); // UTF-8 names
  local.writeUInt16LE(8, 8); // deflate
  local.writeUInt16LE(dosTime, 10);
  local.writeUInt16LE(dosDate, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(packed.length, 18);
  local.writeUInt32LE(f.data.length, 22);
  local.writeUInt16LE(name.length, 26);
  locals.push(local, name, packed);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4); // made by
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(8, 10);
  central.writeUInt16LE(dosTime, 12);
  central.writeUInt16LE(dosDate, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(packed.length, 20);
  central.writeUInt32LE(f.data.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(offset, 42);
  centrals.push(central, name);
  offset += local.length + name.length + packed.length;
}
const centralSize = centrals.reduce((n, b) => n + b.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(centralSize, 12);
end.writeUInt32LE(offset, 16);

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(out, Buffer.concat([...locals, ...centrals, end]));
console.log(
  `Extension v${manifest.version} → public/exam-prep-extension.zip (${files.length} files) for ${manifest.content_scripts[0].matches.join(', ')}`
);
