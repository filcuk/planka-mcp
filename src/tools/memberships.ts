/**
 * Membership tools for PLANKA MCP server.
 */
import { getBoardMembers } from "../operations/boards.js";
import { addCardMember, removeCardMember } from "../operations/memberships.js";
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

export const getBoardMembersTool = defineTool("read", {
  name: "planka_get_board_members",
  description:
    "List board members (users with board membership) with roles and membership IDs. Use this to find user IDs for assigning people to cards. To find users who are not on the board yet, use planka_get_users. To mention someone in a comment, write @username (converted automatically).",
  inputSchema: {
    type: "object" as const,
    properties: {
      boardId: {
        type: "string",
        description: "The board ID",
      },
    },
    required: ["boardId"],
  },
  handler: async (params: { boardId: string }) => {
    try {
      const members = await getBoardMembers(params.boardId);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                boardId: params.boardId,
                memberCount: members.length,
                members,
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

export const addCardMembersTool = defineTool("modify", {
  name: "planka_add_card_members",
  description: "Add users as members on a card.",
  inputSchema: {
    type: "object" as const,
    properties: {
      cardId: {
        type: "string",
        description: "The card ID",
      },
      userIds: {
        type: "array",
        items: { type: "string" },
        description: "User IDs to add as card members",
      },
    },
    required: ["cardId", "userIds"],
  },
  handler: async (params: { cardId: string; userIds: string[] }) => {
    try {
      let added = 0;
      for (const userId of params.userIds) {
        try {
          await addCardMember({ cardId: params.cardId, userId });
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
                membersAdded: added,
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

export const removeCardMembersTool = defineTool("delete", {
  name: "planka_remove_card_members",
  description: "Remove users from a card.",
  inputSchema: {
    type: "object" as const,
    properties: {
      cardId: {
        type: "string",
        description: "The card ID",
      },
      userIds: {
        type: "array",
        items: { type: "string" },
        description: "User IDs to remove from the card",
      },
    },
    required: ["cardId", "userIds"],
  },
  handler: async (params: { cardId: string; userIds: string[] }) => {
    try {
      let removed = 0;
      const failures: Array<{ userId: string; error: string }> = [];

      for (const userId of params.userIds) {
        try {
          await removeCardMember(params.cardId, userId);
          removed++;
        } catch (error) {
          failures.push({
            userId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      const allFailed =
        params.userIds.length > 0 && removed === 0 && failures.length > 0;

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: !allFailed,
                cardId: params.cardId,
                membersRemoved: removed,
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

export const membershipTools = [
  getBoardMembersTool,
  addCardMembersTool,
  removeCardMembersTool,
];
