export interface Env {
  SYMPOSIUM_DEPLOY_HOOK: string;
  /** Deploy hook of the main `website` Pages project. Its home page and
   * /events also decide "upcoming" at build time. */
  WEBSITE_DEPLOY_HOOK: string;
  /** Same value as the main site's SYMPOSIUM_ARCHIVE_SECRET Pages secret. */
  SYMPOSIUM_ARCHIVE_SECRET: string;
  ARCHIVE_URL: string;
  /** Main site's certificate retention endpoint; same secret as archive. */
  PURGE_URL: string;
  /** Main site's audit-log retention endpoint; same secret as archive. */
  AUDIT_PRUNE_URL: string;
  /** Main site's social plan reminders; same secret as archive. */
  SOCIAL_REMINDERS_URL: string;
  /** Main site's daily Instagram token refresh; same secret as archive. */
  SOCIAL_REFRESH_URL: string;
  /** The graduate guide's nightly jobs on the main site; same secret as archive. */
  GUIDE_IMPORT_URL: string;
  GUIDE_TOPICS_URL: string;
  GUIDE_WATCH_URL: string;
  GUIDE_BACKUP_URL: string;
  /** Where the night's result goes (functions/api/admin/nightly-report.ts), so
   * the admin banner can say a job failed; same secret as archive. */
  NIGHTLY_REPORT_URL: string;
}

/**
 * Rebuilds the symposium site once a day, after first folding any finished
 * edition's CMS overlay into the repo, and rebuilds the main site alongside it.
 *
 * The site is static, and which edition is "upcoming" is derived from the
 * clock at build time. Without a scheduled rebuild the site would keep
 * advertising the symposium as upcoming for as long as nobody pushed --
 * potentially months after it happened. Archiving runs first: an edition
 * that just finished must land in the repo (as a pull request, pending
 * human review) before the rebuild runs, or the rebuild ships without
 * whatever the CMS overlay was still carrying for it.
 *
 * The main site has the same problem on a smaller scale: its home page
 * "Event" card and /events list a symposium as upcoming until the next build,
 * and nothing rebuilt it except a push. After the 13th symposium that card
 * would have gone on announcing it to every visitor.
 */
export default {
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      tick(env).then(async (result) => {
        // The invocation status alone was the only failure signal, and nobody
        // opens Cloudflare to look at it (#115). The site is told first, so
        // the admin banner says which job failed; then the invocation fails
        // as before, which Workers Logs keeps.
        await report(env, result);
        if (failed(result)) throw new Error(summarise(result));
      }),
    );
  },

  /**
   * A plain GET triggers both calls and returns their result, so the
   * schedule can be checked by hand. Not reachable from the internet:
   * workers_dev is off and no route is bound, so this answers only under
   * `wrangler dev`.
   *
   * Unlike `scheduled` it reports failure as a 502 with the body rather than
   * throwing -- the two callers want different things. The scheduler needs a
   * failed invocation; a human needs to read what went wrong, and a stack
   * trace tells them less than the endpoints' own responses do.
   */
  async fetch(_request: Request, env: Env): Promise<Response> {
    const body = await tick(env);
    return new Response(
      JSON.stringify(
        {
          archive: parseIfJson(body.archive),
          purge: parseIfJson(body.purge),
          auditPrune: parseIfJson(body.auditPrune),
          socialReminders: parseIfJson(body.socialReminders),
          socialRefresh: parseIfJson(body.socialRefresh),
          guideImport: parseIfJson(body.guideImport),
          guideTopics: parseIfJson(body.guideTopics),
          guideWatch: parseIfJson(body.guideWatch),
          guideBackup: parseIfJson(body.guideBackup),
          rebuild: parseIfJson(body.rebuild),
          websiteRebuild: parseIfJson(body.websiteRebuild),
        },
        null,
        2,
      ),
      {
        status: failed(body) ? 502 : 200,
        headers: { 'Content-Type': 'application/json' },
      },
    );
  },
};

type Tick = {
  archive: string; purge: string; auditPrune: string; socialReminders: string; socialRefresh: string;
  guideImport: string; guideTopics: string; guideWatch: string; guideBackup: string; rebuild: string; websiteRebuild: string;
};

async function tick(env: Env): Promise<Tick> {
  // Archive first: a finished edition needs its pull request opened before
  // the rebuild runs, so a rebuild triggered by this same tick has the
  // freshest possible content once that PR is merged, and so an edition
  // that just finished is never advertised as upcoming by a rebuild that
  // ran ahead of its archive. Sequential rather than raced, so one failing
  // does not cancel the other's logging.
  const archive = await callArchive(env);
  // Certificate purge before the rebuilds, so the symposium home page loses
  // its certificates band the same night.
  const purge = await callSecretPost('purge', env.PURGE_URL, env);
  const auditPrune = await callSecretPost('audit prune', env.AUDIT_PRUNE_URL, env);
  const socialReminders = await callSecretPost('social reminders', env.SOCIAL_REMINDERS_URL, env);
  const socialRefresh = await callSecretPost('social token refresh', env.SOCIAL_REFRESH_URL, env);
  // The graduate guide: Form suggestions, OpenAlex topics, the announcement
  // pages, then the backup, so the backup holds tonight's topics.
  const guideImport = await callSecretPost('guide import', env.GUIDE_IMPORT_URL, env);
  const guideTopics = await callSecretPost('guide topics', env.GUIDE_TOPICS_URL, env);
  const guideWatch = await callSecretPost('guide watch', env.GUIDE_WATCH_URL, env);
  const guideBackup = await callSecretPost('guide backup', env.GUIDE_BACKUP_URL, env);
  const rebuild = await callRebuild('rebuild', env.SYMPOSIUM_DEPLOY_HOOK);
  const websiteRebuild = await callRebuild('website rebuild', env.WEBSITE_DEPLOY_HOOK);

  // Both results are returned rather than raised here: one failing must not
  // stop the other being reported, and the two callers differ on what to do
  // about it -- see `scheduled` and `fetch`.
  return { archive, purge, auditPrune, socialReminders, socialRefresh, guideImport, guideTopics, guideWatch, guideBackup, rebuild, websiteRebuild };
}

/** Job labels as the banner shows them; the order of the night. */
const LABELS: Record<keyof Tick, string> = {
  archive: 'archive', purge: 'certificate purge', auditPrune: 'audit prune',
  socialReminders: 'social reminders', socialRefresh: 'social token refresh',
  guideImport: 'guide import', guideTopics: 'guide topics', guideWatch: 'guide watch', guideBackup: 'guide backup',
  rebuild: 'symposium rebuild', websiteRebuild: 'website rebuild',
};

/** Never throws: a report that cannot be delivered must not hide the night's own result. */
async function report(env: Env, t: Tick): Promise<void> {
  if (!env.NIGHTLY_REPORT_URL) return;
  const failedJobs = (Object.keys(LABELS) as (keyof Tick)[]).filter((k) => t[k].startsWith('ERROR')).map((k) => LABELS[k]);
  try {
    const res = await fetch(env.NIGHTLY_REPORT_URL, {
      method: 'POST',
      headers: { 'X-Archive-Secret': env.SYMPOSIUM_ARCHIVE_SECRET, 'Content-Type': 'application/json' },
      body: JSON.stringify({ failed: failedJobs }),
    });
    console.log(`nightly report ${res.status}`);
  } catch (err) {
    console.log(`nightly report threw: ${String(err).slice(0, 300)}`);
  }
}

function failed(t: Tick): boolean {
  return [t.archive, t.purge, t.auditPrune, t.socialReminders, t.socialRefresh, t.guideImport, t.guideTopics, t.guideWatch, t.guideBackup, t.rebuild, t.websiteRebuild]
    .some((r) => r.startsWith('ERROR'));
}

function summarise(t: Tick): string {
  return (
    `tick failed -- archive: ${t.archive.slice(0, 120)} purge: ${t.purge.slice(0, 120)} audit prune: ${t.auditPrune.slice(0, 120)} ` +
    `social reminders: ${t.socialReminders.slice(0, 120)} social refresh: ${t.socialRefresh.slice(0, 120)} ` +
    `guide import: ${t.guideImport.slice(0, 120)} guide topics: ${t.guideTopics.slice(0, 120)} ` +
    `guide watch: ${t.guideWatch.slice(0, 120)} guide backup: ${t.guideBackup.slice(0, 120)} ` +
    `rebuild: ${t.rebuild.slice(0, 120)} website rebuild: ${t.websiteRebuild.slice(0, 120)}`
  );
}

/**
 * The two endpoints answer with JSON, but `call` deals in text so it can also
 * carry an ERROR string. Parse back where possible so the manual `fetch`
 * check reads as one document instead of JSON nested inside JSON -- being
 * readable by hand is the entire reason that handler exists.
 */
function parseIfJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
}

async function callArchive(env: Env): Promise<string> {
  try {
    const res = await fetch(env.ARCHIVE_URL, {
      method: 'POST',
      headers: { 'X-Archive-Secret': env.SYMPOSIUM_ARCHIVE_SECRET },
    });
    const body = await res.text();
    console.log(`archive ${res.status}: ${body.slice(0, 300)}`);
    return res.ok ? body : `ERROR ${res.status}: ${body.slice(0, 200)}`;
  } catch (err) {
    console.log(`archive threw: ${String(err).slice(0, 300)}`);
    return `ERROR: ${String(err).slice(0, 200)}`;
  }
}

/** POSTs to one of the main site's secret-gated maintenance endpoints. */
async function callSecretPost(label: string, url: string, env: Env): Promise<string> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'X-Archive-Secret': env.SYMPOSIUM_ARCHIVE_SECRET },
    });
    const body = await res.text();
    console.log(`${label} ${res.status}: ${body.slice(0, 300)}`);
    return res.ok ? body : `ERROR ${res.status}: ${body.slice(0, 200)}`;
  } catch (err) {
    console.log(`${label} threw: ${String(err).slice(0, 300)}`);
    return `ERROR: ${String(err).slice(0, 200)}`;
  }
}

async function callRebuild(label: string, hook: string | undefined): Promise<string> {
  // A missing hook is an error, not a skip: SYMPOSIUM_DEPLOY_HOOK once went
  // unset for months and the only sign was a grey "pending" line nobody read.
  if (!hook) {
    console.log(`${label}: no deploy hook configured`);
    return `ERROR: no deploy hook configured for ${label}`;
  }
  try {
    const res = await fetch(hook, { method: 'POST' });
    const body = await res.text();

    // Log all attempts: a silent scheduler is the failure mode this Worker
    // exists to end, so a 4xx or 5xx must be visible in `wrangler tail`.
    console.log(`${label} ${res.status}: ${body.slice(0, 300)}`);
    return res.ok ? body : `ERROR ${res.status}: ${body.slice(0, 200)}`;
  } catch (err) {
    console.log(`${label} threw: ${String(err).slice(0, 300)}`);
    return `ERROR: ${String(err).slice(0, 200)}`;
  }
}
