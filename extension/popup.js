const $ = (id) => document.getElementById(id);

function builtInSites() {
  return chrome.runtime
    .getManifest()
    .content_scripts.flatMap((c) => c.matches)
    .filter((m) => m.startsWith('https://'))
    .map((m) => m.replace(/\/\*$/, ''));
}

async function show() {
  const { status } = await chrome.storage.session.get('status');
  const { server, customSites = [] } = await chrome.storage.local.get(['server', 'customSites']);
  $('server').value = server || '';
  const el = $('status');
  if (status?.error) {
    el.className = 'st bad';
    el.textContent = status.error;
  } else {
    el.className = 'st ok';
    el.textContent = status?.busy ? `Working: ${status.busy} job(s) running.` : 'Ready. Nothing running right now.';
  }
  const list = $('sites');
  list.textContent = '';
  for (const s of [...builtInSites(), ...customSites]) {
    const li = document.createElement('li');
    li.textContent = s.replace(/^https:\/\//, '');
    list.append(li);
  }
}

$('saveCustom').addEventListener('click', async () => {
  let origin = '';
  try {
    const u = new URL($('custom').value.trim());
    if (u.protocol !== 'https:') throw new Error('The address must start with https://');
    origin = u.origin;
  } catch (e) {
    $('customMsg').textContent = e.message.includes('https') ? e.message : 'Not a valid web address.';
    return;
  }
  const { customSites = [] } = await chrome.storage.local.get('customSites');
  if (!customSites.includes(origin)) customSites.push(origin);
  await chrome.storage.local.set({ customSites });
  const r = await chrome.runtime.sendMessage('sites').catch((e) => ({ ok: false, error: e.message }));
  $('customMsg').textContent = r?.ok ? `Added. Reload ${origin} once.` : `Could not add: ${r?.error || 'unknown error'}`;
  $('custom').value = '';
  show();
});

$('save').addEventListener('click', async () => {
  const v = $('server').value.trim();
  if (v) await chrome.storage.local.set({ server: v });
  else await chrome.storage.local.remove('server');
  chrome.runtime.sendMessage('wake').catch(() => {});
  setTimeout(show, 1500);
});

show();
