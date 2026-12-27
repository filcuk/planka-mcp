/**
 * Comment tools for PLANKA MCP server.
 */
import {
  createComment,
  getCommentsForCard,
  updateComment,
  deleteComment,
} from "../operations/comments.js";
import { resolveCommentMentions } from "../operations/mentions.js";
import {
  extractMentions,
  hasPlainMentions,
  MentionResolution,
  resolveMentions,
} from "../lib/mentions.js";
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

const UNRESOLVED_HINT =
  "These were left as plain text and nobody was notified. Use planka_get_board_members for valid usernames (users must be board members).";

function mentionSummary(resolution: MentionResolution) {
  return {
    ...(resolution.mentioned.length > 0 && { mentioned: resolution.mentioned }),
    ...(resolution.unresolved.length > 0 && {
      unresolvedMentions: resolution.unresolved,
      mentionHint: UNRESOLVED_HINT,
    }),
  };
}

function authorsById(
  comments: Array<{ author?: { id: string; name: string; username?: string | null } }>
) {
  const users = new Map<string, { name: string; username?: string | null }>();
  for (const comment of comments) {
    if (comment.author) users.set(comment.author.id, comment.author);
  }
  return users;
}

export const addCommentTool = defineTool("modify", {
  name: "planka_add_comment",
  description:
    "Add a comment to a card. To tag someone, write @username or @Full Name: the tool converts it to a PLANKA mention so they get notified (they must be a board member). The response lists who was mentioned and any names that could not be matched.",
  inputSchema: {
    type: "object" as const,
    properties: {
      cardId: {
        type: "string",
        description: "The card ID",
      },
      text: {
        type: "string",
        description:
          "Comment text (markdown supported). @username / @Full Name mentions are converted automatically",
      },
    },
    required: ["cardId", "text"],
  },
  handler: async (params: { cardId: string; text: string }) => {
    try {
      const resolution = await resolveCommentMentions(params.cardId, params.text);
      const comment = await createComment({
        cardId: params.cardId,
        text: resolution.text,
      });

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                comment: {
                  id: comment.id,
                  text: comment.text,
                  createdAt: comment.createdAt,
                },
                ...mentionSummary(resolution),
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

export const getCommentsTool = defineTool("read", {
  name: "planka_get_comments",
  description:
    "Get comments on a card. Supports cursor pagination via beforeId.",
  inputSchema: {
    type: "object" as const,
    properties: {
      cardId: {
        type: "string",
        description: "The card ID",
      },
      beforeId: {
        type: "string",
        description: "Pagination cursor — return comments before this ID",
      },
    },
    required: ["cardId"],
  },
  handler: async (params: { cardId: string; beforeId?: string }) => {
    try {
      const comments = await getCommentsForCard(params.cardId, params.beforeId);
      const users = authorsById(comments);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                cardId: params.cardId,
                commentCount: comments.length,
                comments: comments.map((comment) => {
                  const mentions = extractMentions(comment.text, users);
                  return {
                    id: comment.id,
                    text: comment.text,
                    createdAt: comment.createdAt,
                    updatedAt: comment.updatedAt,
                    author: comment.author,
                    ...(mentions.length > 0 && { mentions }),
                  };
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

export const modifyCommentTool = defineTool("modify", {
  name: "planka_modify_comment",
  description:
    "Update a comment on a card. Pass cardId to have @username / @Full Name mentions converted to PLANKA mentions (without it, only existing @[name](userId) markup is kept).",
  inputSchema: {
    type: "object" as const,
    properties: {
      commentId: {
        type: "string",
        description: "The comment ID",
      },
      text: {
        type: "string",
        description: "New comment text",
      },
      cardId: {
        type: "string",
        description:
          "Card the comment belongs to; needed to resolve @username mentions",
      },
    },
    required: ["commentId", "text"],
  },
  handler: async (params: { commentId: string; text: string; cardId?: string }) => {
    try {
      const resolution = params.cardId
        ? await resolveCommentMentions(params.cardId, params.text)
        : resolveMentions(params.text, []);
      const comment = await updateComment(params.commentId, {
        text: resolution.text,
      });
      const missingCardId = !params.cardId && hasPlainMentions(params.text);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                comment: {
                  id: comment.id,
                  text: comment.text,
                  updatedAt: comment.updatedAt,
                },
                ...mentionSummary(resolution),
                ...(missingCardId && {
                  mentionHint:
                    "Plain @mentions were not converted because cardId was not provided. Retry with cardId to notify those users.",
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

export const deleteCommentTool = defineTool("delete", {
  name: "planka_delete_comment",
  description: "Delete a comment from a card.",
  inputSchema: {
    type: "object" as const,
    properties: {
      commentId: {
        type: "string",
        description: "The comment ID to delete",
      },
    },
    required: ["commentId"],
  },
  handler: async (params: { commentId: string }) => {
    try {
      await deleteComment(params.commentId);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                success: true,
                message: `Comment ${params.commentId} deleted`,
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

export const commentTools = [
  addCommentTool,
  getCommentsTool,
  modifyCommentTool,
  deleteCommentTool,
];
