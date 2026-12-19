import { useEffect } from 'react';
import { X, LoaderCircle, Inbox } from 'lucide-react';

export function Segmented({ value, onChange, options, size = 'md' }) {
  return (
    <div className="inline-flex flex-wrap rounded-lg border border-slate-300 bg-slate-50 p-0.5">
      {options.map((o) => {
        const active = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            title={o.hint}
            onClick={() => onChange(o.id)}
            className={`rounded-md font-medium transition ${size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-3 py-1 text-sm'} ${
              active ? 'bg-white text-navy-800 shadow-sm ring-1 ring-slate-200' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 select-none">
      <span
        className={`mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition ${checked ? 'bg-navy-700' : 'bg-slate-300'}`}
        onClick={(e) => {
          e.preventDefault();
          onChange(!checked);
        }}
      >
        <span className={`h-4 w-4 rounded-full bg-white shadow transition ${checked ? 'translate-x-4' : ''}`} />
      </span>
      <span className="text-sm">
        <span className="font-medium text-slate-700">{label}</span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
    </label>
  );
}

export function Modal({ open, onClose, title, children, wide }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 pt-[8vh] backdrop-blur-[2px]" onMouseDown={onClose}>
      <div className={`card w-full ${wide ? 'max-w-4xl' : 'max-w-lg'} p-5`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Spinner({ size = 16, className = '' }) {
  return <LoaderCircle size={size} className={`animate-spin ${className}`} />;
}

export function Empty({ icon: I = Inbox, title, children, action }) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-3 rounded-full bg-slate-100 p-3 text-slate-400">
        <I size={24} />
      </div>
      <div className="font-semibold text-slate-800">{title}</div>
      {children && <div className="muted mt-1 max-w-md">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Alert({ tone = 'info', children, className = '' }) {
  const tones = {
    info: 'border-blue-200 bg-blue-50 text-blue-900',
    warn: 'border-amber-200 bg-amber-50 text-amber-900',
    error: 'border-red-200 bg-red-50 text-red-800',
    ok: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  };
  return <div className={`rounded-lg border px-3 py-2 text-sm ${tones[tone]} ${className}`}>{children}</div>;
}

export function Field({ label, hint, children }) {
  return (
    <div>
      {label && <label className="label">{label}</label>}
      {children}
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function TypeBadge({ type, small }) {
  return (
    <span
      className={`inline-flex items-center rounded-md font-semibold text-white ${small ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-xs'}`}
      style={{ background: type.color }}
    >
      {type.short}
    </span>
  );
}

export function DifficultyBadge({ d }) {
  const map = {
    easy: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    medium: 'bg-blue-50 text-blue-700 ring-blue-200',
    hard: 'bg-amber-50 text-amber-800 ring-amber-200',
    'very-hard': 'bg-red-50 text-red-700 ring-red-200',
  };
  return <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold capitalize ring-1 ${map[d] || map.medium}`}>{String(d).replace('-', ' ')}</span>;
}

export function copyText(text) {
  return navigator.clipboard.writeText(text);
}

export function downloadJSON(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
