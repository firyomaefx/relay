# TikTok music library

TikTok's API cannot attach a song to a video, so music has to be inside the file. Relay can add a
track to videos that have **no audio** just before upload, for both Direct Post and inbox drafts.

Relay ships no music. Until you add tracks, nothing changes and silent videos stay silent.

## Set up

1. Create a `music` folder in the Relay data directory. On the server that is
   `/var/lib/relay/.data/music`. Each cloud customer has a separate data directory, so your tracks
   are never used in their videos.
2. Copy audio files into it: `.mp3`, `.m4a`, `.aac`, `.wav`, `.ogg` or `.flac`.
3. Add `library.json` next to them:

```json
{
  "tracks": [
    {
      "file": "calm-morning.mp3",
      "title": "Calm Morning",
      "artist": "Artist name",
      "source": "https://where-you-got-it.example/track",
      "license": "Name of the licence",
      "allowsCommercialUse": true
    }
  ]
}
```

`file`, `title`, `source`, `license` and `allowsCommercialUse: true` are required. A track without them
is skipped and the reason is logged. Changes apply to the next post; no restart is needed.

## Choosing tracks

- Read the licence. It must allow commercial use on social media, including TikTok.
- Do not use a track that needs a credit in the caption. Relay does not add credits.
- A song from TikTok's in-app library or a streaming service is not licensed for this.
- You are responsible for the rights. Keep proof of each licence.

## What Relay does

- The same video always gets the same track, so a retry sends identical audio.
- The track loops or is cut to the video's length, is levelled to -16 LUFS, and fades in and out.
- The picture is copied, not re-encoded.
- If ffmpeg is missing or mixing fails, the original video is uploaded and the post still goes out.
- A video with an audio stream is left alone, even if that stream is silent.

Turn it off for one post with the **Silent videos** switch in the composer, or with
`options.tiktok.tiktokVideoMusic: false`.

## Checking a post

`details.music` in the TikTok result shows the track that was added, or why none was:
`off`, `no_library`, `has_audio`, `unsupported_format`, `ffmpeg_missing` or `failed`.
