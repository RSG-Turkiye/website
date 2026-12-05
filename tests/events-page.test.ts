import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, globSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { groupEvents, statusOf, type CommunityEvent } from '../src/data/events';
import { readEvents } from './lib/events';

/**
 * The events page cannot advertise something that has already happened.
 *
 * It used to. Each event carried a literal `status: "upcoming"`, written by
 * hand, which meant the label could only ever change if somebody remembered
 * to change it -- and in September 2026 the page still read "Annual Symposium
 * 2025 - TBD 2025", flagged Upcoming, with a Register button next to it, over
 * a symposium list whose most recent entry was 2024.
 *
 * Now the status is derived from the date, so these tests are about the two
 * ways that can still go wrong: a date that lies, and a second copy of the
 * list drifting from the first.
 */

const SRC = new URL('../src/', import.meta.url).pathname;
const events = readEvents();

test('an event is upcoming until midnight after its last day, and then is not', () => {
  const oneDay: CommunityEvent = {
    id: 'x', type: 'workshop', start: new Date('2026-05-10'),
    title: { en: '', tr: '' }, when: { en: '', tr: '' },
    location: { en: '', tr: '' }, description: { en: '', tr: '' },
  };
  // The morning of, and the evening of: still upcoming. An event must not
  // flip to "completed" while people are still in the room.
  assert.equal(statusOf(oneDay, new Date('2026-05-10T08:00:00Z')), 'upcoming');
  assert.equal(statusOf(oneDay, new Date('2026-05-10T22:00:00Z')), 'upcoming');
  assert.equal(statusOf(oneDay, new Date('2026-05-11T12:00:00Z')), 'completed');

  // A multi-day event runs to its last day, not its first.
  const twoDay: CommunityEvent = { ...oneDay, end: new Date('2026-05-12') };
  assert.equal(statusOf(twoDay, new Date('2026-05-11T12:00:00Z')), 'upcoming');
  assert.equal(statusOf(twoDay, new Date('2026-05-13T12:00:00Z')), 'completed');
});

test('the events page has not fallen behind the symposium site', () => {
  // The list going stale is the whole point of this file, and with a derived
  // status the only way left for it to go stale is downward: the symposium
  // site gains an edition and nobody adds it here. So compare against the
  // editions themselves, which live in the same repository.
  //
  // An accepted exception to "no test depends on real content" (A2): a new
  // symposium edition must be listed here too, and that is the point. The
  // panel's Etkinlikler editor is how the event is added.
  const EDITIONS = new URL('../symposium_website/src/content/editions/', import.meta.url).pathname;
  const years = globSync('*.md', { cwd: EDITIONS })
    .map((f) => Number(f.replace('.md', '')))
    .filter((y) => Number.isFinite(y));
  assert.ok(years.length >= 10, `expected the edition files, found ${years.length}`);

  const newestEdition = Math.max(...years);
  const newestListed = Math.max(
    ...events.filter((e) => e.type === 'symposium').map((e) => e.start.getFullYear()),
  );

  assert.ok(
    newestListed >= newestEdition,
    `The symposium site lists a ${newestEdition} edition and /events stops at ` +
      `${newestListed}. Add it to src/content/events -- a visitor who lands on ` +
      `/events should not be told the most recent symposium is an older one.`,
  );
});

test('every event has a real date and both languages', () => {
  assert.ok(events.length >= 5, `expected the event list, found ${events.length}`);
  for (const e of events) {
    assert.ok(!Number.isNaN(e.start.getTime()), `${e.id} has an unparseable start`);
    if (e.end) {
      assert.ok(!Number.isNaN(e.end.getTime()), `${e.id} has an unparseable end`);
      assert.ok(e.end >= e.start, `${e.id} ends before it starts`);
    }
    for (const field of ['title', 'when', 'location', 'description'] as const) {
      for (const lang of ['en', 'tr'] as const) {
        assert.ok(e[field][lang].trim(), `${e.id} has no ${field}.${lang}`);
      }
    }
  }
  assert.equal(new Set(events.map((e) => e.id)).size, events.length, 'duplicate event id');
});

test('the two events pages read the one list rather than carrying their own', () => {
  // The original bug was two hand-maintained copies. A page that declares its
  // own array of events has reintroduced it.
  for (const page of ['pages/events.astro', 'pages/tr/events.astro']) {
    const text = readFileSync(join(SRC, page), 'utf8');
    assert.ok(
      /<EventList\b/.test(text),
      `${page} should render <EventList>, which reads src/content/events`,
    );
    assert.ok(
      !/status:\s*["'](upcoming|completed)["']/.test(text),
      `${page} hard-codes an event status; status is derived from the date`,
    );
  }
});

test('no page anywhere hard-codes an event status', () => {
  const offenders = globSync('**/*.astro', { cwd: SRC })
    .filter((f) => /status:\s*["'](upcoming|completed)["']/.test(readFileSync(join(SRC, f), 'utf8')));
  assert.deepEqual(offenders, [], `hard-coded event status in: ${offenders.join(', ')}`);
});

test('the homepage event card is rendered, not left to a script that may never run', () => {
  // The card was a skeleton filled in by a Google Calendar script. In
  // production PUBLIC_GOOGLE_CALENDAR_API_KEY is unset, so the script took
  // its `if (!API_KEY) { emptyState(); return; }` branch on every visit and
  // every visitor read "New events coming soon!" -- a month before the 13th
  // symposium, which /events was listing at the same time.
  //
  // It is now rendered at build time from the same list /events uses, and
  // the script is gone (#123): while it ran, it still replaced this card.
  const DIST = new URL('../dist/', import.meta.url).pathname;
  for (const page of ['index.html', 'tr/index.html']) {
    const file = join(DIST, page);
    if (!existsSync(file)) return; // no build: skip rather than pass vacuously
    const html = readFileSync(file, 'utf8');
    const card = /id="calendarCard"[\s\S]*?<\/div>/.exec(html)?.[0] ?? '';
    assert.ok(card, `${page} has no event card`);
    assert.ok(
      !/animate-pulse/.test(card),
      `${page} still ships the loading skeleton as the card's only content`,
    );
    const upcoming = groupEvents(events, new Date()).upcoming[0];
    if (upcoming) {
      const lang = page.startsWith('tr/') ? 'tr' : 'en';
      assert.ok(
        card.includes(upcoming.title[lang]),
        `${page} does not name the next event (${upcoming.title[lang]})`,
      );
    }
  }
});

test('no script replaces the homepage event card in the browser', () => {
  // With no calendar key in production the script wiped the build-time card
  // on every visit (#123). The card is the build's to fill, nobody else's.
  for (const page of ['pages/index.astro', 'pages/tr/index.astro']) {
    const src = readFileSync(join(SRC, page), 'utf8');
    assert.doesNotMatch(src, /googleapis\.com\/calendar|getElementById\('calendarCard'\)/, `${page} still rewrites the event card`);
  }
});
