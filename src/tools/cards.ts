/**
 * Card tools for PLANKA MCP server.
 */
import {
  createCard,
  getCardView,
  updateCard,
  moveCard,
  duplicateCard,
  deleteCard,
} from "../operations/cards.js";
import { createTasks } from "../operations/tasks.js";
import { addLabelToCard } from "../operations/labels.js";
import { formatCardDetails } from "../lib/format-card.js";
import { getBoard, BoardDetails, membersFromBoard } from "../operations/boards.js";
import { getList } from "../operations/lists.js";
import {
  needsMemberLookup,
  resolveTaskSpecs,
  TaskSpec,
} from "../operations/assignees.js";
import { describeLabels, resolveLabelRefs } from "../lib/labels.js";
import { looksLikePlankaId } from "../lib/mentions.js";
import { findUnassigned, TASK_SPEC_ITEM_SCHEMA } from "./tasks.js";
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

const POSITION_GAP = 65536;

/** Position that places a new card after the list's last card. */
export function endOfListPosition(board: BoardDetails, listId: string): number {
  const positions = board.cards
    .filter((card) => card.listId === listId)
    .map((card) => card.position);
  return positions.length > 0 ? Math.max(...positions) + POSITION_GAP : POSITION_GAP;
}

export const createCardTool = defineTool("modify", {
  name: "planka_create_card",
  description:
    "Create a new card on a board. Label it with the board's existing labels (IDs or names) and optionally add tasks; give a task an assignee when a specific person must action it.",
  inputSchema: {
    type: "object" as const,
    properties: {
      listId: {
        type: "string",
        description: "The list to create the card in",
      },
      name: {
        type: "string",
        description: "Card title",
      },
      type: {
        type: "string",
        enum: ["project", "story"],
        description: 'Card type (default: "project")',
      },
      description: {
        type: "string",
        description: "Card description (markdown supported)",
      },
      position: {
        type: "number",
        description: "Position in the list (lower = higher; default: end of list)",
      },
      tasks: {
        type: "array",
        items: TASK_SPEC_ITEM_SCHEMA,
        description:
          "Optional: tasks to add as a checklist (names, or { name, assignee } objects)",
      },
      dueDate: {
        type: "string",
        description: "Due date in ISO format",
      },
      labelIds: {
        type: "array",
        items: { type: "string" },
        description:
          "Label IDs or names to attach (names match case-insensitively; see planka_get_board for the board's labels)",
      },
    },
    required: ["listId", "name"],
  },
  handler: async (params: {
    listId: string;
    name: string;
    type?: "project" | "story";
    description?: string;
    position?: number;
    tasks?: TaskSpec[];
    dueDate?: string;
    labelIds?: string[];
  }) => {
    try {
      const taskSpecs = params.tasks ?? [];
      const labelRefs = params.labelIds ?? [];
      // The board is needed to append the card at the end of the list and to
      // resolve names. Resolve before creating anything, so bad input creates nothing.
      const needsBoard =
        params.position === undefined ||
        needsMemberLookup(taskSpecs) ||
        labelRefs.some((ref) => !looksLikePlankaId(ref));

      let board: BoardDetails | undefined;
      if (needsBoard) {
        const list = await getList(params.listId);
        board = await getBoard(list.boardId);
      }

      const resolvedTasks = resolveTaskSpecs(
        taskSpecs,
        board ? membersFromBoard(board) : undefined,
        "no card or tasks were created"
      );
      if ("error" in resolvedTasks) {
        return {
          content: [{ type: "text" as const, text: `Error: ${resolvedTasks.error}` }],
          isError: true,
        };
      }

      let labelIds = labelRefs;
      if (board) {
        const resolved = resolveLabelRefs(labelRefs, board.labels);
        if (resolved.unknown.length > 0) {
          return {
            content: [
              {
                type: "text" as const,
                text: `Error: Unknown labels: ${resolved.unknown.join(", ")} (no card was created). Board labels: ${describeLabels(board.labels)}`,
              },
            ],
            isError: true,
          };
        }
        labelIds = resolved.labelIds;
      }

      const position =
        params.position ?? (board ? endOfListPosition(board, params.listId) : undefined);

      const card = await createCard({
        listId: params.listId,
        name: params.name,
        type: params.type,
        description: params.description,
        position,
        dueDate: params.dueDate,
      });

      let tasksCreated = 0;
      let taskError: string | undefined;
      let unassigned: string[] = [];
      if (resolvedTasks.tasks.length > 0) {
        try {
          const tasks = await createTasks({
            cardId: card.id,
            tasks: resolvedTasks.tasks,
          });
          tasksCreated = tasks.length;
          unassigned = findUnassigned(resolvedTasks.tasks, tasks);
        } catch (error) {
          taskError = error instanceof Error ? error.message : String(error);
        }
      }

      let labelsAttached = 0;
      const labelErrors: string[] = [];
      if (labelIds.length > 0) {
        for (const labelId of labelIds) {
          try {
            await addLabelToCard({ cardId: card.id, labelId });
            labelsAttached++;
          } catch {
            labelErrors.push(labelId);
          }
        }
      }

      let labelHint: string | undefined;
      if (labelIds.length === 0) {
        try {
          const boardLabels = (board ?? (await getBoard(card.boardId))).labels;
          if (boardLabels.length > 0) {
            labelHint = `No labels set. Board labels: ${describeLabels(boardLabels)}. Add relevant ones with planka_add_card_labels.`;
          }
        } catch {
          // The hint is best-effort; the card was created successfully.
        }
      }

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                card: {
                  id: card.id,
                  name: card.name,
                  listId: card.listId,
                  type: card.type,
                  position: card.position,
                },
                tasksCreated,
                labelsAttached,
                ...(taskError && { taskError }),
                ...(unassigned.length > 0 && { assignmentFailed: unassigned }),
                ...(labelErrors.length > 0 && { labelErrors }),
                ...(labelHint && { hint: labelHint }),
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

export const getCardTool = defineTool("read", {
  name: "planka_get_card",
  description:
    "Get full details of a card including tasks, comments, labels, attachments, members, and custom fields.",
  inputSchema: {
    type: "object" as const,
    properties: {
      cardId: {
        type: "string",
        description: "The card ID",
      },
    },
    required: ["cardId"],
  },
  handler: async (params: { cardId: string }) => {
    try {
      const details = await getCardView(params.cardId);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(formatCardDetails(details), null, 2),
          },
        ],
      };
    } catch (error) {
      return handleError(error);
    }
  },
});

export const updateCardTool = defineTool("modify", {
  name: "planka_update_card",
  description:
    "Update a card's properties (name, description, due date, closed state, subscription, stopwatch, cover attachment).",
  inputSchema: {
    type: "object" as const,
    properties: {
      cardId: {
        type: "string",
        description: "The card ID",
      },
      name: {
        type: "string",
        description: "New card title",
      },
      description: {
        type: ["string", "null"],
        description: "New description (null to clear)",
      },
      dueDate: {
        type: ["string", "null"],
        description: "New due date (null to clear)",
      },
      isDueCompleted: {
        type: ["boolean", "null"],
        description: "Mark due date as complete/incomplete",
      },
      isClosed: {
        type: "boolean",
        description: "Mark card as closed/open",
      },
      isSubscribed: {
        type: "boolean",
        description: "Subscribe or unsubscribe the current user to card updates",
      },
      stopwatch: {
        type: ["object", "null"],
        description:
          "Time tracking state: { startedAt: ISO string, total: seconds }. Pass null to clear.",
        properties: {
          startedAt: { type: "string" },
          total: { type: "number" },
        },
      },
      type: {
        type: "string",
        enum: ["project", "story"],
        description: "Card type",
      },
      coverAttachmentId: {
        type: ["string", "null"],
        description: "Attachment ID to use as card cover (null to clear)",
      },
    },
    required: ["cardId"],
  },
  handler: async (params: {
    cardId: string;
    name?: string;
    description?: string | null;
    dueDate?: string | null;
    isDueCompleted?: boolean | null;
    isClosed?: boolean;
    isSubscribed?: boolean;
    stopwatch?: { startedAt: string; total: number } | null;
    type?: "project" | "story";
    coverAttachmentId?: string | null;
  }) => {
    try {
      const { cardId, ...updates } = params;

      const filteredUpdates: Record<string, unknown> = {};
      if (updates.name !== undefined) filteredUpdates.name = updates.name;
      if (updates.description !== undefined)
        filteredUpdates.description = updates.description;
      if (updates.dueDate !== undefined)
        filteredUpdates.dueDate = updates.dueDate;
      if (updates.isDueCompleted !== undefined)
        filteredUpdates.isDueCompleted = updates.isDueCompleted;
      if (updates.isClosed !== undefined)
        filteredUpdates.isClosed = updates.isClosed;
      if (updates.isSubscribed !== undefined)
        filteredUpdates.isSubscribed = updates.isSubscribed;
      if (updates.stopwatch !== undefined)
        filteredUpdates.stopwatch = updates.stopwatch;
      if (updates.type !== undefined) filteredUpdates.type = updates.type;
      if (updates.coverAttachmentId !== undefined)
        filteredUpdates.coverAttachmentId = updates.coverAttachmentId;

      const card = await updateCard(cardId, filteredUpdates);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                card: {
                  id: card.id,
                  name: card.name,
                  description: card.description,
                  dueDate: card.dueDate,
                  isDueCompleted: card.isDueCompleted,
                  isClosed: card.isClosed,
                  isSubscribed: card.isSubscribed,
                  stopwatch: card.stopwatch,
                  coverAttachmentId: card.coverAttachmentId,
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

export const moveCardTool = defineTool("modify", {
  name: "planka_move_card",
  description:
    "Move a card to a different list or position. Use this for workflow transitions (e.g., 'To Do' -> 'In Progress').",
  inputSchema: {
    type: "object" as const,
    properties: {
      cardId: {
        type: "string",
        description: "The card ID",
      },
      listId: {
        type: "string",
        description: "Target list ID",
      },
      boardId: {
        type: "string",
        description: "Target board ID (for cross-board moves)",
      },
      position: {
        type: "number",
        description:
          "Position in the list (lower = higher). Default: end of list",
      },
    },
    required: ["cardId", "listId"],
  },
  handler: async (params: {
    cardId: string;
    listId: string;
    boardId?: string;
    position?: number;
  }) => {
    try {
      const card = await moveCard({
        cardId: params.cardId,
        listId: params.listId,
        boardId: params.boardId,
        position: params.position ?? 65536,
      });

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                card: {
                  id: card.id,
                  name: card.name,
                  listId: card.listId,
                  boardId: card.boardId,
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

export const duplicateCardTool = defineTool("modify", {
  name: "planka_duplicate_card",
  description:
    "Duplicate a card with its tasks, labels, members, attachments, and custom fields. By default the copy is placed directly below the original in the same list.",
  inputSchema: {
    type: "object" as const,
    properties: {
      cardId: {
        type: "string",
        description: "The card ID to duplicate",
      },
      name: {
        type: "string",
        description: "Name for the copy (defaults to PLANKA's naming)",
      },
      listId: {
        type: "string",
        description: "Target list ID (defaults to the original card's list)",
      },
      boardId: {
        type: "string",
        description: "Target board ID (for cross-board duplicates; requires listId)",
      },
      position: {
        type: "number",
        description:
          "Position in the target list (lower = higher). Default: below the original, or top of listId",
      },
    },
    required: ["cardId"],
  },
  handler: async (params: {
    cardId: string;
    name?: string;
    listId?: string;
    boardId?: string;
    position?: number;
  }) => {
    try {
      if (params.boardId && !params.listId) {
        return {
          content: [
            {
              type: "text" as const,
              text: "Error: listId is required when boardId is provided",
            },
          ],
          isError: true,
        };
      }

      const card = await duplicateCard(params);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                sourceCardId: params.cardId,
                card: {
                  id: card.id,
                  name: card.name,
                  listId: card.listId,
                  boardId: card.boardId,
                  position: card.position,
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

export const deleteCardTool = defineTool("delete", {
  name: "planka_delete_card",
  description: "Permanently delete a card. This cannot be undone.",
  inputSchema: {
    type: "object" as const,
    properties: {
      cardId: {
        type: "string",
        description: "The card ID to delete",
      },
    },
    required: ["cardId"],
  },
  handler: async (params: { cardId: string }) => {
    try {
      await deleteCard(params.cardId);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                message: `Card ${params.cardId} deleted`,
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

export const cardTools = [
  createCardTool,
  getCardTool,
  updateCardTool,
  moveCardTool,
  duplicateCardTool,
  deleteCardTool,
];
