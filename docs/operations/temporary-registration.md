# Temporary registration → manual approval

Status: grant-demo only. No account exists until the operator approves.

## Flow

1. Visitor opens `/register`.
2. Enters name, email, password and password confirmation.
3. Password is hashed; a pending registration is stored. No customer exists.
4. User receives a verification link and verifies the email.
5. Status becomes `pending_approval`.
6. Operator opens `/cloud-admin` → **Registrations** → **Approve**.
7. Approval creates the customer, stores the already-hashed password, creates the connect token, and sends an approval email.
8. User signs in at `/customer-login` with the **same email and password used at registration**.

No setup link. No second password step.

## Required production settings

```text
RELAY_OPEN_REGISTRATION=1
RELAY_WAITLIST_AUTO_APPROVE=0
RELAY_WAITLIST_LIMIT=25
RELAY_REGISTRATION_LIMIT=25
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
node --test tests/e2e/registration-flow.test.mjs
```

The test covers five concurrent registrations, email verification, admin approval,
customer creation and password hashing. It also confirms no customer exists before approval.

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
