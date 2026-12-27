/**
 * Helpers for resolving custom field data.
 */
import {
  BaseCustomFieldGroup,
  CustomField,
  CustomFieldGroup,
  CustomFieldValue,
} from "../schemas/entities.js";

export interface CustomFieldDefinition {
  id: string;
  name: string;
  position: number;
  showOnFrontOfCard?: boolean;
}

export interface CustomFieldGroupDefinition {
  id: string;
  kind: "base" | "board" | "card";
  name: string | null;
  position?: number;
  boardId?: string;
  cardId?: string;
  projectId?: string;
  baseCustomFieldGroupId?: string;
  fields: CustomFieldDefinition[];
}

function toFieldDefinition(field: CustomField): CustomFieldDefinition {
  return {
    id: field.id,
    name: field.name,
    position: field.position,
    showOnFrontOfCard: field.showOnFrontOfCard,
  };
}

function byPosition<T extends { position?: number }>(a: T, b: T): number {
  return (a.position ?? 0) - (b.position ?? 0);
}

/**
 * Find a field by name (case-insensitive) across group definitions, returning
 * the IDs needed for the card custom-field-value endpoints. Base groups are
 * skipped: values always attach to a board/card group.
 */
export function findCustomFieldByName(
  definitions: CustomFieldGroupDefinition[],
  fieldName: string
): { customFieldId: string; customFieldGroupId: string } | undefined {
  const normalizedName = fieldName.trim().toLowerCase();
  for (const group of definitions) {
    if (group.kind === "base") continue;
    const field = group.fields.find(
      (candidate) => candidate.name.toLowerCase() === normalizedName
    );
    if (field) {
      return { customFieldId: field.id, customFieldGroupId: group.id };
    }
  }
  return undefined;
}

/**
 * Nest field definitions under their groups. Groups created from a base group
 * inherit the base group's fields (and its name when their own is null).
 */
export function buildCustomFieldDefinitions(
  groups: CustomFieldGroup[],
  fields: CustomField[],
  baseGroups: BaseCustomFieldGroup[] = []
): CustomFieldGroupDefinition[] {
  const baseById = new Map(baseGroups.map((group) => [group.id, group]));

  const baseDefinitions: CustomFieldGroupDefinition[] = baseGroups.map(
    (group) => ({
      id: group.id,
      kind: "base",
      name: group.name,
      projectId: group.projectId,
      fields: fields
        .filter((field) => field.baseCustomFieldGroupId === group.id)
        .sort(byPosition)
        .map(toFieldDefinition),
    })
  );

  const groupDefinitions: CustomFieldGroupDefinition[] = [...groups]
    .sort(byPosition)
    .map((group) => {
      const baseId = group.baseCustomFieldGroupId ?? undefined;
      return {
        id: group.id,
        kind: group.cardId ? "card" : "board",
        name: group.name ?? (baseId ? baseById.get(baseId)?.name ?? null : null),
        position: group.position,
        boardId: group.boardId ?? undefined,
        cardId: group.cardId ?? undefined,
        baseCustomFieldGroupId: baseId,
        fields: fields
          .filter(
            (field) =>
              field.customFieldGroupId === group.id ||
              (baseId !== undefined && field.baseCustomFieldGroupId === baseId)
          )
          .sort(byPosition)
          .map(toFieldDefinition),
      };
    });

  return [...baseDefinitions, ...groupDefinitions];
}

export interface CustomFieldDisplay {
  name: string;
  value: string;
  customFieldId: string;
  customFieldGroupId: string;
}

export function formatCustomFields(
  groups: CustomFieldGroup[],
  fields: CustomField[],
  values: CustomFieldValue[]
): CustomFieldDisplay[] {
  const fieldById = new Map(fields.map((field) => [field.id, field]));
  const groupById = new Map(groups.map((group) => [group.id, group]));

  return values
    .map((value) => {
      const field = fieldById.get(value.customFieldId);
      const group = groupById.get(value.customFieldGroupId);
      const name = field?.name ?? group?.name ?? value.customFieldId;
      return {
        name,
        value: value.content,
        customFieldId: value.customFieldId,
        customFieldGroupId: value.customFieldGroupId,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function resolveCustomFieldIds(
  fieldName: string,
  groups: CustomFieldGroup[],
  fields: CustomField[],
  values: CustomFieldValue[]
): { customFieldId: string; customFieldGroupId: string } | undefined {
  const normalizedName = fieldName.toLowerCase();

  for (const field of fields) {
    if (field.name.toLowerCase() === normalizedName) {
      const groupId =
        field.customFieldGroupId ??
        values.find((value) => value.customFieldId === field.id)
          ?.customFieldGroupId;
      if (groupId) {
        return { customFieldId: field.id, customFieldGroupId: groupId };
      }
    }
  }

  for (const group of groups) {
    if (group.name?.toLowerCase() === normalizedName) {
      const field = fields.find((f) => f.customFieldGroupId === group.id);
      if (field) {
        return { customFieldId: field.id, customFieldGroupId: group.id };
      }
    }
  }

  return undefined;
}
