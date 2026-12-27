/**
 * User tools for PLANKA MCP server.
 */
import { filterUsers, getUser, getUsers } from "../operations/users.js";
import { User } from "../schemas/entities.js";
import { PlankaError } from "../errors.js";
import { defineTool } from "./types.js";

const USER_LIST_PERMISSION_HINT =
  "Listing all users requires an admin or project owner account. " +
  "Use planka_get_board_members to find users who are already on a board, " +
  "or pass userId (\"me\" for the current user).";

function handleError(error: unknown) {
  if (error instanceof PlankaError) {
    return {
      content: [{ type: "text" as const, text: `Error: ${error.message}` }],
      isError: true,
    };
  }
  throw error;
}

function formatUser(user: User) {
  return {
    id: user.id,
    name: user.name,
    username: user.username ?? undefined,
    email: user.email ?? undefined,
    role: user.role ?? undefined,
    organization: user.organization ?? undefined,
    isDeactivated: user.isDeactivated ?? undefined,
  };
}

export const getUsersTool = defineTool("read", {
  name: "planka_get_users",
  description:
    "List PLANKA users (or get one by ID) to find user IDs for adding people to boards, assigning cards, or @mentions. " +
    "Listing all users requires admin or project owner privileges; use planka_get_board_members for existing board members.",
  inputSchema: {
    type: "object" as const,
    properties: {
      userId: {
        type: "string",
        description: 'Get a single user by ID. Use "me" for the current user.',
      },
      search: {
        type: "string",
        description:
          "Case-insensitive filter on name, username, or email (list mode only)",
      },
      includeDeactivated: {
        type: "boolean",
        description: "Include deactivated users (list mode only, default false)",
      },
    },
  },
  handler: async (params: {
    userId?: string;
    search?: string;
    includeDeactivated?: boolean;
  }) => {
    try {
      if (params.userId) {
        const user = await getUser(params.userId);
        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify({ user: formatUser(user) }, null, 2),
            },
          ],
        };
      }

      let users: User[];
      try {
        users = await getUsers();
      } catch (error) {
        if (
          error instanceof PlankaError &&
          (error.status === 403 || error.status === 404)
        ) {
          return {
            content: [
              {
                type: "text" as const,
                text: `Error: ${error.message}. ${USER_LIST_PERMISSION_HINT}`,
              },
            ],
            isError: true,
          };
        }
        throw error;
      }

      const visible = params.includeDeactivated
        ? users
        : users.filter((user) => !user.isDeactivated);
      const matched = filterUsers(visible, params.search).sort((a, b) =>
        a.name.localeCompare(b.name)
      );

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                userCount: matched.length,
                users: matched.map(formatUser),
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

export const userTools = [getUsersTool];
