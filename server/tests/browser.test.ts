import assert from 'node:assert/strict';
import { test } from 'node:test';
import { closeBrowser, setBrowserNetworkValidator, withBrowserScenario } from '../infrastructure/browser';

test('browser scenarios have separate DNS allowlists and fail closed', async t => {
  const resolved: string[] = [];
  await setBrowserNetworkValidator(async host => {
    resolved.push(host);
    return [{ address: '104.21.20.109' }, { address: '192.168.0.1' }];
  });
  t.after(() => setBrowserNetworkValidator());
  const signal = new AbortController().signal;
  const callback = async () => assert.fail('A scenario cannot start with unsafe DNS');
  await assert.rejects(withBrowserScenario('mkissa-episode', signal, callback), { code: 'UPSTREAM_BLOCKED' });
  assert.deepEqual(resolved.sort(), ['api.mkissa.net', 'cdn.mkissa.net', 'mkissa.to']);
  resolved.length = 0;
  await assert.rejects(withBrowserScenario('mkissa-player', signal, callback), { code: 'UPSTREAM_BLOCKED' });
  assert.deepEqual(resolved, ['bysekoze.com', 'n1mwq.org']);
});

test('live MKissa scenario loads its document and observes a blocked off-list request', {
  skip: process.env.MOEWATCH_BROWSER_LIVE_TEST !== '1',
  timeout: 20_000,
}, async () => {
  const signal = AbortSignal.timeout(15_000);
  await withBrowserScenario('mkissa-episode', signal, async page => {
    await assert.rejects(page.navigate('https://n1mwq.org/player/movie'), { code: 'UPSTREAM_BLOCKED' });
    await page.addInitScript('globalThis.moewatchRuntimeProbe = true');
    await page.navigate('https://mkissa.to/anime');
    assert.equal(await page.evaluate('location.origin'), 'https://mkissa.to');
    assert.equal(await page.evaluate('globalThis.moewatchRuntimeProbe'), true);
    const target = 'https://example.com/probe.m3u8';
    let observed = false;
    const unsubscribe = page.onRequest(url => { if (url === target) observed = true; });
    try {
      const result = await page.evaluate(`fetch(${JSON.stringify(target)}).then(() => 'sent', () => 'blocked')`);
      assert.equal(result, 'blocked');
      assert.ok(observed);
    } finally { unsubscribe(); }
  });
});


test('caller abort and shutdown cancel scenario DNS and queued work', { timeout: 3000 }, async t => {
  let start!: () => void;
  const started = new Promise<void>(resolve => { start = resolve; });
  await setBrowserNetworkValidator(() => { start(); return new Promise(() => {}); });
  t.after(() => setBrowserNetworkValidator());
  const callback = async () => assert.fail('Unresolved DNS must not start a browser');
  const controller = new AbortController();
  const pending = withBrowserScenario('mkissa-episode', controller.signal, callback);
  await started;
  const queued = withBrowserScenario('mkissa-player', new AbortController().signal, callback);
  const reason = new Error('caller cancelled');
  const rejected = assert.rejects(pending, error => error === reason);
  controller.abort(reason);
  await rejected;
  const stopped = assert.rejects(queued, { code: 'UPSTREAM_ERROR' });
  await closeBrowser();
  await stopped;
});
