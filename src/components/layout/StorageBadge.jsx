import { HardDrive, Cloud, MonitorSmartphone, CloudOff, RefreshCw } from 'lucide-react';
import { useStore, serverStorageOn, syncWithServer } from '@/lib/store.js';
import { useSettings } from '@/lib/settings.js';

/** Where data is being saved: browser only / local disk / Cloudinary. */
export default function StorageBadge({ dark }) {
  const server = useStore((s) => s.server);
  const syncAll = useStore((s) => s.syncAll);
  const settings = useSettings();
  let Icon = MonitorSmartphone;
  let text = 'This browser only';
  let title = 'Saved in this browser (IndexedDB).';
  if (serverStorageOn()) {
    const mode = settings.cloudinaryUrl ? 'cloudinary' : server?.storage?.mode;
    if (mode === 'cloudinary') {
      Icon = Cloud;
      text = 'Browser + Cloudinary';
      title = 'Every save is also uploaded to Cloudinary.';
    } else {
      Icon = HardDrive;
      text = 'Browser + server disk';
      title = `Every save is also written to ${server?.storage?.dir || 'the server data folder'}.`;
    }
  } else if (server && !server.ok) {
    Icon = CloudOff;
    text = 'Server offline';
    title = server.error;
  }
  const on = serverStorageOn();
  let note = '';
  if (on && syncAll?.state === 'syncing') note = 'syncing…';
  else if (on && syncAll?.state === 'error') {
    note = 'sync failed';
    title += ` Last sync failed: ${syncAll.message}`;
  } else if (on && syncAll?.state === 'done') title += ` Synced ${new Date(syncAll.at).toLocaleTimeString()}: ${syncAll.pulled} downloaded, ${syncAll.pushed} uploaded${syncAll.removed ? `, ${syncAll.removed} removed (deleted elsewhere)` : ''}. Click to sync now.`;
  return (
    <button
      type="button"
      title={title}
      disabled={!on || syncAll?.state === 'syncing'}
      onClick={() => syncWithServer()}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium disabled:cursor-default ${
        dark ? 'bg-white/10 text-slate-200' : 'bg-slate-100 text-slate-600'
      } ${on ? 'cursor-pointer hover:bg-white/20' : ''}`}
    >
      <Icon size={12} /> {text}
      {note && (
        <span className={`flex items-center gap-1 ${syncAll?.state === 'error' ? 'text-red-300' : 'opacity-75'}`}>
          · {syncAll?.state === 'syncing' && <RefreshCw size={10} className="animate-spin" />} {note}
        </span>
      )}
    </button>
  );
}
