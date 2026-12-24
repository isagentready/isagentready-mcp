/**
 * Model of the tool `get_rankings`: `src/tools/rankings.ts` with `getRankings` in `src/client.ts`.
 * Both are the real code. The model owns the API, and the MCP server: it only keeps the handler.
 *
 * Run: npx tla tla/ranking-tool.tla.ts -noTE -continue
 *
 * Bounds: 2 calls, 2 pages of 2 sites, with and without a search text, 3 answers of the API.
 * tla-ts has no `URLSearchParams`, so the model gives a stub with the same encoding of names and values.
 */
import { IsAgentReadyClient } from "../src/client.ts";
import { registerRankingTools } from "../src/tools/rankings.ts";

type Answer = "sites" | "no-sites" | "server-error";
type Search = "none" | "shop";

interface ToolResult {
  content: Array<{ type: string; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

const PER_PAGE = 2;

/** The answer of the API to each request. The search starts from each value. */
let answer: Answer;

Date.now = () => 0;

(globalThis as unknown as { URLSearchParams: unknown }).URLSearchParams = class {
  private pairs: string[] = [];
  set(name: string, value: string): void {
    this.pairs.push(`${encodeURIComponent(name)}=${encodeURIComponent(value)}`);
  }
  toString(): string {
    return this.pairs.join("&");
  }
};

const siteOf = (domain: string): Record<string, unknown> => ({
  id: domain,
  domain,
  status: "completed",
  overall_score: 72,
  letter_grade: "B",
  scan_duration_ms: 18_500,
  completed_at: "2027-01-05T10:00:00Z",
  categories: [],
});

/** The site names hold the page and the search text, so an answer shows which request it belongs to. */
const domainOf = (page: number, search: string, place: number): string => `p${page}-${search}-${place}.com`;

globalThis.fetch = (async (url: string) => {
  const page = url.includes("?page=2") ? 2 : 1;
  const search = url.includes("search=shop") ? "shop" : "none";
  const isError = answer === "server-error";
  const entries = answer === "sites" ? [1, 2].map((place) => siteOf(domainOf(page, search, place))) : [];
  const body = isError
    ? { error: "The API refused the request" }
    : { entries, total: 2 * entries.length, page, per_page: PER_PAGE, total_pages: answer === "sites" ? 2 : 1 };
  return { status: isError ? 500 : 200, ok: !isError, headers: { get: () => null }, json: async () => body };
}) as never;

/** The part of the MCP server that `registerRankingTools` uses. */
const handlers = new Map<string, (input: Record<string, unknown>) => Promise<ToolResult>>();
registerRankingTools(
  {
    registerTool: (name: string, _config: unknown, handler: (input: Record<string, unknown>) => Promise<ToolResult>) => {
      handlers.set(name, handler);
    },
  } as never,
  new IsAgentReadyClient("https://api.test", { maxRetries: 0 }),
);

/** The finished calls. `lines` holds the text after the title. */
let calls: Array<{ page: number; search: Search; isError: boolean; lines: string }> = [];

/** An MCP client calls `get_rankings`. */
export const getRankings = async (page: 1 | 2, search: Search): Promise<void> => {
  if (calls.length >= 2) return;
  const result = await handlers.get("get_rankings")?.({
    page,
    per_page: PER_PAGE,
    sort: "score_desc",
    ...(search === "none" ? {} : { search }),
  });
  const text = result?.content[0]?.text ?? "";
  calls.push({ page, search, isError: result?.isError === true, lines: text.split("\n").slice(1).join("\n") });
};

/** The list is the list of the page and the search text of the call, also when the answer comes from the cache. */
export const listBelongsToTheCall = (): boolean =>
  answer !== "sites" || calls.every(({ page, search, lines }) => lines.includes(`. ${domainOf(page, search, 1)} `));

/** The numbers continue on the next page: page 1 has 1 and 2, and page 2 has 3 and 4. */
export const numbersContinueOnTheNextPage = (): boolean =>
  answer !== "sites" ||
  calls.every(({ page, search, lines }) =>
    [1, 2].every((place) => lines.includes(`\n${(page - 1) * PER_PAGE + place}. ${domainOf(page, search, place)} `)),
  );

/** The text says that there are no results for an empty list, and only then. */
export const emptyListSaysSo = (): boolean =>
  calls.every(({ lines }) => lines.includes("No results found.") === (answer === "no-sites"));

export const errorFlagFollowsTheAnswer = (): boolean =>
  calls.every(({ isError }) => isError === (answer === "server-error"));
