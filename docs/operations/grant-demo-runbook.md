# Grant demo runbook — five concurrent workspaces

Status: private beta demo, one account per platform. Multi-account is **not sold**.

## 1. Freeze the scope

- One account per platform per workspace.
- Top-ups buy publishing credit only.
- Multi-account is shown as **coming soon**.
- Demo target: **5 concurrent workspaces**.
- Do not claim 1,000 active users; say “designed for 1,000, demoed at 5, piloting 25.”

## 2. Build and test

```bash
npm run build
node --test tests/e2e/five-concurrent-demo.test.mjs
```

The test starts a temporary cloud database, creates five workspaces, accepts all
five setup invites concurrently, connects one X account in each, validates a post,
and checks that each workspace sees exactly one account.

## 3. Seed the demo cohort

Use a **non-production or dedicated demo** cloud database first:

```bash
npm run demo:seed -- \
  --db /path/to/cloud.sqlite \
  --base https://relay.duitpoket.fun \
  --count 5
```

The command prints five setup URLs and customer IDs. It sends no email and
connects no social account. Keep the URLs private; they are one-time invite links.

For the production database, run the command in the approved deployment shell or
through the operator workflow. Do not point it at a database you have not backed up.

## 4. Prepare the five accounts

Public registration is temporarily available at `/register`. A registration does
not create a customer. The user chooses a password at registration, verifies their
email, and waits for approval.

Registration settings for the demo:

```text
RELAY_OPEN_REGISTRATION=1
RELAY_WAITLIST_AUTO_APPROVE=0
RELAY_WAITLIST_LIMIT=25
RELAY_REGISTRATION_LIMIT=25
```

Approval flow:

1. User registers with name, email and password.
2. User clicks the verification link.
3. Operator opens `/cloud-admin` → **Registrations** → **Approve**.
4. The user signs in at `/customer-login` with the same email and password.

No setup link is involved. Existing setup-link customers remain valid.

For each approved account:

1. Open `/customer-login` in a separate browser profile.
2. Sign in with the registered email and password.
3. Connect one account on the chosen platform.
4. Confirm the account card shows **Multi-account · pending**.
5. Compose and validate a demo post; do not publish to a customer account.

Use dedicated demo social accounts only. Do not use a customer’s account without
explicit content approval.

## 5. Five-concurrent rehearsal

Run the flow with five independent browser sessions:

1. Setup/login.
2. Connect one account.
3. Validate a draft.
4. Schedule a post for a safe future time.
5. Open history/queue.

Pass criteria:

- Zero 5xx responses.
- Each workspace sees only its own account.
- A second account on the same platform is rejected with `cloud_multi_account_pending`.
- No workspace can read another workspace’s queue/history.
- The server remains healthy after the run.

## 6. Grant narrative

Use this wording:

> “Relay Cloud currently gives every workspace one account per platform. Multi-account
> is the next release. For this grant we validated five concurrent workspaces end to
> end, and the architecture is designed to grow to 1,000 registered workspaces after
> the scaling phase.”

Do not present 3/10 account tiers as available today.

## 7. Rollback

- Keep a backup of the cloud database and tenant data.
- If the demo path fails, use the recorded fallback flow and clearly label it as recorded.
- Do not publish live during the demo without explicit approval for the exact content and account.
