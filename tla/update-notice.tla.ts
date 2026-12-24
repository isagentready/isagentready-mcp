/**
 * Model of `checkForUpdate` in `src/update-checker.ts`. The function is the real code.
 * The model owns the npm registry and the error stream of the process.
 *
 * Run: npx tla tla/update-notice.tla.ts -noTE -continue
 *
 * Bounds: 7 answers of the registry, 1 call.
 */
import { checkForUpdate } from "../src/update-checker.ts";

type Registry = "newer" | "same" | "older" | "not-found" | "network-error" | "not-json" | "no-version";

const CURRENT = "0.3.1";
const PUBLISHED: Record<"newer" | "same" | "older", string> = { newer: "0.3.2", same: "0.3.1", older: "0.3.0" };

/** The answer of the registry. The search starts from each value. */
let registry: Registry;

/** The texts that the process wrote to its error stream. */
let notices: string[] = [];

let requested: string[] = [];

let outcome = "";

Object.defineProperty(globalThis, "process", {
  value: {
    stderr: {
      write: (text: string): boolean => {
        notices.push(text);
        return true;
      },
    },
  },
  writable: true,
  configurable: true,
});

const bodyOf = (): unknown => {
  if (registry === "not-json") throw new SyntaxError("Unexpected token '<'");
  if (registry === "newer" || registry === "same" || registry === "older") return { version: PUBLISHED[registry] };
  return {};
};

globalThis.fetch = (async (url: string) => {
  requested.push(url);
  if (registry === "network-error") throw new Error("fetch failed");
  return { ok: registry !== "not-found", status: registry === "not-found" ? 404 : 200, json: async () => bodyOf() };
}) as never;

/** The server starts and checks for a newer version. */
export const check = async (): Promise<void> => {
  if (outcome !== "") return;
  try {
    await checkForUpdate("isagentready-mcp", CURRENT);
    outcome = "done";
  } catch {
    outcome = "threw";
  }
};

/** `src/index.ts` does not wait for the check and does not catch its error. So the check does not throw. */
export const checkNeverThrows = (): boolean => outcome !== "threw";

/** The process writes one notice for a newer version, and none for each other answer. */
export const noticeOnlyForANewerVersion = (): boolean =>
  outcome === "" || notices.length === (registry === "newer" ? 1 : 0);

export const noticeNamesBothVersions = (): boolean =>
  notices.every((notice) => notice.includes(CURRENT) && notice.includes(PUBLISHED.newer));

export const checkAsksTheRegistryOnce = (): boolean =>
  requested.every((url) => url === "https://registry.npmjs.org/isagentready-mcp/latest") && requested.length <= 1;
