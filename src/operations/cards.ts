/**
 * Card operations for PLANKA API.
 */
import { plankaClient } from "../client.js";
import {
  Card,
  TaskList,
  Task,
  Label,
  CardLabel,
  Attachment,
  CardMembership,
  User,
  CustomFieldGroup,
  CustomField,
  CustomFieldValue,
} from "../schemas/entities.js";
import {
  CreateCardSchema,
  UpdateCardSchema,
  MoveCardSchema,
  DuplicateCardSchema,
  SearchCardsSchema,
  CreateCardInput,
  UpdateCardInput,
  MoveCardInput,
  DuplicateCardInput,
  SearchCardsInput,
} from "../schemas/requests.js";
import { CardResponse, CardsResponse, CardIncludedSchema } from "../schemas/responses.js";
import { getBoard, getBoardLabels } from "./boards.js";
import { CommentWithAuthor, getCommentsForCard } from "./comments.js";

/**
 * Card details with all related entities.
 * Comments are not included here — use getCommentsForCard / getCardView.
 */
export interface CardDetails {
  card: Card;
  taskLists: TaskList[];
  tasks: Task[];
  labels: Label[];
  cardLabels: CardLabel[];
  attachments: Attachment[];
  cardMemberships: CardMembership[];
  users: User[];
  customFieldGroups: CustomFieldGroup[];
  customFields: CustomField[];
  customFieldValues: CustomFieldValue[];
}

/**
 * Enriched card view for display tools (includes comments and board labels).
 */
export interface CardView extends CardDetails {
  comments: CommentWithAuthor[];
}

/**
 * Create a new card in a list.
 */
export async function createCard(input: CreateCardInput): Promise<Card> {
  const validated = CreateCardSchema.parse(input);

  const response = await plankaClient.post<unknown>(
    `/api/lists/${validated.listId}/cards`,
    {
      name: validated.name,
      description: validated.description,
      position: validated.position,
      type: validated.type,
      dueDate: validated.dueDate,
      stopwatch: validated.stopwatch,
    }
  );

  const parsed = CardResponse.parse(response);
  return parsed.item;
}

/**
 * Get a card by ID with related entities from the card endpoint.
 * Does not include comments or board label metadata — use getCardView for display.
 */
export async function getCard(cardId: string): Promise<CardDetails> {
  const response = await plankaClient.get<unknown>(`/api/cards/${cardId}`);
  const parsed = CardResponse.parse(response);
  const included = CardIncludedSchema.parse(
    (response as Record<string, unknown>).included || {}
  );

  return {
    card: parsed.item,
    taskLists: (included.taskLists || []).sort((a, b) => a.position - b.position),
    tasks: (included.tasks || []).sort((a, b) => a.position - b.position),
    labels: included.labels || [],
    cardLabels: included.cardLabels || [],
    attachments: included.attachments || [],
    cardMemberships: included.cardMemberships || [],
    users: included.users || [],
    customFieldGroups: included.customFieldGroups || [],
    customFields: included.customFields || [],
    customFieldValues: included.customFieldValues || [],
  };
}

function mergeById<T extends { id: string }>(primary: T[], extra: T[]): T[] {
  const seen = new Set(primary.map((item) => item.id));
  return [...primary, ...extra.filter((item) => !seen.has(item.id))];
}

/**
 * Get a card with comments and board label metadata for display tools.
 */
export async function getCardView(cardId: string): Promise<CardView> {
  const [details, comments] = await Promise.all([
    getCard(cardId),
    getCommentsForCard(cardId),
  ]);
  const board = await getBoard(details.card.boardId);

  // GET /api/cards/:id omits board-wide field definitions, so values in those
  // groups would otherwise display with their IDs instead of names.
  return {
    ...details,
    labels: board.labels,
    customFieldGroups: mergeById(details.customFieldGroups, board.customFieldGroups),
    customFields: mergeById(details.customFields, board.customFields),
    comments,
  };
}

/**
 * Update a card's properties.
 */
export async function updateCard(
  cardId: string,
  input: UpdateCardInput
): Promise<Card> {
  const validated = UpdateCardSchema.parse(input);

  const response = await plankaClient.patch<unknown>(
    `/api/cards/${cardId}`,
    validated
  );

  const parsed = CardResponse.parse(response);
  return parsed.item;
}

/**
 * Duplicate a card with its tasks, labels, members, attachments, and custom fields.
 * Without listId/position, the copy is placed directly below the original.
 */
export async function duplicateCard(input: DuplicateCardInput): Promise<Card> {
  const validated = DuplicateCardSchema.parse(input);

  let position = validated.position;
  if (position === undefined) {
    if (validated.listId) {
      position = 65536;
    } else {
      const original = CardResponse.parse(
        await plankaClient.get<unknown>(`/api/cards/${validated.cardId}`)
      ).item;
      position = original.position + 1;
    }
  }

  const response = await plankaClient.post<unknown>(
    `/api/cards/${validated.cardId}/duplicate`,
    {
      position,
      ...(validated.name !== undefined && { name: validated.name }),
      ...(validated.listId !== undefined && { listId: validated.listId }),
      ...(validated.boardId !== undefined && { boardId: validated.boardId }),
    }
  );

  const parsed = CardResponse.parse(response);
  return parsed.item;
}

/**
 * Move a card to a different list/position.
 */
export async function moveCard(input: MoveCardInput): Promise<Card> {
  const validated = MoveCardSchema.parse(input);

  const updatePayload: Record<string, unknown> = {
    listId: validated.listId,
    position: validated.position,
  };

  if (validated.boardId) {
    updatePayload.boardId = validated.boardId;
  }

  const response = await plankaClient.patch<unknown>(
    `/api/cards/${validated.cardId}`,
    updatePayload
  );

  const parsed = CardResponse.parse(response);
  return parsed.item;
}

/**
 * Delete a card.
 */
export async function deleteCard(cardId: string): Promise<void> {
  await plankaClient.delete(`/api/cards/${cardId}`);
}

/**
 * Search cards in a list with optional filters.
 * Fetches board labels once so label names/colors resolve in the result.
 */
export async function searchCards(input: SearchCardsInput): Promise<CardDetails[]> {
  const validated = SearchCardsSchema.parse(input);
  const params = new URLSearchParams();

  if (validated.search) {
    params.set("search", validated.search);
  }
  if (validated.labelIds && validated.labelIds.length > 0) {
    params.set("labelIds", validated.labelIds.join(","));
  }
  if (validated.userIds && validated.userIds.length > 0) {
    params.set("userIds", validated.userIds.join(","));
  }
  if (validated.beforeListChangedAt && validated.beforeId) {
    params.set("before[listChangedAt]", validated.beforeListChangedAt);
    params.set("before[id]", validated.beforeId);
  }

  const query = params.toString();
  const path = `/api/lists/${validated.listId}/cards${query ? `?${query}` : ""}`;
  const response = await plankaClient.get<unknown>(path);
  const parsed = CardsResponse.parse(response);
  const included = CardIncludedSchema.parse(
    (response as Record<string, unknown>).included || {}
  );

  const boardId = parsed.items[0]?.boardId;
  const boardLabels = boardId ? await getBoardLabels(boardId) : [];

  return parsed.items.map((card) => ({
    card,
    taskLists: (included.taskLists || []).filter((tl) => tl.cardId === card.id),
    tasks: (included.tasks || []).filter((task) =>
      (included.taskLists || []).some(
        (tl) => tl.id === task.taskListId && tl.cardId === card.id
      )
    ),
    labels: boardLabels,
    cardLabels: (included.cardLabels || []).filter((cl) => cl.cardId === card.id),
    attachments: (included.attachments || []).filter((a) => a.cardId === card.id),
    cardMemberships: (included.cardMemberships || []).filter(
      (cm) => cm.cardId === card.id
    ),
    users: included.users || [],
    customFieldGroups: (included.customFieldGroups || []).filter(
      (g) => g.cardId === card.id || g.boardId === card.boardId
    ),
    customFields: included.customFields || [],
    customFieldValues: (included.customFieldValues || []).filter(
      (v) => v.cardId === card.id
    ),
  }));
}
