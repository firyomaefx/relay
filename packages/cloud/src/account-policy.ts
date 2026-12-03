// Traceability: REQ-016
import { RelayError } from "@relay/core";

/** Multi-account is intentionally paused until the post-grant release. */
export const ACCOUNTS_PER_PLATFORM = 1;

export interface ConnectableAccount {
  platform: string;
  id: string;
}

/**
 * Enforce the single-account policy at every connect entry point. Reconnecting
 * an existing account id is allowed; creating another account on the same
 * platform is not.
 */
export function assertAccountCanConnect(
  accounts: readonly ConnectableAccount[],
  platform: string,
  requestedAccountId?: string,
): void {
  const existing = accounts.filter((account) => account.platform === platform);
  if (requestedAccountId && existing.some((account) => account.id === requestedAccountId)) return;
  if (existing.length === 0) return;
  throw new RelayError(
    `Only one account per platform is included. Multi-account is coming soon; disconnect the existing ${platform} account first.`,
    "cloud_multi_account_pending",
    { platform, limit: ACCOUNTS_PER_PLATFORM, used: existing.length },
    409,
  );
}
