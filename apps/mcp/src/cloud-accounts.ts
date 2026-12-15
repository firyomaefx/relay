import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PlatformId, RelayService } from "@relay/core";
import { ACCOUNTS_PER_PLATFORM, assertAccountCanConnect, type CloudLedger, type Customer } from "@relay/cloud";

export interface AccountTier {
  id: "single";
  minimumTopupMilliUsd: number;
  perPlatform: number;
  nextTierMilliUsd: null;
}

const SINGLE_ACCOUNT_TIER: AccountTier = {
  id: "single",
  minimumTopupMilliUsd: 0,
  perPlatform: ACCOUNTS_PER_PLATFORM,
  nextTierMilliUsd: null,
};

/** Retained for callers that still display a tier; multi-account is paused. */
export function accountTierFor(_largestPaidMilliUsd: number): AccountTier {
  return SINGLE_ACCOUNT_TIER;
}

export async function accountSummary(customer: Customer, relay: RelayService, ledger: CloudLedger) {
  const largestTopupMilliUsd = ledger.largestTopup(customer.id);
  const lifetimePaidMilliUsd = ledger.totalTopups(customer.id);
  const tier = SINGLE_ACCOUNT_TIER;
  const accounts = await relay.accounts();
  const statuses = await relay.platformStatuses();
  const platforms = Object.fromEntries(
    statuses.map(({ platform }) => {
      const used = accounts.filter((account) => account.platform === platform && account.actorType !== "organization").length;
      return [platform, { used, limit: tier.perPlatform, remaining: Math.max(0, tier.perPlatform - used) }];
    }),
  ) as Record<PlatformId, { used: number; limit: number; remaining: number }>;
  return { tier, largestTopupMilliUsd, lifetimePaidMilliUsd, accounts, platforms, multiAccount: "pending" };
}

function result(value: unknown, isError = false) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

/** Prepare an account slot before OAuth. Returns the id to pass to beginConnect. */
export async function prepareAccountConnect(
  customer: Customer,
  relay: RelayService,
  ledger: CloudLedger,
  platform: PlatformId,
  options: { accountId?: string; label?: string; actor?: "person" | "organization" },
): Promise<{ accountId: string }> {
  const summary = await accountSummary(customer, relay, ledger);
  assertAccountCanConnect(summary.accounts, platform, options.accountId, options.actor);
  const existing = options.accountId
    ? summary.accounts.find((account) => account.id === options.accountId)
    : undefined;
  if (existing) return { accountId: existing.id };
  return { accountId: options.accountId ?? `acct_${randomUUID()}` };
}

export function registerCloudAccountsTool(
  server: McpServer,
  options: { customer: Customer; relay: RelayService; ledger: CloudLedger },
): void {
  const { customer, relay, ledger } = options;
  server.registerTool(
    "relay_cloud_accounts",
    {
      title: "Cloud account slots and limits",
      description:
        "Show or claim the single per-platform account slot. Every workspace includes one account per platform; multi-account is coming soon and is not sold yet. Actions: status, claim.",
      inputSchema: z.object({
        action: z.enum(["status", "claim"]),
        platform: z.enum(["x", "threads", "tiktok", "youtube", "instagram", "linkedin", "telegram", "facebook"]).optional(),
        label: z.string().min(1).max(60).optional(),
      }),
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    async (args) => {
      try {
        const summary = await accountSummary(customer, relay, ledger);
        if (args.action === "claim") {
          if (!args.platform) return result({ ok: false, error: "platform is required for claim." }, true);
          const claimed = await prepareAccountConnect(customer, relay, ledger, args.platform, { label: args.label });
          return result({ ok: true, accountId: claimed.accountId, label: args.label ?? `${args.platform} account`, ...summary });
        }
        return result(summary);
      } catch (error) {
        return result({ ok: false, error: error instanceof Error ? error.message : String(error) }, true);
      }
    },
  );
}
