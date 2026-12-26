/**
 * Model of two tools that run at the same time for one domain:
 * `get_scan_results` (`getScanResults`) and `scan_website` (`createScan`) in `src/client.ts`.
 * The client and its cache are the real code. The model owns the network and the scan service.
 *
 * Run: npx tla tla/client-race.tla.ts -noTE -continue
 * Without `-continue`, `tla` 0.0.24 stops on this model with a `TlaError` of its own.
 *
 * Bounds: 1 domain, 2 calls of `getScanResults`, 1 call of `createScan`, 1 clock value.
 * Assumptions:
 * - Scan 1 is complete and older than 1 hour, so the POST starts scan 2.
 * - The service can answer open requests in each order.
 * - The network can deliver answers in each order.
 * - All steps occur in one cache lifetime (120 s by default).
 */
import { IsAgentReadyClient } from "../src/client.ts";

type Method = "GET" | "POST";
type Status = "completed" | "pending";

interface Request {
  method: Method;
  /** `open`: the service did not read it. `answered`: the answer is on the network. `delivered`: the client has it. */
  state: "open" | "answered" | "delivered";
  /** The scan in the answer. It is 0 before the answer. */
  scan: number;
  status: Status;
}

const DOMAIN = "example.com";

Date.now = () => 0;

/** The scan service: the newest scan of the domain. */
let service: { scan: number; status: Status } = { scan: 1, status: "completed" };

let requests: Request[] = [];

/** One function for each request. It gives the answer to the client. */
const deliverers: Array<(response: unknown) => void> = [];

globalThis.fetch = ((_url: string, init: { method: Method }) =>
  new Promise((resolve) => {
    requests.push({ method: init.method, state: "open", scan: 0, status: "pending" });
    deliverers.push(resolve);
  })) as never;

const client = new IsAgentReadyClient("https://api.test", { maxRetries: 0 });

/** The body that the API gives for a request. */
const bodyOf = ({ method, scan, status }: Request): Record<string, unknown> => {
  const id = String(scan);
  if (status === "completed") {
    return {
      id,
      domain: DOMAIN,
      status,
      overall_score: 72,
      letter_grade: "B",
      scan_duration_ms: 18_500,
      completed_at: "2027-01-05T10:00:00Z",
      categories: [],
    };
  }
  return method === "POST"
    ? { id, domain: DOMAIN, status, poll_url: `/api/v1/scan/${DOMAIN}`, message: "Scan enqueued" }
    : { id, domain: DOMAIN, status, message: "Scan is being processed" };
};

/** How many calls of each tool started. */
let started = { reads: 0, scans: 0 };

/** The scan that the last finished `scan_website` call reported. It is 0 before that. */
let reported = 0;

/** The finished reads: the scan that `scan_website` reported before the read started, and the scan that the read gave. */
let reads: Array<{ startedAfter: number; got: number; status: string }> = [];

/** A `get_scan_results` call. */
export const getScanResults = async (): Promise<void> => {
  if (started.reads >= 2) return;
  started = { ...started, reads: started.reads + 1 };
  const startedAfter = reported;
  const result = await client.getScanResults(DOMAIN);
  reads.push({ startedAfter, got: Number(result.id), status: result.status });
};

/** A `scan_website` call. */
export const scanWebsite = async (): Promise<void> => {
  if (started.scans >= 1) return;
  started = { ...started, scans: started.scans + 1 };
  const result = await client.createScan(`https://${DOMAIN}`);
  reported = Number(result.id);
};

/** The service reads one open request and makes the answer from its state at that moment. */
export const serviceAnswers = (index: 0 | 1 | 2): void => {
  const request = requests[index];
  if (request === undefined || request.state !== "open") return;
  if (request.method === "POST" && service.status === "completed") {
    service = { scan: service.scan + 1, status: "pending" };
  }
  requests[index] = { ...request, state: "answered", scan: service.scan, status: service.status };
};

/** The network gives one answer to the client. */
export const networkDelivers = (index: 0 | 1 | 2): void => {
  const request = requests[index];
  if (request === undefined || request.state !== "answered") return;
  requests[index] = { ...request, state: "delivered" };
  const body = bodyOf(request);
  deliverers[index]?.({
    status: request.method === "POST" ? 202 : 200,
    ok: true,
    headers: { get: () => null },
    json: async () => body,
  });
};

/** The scanner completes the scan that is in progress. */
export const serviceCompletesScan = (): void => {
  if (service.status !== "pending") return;
  service = { ...service, status: "completed" };
};

/**
 * After `scan_website` reports a new scan, `get_scan_results` shows that scan or a newer scan.
 * It does not show an older scan as the result.
 */
export const readShowsTheReportedScan = (): boolean => reads.every((read) => read.got >= read.startedAfter);
