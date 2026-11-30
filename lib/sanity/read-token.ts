/** Keep credentials server-side and fail explicitly if protected documents cannot be read. */
export function sanityReadToken(
  env: {
    [key: string]: string | undefined;
    VERCEL_ENV?: string;
    NEXT_PUBLIC_ACADEMIA_PROTECTED_DOCUMENTS?: string;
    SANITY_API_READ_TOKEN?: string;
    PREVIEW_SANITY_READ_TOKEN?: string;
  },
  server: boolean
) {
  if (!server) { return undefined; }
  const token = env.VERCEL_ENV === "production"
    ? env.SANITY_API_READ_TOKEN
    : env.PREVIEW_SANITY_READ_TOKEN;
  if (env.NEXT_PUBLIC_ACADEMIA_PROTECTED_DOCUMENTS === "true" && !token) {
    throw new Error("Protected Academy documents require this environment's server read token.");
  }
  return token;
}
