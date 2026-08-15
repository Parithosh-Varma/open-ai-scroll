/*
 * popup.js - main popup logic (ES module)
 */
const $ = (id) => document.getElementById(id);

const els = {
  platform: $('platform-label'),
  empty: $('empty-state'),
  toolbar: $('toolbar'),
  conversation: $('conversation'),
  btnScan: $('btn-scan'),
  filename: $('filename'),
  turnsInfo: $('turns-info'),
  turnList: $('turn-list'),
  format: $('format'),
  saveAs: $('save-as'),
  btnDownload: $('btn-download'),
  btnZip: $('btn-zip'),
  status: $('status')
};

let tabId = null;
let conversation = null;
let tabUrl = '';

const CONTENT_FILES = ['content/platforms.js', 'content/extractor.js', 'content/content.js'];

/* Content scripts only inject at page load, so tabs opened before the
 * extension was installed have no listener. Inject on demand (same isolated
 * world; the __AIScrollInjected guard makes re-injection a no-op). */
async function ensureContentScript(id) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId: id },
      files: CONTENT_FILES,
      world: 'ISOLATED'
    });
    return true;
  } catch {
    return false;
  }
}

function setStatus(text, kind) {
  els.status.textContent = text;
  els.status.className = 'status' + (kind ? ' ' + kind : '');
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function pingTab() {
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: 'AISCROLL_PING' });
    return res && res.ok ? res : null;
  } catch {
    return null;
  }
}

async function scanTab() {
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: 'AISCROLL_SCAN' });
    return res;
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
}

function renderTurns(conv) {
  els.turnList.textContent = '';
  conv.turns.forEach((turn, i) => {
    const li = document.createElement('li');
    li.className = 'turn open';

    const head = document.createElement('div');
    head.className = 'turn-head';

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = true;
    cb.dataset.index = i;

    const pill = document.createElement('span');
    pill.className = 'role-pill ' + (turn.role || 'unknown');
    pill.textContent = (turn.role || 'unknown').toUpperCase();

    const preview = document.createElement('span');
    preview.className = 'preview';
    preview.textContent = turn.textPreview || '…';

    head.append(cb, pill, preview);

    const body = document.createElement('div');
    body.className = 'turn-body';
    for (const block of turn.blocks || []) {
      if (block.type === 'p') {
        const p = document.createElement('p');
        p.textContent = block.text;
        body.appendChild(p);
      } else if (block.type === 'code') {
        const pre = document.createElement('pre');
        pre.textContent = block.lang ? `\`\`\`${block.lang}\n${block.code}\`\`\`` : block.code;
        body.appendChild(pre);
      } else if (block.type === 'table') {
        const p = document.createElement('p');
        p.textContent = `[table: ${block.header.join(' | ')}…]`;
        body.appendChild(p);
      } else if (block.type === 'list') {
        const p = document.createElement('p');
        p.textContent = `[${block.ordered ? 'ordered' : 'bullet'} list · ${block.items.length} items]`;
        body.appendChild(p);
      } else if (block.type === 'image') {
        const p = document.createElement('p');
        p.textContent = `[image: ${block.alt || block.src}]`;
        body.appendChild(p);
      }
    }

    head.addEventListener('click', (e) => {
      if (e.target !== cb) li.classList.toggle('open');
    });
    cb.addEventListener('change', updateSelection);

    li.append(head, body);
    els.turnList.appendChild(li);
  });
}

function selectedConversation() {
  const checked = Array.from(els.turnList.querySelectorAll('input[type=checkbox]:checked'))
    .map((cb) => Number(cb.dataset.index));
  return { ...conversation, turns: conversation.turns.filter((_, i) => checked.includes(i)) };
}

function updateSelection() {
  const sel = selectedConversation();
  const n = sel.turns.length;
  els.turnsInfo.textContent = `${n} of ${conversation.turns.length} turns selected`;
  els.btnDownload.disabled = n === 0;
  els.btnZip.disabled = n === 0;
}

async function handleScan() {
  setStatus('Scanning…');
  let res = await scanTab();
  if (!res || !res.ok) {
    // The tab may predate the extension (no content script): inject and retry.
    if (await ensureContentScript(tabId)) {
      await new Promise((r) => setTimeout(r, 150));
      res = await scanTab();
    }
  }
  const conv = res && res.ok ? res.conversation : null;
  if (!conv || !Array.isArray(conv.turns)) {
    setStatus(res && res.error ? res.error : 'Could not scan this page.', 'error');
    return;
  }
  conversation = conv;
  els.empty.hidden = true;
  els.toolbar.hidden = true;
  els.conversation.hidden = false;
  els.filename.value = conv.title || '';
  renderTurns(conversation);
  updateSelection();
  els.btnScan.textContent = 'Rescan';
  setStatus(`Scanned ${conversation.turns.length} turns from ${conversation.platform && conversation.platform.name || 'this page'}.`, 'ok');
}

async function download() {
  const item = { name: els.filename.value.trim(), format: els.format.value, conversation: selectedConversation() };
  setStatus('Downloading…');
  const res = await chrome.runtime.sendMessage({ type: 'AISCROLL_DOWNLOAD_SINGLE', item, saveAs: els.saveAs.checked });
  setStatus(res && res.ok ? 'Saved.' : (res && res.error) || 'Download failed.', res && res.ok ? 'ok' : 'error');
}

async function downloadZip() {
  const title = els.filename.value.trim() || conversation.title;
  const format = els.format.value;
  const turns = selectedConversation().turns;
  const items = turns.map((turn, i) => ({
    name: `${title} - ${turn.role || 'message'} ${i + 1}`,
    format,
    conversation: {
      platform: conversation.platform,
      title: `${title} — ${turn.role || 'message'} ${i + 1}`,
      url: conversation.url,
      exportedAt: conversation.exportedAt,
      turns: [turn]
    }
  }));
  setStatus(`Zipping ${items.length} files…`);
  const res = await chrome.runtime.sendMessage({ type: 'AISCROLL_DOWNLOAD_BATCH', items, folder: title, saveAs: els.saveAs.checked });
  setStatus(res && res.ok ? `Saved ZIP with ${res.count} files.` : (res && res.error) || 'ZIP failed.', res && res.ok ? 'ok' : 'error');
}

els.btnScan.addEventListener('click', handleScan);
els.btnDownload.addEventListener('click', download);
els.btnZip.addEventListener('click', downloadZip);

// Surface unexpected errors in the status bar instead of failing silently.
window.addEventListener('unhandledrejection', (e) => {
  setStatus('Error: ' + String(e.reason && e.reason.message || e.reason), 'error');
});

(async function init() {
  const tab = await activeTab();
  if (!tab) return;
  tabId = tab.id;
  tabUrl = tab.url || '';
  let res = await pingTab();
  if (!(res && res.ok) && (await ensureContentScript(tabId))) {
    res = await pingTab();
  }
  if (res && res.ok && res.platform) {
    els.platform.textContent = res.platform.name;
    els.toolbar.hidden = false;
    els.empty.hidden = true;
  } else {
    els.platform.textContent = 'Not an AI chat page';
    els.toolbar.hidden = true;
    els.empty.hidden = false;
  }
})();
