/**
 * Label tools for PLANKA MCP server.
 */
import {
  createLabel,
  updateLabel,
  deleteLabel,
  addLabelToCard,
  removeLabelFromCard,
} from "../operations/labels.js";
import { LabelColorSchema } from "../schemas/entities.js";
import { getBoardLabels } from "../operations/boards.js";
import { getCard } from "../operations/cards.js";
import { describeLabels, resolveLabelRefs } from "../lib/labels.js";
import { looksLikePlankaId } from "../lib/mentions.js";
import { PlankaError } from "../errors.js";
import { isAlreadyExistsError } from "../lib/already-exists.js";
import { defineTool } from "./types.js";

const validColors = LabelColorSchema.options.join(", ");

function handleError(error: unknown) {
  if (error instanceof PlankaError) {
    return {
      content: [{ type: "text" as const, text: `Error: ${error.message}` }],
      isError: true,
    };
  }
  throw error;
}

export const modifyLabelsTool = defineTool("modify", {
  name: "planka_modify_labels",
  description:
    "Create or update labels on a board. Reuse existing labels (see planka_get_board) instead of adding near-duplicates: create returns the existing label when the name matches ignoring case and punctuation. New labels go after the board's last label unless position is given.",
  inputSchema: {
    type: "object" as const,
    properties: {
      action: {
        type: "string",
        enum: ["create", "update"],
        description: "Action to perform",
      },
      boardId: {
        type: "string",
        description: "Board ID (required for create)",
      },
      labelId: {
        type: "string",
        description: "Label ID (required for update)",
      },
      name: {
        type: "string",
        description: "Label name",
      },
      color: {
        type: "string",
        description: `Label color. Valid colors: ${validColors}`,
      },
      position: {
        type: "number",
        description:
          "Label position on the board (lower comes first; labels are spaced by 65536). Omit on create to append after the last label",
      },
    },
    required: ["action"],
  },
  handler: async (params: {
    action: "create" | "update";
    boardId?: string;
    labelId?: string;
    name?: string;
    color?: string;
    position?: number;
  }) => {
    try {
      if (params.action === "create") {
        if (!params.boardId) {
          return {
            content: [
              {
                type: "text" as const,
                text: "Error: boardId is required for create action",
              },
            ],
            isError: true,
          };
        }
        if (!params.name) {
          return {
            content: [
              {
                type: "text" as const,
                text: "Error: name is required for create action",
              },
            ],
            isError: true,
          };
        }
        if (!params.color) {
          return {
            content: [
              {
                type: "text" as const,
                text: "Error: color is required for create action",
              },
            ],
            isError: true,
          };
        }

        const colorParse = LabelColorSchema.safeParse(params.color);
        if (!colorParse.success) {
          return {
            content: [
              {
                type: "text" as const,
                text: `Error: Invalid color '${params.color}'. Valid colors: ${validColors}`,
              },
            ],
            isError: true,
          };
        }

        const { label, existing } = await createLabel({
          boardId: params.boardId,
          name: params.name,
          color: colorParse.data,
          position: params.position,
        });

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  success: true,
                  ...(existing && {
                    existing: true,
                    message: `A label named "${label.name}" already exists on this board; reusing it instead of creating a duplicate.`,
                  }),
                  label: {
                    id: label.id,
                    name: label.name,
                    color: label.color,
                    position: label.position,
                  },
                },
                null,
                2
              ),
            },
          ],
        };
      }

      if (!params.labelId) {
        return {
          content: [
            {
              type: "text" as const,
              text: "Error: labelId is required for update action",
            },
          ],
          isError: true,
        };
      }

      const updates: Record<string, unknown> = {};
      if (params.name !== undefined) updates.name = params.name;
      if (params.position !== undefined) updates.position = params.position;
      if (params.color !== undefined) {
        const colorParse = LabelColorSchema.safeParse(params.color);
        if (!colorParse.success) {
          return {
            content: [
              {
                type: "text" as const,
                text: `Error: Invalid color '${params.color}'. Valid colors: ${validColors}`,
              },
            ],
            isError: true,
          };
        }
        updates.color = colorParse.data;
      }

      const label = await updateLabel(params.labelId, updates);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                label: {
                  id: label.id,
                  name: label.name,
                  color: label.color,
                  position: label.position,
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

export const deleteLabelTool = defineTool("delete", {
  name: "planka_delete_label",
  description: "Delete a label from a board.",
  inputSchema: {
    type: "object" as const,
    properties: {
      labelId: {
        type: "string",
        description: "Label ID to delete",
      },
    },
    required: ["labelId"],
  },
  handler: async (params: { labelId: string }) => {
    try {
      await deleteLabel(params.labelId);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                message: `Label ${params.labelId} deleted`,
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

export const addCardLabelsTool = defineTool("modify", {
  name: "planka_add_card_labels",
  description:
    "Add labels to a card by label ID or name (names match case-insensitively). Use the board's existing labels.",
  inputSchema: {
    type: "object" as const,
    properties: {
      cardId: {
        type: "string",
        description: "The card ID",
      },
      labelIds: {
        type: "array",
        items: { type: "string" },
        description: "Label IDs or names to add",
      },
    },
    required: ["cardId", "labelIds"],
  },
  handler: async (params: { cardId: string; labelIds: string[] }) => {
    try {
      let labelIds = params.labelIds;
      if (labelIds.some((ref) => !looksLikePlankaId(ref))) {
        const { card } = await getCard(params.cardId);
        const boardLabels = await getBoardLabels(card.boardId);
        const resolved = resolveLabelRefs(labelIds, boardLabels);
        if (resolved.unknown.length > 0) {
          return {
            content: [
              {
                type: "text" as const,
                text: `Error: Unknown labels: ${resolved.unknown.join(", ")}. Board labels: ${describeLabels(boardLabels)}`,
              },
            ],
            isError: true,
          };
        }
        labelIds = resolved.labelIds;
      }

      let added = 0;
      for (const labelId of labelIds) {
        try {
          await addLabelToCard({ cardId: params.cardId, labelId });
          added++;
        } catch (error) {
          if (!isAlreadyExistsError(error)) {
            throw error;
          }
        }
      }

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                cardId: params.cardId,
                labelsAdded: added,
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

export const removeCardLabelsTool = defineTool("delete", {
  name: "planka_remove_card_labels",
  description: "Remove labels from a card.",
  inputSchema: {
    type: "object" as const,
    properties: {
      cardId: {
        type: "string",
        description: "The card ID",
      },
      labelIds: {
        type: "array",
        items: { type: "string" },
        description: "Label IDs to remove",
      },
    },
    required: ["cardId", "labelIds"],
  },
  handler: async (params: { cardId: string; labelIds: string[] }) => {
    try {
      let removed = 0;
      const failures: Array<{ labelId: string; error: string }> = [];

      for (const labelId of params.labelIds) {
        try {
          await removeLabelFromCard(params.cardId, labelId);
          removed++;
        } catch (error) {
          failures.push({
            labelId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      const allFailed =
        params.labelIds.length > 0 && removed === 0 && failures.length > 0;

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: !allFailed,
                cardId: params.cardId,
                labelsRemoved: removed,
                ...(failures.length > 0 && { failures }),
              },
              null,
              2
            ),
          },
        ],
        ...(allFailed && { isError: true }),
      };
    } catch (error) {
      return handleError(error);
    }
  },
});

export const labelTools = [
  modifyLabelsTool,
  deleteLabelTool,
  addCardLabelsTool,
  removeCardLabelsTool,
];
