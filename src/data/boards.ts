/**
 * Past boards: who ran RSG-Türkiye in each year, one JSON file per year in
 * src/content/boards (2026.json). /about shows the committees serving now
 * (src/content/committees); these files keep each year's roster after the
 * next team replaces those profiles, and /about/past-boards lists them.
 *
 * Name, role and committee only. Photos, education and social links stay on
 * the current profiles, published with each member's consent; an archive
 * page is not the place to keep showing them after someone leaves.
 *
 * Handover: before the outgoing team hands over, it adds its own year here
 * in the panel (İçerik › Topluluk › Geçmiş yönetimler). Files are only ever
 * added; a year is not rewritten by a later team except to correct it.
 *
 * No astro:content import, so node tests can use it; the loader is
 * src/lib/get-boards.ts.
 */

import { z } from "astro/zod";

type Lang = "en" | "tr";

const said = z.string().min(1).regex(/\S/, "Write something, not only spaces");
const filled = z.object({ en: said, tr: said }).strict();

const boardMemberSchema = z
  .object({
    name: said,
    role: filled,
    committee: filled,
  })
  .strict();

export const boardSchema = z
  .object({
    /** The calendar year the team served; the group was founded in 2011. */
    year: z.number().int().min(2011).max(2100),
    members: z.array(boardMemberSchema).min(1),
  })
  .strict();

export type BoardEntry = z.infer<typeof boardSchema>;

export interface Board {
  year: number;
  committees: { name: string; members: { name: string; role: string }[] }[];
}

/** Newest year first; within a year, committees in the order their first
 * member is written, and members in the order written. */
export function boardsFor(list: BoardEntry[], lang: Lang): Board[] {
  return [...list]
    .sort((a, b) => b.year - a.year)
    .map((b) => {
      const byCommittee = new Map<string, { name: string; members: { name: string; role: string }[] }>();
      for (const m of b.members) {
        const key = m.committee.en;
        if (!byCommittee.has(key)) byCommittee.set(key, { name: m.committee[lang], members: [] });
        byCommittee.get(key)!.members.push({ name: m.name, role: m.role[lang] });
      }
      return { year: b.year, committees: [...byCommittee.values()] };
    });
}
