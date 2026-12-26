/**
 * Model of the text of a scan under methodology 2027-01: `formatScanResult` with a report, and
 * `headlineOf`, in `src/format.ts`. The functions are the real code.
 *
 * Run: npx tla tla/format-report.tla.ts -noTE -continue
 *
 * Bounds (small, for a run of 5 minutes): 4 outcomes, each with one category state, and 6 checkpoints.
 * One checkpoint is in the access gate, in the category and in a panel.
 * A large run can add: each outcome with each category state, an incomplete scan behind a blocker,
 * a checkpoint without points, the status `partial`, and a checkpoint without advice.
 * Assumption: the report passed `isScanReport`, so a scored category has its numbers.
 */
import { formatScanResult, headlineOf } from "../src/format.ts";
import type { HeadlineCategory, ReportCheckpoint, ScanReport, ScanResult } from "../src/types.ts";

type Outcome = "scored" | "blocked" | "not-measurable" | "incomplete-known-reason";

const BLOCKER = "The homepage answered with a bot challenge.";
const REMEDY = "Let verified agents fetch your public pages.";
const ADVICE = "Add a robots.txt file.";
/** A reason that `src/format.ts` has a text for. */
const KNOWN_REASON = "checker_failed";

/** The category state that the model gives to each outcome. */
const CATEGORY: Record<Outcome, "scored" | "unavailable" | "not_applicable" | "unavailable-known-reason"> = {
  scored: "scored",
  blocked: "unavailable",
  "not-measurable": "not_applicable",
  "incomplete-known-reason": "unavailable-known-reason",
};

/** The start state: the search starts from each value. */
let outcome: Outcome;
/** A point checkpoint with advice. */
let check: { applicable: boolean; status: "pass" | "fail" | "not_measured" };

let text = "";
/** The short form for structured content, as text. */
let headline = "";

const checkpointOf = (): ReportCheckpoint => ({
  checkpoint_id: "ia.robots-txt",
  name: "robots.txt",
  role: "headline",
  status: check.status,
  score: check.status === "pass" ? 10 : 0,
  max_score: 10,
  applicable: check.applicable,
  details: "Looked at /robots.txt",
  recommendation: ADVICE,
});

const categoryOf = (): HeadlineCategory => {
  const category = CATEGORY[outcome];
  const isScored = category === "scored";
  return {
    id: "access_discovery",
    label: "Access and discovery",
    weight: 35,
    state: isScored ? "scored" : category === "not_applicable" ? "not_applicable" : "unavailable",
    score: isScored ? 55 : null,
    max_score: isScored ? 65 : null,
    percentage: isScored ? 85 : null,
    unavailable_reason: category === "unavailable-known-reason" ? KNOWN_REASON : null,
    checkpoints: [checkpointOf()],
  };
};

const isBlocked = (): boolean => outcome === "blocked";

const reportOf = (): ScanReport => ({
  id: "scan-1",
  outcome: {
    status: outcome === "scored" ? "scored" : outcome === "incomplete-known-reason" ? "incomplete" : "not_measurable",
    reason: outcome === "incomplete-known-reason" ? KNOWN_REASON : outcome === "blocked" ? "access_blocked" : null,
  },
  access_gate: {
    passed: !isBlocked(),
    checkpoint: checkpointOf(),
    blocker: isBlocked() ? { message: { text: BLOCKER } } : null,
    remedy: isBlocked() ? { message: { text: REMEDY } } : null,
  },
  categories: [categoryOf()],
  panels: [
    { id: "emerging", label: "Emerging practices", checkpoints: [checkpointOf()] },
    { id: "empty", label: "Empty panel", checkpoints: [] },
  ],
});

const scanOf = (): ScanResult => ({
  id: "scan-1",
  domain: "example.com",
  status: "completed",
  overall_score: outcome === "scored" ? 52 : null,
  letter_grade: outcome === "scored" ? "D" : null,
  scan_duration_ms: 18_500,
  completed_at: "2027-01-05T10:00:00Z",
  categories: [],
});

/** The tool makes the text and the structured content of the scan. */
export const render = (): void => {
  if (text !== "") return;
  const report = reportOf();
  text = formatScanResult(scanOf(), report);
  headline = JSON.stringify(headlineOf(report));
};

const isRendered = (): boolean => text !== "";

/** A point checkpoint that does not apply. `src/format.ts` shows it as a skipped check. */
const doesNotApply = (): boolean => !check.applicable && check.status !== "not_measured";

export const textShowsNoMissingValue = (): boolean =>
  !text.includes("undefined") && !text.includes("null") && !text.includes("NaN");

export const gradeLineFollowsTheScore = (): boolean =>
  !isRendered() || text.includes(outcome === "scored" ? "Grade: D (52/100)" : "Grade: score unavailable");

/** A scan without a score says why: the blocker, or the text for a scan without a score. */
export const scanWithoutScoreSaysWhy = (): boolean => {
  if (!isRendered()) return true;
  const hasNoScoreText = text.includes("This scan has no score");
  const hasBlocker = text.includes(`Blocker: ${BLOCKER}`) && text.includes(`Fix: ${REMEDY}`);
  if (outcome === "scored") return !hasNoScoreText && !hasBlocker;
  if (outcome === "blocked") return hasBlocker && !hasNoScoreText;
  if (outcome === "incomplete-known-reason") return !hasBlocker && text.includes("This scan has no score: a check could not finish.");
  return !hasBlocker && text.includes("This scan has no score.");
};

/** A check that the scan could not measure is not shown as a skipped check. */
export const checkWithoutAnswerIsNotSkipped = (): boolean =>
  !isRendered() || check.status !== "not_measured" || (text.includes("[NOT MEASURED]") && !text.includes("[SKIP]"));

export const onlyACheckThatDoesNotApplyIsSkipped = (): boolean => !isRendered() || text.includes("[SKIP]") === doesNotApply();

/** The text gives advice only for a check that applies and that failed. */
export const adviceOnlyForAProblem = (): boolean =>
  !isRendered() || text.includes(`Recommendation: ${ADVICE}`) === (check.status === "fail" && !doesNotApply());

export const categoryLineFollowsItsState = (): boolean => {
  if (!isRendered()) return true;
  const category = CATEGORY[outcome];
  if (category === "scored") return text.includes("Access and discovery: 55/65 (85%, weight: 35%)");
  if (category === "not_applicable") return text.includes("Access and discovery: not applicable");
  if (category === "unavailable-known-reason") return text.includes("Access and discovery: score unavailable: a check could not finish");
  return text.includes("Access and discovery: score unavailable\n");
};

/** The gate, the category and the panel each show the checkpoint. A panel without checkpoints has no line. */
export const eachPartShowsItsCheckpoint = (): boolean =>
  !isRendered() ||
  (text.split("ia.robots-txt robots.txt").length === 4 &&
    text.includes("Access gate\n") &&
    text.includes("Emerging practices (not in the score)") &&
    !text.includes("Empty panel"));

/** The structured content has the category with its weight, and a percentage only for a scored category. */
export const headlineKeepsTheCategory = (): boolean =>
  !isRendered() ||
  (headline.includes('"id":"access_discovery"') &&
    headline.includes('"weight":35') &&
    headline.includes(CATEGORY[outcome] === "scored" ? '"percentage":85' : '"percentage":null') &&
    headline.includes(isBlocked() ? `"blocker":"${BLOCKER}"` : '"blocker":null'));
