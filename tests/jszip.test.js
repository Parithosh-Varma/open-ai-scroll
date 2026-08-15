import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

/*
 * Verifies the vendored JSZip UMD bundle loads as an ES module and that it
 * attaches to the global scope (as relied on by background.js).
 */
test('vendored JSZip attaches to globalThis and produces a zip', async () => {
  const src = readFileSync(new URL('../lib/jszip.min.js', import.meta.url), 'utf8');
  // Emulate a worker-like global (no window/document) with the timers JSZip needs.
  const context = {
    console,
    setImmediate, clearImmediate, setTimeout, clearTimeout,
    Promise, Uint8Array, ArrayBuffer, Uint16Array, Uint32Array,
    Blob, TextEncoder, TextDecoder, atob, btoa
  };
  vm.createContext(context);
  vm.runInContext(src, context, { filename: 'jszip.min.js' });

  const JSZip = context.JSZip;
  assert.equal(typeof JSZip, 'function', 'JSZip should be attached to the global scope');

  const zip = new JSZip();
  zip.file('a.txt', 'hello world');
  // background.js uses the 'blob' output type (works in workers, no Buffer needed).
  const out = await zip.generateAsync({ type: 'blob' });
  assert.ok(out.size > 0, 'zip should not be empty');
  assert.equal(out.type, 'application/zip');
});
