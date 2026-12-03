/* The link rule: root-relative site paths carry the deployment base; anchors
   and external URLs never do. This is the contract the whole site's internal
   navigation relies on, so every special case is pinned here. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { isSamePath, siteHref, withBase } from '../../apps/web/src/data/site.ts';

test('site: withBase prefixes root-relative paths', () => {
  assert.equal(withBase('/', '/docs/'), '/docs/');
  assert.equal(withBase('/sub/', '/docs/'), '/sub/docs/');
  assert.equal(withBase('/sub/', '/'), '/sub/');
  assert.equal(withBase('/sub/', '/design-system/reference/'), '/sub/design-system/reference/');
});

test('site: withBase keeps anchors and external URLs untouched', () => {
  assert.equal(withBase('/sub/', '#main'), '#main');
  assert.equal(withBase('/sub/', '#spec-01'), '#spec-01');
  assert.equal(withBase('/sub/', 'https://github.com/merlin'), 'https://github.com/merlin');
  assert.equal(withBase('/sub/', '//cdn.example/app.js'), '//cdn.example/app.js');
});

test('site: withBase tolerates a bare path and a trailing-slash base', () => {
  assert.equal(withBase('/sub/', 'docs'), '/sub/docs');
  assert.equal(withBase('/sub/', ''), '');
});

test('site: siteHref falls back to the root base outside Vite', () => {
  assert.equal(siteHref('/docs/'), '/docs/');
  assert.equal(siteHref('/'), '/');
});

test('site: isSamePath matches the deployed href against the address bar', () => {
  assert.equal(isSamePath('/design-system/', '/design-system/#principles', '/'), true);
  assert.equal(isSamePath('/merlin-preview/design-system/', '/design-system/#principles', '/merlin-preview/'), true);
  assert.equal(isSamePath('/merlin-preview/design-system/', '/design-system/components/button/', '/merlin-preview/'), false);
  assert.equal(isSamePath('/docs/', '/architecture/', '/'), false);
  assert.equal(isSamePath('/design-system/', '#principles', '/'), true);
});
