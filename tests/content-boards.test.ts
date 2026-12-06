import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { boardSchema, boardsFor } from '../src/data/boards';

const dir = new URL('../src/content/boards/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
const read = (f: string) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));

test('every past board is a valid file named after its year', () => {
  assert.ok(files.length > 0);
  for (const f of files) {
    const data = boardSchema.parse(read(f));
    assert.equal(f, `${data.year}.json`, f);
  }
});

test('a past board holds names, roles and committees only, never an e-mail address or a photo', () => {
  for (const f of files) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    assert.doesNotMatch(src, /@/, f);
    assert.throws(() => boardSchema.parse({ ...read(f), members: [{ ...read(f).members[0], image: 'x.jpg' }] }), f);
  }
});

test('boards come newest first, members grouped by committee in the order written', () => {
  const m = (name: string, committee: string) => ({ name, role: { en: 'Member', tr: 'Üye' }, committee: { en: committee, tr: `${committee} TR` } });
  const out = boardsFor([
    { year: 2024, members: [m('A', 'Chair')] },
    { year: 2026, members: [m('B', 'Chair'), m('C', 'Webinar'), m('D', 'Chair')] },
  ], 'tr');
  assert.deepEqual(out.map((b) => b.year), [2026, 2024]);
  assert.deepEqual(out[0].committees.map((c) => [c.name, c.members.map((x) => x.name)]), [['Chair TR', ['B', 'D']], ['Webinar TR', ['C']]]);
  assert.equal(out[0].committees[0].members[0].role, 'Üye');
});

test('a year outside the group\'s life is refused', () => {
  const ok = { year: 2026, members: [{ name: 'A', role: { en: 'x', tr: 'y' }, committee: { en: 'x', tr: 'y' } }] };
  assert.doesNotThrow(() => boardSchema.parse(ok));
  assert.throws(() => boardSchema.parse({ ...ok, year: 1999 }));
  assert.throws(() => boardSchema.parse({ ...ok, members: [] }));
});
