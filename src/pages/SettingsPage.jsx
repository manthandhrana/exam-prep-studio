import { useEffect } from 'react';
import { CircleCheck, CircleX, RefreshCw } from 'lucide-react';
import { useSettings, setSettings } from '@/lib/settings.js';
import { useStore, refreshServer } from '@/lib/store.js';
import { LANGUAGES, SITES } from '@/lib/constants.js';
import { Field, Segmented, Toggle, Alert } from '@/components/ui/index.jsx';
import { SitePicker } from '@/components/ai/EngineBar.jsx';
import BridgePanel from '@/components/ai/BridgePanel.jsx';

export default function SettingsPage() {
  const s = useSettings();
  const server = useStore((st) => st.server);
  useEffect(() => {
    refreshServer();
  }, [s.accessCode, s.cloudinaryUrl]);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="page-title">Settings</h1>

      <section className="card space-y-4 p-5">
        <h2 className="font-semibold text-slate-900">AI (no API keys — your own logged-in chat sites)</h2>
        <Field label="How prompts run">
          <Segmented
            value={s.engine}
            onChange={(engine) => setSettings({ engine })}
            options={[
              { id: 'browser', label: 'Automatic — Chrome remote debugging' },
              { id: 'manual', label: 'Manual copy-paste' },
            ]}
          />
        </Field>
        <Field label="Default AI sites" hint="Pick several to compare and merge their answers.">
          <SitePicker value={s.sites} onChange={(sites) => setSettings({ sites })} />
        </Field>
        <Field label="Final review by (multi-AI)">
          <select className="input w-auto" value={s.judge} onChange={(e) => setSettings({ judge: e.target.value })}>
            <option value="">No AI — automatic merge</option>
            {SITES.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Default language">
          <Segmented value={s.language} onChange={(language) => setSettings({ language })} options={LANGUAGES.map((l) => ({ id: l.id, label: l.label }))} />
        </Field>
        <BridgePanel />
        <Field
          label="Bridge URL (only for a hosted copy of the app)"
          hint="Leave empty when running on your PC. On Vercel/Render, run `npm run bridge` on your PC, set BRIDGE_ALLOW_ORIGINS there to your site URL, and enter http://localhost:8787 here."
        >
          <input className="input" placeholder="http://localhost:8787" value={s.bridgeUrl} onChange={(e) => setSettings({ bridgeUrl: e.target.value.trim() })} />
        </Field>
      </section>

      <section className="card space-y-4 p-5">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold text-slate-900">Storage & server</h2>
          <button className="btn btn-ghost btn-sm ml-auto" onClick={refreshServer}>
            <RefreshCw size={13} /> Recheck
          </button>
        </div>
        {server?.ok ? (
          <Alert tone="ok">
            <span className="flex items-center gap-1.5">
              <CircleCheck size={14} /> Server online · storage from .env: <b>{server.storage.mode}</b>
              {server.storage.dir && <code className="ml-1">{server.storage.dir}</code>}
              {server.storage.cloudName && <span> · cloud {server.storage.cloudName}</span>}
            </span>
            {server.storage.note && <div className="mt-1 text-amber-800">{server.storage.note}</div>}
          </Alert>
        ) : (
          <Alert tone="error">
            <span className="flex items-center gap-1.5">
              <CircleX size={14} /> Server not reachable {server?.error ? `— ${server.error}` : ''}
            </span>
          </Alert>
        )}
        <Toggle checked={s.autoSync} onChange={(autoSync) => setSettings({ autoSync })} label="Auto-save every item to server storage" hint="The browser always keeps its own copy too." />
        <Field label="Cloudinary URL override (optional)" hint="Normally set CLOUDINARY_URL + STORAGE=cloudinary in .env. Paste here only to use a different account from this browser. Stored in this browser.">
          <input className="input font-mono text-xs" placeholder="cloudinary://API_KEY:API_SECRET@CLOUD_NAME" value={s.cloudinaryUrl} onChange={(e) => setSettings({ cloudinaryUrl: e.target.value.trim() })} />
        </Field>
        {server?.accessCodeRequired && (
          <Field label="Access code" hint={server.accessCodeValid ? 'Correct.' : 'This server requires the APP_ACCESS_CODE from its .env.'}>
            <input className="input" type="password" value={s.accessCode} onChange={(e) => setSettings({ accessCode: e.target.value })} />
          </Field>
        )}
      </section>
    </div>
  );
}
