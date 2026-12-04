# Connect AI — customer onboarding

## What the customer sees

After approval and password setup, a customer is routed to **Connect AI** (`/#connect-ai`).

The screen:

1. Creates a private Relay connection link automatically.
2. Shows one masked URL with **Copy link**, **Show**, **New link** and **Full guide**.
3. Offers provider shortcuts:
   - **Claude** — prefilled custom-connector link; fastest path.
   - **ChatGPT** — Developer mode → Add custom MCP server → paste URL → No authentication.
   - **Grok** — Connectors → New Connector → Custom → paste URL.
   - **Manus** — Settings → Integrations → Custom MCP Servers → Add Server.
   - **Any other AI** — paste the same URL as a remote Streamable HTTP MCP server.
4. Offers **Test connection**, which calls the MCP endpoint's `initialize` + `tools/list` and shows the tool count.
5. Shows example prompts after verification.
6. Allows **I’ll do this later** to dismiss onboarding.

The link is a capability URL. Anyone with it can act as the customer, so the UI warns, masks it, and supports rotation.

## Provider notes

- **Claude**: the `Add to Claude` button opens the prefilled custom-connector dialog. If Claude asks for authentication, choose **No sign in** because the URL already carries the Relay token.
- **ChatGPT**: custom MCP connectors require Developer mode. Availability depends on plan/region; verify on the demo account.
- **Grok**: Grok may require OAuth instead of accepting a token URL. Test before the demo; the generic URL is the fallback. Add the exact Grok callback to Relay OAuth only after it is confirmed.
- **Manus**: use the Custom MCP / Direct configuration screen; the token URL needs no extra Authorization header.

## Demo flow

1. Approve the demo customer in the operator console.
2. Open the setup email and set the password.
3. The console lands on **Connect AI**.
4. Wait for “Link ready”.
5. Click **Add to Claude**, then Add/Connect, then No sign in if asked.
6. Return to Relay and click **Test connection**; expect a green tool count.
7. Ask Claude: “Show my Relay accounts.” Then: “Draft a post for tomorrow and schedule it.”
8. Return to the Connect AI screen and show that the same link is used by ChatGPT, Grok and Manus cards.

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
