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
2. Select the Relay Meta app.
3. Add permissions: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`.
4. Click **Generate Access Token** and approve the Page.
5. Call `GET /me/accounts` with `fields=id,name,access_token`.
6. Copy the target Page’s `id` and `access_token`.
7. For a long-lived token, exchange the short-lived User token for a long-lived User token first,
   then call `/me/accounts` again and copy the resulting Page token.

Do not paste a personal User token. Relay rejects a token whose `/me` identity is not the Page ID.

## Connect in Relay

1. Open **Accounts** in the Relay console.
2. On **Facebook Page**, choose **Connect Facebook Page**.
3. Enter the Page ID and Page access token.
4. Relay verifies the token against Graph API `GET /me?fields=id,name,picture{url}` and stores it
   encrypted with the account.
5. Publish a text or media test post.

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
