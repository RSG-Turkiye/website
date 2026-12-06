import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLink, linkHref, visibleLinks, slackDmHref, LINK_KINDS } from '../functions/_lib/profile-links';

const ok = (kind: Parameters<typeof normalizeLink>[0], raw: string) => {
  const r = normalizeLink(kind, raw);
  assert.ok(r.ok, `${kind} ${raw}: ${!r.ok && r.error}`);
  return r.value;
};
const bad = (kind: Parameters<typeof normalizeLink>[0], raw: string) => assert.equal(normalizeLink(kind, raw).ok, false, `${kind} ${raw}`);

test('empty means no link', () => {
  for (const k of LINK_KINDS) assert.equal(ok(k, '   '), null);
});

test('LinkedIn: a profile URL or the name in it, stored as the canonical URL', () => {
  assert.equal(ok('linkedin', 'https://www.linkedin.com/in/ayse-yilmaz/'), 'https://www.linkedin.com/in/ayse-yilmaz');
  assert.equal(ok('linkedin', 'tr.linkedin.com/in/ayse-yilmaz?trk=x'), 'https://www.linkedin.com/in/ayse-yilmaz');
  assert.equal(ok('linkedin', 'ayse-yilmaz'), 'https://www.linkedin.com/in/ayse-yilmaz');
  bad('linkedin', 'https://evil.example/in/ayse');
  bad('linkedin', 'https://www.linkedin.com/company/acme');
});

test('ORCID: the iD with a valid check digit, from the bare iD or its URL', () => {
  assert.equal(ok('orcid', 'https://orcid.org/0000-0002-1825-0097'), '0000-0002-1825-0097');
  assert.equal(ok('orcid', '0000-0002-1694-233X'), '0000-0002-1694-233X');
  bad('orcid', '0000-0002-1825-0098');
  bad('orcid', '1234');
});

test('GitHub: a user name or profile URL', () => {
  assert.equal(ok('github', 'https://github.com/octo-cat'), 'octo-cat');
  assert.equal(ok('github', '@octo-cat'), 'octo-cat');
  bad('github', 'https://github.com/octo/repo');
  bad('github', '-bad-');
});

test('Google Scholar: the user id from a citations URL', () => {
  assert.equal(ok('scholar', 'https://scholar.google.com/citations?user=AbCdEfGhIjKL&hl=tr'), 'AbCdEfGhIjKL');
  assert.equal(ok('scholar', 'https://scholar.google.com.tr/citations?hl=en&user=AbCdEfGhIjKL'), 'AbCdEfGhIjKL');
  bad('scholar', 'https://scholar.evil.example/citations?user=AbCdEfGhIjKL');
  bad('scholar', 'AbCdEfGhIjKL');
});

test('website: an http(s) address, nothing else', () => {
  assert.equal(ok('website', 'https://lab.example.edu/~ayse'), 'https://lab.example.edu/~ayse');
  assert.equal(ok('website', 'lab.example.edu'), 'https://lab.example.edu/');
  bad('website', 'javascript:alert(1)');
  bad('website', 'ftp://example.org');
  bad('website', 'https://' + 'a'.repeat(300) + '.org');
});

test('Slack: a member ID, upper-cased', () => {
  assert.equal(ok('slack', 'u01abcd2efg'), 'U01ABCD2EFG');
  assert.equal(ok('slack', 'W012ABCDEF'), 'W012ABCDEF');
  bad('slack', '@ayse');
  bad('slack', 'https://rsg.slack.com/team/U01ABCD2EFG');
});

test('links render as addresses on their own sites', () => {
  assert.equal(linkHref('orcid', '0000-0002-1825-0097'), 'https://orcid.org/0000-0002-1825-0097');
  assert.equal(linkHref('github', 'octo-cat'), 'https://github.com/octo-cat');
  assert.equal(linkHref('scholar', 'AbCdEfGhIjKL'), 'https://scholar.google.com/citations?user=AbCdEfGhIjKL');
  assert.equal(slackDmHref('T0123ABCD', 'U01ABCD2EFG'), 'slack://user?team=T0123ABCD&id=U01ABCD2EFG');
});

test('the Slack ID is shown only when both people are members; other links to any signed-in viewer', () => {
  const links = { linkedin: 'https://www.linkedin.com/in/a', slack: 'U01ABCD2EFG' };
  assert.deepEqual(visibleLinks(links, { viewerIsMember: true, ownerIsMember: true }), links);
  assert.deepEqual(visibleLinks(links, { viewerIsMember: false, ownerIsMember: true }), { linkedin: links.linkedin });
  assert.deepEqual(visibleLinks(links, { viewerIsMember: true, ownerIsMember: false }), { linkedin: links.linkedin });
});
