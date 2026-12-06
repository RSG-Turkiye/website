import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { d1 } from './lib/d1-sqlite';
import * as list from '../functions/api/members';

const SCHEMA = readFileSync(new URL('../db/schema.sql', import.meta.url).pathname, 'utf8');
const SITE = 'https://rsg-turkiye.iscbsc.org';

/** Ayşe (u1) is listed; Bora (u2) looks at the directory. */
function setup(opts: { owner: boolean; viewer: boolean; link: boolean; team?: string }) {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const user = db.prepare('INSERT INTO users (id, google_id, email, is_member, created_at, last_login) VALUES (?,?,?,?,1,1)');
  user.run('u1', 'g1', 'a@example.org', opts.owner ? 1 : 0);
  user.run('u2', 'g2', 'b@example.org', opts.viewer ? 1 : 0);
  db.prepare('INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?,?,4000000000,1)').run('s2', 'u2');
  db.prepare(`INSERT INTO profiles (user_id, username, display_name, is_public, updated_at) VALUES ('u1','ayse','Ayşe',1,1)`).run();
  if (opts.link) db.prepare(`INSERT INTO profile_links (user_id, kind, value) VALUES ('u1','slack','U01ABCD2EFG')`).run();
  return { DB: d1(db), ...(opts.team === '' ? {} : { SLACK_TEAM_ID: opts.team ?? 'T0123ABCD' }) };
}

async function ayse(env: unknown) {
  const res = await (list.onRequestGet as unknown as (c: unknown) => Promise<Response>)({
    request: new Request(`${SITE}/api/members`, { headers: { Cookie: 'rsg_session=s2' } }),
    env,
  });
  const body = (await res.json()) as any;
  return body.members.find((m: any) => m.username === 'ayse');
}

test('a member viewer gets the Slack DM address of a member who linked Slack', async () => {
  const m = await ayse(setup({ owner: true, viewer: true, link: true }));
  assert.equal(m.slack, 'slack://user?team=T0123ABCD&id=U01ABCD2EFG');
});

test('a viewer who is not a member gets no Slack address', async () => {
  const m = await ayse(setup({ owner: true, viewer: false, link: true }));
  assert.ok(!m.slack);
});

test('a member without a Slack link gets none', async () => {
  const m = await ayse(setup({ owner: true, viewer: true, link: false }));
  assert.ok(!m.slack);
});

test('an owner who is not a member gets none', async () => {
  const m = await ayse(setup({ owner: false, viewer: true, link: true }));
  assert.ok(!m.slack);
});

test('without SLACK_TEAM_ID there is no address', async () => {
  const m = await ayse(setup({ owner: true, viewer: true, link: true, team: '' }));
  assert.ok(!m.slack);
});
