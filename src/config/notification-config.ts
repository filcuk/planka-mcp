/**
 * Settings for the unread-notification hint appended to tool results.
 */
import { PlankaConfigError } from "../errors.js";

export const DEFAULT_NOTIFICATION_HINT_TTL_SECONDS = 60;

const FALSY_VALUES = new Set(["false", "0", "no", "off"]);

function readEnv(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value = env[name]?.trim();
  return value || undefined;
}

/**
 * Whether tool results get an unread-notification hint.
 * On by default; set PLANKA_NOTIFICATION_HINTS=false (or 0/no/off) to disable.
 */
export function isNotificationHintsEnabled(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  const raw = readEnv(env, "PLANKA_NOTIFICATION_HINTS");
  return raw === undefined || !FALSY_VALUES.has(raw.toLowerCase());
}

/**
 * How long the unread count is cached between tool calls, in seconds.
 * Set PLANKA_NOTIFICATION_HINT_TTL_SECONDS to override (default: 60; 0 = no cache).
 */
export function getNotificationHintTtlSeconds(
  env: NodeJS.ProcessEnv = process.env
): number {
  const raw = readEnv(env, "PLANKA_NOTIFICATION_HINT_TTL_SECONDS");
  if (!raw) {
    return DEFAULT_NOTIFICATION_HINT_TTL_SECONDS;
  }

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new PlankaConfigError(
      `Invalid PLANKA_NOTIFICATION_HINT_TTL_SECONDS: ${raw}. Must be a non-negative integer.`
    );
  }

  return parsed;
}
