/**
 * API response schemas for PLANKA.
 */
import { z } from "zod";
import {
  ProjectSchema,
  BoardSchema,
  ListSchema,
  CardSchema,
  TaskListSchema,
  TaskSchema,
  LabelSchema,
  CommentSchema,
  NotificationSchema,
  UserSchema,
  ProjectManagerSchema,
  WebhookSchema,
  NotificationServiceSchema,
  ConfigSchema,
  CardLabelSchema,
  AttachmentSchema,
  CardMembershipSchema,
  BoardMembershipSchema,
  CustomFieldGroupSchema,
  BaseCustomFieldGroupSchema,
  CustomFieldSchema,
  CustomFieldValueSchema,
  ActionSchema,
} from "./entities.js";

// Generic response wrappers
export const SingleItemResponse = <T extends z.ZodTypeAny>(itemSchema: T) =>
  z.object({
    item: itemSchema,
    included: z.record(z.any()).optional(),
  });

export const MultiItemResponse = <T extends z.ZodTypeAny>(itemSchema: T) =>
  z.object({
    items: z.array(itemSchema),
    included: z.record(z.any()).optional(),
  });

// Specific response types
export const UserResponse = SingleItemResponse(UserSchema);
export const UsersResponse = MultiItemResponse(UserSchema);
export const ProjectManagerResponse = SingleItemResponse(ProjectManagerSchema);
export const WebhookResponse = SingleItemResponse(WebhookSchema);
export const WebhooksResponse = MultiItemResponse(WebhookSchema);
export const NotificationServiceResponse = SingleItemResponse(
  NotificationServiceSchema
);
export const NotificationServicesIncludedSchema = z
  .object({
    notificationServices: z.array(NotificationServiceSchema).optional(),
  })
  .passthrough();
export const ConfigResponse = SingleItemResponse(ConfigSchema);
export const ProjectManagersIncludedSchema = z
  .object({
    projectManagers: z.array(ProjectManagerSchema).optional(),
    users: z.array(UserSchema).optional(),
  })
  .passthrough();

export const ProjectResponse = SingleItemResponse(ProjectSchema);
export const ProjectsResponse = MultiItemResponse(ProjectSchema);

export const BoardResponse = SingleItemResponse(BoardSchema);

export const ListResponse = SingleItemResponse(ListSchema);
// sort / move-cards return the list plus the affected cards in `included`.
export const ListWithCardsResponse = z.object({
  item: ListSchema,
  included: z
    .object({
      cards: z.array(CardSchema).optional(),
    })
    .passthrough()
    .optional(),
});

export const CardResponse = SingleItemResponse(CardSchema);
export const CardsResponse = MultiItemResponse(CardSchema);

export const TaskListResponse = SingleItemResponse(TaskListSchema);

export const TaskResponse = SingleItemResponse(TaskSchema);

export const LabelResponse = SingleItemResponse(LabelSchema);

export const CommentResponse = SingleItemResponse(CommentSchema);
export const CommentsResponse = MultiItemResponse(CommentSchema);

export const NotificationResponse = SingleItemResponse(NotificationSchema);
export const NotificationsResponse = MultiItemResponse(NotificationSchema);
export const CardNotificationsReadResponse = z.object({
  item: CardSchema,
  included: z
    .object({
      notifications: z.array(NotificationSchema).optional(),
    })
    .passthrough()
    .optional(),
});

export const CardLabelResponse = SingleItemResponse(CardLabelSchema);
export const CardMembershipResponse = SingleItemResponse(CardMembershipSchema);
export const BoardMembershipResponse = SingleItemResponse(BoardMembershipSchema);

export const AttachmentResponse = SingleItemResponse(AttachmentSchema);

export const CustomFieldGroupResponse = SingleItemResponse(CustomFieldGroupSchema);
export const BaseCustomFieldGroupResponse = SingleItemResponse(
  BaseCustomFieldGroupSchema
);
export const CustomFieldResponse = SingleItemResponse(CustomFieldSchema);
export const ProjectCustomFieldsIncludedSchema = z
  .object({
    baseCustomFieldGroups: z.array(BaseCustomFieldGroupSchema).optional(),
    customFields: z.array(CustomFieldSchema).optional(),
  })
  .passthrough();

export const CustomFieldValueResponse = SingleItemResponse(
  CustomFieldValueSchema
);

export const ActionsResponse = MultiItemResponse(ActionSchema);

// Auth response
export const AuthResponse = z.object({
  item: z.string(), // JWT token
});

// Included entities schema for board details
export const BoardIncludedSchema = z
  .object({
    lists: z.array(ListSchema).optional(),
    cards: z.array(CardSchema).optional(),
    labels: z.array(LabelSchema).optional(),
    cardLabels: z.array(CardLabelSchema).optional(),
    cardMemberships: z.array(CardMembershipSchema).optional(),
    boardMemberships: z.array(BoardMembershipSchema).optional(),
    taskLists: z.array(TaskListSchema).optional(),
    tasks: z.array(TaskSchema).optional(),
    users: z.array(UserSchema).optional(),
    attachments: z.array(AttachmentSchema).optional(),
    customFieldGroups: z.array(CustomFieldGroupSchema).optional(),
    customFields: z.array(CustomFieldSchema).optional(),
    customFieldValues: z.array(CustomFieldValueSchema).optional(),
  })
  .passthrough();

// Included entities schema for card details.
// Comments are not included on GET /api/cards/:id — use GET /api/cards/:id/comments.
export const CardIncludedSchema = z
  .object({
    taskLists: z.array(TaskListSchema).optional(),
    tasks: z.array(TaskSchema).optional(),
    labels: z.array(LabelSchema).optional(),
    cardLabels: z.array(CardLabelSchema).optional(),
    cardMemberships: z.array(CardMembershipSchema).optional(),
    attachments: z.array(AttachmentSchema).optional(),
    users: z.array(UserSchema).optional(),
    customFieldGroups: z.array(CustomFieldGroupSchema).optional(),
    customFields: z.array(CustomFieldSchema).optional(),
    customFieldValues: z.array(CustomFieldValueSchema).optional(),
  })
  .passthrough();

// Projects response includes boards
export const ProjectsIncludedSchema = z
  .object({
    boards: z.array(BoardSchema).optional(),
    users: z.array(UserSchema).optional(),
  })
  .passthrough();
