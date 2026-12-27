/**
 * Task tools for PLANKA MCP server.
 */
import {
  createTasks,
  updateTask,
  deleteTask,
  createTaskList,
  updateTaskList,
  deleteTaskList,
} from "../operations/tasks.js";
import { getCard } from "../operations/cards.js";
import { getBoard, membersFromBoard } from "../operations/boards.js";
import {
  needsMemberLookup,
  resolveAssignee,
  resolveTaskSpecs,
  ResolvedTaskInput,
  TaskSpec,
} from "../operations/assignees.js";
import { describeMembers, looksLikePlankaId } from "../lib/mentions.js";
import { Task } from "../schemas/entities.js";
import { PlankaError } from "../errors.js";
import { defineTool } from "./types.js";

/** JSON Schema for task inputs: a name, or { name, assignee }. */
export const TASK_SPEC_ITEM_SCHEMA = {
  anyOf: [
    { type: "string" },
    {
      type: "object",
      properties: {
        name: { type: "string", description: "Task name" },
        assignee: {
          type: "string",
          description:
            "Who must action this task: @username, full name, or user ID (must be a board member)",
        },
      },
      required: ["name"],
    },
  ],
};

async function loadCardMembers(cardId: string) {
  const { card } = await getCard(cardId);
  return membersFromBoard(await getBoard(card.boardId));
}

/** Names of tasks whose requested assignee did not stick. */
export function findUnassigned(requested: ResolvedTaskInput[], created: Task[]): string[] {
  return requested
    .filter(
      (input, index) =>
        input.assigneeUserId !== undefined &&
        created[index]?.assigneeUserId !== input.assigneeUserId
    )
    .map((input) => input.name);
}

function handleError(error: unknown) {
  if (error instanceof PlankaError) {
    return {
      content: [{ type: "text" as const, text: `Error: ${error.message}` }],
      isError: true,
    };
  }
  throw error;
}

export const createTasksTool = defineTool("modify", {
  name: "planka_create_tasks",
  description:
    "Add one or more tasks (checklist items) to a card. When a specific person must action a task, give it an assignee ({ name, assignee: \"@username\" }).",
  inputSchema: {
    type: "object" as const,
    properties: {
      cardId: {
        type: "string",
        description: "The card ID",
      },
      tasks: {
        type: "array",
        items: TASK_SPEC_ITEM_SCHEMA,
        minItems: 1,
        description: "Tasks to create: names, or { name, assignee } objects",
      },
    },
    required: ["cardId", "tasks"],
  },
  handler: async (params: { cardId: string; tasks: TaskSpec[] }) => {
    try {
      const members = needsMemberLookup(params.tasks)
        ? await loadCardMembers(params.cardId)
        : undefined;
      const resolved = resolveTaskSpecs(params.tasks, members);
      if ("error" in resolved) {
        return {
          content: [{ type: "text" as const, text: `Error: ${resolved.error}` }],
          isError: true,
        };
      }

      const tasks = await createTasks({
        cardId: params.cardId,
        tasks: resolved.tasks,
      });
      const unassigned = findUnassigned(resolved.tasks, tasks);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                tasksCreated: tasks.length,
                tasks: tasks.map((task) => ({
                  id: task.id,
                  name: task.name,
                  isCompleted: task.isCompleted,
                  ...(task.assigneeUserId && { assigneeUserId: task.assigneeUserId }),
                })),
                ...(unassigned.length > 0 && {
                  assignmentFailed: unassigned,
                  hint: "These tasks were created but could not be assigned; retry with planka_update_task.",
                }),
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

export const updateTaskTool = defineTool("modify", {
  name: "planka_update_task",
  description:
    "Update a task's name, completion status, position, assignee, or linked card. Assign tasks that a specific person must action; assignee accepts @username or a full name (pass cardId) or a user ID.",
  inputSchema: {
    type: "object" as const,
    properties: {
      taskId: {
        type: "string",
        description: "The task ID",
      },
      name: {
        type: "string",
        description: "New task name",
      },
      isCompleted: {
        type: "boolean",
        description: "Mark as complete/incomplete",
      },
      position: {
        type: "number",
        description: "New position within the task list",
      },
      assigneeUserId: {
        type: ["string", "null"],
        description: "User ID to assign (null to unassign)",
      },
      assignee: {
        type: "string",
        description:
          "Assignee as @username, full name, or user ID (names need cardId)",
      },
      cardId: {
        type: "string",
        description: "Card the task belongs to; needed to resolve assignee by name",
      },
      linkedCardId: {
        type: ["string", "null"],
        description: "Card ID to link this task to (null to unlink)",
      },
    },
    required: ["taskId"],
  },
  handler: async (params: {
    taskId: string;
    name?: string;
    isCompleted?: boolean;
    position?: number;
    assigneeUserId?: string | null;
    assignee?: string;
    cardId?: string;
    linkedCardId?: string | null;
  }) => {
    try {
      const { taskId, assignee, cardId, ...updates } = params;

      if (assignee !== undefined && updates.assigneeUserId !== undefined) {
        return {
          content: [
            {
              type: "text" as const,
              text: "Error: Provide either assignee or assigneeUserId, not both",
            },
          ],
          isError: true,
        };
      }

      if (assignee !== undefined) {
        if (!cardId && !looksLikePlankaId(assignee)) {
          return {
            content: [
              {
                type: "text" as const,
                text: "Error: cardId is required to resolve an assignee by name",
              },
            ],
            isError: true,
          };
        }
        const members = cardId ? await loadCardMembers(cardId) : undefined;
        const resolved = resolveAssignee(assignee, members);
        if ("error" in resolved) {
          return {
            content: [
              {
                type: "text" as const,
                text: `Error: ${resolved.error}. Board members: ${describeMembers(members ?? [])}`,
              },
            ],
            isError: true,
          };
        }
        updates.assigneeUserId = resolved.userId;
      }

      const filteredUpdates: Record<string, unknown> = {};
      if (updates.name !== undefined) filteredUpdates.name = updates.name;
      if (updates.isCompleted !== undefined)
        filteredUpdates.isCompleted = updates.isCompleted;
      if (updates.position !== undefined)
        filteredUpdates.position = updates.position;
      if (updates.assigneeUserId !== undefined)
        filteredUpdates.assigneeUserId = updates.assigneeUserId;
      if (updates.linkedCardId !== undefined)
        filteredUpdates.linkedCardId = updates.linkedCardId;

      const task = await updateTask(taskId, filteredUpdates);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                task: {
                  id: task.id,
                  name: task.name,
                  isCompleted: task.isCompleted,
                  position: task.position,
                  assigneeUserId: task.assigneeUserId,
                  linkedCardId: task.linkedCardId,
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

export const deleteTaskTool = defineTool("delete", {
  name: "planka_delete_task",
  description: "Delete a task from a card.",
  inputSchema: {
    type: "object" as const,
    properties: {
      taskId: {
        type: "string",
        description: "The task ID to delete",
      },
    },
    required: ["taskId"],
  },
  handler: async (params: { taskId: string }) => {
    try {
      await deleteTask(params.taskId);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                message: `Task ${params.taskId} deleted`,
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

export const modifyTaskListsTool = defineTool("modify", {
  name: "planka_modify_task_lists",
  description:
    "Create or update named task lists (checklists) on a card.",
  inputSchema: {
    type: "object" as const,
    properties: {
      action: {
        type: "string",
        enum: ["create", "update"],
        description: "Action to perform",
      },
      cardId: {
        type: "string",
        description: "Card ID (required for create)",
      },
      taskListId: {
        type: "string",
        description: "Task list ID (required for update)",
      },
      name: {
        type: "string",
        description: "Task list name (required for create)",
      },
      position: {
        type: "number",
        description: "Task list position",
      },
      showOnFrontOfCard: {
        type: "boolean",
        description: "Show checklist summary on card front",
      },
      hideCompletedTasks: {
        type: "boolean",
        description: "Hide completed tasks in the checklist",
      },
    },
    required: ["action"],
  },
  handler: async (params: {
    action: "create" | "update";
    cardId?: string;
    taskListId?: string;
    name?: string;
    position?: number;
    showOnFrontOfCard?: boolean;
    hideCompletedTasks?: boolean;
  }) => {
    try {
      if (params.action === "create") {
        if (!params.cardId || !params.name) {
          return {
            content: [
              {
                type: "text" as const,
                text: "Error: cardId and name are required for create action",
              },
            ],
            isError: true,
          };
        }

        const taskList = await createTaskList(
          params.cardId,
          params.name,
          params.position
        );

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  success: true,
                  taskList: {
                    id: taskList.id,
                    name: taskList.name,
                    position: taskList.position,
                  },
                },
                null,
                2
              ),
            },
          ],
        };
      }

      if (!params.taskListId) {
        return {
          content: [
            {
              type: "text" as const,
              text: "Error: taskListId is required for update action",
            },
          ],
          isError: true,
        };
      }

      const updates: Record<string, unknown> = {};
      if (params.name !== undefined) updates.name = params.name;
      if (params.position !== undefined) updates.position = params.position;
      if (params.showOnFrontOfCard !== undefined)
        updates.showOnFrontOfCard = params.showOnFrontOfCard;
      if (params.hideCompletedTasks !== undefined)
        updates.hideCompletedTasks = params.hideCompletedTasks;

      const taskList = await updateTaskList(params.taskListId, updates);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                taskList: {
                  id: taskList.id,
                  name: taskList.name,
                  position: taskList.position,
                  showOnFrontOfCard: taskList.showOnFrontOfCard,
                  hideCompletedTasks: taskList.hideCompletedTasks,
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

export const deleteTaskListTool = defineTool("delete", {
  name: "planka_delete_task_list",
  description: "Delete a task list (checklist) and all its tasks from a card.",
  inputSchema: {
    type: "object" as const,
    properties: {
      taskListId: {
        type: "string",
        description: "Task list ID to delete",
      },
    },
    required: ["taskListId"],
  },
  handler: async (params: { taskListId: string }) => {
    try {
      await deleteTaskList(params.taskListId);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                message: `Task list ${params.taskListId} deleted`,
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

export const taskTools = [
  createTasksTool,
  updateTaskTool,
  deleteTaskTool,
  modifyTaskListsTool,
  deleteTaskListTool,
];
