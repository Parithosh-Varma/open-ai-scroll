/*
 * background.js - MV3 service worker (module)
 * Handles batch ZIP creation and file downloads.
 */
import { RENDERERS, sanitizeFileName } from './export/renderers.js';

// JSZip ships as a UMD bundle: importing it as a module executes its wrapper,
// which attaches `JSZip` to the global scope (self in workers) as a side
// effect. Static import (no top-level await) because Chrome's extension
// service workers reject top-level await at registration time.
import './lib/jszip.min.js';
const JSZip = globalThis.JSZip;

function renderItem(item) {
  const spec = RENDERERS[item.format] || RENDERERS.markdown;
  const content = spec.render(item.conversation);
  const name = sanitizeFileName(item.name || item.conversation.title) + '.' + spec.ext;
  return { name, content, spec };
}

/* Service workers have no URL.createObjectURL; data: URLs are the
 * worker-safe way to hand a Blob to chrome.downloads. */
function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('blob read failed'));
    reader.readAsDataURL(blob);
  });
}

function downloadFile(opts) {
  return new Promise((resolve, reject) => {
    chrome.downloads.download(opts, (downloadId) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else resolve(downloadId);
    });
  });
}

async function downloadSingle(msg) {
  const { name, content, spec } = renderItem(msg.item);
  const blob = new Blob([content], { type: spec.mime + ';charset=utf-8' });
  const url = await blobToDataUrl(blob);
  const downloadId = await downloadFile({ url, filename: 'OpenAIScroll/' + name, saveAs: !!msg.saveAs });
  return { downloadId };
}

async function downloadBatch(msg) {
  const zip = new JSZip();
  for (const item of msg.items) {
    const { name, content } = renderItem(item);
    zip.file(name, content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = await blobToDataUrl(blob);
  const folder = 'OpenAIScroll/' + sanitizeFileName(msg.folder || 'chat-history') + '/';
  const zipName = sanitizeFileName(msg.folder || 'chat-history') + '.zip';
  const downloadId = await downloadFile({ url, filename: folder + zipName, saveAs: !!msg.saveAs });
  return { downloadId, count: msg.items.length };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;

  if (msg.type === 'AISCROLL_DOWNLOAD_SINGLE' || msg.type === 'AISCROLL_DOWNLOAD_BATCH') {
    const job = msg.type === 'AISCROLL_DOWNLOAD_SINGLE' ? downloadSingle(msg) : downloadBatch(msg);
    job
      .then((res) => sendResponse({ ok: true, ...res }))
      .catch((err) => sendResponse({ ok: false, error: String(err && err.message || err) }));
    return true; // async
  }
});