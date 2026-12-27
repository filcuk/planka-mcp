import { describe, expect, it } from "vitest";
import {
  DEFAULT_NOTIFICATION_HINT_TTL_SECONDS,
  getNotificationHintTtlSeconds,
  isNotificationHintsEnabled,
} from "../src/config/notification-config.js";
import { PlankaConfigError } from "../src/errors.js";

describe("isNotificationHintsEnabled", () => {
  it("is on by default", () => {
    expect(isNotificationHintsEnabled({})).toBe(true);
    expect(isNotificationHintsEnabled({ PLANKA_NOTIFICATION_HINTS: "" })).toBe(true);
  });

  it.each(["false", "0", "no", "off", "FALSE", " No "])("is off for %s", (value) => {
    expect(isNotificationHintsEnabled({ PLANKA_NOTIFICATION_HINTS: value })).toBe(false);
  });

  it("stays on for other values", () => {
    expect(isNotificationHintsEnabled({ PLANKA_NOTIFICATION_HINTS: "true" })).toBe(true);
  });
});

describe("getNotificationHintTtlSeconds", () => {
  it("defaults to 60 seconds", () => {
    expect(getNotificationHintTtlSeconds({})).toBe(DEFAULT_NOTIFICATION_HINT_TTL_SECONDS);
  });

  it("accepts non-negative integers", () => {
    expect(
      getNotificationHintTtlSeconds({ PLANKA_NOTIFICATION_HINT_TTL_SECONDS: "0" })
    ).toBe(0);
    expect(
      getNotificationHintTtlSeconds({ PLANKA_NOTIFICATION_HINT_TTL_SECONDS: "120" })
    ).toBe(120);
  });

  it("rejects invalid values", () => {
    for (const value of ["-1", "1.5", "abc"]) {
      expect(() =>
        getNotificationHintTtlSeconds({ PLANKA_NOTIFICATION_HINT_TTL_SECONDS: value })
      ).toThrow(PlankaConfigError);
    }
  });
});
