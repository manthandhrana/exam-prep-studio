// Which AI chat sites to ask (one or several), language, and new chat vs. an
// existing chat link. Everything runs in your own Chrome through the AI bridge extension.
import { Globe, ClipboardCopy, Link2 } from 'lucide-react';
import { Segmented } from '@/components/ui/index.jsx';
import BridgePanel from '@/components/ai/BridgePanel.jsx';
import { useSettings, setSettings } from '@/lib/settings.js';
import { SITES, LANGUAGES, siteForUrl, SITE_BY_ID } from '@/lib/constants.js';

const ENGINES = [
  { id: 'browser', label: 'Auto (browser)', hint: 'Opens the AI sites in your Chrome (AI bridge extension), types the prompt and reads the answer.' },
  { id: 'manual', label: 'Manual copy-paste', hint: 'Copy the prompt yourself, paste the answer back.' },
];

export function SitePicker({ value, onChange, single }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {SITES.map((s) => {
        const on = value.includes(s.id);
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => {
              if (single) return onChange([s.id]);
              const next = on ? value.filter((x) => x !== s.id) : [...value, s.id];
              if (next.length) onChange(next);
            }}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
              on ? 'border-transparent text-white shadow-sm' : 'border-slate-300 bg-white text-slate-600 hover:border-slate-400'
            }`}
            style={on ? { background: s.color } : undefined}
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: on ? '#fff' : s.color }} />
            {s.label}
          </button>
        );
      })}
    </div>
  );
}

export default function EngineBar({ showLanguage = true, showChat = true, showJudge = false, chatUrl = '', onChatUrl }) {
  const s = useSettings();
  const linkSite = chatUrl ? siteForUrl(chatUrl) : null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-2">
          {s.engine === 'browser' ? <Globe size={15} className="text-slate-400" /> : <ClipboardCopy size={15} className="text-slate-400" />}
          <Segmented size="sm" value={s.engine} onChange={(engine) => setSettings({ engine })} options={ENGINES} />
        </div>
        {showLanguage && (
          <Segmented size="sm" value={s.language} onChange={(language) => setSettings({ language })} options={LANGUAGES.map((l) => ({ id: l.id, label: l.label }))} />
        )}
      </div>

      <div>
        <div className="mb-1 text-xs font-semibold text-slate-500">
          Ask these AIs {s.sites.length > 1 && <span className="font-normal">— all answers are compared and merged into one final result</span>}
        </div>
        <SitePicker value={s.sites} onChange={(sites) => setSettings({ sites })} />
      </div>

      {showJudge && s.sites.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-500">Final review by:</span>
          <Segmented
            size="sm"
            value={s.judge || ''}
            onChange={(judge) => setSettings({ judge })}
            options={[{ id: '', label: 'No AI (auto merge)' }, ...SITES.map((x) => ({ id: x.id, label: x.label }))]}
          />
        </div>
      )}

      {s.engine === 'browser' && (
        <>
          <BridgePanel />
          {showChat && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Link2 size={14} className="text-slate-400" />
              <input
                className="input max-w-md py-1 text-xs"
                placeholder="Optional: paste an existing chat link to continue there (else a new chat opens)"
                value={chatUrl}
                onChange={(e) => onChatUrl?.(e.target.value.trim())}
              />
              {chatUrl && (
                <span className={linkSite ? 'text-emerald-700' : 'text-red-600'}>
                  {linkSite ? `${SITE_BY_ID[linkSite].label} chat — used for ${SITE_BY_ID[linkSite].label}` : 'Not a supported AI chat link'}
                </span>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
