import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../workers/symposium-cron/src/index';

const ENV = {
  ARCHIVE_URL: 'https://main/archive',
  PURGE_URL: 'https://main/purge',
  AUDIT_PRUNE_URL: 'https://main/audit-prune',
  SOCIAL_REMINDERS_URL: 'https://main/social-reminders',
  SOCIAL_REFRESH_URL: 'https://main/social-refresh',
  GUIDE_IMPORT_URL: 'https://main/guide-import',
  GUIDE_TOPICS_URL: 'https://main/guide-topics',
  GUIDE_WATCH_URL: 'https://main/guide-watch',
  GUIDE_BACKUP_URL: 'https://main/guide-backup',
  SYMPOSIUM_ARCHIVE_SECRET: 's',
  SYMPOSIUM_DEPLOY_HOOK: 'https://hooks/symposium',
  WEBSITE_DEPLOY_HOOK: 'https://hooks/website',
};

function stubFetch(fail: string | null = null) {
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    if (url.includes('/purge') || url.includes('/archive') || url.includes('/audit-prune') || url.includes('/social-reminders') || url.includes('/social-refresh') || url.includes('/guide-')) {
      assert.equal(new Headers(init?.headers).get('X-Archive-Secret'), 's');
    }
    if (url === fail) return new Response('down', { status: 500 });
    return new Response('{"ok":true}', { status: 200 });
  }) as typeof fetch;
  return { calls, restore: () => { globalThis.fetch = original; } };
}

test('the tick runs archive, purge, audit prune, then both rebuilds, in that order', async () => {
  const f = stubFetch();
  try {
    const res = await worker.fetch(new Request('http://localhost/'), ENV as never);
    assert.equal(res.status, 200);
    assert.deepEqual(f.calls, [ENV.ARCHIVE_URL, ENV.PURGE_URL, ENV.AUDIT_PRUNE_URL, ENV.SOCIAL_REMINDERS_URL, ENV.SOCIAL_REFRESH_URL, ENV.GUIDE_IMPORT_URL, ENV.GUIDE_TOPICS_URL, ENV.GUIDE_WATCH_URL, ENV.GUIDE_BACKUP_URL, ENV.SYMPOSIUM_DEPLOY_HOOK, ENV.WEBSITE_DEPLOY_HOOK]);
  } finally { f.restore(); }
});

test('a failing purge still lets both rebuilds run, and the tick reports failure', async () => {
  const f = stubFetch(ENV.PURGE_URL);
  try {
    const res = await worker.fetch(new Request('http://localhost/'), ENV as never);
    assert.equal(res.status, 502);
    assert.deepEqual(f.calls.slice(9), [ENV.SYMPOSIUM_DEPLOY_HOOK, ENV.WEBSITE_DEPLOY_HOOK]);
    const body = await res.json() as { purge: string };
    assert.match(String(body.purge), /^ERROR 500/);
  } finally { f.restore(); }
});

test('a failing audit prune is reported but stops nothing', async () => {
  const f = stubFetch(ENV.AUDIT_PRUNE_URL);
  try {
    const res = await worker.fetch(new Request('http://localhost/'), ENV as never);
    assert.equal(res.status, 502);
    assert.deepEqual(f.calls.slice(9), [ENV.SYMPOSIUM_DEPLOY_HOOK, ENV.WEBSITE_DEPLOY_HOOK]);
    assert.match(String((await res.json() as { auditPrune: string }).auditPrune), /^ERROR 500/);
  } finally { f.restore(); }
});

test('a failing reminder run is reported but stops nothing', async () => {
  const f = stubFetch(ENV.SOCIAL_REMINDERS_URL);
  try {
    const res = await worker.fetch(new Request('http://localhost/'), ENV as never);
    assert.equal(res.status, 502);
    assert.deepEqual(f.calls.slice(9), [ENV.SYMPOSIUM_DEPLOY_HOOK, ENV.WEBSITE_DEPLOY_HOOK]);
    assert.match(String((await res.json() as { socialReminders: string }).socialReminders), /^ERROR 500/);
  } finally { f.restore(); }
});

test('a failing token refresh is reported but stops nothing', async () => {
  const f = stubFetch(ENV.SOCIAL_REFRESH_URL);
  try {
    const res = await worker.fetch(new Request('http://localhost/'), ENV as never);
    assert.equal(res.status, 502);
    assert.deepEqual(f.calls.slice(9), [ENV.SYMPOSIUM_DEPLOY_HOOK, ENV.WEBSITE_DEPLOY_HOOK]);
    assert.match(String((await res.json() as { socialRefresh: string }).socialRefresh), /^ERROR 500/);
  } finally { f.restore(); }
});

test('a failing guide job is reported but stops nothing', async () => {
  const f = stubFetch(ENV.GUIDE_WATCH_URL);
  try {
    const res = await worker.fetch(new Request('https://x/'), ENV as never);
    assert.equal(res.status, 502);
    assert.ok(f.calls.includes(ENV.GUIDE_BACKUP_URL), 'the backup still runs');
    assert.ok(f.calls.includes(ENV.WEBSITE_DEPLOY_HOOK), 'the rebuilds still run');
  } finally { f.restore(); }
});

// --- the night's result reaches the admin banner (#115) ----------------------

function stubFetchCapture(fail: string | null = null) {
  const bodies = new Map<string, string>();
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (init?.body) bodies.set(url, String(init.body));
    if (url === fail) return new Response('down', { status: 500 });
    return new Response('{"ok":true}', { status: 200 });
  }) as typeof fetch;
  return { bodies, restore: () => { globalThis.fetch = original; } };
}

async function runScheduled(env: unknown): Promise<unknown> {
  let pending: Promise<unknown> = Promise.resolve();
  await worker.scheduled({} as never, env as never, { waitUntil: (p: Promise<unknown>) => { pending = p; } } as never);
  return pending.then(() => null, (e) => e);
}

test('the scheduled tick reports which jobs failed, by name, before failing', async () => {
  const env = { ...ENV, NIGHTLY_REPORT_URL: 'https://main/nightly-report' };
  const f = stubFetchCapture(ENV.GUIDE_BACKUP_URL);
  try {
    const err = await runScheduled(env);
    assert.ok(err instanceof Error, 'the invocation still fails');
    assert.deepEqual(JSON.parse(f.bodies.get(env.NIGHTLY_REPORT_URL)!), { failed: ['guide backup'] });
  } finally { f.restore(); }
});

test('a clean night reports no failures', async () => {
  const env = { ...ENV, NIGHTLY_REPORT_URL: 'https://main/nightly-report' };
  const f = stubFetchCapture();
  try {
    assert.equal(await runScheduled(env), null);
    assert.deepEqual(JSON.parse(f.bodies.get(env.NIGHTLY_REPORT_URL)!), { failed: [] });
  } finally { f.restore(); }
});
