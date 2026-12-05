import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { globSync } from 'node:fs';

// A blog post's description is its search snippet and link preview. Six
// imported posts carried the scraped webinar card ("Başlık: ... Sunucu: ...
// Özet: ...") cut off mid-word instead (#3).
const BLOG = new URL('../src/content/blog/', import.meta.url).pathname;

test('no blog description is a scraped webinar card', () => {
  const offenders = globSync('**/*.md', { cwd: BLOG }).filter((f) => {
    const m = /^description:\s*"?(.*?)"?\s*$/m.exec(readFileSync(BLOG + f, 'utf8'));
    return m && /^(Başlık|Title):|Sunucu:|Özet:|Presenter:|Abstract:/.test(m[1]);
  });
  assert.deepEqual(offenders, []);
});
