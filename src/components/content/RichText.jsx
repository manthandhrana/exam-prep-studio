import { Fragment } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

// Supports **bold**, `code`, $inline math$ and $$display math$$, and \n line breaks.
const TOKEN = /(\$\$[^$]+\$\$|\$[^$\n]+\$|\*\*[^*]+\*\*|`[^`]+`)/g;

export function TeX({ tex, display = false }) {
  const html = katex.renderToString(String(tex || ''), { throwOnError: false, displayMode: display, strict: 'ignore' });
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

function renderLine(line) {
  return line.split(TOKEN).map((part, i) => {
    if (i % 2 === 0) return part;
    if (part.startsWith('$$')) return <TeX key={i} tex={part.slice(2, -2)} display />;
    if (part.startsWith('$')) return <TeX key={i} tex={part.slice(1, -1)} />;
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    return <code key={i}>{part.slice(1, -1)}</code>;
  });
}

export default function RichText({ text, className = '', as: Tag = 'span' }) {
  const lines = String(text ?? '').split('\n');
  return (
    <Tag className={`rt ${className}`}>
      {lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {renderLine(line)}
        </Fragment>
      ))}
    </Tag>
  );
}
