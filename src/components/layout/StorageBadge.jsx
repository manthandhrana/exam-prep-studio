import { HardDrive, Cloud, MonitorSmartphone, CloudOff } from 'lucide-react';
import { useStore, serverStorageOn } from '@/lib/store.js';
import { useSettings } from '@/lib/settings.js';

/** Where data is being saved: browser only / local disk / Cloudinary. */
export default function StorageBadge({ dark }) {
  const server = useStore((s) => s.server);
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
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
        dark ? 'bg-white/10 text-slate-200' : 'bg-slate-100 text-slate-600'
      }`}
    >
      <Icon size={12} /> {text}
    </span>
  );
}
