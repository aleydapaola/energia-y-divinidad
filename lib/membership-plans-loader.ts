import type { MembershipTier } from "@/types/membership";

export const DEFAULT_MEMBERSHIP_PLANS_TIMEOUT_MS = 10_000;
const MIN_TIMEOUT_MS = 1_000;
const MAX_TIMEOUT_MS = 60_000;

export type MembershipPlansLoadResult =
  | { status: "ready"; tiers: MembershipTier[] }
  | { status: "timeout" }
  | { status: "error" }
  | { status: "aborted" };

export function resolveMembershipPlansTimeoutMs(rawValue?: string | number | null): number {
  if (rawValue === undefined || rawValue === null || rawValue === "") {
    return DEFAULT_MEMBERSHIP_PLANS_TIMEOUT_MS;
  }
  const parsed = typeof rawValue === "number" ? rawValue : Number(rawValue);
  if (!Number.isFinite(parsed) || parsed < MIN_TIMEOUT_MS || parsed > MAX_TIMEOUT_MS) {
    return DEFAULT_MEMBERSHIP_PLANS_TIMEOUT_MS;
  }
  return Math.round(parsed);
}

/**
 * Fetches membership plans with a configurable timeout, clean timer disposal,
 * and explicit distinction between timeout expiry and unmount/superseded aborts.
 */
export async function loadMembershipTiers(
  options: {
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    signal?: AbortSignal;
    url?: string;
  } = {}
): Promise<MembershipPlansLoadResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_MEMBERSHIP_PLANS_TIMEOUT_MS;
  const externalSignal = options.signal;
  const url = options.url ?? "/api/sanity/membership-tiers";

  if (externalSignal?.aborted) {
    return { status: "aborted" };
  }

  const requestController = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    requestController.abort();
  };
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

  const timer = setTimeout(() => {
    timedOut = true;
    requestController.abort();
  }, timeoutMs);

  try {
    const response = await fetchImpl(url, {
      signal: requestController.signal,
      cache: "no-store",
    });

    if (externalSignal?.aborted) {
      return { status: "aborted" };
    }
    if (timedOut) {
      return { status: "timeout" };
    }
    if (!response.ok) {
      return { status: "error" };
    }

    const data: unknown = await response.json();
    if (externalSignal?.aborted) {
      return { status: "aborted" };
    }
    if (timedOut) {
      return { status: "timeout" };
    }
    if (!Array.isArray(data)) {
      return { status: "error" };
    }

    return { status: "ready", tiers: data as MembershipTier[] };
  } catch {
    if (externalSignal?.aborted) {
      return { status: "aborted" };
    }
    if (timedOut) {
      return { status: "timeout" };
    }
    return { status: "error" };
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

/**
 * Tracks active attempt IDs so only the latest initiated request can update UI state.
 */
export function createLatestAttemptTracker() {
  let latestId = 0;
  return {
    next(): number {
      latestId += 1;
      return latestId;
    },
    isCurrent(attemptId: number): boolean {
      return attemptId === latestId;
    },
    invalidate(): void {
      latestId += 1;
    },
  };
}
