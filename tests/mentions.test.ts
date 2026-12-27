import { describe, expect, it } from "vitest";
import {
  extractMentions,
  hasPlainMentions,
  matchMember,
  resolveMentions,
} from "../src/lib/mentions.js";
import {
  findDuplicateLabel,
  nextLabelPosition,
  normalizeLabelName,
  resolveLabelRefs,
} from "../src/lib/labels.js";
import { resolveTaskSpecs, needsMemberLookup } from "../src/operations/assignees.js";

const members = [
  { id: "u1", name: "Filip Kraus", username: "filip" },
  { id: "u2", name: "GLaDOS", username: "glados" },
  { id: "u3", name: "Ana", username: null },
];

describe("resolveMentions", () => {
  it("converts @username to PLANKA markup", () => {
    const result = resolveMentions("Thanks @glados, done.", members);
    expect(result.text).toBe("Thanks @[glados](u2), done.");
    expect(result.mentioned).toEqual([
      { userId: "u2", username: "glados", name: "GLaDOS" },
    ]);
    expect(result.unresolved).toEqual([]);
  });

  it("prefers the longest match so full names win over usernames", () => {
    const result = resolveMentions("@Filip Kraus please review", members);
    expect(result.text).toBe("@[filip](u1) please review");
  });

  it("matches case-insensitively and falls back to name without username", () => {
    const result = resolveMentions("cc @FILIP and @ana", members);
    expect(result.text).toBe("cc @[filip](u1) and @[Ana](u3)");
  });

  it("does not match a name that is only a prefix of a longer word", () => {
    const result = resolveMentions("@anabelle hi", members);
    expect(result.text).toBe("@anabelle hi");
    expect(result.unresolved).toEqual(["@anabelle"]);
  });

  it("keeps existing markup and records it as mentioned", () => {
    const result = resolveMentions("Ping @[filip](u1)", members);
    expect(result.text).toBe("Ping @[filip](u1)");
    expect(result.mentioned.map((m) => m.userId)).toEqual(["u1"]);
  });

  it("ignores emails and code", () => {
    const text = "Mail ana@example.com, run `npm i @types/node` and\n```\n@glados\n```";
    const result = resolveMentions(text, members);
    expect(result.text).toBe(text);
    expect(result.unresolved).toEqual([]);
  });

  it("reports unknown mentions without changing them", () => {
    const result = resolveMentions("Hey @nobody.", members);
    expect(result.text).toBe("Hey @nobody.");
    expect(result.unresolved).toEqual(["@nobody"]);
  });

  it("reports ambiguous names", () => {
    const result = resolveMentions("@Sam", [
      { id: "a", name: "Sam", username: "sam1" },
      { id: "b", name: "Sam", username: "sam2" },
    ]);
    expect(result.text).toBe("@Sam");
    expect(result.unresolved).toEqual(["@Sam (ambiguous)"]);
  });
});

describe("hasPlainMentions", () => {
  it("is false for markup-only or mention-free text", () => {
    expect(hasPlainMentions("no mentions")).toBe(false);
    expect(hasPlainMentions("hi @[filip](u1)")).toBe(false);
    expect(hasPlainMentions("mail a@b.com")).toBe(false);
  });

  it("is true when a plain @mention is present", () => {
    expect(hasPlainMentions("hi @filip")).toBe(true);
  });
});

describe("extractMentions", () => {
  it("lists mentioned users with names when known", () => {
    const users = new Map([["u1", { name: "Filip Kraus", username: "filip" }]]);
    expect(
      extractMentions("@[filip](u1) and @[ghost](u9) and @[filip](u1)", users)
    ).toEqual([
      { userId: "u1", username: "filip", name: "Filip Kraus" },
      { userId: "u9", username: "ghost", name: undefined },
    ]);
  });
});

describe("matchMember", () => {
  it("matches by ID, markup, username, and name", () => {
    expect(matchMember("u2", members)).toMatchObject({ member: { id: "u2" } });
    expect(matchMember("@[x](u1)", members)).toMatchObject({ member: { id: "u1" } });
    expect(matchMember("@GLADOS", members)).toMatchObject({ member: { id: "u2" } });
    expect(matchMember("filip kraus", members)).toMatchObject({ member: { id: "u1" } });
  });

  it("reports unknown and ambiguous references", () => {
    expect(matchMember("@nobody", members).status).toBe("unknown");
    expect(
      matchMember("Sam", [
        { id: "a", name: "Sam", username: "sam1" },
        { id: "b", name: "Sam", username: "sam2" },
      ]).status
    ).toBe("ambiguous");
  });
});

describe("resolveTaskSpecs", () => {
  it("passes plain names and numeric IDs through without members", () => {
    const specs = ["Write docs", { name: "Review", assignee: "1795997805244843555" }];
    expect(needsMemberLookup(specs)).toBe(false);
    expect(resolveTaskSpecs(specs, undefined)).toEqual({
      tasks: [
        { name: "Write docs" },
        { name: "Review", assigneeUserId: "1795997805244843555" },
      ],
    });
  });

  it("resolves usernames and refuses unknown assignees", () => {
    const specs = [{ name: "Ship", assignee: "@filip" }];
    expect(needsMemberLookup(specs)).toBe(true);
    expect(resolveTaskSpecs(specs, members)).toEqual({
      tasks: [{ name: "Ship", assigneeUserId: "u1" }],
    });

    const bad = resolveTaskSpecs([{ name: "Ship", assignee: "@nobody" }], members);
    expect("error" in bad && bad.error).toContain("no tasks were created");
    expect("error" in bad && bad.error).toContain("Filip Kraus (@filip)");
  });
});

const label = (id: string, name: string | null, position: number) => ({
  id,
  boardId: "b1",
  name,
  color: "berry-red",
  position,
  createdAt: "x",
});

describe("label helpers", () => {
  const labels = [label("l1", "Bug", 65536), label("l2", "In Review", 131072)];

  it("normalises names for duplicate detection", () => {
    expect(normalizeLabelName(" Bug! ")).toBe("bug");
    expect(findDuplicateLabel("bug", labels)?.id).toBe("l1");
    expect(findDuplicateLabel("in-review", labels)?.id).toBe("l2");
    expect(findDuplicateLabel("feature", labels)).toBeUndefined();
  });

  it("appends after the last label", () => {
    expect(nextLabelPosition([])).toBe(65536);
    expect(nextLabelPosition(labels)).toBe(196608);
  });

  it("resolves IDs and names, reporting unknown ones", () => {
    expect(resolveLabelRefs(["l2", "BUG", "nope", "bug"], labels)).toEqual({
      labelIds: ["l2", "l1"],
      unknown: ["nope"],
    });
  });
});
