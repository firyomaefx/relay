# Handover Notes — Relay One-Click MCP Connector

## State

- All 10 WPs accepted; WP-09 accepted with owner exceptions.
- G3 and G4 proposed; G5 pending approval.
- Full suite: 197 passed, 0 failed.
- No GCP acceptance VM is running; both were deleted.

## Artifacts

- Connector exe: `apps/connector/dist/relay-connector.exe`
- Installer: `apps/connector/dist/installer/RelayConnectorSetup.exe`
- Installer SHA-256: `70E9379079D710BE2B9B5B6144BF04C677C462F844C67DB660CC6AB7B9E5E35B`
- Connector docs: `docs/connector.md`
- Acceptance: `pmp/artifacts/05-acceptance.md`
- Manifest: `pmp/artifacts/05-delivery-manifest.json`

## Open risks / exceptions

1. Exact Windows 10/11 desktop not tested; GCP only has Windows Server.
2. Authenticated Auto client `Connected` under 60 seconds not tested; Claude Code stops at “Needs authentication” without a Relay session.
3. Manual keyboard pass not run; only a static accessibility contract test.
4. No code-signing certificate; SmartScreen may warn.
5. `--register-protocol` helper still fails with `reg.exe: Access is denied` on the host; installer registration is proven.

## How to finish acceptance

1. Use a Windows 10/11 desktop VM.
2. Create a real Relay connect session and install the packaged Connector.
3. Install Claude Code or Claude Desktop, approve consent, authenticate, and time until Connected.
4. Run the keyboard-only pass.
5. Re-run `npm test`, update `docs/acceptance-wp09.md`, and request the gates.

## Gates

Human-only commands:

```
/pmp approve G3
/pmp approve G4
/pmp approve G5
```
