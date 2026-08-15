/*
 * renderers.js - conversation -> export format renderers (ES module)
 * Formats: markdown, json, txt, html
 */

const ROLE_LABEL = { user: 'User', assistant: 'Assistant', system: 'System', unknown: 'Unknown' };

function sanitizeFileName(name) {
  return name
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/[\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'conversation';
}

function toMarkdown(conversation) {
  const out = [];
  out.push(`# ${conversation.title}`);
  out.push('');
  out.push(`> ${conversation.platform.name} · exported ${new Date(conversation.exportedAt).toLocaleString()}`);
  out.push('');
  out.push('---');
  out.push('');
  for (const turn of conversation.turns) {
    out.push(`### ${ROLE_LABEL[turn.role] || turn.role}`);
    out.push('');
    for (const block of turn.blocks) {
      switch (block.type) {
        case 'p':
          out.push(block.text, '');
          break;
        case 'h':
          out.push(`${'#'.repeat(Math.min(6, block.level + 2))} ${block.text}`, '');
          break;
        case 'code':
          out.push(`\`\`\`${block.lang}`, block.code, '```', '');
          break;
        case 'table': {
          const esc = (c) => (c == null ? '' : String(c).replace(/\|/g, '\\|'));
          const head = block.header.map(esc);
          out.push(`| ${head.join(' | ')} |`);
          out.push(`| ${head.map(() => '---').join(' | ')} |`);
          for (const row of block.rows) out.push(`| ${row.map(esc).join(' | ')} |`);
          out.push('');
          break;
        }
        case 'list':
          block.items.forEach((item, i) => out.push(`${block.ordered ? `${i + 1}.` : '-'} ${item}`));
          out.push('');
          break;
        case 'image':
          out.push(`![${block.alt || 'image'}](${block.src})`, '');
          break;
      }
    }
    out.push('---', '');
  }
  return out.join('\n');
}

function toJSON(conversation) {
  return JSON.stringify(conversation, null, 2);
}

function toTXT(conversation) {
  const out = [];
  out.push(conversation.title.toUpperCase());
  out.push('');
  out.push(`${conversation.platform.name} · exported ${new Date(conversation.exportedAt).toLocaleString()}`);
  out.push('='.repeat(60));
  for (const turn of conversation.turns) {
    out.push(`[${ROLE_LABEL[turn.role] || turn.role}]`);
    for (const block of turn.blocks) {
      switch (block.type) {
        case 'p': out.push(block.text, ''); break;
        case 'h': out.push(block.text.toUpperCase(), ''); break;
        case 'code':
          out.push('```' + (block.lang || ''));
          out.push(block.code);
          out.push('```');
          out.push('');
          break;
        case 'table':
          out.push(block.header.join(' | '));
          out.push(block.header.map(() => '---').join(' | '));
          for (const row of block.rows) out.push(row.join(' | '));
          out.push('');
          break;
        case 'list':
          block.items.forEach((item, i) => out.push(`${block.ordered ? `${i + 1}.` : '-'} ${item}`));
          out.push('');
          break;
        case 'image': out.push(`[Image: ${block.alt || block.src}]`, ''); break;
      }
    }
    out.push('-' .repeat(60), '');
  }
  return out.join('\n');
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inlineHtml(text) {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>');
}

function blockToHtml(block) {
  switch (block.type) {
    case 'p': return `<p>${inlineHtml(block.text)}</p>`;
    case 'h': return `<h${Math.min(6, block.level + 2)}>${inlineHtml(block.text)}</h${Math.min(6, block.level + 2)}>`;
    case 'code': {
      const lang = escapeHtml(block.lang || '');
      return `<pre><code${lang ? ` class="language-${lang}"` : ''}>${escapeHtml(block.code)}</code></pre>`;
    }
    case 'table': {
      const rows = [block.header, ...block.rows].map((r, i) => {
        const tag = i === 0 ? 'th' : 'td';
        return `<tr>${r.map((c) => `<${tag}>${escapeHtml(c)}</${tag}>`).join('')}</tr>`;
      }).join('');
      return `<table><thead></thead><tbody>${rows}</tbody></table>`;
    }
    case 'list': {
      const tag = block.ordered ? 'ol' : 'ul';
      const items = block.items.map((i) => `<li>${inlineHtml(i)}</li>`).join('');
      return `<${tag}>${items}</${tag}>`;
    }
    case 'image': return `<p><img src="${escapeHtml(block.src)}" alt="${escapeHtml(block.alt || 'image')}" loading="lazy" /></p>`;
    default: return '';
  }
}

function toHTML(conversation) {
  const turnsHtml = conversation.turns.map((turn) => {
    const role = ROLE_LABEL[turn.role] || turn.role;
    return `<section class="turn turn-${escapeHtml(turn.role)}">
  <h2 class="role">${escapeHtml(role)}</h2>
  ${turn.blocks.map(blockToHtml).join('\n')}
</section>`;
  }).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(conversation.title)}</title>
<style>
  :root { color-scheme: light dark; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; max-width: 780px; margin: 0 auto; padding: 2rem 1.25rem; line-height: 1.6; }
  header { border-bottom: 1px solid #ddd; margin-bottom: 1.5rem; padding-bottom: 1rem; }
  h1 { margin: 0 0 .25rem; font-size: 1.6rem; }
  .meta { color: #666; font-size: .9rem; }
  .turn { margin-bottom: 1.5rem; }
  .turn-user .role { color: #1a73e8; }
  .turn-assistant .role { color: #188038; }
  .role { font-size: .95rem; text-transform: uppercase; letter-spacing: .04em; }
  pre { background: #f6f8fa; padding: 1rem; border-radius: 8px; overflow-x: auto; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .9em; }
  pre code { font-size: .85rem; }
  p > code { background: #f0f0f0; padding: .1em .35em; border-radius: 4px; }
  table { border-collapse: collapse; width: 100%; margin: .5rem 0; }
  th, td { border: 1px solid #ccc; padding: .4rem .6rem; text-align: left; }
  img { max-width: 100%; border-radius: 6px; }
</style>
</head>
<body>
<header>
  <h1>${escapeHtml(conversation.title)}</h1>
  <p class="meta">${escapeHtml(conversation.platform.name)} · exported ${new Date(conversation.exportedAt).toLocaleString()}</p>
</header>
${turnsHtml}
</body>
</html>`;
}

const RENDERERS = {
  markdown: { ext: 'md', mime: 'text/markdown', render: toMarkdown },
  json: { ext: 'json', mime: 'application/json', render: toJSON },
  txt: { ext: 'txt', mime: 'text/plain', render: toTXT },
  html: { ext: 'html', mime: 'text/html', render: toHTML }
};

export { toMarkdown, toJSON, toTXT, toHTML, RENDERERS, sanitizeFileName, ROLE_LABEL };
