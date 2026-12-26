/**
 * Model of `isNewerVersion` in `src/update-checker.ts`. The function is the real code.
 * The model has no step: tla-ts checks each rule for each start state.
 *
 * Run: npx tla tla/update-version.tla.ts -noTE -continue
 *
 * Bounds: 6 versions of 2 or 3 numbers. A prerelease version such as `1.0.0-rc.1` is not in the model:
 * `scripts/release.mjs` does not publish one.
 */
import { isNewerVersion } from "../src/update-checker.ts";

type Version = "0.3" | "0.3.1" | "0.3.9" | "0.3.10" | "0.4.0" | "1.0.0";

/** The order of the versions, written by hand. */
const RANK: Record<Version, number> = { "0.3": 0, "0.3.1": 1, "0.3.9": 2, "0.3.10": 3, "0.4.0": 4, "1.0.0": 5 };

let latest: Version;
let current: Version;
let other: Version;

export const sameVersionIsNotNewer = (): boolean => !isNewerVersion(latest, latest);

export const newerGoesOneWay = (): boolean => !(isNewerVersion(latest, current) && isNewerVersion(current, latest));

export const newerIsTransitive = (): boolean =>
  !(isNewerVersion(latest, current) && isNewerVersion(current, other)) || isNewerVersion(latest, other);

/** `0.3.10` is newer than `0.3.9`: the function compares numbers, not text. */
export const newerFollowsTheNumbers = (): boolean => isNewerVersion(latest, current) === RANK[latest] > RANK[current];
