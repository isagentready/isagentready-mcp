interface Config {
  baseUrl: string | undefined;
  maxRetries: number | undefined;
  cacheTtlMs: number | undefined;
}

/**
 * An MCP client can pass an empty text for a setting that the user did not fill in.
 * A lifetime below 0 always turned the cache off, so a number below 0 is the same as 0.
 */
const readNumber = (value: string | undefined): number | undefined => {
  const number = parseInt(value ?? "", 10);
  return Number.isNaN(number) ? undefined : Math.max(0, number);
};

/** Reads the client settings from the environment. The client has a default for each `undefined`. */
export const readConfig = (env: Record<string, string | undefined>): Config => {
  const cacheTtl = readNumber(env.ISAGENTREADY_CACHE_TTL);
  return {
    baseUrl: env.ISAGENTREADY_BASE_URL?.trim() || undefined,
    maxRetries: readNumber(env.ISAGENTREADY_MAX_RETRIES),
    cacheTtlMs: cacheTtl === undefined ? undefined : cacheTtl * 1000,
  };
};
