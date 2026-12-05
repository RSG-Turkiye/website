import type { Env } from '../../_lib/auth';
import { jsonResponse } from '../../_lib/auth';
import { safeEqual } from '../../_lib/secret';

/**
 * workers/symposium-cron reports here at the end of every night, with the
 * names of the jobs that failed (none on a clean night). Stored as a
 * dispatch_runs row of kind 'nightly', which the admin banner reads
 * (functions/_lib/health.ts): before this, a failed archive or guide backup
 * showed only as a failed invocation in Cloudflare that nobody opened (#115).
 *
 * Only job labels are kept, never response text: a body from GitHub or an
 * endpoint could carry anything, and this table is read by the panel.
 */
const LABEL = /^[a-z][a-z ]{0,39}$/;

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!safeEqual(request.headers.get('X-Archive-Secret'), env.SYMPOSIUM_ARCHIVE_SECRET)) {
    return jsonResponse({ error: 'Forbidden', code: 'forbidden' }, 403);
  }
  let body: { failed?: unknown };
  try { body = await request.json(); } catch { return jsonResponse({ error: 'Malformed request', code: 'malformed_request' }, 400); }
  if (!body || !Array.isArray(body.failed)) return jsonResponse({ error: 'Malformed request', code: 'malformed_request' }, 400);
  const failed = body.failed.filter((x): x is string => typeof x === 'string' && LABEL.test(x)).slice(0, 20);
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    `INSERT INTO dispatch_runs (id, started_at, finished_at, kind, error) VALUES (?, ?, ?, 'nightly', ?)`,
  ).bind(crypto.randomUUID(), now, now, failed.length ? failed.join(', ') : null).run();
  return jsonResponse({ ok: true, failed: failed.length });
};
