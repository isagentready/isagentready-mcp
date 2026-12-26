/**
 * Model of the retry loop for a rate limit (status 429) in `request` in `src/client.ts`.
 * The client is the real code. The model owns the API, which gives 429 for each request,
 * and the timer, which records each wait and then continues at once.
 *
 * Run: npx tla tla/client-retry.tla.ts -noTE -continue
 *
 * Bounds: 1 call of `getScanResults`, a maximum of 2 retries, 7 values of the `Retry-After` header.
 */
import { IsAgentReadyClient } from "../src/client.ts";

type RetryAfter = "absent" | "0" | "2" | "30" | "-1" | "3600" | "Fri, 01 Jan 2027 00:00:00 GMT";

const MAX_RETRIES = 2;
const WAIT_LIMIT_MS = 45_000;

/** The `Retry-After` header of each 429 answer. The search starts from each value. */
let retryAfter: RetryAfter;

Date.now = () => 0;

/** The wait in ms before each retry, as text. */
let waits: string[] = [];

let requests = 0;

/** The result of the call: the status of the API error, or the text of another error. */
let outcome = "";

globalThis.setTimeout = ((callback: () => void, ms: number) => {
  waits.push(String(ms));
  callback();
  return 0;
}) as never;

globalThis.fetch = (async () => {
  requests += 1;
  return {
    status: 429,
    ok: false,
    headers: { get: (name: string) => (name === "retry-after" && retryAfter !== "absent" ? retryAfter : null) },
    json: async () => ({ error: "Rate limited" }),
  };
}) as never;

const client = new IsAgentReadyClient("https://api.test", { maxRetries: MAX_RETRIES });

/** A `get_scan_results` call. */
export const callTool = async (): Promise<void> => {
  if (outcome !== "") return;
  try {
    const result = await client.getScanResults("example.com");
    outcome = `answer ${result.status}`;
  } catch (error) {
    const status = (error as { status?: number }).status;
    outcome = status === undefined ? String((error as Error).message) : String(status);
  }
};

const isWholeSeconds = (): boolean =>
  retryAfter === "0" || retryAfter === "2" || retryAfter === "30" || retryAfter === "3600";

/** The client sends the first request and no more than the configured number of retries. */
export const requestCountHasALimit = (): boolean => requests <= MAX_RETRIES + 1;

/** After the last retry, the caller gets the error of the API. */
export const lastErrorIsTheApiError = (): boolean => outcome === "" || outcome === "429";

/** Each wait is a number of ms that is not negative. */
export const waitIsAUsableDelay = (): boolean =>
  waits.every((wait) => Number.isFinite(Number(wait)) && Number(wait) >= 0);

/** A header with whole seconds sets the wait. Without a header that it can use, the wait doubles: 1 s, 2 s. */
export const waitFollowsTheHeader = (): boolean =>
  waits.every((wait, attempt) => Number(wait) === (isWholeSeconds() ? Number(retryAfter) : 2 ** attempt) * 1000);

/** README: the total wait is at most 45 seconds. */
export const totalWaitHasALimit = (): boolean => waits.reduce((sum, wait) => sum + Number(wait), 0) <= WAIT_LIMIT_MS;

/** The caller gets an error early only if one more wait goes over the limit. */
export const errorComesEarlyOnlyAtTheLimit = (): boolean =>
  outcome === "" || requests === MAX_RETRIES + 1 || retryAfter === "30" || retryAfter === "3600";
