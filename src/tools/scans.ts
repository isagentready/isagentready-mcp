import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import type { IsAgentReadyClient } from "../client.js";
import { formatScanResult, headlineOf } from "../format.js";
import type { ScanResult } from "../types.js";
import { toTextResult, toErrorResult } from "../tool-result.js";

const isScanCompleted = (result: { status: string }): result is ScanResult =>
  result.status === "completed" || result.status === "failed";

/** The text and the structured content of a finished scan, with its headline categories. */
const describeScan = async (client: IsAgentReadyClient, scan: ScanResult) => {
  const report = await client.getScanReport(scan);
  return {
    text: formatScanResult(scan, report),
    data: { ...scan, ...(report ? { headline: headlineOf(report) } : {}) },
  };
};

export const registerScanTools = (server: McpServer, client: IsAgentReadyClient): void => {
  server.registerTool(
    "scan_website",
    {
      title: "Scan Website for AI Agent Readiness",
      description:
        "Trigger a new scan of a website for AI agent readiness. The scan runs asynchronously and typically takes 15-30 seconds. If a recent scan exists (within 1 hour), returns cached results. Use get_scan_results to poll for completed results.",
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
      inputSchema: z.object({
        url: z
          .string()
          .min(1)
          .describe("The full URL to scan (must be http:// or https://)"),
      }),
    },
    async ({ url }) => {
      try {
        const result = await client.createScan(url);

        if (isScanCompleted(result)) {
          const { text, data } = await describeScan(client, result);
          return toTextResult(`Recent scan found (cached):\n\n${text}`, { type: "cached_result", ...data });
        }

        return toTextResult(
          [
            `Scan enqueued for ${result.domain}`,
            `Status: ${result.status}`,
            `ID: ${result.id}`,
            "message" in result ? `Message: ${result.message}` : "",
            "",
            `Poll with get_scan_results for domain "${result.domain}" to check when results are ready.`,
          ]
            .filter(Boolean)
            .join("\n"),
          { type: "enqueued", id: result.id, domain: result.domain, status: result.status },
        );
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );

  server.registerTool(
    "get_scan_results",
    {
      title: "Get Scan Results",
      description:
        "Get the latest scan results for a domain, including overall score, letter grade, per-category breakdowns, and individual checkpoint results with actionable recommendations. Returns a pending status if the scan is still in progress.",
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
      inputSchema: z.object({
        domain: z
          .string()
          .min(1)
          .describe("The domain to get scan results for (e.g., example.com)"),
      }),
    },
    async ({ domain }) => {
      try {
        const result = await client.getScanResults(domain);

        if (!isScanCompleted(result)) {
          const message = "message" in result ? String(result.message) : "";
          return toTextResult(
            [
              `Scan for ${result.domain} is ${result.status}.`,
              message,
              "",
              "Poll again in a few seconds to check for completion.",
            ]
              .filter(Boolean)
              .join("\n"),
            { type: "pending", id: result.id, domain: result.domain, status: result.status },
          );
        }

        const { text, data } = await describeScan(client, result);
        return toTextResult(text, { type: "completed", ...data });
      } catch (error) {
        return toErrorResult(error);
      }
    },
  );
};
