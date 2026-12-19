const $ = (id) => document.getElementById(id);

async function show() {
  const { status } = await chrome.storage.session.get('status');
  const { server } = await chrome.storage.local.get('server');
  $('server').value = server || '';
  const el = $('status');
  if (status?.connected && Date.now() - status.at < 40_000) {
    el.className = 'st ok';
    el.textContent = `Connected to the app.${status.busy ? ` Running ${status.busy} job(s).` : ''}`;
  } else {
    el.className = 'st bad';
    el.textContent = status?.error || 'Not connected yet. Start the app on this PC (npm run dev).';
  }
}

$('save').addEventListener('click', async () => {
  const v = $('server').value.trim();
  if (v) await chrome.storage.local.set({ server: v });
  else await chrome.storage.local.remove('server');
  chrome.runtime.sendMessage('wake').catch(() => {});
  setTimeout(show, 1500);
});

chrome.runtime.sendMessage('wake').catch(() => {});
show();
