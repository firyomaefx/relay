# Temporary registration → manual approval

Status: grant-demo only. Remove the public CTA after the demo.

## Flow

1. Visitor opens `/register`.
2. Enters name and email.
3. Request is stored as a pending waitlist entry.
4. Visitor gets a “registration received, pending review” email.
5. Operator opens `/cloud-admin` → Waitlist → Approve.
6. Approval creates the customer, connect token and one-time setup invite, and sends the setup email.
7. User sets a password from the setup link and enters the normal product (starter credit, one account per platform).

No account exists before approval.

## Required production settings

```text
RELAY_OPEN_REGISTRATION=1
RELAY_WAITLIST_AUTO_APPROVE=0
RELAY_WAITLIST_LIMIT=25
```

Registration mode ignores `RELAY_WAITLIST_AUTO_APPROVE` so a misconfiguration cannot auto-create accounts.

## Close registration

```text
RELAY_OPEN_REGISTRATION=0
```

The `/register` page redirects to `/waitlist`; the Register CTA hides through `/api/registration`.
Existing approved customers are unaffected.

## Verification

```bash
node --test tests/e2e/registration.test.mjs
```

Test with five browser profiles:

1. Register five different emails.
2. Confirm all five are pending and no customer exists.
3. Approve all five in `/cloud-admin`.
4. Open each setup link, set a password, log in.
5. Confirm starter credit and one account per platform.
6. Try a second account and confirm `cloud_multi_account_pending`.

## Safety

- Manual approval is mandatory.
- Honeypot and duplicate-email protection remain active.
- Registration limit is temporary; do not advertise open 1,000-user signup.
- Keep the setup links private.
