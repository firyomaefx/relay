# Connect AI — customer onboarding

## What the customer sees

After approval and password setup, a customer is routed to **Connect AI** (`/#connect-ai`).

The screen is a three-step wizard:

1. **Choose AI** — Claude, ChatGPT, Grok, Manus, or “another AI”.
2. **Add Relay** — only the selected provider is shown, with 2–3 plain-language steps and one primary button:
   - Claude: **Add Relay to Claude**
   - ChatGPT / Grok / Manus: **Copy link & open …**
   - Other: **Copy link**
3. **Test** — one **Test connection** button; it checks the MCP handshake and runs `relay_accounts`. Success shows a green card, tool count, test-run result and example prompts.

The private link is created automatically in the background. It is not shown above the fold; it lives under **Technical details**, with Copy, Show, Create a new link and the full guide.

**Copy setup steps** copies one block with the URL and the exact Claude/ChatGPT/Claude Code/Codex instructions. It is a checklist, not auto-install: Claude and ChatGPT chat cannot add a connector from a pasted message. Claude web has a prefilled deep link; Claude Code and Codex accept a real one-line command.

The link is a capability URL. Anyone with it can act as the customer, so the UI warns, masks it, and supports rotation. Creating a new link replaces the previous Connect AI link.

The link is a capability URL. Anyone with it can act as the customer, so the UI warns, masks it, and supports rotation. Creating a new link replaces the previous Connect AI link.

## Provider notes

- **Claude**: the `Add to Claude` button opens the prefilled custom-connector dialog. If Claude asks for authentication, choose **No sign in** because the URL already carries the Relay token.
- **ChatGPT**: custom MCP connectors require Developer mode. Availability depends on plan/region; verify on the demo account.
- **Grok**: Grok may require OAuth instead of accepting a token URL. Test before the demo; the generic URL is the fallback. Add the exact Grok callback to Relay OAuth only after it is confirmed.
- **Manus**: use the Custom MCP / Direct configuration screen; the token URL needs no extra Authorization header.

## Demo flow

1. Approve the demo customer in the operator console.
2. Open the setup email and set the password.
3. The console lands on **Connect AI**.
4. Choose **Claude**.
5. Click **Add Relay to Claude**, then Add/Connect, then No sign in if asked.
6. Return to Relay and click **Test connection**; expect a green tool count.
7. Ask Claude: “Show my Relay accounts.” Then: “Draft a post for tomorrow and schedule it.”
8. Return to the Connect AI screen and show that the same flow applies to ChatGPT, Grok and Manus.

## Pre-flight

- Dedicated demo customer; no real customer data.
- Paid/developer-mode access for the providers used in the demo.
- Test Claude web and phone; ChatGPT Developer mode; Grok custom connector; Manus Custom MCP.
- Have one backup provider and a screen recording in case a provider UI changes.
- Rotate the link after the demo if it was shown on screen.

## Security

- The server stores only a hash of the link token.
- Creating a new link revokes the previous **Connect AI tab** link.
- The link is held in `sessionStorage` only for the current tab and cleared on logout.
- `/connect?token=...` uses `no-referrer`.
- Do not paste the link into public chats, screenshots, or issue trackers.
