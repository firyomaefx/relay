# Lessons Learned — Relay One-Click MCP Connector

1. **Installer proof needs a real Windows machine.** Unit tests cannot validate HKCU `relay://` registration or the uninstaller. GCP Windows Server 2022 was sufficient for the installer path and cost only a short-lived small VM.
2. **GCP has no Windows 10/11 desktop image.** Server 2022 is a good clean-Windows proxy for installer mechanics, but it is not a substitute for the exact desktop OS.
3. **Claude Code is the easiest Auto client to prove headlessly.** `claude mcp add` writes `.claude.json` without a login; the final `Connected` state still needs a real Relay session.
4. **Node SEA registry access can fail independently of the installer.** `relay-connector.exe --register-protocol` returned `reg.exe: Access is denied` on the host, while the installer's direct HKCU write worked. Make the installer the registration source of truth.
5. **QEMU on Windows Home was not viable.** The Windows guest firmware crashed; do not spend build time on a local QEMU Windows VM when a cloud Windows VM is available.
6. **The consent page must call the adapters.** Detection and adapters were ready before the page was wired; finish the product path before claiming acceptance.

## What to do first next time

- Provision the exact client OS before scheduling acceptance.
- Have a real Relay session/account ready before the VM run.
- Treat owner-accepted exceptions as risks, never as verified evidence.
