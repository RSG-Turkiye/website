import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { d1 } from './lib/d1-sqlite';
import { readSlackIdToken, slackAuthorizeUrl } from '../functions/_lib/slack-link';
import * as login from '../functions/auth/slack/login';
import * as callback from '../functions/auth/slack/callback';

const SCHEMA = readFileSync(new URL('../db/schema.sql', import.meta.url).pathname, 'utf8');
const SITE = 'https://rsg-turkiye.iscbsc.org';
const TEAM = 'T0123ABCD';
const CLIENT = '111.222';

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const idToken = (claims: Record<string, unknown>) => `${b64({ alg: 'RS256' })}.${b64(claims)}.sig`;
const claims = (over: Record<string, unknown> = {}) => ({
  iss: 'https://slack.com', aud: CLIENT, exp: Math.floor(Date.now() / 1000) + 300, nonce: 'n1',
  'https://slack.com/team_id': TEAM, 'https://slack.com/user_id': 'U01ABCD2EFG', ...over,
});

test('the ID token gives the member ID only for our workspace, our app and our nonce', () => {
  const opts = { teamId: TEAM, clientId: CLIENT, nonce: 'n1' };
  assert.deepEqual(readSlackIdToken(idToken(claims()), opts), { ok: true, userId: 'U01ABCD2EFG' });
  assert.equal(readSlackIdToken(idToken(claims({ 'https://slack.com/team_id': 'T999' })), opts).ok, false, 'other workspace');
  assert.equal(readSlackIdToken(idToken(claims({ aud: 'other' })), opts).ok, false, 'other app');
  assert.equal(readSlackIdToken(idToken(claims({ nonce: 'x' })), opts).ok, false, 'replayed');
  assert.equal(readSlackIdToken(idToken(claims({ exp: 1 })), opts).ok, false, 'expired');
  assert.equal(readSlackIdToken('garbage', opts).ok, false);
});

test('the authorize address asks only for openid and profile, in our workspace', () => {
  const u = new URL(slackAuthorizeUrl({ clientId: CLIENT, teamId: TEAM, redirectUri: `${SITE}/auth/slack/callback`, state: 's1', nonce: 'n1' }));
  assert.equal(u.origin + u.pathname, 'https://slack.com/openid/connect/authorize');
  assert.equal(u.searchParams.get('scope'), 'openid profile');
  assert.equal(u.searchParams.get('team'), TEAM);
  assert.equal(u.searchParams.get('state'), 's1');
});

function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  db.prepare("INSERT INTO users (id, google_id, email, is_member, created_at, last_login) VALUES ('u1','g1','a@example.org',1,1,1)").run();
  db.prepare("INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES ('s1','u1',4000000000,1)").run();
  return { db, env: { DB: d1(db), SLACK_TEAM_ID: TEAM, SLACK_CLIENT_ID: CLIENT, SLACK_CLIENT_SECRET: 'test-secret' } };
}
const get = (handler: unknown, env: unknown, path: string, cookie: string) =>
  (handler as (c: unknown) => Promise<Response>)({ request: new Request(`${SITE}${path}`, { headers: { Cookie: cookie } }), env });

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test('login sends a signed-in member to Slack with a state cookie', async () => {
  const { env } = setup();
  const res = await get(login.onRequestGet, env, '/auth/slack/login?lang=tr', 'rsg_session=s1');
  assert.equal(res.status, 302);
  const to = new URL(res.headers.get('Location')!);
  assert.equal(to.hostname, 'slack.com');
  const cookie = res.headers.get('Set-Cookie')!;
  assert.match(cookie, /^rsg_slack_link=/);
  assert.match(cookie, /HttpOnly/);
  assert.ok(cookie.includes(to.searchParams.get('state')!), 'the cookie holds the state sent to Slack');
});

test('login without a session goes to sign-in first', async () => {
  const { env } = setup();
  const res = await get(login.onRequestGet, env, '/auth/slack/login', '');
  assert.match(res.headers.get('Location')!, /\/login\?next=/);
});

test('the callback stores the member ID and keeps no Slack token', async () => {
  const { env, db } = setup();
  let sent: URLSearchParams | null = null;
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    sent = new URLSearchParams(init.body as string);
    return new Response(JSON.stringify({ ok: true, access_token: 'xoxp-should-not-be-kept', id_token: idToken(claims()) }));
  }) as typeof fetch;
  const res = await get(callback.onRequestGet, env, '/auth/slack/callback?code=c1&state=st1', 'rsg_session=s1; rsg_slack_link=st1.n1.tr');
  assert.equal(res.status, 302);
  assert.equal(new URL(res.headers.get('Location')!).pathname, '/tr/account/setup/');
  assert.equal(sent!.get('client_secret'), 'test-secret');
  const rows = db.prepare('SELECT kind, value FROM profile_links').all() as any[];
  assert.deepEqual(rows.map((r) => [r.kind, r.value]), [['slack', 'U01ABCD2EFG']]);
  assert.doesNotMatch(JSON.stringify(db.prepare("SELECT * FROM profile_links").all()), /xoxp/);
});

test('a callback whose state does not match the cookie changes nothing', async () => {
  const { env, db } = setup();
  globalThis.fetch = (async () => { throw new Error('must not call Slack'); }) as typeof fetch;
  const res = await get(callback.onRequestGet, env, '/auth/slack/callback?code=c1&state=evil', 'rsg_session=s1; rsg_slack_link=st1.n1.en');
  assert.match(res.headers.get('Location')!, /slack=failed/);
  assert.equal((db.prepare('SELECT count(*) AS n FROM profile_links').get() as any).n, 0);
});

test('an account from another workspace is refused', async () => {
  const { env, db } = setup();
  globalThis.fetch = (async () => new Response(JSON.stringify({ ok: true, id_token: idToken(claims({ 'https://slack.com/team_id': 'T999' })) }))) as typeof fetch;
  const res = await get(callback.onRequestGet, env, '/auth/slack/callback?code=c1&state=st1', 'rsg_session=s1; rsg_slack_link=st1.n1.en');
  assert.match(res.headers.get('Location')!, /slack=other_workspace/);
  assert.equal((db.prepare('SELECT count(*) AS n FROM profile_links').get() as any).n, 0);
});

test('a member who cancels on Slack comes back with a note, nothing stored', async () => {
  const { env } = setup();
  const res = await get(callback.onRequestGet, env, '/auth/slack/callback?error=access_denied&state=st1', 'rsg_session=s1; rsg_slack_link=st1.n1.en');
  assert.match(res.headers.get('Location')!, /\/account\/setup\/\?slack=cancelled/);
});
