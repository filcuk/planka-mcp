/**
 * User tools for PLANKA MCP server.
 */
import {
  createUser,
  deleteUser,
  filterUsers,
  getUser,
  getUsers,
  updateUserCredentials,
  updateUserProfile,
} from "../operations/users.js";
import { User, UserRoleSchema } from "../schemas/entities.js";
import {
  CreateUserSchema,
  UpdateUserCredentialsSchema,
  UpdateUserProfileSchema,
} from "../schemas/requests.js";
import type { ZodError } from "zod";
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
    "Listing all users requires admin or project owner privileges; use planka_get_board_members for existing board members. Mentions in comments only notify board members.",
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

const roleOptions = UserRoleSchema.options;

export const modifyUsersTool = defineTool(
  "modify",
  {
    name: "planka_modify_users",
    description:
      "Admin: create or update PLANKA user accounts. Update changes profile fields (name, role, phone, organization, language, isDeactivated) and/or credentials (email, username, password via their dedicated endpoints). Admins can change other users' credentials without currentPassword; changing your own requires it.",
    inputSchema: {
      type: "object" as const,
      properties: {
        action: {
          type: "string",
          enum: ["create", "update"],
          description: "Action to perform",
        },
        userId: {
          type: "string",
          description: 'User ID (required for update; "me" for the current user)',
        },
        email: {
          type: "string",
          description: "Email (required for create)",
        },
        password: {
          type: "string",
          description: "Password (required for create)",
        },
        currentPassword: {
          type: "string",
          description:
            "Current password, required when changing your own email, username, or password",
        },
        name: {
          type: "string",
          description: "Display name (required for create)",
        },
        role: {
          type: "string",
          enum: roleOptions,
          description: "User role (required for create)",
        },
        username: {
          type: ["string", "null"],
          description: "Username (null clears it on update)",
        },
        phone: {
          type: ["string", "null"],
          description: "Phone number",
        },
        organization: {
          type: ["string", "null"],
          description: "Organization",
        },
        language: {
          type: ["string", "null"],
          description: "UI language code, e.g. en-US, de-DE",
        },
        isDeactivated: {
          type: "boolean",
          description: "Deactivate (true) or reactivate (false) the account (update only)",
        },
      },
      required: ["action"],
    },
    handler: async (params: {
      action: "create" | "update";
      userId?: string;
      email?: string;
      password?: string;
      currentPassword?: string;
      name?: string;
      role?: string;
      username?: string | null;
      phone?: string | null;
      organization?: string | null;
      language?: string | null;
      isDeactivated?: boolean;
    }) => {
      try {
        if (params.action === "create") {
          const parsed = CreateUserSchema.safeParse({
            email: params.email,
            password: params.password,
            role: params.role,
            name: params.name,
            username: params.username ?? undefined,
            phone: params.phone ?? undefined,
            organization: params.organization ?? undefined,
            language: params.language ?? undefined,
          });
          if (!parsed.success) return zodErrorResult(parsed.error);

          const user = await createUser(parsed.data);
          return jsonResult({ success: true, user: formatUser(user) });
        }

        if (params.action !== "update") {
          return errorResult(`Unknown action '${params.action}'`);
        }
        if (!params.userId) {
          return errorResult("userId is required for update action");
        }

        const profile: Record<string, unknown> = {};
        for (const key of [
          "name",
          "role",
          "phone",
          "organization",
          "language",
          "isDeactivated",
        ] as const) {
          if (params[key] !== undefined) profile[key] = params[key];
        }
        const credentials: Record<string, unknown> = {};
        for (const key of ["email", "username", "password", "currentPassword"] as const) {
          if (params[key] !== undefined) credentials[key] = params[key];
        }

        const profileParse = UpdateUserProfileSchema.safeParse(profile);
        if (!profileParse.success) return zodErrorResult(profileParse.error);
        const credentialsParse = UpdateUserCredentialsSchema.safeParse(credentials);
        if (!credentialsParse.success) return zodErrorResult(credentialsParse.error);

        const hasProfile = Object.keys(profileParse.data).length > 0;
        const { currentPassword: _ignored, ...credentialChanges } =
          credentialsParse.data;
        const hasCredentials = Object.keys(credentialChanges).length > 0;
        if (!hasProfile && !hasCredentials) {
          return errorResult("Provide at least one field to update");
        }

        const applied: string[] = [];
        let user: User | undefined;

        if (hasProfile) {
          user = await updateUserProfile(params.userId, profileParse.data);
          applied.push("profile");
        }

        if (hasCredentials) {
          const result = await updateUserCredentials(
            params.userId,
            credentialsParse.data
          );
          applied.push(...result.applied);
          user = result.user ?? user;
          if (result.error) {
            const message =
              result.error instanceof Error ? result.error.message : String(result.error);
            return errorResult(
              `${message}. Applied before failure: ${
                applied.length > 0 ? applied.join(", ") : "nothing"
              }`
            );
          }
        }

        return jsonResult({
          success: true,
          applied,
          ...(user && { user: formatUser(user) }),
        });
      } catch (error) {
        return handleError(error);
      }
    },
  },
  { defaultEnabled: false }
);

export const deleteUserTool = defineTool("delete", {
  name: "planka_delete_user",
  description:
    "Admin: permanently delete a user account. Prefer planka_modify_users with isDeactivated=true to keep history. The default admin cannot be deleted.",
  inputSchema: {
    type: "object" as const,
    properties: {
      userId: {
        type: "string",
        description: "User ID to delete",
      },
    },
    required: ["userId"],
  },
  handler: async (params: { userId: string }) => {
    try {
      await deleteUser(params.userId);
      return jsonResult({ success: true, message: `User ${params.userId} deleted` });
    } catch (error) {
      return handleError(error);
    }
  },
});

export const userTools = [getUsersTool, modifyUsersTool, deleteUserTool];
