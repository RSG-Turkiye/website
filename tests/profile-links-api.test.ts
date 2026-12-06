import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { d1 } from './lib/d1-sqlite';
import * as profile from '../functions/api/profile';
import * as me from '../functions/api/me';
import * as member from '../functions/api/members/[username]';

const SCHEMA = readFileSync(new URL('../db/schema.sql', import.meta.url).pathname, 'utf8');
const SITE = 'https://rsg-turkiye.iscbsc.org';

/** Ayşe (u1) owns the profile; Bora (u2) looks at it. */
function setup(opts: { owner: boolean; viewer: boolean }) {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const user = db.prepare('INSERT INTO users (id, google_id, email, is_member, created_at, last_login) VALUES (?,?,?,?,1,1)');
  user.run('u1', 'g1', 'a@example.org', opts.owner ? 1 : 0);
  user.run('u2', 'g2', 'b@example.org', opts.viewer ? 1 : 0);
  const session = db.prepare('INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?,?,4000000000,1)');
  session.run('s1', 'u1');
  session.run('s2', 'u2');
  db.prepare(`INSERT INTO profiles (user_id, username, display_name, updated_at) VALUES ('u2','bora','Bora',1)`).run();
  return { db, env: { DB: d1(db), SLACK_TEAM_ID: 'T0123ABCD' } };
}

const call = (handler: unknown, env: unknown, path: string, session: string, init: RequestInit = {}, params: Record<string, string> = {}) =>
  (handler as (c: unknown) => Promise<Response>)({
    request: new Request(`${SITE}${path}`, { ...init, headers: { Cookie: `rsg_session=${session}`, 'Content-Type': 'application/json' } }),
    env,
    params,
  });

const save = (env: unknown, links: unknown) =>
  call(profile.onRequestPost, env, '/api/profile', 's1', {
    method: 'POST',
    body: JSON.stringify({ display_name: 'Ayşe', username: 'ayse', links }),
  });

test('saving a profile stores each link in its short form and /api/me returns them', async () => {
  const { env, db } = setup({ owner: true, viewer: true });
  const res = await save(env, { github: 'https://github.com/octo-cat', orcid: 'https://orcid.org/0000-0002-1825-0097', slack: 'u01abcd2efg', linkedin: '' });
  assert.equal(res.status, 200);
  const rows = db.prepare('SELECT kind, value FROM profile_links ORDER BY kind').all();
  assert.deepEqual(rows.map((r: any) => [r.kind, r.value]), [['github', 'octo-cat'], ['orcid', '0000-0002-1825-0097'], ['slack', 'U01ABCD2EFG']]);
  const body = await (await call(me.onRequestGet, env, '/api/me', 's1')).json() as any;
  assert.deepEqual(body.links, { github: 'octo-cat', orcid: '0000-0002-1825-0097', slack: 'U01ABCD2EFG' });
});

test('a link that is not what its label says refuses the whole save', async () => {
  const { env, db } = setup({ owner: true, viewer: true });
  const res = await save(env, { linkedin: 'https://evil.example/in/ayse' });
  assert.equal(res.status, 400);
  assert.match(((await res.json()) as any).error, /LinkedIn/);
  assert.equal((db.prepare('SELECT count(*) AS n FROM profiles').get() as any).n, 1, 'no profile row written');
});

test('a save without links (an older page) leaves the stored links alone', async () => {
  const { env, db } = setup({ owner: true, viewer: true });
  await save(env, { github: 'octo-cat' });
  await save(env, undefined);
  assert.equal((db.prepare('SELECT count(*) AS n FROM profile_links').get() as any).n, 1);
});

for (const [owner, viewer, slack] of [[true, true, true], [true, false, false], [false, true, false]] as const) {
  test(`owner ${owner ? 'member' : 'not a member'}, viewer ${viewer ? 'member' : 'not a member'}: links ${slack ? 'with' : 'without'} Slack`, async () => {
    const { env } = setup({ owner, viewer });
    await save(env, { github: 'octo-cat', slack: 'U01ABCD2EFG' });
    const body = await (await call(member.onRequestGet, env, '/api/members/ayse', 's2', {}, { username: 'ayse' })).json() as any;
    assert.deepEqual(body.member.links.github, 'https://github.com/octo-cat');
    assert.equal('slack' in body.member.links, slack);
    assert.equal(body.viewer_is_member, viewer);
  });
}
