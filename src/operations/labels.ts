/**
 * Label operations for PLANKA API.
 */
import { plankaClient } from "../client.js";
import { Label, CardLabel } from "../schemas/entities.js";
import {
  CreateLabelSchema,
  UpdateLabelSchema,
  AddLabelToCardSchema,
  CreateLabelInput,
  UpdateLabelInput,
  AddLabelToCardInput,
} from "../schemas/requests.js";
import { LabelResponse, CardLabelResponse } from "../schemas/responses.js";
import { findDuplicateLabel, nextLabelPosition } from "../lib/labels.js";
import { getBoardLabels } from "./boards.js";

/**
 * Create a label on a board, unless one with the same normalised name exists
 * (then that label is returned with `existing: true`). Without a position the
 * new label is appended after the board's last label.
 */
export async function createLabel(
  input: CreateLabelInput
): Promise<{ label: Label; existing: boolean }> {
  const validated = CreateLabelSchema.parse(input);
  const boardLabels = await getBoardLabels(validated.boardId);

  const duplicate = findDuplicateLabel(validated.name, boardLabels);
  if (duplicate) {
    return { label: duplicate, existing: true };
  }

  const response = await plankaClient.post<unknown>(
    `/api/boards/${validated.boardId}/labels`,
    {
      name: validated.name,
      color: validated.color,
      position: validated.position ?? nextLabelPosition(boardLabels),
    }
  );

  const parsed = LabelResponse.parse(response);
  return { label: parsed.item, existing: false };
}

/**
 * Update a label's properties.
 */
export async function updateLabel(
  labelId: string,
  input: UpdateLabelInput
): Promise<Label> {
  const validated = UpdateLabelSchema.parse(input);

  const response = await plankaClient.patch<unknown>(
    `/api/labels/${labelId}`,
    validated
  );

  const parsed = LabelResponse.parse(response);
  return parsed.item;
}

/**
 * Delete a label.
 */
export async function deleteLabel(labelId: string): Promise<void> {
  await plankaClient.delete(`/api/labels/${labelId}`);
}

/**
 * Add a label to a card.
 * Uses PLANKA 2.0 /card-labels endpoint.
 */
export async function addLabelToCard(input: AddLabelToCardInput): Promise<CardLabel> {
  const validated = AddLabelToCardSchema.parse(input);

  const response = await plankaClient.post<unknown>(
    `/api/cards/${validated.cardId}/card-labels`,
    {
      labelId: validated.labelId,
    }
  );

  const parsed = CardLabelResponse.parse(response);
  return parsed.item;
}

/**
 * Remove a label from a card.
 * Uses PLANKA 2.0 labelId path segment (no junction lookup).
 */
export async function removeLabelFromCard(
  cardId: string,
  labelId: string
): Promise<void> {
  await plankaClient.delete(
    `/api/cards/${cardId}/card-labels/labelId:${labelId}`
  );
}
