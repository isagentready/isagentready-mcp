/**
 * Model of `getScanReport` in `src/client.ts`, with the validator of `src/report.ts`.
 * The client, its cache and the validator are the real code. The model owns the API.
 *
 * Run: npx tla tla/scan-report.tla.ts -noTE -continue
 *
 * Bounds: 7 answers of the API, 3 kinds of scan, 2 calls for the same scan.
 * Not in the model: the 10 s limit of the request. tla-ts has no `AbortSignal`, so the model gives a stub.
 */
import { IsAgentReadyClient } from "../src/client.ts";
import type { ScanResult } from "../src/types.ts";

type Answer = "valid" | "other-scan" | "broken" | "rate-limited" | "server-error" | "network-error" | "not-json";
type ScanKind = "no-weights" | "weights" | "failed";

const SCAN_ID = "scan-1";

/** The answer of the API to each report request. The search starts from each value. */
let answer: Answer;

/** The scan that the tool has. Only a complete scan without category weights needs a report. */
let scanKind: ScanKind;

Date.now = () => 0;

(globalThis as unknown as { AbortSignal: unknown }).AbortSignal = { timeout: () => ({ aborted: false }) };

/** The number of waits that the client started. */
let waits = 0;

globalThis.setTimeout = ((callback: () => void) => {
  waits += 1;
  callback();
  return 0;
}) as never;

const checkpoint = {
  checkpoint_id: "ia.robots-txt",
  name: "robots.txt",
  role: "headline",
  status: "pass",
  score: 10,
  max_score: 10,
  applicable: true,
  details: null,
  recommendation: null,
};

const category = {
  id: "discovery",
  label: "Discovery",
  weight: 30,
  state: "scored",
  score: 10,
  max_score: 10,
  percentage: 100,
  unavailable_reason: null,
  checkpoints: [checkpoint],
};

const validReport = {
  id: SCAN_ID,
  outcome: { status: "scored", reason: null },
  access_gate: { passed: true, checkpoint, blocker: null, remedy: null },
  categories: [category],
  panels: [{ id: "bonus", label: "Bonus", checkpoints: [] }],
};

const bodyOf = (): unknown => {
  if (answer === "not-json") throw new SyntaxError("Unexpected token '<'");
  if (answer === "valid") return validReport;
  if (answer === "other-scan") return { ...validReport, id: "scan-0" };
  if (answer === "broken") return { ...validReport, categories: [{ ...category, percentage: null }] };
  return { error: "failed" };
};

let requests = 0;

globalThis.fetch = (async () => {
  requests += 1;
  if (answer === "network-error") throw new Error("fetch failed");
  const status = answer === "rate-limited" ? 429 : answer === "server-error" ? 500 : 200;
  return { status, ok: status === 200, headers: { get: () => null }, json: async () => bodyOf() };
}) as never;

const client = new IsAgentReadyClient("https://api.test", { maxRetries: 3 });

const scan = (): ScanResult => ({
  id: SCAN_ID,
  domain: "example.com",
  status: scanKind === "failed" ? "failed" : "completed",
  overall_score: 72,
  letter_grade: "B",
  scan_duration_ms: 18_500,
  completed_at: "2027-01-05T10:00:00Z",
  categories: [
    {
      category: "discovery",
      label: "Discovery",
      score: 10,
      max_score: 10,
      weight: scanKind === "weights" ? 30 : 0,
      checkpoints: [],
    },
  ],
});

/** The finished calls: the requests that the call sent, its result, and the scan of the report. */
let calls: Array<{ requests: number; result: string; reportOf: string }> = [];

/** A tool gets the report of the scan. */
export const getReport = async (): Promise<void> => {
  if (calls.length >= 2) return;
  const before = requests;
  let result = "null";
  let reportOf = "";
  try {
    const report = await client.getScanReport(scan());
    if (report) {
      result = "report";
      reportOf = report.id;
    }
  } catch {
    result = "threw";
  }
  calls.push({ requests: requests - before, result, reportOf });
};

const needsReport = (): boolean => scanKind === "no-weights";

/** The tools work without the report, so the call does not throw. */
export const reportCallNeverThrows = (): boolean => calls.every((call) => call.result !== "threw");

/** A report is the report of the scan that the tool has. */
export const reportBelongsToTheScan = (): boolean =>
  calls.every((call) => call.result !== "report" || call.reportOf === SCAN_ID);

/** A scan with category weights, or a failed scan, causes no request. */
export const noRequestWithoutNeed = (): boolean =>
  needsReport() || calls.every((call) => call.requests === 0 && call.result === "null");

/** A rate limit causes no wait and no second request in the same call. */
export const rateLimitCausesNoWait = (): boolean => waits === 0 && calls.every((call) => call.requests <= 1);

/** The client asks for a valid report one time and then uses the cache. */
export const validReportIsAskedOnce = (): boolean =>
  !needsReport() || answer !== "valid" || (requests <= 1 && calls.every((call) => call.result === "report"));

/** Each other answer gives null, and the next call asks again. */
export const badAnswerGivesNullAndANewRequest = (): boolean =>
  !needsReport() || answer === "valid" || calls.every((call) => call.requests === 1 && call.result === "null");
