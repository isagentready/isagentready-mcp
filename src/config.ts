interface Config {
  baseUrl: string | undefined;
  maxRetries: number | undefined;
  cacheTtlMs: number | undefined;
}

/** Reads the client settings from the environment. */
export const readConfig = (env: Record<string, string | undefined>): Config => ({
  baseUrl: env.ISAGENTREADY_BASE_URL,
  maxRetries: env.ISAGENTREADY_MAX_RETRIES !== undefined
    ? parseInt(env.ISAGENTREADY_MAX_RETRIES, 10)
    : undefined,
  cacheTtlMs: env.ISAGENTREADY_CACHE_TTL !== undefined
    ? parseInt(env.ISAGENTREADY_CACHE_TTL, 10) * 1000
    : undefined,
});
