/**
 * Model of `TtlCache` in `src/cache.ts`. The class is the real code.
 * The model owns the clock and records each entry that it writes.
 *
 * Run: npx tla tla/cache.tla.ts -noTE -continue
 *
 * Bounds: 2 keys, 3 lifetimes (the default of 1 tick, 0 ticks, 2 ticks), a clock from 0 to 3.
 * Known and accepted: an entry that no read asks for again stays in memory until the process ends.
 */
import { TtlCache } from "../src/cache.ts";

type Key = "scan:a" | "rankings:p1";
type Pattern = "scan:" | "rankings:";
type Lifetime = "default" | "zero" | "long";

interface Entry {
  /** The clock value at the write. It is also the value that the model stores. */
  at: number;
  ttl: number;
}

const DEFAULT_TTL = 1;
/** The lifetime that `write` gives to `set`. `default` gives none, and the cache uses its own. */
const TTL: Record<Lifetime, number> = { default: DEFAULT_TTL, zero: 0, long: 2 };
const LAST_TICK = 3;
const KEYS: Key[] = ["scan:a", "rankings:p1"];

let now = 0;
Date.now = () => now;

const cache = new TtlCache(DEFAULT_TTL);

/** The entries that the model wrote and did not remove. */
let written: Record<Key, Entry | null> = { "scan:a": null, "rankings:p1": null };

/** The last read: the result, and the entry that the model had for the key at that time. */
let lastRead: { key: Key; at: number; got: number | null; entry: Entry | null } | null = null;

/** The number of entries that the cache holds. */
let stored = 0;

export const tick = (): void => {
  if (now >= LAST_TICK) return;
  now += 1;
};

export const write = (key: Key, lifetime: Lifetime): void => {
  if (lifetime === "default") cache.set(key, now);
  else cache.set(key, now, TTL[lifetime]);
  written = { ...written, [key]: { at: now, ttl: TTL[lifetime] } };
  stored = cache.size;
};

export const read = (key: Key): void => {
  lastRead = { key, at: now, got: cache.get<number>(key) ?? null, entry: written[key] };
  stored = cache.size;
};

export const invalidate = (pattern: Pattern): void => {
  cache.invalidate(pattern);
  for (const key of KEYS) {
    if (key.includes(pattern)) written = { ...written, [key]: null };
  }
  stored = cache.size;
};

export const clear = (): void => {
  cache.clear();
  written = { "scan:a": null, "rankings:p1": null };
  stored = cache.size;
};

/** A hit gives the value of the last write to that key. A removed key gives no hit. */
export const hitIsTheLastWrite = (): boolean =>
  lastRead === null || lastRead.got === null || (lastRead.entry !== null && lastRead.got === lastRead.entry.at);

/** A hit does not come after the end of the lifetime. A lifetime of 0 gives no hit. */
export const hitIsInsideTheLifetime = (): boolean =>
  lastRead === null ||
  lastRead.got === null ||
  lastRead.entry === null ||
  (lastRead.entry.ttl > 0 && lastRead.at <= lastRead.entry.at + lastRead.entry.ttl);

/** A read before the end of the lifetime gives the entry. */
export const liveEntryGivesAHit = (): boolean =>
  lastRead === null ||
  lastRead.entry === null ||
  lastRead.at >= lastRead.entry.at + lastRead.entry.ttl ||
  lastRead.got === lastRead.entry.at;

/** The cache holds no entry that the model removed, and no entry with a lifetime of 0. */
export const storeHoldsOnlyLiveWrites = (): boolean =>
  stored <= KEYS.filter((key) => (written[key]?.ttl ?? 0) > 0).length;
