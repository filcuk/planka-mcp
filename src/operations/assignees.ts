/**
 * Resolve task assignees (usernames, names, or IDs) to user IDs.
 */
import {
  describeMembers,
  looksLikePlankaId,
  matchMember,
  MentionCandidate,
} from "../lib/mentions.js";

/** A task as tools accept it: a bare name, or a name with an assignee. */
export type TaskSpec = string | { name: string; assignee?: string | null };

export interface ResolvedTaskInput {
  name: string;
  assigneeUserId?: string;
}

export function taskSpecName(spec: TaskSpec): string {
  return typeof spec === "string" ? spec : spec.name;
}

export function taskSpecAssignee(spec: TaskSpec): string | undefined {
  if (typeof spec === "string") return undefined;
  const assignee = spec.assignee?.trim();
  return assignee ? assignee : undefined;
}

/** Whether resolving these specs needs the board's members. */
export function needsMemberLookup(specs: TaskSpec[]): boolean {
  return specs.some((spec) => {
    const assignee = taskSpecAssignee(spec);
    return assignee !== undefined && !looksLikePlankaId(assignee);
  });
}

/**
 * Resolve assignees for a batch of tasks. Returns an error message instead of
 * partial results so callers can refuse before creating anything.
 */
export function resolveTaskSpecs(
  specs: TaskSpec[],
  members: MentionCandidate[] | undefined,
  nothingCreated = "no tasks were created"
): { tasks: ResolvedTaskInput[] } | { error: string } {
  const tasks: ResolvedTaskInput[] = [];
  const problems: string[] = [];

  for (const spec of specs) {
    const name = taskSpecName(spec);
    const assignee = taskSpecAssignee(spec);
    if (!assignee) {
      tasks.push({ name });
      continue;
    }

    const resolved = resolveAssignee(assignee, members);
    if ("error" in resolved) {
      problems.push(`"${name}": ${resolved.error}`);
    } else {
      tasks.push({ name, assigneeUserId: resolved.userId });
    }
  }

  if (problems.length > 0) {
    return {
      error:
        `Could not resolve task assignees (${nothingCreated}): ${problems.join("; ")}. ` +
        `Board members: ${describeMembers(members ?? [])}`,
    };
  }
  return { tasks };
}

/**
 * Resolve one assignee reference. Numeric IDs pass through without a lookup.
 */
export function resolveAssignee(
  assignee: string,
  members: MentionCandidate[] | undefined
): { userId: string } | { error: string } {
  if (looksLikePlankaId(assignee) && !members) {
    return { userId: assignee.trim() };
  }

  const match = matchMember(assignee, members ?? []);
  if (match.status === "matched") return { userId: match.member.id };
  if (looksLikePlankaId(assignee)) return { userId: assignee.trim() };
  if (match.status === "ambiguous") {
    return {
      error: `"${assignee}" matches several members (${describeMembers(match.candidates)}); use a username`,
    };
  }
  return { error: `"${assignee}" is not a board member` };
}
