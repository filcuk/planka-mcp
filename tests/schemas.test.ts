import { describe, expect, it, afterEach } from "vitest";
import {
  CreateCardSchema,
  UpdateCardSchema,
  UpdateListSchema,
  UpdateTaskSchema,
  UpdateTaskListSchema,
  SearchCardsSchema,
  CreateFileAttachmentSchema,
  UpdateAttachmentSchema,
  DownloadAttachmentSchema,
  CreateLabelSchema,
  UpdateLabelSchema,
  UpdateBoardSchema,
  UpdateProjectSchema,
  CreateCustomFieldGroupSchema,
  CreateWebhookSchema,
} from "../src/schemas/requests.js";
import {
  formatConfig,
  formatWebhook,
  redactServiceUrl,
} from "../src/lib/redact.js";
import {
  BoardMembershipSchema,
  CardSchema,
  StopwatchSchema,
  UserSchema,
} from "../src/schemas/entities.js";
import {
  buildCustomFieldDefinitions,
  resolveCustomFieldIds,
} from "../src/lib/custom-fields.js";
import { filterUsers } from "../src/operations/users.js";
import {
  buildAttachmentDownloadPath,
  getAttachmentFilename,
  getAttachmentUrl,
} from "../src/lib/attachments.js";
import { decodeBase64ToBlob } from "../src/operations/attachments.js";

describe("CreateCardSchema", () => {
  it("defaults card type to project", () => {
    const parsed = CreateCardSchema.parse({
      listId: "list-1",
      name: "Test card",
    });
    expect(parsed.type).toBe("project");
  });

  it("accepts story card type", () => {
    const parsed = CreateCardSchema.parse({
      listId: "list-1",
      name: "Story",
      type: "story",
    });
    expect(parsed.type).toBe("story");
  });

  it("accepts optional position", () => {
    const parsed = CreateCardSchema.parse({
      listId: "list-1",
      name: "Test card",
      position: 0,
    });
    expect(parsed.position).toBe(0);
  });
});

describe("UpdateCardSchema", () => {
  it("maps agent-friendly closed and due fields", () => {
    const parsed = UpdateCardSchema.parse({
      isClosed: true,
      isDueCompleted: false,
      coverAttachmentId: "att-1",
    });
    expect(parsed.isClosed).toBe(true);
    expect(parsed.isDueCompleted).toBe(false);
    expect(parsed.coverAttachmentId).toBe("att-1");
  });

  it("accepts subscription and stopwatch fields", () => {
    const parsed = UpdateCardSchema.parse({
      isSubscribed: true,
      stopwatch: { startedAt: "2024-01-01T00:00:00.000Z", total: 120 },
    });
    expect(parsed.isSubscribed).toBe(true);
    expect(parsed.stopwatch?.total).toBe(120);
  });
});

describe("CardSchema", () => {
  it("parses Planka 2.0 card response fields", () => {
    const parsed = CardSchema.parse({
      id: "card-1",
      boardId: "board-1",
      listId: "list-1",
      name: "Card",
      description: null,
      position: 65536,
      type: "project",
      dueDate: null,
      isDueCompleted: false,
      isClosed: true,
      listChangedAt: "2024-01-02T00:00:00.000Z",
      coverAttachmentId: null,
      createdAt: "2024-01-01T00:00:00.000Z",
    });
    expect(parsed.isClosed).toBe(true);
    expect(parsed.isDueCompleted).toBe(false);
    expect(parsed.listChangedAt).toBe("2024-01-02T00:00:00.000Z");
  });
});

describe("BoardMembershipSchema", () => {
  it("parses null canComment returned for editors", () => {
    const parsed = BoardMembershipSchema.parse({
      id: "membership-1",
      boardId: "board-1",
      userId: "user-1",
      role: "editor",
      canComment: null,
      createdAt: "2024-01-01T00:00:00.000Z",
      updatedAt: null,
    });
    expect(parsed.canComment).toBeNull();
  });

  it("parses boolean canComment returned for viewers", () => {
    const parsed = BoardMembershipSchema.parse({
      id: "membership-2",
      boardId: "board-1",
      userId: "user-2",
      role: "viewer",
      canComment: true,
      createdAt: "2024-01-01T00:00:00.000Z",
    });
    expect(parsed.canComment).toBe(true);
  });
});

describe("UpdateListSchema", () => {
  it("accepts list color updates", () => {
    const parsed = UpdateListSchema.parse({ color: "lagoon-blue" });
    expect(parsed.color).toBe("lagoon-blue");
  });

  it("accepts list type updates", () => {
    const parsed = UpdateListSchema.parse({ type: "closed" });
    expect(parsed.type).toBe("closed");
  });
});

describe("label position", () => {
  it("leaves create position unset so the label can be appended", () => {
    const parsed = CreateLabelSchema.parse({
      boardId: "board-1",
      name: "Bug",
      color: "berry-red",
    });
    expect(parsed.position).toBeUndefined();
  });

  it("accepts position on update", () => {
    const parsed = UpdateLabelSchema.parse({ position: 131072 });
    expect(parsed.position).toBe(131072);
  });
});

describe("UpdateBoardSchema", () => {
  it("accepts board display settings", () => {
    const parsed = UpdateBoardSchema.parse({
      limitCardTypesToDefaultOne: true,
      alwaysDisplayCardCreator: false,
      expandTaskListsByDefault: true,
    });
    expect(parsed).toEqual({
      limitCardTypesToDefaultOne: true,
      alwaysDisplayCardCreator: false,
      expandTaskListsByDefault: true,
    });
  });
});

describe("UpdateProjectSchema", () => {
  it("accepts favorite, background, and owner settings", () => {
    const parsed = UpdateProjectSchema.parse({
      isFavorite: true,
      backgroundType: "gradient",
      backgroundGradient: "ocean-dive",
      ownerProjectManagerId: "pm-1",
    });
    expect(parsed.backgroundGradient).toBe("ocean-dive");
    expect(parsed.isFavorite).toBe(true);
  });

  it("allows clearing the background with null", () => {
    const parsed = UpdateProjectSchema.parse({ backgroundType: null });
    expect(parsed.backgroundType).toBeNull();
  });

  it("rejects unknown gradients", () => {
    expect(() =>
      UpdateProjectSchema.parse({ backgroundGradient: "neon-pink" })
    ).toThrow();
  });
});

describe("CreateCustomFieldGroupSchema", () => {
  it("requires exactly one parent", () => {
    expect(CreateCustomFieldGroupSchema.safeParse({ name: "X" }).success).toBe(false);
    expect(
      CreateCustomFieldGroupSchema.safeParse({
        boardId: "b1",
        cardId: "c1",
        name: "X",
      }).success
    ).toBe(false);
  });

  it("requires a name for base groups and rejects baseCustomFieldGroupId", () => {
    expect(
      CreateCustomFieldGroupSchema.safeParse({ projectId: "p1" }).success
    ).toBe(false);
    expect(
      CreateCustomFieldGroupSchema.safeParse({
        projectId: "p1",
        name: "Template",
        baseCustomFieldGroupId: "base-1",
      }).success
    ).toBe(false);
  });

  it("accepts a board group from a base group without a name", () => {
    const parsed = CreateCustomFieldGroupSchema.parse({
      boardId: "b1",
      baseCustomFieldGroupId: "base-1",
    });
    expect(parsed.position).toBe(65536);
  });

  it("requires name or baseCustomFieldGroupId for board/card groups", () => {
    expect(CreateCustomFieldGroupSchema.safeParse({ cardId: "c1" }).success).toBe(
      false
    );
  });
});

describe("buildCustomFieldDefinitions", () => {
  it("nests own and inherited base fields under groups", () => {
    const definitions = buildCustomFieldDefinitions(
      [
        {
          id: "g2",
          boardId: "b1",
          cardId: null,
          baseCustomFieldGroupId: "base-1",
          position: 2,
          name: null,
          createdAt: "x",
        },
        {
          id: "g1",
          boardId: "b1",
          cardId: null,
          baseCustomFieldGroupId: null,
          position: 1,
          name: "Own",
          createdAt: "x",
        },
      ],
      [
        { id: "f1", customFieldGroupId: "g1", position: 2, name: "B", createdAt: "x" },
        { id: "f0", customFieldGroupId: "g1", position: 1, name: "A", createdAt: "x" },
        { id: "f2", baseCustomFieldGroupId: "base-1", position: 1, name: "Base", createdAt: "x" },
      ],
      [{ id: "base-1", projectId: "p1", name: "Template" }]
    );

    expect(definitions.map((group) => group.id)).toEqual(["base-1", "g1", "g2"]);
    expect(definitions[1].fields.map((field) => field.id)).toEqual(["f0", "f1"]);
    expect(definitions[2]).toMatchObject({
      kind: "board",
      name: "Template",
      fields: [{ id: "f2" }],
    });
  });
});

describe("CreateWebhookSchema", () => {
  it("joins event arrays into a comma-separated string", () => {
    const parsed = CreateWebhookSchema.parse({
      name: "Hook",
      url: "https://example.com/hook",
      events: ["cardCreate", "cardUpdate"],
    });
    expect(parsed.events).toBe("cardCreate,cardUpdate");
  });

  it("passes null through to clear events", () => {
    const parsed = CreateWebhookSchema.parse({
      name: "Hook",
      url: "https://example.com/hook",
      events: null,
    });
    expect(parsed.events).toBeNull();
  });
});

describe("redaction", () => {
  it("redacts notification service URLs", () => {
    expect(redactServiceUrl("tgram://123456:SECRET/987654")).toBe("tgram://***7654");
    expect(redactServiceUrl("mailto://a")).toBe("mailto://***");
    expect(redactServiceUrl("not a url")).toBe("***");
  });

  it("never exposes webhook access tokens or the SMTP password", () => {
    const webhook = formatWebhook({
      id: "w1",
      name: "Hook",
      url: "https://example.com",
      accessToken: "tok-secret",
      events: ["cardCreate"],
      excludedEvents: "userCreate, userUpdate",
    });
    expect(JSON.stringify(webhook)).not.toContain("tok-secret");
    expect(webhook.hasAccessToken).toBe(true);
    expect(webhook.excludedEvents).toEqual(["userCreate", "userUpdate"]);

    const config = formatConfig({ smtpHost: "smtp", smtpPassword: "pw-secret" });
    expect(JSON.stringify(config)).not.toContain("pw-secret");
    expect(config.hasSmtpPassword).toBe(true);
  });
});

describe("UserSchema", () => {
  it("accepts null email/username for non-admin views", () => {
    const parsed = UserSchema.parse({
      id: "user-1",
      name: "Jane",
      email: null,
      username: null,
      role: "boardUser",
      organization: null,
      isDeactivated: false,
      avatarUrl: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: null,
    });
    expect(parsed.email).toBeNull();
    expect(parsed.role).toBe("boardUser");
  });

  it("tolerates unknown roles", () => {
    const parsed = UserSchema.parse({
      id: "user-1",
      name: "Jane",
      role: "superUser",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    expect(parsed.role).toBe("superUser");
  });
});

describe("filterUsers", () => {
  const users = [
    { id: "1", name: "Jane Doe", username: "jdoe", email: "jane@example.com", createdAt: "x" },
    { id: "2", name: "Bob", username: null, email: null, createdAt: "x" },
  ];

  it("returns everyone without a search term", () => {
    expect(filterUsers(users)).toHaveLength(2);
    expect(filterUsers(users, "  ")).toHaveLength(2);
  });

  it("matches name, username, and email case-insensitively", () => {
    expect(filterUsers(users, "JANE").map((u) => u.id)).toEqual(["1"]);
    expect(filterUsers(users, "jdo").map((u) => u.id)).toEqual(["1"]);
    expect(filterUsers(users, "example.com").map((u) => u.id)).toEqual(["1"]);
    expect(filterUsers(users, "bob").map((u) => u.id)).toEqual(["2"]);
  });
});

describe("UpdateTaskSchema", () => {
  it("accepts assignee and position", () => {
    const parsed = UpdateTaskSchema.parse({
      assigneeUserId: "user-1",
      position: 131072,
    });
    expect(parsed.assigneeUserId).toBe("user-1");
    expect(parsed.position).toBe(131072);
  });

  it("accepts linkedCardId", () => {
    const parsed = UpdateTaskSchema.parse({ linkedCardId: "card-2" });
    expect(parsed.linkedCardId).toBe("card-2");
  });
});

describe("UpdateTaskListSchema", () => {
  it("accepts checklist display options", () => {
    const parsed = UpdateTaskListSchema.parse({
      showOnFrontOfCard: true,
      hideCompletedTasks: false,
    });
    expect(parsed.showOnFrontOfCard).toBe(true);
    expect(parsed.hideCompletedTasks).toBe(false);
  });
});

describe("SearchCardsSchema", () => {
  it("accepts pagination cursors", () => {
    const parsed = SearchCardsSchema.parse({
      listId: "list-1",
      beforeListChangedAt: "2024-01-01T00:00:00.000Z",
      beforeId: "card-99",
    });
    expect(parsed.beforeId).toBe("card-99");
  });
});

describe("StopwatchSchema", () => {
  it("parses stopwatch payload", () => {
    const parsed = StopwatchSchema.parse({
      startedAt: "2024-01-01T00:00:00.000Z",
      total: 60,
    });
    expect(parsed.total).toBe(60);
  });
});

describe("CreateFileAttachmentSchema", () => {
  const ENV_KEY = "PLANKA_MAX_ATTACHMENT_MB";

  afterEach(() => {
    delete process.env[ENV_KEY];
  });

  it("rejects files over the default 15 MB limit", () => {
    const large = Buffer.alloc(15 * 1024 * 1024 + 1).toString("base64");
    expect(() =>
      CreateFileAttachmentSchema.parse({
        cardId: "card-1",
        name: "big.bin",
        fileBase64: large,
      })
    ).toThrow(/15 MB/);
  });

  it("respects PLANKA_MAX_ATTACHMENT_MB for uploads", () => {
    process.env[ENV_KEY] = "5";
    const withinLimit = Buffer.alloc(5 * 1024 * 1024).toString("base64");
    const overLimit = Buffer.alloc(5 * 1024 * 1024 + 1).toString("base64");

    expect(() =>
      CreateFileAttachmentSchema.parse({
        cardId: "card-1",
        name: "ok.bin",
        fileBase64: withinLimit,
      })
    ).not.toThrow();

    expect(() =>
      CreateFileAttachmentSchema.parse({
        cardId: "card-1",
        name: "big.bin",
        fileBase64: overLimit,
      })
    ).toThrow(/5 MB/);
  });

  it("rejects invalid base64 content", () => {
    expect(() =>
      CreateFileAttachmentSchema.parse({
        cardId: "card-1",
        name: "bad.bin",
        fileBase64: "not!!valid@@base64",
      })
    ).toThrow(/Invalid base64/);
  });
});

describe("decodeBase64ToBlob", () => {
  it("decodes base64 to blob", () => {
    const blob = decodeBase64ToBlob(Buffer.from("hello").toString("base64"), "text/plain");
    expect(blob.type).toBe("text/plain");
    expect(blob.size).toBe(5);
  });
});

describe("resolveCustomFieldIds", () => {
  it("resolves field by name", () => {
    const result = resolveCustomFieldIds(
      "Priority",
      [],
      [
        {
          id: "field-1",
          customFieldGroupId: "group-1",
          baseCustomFieldGroupId: null,
          position: 65536,
          name: "Priority",
          createdAt: "2024-01-01T00:00:00.000Z",
        },
      ],
      []
    );
    expect(result).toEqual({
      customFieldId: "field-1",
      customFieldGroupId: "group-1",
    });
  });
});

describe("getAttachmentUrl", () => {
  it("extracts URL from link attachments", () => {
    const url = getAttachmentUrl({
      id: "att-1",
      cardId: "card-1",
      type: "link",
      data: { url: "https://example.com/doc" },
      name: "Doc",
      createdAt: "2024-01-01T00:00:00.000Z",
    });
    expect(url).toBe("https://example.com/doc");
  });

  it("extracts download URL from file attachments", () => {
    const url = getAttachmentUrl({
      id: "att-2",
      cardId: "card-1",
      type: "file",
      data: {
        url: "https://planka.example.com/attachments/att-2/download/report.pdf",
        filename: "report.pdf",
      },
      name: "Report",
      createdAt: "2024-01-01T00:00:00.000Z",
    });
    expect(url).toContain("/attachments/att-2/download/report.pdf");
  });
});

describe("UpdateAttachmentSchema", () => {
  it("accepts name-only updates", () => {
    const parsed = UpdateAttachmentSchema.parse({ name: "Renamed" });
    expect(parsed.name).toBe("Renamed");
  });

  it("accepts url-only updates", () => {
    const parsed = UpdateAttachmentSchema.parse({
      url: "https://example.com/new",
    });
    expect(parsed.url).toBe("https://example.com/new");
  });

  it("requires at least one field", () => {
    expect(() => UpdateAttachmentSchema.parse({})).toThrow();
  });
});

describe("attachment download helpers", () => {
  const fileAttachment = {
    id: "att-2",
    cardId: "card-1",
    type: "file" as const,
    data: {
      filename: "report.pdf",
      url: "https://planka.example.com/attachments/att-2/download/report.pdf",
    },
    name: "Report",
    createdAt: "2024-01-01T00:00:00.000Z",
  };

  it("reads filename from file attachment data", () => {
    expect(getAttachmentFilename(fileAttachment)).toBe("report.pdf");
  });

  it("builds authenticated download path", () => {
    expect(buildAttachmentDownloadPath(fileAttachment)).toBe(
      "/attachments/att-2/download/report.pdf"
    );
  });

  it("parses download attachment input", () => {
    const parsed = DownloadAttachmentSchema.parse({
      cardId: "card-1",
      attachmentId: "att-2",
      includeContent: true,
    });
    expect(parsed.includeContent).toBe(true);
  });
});
