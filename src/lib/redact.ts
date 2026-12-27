/**
 * Helpers that keep secrets out of tool output.
 */
import { Config, NotificationService, Webhook } from "../schemas/entities.js";

/**
 * Notification service URLs (Apprise format) usually embed tokens, e.g.
 * `tgram://<bot-token>/<chat-id>`. Keep only the scheme and last 4 characters.
 */
export function redactServiceUrl(url: string): string {
  const match = url.match(/^([a-z][a-z0-9+.-]*):\/\/(.*)$/i);
  if (!match) return "***";
  const rest = match[2];
  const tail = rest.length > 8 ? rest.slice(-4) : "";
  return `${match[1]}://***${tail}`;
}

function toEventList(value: string | string[] | null | undefined) {
  if (value === null || value === undefined) return undefined;
  const list = Array.isArray(value) ? value : value.split(",");
  const trimmed = list.map((event) => event.trim()).filter(Boolean);
  return trimmed.length > 0 ? trimmed : undefined;
}

export function formatWebhook(webhook: Webhook) {
  return {
    id: webhook.id,
    name: webhook.name,
    url: webhook.url,
    hasAccessToken: Boolean(webhook.accessToken),
    events: toEventList(webhook.events),
    excludedEvents: toEventList(webhook.excludedEvents),
  };
}

export function formatNotificationService(service: NotificationService) {
  return {
    id: service.id,
    boardId: service.boardId ?? undefined,
    userId: service.userId ?? undefined,
    format: service.format,
    url: redactServiceUrl(service.url),
  };
}

export function formatConfig(config: Config) {
  return {
    smtpHost: config.smtpHost ?? null,
    smtpPort: config.smtpPort ?? null,
    smtpName: config.smtpName ?? null,
    smtpSecure: config.smtpSecure ?? null,
    smtpTlsRejectUnauthorized: config.smtpTlsRejectUnauthorized ?? null,
    smtpUser: config.smtpUser ?? null,
    hasSmtpPassword: Boolean(config.smtpPassword),
    smtpFrom: config.smtpFrom ?? null,
  };
}
