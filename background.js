/*
 * background.js - MV3 service worker (module)
 * Handles batch ZIP creation and file downloads.
 */
import { RENDERERS, sanitizeFileName } from './export/renderers.js';

// JSZip ships as a UMD bundle: importing it as a module attaches `JSZip` to the
// global scope (self in workers, globalThis in Node) rather than a default export.
await import('./lib/jszip.min.js');
const JSZip = globalThis.JSZip;

function renderItem(item) {
  const spec = RENDERERS[item.format] || RENDERERS.markdown;
  const content = spec.render(item.conversation);
  const name = sanitizeFileName(item.name || item.conversation.title) + '.' + spec.ext;
  return { name, content, spec };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;

  if (msg.type === 'AISCROLL_DOWNLOAD_SINGLE') {
    try {
      const { name, content, spec } = renderItem(msg.item);
      const blob = new Blob([content], { type: spec.mime + ';charset=utf-8' });
      const url = URL.createObjectURL(blob);
      chrome.downloads.download(
        { url, filename: 'OpenAIScroll/' + name, saveAs: !!msg.saveAs },
        (downloadId) => {
          URL.revokeObjectURL(url);
          if (chrome.runtime.lastError) {
            sendResponse({ ok: false, error: chrome.runtime.lastError.message });
          } else {
            sendResponse({ ok: true, downloadId });
          }
        }
      );
      return true; // async
    } catch (err) {
      sendResponse({ ok: false, error: String(err) });
      return;
    }
  }

  if (msg.type === 'AISCROLL_DOWNLOAD_BATCH') {
    try {
      const zip = new JSZip();
      for (const item of msg.items) {
        const { name, content } = renderItem(item);
        zip.file(name, content);
      }
      const folder = 'OpenAIScroll/' + sanitizeFileName(msg.folder || 'chat-history') + '/';
      const base = zip;
      base.generateAsync({ type: 'blob' }).then((blob) => {
        const url = URL.createObjectURL(blob);
        const zipName = sanitizeFileName(msg.folder || 'chat-history') + '.zip';
        chrome.downloads.download(
          { url, filename: folder + zipName, saveAs: !!msg.saveAs },
          (downloadId) => {
            URL.revokeObjectURL(url);
            if (chrome.runtime.lastError) {
              sendResponse({ ok: false, error: chrome.runtime.lastError.message });
            } else {
              sendResponse({ ok: true, downloadId, count: msg.items.length });
            }
          }
        );
      });
      return true; // async
    } catch (err) {
      sendResponse({ ok: false, error: String(err) });
      return;
    }
  }
});
