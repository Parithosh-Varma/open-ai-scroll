/*
 * extractor.js - core DOM extraction engine
 *
 * Turns a live chat page into a normalized conversation model:
 *   { platform, title, url, exportedAt, turns: [{ role, blocks: [...] }] }
 *
 * Blocks:
 *   { type: 'p',      text }
 *   { type: 'h',      text, level }
 *   { type: 'code',   lang, code }
 *   { type: 'table',  header[], rows[][] }
 *   { type: 'image',  src, alt }
 *   { type: 'list',   ordered, items[] }
 */
const AIScrollExtractor = (() => {
  function normalizeWhitespace(s) {
    return s.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  }

  /* Robust text extraction: innerText may be empty in jsdom/tests; fall back to textContent. */
  function textOf(el) {
    const t = el.innerText != null && el.innerText !== '' ? el.innerText : el.textContent;
    return normalizeWhitespace(t || '');
  }

  /* Convert inline nodes (text, strong, em, code, a, br) to markdown. */
  function inlineToMarkdown(node) {
    if (!node) return '';
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const t = node.tagName.toLowerCase();
    if (t === 'br') return '\n';
    const text = Array.from(node.childNodes).map(inlineToMarkdown).join('');
    if (t === 'strong' || t === 'b') return text ? `**${text}**` : '';
    if (t === 'em' || t === 'i') return text ? `*${text}*` : '';
    if (t === 'del' || t === 's') return text ? `~~${text}~~` : '';
    if (t === 'code') return text ? `\`${text}\`` : '';
    if (t === 'a') return text ? `[${text}](${node.getAttribute('href') || ''})` : '';
    if (t === 'sub') return text ? `~${text}~` : '';
    if (t === 'sup') return text ? `^${text}^` : '';
    return text;
  }

  function codeLang(el) {
    for (const cls of el.classList) {
      const m = /(?:lang|language)-([\w+#-]+)/i.exec(cls);
      if (m) return m[1];
    }
    const dataLang = el.getAttribute('data-language');
    if (dataLang) return dataLang;
    return '';
  }

  /* Extract a <pre> or <code> element into a code block. */
  function preToCode(el) {
    const codeEl = el.querySelector('code') || el;
    let lang = codeLang(el) || codeLang(codeEl);
    let code = codeEl.innerText || codeEl.textContent || '';
    // Trim a single trailing newline only.
    code = code.replace(/\n$/, '');
    // If a table was rendered (e.g. markdown tables inside code), keep raw text.
    return { type: 'code', lang, code };
  }

  function tableToBlocks(el) {
    const rows = Array.from(el.querySelectorAll('tr'));
    if (!rows.length) return [];
    const cells = (tr) => Array.from(tr.querySelectorAll('th,td')).map((c) => textOf(c));
    const header = cells(rows[0]);
    const body = rows.slice(1).map(cells).filter((r) => r.some((c) => c !== ''));
    if (!header.length && !body.length) return [];
    return [{ type: 'table', header, rows: body }];
  }

  function listToBlock(el) {
    const ordered = el.tagName.toLowerCase() === 'ol';
    const items = Array.from(el.children)
      .filter((li) => li.tagName.toLowerCase() === 'li')
      .map((li) => textOf(li));
    if (!items.length) return null;
    return { type: 'list', ordered, items };
  }

  function headingToBlock(el) {
    const level = parseInt(el.tagName.charAt(1), 10);
    const text = normalizeWhitespace(inlineToMarkdown(el));
    if (!text) return null;
    return { type: 'h', level, text };
  }

  function imageToBlock(el) {
    const src = el.getAttribute('src') || el.getAttribute('data-src') || '';
    const alt = el.getAttribute('alt') || '';
    if (!src) return null;
    // Skip tiny inline icons.
    const w = parseInt(el.getAttribute('width') || '0', 10);
    const h = parseInt(el.getAttribute('height') || '0', 10);
    if (w > 0 && w < 24 && h > 0 && h < 24) return null;
    return { type: 'image', src, alt };
  }

  function elementToBlocks(el) {
    const t = el.tagName.toLowerCase();
    if (t === 'pre') return [preToCode(el)];
    if (t === 'table') return tableToBlocks(el);
    if (t === 'ul' || t === 'ol') {
      const b = listToBlock(el);
      return b ? [b] : [];
    }
    if (/^h[1-6]$/.test(t)) {
      const b = headingToBlock(el);
      return b ? [b] : [];
    }
    if (t === 'p') {
      const text = normalizeWhitespace(inlineToMarkdown(el));
      return text ? [{ type: 'p', text }] : [];
    }
    if (t === 'img') {
      const b = imageToBlock(el);
      return b ? [b] : [];
    }
    if (t === 'br') return [];
    if (t === 'button' || t === 'svg' || t === 'script' || t === 'style' || t === 'nav' || t === 'aside') {
      return [];
    }
    if (t === 'code') {
      // Inline-ish code that has no block parent - keep as code block only if multiline.
      const txt = el.innerText || '';
      if (txt.includes('\n')) return [preToCode(el)];
      const text = normalizeWhitespace(inlineToMarkdown(el));
      return text ? [{ type: 'p', text }] : [];
    }
    return [];
  }

  /* Walk a turn container producing ordered blocks, de-duplicating nested content. */
  function turnToBlocks(root) {
    const blocks = [];
    // Handle pre inside figure/code wrappers.
    function walk(node) {
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const t = node.tagName.toLowerCase();
      // Avoid double-counting: if we handle an element as a block, skip its children.
      if (t === 'pre' || t === 'table' || t === 'ul' || t === 'ol' || /^h[1-6]$/.test(t) || t === 'img' || t === 'p') {
        blocks.push(...elementToBlocks(node));
        return;
      }
      const hasElementChild = Array.from(node.children || []).some(
        (c) => c.nodeType === Node.ELEMENT_NODE
      );
      if (!hasElementChild) {
        // Bare text inside a plain container (e.g. <div>answer</div>).
        const text = normalizeWhitespace(inlineToMarkdown(node));
        if (text) blocks.push({ type: 'p', text });
        return;
      }
      for (const child of node.childNodes) {
        if (child.nodeType === Node.ELEMENT_NODE) walk(child);
      }
    }
    walk(root);

    // Collapse runs of paragraph text between block elements into single paragraphs.
    const merged = [];
    let pending = [];
    const flush = () => {
      if (pending.length) {
        const text = pending.map((s) => normalizeWhitespace(s)).filter(Boolean).join('\n\n');
        if (text) merged.push({ type: 'p', text });
        pending = [];
      }
    };
    for (const b of blocks) {
      if (b.type === 'p') pending.push(b.text);
      else { flush(); merged.push(b); }
    }
    flush();
    return merged;
  }

  function detectLargestTurn(turn) {
    // Largest element matching role is the true turn container (some UIs nest).
    return turn;
  }

  function collect() {
    const platform = AIScrollPlatforms.detect();
    if (!platform) return { ok: false, error: `No adapter for ${AIScrollPlatforms.host()}` };

    const nodes = Array.from(document.querySelectorAll(platform.turnSelector));
    if (!nodes.length) {
      return { ok: false, error: `Found no chat turns on this page for ${platform.name}.` };
    }

    const seen = new Set();
    const turns = [];
    for (const node of nodes) {
      if (seen.has(node)) continue;
      seen.add(node);
      const role = platform.roleOf(node);
      const blocks = turnToBlocks(node);
      const text = blocks.filter((b) => b.type === 'p').map((b) => b.text).join(' ');
      if (!blocks.length && !text) continue;
      turns.push({ role, blocks, textPreview: text.slice(0, 120) });
    }

    // Fold consecutive turns of the same role (nested wrappers) - keep the richer one.
    const folded = [];
    for (const turn of turns) {
      const last = folded[folded.length - 1];
      if (last && last.role === turn.role && !last.textPreview) {
        folded[folded.length - 1] = turn;
      } else {
        folded.push(turn);
      }
    }

    const title = typeof platform.title === 'function' ? platform.title() : platform.name;

    return {
      ok: true,
      conversation: {
        platform: { id: platform.id, name: platform.name },
        title,
        url: location.href,
        exportedAt: new Date().toISOString(),
        turns: folded
      }
    };
  }

  return { collect };
})();
