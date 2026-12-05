import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { d1 } from './lib/d1-sqlite';
import { healthIssues, NIGHTLY_STALE_SECONDS } from '../functions/_lib/health';
import { onRequestPost } from '../functions/api/admin/nightly-report';

// The nightly Worker (workers/symposium-cron) archives editions, backs up
// the guide, purges certificates and more. When one of those failed, the
// only trace was a failed invocation in Cloudflare that nobody opened (#115).
// It now reports each night, and the panel's banner says when it failed or
// stopped reporting.

const SCHEMA = readFileSync(new URL('../db/schema.sql', import.meta.url).pathname, 'utf8');
const NOW = 1_800_000_000;
const base = { connections: [], legacyGmail: true, lastRunAt: NOW, lastSocialRunAt: NOW, now: NOW };

test('a clean last night raises nothing', () => {
  assert.deepEqual(healthIssues({ ...base, nightly: { at: NOW - 3600, failed: [] } }), []);
});

test('a failed job last night is named in the banner', () => {
  assert.deepEqual(
    healthIssues({ ...base, nightly: { at: NOW - 3600, failed: ['archive', 'guide backup'] } }),
    [{ kind: 'nightly', lastRunAt: NOW - 3600, failed: ['archive', 'guide backup'] }],
  );
});

test('a nightly Worker that stopped reporting is flagged', () => {
  const at = NOW - NIGHTLY_STALE_SECONDS - 60;
  assert.deepEqual(healthIssues({ ...base, nightly: { at, failed: [] } }), [{ kind: 'nightly', lastRunAt: at, failed: [] }]);
  assert.ok(NIGHTLY_STALE_SECONDS >= 30 * 3600, 'one missed night, not a late one');
});

test('no report yet is not an alarm: the Worker may not have been redeployed', () => {
  assert.deepEqual(healthIssues({ ...base, nightly: null }), []);
  assert.deepEqual(healthIssues(base), []);
});

function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  return { db, env: { DB: d1(db), SYMPOSIUM_ARCHIVE_SECRET: 's3cret' } };
}
const post = (env: unknown, body: unknown, secret = 's3cret') => onRequestPost({
  request: new Request('https://rsg-turkiye.iscbsc.org/api/admin/nightly-report', {
    method: 'POST', headers: { 'X-Archive-Secret': secret, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }),
  env,
} as never);

test('the report is stored as a nightly run with the failed jobs', async () => {
  const { db, env } = setup();
  const res = await post(env, { failed: ['archive'] });
  assert.equal(res.status, 200);
  const row = db.prepare(`SELECT kind, error, finished_at FROM dispatch_runs WHERE kind = 'nightly'`).get() as Record<string, unknown>;
  assert.equal(row.kind, 'nightly');
  assert.equal(row.error, 'archive');
  assert.ok(Number(row.finished_at) > 0);
});

test('a clean night stores no error', async () => {
  const { db, env } = setup();
  await post(env, { failed: [] });
  assert.equal((db.prepare(`SELECT error FROM dispatch_runs WHERE kind = 'nightly'`).get() as { error: unknown }).error, null);
});

test('only the Worker may report, and only job names are kept', async () => {
  const { db, env } = setup();
  assert.equal((await post(env, { failed: [] }, 'wrong')).status, 403);
  assert.equal((await post(env, { failed: 'archive' })).status, 400);
  // Free text from a response could carry anything; the label list is all that is stored.
  await post(env, { failed: ['archive', 'x'.repeat(200), 'guide backup'] });
  assert.equal((db.prepare(`SELECT error FROM dispatch_runs WHERE kind = 'nightly'`).get() as { error: string }).error, 'archive, guide backup');
});
