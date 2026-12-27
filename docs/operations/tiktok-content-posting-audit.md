# TikTok Content Posting API audit

Relay can upload TikTok videos, but TikTok only allows **public automatic posting (Direct Post)**
after the developer app passes TikTok's Content Posting API audit. Until then TikTok returns
`unaudited_client_can_only_post_to_private_accounts`.

Relay does not bypass this gate. An unaudited direct post now fails with
`tiktok_audit_required`; it is not silently uploaded to the inbox. Explicit **Send to TikTok inbox
(draft)** mode is the only working path before approval.

## What the audit changes

| Before approval | After approval |
|---|---|
| Direct Post is rejected for public posts | Relay can auto-post to the profile |
| The composer should use Draft mode | Auto-post is the normal path |
| The creator finishes the post in TikTok | No manual TikTok step |

## Checklist

1. Open the TikTok developer app and enable **Content Posting API** / Direct Post.
2. Submit the app for the Content Posting API audit:
   <https://developers.tiktok.com/application/content-posting-api>.
3. Use the same TikTok account that Relay will publish to. Show the full flow in the screening
   video: connect through Relay, compose a video post, publish it, and show the result.
4. Confirm the scopes `user.info.basic`, `video.publish` and `video.upload` are granted on the
   account used for the test.
5. After approval, publish one real text-only video test through Relay. The result must be `ok`,
   `mode: direct`, and must **not** have a `v_inbox_file~` post id.
6. Keep one Draft-mode test result as evidence; drafts are still supported and are useful when the
   creator wants to finish in the TikTok app.

## Music and audio

- Put the song or voiceover **inside the video file** before uploading. Relay uploads a video that has
  audio byte for byte.
- A video with no audio can get a track from your own licensed library before upload. See
  [tiktok-music-library.md](tiktok-music-library.md). Relay ships no tracks and never generates audio.
- TikTok's current Content Posting API has no general song-picker field for video. `auto_add_music`
  applies to photo posts only.
- A TikTok Commercial Music Library (CML) song picker requires separate TikTok Business API access
  and `song_clip_id` support. It is not enabled in this release. Do not present the generated sound
  bed that older Relay versions produced as a song; it has been removed.
- The creator is responsible for music rights.

## Rollout note

Existing scheduled TikTok posts will use Auto-post by default after this change. Pause them or switch
them to Draft until the audit is approved. Do not enable Draft fallback silently; failed direct posts
must show the audit error so the operator can see the real blocker.
