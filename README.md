# Open AIScroll — Export AI Chat History

Open-source browser extension (Manifest V3) that exports your AI chat
conversations from multiple platforms into clean, reusable files — Markdown,
JSON, TXT or HTML — individually or batched as a ZIP.

Works with: ChatGPT, Claude, Gemini (and AI Studio), Grok, DeepSeek,
Perplexity, Poe, Microsoft Copilot, Mistral Le Chat and Kimi.

## Why

Your conversations with AI chatbots are some of your most valuable
conversations. Export them into your own knowledge base, in your own format,
under your own control. No account, no cloud, no tracking — everything runs
locally in your browser.

## Features

- One-click export of the current conversation from supported platforms.
- Formats: **Markdown**, **JSON**, **TXT**, **HTML**.
- **Code blocks** preserved with language tags; inline formatting converted to Markdown.
- **Tables**, **lists**, **headings** and **images** extracted cleanly.
- Select individual turns (messages) to include or exclude.
- **Batch download**: export each turn as its own file in a single ZIP.
- Custom file naming and "ask where to save" option.
- Dark / light theme, follows your OS preference.

## Install (development)

1. Clone this repo.
2. Open `chrome://extensions` (or `edge://extensions`).
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select the `open-ai-scroll` folder.
5. Open any supported AI chat page and click the extension icon.

Firefox: open `about:debugging#/runtime/this-firefox`, click **Load Temporary
Add-on** and select `manifest.json`.

## Usage

1. Open a conversation on a supported platform (e.g. ChatGPT).
2. Click the **Open AIScroll** icon.
3. Click **Scan conversation**.
4. Pick a format, optionally uncheck messages you don't want.
5. Click **Download** (single file) or **Download ZIP** (one file per turn).

## Supported platforms & maintenance

Each platform has a small adapter in `content/platforms.js`. AI chat UIs change
frequently — if an adapter stops matching, update its `turnSelector` /
`roleOf` and open a PR. The extraction engine (`content/extractor.js`) is
platform-independent.

| Platform | Host | Adapter |
| --- | --- | --- |
| ChatGPT | chatgpt.com | `chatgpt` |
| Claude | claude.ai | `claude` |
| Gemini / AI Studio | gemini.google.com, aistudio.google.com | `gemini` |
| Grok | grok.com | `grok` |
| DeepSeek | chat.deepseek.com | `deepseek` |
| Perplexity | perplexity.ai | `perplexity` |
| Poe | poe.com | `poe` |
| Microsoft Copilot | copilot.microsoft.com | `copilot` |
| Mistral Le Chat | chat.mistral.ai | `mistral` |
| Kimi | kimi.moonshot.cn, www.kimi.com | `kimi` |

## Testing

```sh
npm install
npm run check        # syntax lint + 11 unit tests (no browser needed)
```

End-to-end smoke test (headless Chromium + a local mock ChatGPT page served
over HTTPS with `chatgpt.com` DNS-mapped to localhost):

```sh
npm i -D puppeteer-core
node scripts/smoke.mjs
```

`SMOKE_TEST PASSED` asserts: content-script injection, platform detection,
scan, turn rendering, auto-filename and the download button. Requires a local
Chromium build (default `/tmp/chromium-153/...`, override with
`SMOKE_BROWSER=/path/to/Chromium node scripts/smoke.mjs`). Branded Google
Chrome ignores `--load-extension` and cannot be used for this test.

## Project structure

```
open-ai-scroll/
├── manifest.json            # MV3 manifest
├── background.js            # service worker: ZIP + downloads
├── content/
│   ├── platforms.js         # per-platform adapters (selectors, roles)
│   ├── extractor.js         # platform-independent DOM → conversation model
│   └── content.js           # injected script, responds to scan requests
├── export/
│   └── renderers.js         # Markdown / JSON / TXT / HTML renderers
├── lib/
│   └── jszip.min.js         # vendored JSZip (MIT)
├── popup/
│   ├── popup.html           # popup UI
│   ├── popup.css
│   └── popup.js
└── icons/                   # extension icons
```

## License

[MIT](LICENSE). The bundled `jszip.min.js` is (c) its authors, MIT licensed.

## Provenance / clean-room note

This project is an **independent, from-scratch reimplementation** of the
concept of exporting AI chat history. It does **not** contain code, assets,
selectors or content copied from any proprietary extension or service. The
original project this was inspired by — and that idea itself — belongs to its
respective author; this repo reimplements the functionality with original
code, so it can be freely used, modified and redistributed under MIT.
