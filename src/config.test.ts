import { describe, it, expect } from "vitest";
import { readConfig } from "./config.js";

describe("readConfig", () => {
  it("reads each setting", () => {
    expect(
      readConfig({
        ISAGENTREADY_BASE_URL: "https://staging.test",
        ISAGENTREADY_MAX_RETRIES: "5",
        ISAGENTREADY_CACHE_TTL: "300",
      }),
    ).toEqual({ baseUrl: "https://staging.test", maxRetries: 5, cacheTtlMs: 300_000 });
  });

  // The client has a default for `undefined`.
  it.each([
    [undefined, undefined, undefined],
    ["", undefined, undefined],
    [" ", undefined, undefined],
    ["abc", undefined, undefined],
    ["0", 0, 0],
    ["2", 2, 2_000],
    ["300s", 300, 300_000],
    ["-1", 0, 0],
  ])("reads the number %j as %j retries and %j ms", (value, maxRetries, cacheTtlMs) => {
    expect(
      readConfig({ ISAGENTREADY_MAX_RETRIES: value, ISAGENTREADY_CACHE_TTL: value }),
    ).toEqual({ baseUrl: undefined, maxRetries, cacheTtlMs });
  });

  it.each([
    [undefined, undefined],
    ["", undefined],
    [" ", undefined],
    [" https://staging.test ", "https://staging.test"],
  ])("reads the base URL %j as %j", (value, expected) => {
    expect(readConfig({ ISAGENTREADY_BASE_URL: value }).baseUrl).toBe(expected);
  });
});
