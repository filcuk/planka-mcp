/**
 * PLANKA @mention helpers.
 *
 * PLANKA notifies a user only when a comment contains `@[label](userId)`
 * (see server/utils/mentions.js upstream). Agents naturally write `@username`
 * or `@Full Name`; these helpers convert that into PLANKA markup.
 */

/** Same shape PLANKA parses: `@[label](id)`. */
export const MENTION_MARKUP_REGEX = /@\[([^\]\n]*)\]\(([^)\n]*)\)/g;

/** Sticky variant: matches markup starting exactly at `lastIndex`. */
const MARKUP_AT = new RegExp(MENTION_MARKUP_REGEX.source, "y");

/** Fenced code blocks and inline code spans are never rewritten. */
const CODE_REGEX = /```[\s\S]*?```|`[^`\n]*`/g;

const WORD_CHAR = /[A-Za-z0-9_]/;
const USERNAME_TOKEN = /^[A-Za-z0-9_.-]+/;

export interface MentionCandidate {
  id: string;
  name: string;
  username?: string | null;
}

export interface ResolvedMention {
  userId: string;
  username?: string;
  name?: string;
}

export interface MentionResolution {
  text: string;
  mentioned: ResolvedMention[];
  unresolved: string[];
}

export function toMentionMarkup(member: MentionCandidate): string {
  return `@[${member.username || member.name}](${member.id})`;
}

interface MatchKey {
  key: string;
  members: MentionCandidate[];
}

function buildMatchKeys(members: MentionCandidate[]): MatchKey[] {
  const byKey = new Map<string, MentionCandidate[]>();
  const add = (raw: string | null | undefined, member: MentionCandidate) => {
    const key = raw?.trim().toLowerCase();
    if (!key) return;
    const list = byKey.get(key) ?? [];
    if (!list.some((existing) => existing.id === member.id)) list.push(member);
    byKey.set(key, list);
  };

  for (const member of members) {
    add(member.username, member);
    add(member.name, member);
  }

  // Longest first so "@Filip Kraus" wins over "@filip".
  return [...byKey.entries()]
    .map(([key, list]) => ({ key, members: list }))
    .sort((a, b) => b.key.length - a.key.length);
}

function isBoundary(char: string | undefined): boolean {
  return char === undefined || !WORD_CHAR.test(char);
}

function resolveProse(
  prose: string,
  keys: MatchKey[],
  mentioned: Map<string, ResolvedMention>,
  unresolved: string[],
  membersById: Map<string, MentionCandidate>
): string {
  let output = "";
  let index = 0;

  while (index < prose.length) {
    const char = prose[index];
    if (char !== "@") {
      output += char;
      index += 1;
      continue;
    }

    // Existing markup: keep as-is.
    MARKUP_AT.lastIndex = index;
    const markupMatch = MARKUP_AT.exec(prose);
    if (markupMatch) {
      const userId = markupMatch[2];
      const member = membersById.get(userId);
      if (!mentioned.has(userId)) {
        mentioned.set(userId, {
          userId,
          username: member?.username ?? markupMatch[1],
          name: member?.name,
        });
      }
      output += markupMatch[0];
      index += markupMatch[0].length;
      continue;
    }

    // Emails and other `word@word` cases are not mentions.
    if (!isBoundary(prose[index - 1])) {
      output += char;
      index += 1;
      continue;
    }

    const rest = prose.slice(index + 1);
    const restLower = rest.toLowerCase();
    const hit = keys.find(
      ({ key }) => restLower.startsWith(key) && isBoundary(rest[key.length])
    );

    if (hit && hit.members.length === 1) {
      const member = hit.members[0];
      output += toMentionMarkup(member);
      if (!mentioned.has(member.id)) {
        mentioned.set(member.id, {
          userId: member.id,
          username: member.username ?? undefined,
          name: member.name,
        });
      }
      index += 1 + hit.key.length;
      continue;
    }

    const token = (rest.match(USERNAME_TOKEN)?.[0] ?? "").replace(/[.-]+$/, "");
    if (hit && hit.members.length > 1) {
      const label = rest.slice(0, hit.key.length);
      unresolved.push(`@${label} (ambiguous)`);
    } else if (token) {
      unresolved.push(`@${token}`);
    }
    output += char;
    index += 1;
  }

  return output;
}

/**
 * Convert plain `@username` / `@Full Name` mentions into PLANKA markup.
 * Unknown or ambiguous mentions are left untouched and reported.
 */
export function resolveMentions(
  text: string,
  members: MentionCandidate[]
): MentionResolution {
  const keys = buildMatchKeys(members);
  const membersById = new Map(members.map((member) => [member.id, member]));
  const mentioned = new Map<string, ResolvedMention>();
  const unresolved: string[] = [];

  let output = "";
  let cursor = 0;
  for (const match of text.matchAll(CODE_REGEX)) {
    const start = match.index ?? 0;
    output += resolveProse(
      text.slice(cursor, start),
      keys,
      mentioned,
      unresolved,
      membersById
    );
    output += match[0];
    cursor = start + match[0].length;
  }
  output += resolveProse(
    text.slice(cursor),
    keys,
    mentioned,
    unresolved,
    membersById
  );

  return {
    text: output,
    mentioned: [...mentioned.values()],
    unresolved: [...new Set(unresolved)],
  };
}

/**
 * Whether text contains an `@` that is not already PLANKA markup
 * (i.e. resolving it would need the board's members).
 */
export function hasPlainMentions(text: string): boolean {
  return resolveMentions(text, []).unresolved.length > 0;
}

/**
 * List mentions in comment text for display.
 */
export function extractMentions(
  text: string,
  usersById: Map<string, { name: string; username?: string | null }>
): ResolvedMention[] {
  const seen = new Map<string, ResolvedMention>();
  for (const match of text.matchAll(MENTION_MARKUP_REGEX)) {
    const userId = match[2];
    if (seen.has(userId)) continue;
    const user = usersById.get(userId);
    seen.set(userId, {
      userId,
      username: user?.username ?? match[1],
      name: user?.name,
    });
  }
  return [...seen.values()];
}

/** PLANKA IDs are numeric snowflake strings. */
export function looksLikePlankaId(value: string): boolean {
  return /^\d+$/.test(value.trim());
}

export type MemberMatch =
  | { status: "matched"; member: MentionCandidate }
  | { status: "ambiguous"; candidates: MentionCandidate[] }
  | { status: "unknown" };

/**
 * Match a person reference against board members. Accepts a user ID,
 * `@[label](userId)` markup, `@username` / `username`, or a full name
 * (all case-insensitive).
 */
export function matchMember(
  ref: string,
  members: MentionCandidate[]
): MemberMatch {
  const trimmed = ref.trim();
  const markup = trimmed.match(/^@\[[^\]\n]*\]\(([^)\n]*)\)$/);
  const id = markup?.[1] ?? trimmed;

  const byId = members.find((member) => member.id === id);
  if (byId) return { status: "matched", member: byId };

  const key = trimmed.replace(/^@/, "").toLowerCase();
  if (!key) return { status: "unknown" };

  const byUsername = members.filter(
    (member) => member.username?.toLowerCase() === key
  );
  if (byUsername.length === 1) return { status: "matched", member: byUsername[0] };

  const byName = members.filter((member) => member.name.toLowerCase() === key);
  if (byName.length === 1) return { status: "matched", member: byName[0] };
  if (byName.length > 1) return { status: "ambiguous", candidates: byName };

  return { status: "unknown" };
}

/** "Filip Kraus (@filip), Ana" — used in error messages. */
export function describeMembers(members: MentionCandidate[]): string {
  if (members.length === 0) return "(no board members)";
  return members
    .map((member) =>
      member.username ? `${member.name} (@${member.username})` : member.name
    )
    .join(", ");
}
