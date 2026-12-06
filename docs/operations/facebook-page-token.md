# Connect a Facebook Page with a Page token

This is the fastest way to publish to a Page you administer while the Meta app is still in
development. It uses the official Graph API; it is not a bypass for publishing to other people’s
Pages.

## Before you start

- You are an admin of the Facebook Page.
- You are an admin/developer/tester on the Meta app used in Graph API Explorer.
- `RELAY_ENABLE_FACEBOOK=1` is set and the console is running without `RELAY_MOCK=1`.
- You can generate a **Page access token**, not a personal User access token.

## Get the Page ID and Page token

1. Open [Graph API Explorer](https://developers.facebook.com/tools/explorer/).
2. Select the Relay Meta app. In this workspace it is **Relay Threads**.
3. Add permissions: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`.
4. Click **Generate Access Token** and approve the Facebook dialog.
5. In the Page-access step, choose **Opt in to current Pages only** and select the
   **Duit Poket** Page. Do not grant access to every current and future Page.
6. After approval, open the **User or Page** dropdown in the right-hand panel and choose
   **Duit Poket**. The Access Token field now contains a **Page access token**, not the user token.
7. Click **Copy Token**. Do not paste the token into chat, a document, or a shell command.

The Page ID is the numeric id shown next to the Page in the Facebook Page-selection dialog
(for Duit Poket in this workspace: `1396453303540924`). You can also retrieve it with
`GET /me/accounts?fields=id,name,access_token`; the `id` and `access_token` on the Duit Poket
record are the values to use.

For a long-lived token, use the [Access Token Debugger](https://developers.facebook.com/tools/debug/accesstoken/)
to extend the user token before selecting the Page token. A Page token can still be revoked by
removing the Page admin role, changing the Facebook password, or removing the app from Business
Integrations.

Do not paste a personal User token. Relay rejects a token whose `/me` identity is not the Page ID.

## Connect in Relay

1. Open **Accounts** in the Relay console.
2. On **Facebook Page**, choose **Connect Facebook Page**.
3. Enter the Page ID (`1396453303540924` for Duit Poket).
4. Click the **Page access token** field and paste with `Ctrl+V`; do not type or reveal the token.
5. Optionally set the label to `Duit Poket`.
6. Click **Connect Page**.

Relay verifies the token against Graph API `GET /me?fields=id,name,picture{url}` and stores it
encrypted with the account. The card should change to **Live / Connected** with the Duit Poket
name and the three Page scopes.

**Verified for Duit Poket on 2026-12-06** with the Relay Threads Meta app. The Page token was not
recorded in this document.

After connecting, overwrite the system clipboard with harmless text; do not leave the Page token
on the clipboard.

## Common errors

| Error | Fix |
|---|---|
| `facebook_page_token_invalid` | The token is invalid, expired, a User token, or belongs to another Page. Generate a Page token for the exact Page ID. |
| `facebook_page_permission` | The app/Page is missing `pages_manage_posts`, or the Page admin role was removed. Reconnect with a fresh Page token. |
| `facebook_credentials_missing` | The **Sign in with Facebook** OAuth path has no `FACEBOOK_CLIENT_ID` / `FACEBOOK_CLIENT_SECRET`. Use the Page-token path or configure the Meta app. |
| `facebook_disabled` | Set `RELAY_ENABLE_FACEBOOK=1` and restart the console/MCP. |

## Security

The Page token is a credential. Relay stores it encrypted with the account and never returns it in
API responses, UI, or history. A Page token can be invalidated by changing the admin/password or
revoking the app; generate a new token and reconnect if that happens.

## OAuth / App Review for customer Pages

For Pages owned by other people, complete Meta Business Verification and App Review for
`pages_show_list`, `pages_read_engagement` and `pages_manage_posts`; configure a Facebook Login for
Business configuration (`FACEBOOK_CONFIG_ID`) and use **Sign in with Facebook instead**. The
Page-token path is an owner/beta fallback, not a replacement for App Review.
