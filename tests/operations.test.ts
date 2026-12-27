import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ActionSchema,
  CommentSchema,
} from "../src/schemas/entities.js";
import { PlankaNotFoundError } from "../src/errors.js";

const { mockGet, mockPost, mockPatch, mockDelete } = vi.hoisted(() => ({
  mockGet: vi.fn(),
  mockPost: vi.fn(),
  mockPatch: vi.fn(),
  mockDelete: vi.fn(),
}));

vi.mock("../src/client.js", () => ({
  plankaClient: {
    get: mockGet,
    post: mockPost,
    patch: mockPatch,
    delete: mockDelete,
    postForm: vi.fn(),
    getBinary: vi.fn(),
  },
}));

import { getCommentsForCard } from "../src/operations/comments.js";
import { getBoardMembers } from "../src/operations/boards.js";
import { removeCardLabelsTool } from "../src/tools/labels.js";
import { removeCardMembersTool } from "../src/tools/memberships.js";
import { sortList, moveListCards } from "../src/operations/lists.js";
import { modifyListsTool } from "../src/tools/lists.js";
import { duplicateCard, getCardView } from "../src/operations/cards.js";
import { formatCardDetails } from "../src/lib/format-card.js";
import { addCommentTool } from "../src/tools/comments.js";
import { createLabel } from "../src/operations/labels.js";
import { createTasks } from "../src/operations/tasks.js";
import { createCardTool } from "../src/tools/cards.js";
import { markCardNotificationsRead } from "../src/operations/notifications.js";
import {
  createCustomField,
  createCustomFieldGroup,
} from "../src/operations/custom-fields.js";
import { modifyCustomFieldGroupsTool } from "../src/tools/custom-fields.js";
import { modifyUsersTool } from "../src/tools/users.js";
import { getProjectManagers } from "../src/operations/project-managers.js";
import { getNotificationServices } from "../src/operations/admin.js";
import { setCustomFieldValue } from "../src/operations/custom-fields.js";
import { getWebhooksTool } from "../src/tools/admin.js";
import { PlankaNotFoundError as NotFound } from "../src/errors.js";

const listFixture = {
  id: "list-1",
  boardId: "board-1",
  type: "active",
  name: "To Do",
  position: 65536,
  color: null,
  createdAt: "2024-01-01T00:00:00.000Z",
  updatedAt: null,
};

const cardFixture = (id: string, name: string, position: number) => ({
  id,
  boardId: "board-1",
  listId: "list-1",
  name,
  description: null,
  position,
  type: "project",
  dueDate: null,
  isDueCompleted: false,
  isClosed: false,
  coverAttachmentId: null,
  createdAt: "2024-01-01T00:00:00.000Z",
});

describe("list bulk operations", () => {
  beforeEach(() => {
    mockPost.mockReset();
  });

  it("sortList posts fieldName/order and returns cards by position", async () => {
    mockPost.mockResolvedValue({
      item: listFixture,
      included: {
        cards: [cardFixture("c2", "Beta", 131072), cardFixture("c1", "Alpha", 65536)],
      },
    });

    const result = await sortList("list-1", { fieldName: "name", order: "asc" });

    expect(mockPost).toHaveBeenCalledWith("/api/lists/list-1/sort", {
      fieldName: "name",
      order: "asc",
    });
    expect(result.cards.map((c) => c.id)).toEqual(["c1", "c2"]);
  });

  it("moveListCards maps targetListId to the API listId field", async () => {
    mockPost.mockResolvedValue({
      item: listFixture,
      included: { cards: [cardFixture("c1", "Alpha", 65536)], actions: [] },
    });

    const result = await moveListCards("list-1", { targetListId: "archive-1" });

    expect(mockPost).toHaveBeenCalledWith("/api/lists/list-1/move-cards", {
      listId: "archive-1",
    });
    expect(result.cards).toHaveLength(1);
  });

  it("planka_modify_lists sort requires sortBy", async () => {
    const result = await modifyListsTool.handler({ action: "sort", listId: "list-1" });
    expect(result.isError).toBe(true);
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("planka_modify_lists move_cards requires targetListId", async () => {
    const result = await modifyListsTool.handler({
      action: "move_cards",
      listId: "list-1",
    });
    expect(result.isError).toBe(true);
    expect(mockPost).not.toHaveBeenCalled();
  });
});

describe("CommentSchema", () => {
  it("parses a comment with null userId", () => {
    const parsed = CommentSchema.parse({
      id: "comment-1",
      cardId: "card-1",
      userId: null,
      text: "Orphan comment",
      createdAt: "2024-01-01T00:00:00.000Z",
      updatedAt: null,
    });
    expect(parsed.userId).toBeNull();
  });
});

describe("ActionSchema looseEnum", () => {
  it("accepts an unknown action type without failing", () => {
    const parsed = ActionSchema.parse({
      id: "action-1",
      boardId: "board-1",
      cardId: "card-1",
      userId: "user-1",
      type: "futurePlankaAction",
      data: {},
      createdAt: "2024-01-01T00:00:00.000Z",
      updatedAt: null,
    });
    expect(parsed.type).toBe("futurePlankaAction");
  });
});

describe("getCommentsForCard", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockDelete.mockReset();
  });

  it("requests GET /api/cards/{id}/comments", async () => {
    mockGet.mockResolvedValue({
      items: [
        {
          id: "comment-1",
          cardId: "card-1",
          userId: "user-1",
          text: "Hello",
          createdAt: "2024-01-01T00:00:00.000Z",
          updatedAt: null,
        },
      ],
      included: {
        users: [
          {
            id: "user-1",
            name: "Ada",
            username: "ada",
            createdAt: "2024-01-01T00:00:00.000Z",
          },
        ],
      },
    });

    const comments = await getCommentsForCard("card-1");

    expect(mockGet).toHaveBeenCalledWith("/api/cards/card-1/comments");
    expect(comments).toHaveLength(1);
    expect(comments[0].author).toEqual({
      id: "user-1",
      name: "Ada",
      username: "ada",
    });
  });

  it("appends beforeId for pagination", async () => {
    mockGet.mockResolvedValue({ items: [], included: { users: [] } });

    await getCommentsForCard("card-1", "comment-99");

    expect(mockGet).toHaveBeenCalledWith(
      "/api/cards/card-1/comments?beforeId=comment-99"
    );
  });
});

describe("getBoardMembers", () => {
  beforeEach(() => {
    mockGet.mockReset();
  });

  it("excludes users without a board membership", async () => {
    mockGet.mockResolvedValue({
      item: {
        id: "board-1",
        projectId: "project-1",
        name: "Board",
        position: 65536,
        createdAt: "2024-01-01T00:00:00.000Z",
      },
      included: {
        lists: [],
        cards: [],
        labels: [],
        cardLabels: [],
        cardMemberships: [],
        boardMemberships: [
          {
            id: "bm-1",
            boardId: "board-1",
            userId: "user-member",
            role: "editor",
            canComment: null,
            createdAt: "2024-01-01T00:00:00.000Z",
          },
        ],
        taskLists: [],
        tasks: [],
        users: [
          {
            id: "user-member",
            name: "Member",
            username: "member",
            createdAt: "2024-01-01T00:00:00.000Z",
          },
          {
            id: "user-outsider",
            name: "Outsider",
            username: "outsider",
            createdAt: "2024-01-01T00:00:00.000Z",
          },
        ],
        attachments: [],
        customFieldGroups: [],
        customFields: [],
        customFieldValues: [],
      },
    });

    const members = await getBoardMembers("board-1");

    expect(members).toEqual([
      {
        id: "user-member",
        name: "Member",
        username: "member",
        boardMembershipId: "bm-1",
        role: "editor",
        canComment: null,
      },
    ]);
  });
});

describe("remove tools success counts", () => {
  beforeEach(() => {
    mockDelete.mockReset();
  });

  it("counts actual label removals and reports failures", async () => {
    mockDelete
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new PlankaNotFoundError("Resource", "label-missing"));

    const result = await removeCardLabelsTool.handler({
      cardId: "card-1",
      labelIds: ["label-ok", "label-missing"],
    });

    const payload = JSON.parse(result.content[0].text);
    expect(payload.labelsRemoved).toBe(1);
    expect(payload.success).toBe(true);
    expect(payload.failures).toHaveLength(1);
    expect(payload.failures[0].labelId).toBe("label-missing");
    expect(result.isError).toBeUndefined();
  });

  it("sets isError when every member removal fails", async () => {
    mockDelete.mockRejectedValue(
      new PlankaNotFoundError("Resource", "user-missing")
    );

    const result = await removeCardMembersTool.handler({
      cardId: "card-1",
      userIds: ["user-a", "user-b"],
    });

    const payload = JSON.parse(result.content[0].text);
    expect(payload.membersRemoved).toBe(0);
    expect(payload.success).toBe(false);
    expect(payload.failures).toHaveLength(2);
    expect(result.isError).toBe(true);
  });
});

describe("duplicateCard", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
  });

  it("places the copy directly below the original by default", async () => {
    mockGet.mockResolvedValue({ item: cardFixture("c1", "Alpha", 65536) });
    mockPost.mockResolvedValue({ item: cardFixture("c2", "Alpha", 65537) });

    const card = await duplicateCard({ cardId: "c1" });

    expect(mockGet).toHaveBeenCalledWith("/api/cards/c1");
    expect(mockPost).toHaveBeenCalledWith("/api/cards/c1/duplicate", {
      position: 65537,
    });
    expect(card.id).toBe("c2");
  });

  it("uses top of target list without fetching the original", async () => {
    mockPost.mockResolvedValue({ item: cardFixture("c2", "Copy", 65536) });

    await duplicateCard({ cardId: "c1", listId: "list-2", name: "Copy" });

    expect(mockGet).not.toHaveBeenCalled();
    expect(mockPost).toHaveBeenCalledWith("/api/cards/c1/duplicate", {
      position: 65536,
      name: "Copy",
      listId: "list-2",
    });
  });
});

describe("markCardNotificationsRead", () => {
  beforeEach(() => {
    mockPost.mockReset();
  });

  it("returns notifications marked read for the card", async () => {
    mockPost.mockResolvedValue({
      item: cardFixture("c1", "Alpha", 65536),
      included: {
        notifications: [
          {
            id: "n1",
            userId: "user-1",
            creatorUserId: "user-2",
            boardId: "board-1",
            cardId: "c1",
            commentId: null,
            actionId: "a1",
            type: "commentCard",
            data: {},
            isRead: true,
            createdAt: "2024-01-01T00:00:00.000Z",
            updatedAt: null,
          },
        ],
      },
    });

    const notifications = await markCardNotificationsRead("c1");

    expect(mockPost).toHaveBeenCalledWith("/api/cards/c1/read-notifications", {});
    expect(notifications).toHaveLength(1);
  });
});

describe("custom field definition operations", () => {
  beforeEach(() => {
    mockPost.mockReset();
  });

  const group = {
    id: "g1",
    boardId: "b1",
    cardId: null,
    baseCustomFieldGroupId: null,
    position: 65536,
    name: "Details",
    createdAt: "2024-01-01T00:00:00.000Z",
  };

  it("creates a base group under the project", async () => {
    mockPost.mockResolvedValue({
      item: { id: "base-1", projectId: "p1", name: "Template", createdAt: null, updatedAt: null },
    });

    await createCustomFieldGroup({ projectId: "p1", name: "Template" });

    expect(mockPost).toHaveBeenCalledWith(
      "/api/projects/p1/base-custom-field-groups",
      { name: "Template" }
    );
  });

  it("creates a board group with position and name", async () => {
    mockPost.mockResolvedValue({ item: group });

    await createCustomFieldGroup({ boardId: "b1", name: "Details" });

    expect(mockPost).toHaveBeenCalledWith("/api/boards/b1/custom-field-groups", {
      position: 65536,
      name: "Details",
    });
  });

  it("creates a field in a base group", async () => {
    mockPost.mockResolvedValue({
      item: {
        id: "f1",
        baseCustomFieldGroupId: "base-1",
        customFieldGroupId: null,
        position: 65536,
        name: "Estimate",
        showOnFrontOfCard: true,
        createdAt: "2024-01-01T00:00:00.000Z",
      },
    });

    await createCustomField(
      { baseCustomFieldGroupId: "base-1" },
      { name: "Estimate", showOnFrontOfCard: true }
    );

    expect(mockPost).toHaveBeenCalledWith(
      "/api/base-custom-field-groups/base-1/custom-fields",
      { name: "Estimate", position: 65536, showOnFrontOfCard: true }
    );
  });

  it("tool rejects create without a parent before calling the API", async () => {
    const result = await modifyCustomFieldGroupsTool.handler({
      action: "create",
      name: "Orphan",
    });
    expect(result.isError).toBe(true);
    expect(mockPost).not.toHaveBeenCalled();
  });
});

const userFixture = (overrides: Record<string, unknown> = {}) => ({
  id: "u1",
  name: "Jane",
  email: "jane@example.com",
  username: "jane",
  role: "boardUser",
  createdAt: "2024-01-01T00:00:00.000Z",
  ...overrides,
});

describe("planka_modify_users update", () => {
  beforeEach(() => {
    mockPatch.mockReset();
  });

  it("routes profile and credential fields to their endpoints", async () => {
    mockPatch.mockResolvedValue({ item: userFixture() });

    const result = await modifyUsersTool.handler({
      action: "update",
      userId: "u1",
      name: "Jane D",
      email: "jd@example.com",
      password: "new-secret",
    });

    expect(result.isError).toBeUndefined();
    expect(mockPatch.mock.calls.map((call) => call[0])).toEqual([
      "/api/users/u1",
      "/api/users/u1/email",
      "/api/users/u1/password",
    ]);
    expect(mockPatch).toHaveBeenNthCalledWith(1, "/api/users/u1", { name: "Jane D" });
    const payload = JSON.parse(result.content[0].text);
    expect(payload.applied).toEqual(["profile", "email", "password"]);
    expect(result.content[0].text).not.toContain("new-secret");
  });

  it("reports which changes applied before a credential failure", async () => {
    mockPatch
      .mockResolvedValueOnce({ item: userFixture() })
      .mockRejectedValueOnce(new Error("Invalid current password"));

    const result = await modifyUsersTool.handler({
      action: "update",
      userId: "me",
      name: "Jane D",
      username: "jdoe",
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Applied before failure: profile");
    expect(mockPatch).toHaveBeenLastCalledWith("/api/users/me/username", {
      username: "jdoe",
    });
  });

  it("rejects an update with no fields", async () => {
    const result = await modifyUsersTool.handler({
      action: "update",
      userId: "u1",
      currentPassword: "x",
    });
    expect(result.isError).toBe(true);
    expect(mockPatch).not.toHaveBeenCalled();
  });
});

describe("getProjectManagers", () => {
  beforeEach(() => {
    mockGet.mockReset();
  });

  it("joins project managers with user names", async () => {
    mockGet.mockResolvedValue({
      item: { id: "p1", name: "Project", createdAt: "x" },
      included: {
        projectManagers: [{ id: "pm1", projectId: "p1", userId: "u1" }],
        users: [userFixture()],
      },
    });

    const managers = await getProjectManagers("p1");

    expect(mockGet).toHaveBeenCalledWith("/api/projects/p1");
    expect(managers).toEqual([
      { projectManagerId: "pm1", userId: "u1", name: "Jane", username: "jane" },
    ]);
  });
});

describe("getNotificationServices", () => {
  beforeEach(() => {
    mockGet.mockReset();
  });

  it("resolves a board's project and filters services to that board", async () => {
    mockGet
      .mockResolvedValueOnce({
        item: { id: "b1", projectId: "p1", name: "Board", position: 1, createdAt: "x" },
      })
      .mockResolvedValueOnce({
        item: { id: "p1", name: "Project", createdAt: "x" },
        included: {
          notificationServices: [
            { id: "s1", boardId: "b1", userId: null, url: "slack://a/b/c", format: "markdown" },
            { id: "s2", boardId: "b2", userId: null, url: "slack://d/e/f", format: "text" },
          ],
        },
      });

    const services = await getNotificationServices({ boardId: "b1" });

    expect(mockGet.mock.calls.map((call) => call[0])).toEqual([
      "/api/boards/b1",
      "/api/projects/p1",
    ]);
    expect(services.map((service) => service.id)).toEqual(["s1"]);
  });
});

describe("setCustomFieldValue board fallback", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPatch.mockReset();
  });

  it("resolves a board-wide field the card has no value for yet", async () => {
    mockGet
      .mockResolvedValueOnce({
        item: cardFixture("c1", "Card", 65536),
        included: { customFieldGroups: [], customFields: [], customFieldValues: [] },
      })
      .mockResolvedValueOnce({
        item: { id: "board-1", projectId: "p1", name: "Board", position: 1, createdAt: "x" },
        included: {
          customFieldGroups: [
            {
              id: "g1",
              boardId: "board-1",
              cardId: null,
              baseCustomFieldGroupId: null,
              position: 65536,
              name: "Group",
              createdAt: "x",
            },
          ],
          customFields: [
            { id: "f1", customFieldGroupId: "g1", position: 65536, name: "Points", createdAt: "x" },
          ],
        },
      });
    mockPatch.mockResolvedValue({
      item: {
        id: "v1",
        cardId: "c1",
        customFieldGroupId: "g1",
        customFieldId: "f1",
        content: "5",
        createdAt: "x",
      },
    });

    await setCustomFieldValue({ cardId: "c1", fieldName: "points", content: "5" });

    expect(mockGet.mock.calls.map((call) => call[0])).toEqual([
      "/api/cards/c1",
      "/api/boards/board-1",
    ]);
    expect(mockPatch).toHaveBeenCalledWith(
      "/api/cards/c1/custom-field-values/customFieldGroupId:g1:customFieldId:f1",
      { content: "5" }
    );
  });
});

describe("admin tool errors", () => {
  beforeEach(() => {
    mockGet.mockReset();
  });

  it("explains 404 from instance-level endpoints as missing admin rights", async () => {
    mockGet.mockRejectedValue(new NotFound("Resource", "GET /api/webhooks"));

    const result = await getWebhooksTool.handler({});

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("requires an admin account");
  });
});

describe("getCardView custom field names", () => {
  beforeEach(() => {
    mockGet.mockReset();
  });

  it("names values from board-wide groups using board definitions", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/api/cards/c1") {
        return {
          item: cardFixture("c1", "Card", 65536),
          included: {
            customFieldValues: [
              {
                id: "v1",
                cardId: "c1",
                customFieldGroupId: "g1",
                customFieldId: "f1",
                content: "5",
                createdAt: "x",
              },
            ],
          },
        };
      }
      if (path.startsWith("/api/cards/c1/comments")) {
        return { items: [], included: { users: [] } };
      }
      if (path === "/api/boards/board-1") {
        return {
          item: { id: "board-1", projectId: "p1", name: "Board", position: 1, createdAt: "x" },
          included: {
            customFieldGroups: [
              {
                id: "g1",
                boardId: "board-1",
                cardId: null,
                baseCustomFieldGroupId: null,
                position: 65536,
                name: "Group",
                createdAt: "x",
              },
            ],
            customFields: [
              { id: "f1", customFieldGroupId: "g1", position: 65536, name: "Points", createdAt: "x" },
            ],
          },
        };
      }
      throw new Error(`unexpected GET ${path}`);
    });

    const view = await getCardView("c1");
    const formatted = formatCardDetails(view) as { customFields: Array<{ name: string }> };

    expect(formatted.customFields.map((field) => field.name)).toEqual(["Points"]);
  });
});

describe("planka_add_comment mentions", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
  });

  const commentResponse = (text: string) => ({
    item: {
      id: "cm1",
      cardId: "c1",
      userId: "u2",
      text,
      createdAt: "2024-01-01T00:00:00.000Z",
      updatedAt: null,
    },
  });

  it("skips the member lookup when there are no plain mentions", async () => {
    mockPost.mockResolvedValue(commentResponse("plain text"));

    await addCommentTool.handler({ cardId: "c1", text: "plain text" });

    expect(mockGet).not.toHaveBeenCalled();
    expect(mockPost).toHaveBeenCalledWith("/api/cards/c1/comments", {
      text: "plain text",
    });
  });

  it("converts @username via board members before posting", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/api/cards/c1") return { item: cardFixture("c1", "Card", 65536) };
      if (path === "/api/boards/board-1") {
        return {
          item: { id: "board-1", projectId: "p1", name: "Board", position: 1, createdAt: "x" },
          included: {
            users: [{ id: "u1", name: "Filip Kraus", username: "filip", createdAt: "x" }],
            boardMemberships: [
              {
                id: "bm1",
                boardId: "board-1",
                userId: "u1",
                role: "editor",
                canComment: null,
                createdAt: "x",
              },
            ],
          },
        };
      }
      throw new Error(`unexpected GET ${path}`);
    });
    mockPost.mockResolvedValue(commentResponse("@[filip](u1) done"));

    const result = await addCommentTool.handler({
      cardId: "c1",
      text: "@filip done, @nobody too",
    });

    expect(mockPost).toHaveBeenCalledWith("/api/cards/c1/comments", {
      text: "@[filip](u1) done, @nobody too",
    });
    const payload = JSON.parse(result.content[0].text);
    expect(payload.mentioned).toEqual([
      { userId: "u1", username: "filip", name: "Filip Kraus" },
    ]);
    expect(payload.unresolvedMentions).toEqual(["@nobody"]);
  });
});

const boardWith = (labels: Array<Record<string, unknown>>) => ({
  item: { id: "board-1", projectId: "p1", name: "Board", position: 1, createdAt: "x" },
  included: {
    labels,
    users: [{ id: "u1", name: "Filip Kraus", username: "filip", createdAt: "x" }],
    boardMemberships: [
      { id: "bm1", boardId: "board-1", userId: "u1", role: "editor", canComment: null, createdAt: "x" },
    ],
  },
});

const boardLabel = (id: string, name: string, position: number) => ({
  id,
  boardId: "board-1",
  name,
  color: "berry-red",
  position,
  createdAt: "x",
});

describe("createLabel ordering and duplicates", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
  });

  it("appends after the last label when no position is given", async () => {
    mockGet.mockResolvedValue(boardWith([boardLabel("l1", "Bug", 65536), boardLabel("l2", "Docs", 131072)]));
    mockPost.mockResolvedValue({ item: boardLabel("l3", "Feature", 196608) });

    const result = await createLabel({ boardId: "board-1", name: "Feature", color: "berry-red" });

    expect(mockPost).toHaveBeenCalledWith("/api/boards/board-1/labels", {
      name: "Feature",
      color: "berry-red",
      position: 196608,
    });
    expect(result.existing).toBe(false);
  });

  it("returns an existing near-duplicate without creating", async () => {
    mockGet.mockResolvedValue(boardWith([boardLabel("l1", "Bug", 65536)]));

    const result = await createLabel({ boardId: "board-1", name: "bug!", color: "berry-red" });

    expect(mockPost).not.toHaveBeenCalled();
    expect(result).toMatchObject({ existing: true, label: { id: "l1" } });
  });
});

const taskFixture = (id: string, name: string, assigneeUserId: string | null = null) => ({
  id,
  taskListId: "tl1",
  linkedCardId: null,
  assigneeUserId,
  position: 65536,
  name,
  isCompleted: false,
  createdAt: "x",
  updatedAt: null,
});

describe("createTasks assignees", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    mockPatch.mockReset();
  });

  it("patches the assignee only for tasks that have one", async () => {
    mockGet.mockResolvedValue({
      item: cardFixture("c1", "Card", 65536),
      included: { taskLists: [{ id: "tl1", cardId: "c1", position: 1, name: "Tasks", createdAt: "x" }] },
    });
    mockPost
      .mockResolvedValueOnce({ item: taskFixture("t1", "One") })
      .mockResolvedValueOnce({ item: taskFixture("t2", "Two") });
    mockPatch.mockResolvedValue({ item: taskFixture("t2", "Two", "u1") });

    const tasks = await createTasks({
      cardId: "c1",
      tasks: [{ name: "One" }, { name: "Two", assigneeUserId: "u1" }],
    });

    expect(mockPatch).toHaveBeenCalledTimes(1);
    expect(mockPatch).toHaveBeenCalledWith("/api/tasks/t2", { assigneeUserId: "u1" });
    expect(tasks.map((task) => task.assigneeUserId)).toEqual([null, "u1"]);
  });
});

describe("planka_create_card labels and assignees", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
  });

  const routeGets = (
    labels: Array<Record<string, unknown>>,
    cards: Array<Record<string, unknown>> = []
  ) =>
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/api/lists/list-1") return { item: listFixture };
      if (path === "/api/boards/board-1") {
        const board = boardWith(labels);
        return { ...board, included: { ...board.included, cards } };
      }
      throw new Error(`unexpected GET ${path}`);
    });

  it("appends the card after the list's last card by default", async () => {
    routeGets(
      [],
      [
        cardFixture("c1", "First", 65536),
        cardFixture("c2", "Second", 131072),
        { ...cardFixture("c3", "Other list", 999999), listId: "list-2" },
      ]
    );
    mockPost.mockResolvedValue({ item: cardFixture("c9", "New", 196608) });

    await createCardTool.handler({ listId: "list-1", name: "New" });

    expect(mockPost).toHaveBeenCalledWith(
      "/api/lists/list-1/cards",
      expect.objectContaining({ position: 196608 })
    );
  });

  it("keeps an explicit position without fetching the board", async () => {
    mockPost.mockResolvedValue({ item: cardFixture("c9", "New", 10) });

    await createCardTool.handler({ listId: "list-1", name: "New", position: 10, labelIds: ["123"] });

    expect(mockGet).not.toHaveBeenCalled();
    expect(mockPost).toHaveBeenCalledWith(
      "/api/lists/list-1/cards",
      expect.objectContaining({ position: 10 })
    );
  });

  it("refuses unknown assignees before creating the card", async () => {
    routeGets([]);

    const result = await createCardTool.handler({
      listId: "list-1",
      name: "New",
      tasks: [{ name: "Ship", assignee: "@nobody" }],
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("no card or tasks were created");
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("refuses unknown label names before creating the card", async () => {
    routeGets([boardLabel("l1", "Bug", 65536)]);

    const result = await createCardTool.handler({
      listId: "list-1",
      name: "New",
      labelIds: ["nope"],
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Board labels: Bug");
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("attaches labels by name", async () => {
    routeGets([boardLabel("l1", "Bug", 65536)]);
    mockPost.mockImplementation(async (path: string) => {
      if (path === "/api/lists/list-1/cards") return { item: cardFixture("c9", "New", 65536) };
      if (path === "/api/cards/c9/card-labels") {
        return { item: { id: "cl1", cardId: "c9", labelId: "l1", createdAt: "x" } };
      }
      throw new Error(`unexpected POST ${path}`);
    });

    const result = await createCardTool.handler({
      listId: "list-1",
      name: "New",
      labelIds: ["bug"],
    });

    expect(mockPost).toHaveBeenCalledWith("/api/cards/c9/card-labels", { labelId: "l1" });
    const payload = JSON.parse(result.content[0].text);
    expect(payload.labelsAttached).toBe(1);
    expect(payload.hint).toBeUndefined();
  });

  it("hints at board labels when the card has none", async () => {
    routeGets([boardLabel("l1", "Bug", 65536)]);
    mockPost.mockResolvedValue({ item: cardFixture("c9", "New", 65536) });

    const result = await createCardTool.handler({ listId: "list-1", name: "New" });

    const payload = JSON.parse(result.content[0].text);
    expect(payload.hint).toContain("Board labels: Bug");
  });

  it("does not hint when the board has no labels", async () => {
    routeGets([]);
    mockPost.mockResolvedValue({ item: cardFixture("c9", "New", 65536) });

    const result = await createCardTool.handler({ listId: "list-1", name: "New" });

    expect(JSON.parse(result.content[0].text).hint).toBeUndefined();
  });
});
