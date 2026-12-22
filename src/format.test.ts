import { describe, it, expect } from "vitest";
import { formatCheckpoint, formatCategory, formatScanResult, formatScanSummary, headlineOf } from "./format.js";
import reportFixture from "./fixtures/report-2027-01.json" with { type: "json" };
import scanFixture from "./fixtures/scan-2027-01.json" with { type: "json" };
import type { Checkpoint, Category, ScanReport, ScanResult } from "./types.js";

const checkpoint = (overrides: Partial<Checkpoint> = {}): Checkpoint => ({
  id: "1.1",
  name: "robots.txt",
  status: "pass",
  score: 5,
  max_score: 5,
  details: "Found valid robots.txt",
  recommendation: "",
  why: "Tells crawlers what to index",
  ...overrides,
});

const category = (overrides: Partial<Category> = {}): Category => ({
  category: "discovery",
  label: "Discovery",
  score: 15,
  max_score: 20,
  weight: 30,
  checkpoints: [checkpoint()],
  ...overrides,
});

const scanResult = (overrides: Partial<ScanResult> = {}): ScanResult => ({
  id: "abc-123",
  domain: "example.com",
  status: "completed",
  overall_score: 72,
  letter_grade: "B",
  scan_duration_ms: 18500,
  completed_at: "2025-01-15T10:30:00Z",
  categories: [category()],
  ...overrides,
});

describe("formatCheckpoint", () => {
  it("formats a passing checkpoint", () => {
    const result = formatCheckpoint(checkpoint());
    expect(result).toContain("[PASS]");
    expect(result).toContain("1.1");
    expect(result).toContain("robots.txt");
    expect(result).toContain("5/5");
  });

  it("includes details", () => {
    const result = formatCheckpoint(checkpoint({ details: "Found it" }));
    expect(result).toContain("Details: Found it");
  });

  it("includes recommendation for failing checkpoints", () => {
    const result = formatCheckpoint(
      checkpoint({ status: "fail", recommendation: "Add robots.txt" }),
    );
    expect(result).toContain("[FAIL]");
    expect(result).toContain("Recommendation: Add robots.txt");
  });

  it("does not include recommendation for passing checkpoints", () => {
    const result = formatCheckpoint(
      checkpoint({ status: "pass", recommendation: "Already good" }),
    );
    expect(result).not.toContain("Recommendation:");
  });

  it("formats partial and skip statuses", () => {
    expect(formatCheckpoint(checkpoint({ status: "partial" }))).toContain("[PARTIAL]");
    expect(formatCheckpoint(checkpoint({ status: "skip" }))).toContain("[SKIP]");
  });
});

describe("formatCategory", () => {
  it("formats category with score and weight", () => {
    const result = formatCategory(category());
    expect(result).toContain("Discovery");
    expect(result).toContain("15/20");
    expect(result).toContain("75%");
    expect(result).toContain("weight: 30%");
  });

  it("formats checkpoints within category", () => {
    const result = formatCategory(category());
    expect(result).toContain("[PASS]");
    expect(result).toContain("robots.txt");
  });

  it("handles zero max_score", () => {
    const result = formatCategory(category({ score: 0, max_score: 0 }));
    expect(result).toContain("0%");
  });
});

describe("formatScanResult", () => {
  it("formats full scan result", () => {
    const result = formatScanResult(scanResult());
    expect(result).toContain("Domain: example.com");
    expect(result).toContain("Grade: B (72/100)");
    expect(result).toContain("Status: completed");
    expect(result).toContain("18500ms");
    expect(result).toContain("Discovery");
  });

  it("formats A+ grade", () => {
    const result = formatScanResult(scanResult({ letter_grade: "A+", overall_score: 95 }));
    expect(result).toContain("Grade: A+ (95/100)");
  });

  it("handles missing categories", () => {
    const result = formatScanResult(scanResult({ categories: [] }));
    expect(result).toContain("Domain: example.com");
  });

  it("filters empty lines when optional fields are missing", () => {
    const result = formatScanResult(scanResult({ scan_duration_ms: 0, completed_at: "" }));
    expect(result).not.toContain("\n\n\n");
  });
});

describe("a scan under methodology 2027-01", () => {
  const scan = scanFixture as unknown as ScanResult;
  const report = reportFixture as unknown as ScanReport;

  it("shows the headline categories with their weights", () => {
    const result = formatScanResult(scan, report);
    expect(result).toContain("Grade: D (52/100)");
    expect(result).toContain("Access and discovery: 55/65 (85%, weight: 35%)");
    expect(result).toContain("Interaction: not applicable");
    expect(result).not.toContain("weight: 0%");
  });

  it("keeps the checkpoints without a score apart", () => {
    const [scored = "", rest = ""] = formatScanResult(scan, report).split("Emerging practices (not in the score)");
    expect(scored).toContain("ia.ai-crawler-directives");
    expect(scored).not.toContain("ia.llms-txt");
    expect(rest).toContain("ia.llms-txt");
  });

  it("invents no category score when the report is not available", () => {
    const result = formatScanResult(scan);
    expect(result).toContain("evidence, no category score");
    expect(result).toContain("1.1 (ia.robots-txt)");
    expect(result).not.toMatch(/\d%/);
  });

  it("shows the measured status of a checkpoint without points, and the access gate", () => {
    const result = formatScanResult(scan, report);
    expect(result).toContain("Access gate\n  [PASS] ia.bot-accessibility");
    expect(result).toContain("[PASS] ia.https");
    expect(result).toContain("[FAIL] ia.hsts");
    expect(result).toContain("[SKIP] ia.openapi OpenAPI / API documentation (0/20)");
  });

  it("says why a scan has no score", () => {
    const incomplete: ScanReport = {
      ...report,
      outcome: { status: "incomplete", reason: "checker_failed" },
      categories: report.categories.map((cat) => ({
        ...cat,
        state: "unavailable",
        percentage: null,
        unavailable_reason: "checker_failed",
      })),
    };
    const result = formatScanResult({ ...scan, overall_score: null, letter_grade: null }, incomplete);
    expect(result).toContain("This scan has no score: a check could not finish.");
    expect(result).toContain("The server gives this result again until 1 hour after the scan.");
    expect(result).toContain("Readable content: score unavailable: a check could not finish");
  });

  it("explains a site that the scanner could not read", () => {
    const blocked: ScanReport = {
      ...report,
      outcome: { status: "not_measurable", reason: "access_blocked" },
      access_gate: {
        passed: false,
        checkpoint: null,
        blocker: { message: { text: "The homepage answered with a bot challenge." } },
        remedy: { message: { text: "Let verified agents fetch your public pages." } },
      },
      categories: report.categories.map((cat) => ({
        ...cat,
        state: "unavailable",
        score: null,
        percentage: null,
        checkpoints: [],
      })),
      panels: [],
    };
    const result = formatScanResult({ ...scan, overall_score: null, letter_grade: null }, blocked);
    expect(result).toContain("Grade: score unavailable");
    expect(result).toContain("Blocker: The homepage answered with a bot challenge.");
    expect(result).toContain("Fix: Let verified agents fetch your public pages.");
    expect(result).toContain("Readable content: score unavailable");
    expect(result).not.toContain("This scan has no score");
    expect(headlineOf(blocked).blocker).toBe("The homepage answered with a bot challenge.");

    const both = { ...blocked, outcome: { status: "incomplete" as const, reason: "checker_failed" } };
    const text = formatScanResult({ ...scan, overall_score: null, letter_grade: null }, both);
    expect(text).toContain("Blocker: The homepage answered with a bot challenge.");
    expect(text).toContain("This scan has no score: a check could not finish.");
  });

  it("does not show a check without an answer as a skipped check", () => {
    const [first, ...others] = report.categories;
    const checkpoints = first!.checkpoints.map((cp) => ({ ...cp, status: "not_measured", applicable: false }));
    const result = formatScanResult(scan, { ...report, categories: [{ ...first!, checkpoints }, ...others] });
    expect(result).toContain("[NOT MEASURED] ia.ai-crawler-directives");
  });
});

describe("formatScanSummary", () => {
  it("does not show a missing score as null", () => {
    const result = formatScanSummary(scanResult({ letter_grade: null, overall_score: null }));
    expect(result).toBe("example.com — Grade: score unavailable");
  });

  it("keeps the score when only the grade is missing", () => {
    expect(formatScanSummary(scanResult({ letter_grade: null }))).toBe("example.com — Grade: not available (72/100)");
  });

  it("formats one-line summary", () => {
    const result = formatScanSummary(scanResult());
    expect(result).toBe("example.com — Grade: B (72/100)");
  });
});
