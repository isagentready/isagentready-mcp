import { TtlCache } from "./cache.js";
import { isScanReport } from "./report.js";
import type { ScanReport, ScanResult, ScanPending, ScanEnqueued, RankingsResponse } from "./types.js";

export class IsAgentReadyApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** The tools work without the report, so they do not wait long for it. */
const REPORT_TIMEOUT_MS = 10_000;

/** The limit for all waits of one request. The MCP TypeScript SDK stops a tool call after 60 seconds by default. */
const MAX_RETRY_WAIT_MS = 45_000;

interface RequestOptions<T> {
  body?: Record<string, unknown>;
  cacheKey?: string;
  maxRetries?: number;
  /** The limit for the full answer, with its body. */
  timeoutMs?: number;
  /** An answer that is not valid gives an error. */
  isValid?: (data: unknown) => boolean;
  /** An answer that can change soon does not go into the cache. */
  isFinal?: (data: T) => boolean;
}

interface ClientOptions {
  maxRetries?: number;
  cacheTtlMs?: number;
}

const isFinished = (scan: { status: string }): boolean =>
  scan.status === "completed" || scan.status === "failed";

export class IsAgentReadyClient {
  private readonly baseUrl: string;
  private readonly cache: TtlCache;
  private readonly maxRetries: number;
  /** `dropCached` increases it. The answer to a request from before that is too old for the cache. */
  private cacheVersion = 0;
  /** The ids of the scans that were pending or running in the last answer. */
  private readonly openScans = new Set<string>();

  constructor(baseUrl = "https://isagentready.com", options: ClientOptions = {}) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.cache = new TtlCache(options.cacheTtlMs ?? 120_000);
    this.maxRetries = options.maxRetries ?? 3;
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    { body, cacheKey, maxRetries = this.maxRetries, timeoutMs, isValid, isFinal }: RequestOptions<T> = {},
  ): Promise<T> {
    if (cacheKey) {
      const cached = this.cache.get<T>(cacheKey);
      if (cached !== undefined) return cached;
    }
    const { cacheVersion } = this;

    let waitedMs = 0;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const url = `${this.baseUrl}${path}`;
      const headers = new Headers({ "Content-Type": "application/json" });

      const init: RequestInit = { method, headers };
      if (body) {
        init.body = JSON.stringify(body);
      }
      if (timeoutMs !== undefined) init.signal = AbortSignal.timeout(timeoutMs);

      const response = await fetch(url, init);

      if (response.status === 429 && attempt < maxRetries) {
        const retryAfter = parseInt(response.headers.get("retry-after") ?? "", 10);
        const delayMs = (retryAfter >= 0 ? retryAfter : 2 ** attempt) * 1000;
        waitedMs += delayMs;
        if (waitedMs <= MAX_RETRY_WAIT_MS) {
          await sleep(delayMs);
          continue;
        }
      }

      if (!response.ok) {
        const errorBody = await response.json().catch(() => null);
        throw new IsAgentReadyApiError(
          (errorBody as { error?: string } | null)?.error ?? `HTTP ${response.status}`,
          response.status,
          errorBody,
        );
      }

      const data = (await response.json()) as T;
      if (isValid && !isValid(data)) throw new Error("Unexpected API response");

      if (cacheKey && cacheVersion === this.cacheVersion && (isFinal?.(data) ?? true)) {
        this.cache.set(cacheKey, data);
      }

      return data;
    }

    throw new Error("Request failed after retries");
  }

  async getScanResults(domain: string): Promise<ScanResult | ScanPending> {
    const encoded = encodeURIComponent(domain);
    const scan = await this.request<ScanResult | ScanPending>(
      "GET",
      `/api/v1/scan/${encoded}`,
      { cacheKey: `scan:${domain}`, isFinal: isFinished },
    );
    this.trackScan(scan);
    return scan;
  }

  /**
   * Gets the headline categories of a scan whose own categories have no weight
   * (methodology 2027-01). The tools work without them, so a failed or slow
   * request gives null, and a rate limit causes no wait.
   */
  async getScanReport(scan: ScanResult): Promise<ScanReport | null> {
    const weighted = (scan.categories ?? []).some((category) => category.weight > 0);
    if (scan.status !== "completed" || weighted) return null;
    try {
      return await this.request<ScanReport>(
        "GET",
        `/api/v2/scans/${encodeURIComponent(scan.domain)}/report`,
        {
          cacheKey: `scan:report:${scan.id}`,
          maxRetries: 0,
          timeoutMs: REPORT_TIMEOUT_MS,
          isValid: (data) => isScanReport(data) && data.id === scan.id,
        },
      );
    } catch {
      return null;
    }
  }

  async createScan(url: string): Promise<ScanEnqueued | ScanResult> {
    this.dropCached("scan:", "rankings:");
    try {
      const scan = await this.request<ScanEnqueued | ScanResult>("POST", "/api/v1/scan", { body: { url } });
      this.trackScan(scan);
      return scan;
    } finally {
      // The API can answer another request before it starts the scan.
      this.dropCached("scan:", "rankings:");
    }
  }

  async getRankings(params: {
    page?: number;
    per_page?: number;
    grade_range?: "high" | "mid" | "low";
    search?: string;
    sort?: "score_desc" | "score_asc" | "domain" | "newest";
  } = {}): Promise<RankingsResponse> {
    const searchParams = new URLSearchParams();
    if (params.page !== undefined) searchParams.set("page", String(params.page));
    if (params.per_page !== undefined) searchParams.set("per_page", String(params.per_page));
    if (params.grade_range) searchParams.set("grade_range", params.grade_range);
    if (params.search) searchParams.set("search", params.search);
    if (params.sort) searchParams.set("sort", params.sort);

    const query = searchParams.toString();
    const path = `/api/v1/rankings${query ? `?${query}` : ""}`;
    const cacheKey = `rankings:${query}`;

    return this.request<RankingsResponse>("GET", path, { cacheKey });
  }

  /** The rankings change when an open scan finishes. */
  private trackScan(scan: { id: string; status: string }): void {
    if (!isFinished(scan)) this.openScans.add(scan.id);
    else if (this.openScans.delete(scan.id)) this.dropCached("rankings:");
  }

  private dropCached(...prefixes: string[]): void {
    this.cacheVersion += 1;
    for (const prefix of prefixes) this.cache.invalidate(prefix);
  }
}
