/**
 * Request body schemas for PLANKA API operations.
 */
import { z } from "zod";
import {
  CardTypeSchema,
  LabelColorSchema,
  ListColorSchema,
  ListTypeSchema,
  StopwatchSchema,
  BoardRoleSchema,
  UserRoleSchema,
  NotificationServiceFormatSchema,
} from "./entities.js";

// Card requests
export const CreateCardSchema = z.object({
  listId: z.string(),
  name: z.string().min(1, "Card name required"),
  description: z.string().optional(),
  position: z.number().optional().default(65536),
  type: CardTypeSchema.optional().default("project"),
  dueDate: z.string().optional(),
  stopwatch: StopwatchSchema.optional(),
});
export type CreateCardInput = z.input<typeof CreateCardSchema>;

export const UpdateCardSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  isDueCompleted: z.boolean().nullable().optional(),
  isClosed: z.boolean().optional(),
  isSubscribed: z.boolean().optional(),
  stopwatch: StopwatchSchema.nullable().optional(),
  type: CardTypeSchema.optional(),
  coverAttachmentId: z.string().nullable().optional(),
  listId: z.string().optional(),
  boardId: z.string().optional(),
  position: z.number().optional(),
});
export type UpdateCardInput = z.input<typeof UpdateCardSchema>;

export const MoveCardSchema = z.object({
  cardId: z.string(),
  listId: z.string(),
  position: z.number().optional().default(65536),
  boardId: z.string().optional(),
});
export type MoveCardInput = z.input<typeof MoveCardSchema>;

export const DuplicateCardSchema = z.object({
  cardId: z.string(),
  name: z.string().min(1).max(1024).optional(),
  listId: z.string().optional(),
  boardId: z.string().optional(),
  position: z.number().min(0).optional(),
});
export type DuplicateCardInput = z.input<typeof DuplicateCardSchema>;

// Task requests
export const UpdateTaskSchema = z.object({
  name: z.string().min(1).optional(),
  isCompleted: z.boolean().optional(),
  position: z.number().optional(),
  assigneeUserId: z.string().nullable().optional(),
  linkedCardId: z.string().nullable().optional(),
});
export type UpdateTaskInput = z.input<typeof UpdateTaskSchema>;

export const BatchCreateTasksSchema = z.object({
  cardId: z.string(),
  tasks: z.array(
    z.object({
      name: z.string().min(1),
      position: z.number().optional(),
      // Not accepted by POST /task-lists/:id/tasks; applied with a follow-up PATCH.
      assigneeUserId: z.string().optional(),
    })
  ),
});
export type BatchCreateTasksInput = z.input<typeof BatchCreateTasksSchema>;

export const CreateTaskListSchema = z.object({
  cardId: z.string(),
  name: z.string().min(1, "Task list name required"),
  position: z.number().optional().default(65536),
});
export type CreateTaskListInput = z.input<typeof CreateTaskListSchema>;

export const UpdateTaskListSchema = z.object({
  name: z.string().min(1).optional(),
  position: z.number().optional(),
  showOnFrontOfCard: z.boolean().optional(),
  hideCompletedTasks: z.boolean().optional(),
});
export type UpdateTaskListInput = z.input<typeof UpdateTaskListSchema>;

// Label requests
export const CreateLabelSchema = z.object({
  boardId: z.string(),
  name: z.string().min(1, "Label name required"),
  color: LabelColorSchema,
  // Omitted -> appended after the board's last label.
  position: z.number().optional(),
});
export type CreateLabelInput = z.input<typeof CreateLabelSchema>;

export const UpdateLabelSchema = z.object({
  name: z.string().min(1).optional(),
  color: LabelColorSchema.optional(),
  position: z.number().optional(),
});
export type UpdateLabelInput = z.input<typeof UpdateLabelSchema>;

export const AddLabelToCardSchema = z.object({
  cardId: z.string(),
  labelId: z.string(),
});
export type AddLabelToCardInput = z.input<typeof AddLabelToCardSchema>;

// Comment requests
export const CreateCommentSchema = z.object({
  cardId: z.string(),
  text: z.string().min(1, "Comment text required"),
});
export type CreateCommentInput = z.input<typeof CreateCommentSchema>;

export const UpdateCommentSchema = z.object({
  text: z.string().min(1),
});
export type UpdateCommentInput = z.input<typeof UpdateCommentSchema>;

// List requests
export const CreateListSchema = z.object({
  boardId: z.string(),
  name: z.string().min(1, "List name required"),
  type: ListTypeSchema.optional().default("active"),
  position: z.number().optional().default(65536),
});
export type CreateListInput = z.input<typeof CreateListSchema>;

export const UpdateListSchema = z.object({
  name: z.string().min(1).optional(),
  position: z.number().optional(),
  type: ListTypeSchema.optional(),
  color: ListColorSchema.nullable().optional(),
});
export type UpdateListInput = z.input<typeof UpdateListSchema>;

export const SortListSchema = z.object({
  fieldName: z.enum(["name", "dueDate", "createdAt"]),
  order: z.enum(["asc", "desc"]).optional(),
});
export type SortListInput = z.input<typeof SortListSchema>;

export const MoveListCardsSchema = z.object({
  targetListId: z.string().min(1, "targetListId required"),
});
export type MoveListCardsInput = z.input<typeof MoveListCardsSchema>;

// Attachment requests
export const CreateLinkAttachmentSchema = z.object({
  cardId: z.string(),
  name: z.string().min(1, "Attachment name required"),
  url: z.string().url("Valid URL required"),
});
export type CreateLinkAttachmentInput = z.input<typeof CreateLinkAttachmentSchema>;

import { getMaxAttachmentBytes, getMaxAttachmentMb } from "../config/attachment-config.js";

/**
 * Validate base64 without a regex (large payloads can stack-overflow nested quantifiers).
 */
function isValidBase64(value: string): boolean {
  const normalized = value.replace(/\s/g, "");
  if (normalized.length === 0 || normalized.length % 4 !== 0) {
    return false;
  }

  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    const isAlpha =
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122) ||
      (code >= 48 && code <= 57) ||
      code === 43 ||
      code === 47;
    if (isAlpha) {
      continue;
    }
    if (code === 61) {
      const remaining = normalized.length - i;
      if (remaining > 2) {
        return false;
      }
      for (let j = i; j < normalized.length; j++) {
        if (normalized.charCodeAt(j) !== 61) {
          return false;
        }
      }
      return true;
    }
    return false;
  }

  return true;
}

export const CreateFileAttachmentSchema = z.object({
  cardId: z.string(),
  name: z.string().min(1, "Attachment name required"),
  fileBase64: z
    .string()
    .min(1, "fileBase64 required")
    .superRefine((value, ctx) => {
      const normalized = value.replace(/\s/g, "");
      if (!isValidBase64(normalized)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Invalid base64 file content",
        });
        return;
      }

      const byteLength = Buffer.from(normalized, "base64").length;
      const maxBytes = getMaxAttachmentBytes();
      if (byteLength > maxBytes) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `File exceeds ${getMaxAttachmentMb()} MB limit`,
        });
      }
    }),
  mimeType: z.string().optional(),
});
export type CreateFileAttachmentInput = z.input<typeof CreateFileAttachmentSchema>;

export const UpdateAttachmentSchema = z
  .object({
    name: z.string().min(1).optional(),
    url: z.string().url("Valid URL required").optional(),
  })
  .refine((value) => value.name !== undefined || value.url !== undefined, {
    message: "At least one of name or url is required",
  });
export type UpdateAttachmentInput = z.input<typeof UpdateAttachmentSchema>;

export const DownloadAttachmentSchema = z.object({
  cardId: z.string(),
  attachmentId: z.string(),
  includeContent: z.boolean().optional(),
});
export type DownloadAttachmentInput = z.input<typeof DownloadAttachmentSchema>;

// Custom field value requests
export const SetCustomFieldValueSchema = z.object({
  cardId: z.string(),
  fieldName: z.string().min(1),
  content: z.string(),
});
export type SetCustomFieldValueInput = z.input<typeof SetCustomFieldValueSchema>;

export const ClearCustomFieldValueSchema = z.object({
  cardId: z.string(),
  fieldName: z.string().min(1),
});
export type ClearCustomFieldValueInput = z.input<typeof ClearCustomFieldValueSchema>;

// Custom field definitions. Exactly one parent decides the group scope:
// projectId -> base (project template) group, boardId -> board group, cardId -> card group.
export const CreateCustomFieldGroupSchema = z
  .object({
    projectId: z.string().optional(),
    boardId: z.string().optional(),
    cardId: z.string().optional(),
    name: z.string().min(1).max(128).optional(),
    baseCustomFieldGroupId: z.string().optional(),
    position: z.number().min(0).optional().default(65536),
  })
  .superRefine((value, ctx) => {
    const parents = [value.projectId, value.boardId, value.cardId].filter(
      (id) => id !== undefined
    );
    if (parents.length !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide exactly one of projectId, boardId, or cardId",
      });
      return;
    }
    if (value.projectId !== undefined) {
      if (!value.name) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["name"],
          message: "name is required for project (base) groups",
        });
      }
      if (value.baseCustomFieldGroupId !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["baseCustomFieldGroupId"],
          message: "baseCustomFieldGroupId only applies to board or card groups",
        });
      }
    } else if (!value.name && !value.baseCustomFieldGroupId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide name or baseCustomFieldGroupId",
      });
    }
  });
export type CreateCustomFieldGroupInput = z.input<typeof CreateCustomFieldGroupSchema>;

export const UpdateCustomFieldGroupSchema = z.object({
  name: z.string().min(1).max(128).nullable().optional(),
  position: z.number().min(0).optional(),
});
export type UpdateCustomFieldGroupInput = z.input<typeof UpdateCustomFieldGroupSchema>;

export const UpdateBaseCustomFieldGroupSchema = z.object({
  name: z.string().min(1).max(128),
});
export type UpdateBaseCustomFieldGroupInput = z.input<
  typeof UpdateBaseCustomFieldGroupSchema
>;

export const CreateCustomFieldSchema = z.object({
  name: z.string().min(1).max(128),
  position: z.number().min(0).optional().default(65536),
  showOnFrontOfCard: z.boolean().optional(),
});
export type CreateCustomFieldInput = z.input<typeof CreateCustomFieldSchema>;

export const UpdateCustomFieldSchema = z.object({
  name: z.string().min(1).max(128).optional(),
  position: z.number().min(0).optional(),
  showOnFrontOfCard: z.boolean().optional(),
});
export type UpdateCustomFieldInput = z.input<typeof UpdateCustomFieldSchema>;

// Card membership requests
export const AddCardMemberSchema = z.object({
  cardId: z.string(),
  userId: z.string(),
});
export type AddCardMemberInput = z.input<typeof AddCardMemberSchema>;

// Search requests
export const SearchCardsSchema = z.object({
  listId: z.string(),
  search: z.string().optional(),
  labelIds: z.array(z.string()).optional(),
  userIds: z.array(z.string()).optional(),
  beforeListChangedAt: z.string().optional(),
  beforeId: z.string().optional(),
});
export type SearchCardsInput = z.input<typeof SearchCardsSchema>;

// Board membership requests
export const CreateBoardMembershipSchema = z.object({
  boardId: z.string(),
  userId: z.string(),
  role: BoardRoleSchema,
  canComment: z.boolean().optional(),
});
export type CreateBoardMembershipInput = z.input<typeof CreateBoardMembershipSchema>;

export const UpdateBoardMembershipSchema = z.object({
  role: BoardRoleSchema.optional(),
  canComment: z.boolean().optional(),
});
export type UpdateBoardMembershipInput = z.input<typeof UpdateBoardMembershipSchema>;

// Project requests
export const ProjectTypeSchema = z.enum(["private", "shared"]);

export const CreateProjectSchema = z.object({
  type: ProjectTypeSchema,
  name: z.string().min(1).max(128),
  description: z.string().max(1024).nullable().optional(),
});
export type CreateProjectInput = z.input<typeof CreateProjectSchema>;

export const ProjectBackgroundTypeSchema = z.enum(["gradient", "image"]);

export const ProjectBackgroundGradientSchema = z.enum([
  "old-lime",
  "ocean-dive",
  "tzepesch-style",
  "jungle-mesh",
  "strawberry-dust",
  "purple-rose",
  "sun-scream",
  "warm-rust",
  "sky-change",
  "green-eyes",
  "blue-xchange",
  "blood-orange",
  "sour-peel",
  "green-ninja",
  "algae-green",
  "coral-reef",
  "steel-grey",
  "heat-waves",
  "velvet-lounge",
  "purple-rain",
  "blue-steel",
  "blueish-curve",
  "prism-light",
  "green-mist",
  "red-curtain",
]);

export const UpdateProjectSchema = z.object({
  name: z.string().min(1).max(128).optional(),
  description: z.string().max(1024).nullable().optional(),
  isHidden: z.boolean().optional(),
  isFavorite: z.boolean().optional(),
  backgroundType: ProjectBackgroundTypeSchema.nullable().optional(),
  backgroundGradient: ProjectBackgroundGradientSchema.nullable().optional(),
  ownerProjectManagerId: z.string().nullable().optional(),
});
export type UpdateProjectInput = z.input<typeof UpdateProjectSchema>;

// Board mutation requests
export const BoardViewSchema = z.enum(["kanban", "grid", "list"]);

export const CreateBoardSchema = z.object({
  projectId: z.string(),
  name: z.string().min(1).max(128),
  position: z.number().min(0).optional().default(65536),
});
export type CreateBoardInput = z.input<typeof CreateBoardSchema>;

export const UpdateBoardSchema = z.object({
  name: z.string().min(1).max(128).optional(),
  position: z.number().min(0).optional(),
  defaultView: BoardViewSchema.optional(),
  defaultCardType: CardTypeSchema.optional(),
  limitCardTypesToDefaultOne: z.boolean().optional(),
  alwaysDisplayCardCreator: z.boolean().optional(),
  expandTaskListsByDefault: z.boolean().optional(),
  isSubscribed: z.boolean().optional(),
});
export type UpdateBoardInput = z.input<typeof UpdateBoardSchema>;

// User management requests (admin)
export const CreateUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  role: UserRoleSchema,
  name: z.string().min(1).max(128),
  username: z.string().min(3).max(16).optional(),
  phone: z.string().max(128).optional(),
  organization: z.string().max(128).optional(),
  language: z.string().optional(),
});
export type CreateUserInput = z.input<typeof CreateUserSchema>;

export const UpdateUserProfileSchema = z.object({
  name: z.string().min(1).max(128).optional(),
  role: UserRoleSchema.optional(),
  phone: z.string().max(128).nullable().optional(),
  organization: z.string().max(128).nullable().optional(),
  language: z.string().nullable().optional(),
  isDeactivated: z.boolean().optional(),
});
export type UpdateUserProfileInput = z.input<typeof UpdateUserProfileSchema>;

export const UpdateUserCredentialsSchema = z.object({
  email: z.string().email().optional(),
  username: z.string().min(3).max(16).nullable().optional(),
  password: z.string().min(1).optional(),
  currentPassword: z.string().optional(),
});
export type UpdateUserCredentialsInput = z.input<typeof UpdateUserCredentialsSchema>;

// Admin: webhooks, notification services, instance config
const WebhookEventListSchema = z
  .union([z.array(z.string().min(1)), z.string()])
  .nullable()
  .optional()
  .transform((value) =>
    Array.isArray(value) ? value.join(",") : value
  )
  .pipe(z.string().max(2048).nullable().optional());

export const CreateWebhookSchema = z.object({
  name: z.string().min(1).max(128),
  url: z.string().url().max(2048),
  accessToken: z.string().max(512).nullable().optional(),
  events: WebhookEventListSchema,
  excludedEvents: WebhookEventListSchema,
});
export type CreateWebhookInput = z.input<typeof CreateWebhookSchema>;

export const UpdateWebhookSchema = z.object({
  name: z.string().min(1).max(128).optional(),
  url: z.string().url().max(2048).optional(),
  accessToken: z.string().max(512).nullable().optional(),
  events: WebhookEventListSchema,
  excludedEvents: WebhookEventListSchema,
});
export type UpdateWebhookInput = z.input<typeof UpdateWebhookSchema>;

export const CreateNotificationServiceSchema = z.object({
  url: z.string().min(1).max(512),
  format: NotificationServiceFormatSchema,
});
export type CreateNotificationServiceInput = z.input<
  typeof CreateNotificationServiceSchema
>;

export const UpdateNotificationServiceSchema = z.object({
  url: z.string().min(1).max(512).optional(),
  format: NotificationServiceFormatSchema.optional(),
});
export type UpdateNotificationServiceInput = z.input<
  typeof UpdateNotificationServiceSchema
>;

export const UpdateConfigSchema = z.object({
  smtpHost: z.string().max(256).nullable().optional(),
  smtpPort: z.number().int().min(0).max(65535).nullable().optional(),
  smtpName: z.string().max(256).nullable().optional(),
  smtpSecure: z.boolean().optional(),
  smtpTlsRejectUnauthorized: z.boolean().optional(),
  smtpUser: z.string().max(256).nullable().optional(),
  smtpPassword: z.string().max(256).nullable().optional(),
  smtpFrom: z.string().max(256).nullable().optional(),
});
export type UpdateConfigInput = z.input<typeof UpdateConfigSchema>;
