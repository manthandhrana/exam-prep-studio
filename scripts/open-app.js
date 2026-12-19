// Part of `npm run dev` / `npm run app`: waits until the app is up, then asks the app
// server to open it in the debug Chrome. Going through the server keeps ONE Chrome
// connection (in CHROME_MODE=your that means a single "Allow" click per start).
const url = process.argv[2] || 'http://localhost:5173';
const api = `http://localhost:${process.env.PORT || 8787}`;

async function ok(u) {
  try {
    const r = await fetch(u, { signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch {
    return false;
  }
}

for (let i = 0; i < 120 && !((await ok(url)) && (await ok(`${api}/api/health`))); i++) await new Promise((r) => setTimeout(r, 500));

try {
  const res = await fetch(`${api}/api/bridge/launch`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-access-code': process.env.APP_ACCESS_CODE || '' },
    body: JSON.stringify({ urls: [url] }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || res.status);
  console.log(`App opened in Chrome -> ${url}`);
  if (data.kind === 'extension') {
    console.log('AI chats run in your own Chrome through the "Exam Prep Studio - AI bridge" extension (no "Allow remote debugging?" popup).');
    console.log('Not added yet? Study studio shows the one-time setup (chrome://extensions -> Developer mode -> Load unpacked -> the /extension folder).');
  } else {
    console.log('First time only: log in to ChatGPT / Claude / Gemini / DeepSeek / Copilot / Perplexity in this Chrome window.');
  }
} catch (e) {
  console.error(`Could not open Chrome automatically (${e.message}). Open ${url} yourself.`);
}
