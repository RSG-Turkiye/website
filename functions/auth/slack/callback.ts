import type { Env } from '../../_lib/auth';
import { getSessionUser, getBaseUrl, redirectResponse } from '../../_lib/auth';
import { clearLinkCookie, readLinkCookie, readSlackIdToken, setupPath } from '../../_lib/slack-link';

/** Finishes "link your Slack account": stores the member ID, nothing else. */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const base = getBaseUrl(request);
  const url = new URL(request.url);
  const saved = readLinkCookie(request);
  const lang = saved?.lang ?? 'en';
  const back = (note: string) => redirectResponse(`${base}${setupPath(lang, note)}`, { 'Set-Cookie': clearLinkCookie() });

  const user = await getSessionUser(request, env);
  if (!user) return back('failed');
  if (url.searchParams.get('error')) return back('cancelled');
  const code = url.searchParams.get('code');
  if (!saved || !code || url.searchParams.get('state') !== saved.state) return back('failed');
  if (!env.SLACK_CLIENT_ID || !env.SLACK_CLIENT_SECRET || !env.SLACK_TEAM_ID) return back('unavailable');

  let tokens: { ok?: boolean; id_token?: string };
  try {
    const res = await fetch('https://slack.com/api/openid.connect.token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.SLACK_CLIENT_ID,
        client_secret: env.SLACK_CLIENT_SECRET,
        code,
        redirect_uri: `${base}/auth/slack/callback`,
      }).toString(),
    });
    tokens = await res.json();
  } catch {
    return back('failed');
  }
  if (!tokens.ok || !tokens.id_token) return back('failed');

  const read = readSlackIdToken(tokens.id_token, { teamId: env.SLACK_TEAM_ID, clientId: env.SLACK_CLIENT_ID, nonce: saved.nonce });
  if (!read.ok) return back(read.reason === 'other_workspace' ? 'other_workspace' : 'failed');

  await env.DB.prepare(
    `INSERT INTO profile_links (user_id, kind, value) VALUES (?, 'slack', ?)
     ON CONFLICT (user_id, kind) DO UPDATE SET value = excluded.value`,
  ).bind(user.id, read.userId).run();
  return back('linked');
};
