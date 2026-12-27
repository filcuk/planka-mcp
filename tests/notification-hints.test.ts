import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetNotifications } = vi.hoisted(() => ({
  mockGetNotifications: vi.fn(),
}));

vi.mock("../src/operations/notifications.js", () => ({
  getNotifications: mockGetNotifications,
}));

import {
  appendNotificationHint,
  formatUnreadHint,
  getUnreadHint,
  invalidateUnreadHint,
} from "../src/lib/notification-hints.js";
import { SERVER_INSTRUCTIONS } from "../src/server.js";
import { allTools } from "../src/tools/index.js";

const notification = (overrides: Record<string, unknown> = {}) => ({
  id: "n1",
  userId: "u-agent",
  creatorUserId: "u1",
  boardId: "b1",
  cardId: "c1",
  commentId: null,
  actionId: "a1",
  type: "commentCard",
  data: { card: { name: "Card X" } },
  isRead: false,
  createdAt: "2024-01-01T00:00:00.000Z",
  updatedAt: null,
  creator: { id: "u1", name: "Filip", username: "filip" },
  ...overrides,
});

const okResult = () => ({
  content: [{ type: "text" as const, text: "{}" }],
});

describe("formatUnreadHint", () => {
  it("returns null when nothing is unread", () => {
    expect(formatUnreadHint([])).toBeNull();
    expect(formatUnreadHint([notification({ isRead: true })] as never)).toBeNull();
  });

  it("lists mentions first and caps the list", () => {
    const hint = formatUnreadHint([
      notification({ id: "1" }),
      notification({ id: "2", type: "moveCard", creator: undefined }),
      notification({ id: "3", type: "mentionInComment", data: { card: { name: "Card Y" } } }),
      notification({ id: "4" }),
    ] as never);

    expect(hint).toContain("Planka: 4 unread notifications (mention by Filip on \"Card Y\"");
    expect(hint).toContain("+1 more");
    expect(hint).toContain("planka_get_notifications");
  });
});

describe("getUnreadHint caching", () => {
  beforeEach(() => {
    invalidateUnreadHint();
    mockGetNotifications.mockReset();
  });

  it("reuses the cached result within the TTL", async () => {
    let now = 1_000;
    mockGetNotifications.mockResolvedValue([notification()]);

    await getUnreadHint({}, () => now);
    now += 30_000;
    await getUnreadHint({}, () => now);
    expect(mockGetNotifications).toHaveBeenCalledTimes(1);

    now += 31_000;
    await getUnreadHint({}, () => now);
    expect(mockGetNotifications).toHaveBeenCalledTimes(2);
  });

  it("shares one request between concurrent calls", async () => {
    mockGetNotifications.mockResolvedValue([notification()]);
    await Promise.all([getUnreadHint({}), getUnreadHint({}), getUnreadHint({})]);
    expect(mockGetNotifications).toHaveBeenCalledTimes(1);
  });

  it("refetches after invalidation", async () => {
    mockGetNotifications.mockResolvedValue([]);
    await getUnreadHint({});
    invalidateUnreadHint();
    await getUnreadHint({});
    expect(mockGetNotifications).toHaveBeenCalledTimes(2);
  });

  it("returns null on errors", async () => {
    mockGetNotifications.mockRejectedValue(new Error("network down"));
    await expect(getUnreadHint({})).resolves.toBeNull();
  });
});

describe("appendNotificationHint", () => {
  beforeEach(() => {
    invalidateUnreadHint();
    mockGetNotifications.mockReset();
    mockGetNotifications.mockResolvedValue([notification()]);
  });

  it("appends the hint as an extra text block", async () => {
    const result = await appendNotificationHint("planka_get_card", okResult(), {});
    expect(result.content).toHaveLength(2);
    expect(result.content[1].text).toMatch(/^Planka: 1 unread notification \(/);
  });

  it("skips error results and disabled hints", async () => {
    const error = { ...okResult(), isError: true };
    expect((await appendNotificationHint("planka_get_card", error, {})).content).toHaveLength(1);
    expect(
      (
        await appendNotificationHint("planka_get_card", okResult(), {
          PLANKA_NOTIFICATION_HINTS: "false",
        })
      ).content
    ).toHaveLength(1);
    expect(mockGetNotifications).not.toHaveBeenCalled();
  });

  it("skips notification tools and resets the cache", async () => {
    await appendNotificationHint("planka_get_card", okResult(), {});
    const result = await appendNotificationHint(
      "planka_mark_notifications_read",
      okResult(),
      {}
    );
    expect(result.content).toHaveLength(1);

    await appendNotificationHint("planka_get_card", okResult(), {});
    expect(mockGetNotifications).toHaveBeenCalledTimes(2);
  });

  it("adds nothing when there are no unread notifications", async () => {
    mockGetNotifications.mockResolvedValue([]);
    const result = await appendNotificationHint("planka_get_card", okResult(), {});
    expect(result.content).toHaveLength(1);
  });
});

describe("SERVER_INSTRUCTIONS", () => {
  it("only references tools that exist", () => {
    const names = new Set(allTools.map((tool) => tool.name));
    const referenced = SERVER_INSTRUCTIONS.match(/planka_[a-z_]+/g) ?? [];
    expect(referenced.length).toBeGreaterThan(0);
    for (const name of referenced) {
      expect(names.has(name), name).toBe(true);
    }
  });
});
