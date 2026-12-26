/**
 * Model of the text of a scan without a report: `formatScanResult`, `formatScanSummary`,
 * `formatCategory` and `formatCheckpoint` in `src/format.ts`. The functions are the real code.
 *
 * Run: npx tla tla/format-scan.tla.ts -noTE -continue
 *
 * Bounds (small, for a run of 5 minutes): 3 grade lines, 3 kinds of category, 3 checkpoint statuses.
 * Each checkpoint has advice and a stable id.
 * A large run can add: a score of 0, a category with a weight, a category without a score,
 * the status `partial`, a checkpoint without advice, and a checkpoint without a stable id.
 * Assumption: the answer of `GET /api/v1/scan/:domain` agrees with `ScanResult` in `src/types.ts`,
 * but can have no `categories`. The client does not validate this answer.
 */
import { formatScanResult, formatScanSummary } from "../src/format.ts";
import type { Category, Checkpoint, ScanResult } from "../src/types.ts";

type Grade = "no-score" | "score-without-grade" | "score-and-grade";
type Categories = "missing" | "evidence" | "no-points";

const ADVICE = "Add a robots.txt file.";
const GRADE_LINE: Record<Grade, string> = {
  "no-score": "Grade: score unavailable",
  "score-without-grade": "Grade: not available (87/100)",
  "score-and-grade": "Grade: B (87/100)",
};

/** The start state: the search starts from each value. */
let grade: Grade;
let categories: Categories;
let status: "pass" | "fail" | "skip";

let text = "";
/** The rankings line, with its ASCII characters only: a TLA+ string has no other character. */
let summary = "";

const ascii = (value: string): string => [...value].filter((char) => char.charCodeAt(0) < 127).join("");

const checkpointOf = (): Checkpoint => ({
  id: "1.1",
  checkpoint_id: "ia.robots-txt",
  name: "robots.txt",
  status,
  score: status === "pass" ? 5 : 0,
  max_score: 5,
  details: "Looked at /robots.txt",
  recommendation: ADVICE,
  why: "Tells crawlers what to index",
});

/** `evidence`: a category of weight 0 (methodology 2027-01). `no-points`: a category whose maximum is 0. */
const categoryOf = (): Category => ({
  category: "discovery",
  label: "Discovery",
  score: categories === "no-points" ? 0 : 15,
  max_score: categories === "no-points" ? 0 : 20,
  weight: categories === "evidence" ? 0 : 30,
  checkpoints: [checkpointOf()],
});

const scanOf = (): ScanResult => {
  const scan = {
    id: "scan-1",
    domain: "example.com",
    status: "completed",
    overall_score: grade === "no-score" ? null : 87,
    letter_grade: grade === "score-and-grade" ? "B" : null,
    scan_duration_ms: 18_500,
    completed_at: "2027-01-05T10:00:00Z",
  };
  // The API can give a scan without `categories`: `src/format.ts` and `src/client.ts` have a guard for it.
  return (categories === "missing" ? scan : { ...scan, categories: [categoryOf()] }) as ScanResult;
};

/** The tool makes the text of the scan, and the rankings line. */
export const render = (): void => {
  if (text !== "") return;
  text = formatScanResult(scanOf());
  summary = ascii(formatScanSummary(scanOf()));
};

const isRendered = (): boolean => text !== "";

const hasCheckpoint = (): boolean => categories !== "missing";

export const textShowsNoMissingValue = (): boolean =>
  [text, summary].every(
    (part) => !part.includes("undefined") && !part.includes("null") && !part.includes("NaN") && !part.includes("Infinity"),
  );

/** A scan without a score shows no grade. A score without a grade keeps the score. */
export const gradeLineFollowsTheScore = (): boolean =>
  !isRendered() ||
  (text.includes(`${GRADE_LINE[grade]}\n`) && summary.startsWith("example.com ") && summary.endsWith(` ${GRADE_LINE[grade]}`));

/** A category of weight 0 holds evidence. The text invents no category score for it. */
export const evidenceGetsNoCategoryScore = (): boolean =>
  !isRendered() || categories !== "evidence" || (text.includes("Discovery: evidence, no category score") && !text.includes("%"));

export const categoryLineFollowsItsScore = (): boolean => {
  if (!isRendered()) return true;
  if (categories === "no-points") return text.includes("Discovery: 0/0 (0%, weight: 30%)");
  return categories === "missing" ? !text.includes("Discovery") : true;
};

/** The checkpoint line has the legacy id and the stable id. */
export const checkpointLineHasItsIds = (): boolean =>
  !isRendered() || !hasCheckpoint() || text.includes(" 1.1 (ia.robots-txt) robots.txt (");

/**
 * The text gives the advice for each check that did not pass. A skipped check has advice too:
 * the API then says what to do before the check can run.
 */
export const adviceFollowsAProblem = (): boolean =>
  !isRendered() || !hasCheckpoint() || text.includes(`Recommendation: ${ADVICE}`) === (status !== "pass");
