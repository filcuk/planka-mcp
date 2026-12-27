/**
 * Shared MCP server factory for PLANKA kanban boards.
 */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { getToolDefinitions, resolveToolCall } from "./tools/index.js";
import { PlankaError, PlankaConfigError } from "./errors.js";
import { CONFIG_HELP_TEXT } from "./config/client-config.js";
import { appendNotificationHint } from "./lib/notification-hints.js";

export const SERVER_NAME = "planka-mcp";
export const SERVER_VERSION = "1.7.0";

/**
 * Sent to clients on initialize; most clients add it to the agent's prompt.
 */
export const SERVER_INSTRUCTIONS = [
  "PLANKA kanban server. Working conventions:",
  "- Notifications: at the start of Planka work, and whenever a tool result says there are unread Planka notifications, call planka_get_notifications. Act on mentions and comments (reply on the card with planka_add_comment where a reply is expected), then call planka_mark_notifications_read.",
  "- Mentions: to tag someone, write @username or @Full Name in a comment; planka_add_comment converts it into a real PLANKA mention. Only board members can be mentioned; find them with planka_get_board_members.",
  "- Tasks: when a specific person must action a task, set its assignee (planka_create_tasks / planka_create_card accept { name, assignee: \"@username\" }; planka_update_task accepts assignee).",
  "- Labels: label new cards with the board's existing labels (planka_create_card and planka_add_card_labels accept label names). Reuse labels instead of creating near-duplicates; new labels are appended after the last one.",
].join("\n");

/**
 * Create and configure the PLANKA MCP server with tool handlers.
 */
export function createPlankaServer(): Server {
  const server = new Server(
    {
      name: SERVER_NAME,
      version: SERVER_VERSION,
    },
    {
      capabilities: {
        tools: {},
      },
      instructions: SERVER_INSTRUCTIONS,
    }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: getToolDefinitions(),
    };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    const resolved = resolveToolCall(name);
    if ("error" in resolved) {
      return {
        content: [{ type: "text", text: resolved.error }],
        isError: true,
      };
    }

    const { tool } = resolved;
    try {
      const result = await tool.handler(args || {});
      return await appendNotificationHint(name, result);
    } catch (error) {
      if (error instanceof PlankaConfigError) {
        return {
          content: [
            {
              type: "text",
              text: `Configuration error: ${error.message}\n\n${CONFIG_HELP_TEXT}`,
            },
          ],
          isError: true,
        };
      }

      if (error instanceof PlankaError) {
        return {
          content: [
            {
              type: "text",
              text: `PLANKA error: ${error.message}`,
            },
          ],
          isError: true,
        };
      }

      console.error(`Error in tool ${name}:`, error);
      return {
        content: [
          {
            type: "text",
            text: `Unexpected error: ${error instanceof Error ? error.message : "Unknown error"}`,
          },
        ],
        isError: true,
      };
    }
  });

  return server;
}
