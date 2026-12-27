/**
 * Custom field definition and value operations for PLANKA API.
 */
import { plankaClient } from "../client.js";
import {
  BaseCustomFieldGroup,
  CustomField,
  CustomFieldGroup,
  CustomFieldValue,
} from "../schemas/entities.js";
import { PlankaNotFoundError } from "../errors.js";
import {
  BaseCustomFieldGroupResponse,
  CustomFieldGroupResponse,
  CustomFieldResponse,
  CustomFieldValueResponse,
  ProjectCustomFieldsIncludedSchema,
} from "../schemas/responses.js";
import {
  SetCustomFieldValueSchema,
  ClearCustomFieldValueSchema,
  CreateCustomFieldGroupSchema,
  UpdateCustomFieldGroupSchema,
  UpdateBaseCustomFieldGroupSchema,
  CreateCustomFieldSchema,
  UpdateCustomFieldSchema,
  SetCustomFieldValueInput,
  ClearCustomFieldValueInput,
  CreateCustomFieldGroupInput,
  UpdateCustomFieldGroupInput,
  UpdateBaseCustomFieldGroupInput,
  CreateCustomFieldInput,
  UpdateCustomFieldInput,
} from "../schemas/requests.js";
import {
  buildCustomFieldDefinitions,
  CustomFieldGroupDefinition,
  findCustomFieldByName,
  resolveCustomFieldIds,
} from "../lib/custom-fields.js";
import { getCard } from "./cards.js";
import { getBoard } from "./boards.js";

/**
 * Resolve a field name to group/field IDs for a card. GET /api/cards/:id only
 * includes board-wide groups once the card has a value in them, so fall back
 * to the board's definitions for fields that have never been set on this card.
 */
async function resolveCardCustomField(
  cardId: string,
  fieldName: string
): Promise<{ customFieldId: string; customFieldGroupId: string }> {
  const cardDetails = await getCard(cardId);

  const fromCard = resolveCustomFieldIds(
    fieldName,
    cardDetails.customFieldGroups,
    cardDetails.customFields,
    cardDetails.customFieldValues
  );
  if (fromCard) return fromCard;

  const board = await getBoard(cardDetails.card.boardId);
  const fromBoard = findCustomFieldByName(
    buildCustomFieldDefinitions(
      board.customFieldGroups.filter(
        (group) => !group.cardId || group.cardId === cardId
      ),
      board.customFields
    ),
    fieldName
  );
  if (fromBoard) return fromBoard;

  throw new PlankaNotFoundError("Custom field", fieldName);
}

/**
 * Set a custom field value on a card by field name.
 */
export async function setCustomFieldValue(
  input: SetCustomFieldValueInput
): Promise<CustomFieldValue> {
  const validated = SetCustomFieldValueSchema.parse(input);
  const ids = await resolveCardCustomField(
    validated.cardId,
    validated.fieldName
  );

  const response = await plankaClient.patch<unknown>(
    `/api/cards/${validated.cardId}/custom-field-values/customFieldGroupId:${ids.customFieldGroupId}:customFieldId:${ids.customFieldId}`,
    { content: validated.content }
  );

  const parsed = CustomFieldValueResponse.parse(response);
  return parsed.item;
}

/**
 * Clear a custom field value on a card by field name.
 */
export async function clearCustomFieldValue(
  input: ClearCustomFieldValueInput
): Promise<void> {
  const validated = ClearCustomFieldValueSchema.parse(input);
  const ids = await resolveCardCustomField(
    validated.cardId,
    validated.fieldName
  );

  await plankaClient.delete(
    `/api/cards/${validated.cardId}/custom-field-value/customFieldGroupId:${ids.customFieldGroupId}:customFieldId:${ids.customFieldId}`
  );
}

/**
 * Get custom field definitions (groups with nested fields) for a project,
 * board, or card. Exactly one ID must be given.
 */
export async function getCustomFieldDefinitions(target: {
  projectId?: string;
  boardId?: string;
  cardId?: string;
}): Promise<CustomFieldGroupDefinition[]> {
  if (target.projectId) {
    const response = await plankaClient.get<unknown>(
      `/api/projects/${target.projectId}`
    );
    const included = ProjectCustomFieldsIncludedSchema.parse(
      (response as Record<string, unknown>).included || {}
    );
    return buildCustomFieldDefinitions(
      [],
      included.customFields || [],
      included.baseCustomFieldGroups || []
    );
  }

  if (target.boardId) {
    const board = await getBoard(target.boardId);
    return buildCustomFieldDefinitions(
      board.customFieldGroups.filter((group) => !group.cardId),
      board.customFields
    );
  }

  if (target.cardId) {
    const card = await getCard(target.cardId);
    return buildCustomFieldDefinitions(card.customFieldGroups, card.customFields);
  }

  throw new Error("Provide projectId, boardId, or cardId");
}

/**
 * Create a custom field group. projectId creates a base (template) group,
 * boardId a board-wide group, cardId a card-only group.
 */
export async function createCustomFieldGroup(
  input: CreateCustomFieldGroupInput
): Promise<CustomFieldGroup | BaseCustomFieldGroup> {
  const validated = CreateCustomFieldGroupSchema.parse(input);

  if (validated.projectId) {
    const response = await plankaClient.post<unknown>(
      `/api/projects/${validated.projectId}/base-custom-field-groups`,
      { name: validated.name }
    );
    return BaseCustomFieldGroupResponse.parse(response).item;
  }

  const path = validated.boardId
    ? `/api/boards/${validated.boardId}/custom-field-groups`
    : `/api/cards/${validated.cardId}/custom-field-groups`;

  const response = await plankaClient.post<unknown>(path, {
    position: validated.position,
    ...(validated.name !== undefined && { name: validated.name }),
    ...(validated.baseCustomFieldGroupId !== undefined && {
      baseCustomFieldGroupId: validated.baseCustomFieldGroupId,
    }),
  });
  return CustomFieldGroupResponse.parse(response).item;
}

export async function updateCustomFieldGroup(
  customFieldGroupId: string,
  input: UpdateCustomFieldGroupInput
): Promise<CustomFieldGroup> {
  const validated = UpdateCustomFieldGroupSchema.parse(input);
  const response = await plankaClient.patch<unknown>(
    `/api/custom-field-groups/${customFieldGroupId}`,
    validated
  );
  return CustomFieldGroupResponse.parse(response).item;
}

export async function updateBaseCustomFieldGroup(
  baseCustomFieldGroupId: string,
  input: UpdateBaseCustomFieldGroupInput
): Promise<BaseCustomFieldGroup> {
  const validated = UpdateBaseCustomFieldGroupSchema.parse(input);
  const response = await plankaClient.patch<unknown>(
    `/api/base-custom-field-groups/${baseCustomFieldGroupId}`,
    validated
  );
  return BaseCustomFieldGroupResponse.parse(response).item;
}

export async function deleteCustomFieldGroup(
  customFieldGroupId: string
): Promise<void> {
  await plankaClient.delete(`/api/custom-field-groups/${customFieldGroupId}`);
}

export async function deleteBaseCustomFieldGroup(
  baseCustomFieldGroupId: string
): Promise<void> {
  await plankaClient.delete(
    `/api/base-custom-field-groups/${baseCustomFieldGroupId}`
  );
}

/**
 * Create a custom field in a board/card group or a base group.
 */
export async function createCustomField(
  parent: { customFieldGroupId?: string; baseCustomFieldGroupId?: string },
  input: CreateCustomFieldInput
): Promise<CustomField> {
  const validated = CreateCustomFieldSchema.parse(input);
  const path = parent.baseCustomFieldGroupId
    ? `/api/base-custom-field-groups/${parent.baseCustomFieldGroupId}/custom-fields`
    : `/api/custom-field-groups/${parent.customFieldGroupId}/custom-fields`;

  const response = await plankaClient.post<unknown>(path, validated);
  return CustomFieldResponse.parse(response).item;
}

export async function updateCustomField(
  customFieldId: string,
  input: UpdateCustomFieldInput
): Promise<CustomField> {
  const validated = UpdateCustomFieldSchema.parse(input);
  const response = await plankaClient.patch<unknown>(
    `/api/custom-fields/${customFieldId}`,
    validated
  );
  return CustomFieldResponse.parse(response).item;
}

export async function deleteCustomField(customFieldId: string): Promise<void> {
  await plankaClient.delete(`/api/custom-fields/${customFieldId}`);
}
