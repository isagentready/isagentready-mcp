import type {
  ScanResult,
  Category,
  Checkpoint,
  HeadlineCategory,
  ReportCheckpoint,
  ScanReport,
} from "./types.js";

const statusIcon: Record<string, string> = {
  pass: "[PASS]",
  partial: "[PARTIAL]",
  fail: "[FAIL]",
  skip: "[SKIP]",
  not_measured: "[NOT MEASURED]",
};

const gradeText = (scan: ScanResult): string =>
  scan.overall_score === null
    ? "score unavailable"
    : `${scan.letter_grade ?? "not available"} (${scan.overall_score}/100)`;

export const formatCheckpoint = (cp: Checkpoint): string => {
  const id = cp.checkpoint_id && cp.checkpoint_id !== cp.id ? `${cp.id} (${cp.checkpoint_id})` : cp.id;
  const lines = [
    `  ${statusIcon[cp.status] ?? cp.status} ${id} ${cp.name} (${cp.score}/${cp.max_score})`,
  ];
  if (cp.details) lines.push(`    Details: ${cp.details}`);
  if (cp.status !== "pass" && cp.recommendation) lines.push(`    Recommendation: ${cp.recommendation}`);
  return lines.join("\n");
};

const categoryPoints = (cat: Category): string => {
  // Methodology 2027-01: the points are evidence, and only the report has the score.
  if (cat.weight === 0) return "evidence, no category score";
  if (cat.score === null) return "score unavailable";
  const pct = cat.max_score > 0 ? Math.round((cat.score / cat.max_score) * 100) : 0;
  return `${cat.score}/${cat.max_score} (${pct}%, weight: ${cat.weight}%)`;
};

export const formatCategory = (cat: Category): string =>
  [`${cat.label}: ${categoryPoints(cat)}`, ...cat.checkpoints.map(formatCheckpoint)].join("\n");

const POINT_ROLES = ["headline", "bonus"];

/**
 * Two others have `applicable: false` too: a checkpoint without points, whose status is a measured
 * result, and a checkpoint that the scan could not measure.
 */
const doesNotApply = (cp: ReportCheckpoint): boolean =>
  !cp.applicable && cp.status !== "not_measured" && POINT_ROLES.includes(cp.role);

const formatReportCheckpoint = (cp: ReportCheckpoint): string => {
  const status = doesNotApply(cp) ? "skip" : cp.status;
  const points = cp.score === null || cp.max_score === null ? "" : ` (${cp.score}/${cp.max_score})`;
  const lines = [`  ${statusIcon[status] ?? `[${status.toUpperCase()}]`} ${cp.checkpoint_id} ${cp.name}${points}`];
  if (cp.details) lines.push(`    Details: ${cp.details}`);
  if ((status === "fail" || status === "partial") && cp.recommendation) lines.push(`    Recommendation: ${cp.recommendation}`);
  return lines.join("\n");
};

/** The access reasons have their own text in the report. */
const unavailableReasons: Record<string, string> = {
  checker_failed: "a check could not finish",
  contract_violation: "the scanner gave a result that is not valid",
  not_measured: "too few checks gave a result",
  no_applicable_evidence: "no check applies to this site",
};

const withReason = (text: string, reason: string | null): string => {
  const known = reason === null ? undefined : unavailableReasons[reason];
  return known === undefined ? text : `${text}: ${known}`;
};

const headlineText: Record<HeadlineCategory["state"], (cat: HeadlineCategory) => string> = {
  scored: (cat) => `${cat.score}/${cat.max_score} (${cat.percentage}%, weight: ${cat.weight}%)`,
  not_applicable: () => "not applicable",
  unavailable: (cat) => withReason("score unavailable", cat.unavailable_reason),
};

/** The blocker explains a site that is not measurable. A scan can also be incomplete behind a blocker. */
const noScoreText = ({ outcome, access_gate: { blocker } }: ScanReport): string =>
  outcome.status === "incomplete" || (outcome.status === "not_measurable" && !blocker)
    ? `${withReason("This scan has no score", outcome.reason)}. Start a new scan with scan_website. The server gives this result again until 1 hour after the scan.`
    : "";

const formatReport = (report: ScanReport): string[] => {
  const { blocker, checkpoint: gate, remedy } = report.access_gate;
  const panels = report.panels.filter((panel) => panel.checkpoints.length > 0);
  return [
    blocker ? `Blocker: ${blocker.message.text}` : "",
    remedy ? `Fix: ${remedy.message.text}` : "",
    noScoreText(report),
    ...(gate ? ["Access gate", formatReportCheckpoint(gate)] : []),
    ...report.categories.flatMap((cat) => [
      `${cat.label}: ${headlineText[cat.state](cat)}`,
      ...cat.checkpoints.map(formatReportCheckpoint),
    ]),
    ...panels.flatMap((panel) => [
      `${panel.label} (not in the score)`,
      ...panel.checkpoints.map(formatReportCheckpoint),
    ]),
  ];
};

/** The short form of the headline categories for structured content. */
export const headlineOf = (report: ScanReport) => ({
  outcome: report.outcome,
  blocker: report.access_gate.blocker?.message.text ?? null,
  remedy: report.access_gate.remedy?.message.text ?? null,
  categories: report.categories.map(({ id, label, weight, state, percentage }) => ({
    id,
    label,
    weight,
    state,
    percentage,
  })),
});

/** `report` holds the headline categories of a scan under methodology 2027-01. */
export const formatScanResult = (scan: ScanResult, report: ScanReport | null = null): string => {
  const lines = [
    `Domain: ${scan.domain}`,
    `Grade: ${gradeText(scan)}`,
    `Status: ${scan.status}`,
    scan.scan_duration_ms ? `Scan duration: ${scan.scan_duration_ms}ms` : "",
    scan.completed_at ? `Completed: ${scan.completed_at}` : "",
    "",
    ...(report ? formatReport(report) : (scan.categories ?? []).map(formatCategory)),
  ];
  return lines.filter(Boolean).join("\n");
};

export const formatScanSummary = (scan: ScanResult): string =>
  `${scan.domain} — Grade: ${gradeText(scan)}`;
