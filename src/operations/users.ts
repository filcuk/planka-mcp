/**
 * User operations for PLANKA API.
 */
import { plankaClient } from "../client.js";
import { User } from "../schemas/entities.js";
import { UserResponse, UsersResponse } from "../schemas/responses.js";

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
