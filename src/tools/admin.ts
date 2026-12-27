/**
 * Admin tools for PLANKA MCP server: webhooks, notification services, instance config.
 * All are disabled in the default client config. Secrets are never echoed back.
 */
import {
  getWebhooks,
  createWebhook,
  updateWebhook,
  deleteWebhook,
  getNotificationServices,
  createNotificationService,
  updateNotificationService,
  testNotificationService,
  deleteNotificationService,
  getConfig,
  updateConfig,
  testSmtp,
} from "../operations/admin.js";
import { NotificationServiceFormatSchema } from "../schemas/entities.js";
import {
  CreateWebhookSchema,
  UpdateWebhookSchema,
  CreateNotificationServiceSchema,
  UpdateNotificationServiceSchema,
  UpdateConfigSchema,
} from "../schemas/requests.js";
import {
  formatConfig,
  formatNotificationService,
  formatWebhook,
} from "../lib/redact.js";
import { PlankaError } from "../errors.js";
import type { ZodError } from "zod";
import { defineTool } from "./types.js";

function handleError(error: unknown) {
  if (error instanceof PlankaError) {
    return {
      content: [{ type: "text" as const, text: `Error: ${error.message}` }],
      isError: true,
    };
  }
  throw error;
}

const ADMIN_HINT =
  "This requires an admin account. PLANKA answers 404 to non-admins on instance-level endpoints, so a 'not found' here usually means missing rights.";

/**
 * For instance-level endpoints (no resource ID in the path), PLANKA reports
 * missing admin rights as 404 or 403. Add a hint so agents don't chase a
 * non-existent resource.
 */
function handleAdminError(error: unknown) {
  if (
    error instanceof PlankaError &&
    (error.status === 403 || error.status === 404)
  ) {
    return {
      content: [
        { type: "text" as const, text: `Error: ${error.message}. ${ADMIN_HINT}` },
      ],
      isError: true,
    };
  }
  return handleError(error);
}

function errorResult(text: string) {
  return {
    content: [{ type: "text" as const, text: `Error: ${text}` }],
    isError: true,
  };
}

function zodErrorResult(error: ZodError) {
  return errorResult(
    error.issues
      .map((issue) =>
        issue.path.length > 0
          ? `${issue.path.join(".")}: ${issue.message}`
          : issue.message
      )
      .join("; ")
  );
}

function jsonResult(payload: unknown) {
  return {
    content: [
      { type: "text" as const, text: JSON.stringify(payload, null, 2) },
    ],
  };
}

function pickDefined<T extends Record<string, unknown>>(params: T, keys: (keyof T)[]) {
  const picked: Record<string, unknown> = {};
  for (const key of keys) {
    if (params[key] !== undefined) picked[key as string] = params[key];
  }
  return picked;
}

function countDefined(...values: unknown[]): number {
  return values.filter((value) => value !== undefined).length;
}

const eventListSchema = {
  type: ["array", "null"],
  items: { type: "string" },
};

// Webhooks

export const getWebhooksTool = defineTool(
  "read",
  {
    name: "planka_get_webhooks",
    description:
      "Admin: list instance webhooks. Access tokens are never returned, only whether one is set.",
    inputSchema: { type: "object" as const, properties: {} },
    handler: async () => {
      try {
        const webhooks = await getWebhooks();
        return jsonResult({
          webhookCount: webhooks.length,
          webhooks: webhooks.map(formatWebhook),
        });
      } catch (error) {
        return handleAdminError(error);
      }
    },
  },
  { defaultEnabled: false }
);

export const modifyWebhooksTool = defineTool(
  "modify",
  {
    name: "planka_modify_webhooks",
    description:
      "Admin: create or update instance webhooks. PLANKA POSTs events to the URL, sending accessToken as a bearer token. Leave events empty to receive all events.",
    inputSchema: {
      type: "object" as const,
      properties: {
        action: {
          type: "string",
          enum: ["create", "update"],
          description: "Action to perform",
        },
        webhookId: {
          type: "string",
          description: "Webhook ID (required for update)",
        },
        name: {
          type: "string",
          description: "Webhook name (required for create)",
        },
        url: {
          type: "string",
          description: "Target URL (required for create)",
        },
        accessToken: {
          type: ["string", "null"],
          description: "Bearer token sent to the target (null clears it)",
        },
        events: {
          ...eventListSchema,
          description:
            "Events that trigger the webhook, e.g. cardCreate, cardUpdate (null = all)",
        },
        excludedEvents: {
          ...eventListSchema,
          description: "Events to exclude, e.g. userCreate",
        },
      },
      required: ["action"],
    },
    handler: async (params: {
      action: "create" | "update";
      webhookId?: string;
      name?: string;
      url?: string;
      accessToken?: string | null;
      events?: string[] | null;
      excludedEvents?: string[] | null;
    }) => {
      try {
        const fields = pickDefined(params, [
          "name",
          "url",
          "accessToken",
          "events",
          "excludedEvents",
        ]);

        if (params.action === "create") {
          const parsed = CreateWebhookSchema.safeParse(fields);
          if (!parsed.success) return zodErrorResult(parsed.error);
          try {
            const webhook = await createWebhook(parsed.data);
            return jsonResult({ success: true, webhook: formatWebhook(webhook) });
          } catch (error) {
            return handleAdminError(error);
          }
        }

        if (params.action !== "update") {
          return errorResult(`Unknown action '${params.action}'`);
        }
        if (!params.webhookId) {
          return errorResult("webhookId is required for update action");
        }
        if (Object.keys(fields).length === 0) {
          return errorResult("Provide at least one field to update");
        }

        const parsed = UpdateWebhookSchema.safeParse(fields);
        if (!parsed.success) return zodErrorResult(parsed.error);
        const webhook = await updateWebhook(params.webhookId, parsed.data);
        return jsonResult({ success: true, webhook: formatWebhook(webhook) });
      } catch (error) {
        return handleError(error);
      }
    },
  },
  { defaultEnabled: false }
);

export const deleteWebhookTool = defineTool("delete", {
  name: "planka_delete_webhook",
  description: "Admin: delete an instance webhook.",
  inputSchema: {
    type: "object" as const,
    properties: {
      webhookId: { type: "string", description: "Webhook ID to delete" },
    },
    required: ["webhookId"],
  },
  handler: async (params: { webhookId: string }) => {
    try {
      await deleteWebhook(params.webhookId);
      return jsonResult({ success: true, message: `Webhook ${params.webhookId} deleted` });
    } catch (error) {
      return handleError(error);
    }
  },
});

// Notification services

export const modifyNotificationServicesTool = defineTool(
  "modify",
  {
    name: "planka_modify_notification_services",
    description:
      "List, create, update, or test notification services (Apprise URLs such as Slack, Telegram, email) for a board or a user. Board services require project manager permissions. Service URLs are redacted in output because they usually contain tokens.",
    inputSchema: {
      type: "object" as const,
      properties: {
        action: {
          type: "string",
          enum: ["list", "create", "update", "test"],
          description:
            "list: services for userId, boardId, or projectId. create: on boardId or userId. update/test: by notificationServiceId",
        },
        boardId: {
          type: "string",
          description: "Board ID (list or create)",
        },
        userId: {
          type: "string",
          description:
            'User ID (list or create; "me" works for list, use a real ID for create)',
        },
        projectId: {
          type: "string",
          description: "Project ID (list board services across the project)",
        },
        notificationServiceId: {
          type: "string",
          description: "Notification service ID (required for update and test)",
        },
        url: {
          type: "string",
          description: "Apprise service URL (required for create)",
        },
        format: {
          type: "string",
          enum: NotificationServiceFormatSchema.options,
          description: "Message format (required for create)",
        },
      },
      required: ["action"],
    },
    handler: async (params: {
      action: "list" | "create" | "update" | "test";
      boardId?: string;
      userId?: string;
      projectId?: string;
      notificationServiceId?: string;
      url?: string;
      format?: string;
    }) => {
      try {
        if (params.action === "list") {
          if (countDefined(params.userId, params.boardId, params.projectId) !== 1) {
            return errorResult("Provide exactly one of userId, boardId, or projectId");
          }
          const services = await getNotificationServices(params);
          return jsonResult({
            serviceCount: services.length,
            notificationServices: services.map(formatNotificationService),
          });
        }

        if (params.action === "create") {
          if (countDefined(params.boardId, params.userId) !== 1) {
            return errorResult("Provide exactly one of boardId or userId for create");
          }
          const parsed = CreateNotificationServiceSchema.safeParse({
            url: params.url,
            format: params.format,
          });
          if (!parsed.success) return zodErrorResult(parsed.error);
          const service = await createNotificationService(
            { boardId: params.boardId, userId: params.userId },
            parsed.data
          );
          return jsonResult({
            success: true,
            notificationService: formatNotificationService(service),
          });
        }

        if (params.action !== "update" && params.action !== "test") {
          return errorResult(`Unknown action '${params.action}'`);
        }
        if (!params.notificationServiceId) {
          return errorResult(`notificationServiceId is required for ${params.action} action`);
        }

        if (params.action === "test") {
          const service = await testNotificationService(params.notificationServiceId);
          return jsonResult({
            success: true,
            message: "Test notification sent",
            notificationService: formatNotificationService(service),
          });
        }

        const fields = pickDefined(params, ["url", "format"]);
        if (Object.keys(fields).length === 0) {
          return errorResult("Provide url or format to update");
        }
        const parsed = UpdateNotificationServiceSchema.safeParse(fields);
        if (!parsed.success) return zodErrorResult(parsed.error);
        const service = await updateNotificationService(
          params.notificationServiceId,
          parsed.data
        );
        return jsonResult({
          success: true,
          notificationService: formatNotificationService(service),
        });
      } catch (error) {
        return handleError(error);
      }
    },
  },
  { defaultEnabled: false }
);

export const deleteNotificationServiceTool = defineTool("delete", {
  name: "planka_delete_notification_service",
  description: "Delete a board or user notification service.",
  inputSchema: {
    type: "object" as const,
    properties: {
      notificationServiceId: {
        type: "string",
        description: "Notification service ID to delete",
      },
    },
    required: ["notificationServiceId"],
  },
  handler: async (params: { notificationServiceId: string }) => {
    try {
      await deleteNotificationService(params.notificationServiceId);
      return jsonResult({
        success: true,
        message: `Notification service ${params.notificationServiceId} deleted`,
      });
    } catch (error) {
      return handleError(error);
    }
  },
});

// Instance config

const smtpKeys = [
  "smtpHost",
  "smtpPort",
  "smtpName",
  "smtpSecure",
  "smtpTlsRejectUnauthorized",
  "smtpUser",
  "smtpPassword",
  "smtpFrom",
] as const;

export const getConfigTool = defineTool(
  "read",
  {
    name: "planka_get_config",
    description:
      "Admin: get instance SMTP configuration. The SMTP password is never returned, only whether one is set.",
    inputSchema: { type: "object" as const, properties: {} },
    handler: async () => {
      try {
        const config = await getConfig();
        return jsonResult({ config: formatConfig(config) });
      } catch (error) {
        return handleAdminError(error);
      }
    },
  },
  { defaultEnabled: false }
);

export const modifyConfigTool = defineTool(
  "modify",
  {
    name: "planka_modify_config",
    description:
      "Admin: update instance SMTP settings, or send a test email (test_smtp; only works when SMTP is configured via the UI/API rather than environment variables).",
    inputSchema: {
      type: "object" as const,
      properties: {
        action: {
          type: "string",
          enum: ["update", "test_smtp"],
          description: "Action to perform",
        },
        smtpHost: { type: ["string", "null"], description: "SMTP host" },
        smtpPort: { type: ["number", "null"], description: "SMTP port" },
        smtpName: {
          type: ["string", "null"],
          description: "Client hostname sent in EHLO/HELO",
        },
        smtpSecure: { type: "boolean", description: "Use TLS from the start" },
        smtpTlsRejectUnauthorized: {
          type: "boolean",
          description: "Reject invalid TLS certificates",
        },
        smtpUser: { type: ["string", "null"], description: "SMTP username" },
        smtpPassword: {
          type: ["string", "null"],
          description: "SMTP password (write-only; never returned)",
        },
        smtpFrom: {
          type: ["string", "null"],
          description: 'Sender, e.g. "PLANKA <noreply@example.com>"',
        },
      },
      required: ["action"],
    },
    handler: async (params: {
      action: "update" | "test_smtp";
      smtpHost?: string | null;
      smtpPort?: number | null;
      smtpName?: string | null;
      smtpSecure?: boolean;
      smtpTlsRejectUnauthorized?: boolean;
      smtpUser?: string | null;
      smtpPassword?: string | null;
      smtpFrom?: string | null;
    }) => {
      try {
        if (params.action === "test_smtp") {
          const config = await testSmtp();
          return jsonResult({
            success: true,
            message: "Test email sent",
            config: formatConfig(config),
          });
        }

        if (params.action !== "update") {
          return errorResult(`Unknown action '${params.action}'`);
        }

        const fields = pickDefined(params, [...smtpKeys]);
        if (Object.keys(fields).length === 0) {
          return errorResult("Provide at least one SMTP setting to update");
        }
        const parsed = UpdateConfigSchema.safeParse(fields);
        if (!parsed.success) return zodErrorResult(parsed.error);
        const config = await updateConfig(parsed.data);
        return jsonResult({ success: true, config: formatConfig(config) });
      } catch (error) {
        return handleAdminError(error);
      }
    },
  },
  { defaultEnabled: false }
);

export const adminTools = [
  getWebhooksTool,
  modifyWebhooksTool,
  deleteWebhookTool,
  modifyNotificationServicesTool,
  deleteNotificationServiceTool,
  getConfigTool,
  modifyConfigTool,
];
