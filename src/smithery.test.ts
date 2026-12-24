import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

interface SmitheryConfig { cacheTtl?: number; maxRetries?: number }
type CommandFunction = (config: SmitheryConfig) => { env: Record<string, string> };

/** `commandFunction` is the last key of `smithery.yaml`, so its text ends with the file. */
const commandFunction = (): CommandFunction => {
  const yaml = readFileSync(new URL("../smithery.yaml", import.meta.url), "utf8");
  return new Function(`return (${yaml.split("commandFunction: |")[1]});`)() as CommandFunction;
};

describe("smithery.yaml", () => {
  it.each([
    [{}, {}],
    [{ cacheTtl: 300, maxRetries: 5 }, { ISAGENTREADY_CACHE_TTL: "300", ISAGENTREADY_MAX_RETRIES: "5" }],
    [{ cacheTtl: 0, maxRetries: 0 }, { ISAGENTREADY_CACHE_TTL: "0", ISAGENTREADY_MAX_RETRIES: "0" }],
  ])("starts the server for the config %j with the environment %j", (config, env) => {
    expect(commandFunction()(config).env).toEqual(env);
  });
});
