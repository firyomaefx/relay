// Traceability: REQ-016
import { RelayError } from "@relay/core";

/** Multi-account is intentionally paused until the post-grant release. */
export const ACCOUNTS_PER_PLATFORM = 1;

export interface ConnectableAccount {
  platform: string;
  id: string;
  actorType?: "person" | "organization";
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
  actor?: "person" | "organization",
): void {
  // A LinkedIn Company Page is a separate publishing actor, not a second
  // personal account. One personal profile and one Page may coexist; the
  // ordinary one-account-per-platform limit still applies to each actor kind.
  const isOrganization = platform === "linkedin" && actor === "organization";
  const existing = accounts.filter((account) =>
    account.platform === platform && (isOrganization ? account.actorType === "organization" : account.actorType !== "organization"),
  );
  if (requestedAccountId && existing.some((account) => account.id === requestedAccountId)) return;
  if (existing.length === 0) return;
  if (isOrganization) {
    throw new RelayError(
      "Only one LinkedIn Page can be connected. Disconnect the existing Page before connecting another one.",
      "linkedin_page_already_connected",
      { platform, used: existing.length },
      409,
    );
  }
  throw new RelayError(
    `Only one account per platform is included. Multi-account is coming soon; disconnect the existing ${platform} account first.`,
    "cloud_multi_account_pending",
    { platform, limit: ACCOUNTS_PER_PLATFORM, used: existing.length },
    409,
  );
}
