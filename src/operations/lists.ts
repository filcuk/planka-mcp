/**
 * List operations for PLANKA API.
 */
import { plankaClient } from "../client.js";
import { Card, List } from "../schemas/entities.js";
import { ListResponse, ListWithCardsResponse } from "../schemas/responses.js";
import {
  CreateListSchema,
  UpdateListSchema,
  SortListSchema,
  MoveListCardsSchema,
  CreateListInput,
  UpdateListInput,
  SortListInput,
  MoveListCardsInput,
} from "../schemas/requests.js";

/**
 * Create a new list on a board.
 */
export async function createList(input: CreateListInput): Promise<List> {
  const validated = CreateListSchema.parse(input);

  const response = await plankaClient.post<unknown>(
    `/api/boards/${validated.boardId}/lists`,
    {
      name: validated.name,
      type: validated.type, // Required for PLANKA 2.0
      position: validated.position,
    }
  );

  const parsed = ListResponse.parse(response);
  return parsed.item;
}

/**
 * Get a single list (used to find a list's board before creating cards).
 */
export async function getList(listId: string): Promise<List> {
  const response = await plankaClient.get<unknown>(`/api/lists/${listId}`);
  return ListResponse.parse(response).item;
}

/**
 * Update a list's properties.
 */
export async function updateList(
  listId: string,
  input: UpdateListInput
): Promise<List> {
  const validated = UpdateListSchema.parse(input);

  const response = await plankaClient.patch<unknown>(
    `/api/lists/${listId}`,
    validated
  );

  const parsed = ListResponse.parse(response);
  return parsed.item;
}

/**
 * Sort all cards in a list by a field.
 */
export async function sortList(
  listId: string,
  input: SortListInput
): Promise<{ list: List; cards: Card[] }> {
  const validated = SortListSchema.parse(input);

  const response = await plankaClient.post<unknown>(
    `/api/lists/${listId}/sort`,
    validated
  );

  const parsed = ListWithCardsResponse.parse(response);
  return {
    list: parsed.item,
    cards: [...(parsed.included?.cards ?? [])].sort(
      (a, b) => a.position - b.position
    ),
  };
}

/**
 * Move all cards from a closed list into an archive list.
 */
export async function moveListCards(
  listId: string,
  input: MoveListCardsInput
): Promise<{ list: List; cards: Card[] }> {
  const validated = MoveListCardsSchema.parse(input);

  const response = await plankaClient.post<unknown>(
    `/api/lists/${listId}/move-cards`,
    { listId: validated.targetListId }
  );

  const parsed = ListWithCardsResponse.parse(response);
  return { list: parsed.item, cards: parsed.included?.cards ?? [] };
}

/**
 * Delete all cards in a trash list.
 */
export async function clearList(listId: string): Promise<List> {
  const response = await plankaClient.post<unknown>(
    `/api/lists/${listId}/clear`,
    {}
  );

  const parsed = ListResponse.parse(response);
  return parsed.item;
}

/**
 * Delete a list.
 */
export async function deleteList(listId: string): Promise<void> {
  await plankaClient.delete(`/api/lists/${listId}`);
}
