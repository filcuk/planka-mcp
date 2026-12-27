/**
 * Unread-notification hint appended to tool results.
 *
 * Agents rarely call planka_get_notifications on their own, so every tool
 * result carries a one-line notice while unread notifications exist. The
 * unread state is cached briefly so normal tool use adds at most one
 * notifications request per TTL window. The hint never makes a tool fail.
 */
import {
  getNotificationHintTtlSeconds,
  isNotificationHintsEnabled,
} from "../config/notification-config.js";
import {
  getNotifications,
  NotificationWithCreator,
} from "../operations/notifications.js";

export const NOTIFICATION_TOOL_NAMES = new Set([
  "planka_get_notifications",
  "planka_mark_notifications_read",
]);

const MAX_LISTED = 3;

const TYPE_LABELS: Record<string, string> = {
  mentionInComment: "mention",
  commentCard: "comment",
  addMemberToCard: "added to card",
  moveCard: "card moved",
};

type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
};

let cache: { hint: string | null; expiresAt: number } | null = null;
let inflight: Promise<string | null> | null = null;

function describe(notification: NotificationWithCreator): string {
  const label = TYPE_LABELS[notification.type] ?? notification.type;
  const who = notification.creator?.name;
  const card = notification.data?.card;
  const cardName =
    card && typeof card === "object" && "name" in card
      ? String((card as { name?: unknown }).name ?? "")
      : "";
  return [label, who && `by ${who}`, cardName && `on "${cardName}"`]
    .filter(Boolean)
    .join(" ");
}

/**
 * Build the hint line, or null when nothing is unread.
 * Mentions are listed first since they usually need a reply.
 */
export function formatUnreadHint(
  notifications: NotificationWithCreator[]
): string | null {
  const unread = notifications.filter((notification) => !notification.isRead);
  if (unread.length === 0) return null;

  const ordered = [...unread].sort(
    (a, b) =>
      Number(b.type === "mentionInComment") - Number(a.type === "mentionInComment")
  );
  const listed = ordered.slice(0, MAX_LISTED).map(describe);
  const more = unread.length > MAX_LISTED ? `, +${unread.length - MAX_LISTED} more` : "";
  const noun = unread.length === 1 ? "notification" : "notifications";

  return (
    `Planka: ${unread.length} unread ${noun} (${listed.join(", ")}${more}). ` +
    "Call planka_get_notifications to review, reply on the card where needed, then planka_mark_notifications_read."
  );
}

/**
 * Current hint, served from cache within the TTL. Errors yield null.
 */
export async function getUnreadHint(
  env: NodeJS.ProcessEnv = process.env,
  now: () => number = Date.now
): Promise<string | null> {
  try {
    if (cache && now() < cache.expiresAt) return cache.hint;
    if (!inflight) {
      const ttlMs = getNotificationHintTtlSeconds(env) * 1000;
      inflight = getNotifications()
        .then((notifications) => {
          const hint = formatUnreadHint(notifications);
          cache = { hint, expiresAt: now() + ttlMs };
          return hint;
        })
        .finally(() => {
          inflight = null;
        });
    }
    return await inflight;
  } catch {
    return null;
  }
}

export function invalidateUnreadHint(): void {
  cache = null;
}

/**
 * Append the hint to a successful tool result. Notification tools reset the
 * cache instead, since they change or reveal the unread state themselves.
 */
export async function appendNotificationHint<T extends ToolResult>(
  toolName: string,
  result: T,
  env: NodeJS.ProcessEnv = process.env
): Promise<T> {
  if (NOTIFICATION_TOOL_NAMES.has(toolName)) {
    invalidateUnreadHint();
    return result;
  }
  if (result.isError || !isNotificationHintsEnabled(env)) {
    return result;
  }

  const hint = await getUnreadHint(env);
  if (!hint) return result;

  return {
    ...result,
    content: [...result.content, { type: "text" as const, text: hint }],
  };
}
