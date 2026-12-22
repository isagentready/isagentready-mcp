export interface Checkpoint {
  /** The legacy id (1.1), or the stable id when the checkpoint has no legacy id. */
  id: string;
  /** The stable id (ia.robots-txt) when `id` holds the legacy id. */
  checkpoint_id?: string | null;
  name: string;
  status: "pass" | "partial" | "fail" | "skip";
  score: number;
  max_score: number;
  details: string;
  recommendation: string | null;
  why: string;
  code_example?: string;
}

export interface Category {
  category: "discovery" | "structured_data" | "semantics" | "agent_protocols" | "security";
  label: string;
  score: number | null;
  max_score: number;
  /** The weight in percent. It is 0 in a scan under methodology 2027-01: see `ScanReport`. */
  weight: number;
  checkpoints: Checkpoint[];
}

export interface ScanResult {
  id: string;
  domain: string;
  status: "completed" | "failed";
  overall_score: number | null;
  letter_grade: "F" | "D" | "C" | "B" | "A" | "A+" | null;
  scan_duration_ms: number;
  completed_at: string;
  categories: Category[];
}

/** A checkpoint of report contract 4.0. */
export interface ReportCheckpoint {
  checkpoint_id: string;
  name: string;
  /** `headline` and `bonus` checkpoints have points. The other roles only have a measured status. */
  role: string;
  status: string;
  score: number | null;
  max_score: number | null;
  applicable: boolean;
  details: string | null;
  recommendation: string | null;
}

/** A headline category. `score` and `percentage` are null unless `state` is `scored`. */
export interface HeadlineCategory {
  id: string;
  label: string;
  /** The weight in percent. */
  weight: number;
  state: "scored" | "not_applicable" | "unavailable";
  score: number | null;
  max_score: number | null;
  percentage: number | null;
  unavailable_reason: string | null;
  checkpoints: ReportCheckpoint[];
}

/** The parts of report contract 4.0 that the tools show, for a scan under methodology 2027-01. */
export interface ScanReport {
  id: string;
  outcome: { status: "scored" | "not_measurable" | "incomplete"; reason: string | null };
  access_gate: {
    passed: boolean | null;
    checkpoint: ReportCheckpoint | null;
    blocker: { message: { text: string } } | null;
    remedy: { message: { text: string } } | null;
  };
  categories: HeadlineCategory[];
  /** Checkpoints that do not change the score. */
  panels: Array<{ id: string; label: string; checkpoints: ReportCheckpoint[] }>;
}

export interface ScanPending {
  id: string;
  domain: string;
  status: "pending" | "running";
  message: string;
}

export interface ScanEnqueued {
  id: string;
  domain: string;
  status: "pending" | "running";
  poll_url: string;
  message: string;
}

export interface RankingsResponse {
  entries: ScanResult[];
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
}
