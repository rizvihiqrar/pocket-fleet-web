import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, NOT_ENABLED, WRONG_SOURCE } from '../../scripts/pages-gate.mjs';

test('Pages not enabled (404): skip the deploy with a clear owner notice, not a failure', () => {
  const r = decide(404, null);
  assert.equal(r.enabled, false);
  assert.equal(r.notice, NOT_ENABLED);
  assert.match(r.notice, /Settings > Pages > Source to GitHub Actions/);
});

test('Pages enabled with GitHub Actions as the source: deploy', () => {
  assert.deepEqual(decide(200, { build_type: 'workflow' }), { enabled: true, notice: '' });
});

test('Pages on with a branch source: skip and say what to change', () => {
  const r = decide(200, { build_type: 'legacy' });
  assert.equal(r.enabled, false);
  assert.equal(r.notice, WRONG_SOURCE);
});

test('any other answer is an error, not a silent skip', () => {
  assert.throws(() => decide(403, null), /HTTP 403/);
  assert.throws(() => decide(500, null), /HTTP 500/);
});
