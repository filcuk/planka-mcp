/**
 * Project manager operations for PLANKA API.
 */
import { plankaClient } from "../client.js";
import { ProjectManager, User } from "../schemas/entities.js";
import {
  ProjectManagerResponse,
  ProjectManagersIncludedSchema,
} from "../schemas/responses.js";

export interface ProjectManagerInfo {
  projectManagerId: string;
  userId: string;
  name?: string;
  username?: string;
}

/**
 * List project managers with user names (from GET /api/projects/:id).
 */
export async function getProjectManagers(
  projectId: string
): Promise<ProjectManagerInfo[]> {
  const response = await plankaClient.get<unknown>(`/api/projects/${projectId}`);
  const included = ProjectManagersIncludedSchema.parse(
    (response as Record<string, unknown>).included || {}
  );
  const usersById = new Map<string, User>(
    (included.users || []).map((user) => [user.id, user])
  );

  return (included.projectManagers || []).map((manager) => {
    const user = usersById.get(manager.userId);
    return {
      projectManagerId: manager.id,
      userId: manager.userId,
      name: user?.name,
      username: user?.username ?? undefined,
    };
  });
}

/**
 * Add a user (admin or project owner role) as a project manager.
 */
export async function addProjectManager(
  projectId: string,
  userId: string
): Promise<ProjectManager> {
  const response = await plankaClient.post<unknown>(
    `/api/projects/${projectId}/project-managers`,
    { userId }
  );
  return ProjectManagerResponse.parse(response).item;
}

/**
 * Remove a project manager. PLANKA refuses to remove the last one.
 */
export async function deleteProjectManager(projectManagerId: string): Promise<void> {
  await plankaClient.delete(`/api/project-managers/${projectManagerId}`);
}
