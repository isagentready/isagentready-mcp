/**
 * Model of the tools `scan_website` and `get_scan_results`: `src/tools/scans.ts` with
 * `src/client.ts`, `src/format.ts` and `src/tool-result.ts`. All of them are the real code.
 * The model owns the API, and the MCP server: it only keeps the handler of each tool.
 *
 * Run: npx tla tla/scan-tools.tla.ts -noTE -continue
 *
 * Bounds: 9 answers of the API, 2 tools, 1 call. A 429 answer has no retry (`maxRetries` is 0).
 * Assumptions:
 * - The scan has category weights, so the tool asks for no report. `scan-report.tla.ts` has the report.
 * - The API gives 404 for a scan that failed. So no answer has the status `failed`.
 */
import { IsAgentReadyClient } from "../src/client.ts";
import { registerScanTools } from "../src/tools/scans.ts";

type Answer =
  | "completed"
  | "pending"
  | "running"
  | "http-400"
  | "http-404"
  | "http-429"
  | "http-500"
  | "network-error"
  | "not-json";
type Tool = "scan_website" | "get_scan_results";

interface ToolResult {
  content: Array<{ type: string; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

/** The answer of the API to each request. The search starts from each value. */
let answer: Answer;

Date.now = () => 0;

const scan = {
  id: "scan-1",
  domain: "example.com",
  overall_score: 72,
  letter_grade: "B",
  scan_duration_ms: 18_500,
  completed_at: "2027-01-05T10:00:00Z",
  categories: [{ category: "discovery", label: "Discovery", score: 15, max_score: 20, weight: 30, checkpoints: [] }],
};

const statusOf = (): number => (answer.startsWith("http-") ? Number(answer.slice("http-".length)) : 200);

const bodyOf = (): unknown => {
  if (answer === "not-json") throw new SyntaxError("Unexpected token '<'");
  if (answer === "completed") return { ...scan, status: answer };
  if (answer === "pending" || answer === "running") {
    return { id: "scan-1", domain: "example.com", status: answer, message: "Scan is being processed" };
  }
  return { error: "The API refused the request" };
};

globalThis.fetch = (async () => {
  if (answer === "network-error") throw new TypeError("fetch failed");
  const status = statusOf();
  return { status, ok: status === 200, headers: { get: () => null }, json: async () => bodyOf() };
}) as never;

/** The part of the MCP server that `registerScanTools` uses. */
const handlers = new Map<string, (input: Record<string, string>) => Promise<ToolResult>>();
registerScanTools(
  {
    registerTool: (name: string, _config: unknown, handler: (input: Record<string, string>) => Promise<ToolResult>) => {
      handlers.set(name, handler);
    },
  } as never,
  new IsAgentReadyClient("https://api.test", { maxRetries: 0 }),
);

/** The finished call. `type` is the `type` field of the structured content. */
let result: { tool: string; isError: boolean; type: string; status: string; text: string } | null = null;

/** An MCP client calls a tool. */
export const callTool = async (tool: Tool): Promise<void> => {
  if (result !== null) return;
  try {
    const input: Record<string, string> =
      tool === "scan_website" ? { url: "https://example.com" } : { domain: "example.com" };
    const given = await handlers.get(tool)?.(input);
    result = {
      tool,
      isError: given?.isError === true,
      type: String(given?.structuredContent?.type ?? "none"),
      status: String(given?.structuredContent?.status ?? "none"),
      text: given?.content[0]?.text ?? "",
    };
  } catch (error) {
    result = { tool, isError: true, type: "threw", status: "none", text: String(error) };
  }
};

const isScan = (): boolean => answer === "completed" || answer === "pending" || answer === "running";

/** A handler gives a tool result for each answer. It never throws. */
export const handlerNeverThrows = (): boolean => result === null || result.type !== "threw";

/** The result is an error if the API gave no scan, and only then. */
export const errorFlagFollowsTheAnswer = (): boolean => result === null || result.isError === !isScan();

/** The structured content has the status that the API gave. */
export const statusIsTheStatusOfTheApi = (): boolean =>
  result === null || result.status === (isScan() ? answer : "none");

/** A scan in progress is not shown as a finished scan. */
export const scanInProgressIsNotShownAsFinished = (): boolean =>
  result === null ||
  !(answer === "pending" || answer === "running") ||
  (result.type === (result.tool === "scan_website" ? "enqueued" : "pending") && !result.text.includes("Grade:"));

/** An error of the API has its status, and tells the caller what to do next. */
export const apiErrorSaysWhatToDo = (): boolean =>
  result === null ||
  !answer.startsWith("http-") ||
  (result.text.includes(`Status: ${statusOf()}`) && result.text.includes("Recovery: "));

/** The text shows no value that is missing. */
export const textShowsNoMissingValue = (): boolean =>
  result === null || (result.text !== "" && !result.text.includes("undefined") && !result.text.includes("NaN"));
