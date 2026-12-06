/**
 * "Link your Slack account": Sign in with Slack (OpenID Connect), used only
 * to learn a signed-in member's Slack member ID so the profile's
 * "Message on Slack" button works without anyone hunting for that ID.
 *
 * The flow asks for `openid profile` and nothing else. The ID token comes
 * straight from Slack's token endpoint over TLS, in exchange for the code
 * and the client secret, so it is read without checking its signature
 * (OpenID Connect Core 3.1.3.7); its issuer, audience, expiry, nonce and
 * workspace are still checked. The access token that comes with it is
 * dropped: the site keeps only the member ID, in profile_links.
 *
 * A random state and nonce travel in a ten-minute cookie only /auth/slack
 * sees, so a link cannot be completed from someone else's browser.
 *
 * The Slack app is "RSG-Türkiye Website" in the RSG-Turkey workspace
 * (api.slack.com/apps). Its client ID is SLACK_CLIENT_ID in wrangler.toml;
 * SLACK_CLIENT_SECRET is a Pages secret. Without both, the profile form
 * keeps the manual member-ID box and the button says it is not set up.
 */

export const LINK_COOKIE = 'rsg_slack_link';

export function slackAuthorizeUrl(o: { clientId: string; teamId: string; redirectUri: string; state: string; nonce: string }): string {
  const q = new URLSearchParams({
    response_type: 'code',
    scope: 'openid profile',
    client_id: o.clientId,
    redirect_uri: o.redirectUri,
    state: o.state,
    nonce: o.nonce,
    team: o.teamId,
  });
  return `https://slack.com/openid/connect/authorize?${q}`;
}

type Read = { ok: true; userId: string } | { ok: false; reason: 'malformed' | 'issuer' | 'audience' | 'expired' | 'nonce' | 'other_workspace' };

export function readSlackIdToken(token: string, o: { teamId: string; clientId: string; nonce: string }, now = Math.floor(Date.now() / 1000)): Read {
  let c: Record<string, unknown>;
  try {
    const part = token.split('.')[1];
    if (!part) return { ok: false, reason: 'malformed' };
    c = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0))));
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (c.iss !== 'https://slack.com') return { ok: false, reason: 'issuer' };
  if (c.aud !== o.clientId) return { ok: false, reason: 'audience' };
  if (typeof c.exp !== 'number' || c.exp < now) return { ok: false, reason: 'expired' };
  if (c.nonce !== o.nonce) return { ok: false, reason: 'nonce' };
  if (c['https://slack.com/team_id'] !== o.teamId) return { ok: false, reason: 'other_workspace' };
  const userId = c['https://slack.com/user_id'];
  if (typeof userId !== 'string' || !/^[UW][A-Z0-9]{8,12}$/.test(userId)) return { ok: false, reason: 'malformed' };
  return { ok: true, userId };
}

export const linkCookie = (value: string) => `${LINK_COOKIE}=${value}; Path=/auth/slack; HttpOnly; Secure; SameSite=Lax; Max-Age=600`;
export const clearLinkCookie = () => `${LINK_COOKIE}=; Path=/auth/slack; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

/** state.nonce.lang, as login wrote it; null when absent or not that shape. */
export function readLinkCookie(request: Request): { state: string; nonce: string; lang: 'en' | 'tr' } | null {
  const raw = (request.headers.get('Cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${LINK_COOKIE}=`));
  const m = raw?.slice(LINK_COOKIE.length + 1).match(/^([A-Za-z0-9_-]{1,64})\.([A-Za-z0-9_-]{1,64})\.(en|tr)$/);
  return m ? { state: m[1], nonce: m[2], lang: m[3] as 'en' | 'tr' } : null;
}

export function randomToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Where the member lands afterwards: their profile form, with a note. */
export const setupPath = (lang: 'en' | 'tr', note: string) => `${lang === 'tr' ? '/tr' : ''}/account/setup/?slack=${note}`;
