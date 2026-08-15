/*
 * content.js - injected on AI chat sites.
 * Responds to scan requests from the popup/background.
 */
(() => {
  if (window.__AIScrollInjected) return;
  window.__AIScrollInjected = true;

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.type !== 'AISCROLL_SCAN') return;
    try {
      const result = AIScrollExtractor.collect();
      sendResponse(result);
    } catch (err) {
      sendResponse({ ok: false, error: String(err && err.stack || err) });
    }
  });

  // Let the popup know we are alive on this page.
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.type !== 'AISCROLL_PING') {
      sendResponse({ ok: false });
      return;
    }
    const platform = AIScrollPlatforms.detect();
    sendResponse({ ok: true, platform: platform ? { id: platform.id, name: platform.name } : null });
  });
})();
