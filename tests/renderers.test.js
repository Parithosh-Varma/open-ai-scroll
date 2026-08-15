import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toMarkdown, toJSON, toTXT, toHTML, RENDERERS, sanitizeFileName } from '../export/renderers.js';

const conversation = {
  platform: { id: 'chatgpt', name: 'ChatGPT' },
  title: 'Q3 growth strategy',
  url: 'https://chatgpt.com/c/123',
  exportedAt: '2026-01-01T00:00:00.000Z',
  turns: [
    {
      role: 'user',
      blocks: [
        { type: 'p', text: 'What are 3 growth ideas?' },
        { type: 'list', ordered: true, items: ['SEO', 'Referrals', 'Partnerships'] }
      ]
    },
    {
      role: 'assistant',
      blocks: [
        { type: 'p', text: 'Here is a plan:' },
        { type: 'code', lang: 'python', code: 'def grow():\n    return "ship"' },
        { type: 'table', header: ['Q', 'Focus'], rows: [['Q1', 'SEO'], ['Q2', 'Ads']] }
      ]
    }
  ]
};

test('toMarkdown renders roles, code fences and tables', () => {
  const md = toMarkdown(conversation);
  assert.ok(md.includes('# Q3 growth strategy'));
  assert.ok(md.includes('### User'));
  assert.ok(md.includes('### Assistant'));
  assert.ok(md.includes('```python'));
  assert.ok(md.includes('def grow()'));
  assert.ok(md.includes('| Q | Focus |'));
  assert.ok(md.includes('1. SEO'));
});

test('toJSON is valid JSON preserving structure', () => {
  const parsed = JSON.parse(toJSON(conversation));
  assert.equal(parsed.title, 'Q3 growth strategy');
  assert.equal(parsed.turns.length, 2);
  assert.equal(parsed.turns[1].blocks[1].lang, 'python');
});

test('toTXT includes role labels and plain code', () => {
  const txt = toTXT(conversation);
  assert.ok(txt.includes('[User]'));
  assert.ok(txt.includes('[Assistant]'));
  assert.ok(txt.includes('def grow():'));
});

test('toHTML is a full document with escaped content', () => {
  const html = toHTML({
    ...conversation,
    turns: [{ role: 'user', blocks: [{ type: 'p', text: '1 < 2 & "x"' }] }]
  });
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.includes('1 &lt; 2 &amp; &quot;x&quot;'));
  assert.ok(html.includes('class="turn turn-user"'));
});

test('RENDERERS registry maps formats to extensions', () => {
  assert.equal(RENDERERS.markdown.ext, 'md');
  assert.equal(RENDERERS.json.ext, 'json');
  assert.equal(RENDERERS.txt.ext, 'txt');
  assert.equal(RENDERERS.html.ext, 'html');
});

test('sanitizeFileName strips illegal characters', () => {
  assert.equal(sanitizeFileName('a/b:c*d?e'), 'a_b_c_d_e');
  assert.equal(sanitizeFileName(''), 'conversation');
});
