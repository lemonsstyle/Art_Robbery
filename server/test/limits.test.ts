import { describe, expect, it } from "vitest";
import {
  JOIN_FAILURE_LIMIT,
  JOIN_FAILURE_WINDOW_MS,
  MESSAGE_BURST,
  joinBlocked,
  pruneFailures,
  recordJoinFailure,
  takeToken
} from "../src/limits";

describe("limits", () => {
  it("allows a burst of messages and refills over time", () => {
    const bucket = { tokens: MESSAGE_BURST, updatedAt: 0 };
    for (let index = 0; index < MESSAGE_BURST; index += 1) {
      expect(takeToken(bucket, 0)).toBe(true);
    }
    expect(takeToken(bucket, 0)).toBe(false);
    expect(takeToken(bucket, 1000)).toBe(true);
  });

  it("blocks join attempts after repeated failures and clears after the window", () => {
    const failures = new Map();
    for (let index = 0; index < JOIN_FAILURE_LIMIT; index += 1) {
      recordJoinFailure(failures, "203.0.113.1", 0);
    }
    expect(joinBlocked(failures.get("203.0.113.1"), 0)).toBe(true);
    expect(joinBlocked(failures.get("203.0.113.1"), JOIN_FAILURE_WINDOW_MS)).toBe(false);
    pruneFailures(failures, JOIN_FAILURE_WINDOW_MS);
    expect(failures.size).toBe(0);
  });
});
