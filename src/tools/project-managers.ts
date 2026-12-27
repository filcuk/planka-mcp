/**
 * Project manager tools for PLANKA MCP server.
 */
import {
  addProjectManager,
  deleteProjectManager,
  getProjectManagers,
} from "../operations/project-managers.js";
import { PlankaError } from "../errors.js";
import { isAlreadyExistsError } from "../lib/already-exists.js";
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

function jsonResult(payload: unknown) {
  return {
    content: [
      { type: "text" as const, text: JSON.stringify(payload, null, 2) },
    ],
  };
}

export const modifyProjectManagersTool = defineTool(
  "modify",
  {
    name: "planka_modify_project_managers",
    description:
      "List or add project managers on a project. The user must have the admin or projectOwner role. Use list to get projectManagerId values for planka_delete_project_manager.",
    inputSchema: {
      type: "object" as const,
      properties: {
        action: {
          type: "string",
          enum: ["list", "add"],
          description: "Action to perform",
        },
        projectId: {
          type: "string",
          description: "Project ID",
        },
        userId: {
          type: "string",
          description: "User ID to add as project manager (required for add)",
        },
      },
      required: ["action", "projectId"],
    },
    handler: async (params: {
      action: "list" | "add";
      projectId: string;
      userId?: string;
    }) => {
      try {
        if (params.action === "list") {
          const managers = await getProjectManagers(params.projectId);
          return jsonResult({
            projectId: params.projectId,
            managerCount: managers.length,
            managers,
          });
        }

        if (params.action !== "add") {
          return errorResult(`Unknown action '${params.action}'`);
        }
        if (!params.userId) {
          return errorResult("userId is required for add action");
        }

        try {
          const manager = await addProjectManager(params.projectId, params.userId);
          return jsonResult({
            success: true,
            projectManager: {
              projectManagerId: manager.id,
              projectId: manager.projectId,
              userId: manager.userId,
            },
          });
        } catch (error) {
          if (isAlreadyExistsError(error)) {
            return jsonResult({
              success: true,
              message: `User ${params.userId} is already a project manager`,
            });
          }
          throw error;
        }
      } catch (error) {
        return handleError(error);
      }
    },
  },
  { defaultEnabled: false }
);

export const deleteProjectManagerTool = defineTool("delete", {
  name: "planka_delete_project_manager",
  description:
    "Remove a project manager from a project. PLANKA refuses to remove the last project manager.",
  inputSchema: {
    type: "object" as const,
    properties: {
      projectManagerId: {
        type: "string",
        description: "Project manager ID (from planka_modify_project_managers list)",
      },
    },
    required: ["projectManagerId"],
  },
  handler: async (params: { projectManagerId: string }) => {
    try {
      await deleteProjectManager(params.projectManagerId);
      return jsonResult({
        success: true,
        message: `Project manager ${params.projectManagerId} removed`,
      });
    } catch (error) {
      return handleError(error);
    }
  },
});

export const projectManagerTools = [
  modifyProjectManagersTool,
  deleteProjectManagerTool,
];
