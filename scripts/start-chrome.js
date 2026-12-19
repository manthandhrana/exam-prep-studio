// npm run chrome  → opens Chrome with remote debugging (port 9222) in a separate
// profile and opens the four AI chat sites so you can log in once.
import 'dotenv/config';
import { launchChrome, profileDir, DEBUG_PORT } from '@server/services/browser/chrome.js';
import { SITES } from '@server/services/browser/sites.js';

try {
  const r = await launchChrome(Object.values(SITES).map((s) => s.newChatUrl));
  console.log(r.alreadyRunning ? 'Chrome with remote debugging is already running.' : `Chrome started (${r.exe}).`);
  console.log(`Debug port: ${DEBUG_PORT}   Profile folder: ${profileDir()}`);
  console.log('Log in to ChatGPT, Claude, Gemini, DeepSeek, Copilot and Perplexity in that window once. Keep it open while you generate.');
} catch (e) {
  console.error('Could not start Chrome:', e.message);
  process.exit(1);
}
