/**
 * A member's links on their profile: LinkedIn, ORCID, GitHub, Google Scholar,
 * a website, and their Slack member ID.
 *
 * The site does not carry messages between members. The links are where a
 * conversation goes instead: any signed-in visitor sees the first five, and
 * the Slack ID only reaches a viewer when both people are verified members,
 * because Slack is members-only and a button that opens a workspace the
 * viewer is not in would only confuse.
 *
 * Each link is stored in its shortest stable form (an ORCID iD, a GitHub
 * user name) and turned back into an address with linkHref, so a profile
 * cannot carry an arbitrary URL under a trusted label. Pure: tests and the
 * profile endpoints share it.
 */

export const LINK_KINDS = ['linkedin', 'orcid', 'github', 'scholar', 'website', 'slack'] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
export type Links = Partial<Record<LinkKind, string>>;

type Result = { ok: true; value: string | null } | { ok: false; error: string };

const MAX_URL = 200;

function asUrl(raw: string): URL | null {
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
}

/** ISO 7064 11,2: the last character of an ORCID iD checks the other fifteen. */
function orcidChecks(id: string): boolean {
  const digits = id.replace(/-/g, '');
  let total = 0;
  for (const ch of digits.slice(0, 15)) total = (total + Number(ch)) * 2;
  const check = (12 - (total % 11)) % 11;
  return digits[15] === (check === 10 ? 'X' : String(check));
}

export function normalizeLink(kind: LinkKind, input: string): Result {
  const raw = input.trim();
  if (!raw) return { ok: true, value: null };
  if (raw.length > MAX_URL) return { ok: false, error: `${kind}: too long` };

  switch (kind) {
    case 'linkedin': {
      if (/^[A-Za-z0-9-]{3,100}$/.test(raw)) return { ok: true, value: `https://www.linkedin.com/in/${raw}` };
      const u = asUrl(raw);
      const m = u && /(^|\.)linkedin\.com$/i.test(u.hostname) ? u.pathname.match(/^\/in\/([A-Za-z0-9%-]{3,100})\/?$/) : null;
      return m ? { ok: true, value: `https://www.linkedin.com/in/${m[1]}` } : { ok: false, error: 'LinkedIn: use your profile address (linkedin.com/in/...)' };
    }
    case 'orcid': {
      const m = raw.match(/(\d{4}-\d{4}-\d{4}-\d{3}[\dX])\/?$/i);
      const id = m?.[1].toUpperCase();
      return id && orcidChecks(id) ? { ok: true, value: id } : { ok: false, error: 'ORCID: use your iD (0000-0000-0000-0000)' };
    }
    case 'github': {
      const name = raw.replace(/^@/, '');
      const valid = (s: string) => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(s);
      if (valid(name)) return { ok: true, value: name };
      const u = asUrl(raw);
      const m = u && /^(www\.)?github\.com$/i.test(u.hostname) ? u.pathname.match(/^\/([^/]+)\/?$/) : null;
      return m && valid(m[1]) ? { ok: true, value: m[1] } : { ok: false, error: 'GitHub: use your user name or profile address' };
    }
    case 'scholar': {
      const u = asUrl(raw);
      const user = u && /^scholar\.google\.[a-z.]{2,8}$/i.test(u.hostname) && u.pathname === '/citations' ? u.searchParams.get('user') : null;
      return user && /^[A-Za-z0-9_-]{12}$/.test(user) ? { ok: true, value: user } : { ok: false, error: 'Google Scholar: use your profile address (scholar.google.com/citations?user=...)' };
    }
    case 'website': {
      const u = asUrl(raw);
      return u && (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') && u.href.length <= MAX_URL
        ? { ok: true, value: u.href }
        : { ok: false, error: 'Website: use an http or https address' };
    }
    case 'slack': {
      const id = raw.toUpperCase();
      return /^[UW][A-Z0-9]{8,12}$/.test(id) ? { ok: true, value: id } : { ok: false, error: 'Slack: use your member ID (starts with U)' };
    }
  }
}

/** The address a stored link opens. Slack has none of its own: see slackDmHref. */
export function linkHref(kind: Exclude<LinkKind, 'slack'>, value: string): string {
  switch (kind) {
    case 'orcid': return `https://orcid.org/${value}`;
    case 'github': return `https://github.com/${value}`;
    case 'scholar': return `https://scholar.google.com/citations?user=${value}`;
    default: return value;
  }
}

/** Slack's documented deep link for a direct message; it needs the workspace's team ID. */
export function slackDmHref(teamId: string, memberId: string): string {
  return `slack://user?team=${teamId}&id=${memberId}`;
}

/** What one viewer may see of a profile's links. */
export function visibleLinks(links: Links, who: { viewerIsMember: boolean; ownerIsMember: boolean }): Links {
  const { slack, ...rest } = links;
  return slack && who.viewerIsMember && who.ownerIsMember ? { ...rest, slack } : rest;
}
