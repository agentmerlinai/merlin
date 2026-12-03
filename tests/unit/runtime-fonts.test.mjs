/* Runtime typefaces cross a trust boundary: the family reaches a CSS string
   and the URL reaches the network. These gates pin the allowlist. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveFontUrl, validateFontFace } from '../../packages/theme/runtime-fonts.js';

const BASE = 'https://app.example.test/';

test('font url: accepts https and same-origin http', () => {
  assert.equal(resolveFontUrl('/fonts/acme.woff2', { base: BASE }), 'https://app.example.test/fonts/acme.woff2');
  assert.equal(resolveFontUrl('https://cdn.example/acme.woff2', { base: BASE }), 'https://cdn.example/acme.woff2');
  assert.equal(resolveFontUrl('http://app.example.test/acme.woff2', { base: 'http://app.example.test/' }), 'http://app.example.test/acme.woff2');
});

test('font url: rejects hostile or unsupported sources', () => {
  for (const url of ['javascript:alert(1)', 'data:font/woff2;base64,AA', 'file:///etc/passwd', 'http://evil.example/acme.woff2']) {
    assert.throws(() => resolveFontUrl(url, { base: BASE }), /font url/);
  }
});

test('font family: rejects CSS injection and empty names', () => {
  for (const family of ['Acme;}</style>', '', 'A'.repeat(65), 'Acme\\nX']) {
    assert.throws(() => validateFontFace({ family, url: '/a.woff2' }, { base: BASE }));
  }
});

test('font face: normalizes a valid declaration', () => {
  assert.deepEqual(
    validateFontFace({ family: 'Acme Sans', url: '/acme.woff2', weight: '200 800' }, { base: BASE }),
    { family: 'Acme Sans', url: 'https://app.example.test/acme.woff2', weight: '200 800', style: 'normal' }
  );
});
