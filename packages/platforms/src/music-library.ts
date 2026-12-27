// Licensed background music for silent TikTok videos.
//
// Relay never invents audio and never ships tracks. The operator puts files in
// <data dir>/music and lists them in library.json with their licence. A track is
// used only when that entry says commercial use is allowed. No library, no
// change: the video is uploaded exactly as supplied.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { AdapterContext, MediaBlob } from "@relay/core";

const run = promisify(execFile);
const FFMPEG_TIMEOUT_MS = 180_000;
const AUDIO_EXTENSIONS = new Set([".mp3", ".m4a", ".aac", ".wav", ".ogg", ".flac"]);
/** Container per input type, so the video stream can be copied without re-encoding. */
const CONTAINERS: Record<string, { extension: string; audioCodec: string; flags: string[] }> = {
  "video/mp4": { extension: "mp4", audioCodec: "aac", flags: ["-movflags", "+faststart"] },
  "video/quicktime": { extension: "mov", audioCodec: "aac", flags: ["-movflags", "+faststart"] },
  "video/webm": { extension: "webm", audioCodec: "libopus", flags: [] },
};

export interface MusicTrack {
  file: string;
  title: string;
  artist?: string;
  source: string;
  license: string;
}

export type MusicResult =
  | { added: true; title: string; artist?: string; source: string; license: string }
  | { added: false; reason: "off" | "no_library" | "has_audio" | "unsupported_format" | "ffmpeg_missing" | "failed" };

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Tracks that exist on disk and carry a complete licence record. */
export async function loadMusicLibrary(dataDir: string, log: (message: string) => void = () => undefined): Promise<MusicTrack[]> {
  const dir = path.join(dataDir, "music");
  let raw: string;
  try {
    raw = await readFile(path.join(dir, "library.json"), "utf8");
  } catch {
    return [];
  }
  let entries: unknown;
  try {
    entries = (JSON.parse(raw) as { tracks?: unknown })?.tracks;
  } catch {
    log("Music library ignored: library.json is not valid JSON.");
    return [];
  }
  if (!Array.isArray(entries)) {
    log('Music library ignored: library.json needs a "tracks" list.');
    return [];
  }
  const tracks: MusicTrack[] = [];
  for (const entry of entries as Array<Record<string, unknown> | null>) {
    const file = text(entry?.file);
    const title = text(entry?.title);
    const source = text(entry?.source);
    const license = text(entry?.license);
    const artist = text(entry?.artist);
    // Names only: a track can never point outside the music folder.
    if (!file || file !== path.basename(file) || file.includes("\\") || !AUDIO_EXTENSIONS.has(path.extname(file).toLowerCase())) {
      log("Music track skipped: file must be an audio file name inside the music folder.");
      continue;
    }
    if (!title || !source || !license || entry?.allowsCommercialUse !== true) {
      log(`Music track skipped (${file}): title, source, license and allowsCommercialUse: true are required.`);
      continue;
    }
    const found = await stat(path.join(dir, file)).then((info) => info.isFile() && info.size > 0, () => false);
    if (!found) {
      log(`Music track skipped (${file}): the file is missing or empty.`);
      continue;
    }
    tracks.push({ file, title, source, license, ...(artist ? { artist } : {}) });
  }
  return tracks;
}

/** The same video always gets the same track, so a retry uploads identical audio. */
export function pickTrack(tracks: readonly MusicTrack[], video: Buffer): MusicTrack | undefined {
  if (tracks.length === 0) return undefined;
  const digest = createHash("sha256").update(video).digest();
  return tracks[digest.readUInt32BE(0) % tracks.length];
}

function missingBinary(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "ENOENT";
}

/**
 * Add a licensed track to a video that has no audio stream. The picture is
 * copied, not re-encoded. Any problem returns the original video: music must
 * never be the reason a scheduled post does not go out.
 */
export async function addMusicToSilentVideo(
  ctx: Pick<AdapterContext, "dataDir" | "logger">,
  video: MediaBlob,
  enabled = true,
): Promise<{ video: MediaBlob; music: MusicResult }> {
  const unchanged = (reason: Extract<MusicResult, { added: false }>["reason"]) => ({ video, music: { added: false as const, reason } });
  if (!enabled) return unchanged("off");
  if (video.buffer.length === 0) return unchanged("unsupported_format");
  const track = pickTrack(await loadMusicLibrary(ctx.dataDir, ctx.logger), video.buffer);
  if (!track) return unchanged("no_library");
  const container = CONTAINERS[video.mimeType];
  if (!container) return unchanged("unsupported_format");

  let dir: string | undefined;
  try {
    dir = await mkdtemp(path.join(tmpdir(), "relay-music-"));
    const source = path.join(dir, `source.${container.extension}`);
    const output = path.join(dir, `output.${container.extension}`);
    await writeFile(source, video.buffer);

    const probe = await run(
      "ffprobe",
      ["-v", "error", "-show_entries", "stream=codec_type:format=duration", "-of", "json", source],
      { timeout: FFMPEG_TIMEOUT_MS },
    );
    const info = JSON.parse(probe.stdout) as { streams?: Array<{ codec_type?: string }>; format?: { duration?: string } };
    if (info.streams?.some((stream) => stream.codec_type === "audio")) return unchanged("has_audio");
    const duration = Number(info.format?.duration);
    if (!Number.isFinite(duration) || duration <= 0) return unchanged("failed");

    const fade = Math.min(1, duration / 4);
    await run(
      "ffmpeg",
      [
        "-y", "-v", "error",
        "-i", source,
        "-stream_loop", "-1", "-i", path.join(ctx.dataDir, "music", track.file),
        "-map", "0:v:0", "-map", "1:a:0",
        "-c:v", "copy",
        "-af", `loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=in:st=0:d=${fade.toFixed(3)},afade=t=out:st=${(duration - fade).toFixed(3)}:d=${fade.toFixed(3)}`,
        "-c:a", container.audioCodec, "-b:a", "160k", "-ar", "48000", "-ac", "2",
        "-t", duration.toFixed(3),
        ...container.flags,
        output,
      ],
      { timeout: FFMPEG_TIMEOUT_MS },
    );
    const buffer = await readFile(output);
    if (buffer.length === 0) return unchanged("failed");
    const { title, artist, source: trackSource, license } = track;
    return { video: { ...video, buffer }, music: { added: true, title, ...(artist ? { artist } : {}), source: trackSource, license } };
  } catch (error) {
    if (missingBinary(error)) {
      ctx.logger("TikTok music skipped: ffmpeg/ffprobe is not installed on this host.");
      return unchanged("ffmpeg_missing");
    }
    ctx.logger(`TikTok music skipped (${track.file}): ${error instanceof Error ? error.message.split("\n")[0] : "unknown error"}`);
    return unchanged("failed");
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
