# implementation.md — Open AIScroll (target: youraiscroll.com)

Status: **PROPOSED — waiting for acceptance before continuing to build.**

## 1. What the target is

YourAIScroll (youraiscroll.com) is a proprietary browser extension that exports
and manages AI chat history from 10+ platforms (ChatGPT, Claude, Gemini, Grok,
DeepSeek, Perplexity, Poe, Copilot, Kimi, Mistral, more). Core features:

- Download the current conversation in Markdown / JSON / TXT / HTML / PDF / DOCX.
- Preserve code blocks, tables, LaTeX, Mermaid/flowchart diagrams, images.
- Batch-export multiple conversations as a single ZIP.
- One-click save to Notion.

## 2. Feasibility assessment (rule 21)

- **Legally:** We cannot copy their extension code, DOM selectors, assets, or
  brand. We **can** build an original extension that provides the same
  *functionality* — this is a clean-room reimplementation of a general concept
  (exporting chat history), which is legitimate. Feasible ✅.
- **Technically:** A Manifest V3 browser extension that scans the DOM of chat
  pages and renders normalized output is fully achievable with no backend.

## 3. Scope — IN SCOPE (open-source build)

1. MV3 browser extension (Chrome / Edge / Firefox), no backend, no tracking.
2. Platform adapters: ChatGPT, Claude, Gemini/AI Studio, Grok, DeepSeek,
   Perplexity, Poe, Copilot, Mistral, Kimi.
3. Extraction engine: turns → roles (user/assistant) → blocks (paragraphs,
   code w/ language, tables, lists, headings, images).
4. Export formats: **Markdown, JSON, TXT, HTML**.
5. Turn selection UI (include/exclude messages) + custom file name.
6. Batch export: one file per turn inside a single **ZIP**.
7. Dark/light theme, README, MIT license, provenance note.

## 4. DROPPED (out of scope, with reasons)

| Feature | Reason |
| --- | --- |
| PDF / DOCX export | Needs heavyweight rendering; out of v1. Users can print HTML → PDF. |
| Batch across *multiple* conversations on the sidebar | Requires reverse-engineering per-site list UIs; deferred to v2 (per-turn ZIP covers most value). |
| One-click save to Notion | Requires third-party OAuth + API keys (no-secrets rule); deferred. |
| Cloud account / sync / login | Contradicts "no backend, local-only" and no-secrets rules. |
| LaTeX / Mermaid *rendering* | Extraction of raw LaTeX/Mermaid text is in scope; visual rendering is not. |
| Brand name, logos, exact copy of their site | Proprietary; must not be reproduced. |

## 5. Approach

- Vanilla JS MV3 extension (no framework, no build step) — easy to audit, load,
  and contribute to.
- `content/platforms.js` = per-platform adapters (selectors + role detection).
- `content/extractor.js` = platform-independent DOM → normalized conversation model.
- `export/renderers.js` = Markdown/JSON/TXT/HTML renderers (shared by popup + worker).
- `background.js` = ZIP creation (vendored JSZip) + downloads.
- `popup/` = UI: scan → select turns → choose format → download / ZIP.

## 6. Deliverables

- Working extension (load-unpacked installable) tested locally on a sample page.
- README with setup/usage, MIT LICENSE, provenance note.
- GitHub repo (kebab-case name) with CI (build/test) — pushed after local verify.

## 7. Open questions for acceptance

1. Accept plan and build scope above? (or adjust add/drop list)
2. Repo name preference: `open-ai-scroll`?
3. GitHub repo target: create new repo vs push to existing?

---
*Note: a draft scaffold was created before this gate existed; it will be
adjusted to match the accepted plan.*
