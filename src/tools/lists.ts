/**
 * List tools for PLANKA MCP server.
 */
import {
  createList,
  updateList,
  deleteList,
  sortList,
  moveListCards,
  clearList,
} from "../operations/lists.js";
import { Card } from "../schemas/entities.js";
import { ListColorSchema } from "../schemas/entities.js";
import { PlankaError } from "../errors.js";
import { defineTool } from "./types.js";

const validListColors = ListColorSchema.options.join(", ");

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

function summarizeCards(cards: Card[]) {
  return cards.map((card) => ({
    id: card.id,
    name: card.name,
    listId: card.listId,
    position: card.position,
  }));
}

export const modifyListsTool = defineTool("modify", {
  name: "planka_modify_lists",
  description:
    "Create or update lists on a board, sort a list's cards, or move all cards from a closed list into an archive list.",
  inputSchema: {
    type: "object" as const,
    properties: {
      action: {
        type: "string",
        enum: ["create", "update", "sort", "move_cards"],
        description:
          "Action to perform. sort: reorder all cards in listId by sortBy. move_cards: move every card from a closed listId into the archive list targetListId.",
      },
      boardId: {
        type: "string",
        description: "Board ID (required for create)",
      },
      listId: {
        type: "string",
        description: "List ID (required for update, sort, and move_cards)",
      },
      sortBy: {
        type: "string",
        enum: ["name", "dueDate", "createdAt"],
        description: "Card field to sort by (required for sort)",
      },
      order: {
        type: "string",
        enum: ["asc", "desc"],
        description: "Sort order (sort only; PLANKA default is asc)",
      },
      targetListId: {
        type: "string",
        description: "Archive list ID to move cards into (required for move_cards)",
      },
      name: {
        type: "string",
        description: "List name",
      },
      position: {
        type: "number",
        description: "List position",
      },
      type: {
        type: "string",
        enum: ["active", "closed", "archive", "trash"],
        description:
          "List type (defaults to active for normal kanban columns)",
      },
      color: {
        type: ["string", "null"],
        description: `List color. Valid colors: ${validListColors}`,
      },
    },
    required: ["action"],
  },
  handler: async (params: {
    action: "create" | "update" | "sort" | "move_cards";
    boardId?: string;
    listId?: string;
    sortBy?: "name" | "dueDate" | "createdAt";
    order?: "asc" | "desc";
    targetListId?: string;
    name?: string;
    position?: number;
    type?: "active" | "closed" | "archive" | "trash";
    color?: string | null;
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

        const list = await createList({
          boardId: params.boardId,
          name: params.name,
          type: params.type,
          position: params.position,
        });

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  success: true,
                  list: {
                    id: list.id,
                    name: list.name,
                    type: list.type,
                    position: list.position,
                  },
                },
                null,
                2
              ),
            },
          ],
        };
      }

      if (!params.listId) {
        return errorResult(`listId is required for ${params.action} action`);
      }

      if (params.action === "sort") {
        if (!params.sortBy) {
          return errorResult("sortBy is required for sort action");
        }

        const { list, cards } = await sortList(params.listId, {
          fieldName: params.sortBy,
          order: params.order,
        });

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  success: true,
                  listId: list.id,
                  sortedBy: params.sortBy,
                  order: params.order ?? "asc",
                  cards: summarizeCards(cards),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      if (params.action === "move_cards") {
        if (!params.targetListId) {
          return errorResult("targetListId is required for move_cards action");
        }

        const { cards } = await moveListCards(params.listId, {
          targetListId: params.targetListId,
        });

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  success: true,
                  fromListId: params.listId,
                  toListId: params.targetListId,
                  cardsMoved: cards.length,
                  cards: summarizeCards(cards),
                },
                null,
                2
              ),
            },
          ],
        };
      }

      if (params.action !== "update") {
        return errorResult(`Unknown action '${params.action}'`);
      }

      const updates: Record<string, unknown> = {};
      if (params.name !== undefined) updates.name = params.name;
      if (params.position !== undefined) updates.position = params.position;
      if (params.type !== undefined) updates.type = params.type;
      if (params.color !== undefined) {
        if (params.color === null) {
          updates.color = null;
        } else {
          const colorParse = ListColorSchema.safeParse(params.color);
          if (!colorParse.success) {
            return {
              content: [
                {
                  type: "text" as const,
                  text: `Error: Invalid color '${params.color}'. Valid colors: ${validListColors}`,
                },
              ],
              isError: true,
            };
          }
          updates.color = colorParse.data;
        }
      }

      const list = await updateList(params.listId, updates);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                list: {
                  id: list.id,
                  name: list.name,
                  type: list.type,
                  position: list.position,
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

export const deleteListTool = defineTool("delete", {
  name: "planka_delete_list",
  description: "Delete a list from a board. This cannot be undone.",
  inputSchema: {
    type: "object" as const,
    properties: {
      listId: {
        type: "string",
        description: "List ID to delete",
      },
    },
    required: ["listId"],
  },
  handler: async (params: { listId: string }) => {
    try {
      await deleteList(params.listId);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                message: `List ${params.listId} deleted`,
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

export const clearListTool = defineTool("delete", {
  name: "planka_clear_list",
  description:
    "Permanently delete all cards in a trash-type list (empty the trash). Only works on lists of type 'trash'. This cannot be undone.",
  inputSchema: {
    type: "object" as const,
    properties: {
      listId: {
        type: "string",
        description: "Trash list ID to clear",
      },
    },
    required: ["listId"],
  },
  handler: async (params: { listId: string }) => {
    try {
      const list = await clearList(params.listId);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                message: `All cards in list ${list.id} deleted`,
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

export const listTools = [modifyListsTool, deleteListTool, clearListTool];
