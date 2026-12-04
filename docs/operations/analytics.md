# Post analytics — free platform APIs

Home shows a **Performance** card using only official free APIs. X is excluded because its API reads are paid in 2026.

| Platform | API | Metrics | Requirement |
|---|---|---|---|
| YouTube | YouTube Data API v3 | views, likes, comments | existing `youtube.readonly`; 10,000 units/day, `videos.list` is 1 unit per 50 IDs |
| TikTok | Display API `/v2/video/query/` | views, likes, comments, shares | `video.list`; user reconnect and TikTok approval |
| Threads | Insights `/{media-id}/insights` | views, likes, replies, reposts, quotes, shares | `threads_manage_insights`; user reconnect and Meta App Review for non-testers |
| Instagram | Insights `/{media-id}/insights` | views, reach, likes, comments, saved, shares | professional account; `instagram_business_manage_insights`; reconnect and App Review |

## Enabling the new scopes

The scopes are behind env flags so an unapproved scope cannot break normal sign-in:

```bash
THREADS_REQUEST_INSIGHTS_SCOPE=1
INSTAGRAM_REQUEST_INSIGHTS_SCOPE=1
TIKTOK_REQUEST_VIDEO_LIST=1
```

Set the flags, restart the console/MCP, then reconnect the affected account from **Accounts**. Until then Home shows **Reconnect to see insights** for that platform.

## Caching and refresh

- Snapshots are cached for 10 minutes in `db.json`.
- Home loads cached data and refreshes when stale.
- **Refresh** forces a new pull.
- Failed permission checks are shown as `needs_reconnect`, never as zero views.
- Metrics may lag 24–48 hours on Meta; the card shows lifetime totals for posts published in the selected window.

## X

X public/non-public metrics exist, but X API reads are paid in 2026. Relay does not buy or call them in this free phase; the card reports **X analytics needs a paid API plan** only when X posts are present.
