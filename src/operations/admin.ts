/**
 * Admin operations for PLANKA API: webhooks, notification services, instance config.
 */
import { plankaClient } from "../client.js";
import {
  BoardSchema,
  Config,
  NotificationService,
  Webhook,
} from "../schemas/entities.js";
import {
  ConfigResponse,
  NotificationServiceResponse,
  NotificationServicesIncludedSchema,
  SingleItemResponse,
  WebhookResponse,
  WebhooksResponse,
} from "../schemas/responses.js";
import {
  CreateWebhookSchema,
  UpdateWebhookSchema,
  CreateNotificationServiceSchema,
  UpdateNotificationServiceSchema,
  UpdateConfigSchema,
  CreateWebhookInput,
  UpdateWebhookInput,
  CreateNotificationServiceInput,
  UpdateNotificationServiceInput,
  UpdateConfigInput,
} from "../schemas/requests.js";

// Webhooks (instance-wide, admin only)

export async function getWebhooks(): Promise<Webhook[]> {
  const response = await plankaClient.get<unknown>("/api/webhooks");
  return WebhooksResponse.parse(response).items;
}

export async function createWebhook(input: CreateWebhookInput): Promise<Webhook> {
  const validated = CreateWebhookSchema.parse(input);
  const response = await plankaClient.post<unknown>("/api/webhooks", validated);
  return WebhookResponse.parse(response).item;
}

export async function updateWebhook(
  webhookId: string,
  input: UpdateWebhookInput
): Promise<Webhook> {
  const validated = UpdateWebhookSchema.parse(input);
  const response = await plankaClient.patch<unknown>(
    `/api/webhooks/${webhookId}`,
    validated
  );
  return WebhookResponse.parse(response).item;
}

export async function deleteWebhook(webhookId: string): Promise<void> {
  await plankaClient.delete(`/api/webhooks/${webhookId}`);
}

// Notification services (per board or per user)

const BoardItemResponse = SingleItemResponse(BoardSchema);

/**
 * List notification services for a user, a board, or every board in a project.
 * PLANKA exposes them only as `included` data on user/project responses.
 */
export async function getNotificationServices(target: {
  userId?: string;
  boardId?: string;
  projectId?: string;
}): Promise<NotificationService[]> {
  if (target.userId) {
    const response = await plankaClient.get<unknown>(
      `/api/users/${encodeURIComponent(target.userId)}`
    );
    const included = NotificationServicesIncludedSchema.parse(
      (response as Record<string, unknown>).included || {}
    );
    return included.notificationServices || [];
  }

  let projectId = target.projectId;
  if (target.boardId) {
    const board = BoardItemResponse.parse(
      await plankaClient.get<unknown>(`/api/boards/${target.boardId}`)
    ).item;
    projectId = board.projectId;
  }
  if (!projectId) {
    throw new Error("Provide userId, boardId, or projectId");
  }

  const response = await plankaClient.get<unknown>(`/api/projects/${projectId}`);
  const included = NotificationServicesIncludedSchema.parse(
    (response as Record<string, unknown>).included || {}
  );
  const services = included.notificationServices || [];
  return target.boardId
    ? services.filter((service) => service.boardId === target.boardId)
    : services;
}

export async function createNotificationService(
  parent: { boardId?: string; userId?: string },
  input: CreateNotificationServiceInput
): Promise<NotificationService> {
  const validated = CreateNotificationServiceSchema.parse(input);
  const path = parent.boardId
    ? `/api/boards/${parent.boardId}/notification-services`
    : `/api/users/${encodeURIComponent(parent.userId ?? "")}/notification-services`;
  const response = await plankaClient.post<unknown>(path, validated);
  return NotificationServiceResponse.parse(response).item;
}

export async function updateNotificationService(
  notificationServiceId: string,
  input: UpdateNotificationServiceInput
): Promise<NotificationService> {
  const validated = UpdateNotificationServiceSchema.parse(input);
  const response = await plankaClient.patch<unknown>(
    `/api/notification-services/${notificationServiceId}`,
    validated
  );
  return NotificationServiceResponse.parse(response).item;
}

export async function testNotificationService(
  notificationServiceId: string
): Promise<NotificationService> {
  const response = await plankaClient.post<unknown>(
    `/api/notification-services/${notificationServiceId}/test`,
    {}
  );
  return NotificationServiceResponse.parse(response).item;
}

export async function deleteNotificationService(
  notificationServiceId: string
): Promise<void> {
  await plankaClient.delete(`/api/notification-services/${notificationServiceId}`);
}

// Instance config (admin only)

export async function getConfig(): Promise<Config> {
  const response = await plankaClient.get<unknown>("/api/config");
  return ConfigResponse.parse(response).item;
}

export async function updateConfig(input: UpdateConfigInput): Promise<Config> {
  const validated = UpdateConfigSchema.parse(input);
  const response = await plankaClient.patch<unknown>("/api/config", validated);
  return ConfigResponse.parse(response).item;
}

export async function testSmtp(): Promise<Config> {
  const response = await plankaClient.post<unknown>("/api/config/test-smtp", {});
  return ConfigResponse.parse(response).item;
}
