import type { Env } from '../../_lib/auth';
import { getSessionUser, getBaseUrl, redirectResponse } from '../../_lib/auth';
import { linkCookie, randomToken, setupPath, slackAuthorizeUrl } from '../../_lib/slack-link';

/** Starts "link your Slack account" (functions/_lib/slack-link.ts). */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const base = getBaseUrl(request);
  const lang = new URL(request.url).searchParams.get('lang') === 'tr' ? 'tr' : 'en';
  const user = await getSessionUser(request, env);
  if (!user) return redirectResponse(`${base}${lang === 'tr' ? '/tr' : ''}/login?next=${encodeURIComponent(setupPath(lang, 'start').split('?')[0])}`);
  if (!env.SLACK_CLIENT_ID || !env.SLACK_CLIENT_SECRET || !env.SLACK_TEAM_ID) return redirectResponse(`${base}${setupPath(lang, 'unavailable')}`);

  const state = randomToken();
  const nonce = randomToken();
  const to = slackAuthorizeUrl({ clientId: env.SLACK_CLIENT_ID, teamId: env.SLACK_TEAM_ID, redirectUri: `${base}/auth/slack/callback`, state, nonce });
  return redirectResponse(to, { 'Set-Cookie': linkCookie(`${state}.${nonce}.${lang}`) });
};
