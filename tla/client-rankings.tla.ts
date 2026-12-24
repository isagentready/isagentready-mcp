/**
 * Model of the rankings cache during a scan: `createScan`, `getScanResults` and `getRankings`
 * in `src/client.ts`. The client and its cache are the real code.
 * The model owns the network and the scan service.
 *
 * Run: npx tla tla/client-rankings.tla.ts -noTE -continue
 *
 * Bounds: 1 domain, 1 call of `createScan`, 2 calls of `getScanResults`, 2 calls of `getRankings`.
 * Calls of different tools can overlap. The 2 calls of one tool do not overlap: a large run can remove this limit.
 * Assumptions:
 * - Scan 1 is complete and older than 1 hour, so the POST starts scan 2.
 * - The rankings of the service show a scan as soon as it is complete.
 * - The service can answer open requests in each order. The network can deliver answers in each order.
 * - All steps occur in one cache lifetime (120 s by default).
 */
import { IsAgentReadyClient } from "../src/client.ts";

type Kind = "start" | "scan" | "rankings";
type Status = "completed" | "pending";
type Index = 0 | 1 | 2 | 3 | 4;

interface Request {
  kind: Kind;
  /** `open`: the service did not read it. `answered`: the answer is on the network. `delivered`: the client has it. */
  state: "open" | "answered" | "delivered";
  /** The scan in the answer on the network. It is 0 at all other times, so that equal states stay equal. */
  scan: number;
  status: Status;
}

const DOMAIN = "example.com";

Date.now = () => 0;

// tla-ts has no `URLSearchParams`. `getRankings` without parameters only needs an empty query.
(globalThis as unknown as { URLSearchParams: unknown }).URLSearchParams = class {
  toString(): string {
    return "";
  }
};

/** The scan service: the newest scan of the domain. */
let service: { scan: number; status: Status } = { scan: 1, status: "completed" };

let requests: Request[] = [];

/** One function for each request. It gives the answer to the client. */
const deliverers: Array<(response: unknown) => void> = [];

const kindOf = (method: string, url: string): Kind => {
  if (method === "POST") return "start";
  return url.includes("/rankings") ? "rankings" : "scan";
};

globalThis.fetch = ((url: string, init: { method: string }) =>
  new Promise((resolve) => {
    requests.push({ kind: kindOf(init.method, url), state: "open", scan: 0, status: "pending" });
    deliverers.push(resolve);
  })) as never;

const client = new IsAgentReadyClient("https://api.test", { maxRetries: 0 });

const scanBody = (scan: number, status: Status): Record<string, unknown> =>
  status === "completed"
    ? { id: String(scan), domain: DOMAIN, status, categories: [] }
    : { id: String(scan), domain: DOMAIN, status, message: "Scan is being processed" };

/** How many calls of each tool started. */
let started = { scans: 0, reads: 0, rankings: 0 };

/** The tools with a call in progress. */
let busy = { reads: false, rankings: false };

/** The scan that a tool showed as pending. It is 0 before that. */
let open = 0;

/** The newest scan that `get_scan_results` showed as complete after a tool showed it as pending. */
let shown = 0;

/** The finished rankings reads: `shown` at the start of the read, and the scan in the rankings entry. */
let rankings: Array<{ startedAfter: number; got: number }> = [];

/** A `scan_website` call. */
export const scanWebsite = async (): Promise<void> => {
  if (started.scans >= 1) return;
  started = { ...started, scans: started.scans + 1 };
  const result = await client.createScan(`https://${DOMAIN}`);
  if (result.status === "pending") open = Number(result.id);
};

/** A `get_scan_results` call. */
export const getScanResults = async (): Promise<void> => {
  if (started.reads >= 2 || busy.reads) return;
  started = { ...started, reads: started.reads + 1 };
  busy = { ...busy, reads: true };
  const result = await client.getScanResults(DOMAIN);
  busy = { ...busy, reads: false };
  if (result.status === "pending") open = Number(result.id);
  else if (Number(result.id) === open) shown = open;
};

/** A `get_rankings` call. */
export const getRankings = async (): Promise<void> => {
  if (started.rankings >= 2 || busy.rankings) return;
  started = { ...started, rankings: started.rankings + 1 };
  busy = { ...busy, rankings: true };
  const startedAfter = shown;
  const result = await client.getRankings();
  busy = { ...busy, rankings: false };
  rankings.push({ startedAfter, got: Number(result.entries[0]?.id) });
};

/** The service reads one open request and makes the answer from its state at that moment. */
export const serviceAnswers = (index: Index): void => {
  const request = requests[index];
  if (request === undefined || request.state !== "open") return;
  if (request.kind === "start" && service.status === "completed") {
    service = { scan: service.scan + 1, status: "pending" };
  }
  const ranked = service.status === "completed" ? service.scan : service.scan - 1;
  requests[index] =
    request.kind === "rankings"
      ? { ...request, state: "answered", scan: ranked, status: "completed" }
      : { ...request, state: "answered", scan: service.scan, status: service.status };
};

/** The network gives one answer to the client. */
export const networkDelivers = (index: Index): void => {
  const request = requests[index];
  if (request === undefined || request.state !== "answered") return;
  requests[index] = { kind: request.kind, state: "delivered", scan: 0, status: "pending" };
  const scan = scanBody(request.scan, request.status);
  const body =
    request.kind === "rankings" ? { entries: [scan], total: 1, page: 1, per_page: 25, total_pages: 1 } : scan;
  deliverers[index]?.({ status: 200, ok: true, headers: { get: () => null }, json: async () => body });
};

/** The scanner completes the scan that is in progress. */
export const serviceCompletesScan = (): void => {
  if (service.status !== "pending") return;
  service = { ...service, status: "completed" };
};

/**
 * After `get_scan_results` shows a complete scan that a tool showed as pending before,
 * `get_rankings` does not show an older scan of that domain.
 */
export const rankingsShowTheScanThatTheUserSaw = (): boolean =>
  rankings.every((read) => read.got >= read.startedAfter);
