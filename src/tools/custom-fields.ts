/**
 * Custom field tools for PLANKA MCP server.
 */
import {
  setCustomFieldValue,
  clearCustomFieldValue,
  getCustomFieldDefinitions,
  createCustomFieldGroup,
  updateCustomFieldGroup,
  updateBaseCustomFieldGroup,
  deleteCustomFieldGroup,
  deleteBaseCustomFieldGroup,
  createCustomField,
  updateCustomField,
  deleteCustomField,
} from "../operations/custom-fields.js";
import {
  CreateCustomFieldGroupSchema,
  UpdateCustomFieldGroupSchema,
  UpdateBaseCustomFieldGroupSchema,
  CreateCustomFieldSchema,
  UpdateCustomFieldSchema,
} from "../schemas/requests.js";
import type { ZodError } from "zod";
import { PlankaError } from "../errors.js";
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

function countDefined(...values: unknown[]): number {
  return values.filter((value) => value !== undefined).length;
}

export const setCustomFieldValueTool = defineTool("modify", {
  name: "planka_set_custom_field_value",
  description:
    "Set a custom field value on a card. Use field names from planka_get_card or planka_get_board output.",
  inputSchema: {
    type: "object" as const,
    properties: {
      cardId: {
        type: "string",
        description: "The card ID",
      },
      fieldName: {
        type: "string",
        description: "Custom field name (case-insensitive)",
      },
      value: {
        type: "string",
        description: "Field value to set",
      },
    },
    required: ["cardId", "fieldName", "value"],
  },
  handler: async (params: {
    cardId: string;
    fieldName: string;
    value: string;
  }) => {
    try {
      const fieldValue = await setCustomFieldValue({
        cardId: params.cardId,
        fieldName: params.fieldName,
        content: params.value,
      });

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                field: {
                  name: params.fieldName,
                  value: fieldValue.content,
                  customFieldId: fieldValue.customFieldId,
                },
              },
              null,
              2
            ),
          },
        ],
      };
    } catch (error) {
      return handleError(error);
    }
  },
});

export const clearCustomFieldValueTool = defineTool("delete", {
  name: "planka_clear_custom_field_value",
  description: "Clear a custom field value on a card.",
  inputSchema: {
    type: "object" as const,
    properties: {
      cardId: {
        type: "string",
        description: "The card ID",
      },
      fieldName: {
        type: "string",
        description: "Custom field name (case-insensitive)",
      },
    },
    required: ["cardId", "fieldName"],
  },
  handler: async (params: { cardId: string; fieldName: string }) => {
    try {
      await clearCustomFieldValue({
        cardId: params.cardId,
        fieldName: params.fieldName,
      });

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                cardId: params.cardId,
                fieldName: params.fieldName,
                cleared: true,
              },
              null,
              2
            ),
          },
        ],
      };
    } catch (error) {
      return handleError(error);
    }
  },
});

export const getCustomFieldsTool = defineTool("read", {
  name: "planka_get_custom_fields",
  description:
    "Get custom field definitions (groups and their fields, with IDs) for a project (base/template groups), a board (board-wide groups), or a card (card-only groups). Use the IDs with planka_modify_custom_field_groups and planka_modify_custom_fields.",
  inputSchema: {
    type: "object" as const,
    properties: {
      projectId: {
        type: "string",
        description: "Project ID: list base (template) custom field groups",
      },
      boardId: {
        type: "string",
        description: "Board ID: list board-wide custom field groups",
      },
      cardId: {
        type: "string",
        description: "Card ID: list groups attached to this card",
      },
    },
  },
  handler: async (params: {
    projectId?: string;
    boardId?: string;
    cardId?: string;
  }) => {
    if (countDefined(params.projectId, params.boardId, params.cardId) !== 1) {
      return errorResult("Provide exactly one of projectId, boardId, or cardId");
    }

    try {
      const groups = await getCustomFieldDefinitions(params);
      return jsonResult({ ...params, groupCount: groups.length, groups });
    } catch (error) {
      return handleError(error);
    }
  },
});

export const modifyCustomFieldGroupsTool = defineTool("modify", {
  name: "planka_modify_custom_field_groups",
  description:
    "Create or update custom field groups. On create, the parent decides the scope: projectId = base (template) group reusable across the project's boards, boardId = board-wide group, cardId = group on one card. A board/card group can be created from a base group via baseCustomFieldGroupId. On update, pass customFieldGroupId or baseCustomFieldGroupId.",
  inputSchema: {
    type: "object" as const,
    properties: {
      action: {
        type: "string",
        enum: ["create", "update"],
        description: "Action to perform",
      },
      projectId: {
        type: "string",
        description: "Create a base (template) group in this project",
      },
      boardId: {
        type: "string",
        description: "Create a board-wide group on this board",
      },
      cardId: {
        type: "string",
        description: "Create a group on this card only",
      },
      customFieldGroupId: {
        type: "string",
        description: "Board/card group ID to update",
      },
      baseCustomFieldGroupId: {
        type: "string",
        description:
          "Create: base group to instantiate on a board/card. Update: base group ID to rename",
      },
      name: {
        type: "string",
        description:
          "Group name (required for base groups; optional when created from a base group)",
      },
      position: {
        type: "number",
        description: "Group position (board/card groups only)",
      },
    },
    required: ["action"],
  },
  handler: async (params: {
    action: "create" | "update";
    projectId?: string;
    boardId?: string;
    cardId?: string;
    customFieldGroupId?: string;
    baseCustomFieldGroupId?: string;
    name?: string;
    position?: number;
  }) => {
    try {
      if (params.action === "create") {
        const parsed = CreateCustomFieldGroupSchema.safeParse({
          projectId: params.projectId,
          boardId: params.boardId,
          cardId: params.cardId,
          name: params.name,
          baseCustomFieldGroupId: params.baseCustomFieldGroupId,
          position: params.position,
        });
        if (!parsed.success) return zodErrorResult(parsed.error);

        const group = await createCustomFieldGroup(parsed.data);
        const scope = params.projectId ? "base" : params.boardId ? "board" : "card";
        return jsonResult({ success: true, scope, group });
      }

      if (params.action !== "update") {
        return errorResult(`Unknown action '${params.action}'`);
      }

      if (countDefined(params.customFieldGroupId, params.baseCustomFieldGroupId) !== 1) {
        return errorResult(
          "Provide exactly one of customFieldGroupId or baseCustomFieldGroupId for update"
        );
      }

      if (params.baseCustomFieldGroupId) {
        const parsed = UpdateBaseCustomFieldGroupSchema.safeParse({
          name: params.name,
        });
        if (!parsed.success) return zodErrorResult(parsed.error);

        const group = await updateBaseCustomFieldGroup(
          params.baseCustomFieldGroupId,
          parsed.data
        );
        return jsonResult({ success: true, scope: "base", group });
      }

      const updates: Record<string, unknown> = {};
      if (params.name !== undefined) updates.name = params.name;
      if (params.position !== undefined) updates.position = params.position;
      const parsed = UpdateCustomFieldGroupSchema.safeParse(updates);
      if (!parsed.success) return zodErrorResult(parsed.error);
      if (Object.keys(parsed.data).length === 0) {
        return errorResult("Provide name or position to update");
      }

      const group = await updateCustomFieldGroup(
        params.customFieldGroupId!,
        parsed.data
      );
      return jsonResult({ success: true, group });
    } catch (error) {
      return handleError(error);
    }
  },
});

export const modifyCustomFieldsTool = defineTool("modify", {
  name: "planka_modify_custom_fields",
  description:
    "Create or update custom fields (the definitions, not card values). Create inside a board/card group (customFieldGroupId) or a base group (baseCustomFieldGroupId). Set values with planka_set_custom_field_value.",
  inputSchema: {
    type: "object" as const,
    properties: {
      action: {
        type: "string",
        enum: ["create", "update"],
        description: "Action to perform",
      },
      customFieldGroupId: {
        type: "string",
        description: "Board/card group to create the field in",
      },
      baseCustomFieldGroupId: {
        type: "string",
        description: "Base group to create the field in",
      },
      customFieldId: {
        type: "string",
        description: "Custom field ID (required for update)",
      },
      name: {
        type: "string",
        description: "Field name (required for create)",
      },
      position: {
        type: "number",
        description: "Field position within its group",
      },
      showOnFrontOfCard: {
        type: "boolean",
        description: "Show this field's value on the card face",
      },
    },
    required: ["action"],
  },
  handler: async (params: {
    action: "create" | "update";
    customFieldGroupId?: string;
    baseCustomFieldGroupId?: string;
    customFieldId?: string;
    name?: string;
    position?: number;
    showOnFrontOfCard?: boolean;
  }) => {
    try {
      if (params.action === "create") {
        if (
          countDefined(params.customFieldGroupId, params.baseCustomFieldGroupId) !== 1
        ) {
          return errorResult(
            "Provide exactly one of customFieldGroupId or baseCustomFieldGroupId for create"
          );
        }
        const parsed = CreateCustomFieldSchema.safeParse({
          name: params.name,
          position: params.position,
          showOnFrontOfCard: params.showOnFrontOfCard,
        });
        if (!parsed.success) return zodErrorResult(parsed.error);

        const field = await createCustomField(
          {
            customFieldGroupId: params.customFieldGroupId,
            baseCustomFieldGroupId: params.baseCustomFieldGroupId,
          },
          parsed.data
        );
        return jsonResult({ success: true, field });
      }

      if (params.action !== "update") {
        return errorResult(`Unknown action '${params.action}'`);
      }
      if (!params.customFieldId) {
        return errorResult("customFieldId is required for update action");
      }

      const updates: Record<string, unknown> = {};
      if (params.name !== undefined) updates.name = params.name;
      if (params.position !== undefined) updates.position = params.position;
      if (params.showOnFrontOfCard !== undefined)
        updates.showOnFrontOfCard = params.showOnFrontOfCard;
      const parsed = UpdateCustomFieldSchema.safeParse(updates);
      if (!parsed.success) return zodErrorResult(parsed.error);
      if (Object.keys(parsed.data).length === 0) {
        return errorResult("Provide name, position, or showOnFrontOfCard to update");
      }

      const field = await updateCustomField(params.customFieldId, parsed.data);
      return jsonResult({ success: true, field });
    } catch (error) {
      return handleError(error);
    }
  },
});

export const deleteCustomFieldGroupTool = defineTool("delete", {
  name: "planka_delete_custom_field_group",
  description:
    "Delete a custom field group with all its fields and card values. Pass customFieldGroupId (board/card group) or baseCustomFieldGroupId (project template group).",
  inputSchema: {
    type: "object" as const,
    properties: {
      customFieldGroupId: {
        type: "string",
        description: "Board/card group ID to delete",
      },
      baseCustomFieldGroupId: {
        type: "string",
        description: "Base (template) group ID to delete",
      },
    },
  },
  handler: async (params: {
    customFieldGroupId?: string;
    baseCustomFieldGroupId?: string;
  }) => {
    if (countDefined(params.customFieldGroupId, params.baseCustomFieldGroupId) !== 1) {
      return errorResult(
        "Provide exactly one of customFieldGroupId or baseCustomFieldGroupId"
      );
    }

    try {
      if (params.baseCustomFieldGroupId) {
        await deleteBaseCustomFieldGroup(params.baseCustomFieldGroupId);
        return jsonResult({
          success: true,
          message: `Base custom field group ${params.baseCustomFieldGroupId} deleted`,
        });
      }

      await deleteCustomFieldGroup(params.customFieldGroupId!);
      return jsonResult({
        success: true,
        message: `Custom field group ${params.customFieldGroupId} deleted`,
      });
    } catch (error) {
      return handleError(error);
    }
  },
});

export const deleteCustomFieldTool = defineTool("delete", {
  name: "planka_delete_custom_field",
  description: "Delete a custom field definition and all its card values.",
  inputSchema: {
    type: "object" as const,
    properties: {
      customFieldId: {
        type: "string",
        description: "Custom field ID to delete",
      },
    },
    required: ["customFieldId"],
  },
  handler: async (params: { customFieldId: string }) => {
    try {
      await deleteCustomField(params.customFieldId);
      return jsonResult({
        success: true,
        message: `Custom field ${params.customFieldId} deleted`,
      });
    } catch (error) {
      return handleError(error);
    }
  },
});

export const customFieldTools = [
  getCustomFieldsTool,
  modifyCustomFieldGroupsTool,
  modifyCustomFieldsTool,
  setCustomFieldValueTool,
  clearCustomFieldValueTool,
  deleteCustomFieldGroupTool,
  deleteCustomFieldTool,
];
