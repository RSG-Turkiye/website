// classify422 is the only thing standing between "the archive stamps a
// pull request still titled 'Snapshot the ... CMS content'" and "the cron
// alarms every day forever" -- see docs/superpowers/plans/2026-09-16-
// symposium-snapshot-to-git.md's Task 3b. GitHub's 422 body text is the only
// signal distinguishing "a pull request already exists" (recover it) from
// "no commits between main and this branch" (the content is already on
// main). Anything else must come back 'other' and keep today's throw-into-
// error behaviour, rather than being guessed at.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify422, openContentPR } from '../functions/_lib/github';
import { onRequestPost } from '../functions/api/admin/symposium/archive';

test('a pull request that already exists is classified as exists', () => {
  assert.equal(
    classify422('A pull request already exists for RSG-Turkiye:symposium-archive/2026.'),
    'exists'
  );
});

test('no commits between main and the branch is classified as no-commits', () => {
  assert.equal(
    classify422('No commits between main and symposium-archive/2026'),
    'no-commits'
  );
});

test('a real GitHub JSON error body is still classified from its message field', () => {
  assert.equal(
    classify422(JSON.stringify({ message: 'No commits between main and symposium-archive/2026', documentation_url: 'https://docs.github.com' })),
    'no-commits'
  );
  assert.equal(
    classify422(JSON.stringify({ message: 'A pull request already exists for RSG-Turkiye:symposium-archive/2026.', documentation_url: 'https://docs.github.com' })),
    'exists'
  );
});

test('an unrelated validation body is not guessed at', () => {
  assert.equal(
    classify422(JSON.stringify({ message: 'Validation Failed', errors: [{ field: 'title', code: 'missing_field' }] })),
    'other'
  );
});

// The two integration-level outcomes classify422 exists to unlock:
// recovering an open PR PATCHes it with the caller's own wording when the
// caller asks (retitle: true), and "no commits" comes back as its own
// OpenPrResult shape rather than a thrown error. A minimal fake fetch drives
// openContentPR for real, with no network and no real PR ever opened -- same
// approach as tests/github-content-pr.test.ts.
const env = { GITHUB_PAT: 'unused-fetch-is-stubbed' } as never;

test('recovering an already-open PR retitles it when the caller passes retitle: true', async () => {
  const patchRequests: Array<{ path: string; body: unknown }> = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    if (method === 'GET' && url.pathname.endsWith('/git/ref/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'base-sha' } }), { status: 200 });
    }
    if (method === 'POST' && url.pathname.endsWith('/git/refs')) {
      return new Response(JSON.stringify({}), { status: 201 });
    }
    if (method === 'GET' && url.pathname.includes('/contents/')) {
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    }
    if (method === 'PUT' && url.pathname.includes('/contents/')) {
      return new Response(JSON.stringify({ content: { sha: 'file-sha' } }), { status: 201 });
    }
    if (method === 'POST' && url.pathname.endsWith('/pulls')) {
      return new Response(
        JSON.stringify({ message: 'A pull request already exists for RSG-Turkiye:symposium-archive/2026.' }),
        { status: 422 }
      );
    }
    if (method === 'GET' && url.pathname.endsWith('/pulls')) {
      return new Response(
        JSON.stringify([{ html_url: 'https://github.com/RSG-Turkiye/website/pull/42' }]),
        { status: 200 }
      );
    }
    if (method === 'PATCH' && url.pathname.endsWith('/pulls/42')) {
      patchRequests.push({ path: url.pathname, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return new Response(JSON.stringify({}), { status: 200 });
    }
    throw new Error(`unexpected fake fetch: ${method} ${url}`);
  }) as never;

  try {
    const result = await openContentPR(
      {
        branchPrefix: 'symposium-archive',
        branchSlug: '2026',
        files: [{ path: 'a.json', content: '{}\n' }],
        title: 'Archive the 2026 symposium',
        prBody: 'Merge this promptly.',
        retitle: true,
      },
      env
    );
    assert.equal(result.success, true);
    if (result.success) assert.equal(result.prUrl, 'https://github.com/RSG-Turkiye/website/pull/42');
    assert.equal(patchRequests.length, 1, 'the recovered PR was retitled');
    assert.deepEqual(patchRequests[0].body, { title: 'Archive the 2026 symposium', body: 'Merge this promptly.' });
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('recovering an already-open PR does NOT retitle it when the caller passes retitle: false', async () => {
  // This is the snapshot side of the trap the archive side above exists to
  // avoid: a snapshot recovering an archive's still-open pull request must
  // never overwrite the archive's wording with its own snapshot wording.
  const patchRequests: Array<{ path: string; body: unknown }> = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    if (method === 'GET' && url.pathname.endsWith('/git/ref/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'base-sha' } }), { status: 200 });
    }
    if (method === 'POST' && url.pathname.endsWith('/git/refs')) {
      return new Response(JSON.stringify({}), { status: 201 });
    }
    if (method === 'GET' && url.pathname.includes('/contents/')) {
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    }
    if (method === 'PUT' && url.pathname.includes('/contents/')) {
      return new Response(JSON.stringify({ content: { sha: 'file-sha' } }), { status: 201 });
    }
    if (method === 'POST' && url.pathname.endsWith('/pulls')) {
      return new Response(
        JSON.stringify({ message: 'A pull request already exists for RSG-Turkiye:symposium-archive/2026.' }),
        { status: 422 }
      );
    }
    if (method === 'GET' && url.pathname.endsWith('/pulls')) {
      return new Response(
        JSON.stringify([{ html_url: 'https://github.com/RSG-Turkiye/website/pull/42' }]),
        { status: 200 }
      );
    }
    if (method === 'PATCH' && url.pathname.endsWith('/pulls/42')) {
      patchRequests.push({ path: url.pathname, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return new Response(JSON.stringify({}), { status: 200 });
    }
    throw new Error(`unexpected fake fetch: ${method} ${url}`);
  }) as never;

  try {
    const result = await openContentPR(
      {
        branchPrefix: 'symposium-archive',
        branchSlug: '2026',
        files: [{ path: 'a.json', content: '{}\n' }],
        title: 'Snapshot the 2026 symposium CMS content',
        prBody: 'A daily copy.',
        retitle: false,
      },
      env
    );
    assert.equal(result.success, true, 'the PR is still recovered even though it is not retitled');
    if (result.success) assert.equal(result.prUrl, 'https://github.com/RSG-Turkiye/website/pull/42');
    assert.equal(patchRequests.length, 0, 'retitle: false must never PATCH the recovered PR');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a failed retitle PATCH does not fail the recovery', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    if (method === 'GET' && url.pathname.endsWith('/git/ref/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'base-sha' } }), { status: 200 });
    }
    if (method === 'POST' && url.pathname.endsWith('/git/refs')) {
      return new Response(JSON.stringify({}), { status: 201 });
    }
    if (method === 'GET' && url.pathname.includes('/contents/')) {
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    }
    if (method === 'PUT' && url.pathname.includes('/contents/')) {
      return new Response(JSON.stringify({ content: { sha: 'file-sha' } }), { status: 201 });
    }
    if (method === 'POST' && url.pathname.endsWith('/pulls')) {
      return new Response(
        JSON.stringify({ message: 'A pull request already exists for RSG-Turkiye:symposium-archive/2026.' }),
        { status: 422 }
      );
    }
    if (method === 'GET' && url.pathname.endsWith('/pulls')) {
      return new Response(
        JSON.stringify([{ html_url: 'https://github.com/RSG-Turkiye/website/pull/42' }]),
        { status: 200 }
      );
    }
    if (method === 'PATCH' && url.pathname.endsWith('/pulls/42')) {
      return new Response(JSON.stringify({ message: 'Server Error' }), { status: 500 });
    }
    throw new Error(`unexpected fake fetch: ${method} ${url}`);
  }) as never;

  try {
    const result = await openContentPR(
      {
        branchPrefix: 'symposium-archive',
        branchSlug: '2026',
        files: [{ path: 'a.json', content: '{}\n' }],
        title: 'Archive the 2026 symposium',
        prBody: 'Merge this promptly.',
        retitle: true,
      },
      env
    );
    assert.equal(result.success, true, 'the PR still exists and is still what the caller needed');
    if (result.success) assert.equal(result.prUrl, 'https://github.com/RSG-Turkiye/website/pull/42');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('"no commits between" comes back as reason: no-commits, not a thrown error', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    if (method === 'GET' && url.pathname.endsWith('/git/ref/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'base-sha' } }), { status: 200 });
    }
    if (method === 'POST' && url.pathname.endsWith('/git/refs')) {
      return new Response(JSON.stringify({}), { status: 201 });
    }
    if (method === 'GET' && url.pathname.includes('/contents/')) {
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    }
    if (method === 'PUT' && url.pathname.includes('/contents/')) {
      return new Response(JSON.stringify({ content: { sha: 'file-sha' } }), { status: 201 });
    }
    if (method === 'POST' && url.pathname.endsWith('/pulls')) {
      return new Response(
        JSON.stringify({ message: 'No commits between main and symposium-archive/2026' }),
        { status: 422 }
      );
    }
    throw new Error(`unexpected fake fetch: ${method} ${url}`);
  }) as never;

  try {
    const result = await openContentPR(
      {
        branchPrefix: 'symposium-archive',
        branchSlug: '2026',
        files: [{ path: 'a.json', content: '{}\n' }],
        title: 'Archive the 2026 symposium',
        prBody: 'Merge this promptly.',
        retitle: true,
      },
      env
    );
    assert.equal(result.success, false);
    if (!result.success) assert.equal((result as { reason?: string }).reason, 'no-commits');
  } finally {
    globalThis.fetch = realFetch;
  }
});

// --- the archive route itself: 'no-commits' must retire a FINISHED edition
// and must not alarm a SNAPSHOT day -------------------------------------

type FakeRow = Record<string, unknown>;

/** A minimal env.DB good enough to drive functions/api/admin/symposium/archive.ts's
 * onRequestPost end to end: it dispatches on substrings of the SQL text rather
 * than trying to be a real SQLite engine, which is all this route's own
 * queries need. */
function fakeDb(editionsRows: FakeRow[]) {
  const runCalls: Array<{ sql: string; args: unknown[] }> = [];
  function makeStmt(sql: string, boundArgs: unknown[] = []) {
    return {
      sql,
      bind: (...args: unknown[]) => makeStmt(sql, args),
      all: async <T,>() => {
        if (sql.includes('FROM symposium_edition') && sql.includes('ORDER BY year ASC')) {
          return { results: editionsRows as unknown as T[] };
        }
        // The three fetchOverlayRows SELECTs: one speaker row is enough to
        // make renderArchive produce a file, so openContentPR is actually
        // reached; sessions/committee can stay empty.
        if (sql.includes('FROM symposium_speakers')) {
          return {
            results: [
              { id: 's1', slug: 'a-speaker', year: boundArgs[0], name: 'A Speaker', position: 'Chair', company: 'RSG', bio: 'bio', photo: 'p.jpg', linkedin: '', sort: 0 },
            ] as unknown as T[],
          };
        }
        return { results: [] as unknown as T[] };
      },
      run: async () => {
        runCalls.push({ sql, args: boundArgs });
        return { success: true, meta: {} };
      },
      first: async () => null,
    };
  }
  // A batch runs its statements in order, as D1 does; the audit row it
  // carries is left out of runCalls so the assertions see only the edition.
  const batch = async (stmts: { run(): Promise<unknown>; sql?: string }[]) => {
    for (const st of stmts) if (!st.sql?.includes('audit_log')) await st.run();
    return [];
  };
  return { DB: { prepare: (sql: string) => makeStmt(sql), batch } as never, runCalls };
}

function makeGithubFetch(markdownByYear: Record<number, string>) {
  return (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    if (method === 'GET' && /\/contents\/.*editions\/(\d+)\.md/.test(url.pathname)) {
      const year = Number(/editions\/(\d+)\.md/.exec(url.pathname)![1]);
      const markdown = markdownByYear[year];
      if (markdown === undefined) return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      return new Response(
        JSON.stringify({ content: Buffer.from(markdown, 'utf-8').toString('base64'), encoding: 'base64' }),
        { status: 200 }
      );
    }
    if (method === 'GET' && url.pathname.endsWith('/git/ref/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'base-sha' } }), { status: 200 });
    }
    if (method === 'POST' && url.pathname.endsWith('/git/refs')) {
      return new Response(JSON.stringify({}), { status: 201 });
    }
    if (method === 'GET' && url.pathname.includes('/contents/')) {
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    }
    if (method === 'PUT' && url.pathname.includes('/contents/')) {
      return new Response(JSON.stringify({ content: { sha: 'file-sha' } }), { status: 201 });
    }
    if (method === 'POST' && url.pathname.endsWith('/pulls')) {
      return new Response(
        JSON.stringify({ message: 'No commits between main and symposium-archive/branch' }),
        { status: 422 }
      );
    }
    throw new Error(`unexpected fake fetch: ${method} ${url}`);
  }) as never;
}

test('a FINISHED edition with no-commits stamps archived_at and reports archived-no-pr, not error', async () => {
  const year = 2020;
  const past = '2019-01-01';
  const editionsRows: FakeRow[] = [
    { year, registration_url: '', registration_deadline: null, abstract_url: '', abstract_deadline: null, venue_public: null, city_public: null, archived_pr_url: null, archived_at: null },
  ];
  const { DB, runCalls } = fakeDb(editionsRows);
  const env = {
    DB,
    GITHUB_PAT: 'unused-fetch-is-stubbed',
    SYMPOSIUM_ARCHIVE_SECRET: 'secret',
  } as never;
  const request = new Request('https://example.com/api/admin/symposium/archive', {
    method: 'POST',
    headers: { 'X-Archive-Secret': 'secret' },
  });

  const realFetch = globalThis.fetch;
  globalThis.fetch = makeGithubFetch({ [year]: `---\nstartDate: "${past}"\nendDate: "${past}"\n---\n` });
  try {
    const res = await onRequestPost({ request, env } as never);
    const payload = await res.json() as { ok: boolean; results: Array<{ year: number; status: string }> };

    assert.equal(payload.ok, true, 'a FINISHED no-commits edition must not raise anyError');
    assert.deepEqual(payload.results, [{ year, status: 'archived-no-pr' }]);

    const archivedAtUpdate = runCalls.find((c) => c.sql.includes('SET archived_at ='));
    assert.ok(archivedAtUpdate, 'archived_at was stamped');
    assert.equal(archivedAtUpdate!.args[1], year);
    assert.equal(typeof archivedAtUpdate!.args[0], 'number');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a SNAPSHOT day with no-commits reports snapshot-no-changes, not error, and stamps nothing', async () => {
  const year = 2099;
  const future = '2099-06-01';
  const editionsRows: FakeRow[] = [
    { year, registration_url: '', registration_deadline: null, abstract_url: '', abstract_deadline: null, venue_public: null, city_public: null, archived_pr_url: null, archived_at: null },
  ];
  const { DB, runCalls } = fakeDb(editionsRows);
  const env = {
    DB,
    GITHUB_PAT: 'unused-fetch-is-stubbed',
    SYMPOSIUM_ARCHIVE_SECRET: 'secret',
  } as never;
  const request = new Request('https://example.com/api/admin/symposium/archive', {
    method: 'POST',
    headers: { 'X-Archive-Secret': 'secret' },
  });

  const realFetch = globalThis.fetch;
  globalThis.fetch = makeGithubFetch({ [year]: `---\nstartDate: "${future}"\nendDate: "${future}"\n---\n` });
  try {
    const res = await onRequestPost({ request, env } as never);
    const payload = await res.json() as { ok: boolean; results: Array<{ year: number; status: string }> };

    assert.equal(payload.ok, true, 'a SNAPSHOT no-commits day must not raise anyError');
    assert.deepEqual(payload.results, [{ year, status: 'snapshot-no-changes' }]);
    assert.equal(runCalls.length, 0, 'no D1 write happens for an unfinished edition');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('an edition with no markdown stub yet is still copied, not silently skipped', async () => {
  // The first days of a new edition are when its content is most exposed: it
  // exists only in D1, and editions/<year>.md is a file somebody still has to
  // remember to commit. Gating the copy on that file left exactly that window
  // uncovered, and the reason appeared only in this run's log.
  //
  // makeGithubFetch is given no markdown for the year, so the stub lookup 404s.
  const year = 2099;
  const editionsRows: FakeRow[] = [
    { year, registration_url: '', registration_deadline: null, abstract_url: '', abstract_deadline: null, venue_public: null, city_public: null, archived_pr_url: null, archived_at: null },
  ];
  const { DB, runCalls } = fakeDb(editionsRows);
  const env = {
    DB,
    GITHUB_PAT: 'unused-fetch-is-stubbed',
    SYMPOSIUM_ARCHIVE_SECRET: 'secret',
  } as never;
  const request = new Request('https://example.com/api/admin/symposium/archive', {
    method: 'POST',
    headers: { 'X-Archive-Secret': 'secret' },
  });

  const realFetch = globalThis.fetch;
  globalThis.fetch = makeGithubFetch({});
  try {
    const res = await onRequestPost({ request, env } as never);
    const payload = await res.json() as { ok: boolean; results: Array<{ year: number; status: string }> };

    assert.equal(payload.ok, true, 'a missing stub is not a failed run');
    const statuses = payload.results.map((r) => r.status);
    assert.ok(statuses.includes('missing-edition-markdown'), 'the reason it cannot be archived is still reported');
    assert.ok(
      statuses.some((st) => st.startsWith('snapshot')),
      `the copy must still be attempted -- got ${JSON.stringify(statuses)}`,
    );
    assert.equal(runCalls.length, 0, 'an edition that cannot be dated is never stamped');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a file whose content already matches is not written again', async () => {
  // GitHub records a commit even when the content is byte-identical, and a
  // commit is enough to put the branch ahead of main and open a pull request.
  // A daily refresh with nothing new to say was producing an empty one every
  // night: +0/-0, no files, ahead_by 1. Skipping the write is what lets
  // openContentPR reach "No commits between" instead.
  const same = 'the same bytes\n';
  const puts: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    if (method === 'GET' && url.pathname.endsWith('/git/ref/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'base-sha' } }), { status: 200 });
    }
    if (method === 'POST' && url.pathname.endsWith('/git/refs')) {
      return new Response(JSON.stringify({}), { status: 422 });
    }
    if (method === 'GET' && url.pathname.includes('/contents/')) {
      return new Response(
        JSON.stringify({ sha: 'file-sha', content: Buffer.from(same, 'utf-8').toString('base64') }),
        { status: 200 }
      );
    }
    if (method === 'PUT' && url.pathname.includes('/contents/')) {
      puts.push(url.pathname);
      return new Response(JSON.stringify({ content: { sha: 'new-sha' } }), { status: 201 });
    }
    if (method === 'POST' && url.pathname.endsWith('/pulls')) {
      return new Response(
        JSON.stringify({ message: 'No commits between main and symposium-archive/2099' }),
        { status: 422 }
      );
    }
    throw new Error(`unexpected fake fetch: ${method} ${url}`);
  }) as never;

  try {
    const result = await openContentPR(
      {
        branchPrefix: 'symposium-archive',
        branchSlug: '2099',
        files: [{ path: 'a/b.json', content: same }],
        title: 'unchanged',
        prBody: 'unchanged',
        retitle: false,
      },
      env
    );
    assert.deepEqual(puts, [], 'no write may be issued when the bytes already match');
    assert.equal(result.success, false);
    assert.equal((result as { reason?: string }).reason, 'no-commits');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a file whose content differs is still written', async () => {
  const puts: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    if (method === 'GET' && url.pathname.endsWith('/git/ref/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'base-sha' } }), { status: 200 });
    }
    if (method === 'POST' && url.pathname.endsWith('/git/refs')) {
      return new Response(JSON.stringify({}), { status: 201 });
    }
    if (method === 'GET' && url.pathname.includes('/contents/')) {
      return new Response(
        JSON.stringify({ sha: 'file-sha', content: Buffer.from('old bytes\n', 'utf-8').toString('base64') }),
        { status: 200 }
      );
    }
    if (method === 'PUT' && url.pathname.includes('/contents/')) {
      puts.push(url.pathname);
      return new Response(JSON.stringify({ content: { sha: 'new-sha' } }), { status: 201 });
    }
    if (method === 'POST' && url.pathname.endsWith('/pulls')) {
      return new Response(JSON.stringify({ html_url: 'https://github.com/o/r/pull/7' }), { status: 201 });
    }
    throw new Error(`unexpected fake fetch: ${method} ${url}`);
  }) as never;

  try {
    const result = await openContentPR(
      {
        branchPrefix: 'symposium-archive',
        branchSlug: '2099',
        files: [{ path: 'a/b.json', content: 'new bytes\n' }],
        title: 'changed',
        prBody: 'changed',
        retitle: false,
      },
      env
    );
    assert.equal(puts.length, 1, 'a real change must still be written');
    assert.equal(result.success, true);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a freshly created branch that cannot answer yet falls back to base', async () => {
  // The branch is created in this same request, and GitHub's read of its ref
  // came back empty right afterwards. Without a fallback the comparison never
  // happens and the write goes out, recording a commit for bytes that were
  // already identical -- which is how an empty pull request opened on
  // 2026-09-16 even with the skip in place.
  const same = 'the same bytes\n';
  const puts: string[] = [];
  const refsRead: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    if (method === 'GET' && url.pathname.endsWith('/git/ref/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'base-sha' } }), { status: 200 });
    }
    if (method === 'POST' && url.pathname.endsWith('/git/refs')) {
      return new Response(JSON.stringify({}), { status: 201 });
    }
    if (method === 'GET' && url.pathname.includes('/contents/')) {
      const ref = url.searchParams.get('ref') ?? '';
      refsRead.push(ref);
      // The just-created branch cannot answer; base can.
      if (ref !== 'main') return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      return new Response(
        JSON.stringify({ sha: 'base-file-sha', content: Buffer.from(same, 'utf-8').toString('base64') }),
        { status: 200 }
      );
    }
    if (method === 'PUT' && url.pathname.includes('/contents/')) {
      puts.push(url.pathname);
      return new Response(JSON.stringify({ content: { sha: 'new-sha' } }), { status: 201 });
    }
    if (method === 'POST' && url.pathname.endsWith('/pulls')) {
      return new Response(
        JSON.stringify({ message: 'No commits between main and symposium-archive/2099' }),
        { status: 422 }
      );
    }
    throw new Error(`unexpected fake fetch: ${method} ${url}`);
  }) as never;

  try {
    const result = await openContentPR(
      {
        branchPrefix: 'symposium-archive',
        branchSlug: '2099',
        files: [{ path: 'a/b.json', content: same }],
        title: 'unchanged',
        prBody: 'unchanged',
        retitle: false,
      },
      env
    );
    assert.ok(refsRead.includes('main'), 'base must be consulted when the branch cannot answer');
    assert.deepEqual(puts, [], 'no write may be issued when base already holds these bytes');
    assert.equal((result as { reason?: string }).reason, 'no-commits');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a new file that exists on neither the branch nor base is still written', async () => {
  const puts: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    if (method === 'GET' && url.pathname.endsWith('/git/ref/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'base-sha' } }), { status: 200 });
    }
    if (method === 'POST' && url.pathname.endsWith('/git/refs')) {
      return new Response(JSON.stringify({}), { status: 201 });
    }
    if (method === 'GET' && url.pathname.includes('/contents/')) {
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    }
    if (method === 'PUT' && url.pathname.includes('/contents/')) {
      puts.push(url.pathname);
      return new Response(JSON.stringify({ content: { sha: 'new-sha' } }), { status: 201 });
    }
    if (method === 'POST' && url.pathname.endsWith('/pulls')) {
      return new Response(JSON.stringify({ html_url: 'https://github.com/o/r/pull/9' }), { status: 201 });
    }
    throw new Error(`unexpected fake fetch: ${method} ${url}`);
  }) as never;

  try {
    const result = await openContentPR(
      {
        branchPrefix: 'symposium-archive',
        branchSlug: '2099',
        files: [{ path: 'brand/new.json', content: 'first time\n' }],
        title: 'new',
        prBody: 'new',
        retitle: false,
      },
      env
    );
    assert.equal(puts.length, 1, 'a genuinely new file must still be written');
    assert.equal(result.success, true);
  } finally {
    globalThis.fetch = realFetch;
  }
});
