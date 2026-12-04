# Temporary registration → manual approval

Status: grant-demo only. No account exists until the operator approves.

## Flow

1. Visitor opens `/register`.
2. Enters name, email, password and password confirmation.
3. Password is hashed; a pending registration is stored. No customer exists.
4. User receives a verification link and verifies the email.
5. Status becomes `pending_approval`.
6. Relay emails the operator a **registration awaiting approval** message. It contains a signed, 7-day link to `/approve-registration`.
7. Operator opens that link on any device and clicks **Approve registration** — no admin password is required. The link can also reject.
8. Operator can still use `/cloud-admin` → **Registrations** → **Approve** as a fallback.
9. Approval creates the customer, stores the already-hashed password, creates the connect token, and sends an approval email.
10. User signs in at `/customer-login` with the **same email and password used at registration**.

No setup link. No second password step.

## Required production settings

```text
RELAY_OPEN_REGISTRATION=1
RELAY_WAITLIST_AUTO_APPROVE=0
RELAY_WAITLIST_LIMIT=25
RELAY_REGISTRATION_LIMIT=25
RELAY_REGISTRATION_APPROVAL_SECRET=<32+ char random value>
# Optional. Defaults to the address in RELAY_EMAIL_FROM (hello@relay.duitpoket.fun).
# RELAY_OPERATOR_EMAIL=you@example.com
```

Registration is independent of the old waitlist and does not use waitlist auto-approval.
Existing waitlist/setup-link customers continue to work.

## Close registration

```text
RELAY_OPEN_REGISTRATION=0
```

`/register` redirects to `/waitlist`; the Register CTA hides through `/api/registration`.
Existing approved customers are unaffected.

## Verification

```bash
node --test tests/e2e/registration-flow.test.mjs tests/e2e/registration-approval-email.test.mjs
```

The tests cover five concurrent registrations, email verification, operator notification,
signed-link approval, admin approval, customer creation and password hashing. They also confirm
no customer exists before approval.

## Notification and approval links

When a registration moves to `pending_approval`, Relay emails the operator:

- applicant name, email and registration time
- a **Review and approve** link to `/approve-registration#token=...`
- a `/cloud-admin` fallback

The link is a bearer credential, expires in 7 days, and does not require an admin
login. The page only reads on load; approval and rejection are explicit POST actions.
Tokens are kept in the URL fragment, so they are not sent in HTTP request paths or
access logs. Do not forward the email.

Existing `pending_approval` rows are backfilled by the startup notification sweep,
so a registration that was verified before this feature was deployed still gets one.

## Admin approval

`/cloud-admin` → **Registrations**

- **Waiting for approval** — email verified; approve or reject.
- **Email unverified** — cannot be approved; user must verify.
- **Approved** — customer created; login enabled.
- **Rejected** — no customer created.

Approval sends the sign-in email with `/customer-login`. If email fails, the
approval result shows the login URL for manual delivery.

## Safety

- Password hashed before storage; never plaintext.
- No account or product access before approval.
- Verification token expires in 24 hours.
- Duplicate email blocked across pending registrations and existing customers.
- Rate limit and honeypot enabled.
- Registration limit is temporary; do not advertise open 1,000-user signup.
