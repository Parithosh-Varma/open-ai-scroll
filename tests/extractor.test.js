import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import vm from 'node:vm';

/*
 * Load content/platforms.js + content/extractor.js as classic scripts (they
 * share the browser global scope) inside a jsdom context, then drive
 * AIScrollExtractor.collect() against a fake ChatGPT page.
 */
function loadEngine(html) {
  const dom = new JSDOM(html, { url: 'https://chatgpt.com/c/abc' });
  // The jsdom Window already exposes document/location/Node as globals.
  const context = vm.createContext(dom.window);
  const platformsSrc = readFileSync(new URL('../content/platforms.js', import.meta.url), 'utf8');
  const extractorSrc = readFileSync(new URL('../content/extractor.js', import.meta.url), 'utf8');
  vm.runInContext(platformsSrc, context, { filename: 'platforms.js' });
  vm.runInContext(extractorSrc, context, { filename: 'extractor.js' });
  return context;
}

function getBinding(context, name) {
  return vm.runInContext(name, context);
}

const chatgptHtml = `
<html><head><title>Q3 growth strategy - ChatGPT</title></head><body>
  <main>
    <div data-message-author-role="user">
      <div class="markdown"><p>Write a Python snippet</p></div>
    </div>
    <div data-message-author-role="assistant">
      <div class="markdown">
        <p>Sure! Here is one:</p>
        <pre><code class="language-python">print("hello")</code></pre>
        <p>And a table:</p>
        <table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>
        <ul><li>item one</li><li>item two</li></ul>
      </div>
    </div>
  </main>
</body></html>`;

test('collect() detects platform and extracts turns/roles', () => {
  const ctx = loadEngine(chatgptHtml);
  const result = getBinding(ctx, "AIScrollExtractor").collect();
  assert.ok(result.ok);
  const conv = result.conversation;
  assert.equal(conv.platform.id, 'chatgpt');
  assert.equal(conv.turns.length, 2);
  assert.equal(conv.turns[0].role, 'user');
  assert.equal(conv.turns[1].role, 'assistant');
  assert.ok(conv.title.includes('Q3 growth strategy'));
});

test('collect() extracts code blocks with language', () => {
  const ctx = loadEngine(chatgptHtml);
  const conv = getBinding(ctx, "AIScrollExtractor").collect().conversation;
  const codeBlocks = conv.turns[1].blocks.filter((b) => b.type === 'code');
  assert.equal(codeBlocks.length, 1);
  assert.equal(codeBlocks[0].lang, 'python');
  assert.ok(codeBlocks[0].code.includes('print("hello")'));
});

test('collect() extracts tables and lists', () => {
  const ctx = loadEngine(chatgptHtml);
  const conv = getBinding(ctx, "AIScrollExtractor").collect().conversation;
  const blocks = conv.turns[1].blocks;
  const table = blocks.find((b) => b.type === 'table');
  assert.ok(table);
  assert.deepEqual(table.header, ['A', 'B']);
  assert.deepEqual(table.rows, [['1', '2']]);
  const list = blocks.find((b) => b.type === 'list');
  assert.ok(list);
  assert.equal(list.items.length, 2);
});

test('collect() fails gracefully on unknown host', () => {
  const dom = new JSDOM('<html><body></body></html>', { url: 'https://example.com/' });
  const context = vm.createContext(dom.window);
  const platformsSrc = readFileSync(new URL('../content/platforms.js', import.meta.url), 'utf8');
  const extractorSrc = readFileSync(new URL('../content/extractor.js', import.meta.url), 'utf8');
  vm.runInContext(platformsSrc, context);
  vm.runInContext(extractorSrc, context);
  const result = getBinding(context, 'AIScrollExtractor').collect();
  assert.equal(result.ok, false);
  assert.ok(result.error.includes('No adapter'));
});
