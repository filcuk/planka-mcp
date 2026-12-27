/**
 * Core entity schemas for PLANKA 2.0
 * All types are derived from these Zod schemas.
 */
import { z } from "zod";

/**
 * Accept a known enum value or any string, so future PLANKA values do not fail the whole parse.
 * Request schemas keep strict enums for agent input validation.
 */
const looseEnum = <T extends [string, ...string[]]>(schema: z.ZodEnum<T>) =>
  z.union([schema, z.string()]);

// Card type enum - required for PLANKA 2.0
export const CardTypeSchema = z.enum(["project", "story"]);
export type CardType = z.infer<typeof CardTypeSchema>;

// List type enum - required for PLANKA 2.0
export const ListTypeSchema = z.enum(["active", "closed", "archive", "trash"]);
export type ListType = z.infer<typeof ListTypeSchema>;

// List column colors (subset of label colors)
export const ListColorSchema = z.enum([
  "berry-red",
  "pumpkin-orange",
  "lagoon-blue",
  "pink-tulip",
  "light-mud",
  "orange-peel",
  "bright-moss",
  "antique-blue",
  "dark-granite",
  "turquoise-sea",
]);
export type ListColor = z.infer<typeof ListColorSchema>;

// Label colors - matches Planka server/api/models/Label.js COLORS
export const LabelColorSchema = z.enum([
  "muddy-grey",
  "autumn-leafs",
  "morning-sky",
  "antique-blue",
  "egg-yellow",
  "desert-sand",
  "dark-granite",
  "fresh-salad",
  "lagoon-blue",
  "midnight-blue",
  "light-orange",
  "pumpkin-orange",
  "light-concrete",
  "sunny-grass",
  "navy-blue",
  "lilac-eyes",
  "apricot-red",
  "orange-peel",
  "silver-glint",
  "bright-moss",
  "deep-ocean",
  "summer-sky",
  "berry-red",
  "light-cocoa",
  "grey-stone",
  "tank-green",
  "coral-green",
  "sugar-plum",
  "pink-tulip",
  "shady-rust",
  "wet-rock",
  "wet-moss",
  "turquoise-sea",
  "lavender-fields",
  "piggy-red",
  "light-mud",
  "gun-metal",
  "modern-green",
  "french-coast",
  "sweet-lilac",
  "red-burgundy",
  "pirate-gold",
]);
export type LabelColor = z.infer<typeof LabelColorSchema>;

// User schema
export const UserRoleSchema = z.enum(["admin", "projectOwner", "boardUser"]);

export const UserSchema = z.object({
  id: z.string(),
  // Email/username are only returned to admins or for the current user.
  email: z.string().email().nullable().optional(),
  username: z.string().nullable().optional(),
  name: z.string(),
  role: looseEnum(UserRoleSchema).nullable().optional(),
  phone: z.string().nullable().optional(),
  organization: z.string().nullable().optional(),
  language: z.string().nullable().optional(),
  isSsoUser: z.boolean().nullable().optional(),
  isDefaultAdmin: z.boolean().nullable().optional(),
  isDeactivated: z.boolean().nullable().optional(),
  avatarUrl: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string().nullable().optional(),
});
export type User = z.infer<typeof UserSchema>;

export const ProjectManagerSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  userId: z.string(),
  createdAt: z.string().nullable().optional(),
  updatedAt: z.string().nullable().optional(),
});
export type ProjectManager = z.infer<typeof ProjectManagerSchema>;

// Admin: webhooks, notification services, instance config
// Swagger documents events as arrays in responses but comma-separated strings in requests.
const WebhookEventsSchema = z.union([z.array(z.string()), z.string()]).nullable().optional();

export const WebhookSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  accessToken: z.string().nullable().optional(),
  events: WebhookEventsSchema,
  excludedEvents: WebhookEventsSchema,
  createdAt: z.string().nullable().optional(),
  updatedAt: z.string().nullable().optional(),
});
export type Webhook = z.infer<typeof WebhookSchema>;

export const NotificationServiceFormatSchema = z.enum(["text", "markdown", "html"]);

export const NotificationServiceSchema = z.object({
  id: z.string(),
  userId: z.string().nullable().optional(),
  boardId: z.string().nullable().optional(),
  url: z.string(),
  format: looseEnum(NotificationServiceFormatSchema),
  createdAt: z.string().nullable().optional(),
  updatedAt: z.string().nullable().optional(),
});
export type NotificationService = z.infer<typeof NotificationServiceSchema>;

export const ConfigSchema = z
  .object({
    id: z.string().optional(),
    smtpHost: z.string().nullable().optional(),
    smtpPort: z.number().nullable().optional(),
    smtpName: z.string().nullable().optional(),
    smtpSecure: z.boolean().nullable().optional(),
    smtpTlsRejectUnauthorized: z.boolean().nullable().optional(),
    smtpUser: z.string().nullable().optional(),
    smtpPassword: z.string().nullable().optional(),
    smtpFrom: z.string().nullable().optional(),
    createdAt: z.string().nullable().optional(),
    updatedAt: z.string().nullable().optional(),
  })
  .passthrough();
export type Config = z.infer<typeof ConfigSchema>;

// Project schema
export const ProjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  background: z.string().nullable().optional(),
  backgroundImage: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string().nullable().optional(),
});
export type Project = z.infer<typeof ProjectSchema>;

// Board schema
export const BoardSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  name: z.string(),
  position: z.number(),
  createdAt: z.string(),
  updatedAt: z.string().nullable().optional(),
});
export type Board = z.infer<typeof BoardSchema>;

// List schema
export const ListSchema = z.object({
  id: z.string(),
  boardId: z.string(),
  type: looseEnum(ListTypeSchema),
  name: z.string().nullable(), // Can be null for archive/trash
  position: z.number().nullable(),
  color: z
    .union([ListColorSchema, LabelColorSchema, z.string()])
    .nullable()
    .optional(),
  createdAt: z.string(),
  updatedAt: z.string().nullable().optional(),
});
export type List = z.infer<typeof ListSchema>;

// Stopwatch schema (time tracking on cards)
export const StopwatchSchema = z.object({
  startedAt: z.string(),
  total: z.number(),
});
export type Stopwatch = z.infer<typeof StopwatchSchema>;

// Card schema
export const CardSchema = z.object({
  id: z.string(),
  boardId: z.string(),
  listId: z.string(),
  creatorUserId: z.string().optional(),
  name: z.string(),
  description: z.string().nullable().optional(),
  position: z.number(),
  type: looseEnum(CardTypeSchema),
  dueDate: z.string().nullable().optional(),
  isDueCompleted: z.boolean().nullable().optional(),
  isClosed: z.boolean().optional(),
  isSubscribed: z.boolean().optional(),
  stopwatch: StopwatchSchema.nullable().optional(),
  listChangedAt: z.string().optional(),
  coverAttachmentId: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string().nullable().optional(),
});
export type Card = z.infer<typeof CardSchema>;

// TaskList (checklist container) schema - PLANKA 2.0
export const TaskListSchema = z.object({
  id: z.string(),
  cardId: z.string(),
  name: z.string(),
  position: z.number(),
  showOnFrontOfCard: z.boolean().optional(),
  hideCompletedTasks: z.boolean().optional(),
  createdAt: z.string(),
  updatedAt: z.string().nullable().optional(),
});
export type TaskList = z.infer<typeof TaskListSchema>;

// Task (checklist item) schema - PLANKA 2.0 uses taskListId instead of cardId
export const TaskSchema = z.object({
  id: z.string(),
  taskListId: z.string(),
  name: z.string(),
  position: z.number(),
  isCompleted: z.boolean(),
  assigneeUserId: z.string().nullable().optional(),
  linkedCardId: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string().nullable().optional(),
});
export type Task = z.infer<typeof TaskSchema>;

// Label schema
export const LabelSchema = z.object({
  id: z.string(),
  boardId: z.string(),
  name: z.string().nullable(),
  color: looseEnum(LabelColorSchema),
  position: z.number(),
  createdAt: z.string(),
  updatedAt: z.string().nullable().optional(),
});
export type Label = z.infer<typeof LabelSchema>;

// Card-Label relationship (junction table)
export const CardLabelSchema = z.object({
  id: z.string(),
  cardId: z.string(),
  labelId: z.string(),
  createdAt: z.string(),
  updatedAt: z.string().nullable().optional(),
});
export type CardLabel = z.infer<typeof CardLabelSchema>;

// Comment schema — userId/createdAt may be null (e.g. deleted user)
export const CommentSchema = z.object({
  id: z.string(),
  cardId: z.string(),
  userId: z.string().nullable(),
  text: z.string(),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable().optional(),
});
export type Comment = z.infer<typeof CommentSchema>;

// Notification type enum
export const NotificationTypeSchema = z.enum([
  "moveCard",
  "commentCard",
  "addMemberToCard",
  "mentionInComment",
]);
export type NotificationType = z.infer<typeof NotificationTypeSchema>;

// Notification schema
export const NotificationSchema = z.object({
  id: z.string(),
  userId: z.string(),
  creatorUserId: z.string().nullable().optional(),
  boardId: z.string(),
  cardId: z.string(),
  commentId: z.string().nullable().optional(),
  actionId: z.string().nullable().optional(),
  type: looseEnum(NotificationTypeSchema),
  data: z.record(z.unknown()),
  isRead: z.boolean(),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable().optional(),
});
export type Notification = z.infer<typeof NotificationSchema>;

// Attachment schema
export const AttachmentTypeSchema = z.enum(["file", "link"]);
export type AttachmentType = z.infer<typeof AttachmentTypeSchema>;

export const AttachmentSchema = z.object({
  id: z.string(),
  cardId: z.string(),
  creatorUserId: z.string().nullable().optional(),
  type: looseEnum(AttachmentTypeSchema),
  data: z.record(z.unknown()),
  name: z.string(),
  createdAt: z.string(),
  updatedAt: z.string().nullable().optional(),
});
export type Attachment = z.infer<typeof AttachmentSchema>;

// Board membership schema
export const BoardRoleSchema = z.enum(["editor", "viewer"]);
export type BoardRole = z.infer<typeof BoardRoleSchema>;

export const BoardMembershipSchema = z.object({
  id: z.string(),
  boardId: z.string(),
  userId: z.string(),
  role: looseEnum(BoardRoleSchema),
  canComment: z.boolean().nullable().optional(), // Null for editors, who can always comment
  createdAt: z.string(),
  updatedAt: z.string().nullable().optional(),
});
export type BoardMembership = z.infer<typeof BoardMembershipSchema>;

// Card membership schema
export const CardMembershipSchema = z.object({
  id: z.string(),
  cardId: z.string(),
  userId: z.string(),
  createdAt: z.string(),
  updatedAt: z.string().nullable().optional(),
});
export type CardMembership = z.infer<typeof CardMembershipSchema>;

// Custom field schemas
export const CustomFieldGroupSchema = z.object({
  id: z.string(),
  boardId: z.string().nullable().optional(),
  cardId: z.string().nullable().optional(),
  baseCustomFieldGroupId: z.string().nullable().optional(),
  position: z.number(),
  name: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string().nullable().optional(),
});
export type CustomFieldGroup = z.infer<typeof CustomFieldGroupSchema>;

// Project-level template group; board/card groups can reference it.
export const BaseCustomFieldGroupSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  name: z.string(),
  createdAt: z.string().nullable().optional(),
  updatedAt: z.string().nullable().optional(),
});
export type BaseCustomFieldGroup = z.infer<typeof BaseCustomFieldGroupSchema>;

export const CustomFieldSchema = z.object({
  id: z.string(),
  baseCustomFieldGroupId: z.string().nullable().optional(),
  customFieldGroupId: z.string().nullable().optional(),
  position: z.number(),
  name: z.string(),
  showOnFrontOfCard: z.boolean().optional(),
  createdAt: z.string(),
  updatedAt: z.string().nullable().optional(),
});
export type CustomField = z.infer<typeof CustomFieldSchema>;

export const CustomFieldValueSchema = z.object({
  id: z.string(),
  cardId: z.string(),
  customFieldGroupId: z.string(),
  customFieldId: z.string(),
  content: z.string(),
  createdAt: z.string(),
  updatedAt: z.string().nullable().optional(),
});
export type CustomFieldValue = z.infer<typeof CustomFieldValueSchema>;

// Action (activity log) schema
export const ActionTypeSchema = z.enum([
  "createCard",
  "moveCard",
  "addMemberToCard",
  "removeMemberFromCard",
  "completeTask",
  "uncompleteTask",
]);
export type ActionType = z.infer<typeof ActionTypeSchema>;

export const ActionSchema = z.object({
  id: z.string(),
  boardId: z.string().nullable().optional(),
  cardId: z.string(),
  userId: z.string().nullable().optional(),
  type: looseEnum(ActionTypeSchema),
  data: z.record(z.unknown()),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable().optional(),
});
export type Action = z.infer<typeof ActionSchema>;
