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
};

const gradeText = (scan: ScanResult): string =>
  scan.overall_score === null ? "score unavailable" : `${scan.letter_grade} (${scan.overall_score}/100)`;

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
  if (cat.score === null) return "score unavailable";
  const pct = cat.max_score > 0 ? Math.round((cat.score / cat.max_score) * 100) : 0;
  const weight = cat.weight > 0 ? `weight: ${cat.weight}%` : "not weighted";
  return `${cat.score}/${cat.max_score} (${pct}%, ${weight})`;
};

export const formatCategory = (cat: Category): string =>
  [`${cat.label}: ${categoryPoints(cat)}`, ...cat.checkpoints.map(formatCheckpoint)].join("\n");

const formatReportCheckpoint = (cp: ReportCheckpoint): string => {
  const status = cp.applicable ? cp.status : "skip";
  const points = cp.score === null || cp.max_score === null ? "" : ` (${cp.score}/${cp.max_score})`;
  const lines = [`  ${statusIcon[status] ?? `[${status.toUpperCase()}]`} ${cp.checkpoint_id} ${cp.name}${points}`];
  if (cp.details) lines.push(`    Details: ${cp.details}`);
  if (cp.applicable && status !== "pass" && cp.recommendation) lines.push(`    Recommendation: ${cp.recommendation}`);
  return lines.join("\n");
};

const headlineText: Record<HeadlineCategory["state"], (cat: HeadlineCategory) => string> = {
  scored: (cat) => `${cat.score}/${cat.max_score} (${cat.percentage}%, weight: ${cat.weight}%)`,
  not_applicable: () => "not applicable",
  unavailable: () => "score unavailable",
};

const formatReport = (report: ScanReport): string[] => {
  const { blocker, remedy } = report.access_gate;
  const panels = report.panels.filter((panel) => panel.checkpoints.length > 0);
  return [
    blocker ? `Blocker: ${blocker.message.text}` : "",
    remedy ? `Fix: ${remedy.message.text}` : "",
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
