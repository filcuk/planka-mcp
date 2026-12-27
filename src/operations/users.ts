/**
 * User operations for PLANKA API.
 */
import { plankaClient } from "../client.js";
import { User } from "../schemas/entities.js";
import { UserResponse, UsersResponse } from "../schemas/responses.js";
import {
  CreateUserSchema,
  UpdateUserProfileSchema,
  UpdateUserCredentialsSchema,
  CreateUserInput,
  UpdateUserProfileInput,
  UpdateUserCredentialsInput,
} from "../schemas/requests.js";

/**
 * List all users. Requires admin or project owner privileges.
 */
export async function getUsers(): Promise<User[]> {
  const response = await plankaClient.get<unknown>("/api/users");
  const parsed = UsersResponse.parse(response);
  return parsed.items;
}

/**
 * Get a single user. Use "me" for the current user.
 */
export async function getUser(userId: string): Promise<User> {
  const response = await plankaClient.get<unknown>(
    `/api/users/${encodeURIComponent(userId)}`
  );
  const parsed = UserResponse.parse(response);
  return parsed.item;
}

/**
 * Case-insensitive substring match on name, username, and email.
 */
export function filterUsers(users: User[], search?: string): User[] {
  const query = search?.trim().toLowerCase();
  if (!query) return users;

  return users.filter((user) =>
    [user.name, user.username, user.email].some((value) =>
      value?.toLowerCase().includes(query)
    )
  );
}

/**
 * Create a user account. Requires admin privileges.
 */
export async function createUser(input: CreateUserInput): Promise<User> {
  const validated = CreateUserSchema.parse(input);
  const response = await plankaClient.post<unknown>("/api/users", validated);
  return UserResponse.parse(response).item;
}

/**
 * Update profile fields (name, role, phone, organization, language, deactivation).
 */
export async function updateUserProfile(
  userId: string,
  input: UpdateUserProfileInput
): Promise<User> {
  const validated = UpdateUserProfileSchema.parse(input);
  const response = await plankaClient.patch<unknown>(
    `/api/users/${encodeURIComponent(userId)}`,
    validated
  );
  return UserResponse.parse(response).item;
}

export type CredentialField = "email" | "username" | "password";

/**
 * Update email, username, and/or password via their dedicated endpoints.
 * Runs sequentially and reports which fields were applied, so a partial
 * failure is visible to the caller. Never returns tokens from the API.
 */
export async function updateUserCredentials(
  userId: string,
  input: UpdateUserCredentialsInput
): Promise<{ user?: User; applied: CredentialField[]; error?: unknown }> {
  const validated = UpdateUserCredentialsSchema.parse(input);
  const currentPassword =
    validated.currentPassword !== undefined
      ? { currentPassword: validated.currentPassword }
      : {};
  const applied: CredentialField[] = [];
  let user: User | undefined;

  const steps: Array<[CredentialField, Record<string, unknown> | undefined]> = [
    ["email", validated.email !== undefined ? { email: validated.email } : undefined],
    [
      "username",
      validated.username !== undefined ? { username: validated.username } : undefined,
    ],
    [
      "password",
      validated.password !== undefined ? { password: validated.password } : undefined,
    ],
  ];

  for (const [field, body] of steps) {
    if (!body) continue;
    try {
      const response = await plankaClient.patch<unknown>(
        `/api/users/${encodeURIComponent(userId)}/${field}`,
        { ...body, ...currentPassword }
      );
      user = UserResponse.parse(response).item;
      applied.push(field);
    } catch (error) {
      return { user, applied, error };
    }
  }

  return { user, applied };
}

/**
 * Delete a user account. Requires admin privileges.
 */
export async function deleteUser(userId: string): Promise<void> {
  await plankaClient.delete(`/api/users/${encodeURIComponent(userId)}`);
}
