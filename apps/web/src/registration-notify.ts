import {
  operatorRegistrationEmail,
  parseEmailFrom,
  sendEmail,
  type CloudStore,
  type EmailConfig,
  type PendingRegistration,
} from "@relay/cloud";
import { createRegistrationApprovalToken } from "./registration-approval-token.js";

const ATTEMPT_THROTTLE_MS = 15 * 60 * 1000;
const recentAttempts = new Map<string, number>();

export function registrationNotificationRecipient(env: NodeJS.ProcessEnv = process.env): string | null {
  const explicit = env.RELAY_OPERATOR_EMAIL?.trim() || env.RELAY_OPERATOR_ALERT_EMAIL?.trim();
  const candidate = explicit || parseEmailFrom(env.RELAY_EMAIL_FROM?.trim() || "").email;
  if (!candidate || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate)) return null;
  return candidate;
}

function publicBase(env: NodeJS.ProcessEnv): string {
  return (env.RELAY_PUBLIC_URL?.trim() || env.RELAY_PUBLIC_BASE_URL?.trim() || "https://relay.duitpoket.fun").replace(/\/+$/, "");
}

export async function notifyRegistrationApproval(
  store: CloudStore,
  email: EmailConfig | null | undefined,
  entry: PendingRegistration,
  env: NodeJS.ProcessEnv = process.env,
  log: (message: string) => void = console.error,
  options: { force?: boolean } = {},
): Promise<boolean> {
  if (entry.status !== "pending_approval" || entry.operatorNotifiedAt) return true;
  const lastAttempt = recentAttempts.get(entry.id) ?? 0;
  if (!options.force && Date.now() - lastAttempt < ATTEMPT_THROTTLE_MS) return false;
  recentAttempts.set(entry.id, Date.now());

  const recipient = registrationNotificationRecipient(env);
  if (!recipient) {
    log("registration notification skipped: set RELAY_OPERATOR_EMAIL or RELAY_EMAIL_FROM");
    return false;
  }
  const token = createRegistrationApprovalToken(entry.id, env);
  if (!token) {
    log("registration notification skipped: RELAY_REGISTRATION_APPROVAL_SECRET is not configured");
    return false;
  }
  const approvalUrl = `${publicBase(env)}/approve-registration#token=${encodeURIComponent(token)}`;
  const adminUrl = `${publicBase(env)}/cloud-admin`;
  const result = await sendEmail(email, {
    ...operatorRegistrationEmail({
      name: entry.name,
      email: entry.email,
      createdAt: entry.createdAt,
      approvalUrl,
      adminUrl,
    }),
    to: recipient,
  });
  if (!result.sent) {
    log(`registration notification failed for ${entry.id}: ${result.error ?? result.skipped ?? "not sent"}`);
    return false;
  }
  store.markPendingRegistrationNotified(entry.id);
  recentAttempts.delete(entry.id);
  log(`registration notification sent for ${entry.id}`);
  return true;
}

/** Backfill and retry pass. Safe to call on startup and from the scheduler pulse. */
export async function notifyPendingRegistrationApprovals(
  store: CloudStore,
  email: EmailConfig | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
  log: (message: string) => void = console.error,
  limit = 10,
): Promise<number> {
  let sent = 0;
  for (const entry of store.listPendingRegistrationsAwaitingNotification(limit)) {
    if (await notifyRegistrationApproval(store, email, entry, env, log)) sent += 1;
  }
  return sent;
}
