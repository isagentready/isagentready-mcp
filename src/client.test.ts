import { describe, it, expect, vi, beforeEach, afterEach, onTestFinished } from "vitest";
import { IsAgentReadyClient, IsAgentReadyApiError } from "./client.js";
import reportFixture from "./fixtures/report-2027-01.json" with { type: "json" };
import type { ScanResult } from "./types.js";

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

const jsonResponse = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });

/** Makes the next request wait until the test delivers its answer. */
const holdNextRequest = (): ((response: Response) => void) => {
  let deliver!: (response: Response) => void;
  mockFetch.mockReturnValueOnce(new Promise<Response>((resolve) => { deliver = resolve; }));
  return deliver;
};

const completedScan = {
  id: "abc-123",
  domain: "example.com",
  status: "completed",
  overall_score: 72,
  letter_grade: "B",
  scan_duration_ms: 18500,
  completed_at: "2025-01-15T10:30:00Z",
  categories: [],
};

const pendingScan = {
  id: "def-456",
  domain: "example.com",
  status: "pending",
  message: "Scan is being processed",
};

const enqueuedScan = {
  id: "ghi-789",
  domain: "example.com",
  status: "pending",
  poll_url: "/api/v1/scan/example.com",
  message: "Scan enqueued",
};

describe("IsAgentReadyClient", () => {
  let client: IsAgentReadyClient;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    mockFetch.mockReset();
    client = new IsAgentReadyClient("https://api.test.com", { maxRetries: 0 });
  });

  describe("request building", () => {
    it("sends Content-Type header", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(completedScan));

      await client.getScanResults("example.com");

      const [, init] = mockFetch.mock.calls[0];
      const headers = init.headers as Headers;
      expect(headers.get("Content-Type")).toBe("application/json");
    });

    it("encodes domain in URL path", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(completedScan));

      await client.getScanResults("ex ample.com");

      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain("ex%20ample.com");
    });

    it("strips trailing slash from baseUrl", async () => {
      const c = new IsAgentReadyClient("https://api.test.com/", { maxRetries: 0 });
      mockFetch.mockResolvedValueOnce(jsonResponse(completedScan));

      await c.getScanResults("example.com");

      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain("api.test.com/api/v1");
      expect(url).not.toContain(".com//api");
    });
  });

  describe("getScanReport", () => {
    const unweighted = {
      ...completedScan,
      categories: [{ category: "discovery", weight: 0, checkpoints: [] }],
    } as unknown as ScanResult;
    const report = { ...reportFixture, id: completedScan.id };

    it("gets the report of a scan without category weights, one time", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(report));

      expect(await client.getScanReport(unweighted)).toEqual(report);
      expect(await client.getScanReport(unweighted)).toEqual(report);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch.mock.calls[0][0]).toContain("/api/v2/scans/example.com/report");
    });

    it("does not wait for a rate limit", async () => {
      const retrying = new IsAgentReadyClient("https://isagentready.com", { maxRetries: 3 });
      mockFetch.mockResolvedValueOnce(jsonResponse({ detail: "limited" }, 429));
      expect(await retrying.getScanReport(unweighted)).toBeNull();
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it("sends no request for a scan with category weights", async () => {
      const weighted = {
        ...unweighted,
        categories: [{ category: "discovery", weight: 30, checkpoints: [] }],
      } as unknown as ScanResult;
      expect(await client.getScanReport(weighted)).toBeNull();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("gives null for the report of another scan and for a failed request", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse({ ...report, id: "another-scan" }));
      expect(await client.getScanReport({ ...unweighted, id: "first" })).toBeNull();
      mockFetch.mockResolvedValueOnce(jsonResponse({ detail: "older" }, 409));
      expect(await client.getScanReport({ ...unweighted, id: "second" })).toBeNull();
    });

    it.each([
      ["a checkpoint without a name", { panels: [{ id: "bonus", label: "Bonus", checkpoints: [{}] }] }],
      ["a blocker without a text", { access_gate: { ...report.access_gate, blocker: { message: null } } }],
      ["no outcome", { outcome: undefined }],
      ["a scored category without a percentage", { categories: [{ ...report.categories[0], percentage: null }] }],
      ["a scored category without points", { categories: [{ ...report.categories[0], score: null }] }],
    ])("gives null for a report with %s, and asks again the next time", async (_name, part) => {
      mockFetch.mockResolvedValueOnce(jsonResponse({ ...report, ...part }));
      expect(await client.getScanReport(unweighted)).toBeNull();
      mockFetch.mockResolvedValueOnce(jsonResponse(report));
      expect(await client.getScanReport(unweighted)).toEqual(report);
    });

    it("stops a request whose body does not end", async () => {
      const timeout = new AbortController();
      const limit = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
      mockFetch.mockImplementationOnce((_url: string, init: RequestInit) => {
        const body = new ReadableStream({
          start: (controller) => {
            init.signal?.addEventListener("abort", () => controller.error(new Error("aborted")));
          },
        });
        return Promise.resolve(new Response(body, { status: 429 }));
      });

      const pending = client.getScanReport(unweighted);
      timeout.abort();

      expect(await pending).toBeNull();
      expect(limit).toHaveBeenCalledWith(10_000);
    });
  });

  describe("getScanResults", () => {
    it("returns completed scan results", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(completedScan));

      const result = await client.getScanResults("example.com");

      expect(result).toEqual(completedScan);
      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain("/api/v1/scan/example.com");
    });

    it("returns pending scan", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(pendingScan));

      const result = await client.getScanResults("example.com");

      expect(result.status).toBe("pending");
    });

    it("caches results", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(completedScan));

      await client.getScanResults("example.com");
      const result = await client.getScanResults("example.com");

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(result).toEqual(completedScan);
    });

    it("asks again for a scan that was not ready", async () => {
      mockFetch
        .mockResolvedValueOnce(jsonResponse(pendingScan))
        .mockResolvedValueOnce(jsonResponse(completedScan));

      expect((await client.getScanResults("example.com")).status).toBe("pending");
      expect((await client.getScanResults("example.com")).status).toBe("completed");
    });

    it("throws on 404", async () => {
      mockFetch.mockResolvedValueOnce(
        jsonResponse({ error: "No scan found" }, 404),
      );

      await expect(client.getScanResults("unknown.com")).rejects.toThrow(IsAgentReadyApiError);
    });
  });

  describe("createScan", () => {
    it("sends POST with url in body", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(enqueuedScan, 202));

      await client.createScan("https://example.com");

      const [url, init] = mockFetch.mock.calls[0];
      expect(url).toContain("/api/v1/scan");
      expect(init.method).toBe("POST");
      expect(JSON.parse(init.body as string)).toEqual({ url: "https://example.com" });
    });

    it("returns enqueued scan", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(enqueuedScan, 202));

      const result = await client.createScan("https://example.com");

      expect(result.status).toBe("pending");
      expect(result.domain).toBe("example.com");
    });

    it("returns cached result when cooldown", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(completedScan));

      const result = await client.createScan("https://example.com");

      expect(result.status).toBe("completed");
    });

    it("invalidates scan and rankings cache", async () => {
      // Prime cache
      mockFetch.mockResolvedValueOnce(jsonResponse(completedScan));
      await client.getScanResults("example.com");

      // createScan should invalidate
      mockFetch.mockResolvedValueOnce(jsonResponse(enqueuedScan, 202));
      await client.createScan("https://example.com");

      // Next getScanResults should fetch again
      mockFetch.mockResolvedValueOnce(jsonResponse(completedScan));
      await client.getScanResults("example.com");

      expect(mockFetch).toHaveBeenCalledTimes(3);
    });

    it("asks the API for the scan while the new scan starts", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(completedScan));
      await client.getScanResults("example.com");
      const deliverNewScan = holdNextRequest();
      const newScan = client.createScan("https://example.com");

      mockFetch.mockResolvedValueOnce(jsonResponse(pendingScan));
      expect((await client.getScanResults("example.com")).id).toBe(pendingScan.id);
      deliverNewScan(jsonResponse(enqueuedScan, 202));
      await newScan;
    });

    it("does not cache an older scan that arrives after the new scan starts", async () => {
      const deliverOlderScan = holdNextRequest();
      const olderRead = client.getScanResults("example.com");
      mockFetch.mockResolvedValueOnce(jsonResponse(enqueuedScan, 202));
      await client.createScan("https://example.com");
      deliverOlderScan(jsonResponse(completedScan));
      await olderRead;

      mockFetch.mockResolvedValueOnce(jsonResponse({ ...completedScan, id: enqueuedScan.id }));
      expect((await client.getScanResults("example.com")).id).toBe(enqueuedScan.id);
    });

    it("does not cache an older scan that arrives while the new scan starts", async () => {
      const deliverNewScan = holdNextRequest();
      const newScan = client.createScan("https://example.com");
      mockFetch.mockResolvedValueOnce(jsonResponse(completedScan));
      await client.getScanResults("example.com");
      deliverNewScan(jsonResponse(enqueuedScan, 202));
      await newScan;

      mockFetch.mockResolvedValueOnce(jsonResponse({ ...completedScan, id: enqueuedScan.id }));
      expect((await client.getScanResults("example.com")).id).toBe(enqueuedScan.id);
    });

    it("does not cache an older scan when the answer to the new scan is lost", async () => {
      const deliverNewScan = holdNextRequest();
      const newScan = client.createScan("https://example.com");
      mockFetch.mockResolvedValueOnce(jsonResponse(completedScan));
      await client.getScanResults("example.com");
      deliverNewScan(jsonResponse({ error: "Bad gateway" }, 502));
      await expect(newScan).rejects.toThrow(IsAgentReadyApiError);

      mockFetch.mockResolvedValueOnce(jsonResponse(pendingScan));
      expect((await client.getScanResults("example.com")).id).toBe(pendingScan.id);
    });

    it("throws on 422 invalid URL", async () => {
      mockFetch.mockResolvedValueOnce(
        jsonResponse({ error: "Invalid URL" }, 422),
      );

      await expect(client.createScan("not-a-url")).rejects.toThrow(IsAgentReadyApiError);
    });
  });

  describe("getRankings", () => {
    const rankingsResponse = {
      entries: [completedScan],
      total: 1,
      page: 1,
      per_page: 25,
      total_pages: 1,
    };

    it("fetches rankings with default params", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(rankingsResponse));

      const result = await client.getRankings();

      expect(result.entries).toHaveLength(1);
      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain("/api/v1/rankings");
    });

    it("builds query params correctly", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(rankingsResponse));

      await client.getRankings({
        page: 2,
        per_page: 10,
        grade_range: "high",
        search: "example",
        sort: "score_asc",
      });

      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain("page=2");
      expect(url).toContain("per_page=10");
      expect(url).toContain("grade_range=high");
      expect(url).toContain("search=example");
      expect(url).toContain("sort=score_asc");
    });

    it("caches rankings", async () => {
      mockFetch.mockResolvedValueOnce(jsonResponse(rankingsResponse));

      await client.getRankings({ page: 1 });
      await client.getRankings({ page: 1 });

      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["scan_website", () => client.createScan("https://example.com")],
      ["get_scan_results", () => client.getScanResults("example.com")],
    ])("asks again after a scan completes that %s showed as pending", async (_tool, showPending) => {
      const newScan = { ...completedScan, id: "new-scan" };
      mockFetch
        .mockResolvedValueOnce(jsonResponse({ ...enqueuedScan, id: newScan.id }, 202))
        .mockResolvedValueOnce(jsonResponse(rankingsResponse))
        .mockResolvedValueOnce(jsonResponse(newScan))
        .mockResolvedValueOnce(jsonResponse({ ...rankingsResponse, entries: [newScan] }));

      await showPending();
      await client.getRankings();
      await client.getScanResults("example.com");

      expect((await client.getRankings()).entries).toEqual([newScan]);
      expect(await client.getScanResults("example.com")).toEqual(newScan);
      expect(mockFetch).toHaveBeenCalledTimes(4);
    });

    it("does not cache older rankings that arrive after the scan completes", async () => {
      const newScan = { ...completedScan, id: enqueuedScan.id };
      mockFetch.mockResolvedValueOnce(jsonResponse(enqueuedScan, 202));
      await client.createScan("https://example.com");
      const deliverOlderRankings = holdNextRequest();
      const olderRead = client.getRankings();
      mockFetch.mockResolvedValueOnce(jsonResponse(newScan));
      await client.getScanResults("example.com");
      deliverOlderRankings(jsonResponse(rankingsResponse));
      await olderRead;

      mockFetch.mockResolvedValueOnce(jsonResponse({ ...rankingsResponse, entries: [newScan] }));
      expect((await client.getRankings()).entries).toEqual([newScan]);
    });

    it("asks again when an older scan of the same domain arrives after the new scan starts", async () => {
      const newScan = { ...completedScan, id: enqueuedScan.id };
      const deliverOlderScan = holdNextRequest();
      const olderRead = client.getScanResults("example.com");
      mockFetch.mockResolvedValueOnce(jsonResponse(enqueuedScan, 202));
      await client.createScan("https://example.com");
      deliverOlderScan(jsonResponse(completedScan));
      await olderRead;

      mockFetch
        .mockResolvedValueOnce(jsonResponse(rankingsResponse))
        .mockResolvedValueOnce(jsonResponse(newScan))
        .mockResolvedValueOnce(jsonResponse({ ...rankingsResponse, entries: [newScan] }));
      await client.getRankings();
      await client.getScanResults("example.com");
      expect((await client.getRankings()).entries).toEqual([newScan]);
    });

    it("keeps the cached rankings for a scan that was already complete", async () => {
      mockFetch
        .mockResolvedValueOnce(jsonResponse(rankingsResponse))
        .mockResolvedValueOnce(jsonResponse(completedScan));

      await client.getRankings();
      await client.getScanResults("example.com");

      expect(await client.getRankings()).toEqual(rankingsResponse);
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it("uses different cache keys for different params", async () => {
      mockFetch
        .mockResolvedValueOnce(jsonResponse(rankingsResponse))
        .mockResolvedValueOnce(jsonResponse({ ...rankingsResponse, page: 2 }));

      await client.getRankings({ page: 1 });
      await client.getRankings({ page: 2 });

      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });

  describe("error handling", () => {
    it("wraps HTTP errors in IsAgentReadyApiError", async () => {
      mockFetch.mockResolvedValueOnce(
        jsonResponse({ error: "Server error" }, 500),
      );

      try {
        await client.getScanResults("example.com");
        expect.unreachable("should throw");
      } catch (error) {
        expect(error).toBeInstanceOf(IsAgentReadyApiError);
        const apiError = error as IsAgentReadyApiError;
        expect(apiError.status).toBe(500);
        expect(apiError.message).toBe("Server error");
      }
    });

    it("handles non-JSON error responses", async () => {
      mockFetch.mockResolvedValueOnce(
        new Response("Internal Server Error", { status: 500 }),
      );

      try {
        await client.getScanResults("example.com");
        expect.unreachable("should throw");
      } catch (error) {
        expect(error).toBeInstanceOf(IsAgentReadyApiError);
        expect((error as IsAgentReadyApiError).status).toBe(500);
      }
    });
  });

  describe("retry logic", () => {
    it("retries on 429 with Retry-After header", async () => {
      const retryClient = new IsAgentReadyClient("https://api.test.com", { maxRetries: 1 });

      mockFetch
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ error: "Rate limited" }), {
            status: 429,
            headers: { "retry-after": "0", "content-type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(jsonResponse(completedScan));

      const result = await retryClient.getScanResults("example.com");

      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(result).toEqual(completedScan);
    });

    it.each([
      [undefined, [0, 1_000, 3_000, 7_000]],
      ["15", [0, 15_000, 30_000, 45_000]],
      ["20", [0, 20_000, 40_000]],
      ["46", [0]],
      ["3600", [0]],
      ["-1", [0, 1_000, 3_000, 7_000]],
      ["Fri, 01 Jan 2027 00:00:00 GMT", [0, 1_000, 3_000, 7_000]],
    ])("with Retry-After %s, sends the requests at %j ms and gives the error at once after them", async (retryAfter, expected) => {
      vi.useFakeTimers();
      onTestFinished(() => { vi.useRealTimers(); });
      const retryClient = new IsAgentReadyClient("https://api.test.com", { maxRetries: 3 });
      const start = Date.now();
      const requestTimes: number[] = [];
      mockFetch.mockImplementation(() => {
        requestTimes.push(Date.now() - start);
        const headers = retryAfter === undefined ? {} : { "retry-after": retryAfter };
        return Promise.resolve(new Response(JSON.stringify({ error: "Rate limited" }), { status: 429, headers }));
      });
      let outcome: unknown = "waiting";
      retryClient.getScanResults("example.com").catch((error: unknown) => {
        outcome = { error, at: Date.now() - start };
      });

      await vi.advanceTimersByTimeAsync(45_000);

      expect(requestTimes).toEqual(expected);
      expect(outcome).toMatchObject({ error: { status: 429, message: "Rate limited" }, at: expected.at(-1) });
    });

    it("throws after exhausting retries on 429", async () => {
      const retryClient = new IsAgentReadyClient("https://api.test.com", { maxRetries: 1 });

      mockFetch
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ error: "Rate limited" }), {
            status: 429,
            headers: { "retry-after": "0", "content-type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ error: "Rate limited" }), {
            status: 429,
            headers: { "retry-after": "0", "content-type": "application/json" },
          }),
        );

      await expect(retryClient.getScanResults("example.com")).rejects.toThrow(IsAgentReadyApiError);
    });
  });
});
