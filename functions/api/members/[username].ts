import type { Env } from '../../_lib/auth';
import { getSessionUser, jsonResponse } from '../../_lib/auth';
import { linkHref, slackDmHref, visibleLinks, type LinkKind, type Links } from '../../_lib/profile-links';

export const onRequestGet: PagesFunction<Env> = async ({ request, params, env }) => {
  const user = await getSessionUser(request, env);
  if (!user) return jsonResponse({ error: 'Not authenticated' }, 401);
  const username = (params.username as string)?.toLowerCase();
  if (!username) return jsonResponse({ error: 'Not found' }, 404);

  const profile = await env.DB.prepare(`
    SELECT
      p.user_id, p.username, p.display_name, p.avatar_url, p.institution, p.bio, p.is_public,
      u.is_member,
      (SELECT GROUP_CONCAT(ub.badge) FROM user_badges ub WHERE ub.user_id = p.user_id) AS badges_raw,
      (SELECT GROUP_CONCAT(ui.interest) FROM user_interests ui WHERE ui.user_id = p.user_id) AS interests_raw,
      COALESCE(
        (SELECT rh.rank FROM rank_history rh WHERE rh.user_id = p.user_id
         ORDER BY rh.computed_at DESC, rh.rowid DESC LIMIT 1),
        'seed'
      ) as current_rank,
      (SELECT GROUP_CONCAT(uab.badge_code) FROM user_achievement_badges uab WHERE uab.user_id = p.user_id) AS achievement_badges_raw
    FROM profiles p
    JOIN users u ON u.id = p.user_id
    WHERE p.username = ? AND p.is_public = 1
  `).bind(username).first<{
    username: string;
    display_name: string;
    avatar_url: string | null;
    institution: string | null;
    bio: string | null;
    is_public: number;
    is_member: number;
    badges_raw: string | null;
    interests_raw: string | null;
    current_rank: string;
    achievement_badges_raw: string | null;
    user_id: string;
  }>();

  if (!profile) return jsonResponse({ error: 'Not found' }, 404);

  // Any signed-in viewer gets the public links; the Slack link only when both
  // are verified members (visibleLinks) and the workspace is configured.
  const rows = await env.DB.prepare('SELECT kind, value FROM profile_links WHERE user_id = ?')
    .bind(profile.user_id).all<{ kind: LinkKind; value: string }>();
  const stored: Links = Object.fromEntries(rows.results.map((r) => [r.kind, r.value]));
  const shown = visibleLinks(stored, { viewerIsMember: user.is_member === 1, ownerIsMember: profile.is_member === 1 });
  const links: Partial<Record<LinkKind, string>> = {};
  for (const [kind, value] of Object.entries(shown) as [LinkKind, string][]) {
    if (kind === 'slack') {
      if (env.SLACK_TEAM_ID) links.slack = slackDmHref(env.SLACK_TEAM_ID, value);
    } else {
      links[kind] = linkHref(kind, value);
    }
  }

  return jsonResponse({
    member: {
      username: profile.username,
      display_name: profile.display_name,
      avatar_url: profile.avatar_url,
      institution: profile.institution,
      bio: profile.bio,
      is_member: profile.is_member === 1,
      badges: profile.badges_raw ? profile.badges_raw.split(',') : [],
      interests: profile.interests_raw ? profile.interests_raw.split(',') : [],
      rank: profile.current_rank,
      achievement_badges: profile.achievement_badges_raw ? profile.achievement_badges_raw.split(',') : [],
      links,
    },
    viewer_is_member: user.is_member === 1,
  });
};
