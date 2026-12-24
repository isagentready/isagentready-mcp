/**
 * Model of the configuration from the environment: `readConfig` in `src/config.ts`, and its effect on
 * `IsAgentReadyClient` in `src/client.ts`. Both are the real code, and so is the cache.
 * tla-ts cannot load `src/index.ts`, because that file starts the server. So `startClient` is a
 * copy of the two lines of that file that make the client.
 *
 * Run: npx tla tla/client-config.tla.ts -noTE -continue
 *
 * Bounds: 1 variable has a value and the others are not set, 2 calls of `getScanResults`,
 * 1 clock step of 121 s.
 * Assumption: each request gets a complete scan at once.
 */
import { IsAgentReadyClient } from "../src/client.ts";
import { readConfig } from "../src/config.ts";

type Assignment =
  | "none"
  | "ISAGENTREADY_CACHE_TTL="
  | "ISAGENTREADY_CACHE_TTL=abc"
  | "ISAGENTREADY_CACHE_TTL=-1"
  | "ISAGENTREADY_CACHE_TTL=0"
  | "ISAGENTREADY_CACHE_TTL=1"
  | "ISAGENTREADY_MAX_RETRIES="
  | "ISAGENTREADY_MAX_RETRIES=abc"
  | "ISAGENTREADY_MAX_RETRIES=-1"
  | "ISAGENTREADY_MAX_RETRIES=0"
  | "ISAGENTREADY_MAX_RETRIES=1"
  | "ISAGENTREADY_BASE_URL="
  | "ISAGENTREADY_BASE_URL=https://staging.test/";

const DOMAIN = "example.com";
const DEFAULT_LIFETIME_MS = 120_000;
const LONGER_THAN_DEFAULT_MS = 121_000;

/** The one variable that the user set, as a line of an env file. The search starts from each value. */
let assignment: Assignment;

let now = 0;
Date.now = () => now;

/** The environment of the server process. */
const environment = (): Record<string, string | undefined> => {
  if (assignment === "none") return {};
  const at = assignment.indexOf("=");
  return { [assignment.slice(0, at)]: assignment.slice(at + 1) };
};

/** A copy of `src/index.ts`, with `process.env` replaced by `environment()`. */
const startClient = (): IsAgentReadyClient => {
  const { baseUrl, ...options } = readConfig(environment());
  return new IsAgentReadyClient(baseUrl, options);
};

/** The server process. It makes the client at its first tool call. */
const server: { client: IsAgentReadyClient | null } = { client: null };

/** The URL of each request. */
let requested: string[] = [];

globalThis.fetch = (async (url: string) => {
  requested.push(url);
  if (!url.startsWith("https://") && !url.startsWith("http://")) throw new TypeError(`Failed to parse URL from ${url}`);
  const body = {
    id: "1",
    domain: DOMAIN,
    status: "completed",
    overall_score: 72,
    letter_grade: "B",
    scan_duration_ms: 18_500,
    completed_at: "2027-01-05T10:00:00Z",
    categories: [],
  };
  return { status: 200, ok: true, headers: { get: () => null }, json: async () => body };
}) as never;

/**
 * The finished tool calls. `requests` is the number of requests that the call sent.
 * `age` is the age in ms of an answer from the cache, and -1 for an answer from the API or a failure.
 */
let calls: Array<{ requests: number; failure: string; age: number }> = [];

/** The clock value at the last answer from the API. */
let answeredAt = 0;

/** A `get_scan_results` call. */
export const callTool = async (): Promise<void> => {
  if (calls.length >= 2) return;
  server.client ??= startClient();
  const before = requested.length;
  let failure = "";
  try {
    await server.client.getScanResults(DOMAIN);
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error);
  }
  const requests = requested.length - before;
  const isFromCache = requests === 0 && failure === "";
  if (requests > 0 && failure === "") answeredAt = now;
  calls.push({ requests, failure, age: isFromCache ? now - answeredAt : -1 });
};

/** More time than the default cache lifetime passes. */
export const timePasses = (): void => {
  if (now > 0) return;
  now += LONGER_THAN_DEFAULT_MS;
};

/** The cache lifetime that the configuration means. A value that is not a number means the default. */
const lifetimeMs = (): number => {
  if (assignment === "ISAGENTREADY_CACHE_TTL=1") return 1000;
  return isCacheOff() ? 0 : DEFAULT_LIFETIME_MS;
};

const isCacheOff = (): boolean => assignment === "ISAGENTREADY_CACHE_TTL=0" || assignment === "ISAGENTREADY_CACHE_TTL=-1";

/** A call fails only after the API got a request. */
export const callFailsOnlyAfterARequest = (): boolean => calls.every((call) => call.failure === "" || call.requests > 0);

/** The cache gives no answer that is older than the configured lifetime. */
export const cachedAnswerHasAnEnd = (): boolean => calls.every((call) => call.age <= lifetimeMs());

/** README: "Set to `0` to disable caching." A lifetime below 0 is the same as 0. */
export const lifetimeZeroDisablesTheCache = (): boolean => !isCacheOff() || calls.every((call) => call.age === -1);

/** Each request goes to an absolute URL. */
export const requestUsesAnAbsoluteUrl = (): boolean =>
  requested.every((url) => url.startsWith("https://") || url.startsWith("http://"));
