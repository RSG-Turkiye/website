import { PLATFORMS, connectionStatus, connectionExpiry, type ConnectionRow, type Platform } from './connections';

/** The mail cron ticks every minute and writes dispatch_runs every tick, held or not. */
export const SCHEDULER_STALE_SECONDS = 10 * 60;

/**
 * The nightly Worker (workers/symposium-cron) reports once a night, at about
 * 01:17 UTC. Past a day and a half with no report, a night was missed.
 */
export const NIGHTLY_STALE_SECONDS = 36 * 3600;

export type HealthIssue =
  | { kind: 'connection'; platform: Platform; status: 'expiring' | 'broken'; expiresAt: number | null; lastError: string | null }
  | { kind: 'scheduler'; lastRunAt: number | null }
  /** Last night's maintenance jobs: some failed, or no report for too long (#115). */
  | { kind: 'nightly'; lastRunAt: number; failed: string[] };

export function healthIssues(input: {
  connections: ConnectionRow[];
  legacyGmail: boolean;
  lastRunAt: number | null;
  /** undefined = not measured (before migration 8e); null = never ran. */
  lastSocialRunAt: number | null | undefined;
  /** The nightly Worker's latest report; null or absent until it has reported once. */
  nightly?: { at: number; failed: string[] } | null;
  now: number;
}): HealthIssue[] {
  const issues: HealthIssue[] = [];
  for (const platform of PLATFORMS) {
    const row = input.connections.find((c) => c.platform === platform) ?? null;
    const status = connectionStatus(row, input.now, platform === 'gmail' && input.legacyGmail);
    if (status === 'broken' || status === 'expiring') {
      issues.push({
        kind: 'connection', platform, status,
        expiresAt: connectionExpiry(row),
        lastError: row?.last_error ?? null,
      });
    }
  }
  const runs = input.lastSocialRunAt === undefined ? [input.lastRunAt] : [input.lastRunAt, input.lastSocialRunAt];
  const stale = runs.some((t) => t === null || input.now - t > SCHEDULER_STALE_SECONDS);
  if (stale) {
    const seen = runs.filter((t): t is number => t !== null);
    issues.push({ kind: 'scheduler', lastRunAt: seen.length ? Math.min(...seen) : null });
  }
  // No report at all is not flagged: until the Worker is redeployed with the
  // report call there is nothing to read, and a banner that cries wolf from
  // the first day teaches people to ignore it.
  const n = input.nightly;
  if (n && (n.failed.length > 0 || input.now - n.at > NIGHTLY_STALE_SECONDS)) {
    issues.push({ kind: 'nightly', lastRunAt: n.at, failed: n.failed });
  }
  return issues;
}
