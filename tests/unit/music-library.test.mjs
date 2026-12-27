// REQ-016: licensed music for silent TikTok videos.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { addMusicToSilentVideo, loadMusicLibrary, pickTrack } from "../../packages/platforms/dist/music-library.js";
import { TikTokAdapter } from "../../packages/platforms/dist/index.js";

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;
const skip = hasFfmpeg ? false : "ffmpeg is not installed";
const TRACK = { file: "tone.wav", title: "Test tone", artist: "Relay tests", source: "generated", license: "CC0", allowsCommercialUse: true };

async function workspace(t, tracks = [TRACK]) {
  const dir = await mkdtemp(path.join(tmpdir(), "relay-music-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const music = path.join(dir, "music");
  await mkdir(music);
  if (tracks) await writeFile(path.join(music, "library.json"), JSON.stringify({ tracks }));
  const logs = [];
  return { dir, music, logs, ctx: { dataDir: dir, logger: (line) => logs.push(line) } };
}

function makeMedia(space, { audio = false, seconds = 3, name = "clip.mp4" } = {}) {
  const wav = path.join(space.music, "tone.wav");
  execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=1", wav]);
  const clip = path.join(space.dir, name);
  execFileSync("ffmpeg", [
    "-y", "-v", "error", "-f", "lavfi", "-i", `testsrc=size=160x120:rate=10:duration=${seconds}`,
    ...(audio ? ["-f", "lavfi", "-i", `sine=frequency=220:duration=${seconds}`] : []),
    ...(name.endsWith(".webm") ? ["-c:v", "libvpx"] : ["-pix_fmt", "yuv420p"]), clip,
  ]);
  return readFile(clip);
}

function probe(file) {
  return JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name:format=duration", "-of", "json", file]).toString());
}

const videoHash = (file) => execFileSync("ffmpeg", ["-v", "error", "-i", file, "-map", "0:v", "-c", "copy", "-f", "md5", "-"]).toString();

test("only complete, commercially licensed tracks inside the music folder are used", async (t) => {
  const space = await workspace(t, [
    TRACK,
    { ...TRACK, allowsCommercialUse: false },
    { ...TRACK, allowsCommercialUse: "true" },
    { ...TRACK, license: "" },
    { ...TRACK, file: "../secret.wav" },
    { ...TRACK, file: "..\\secret.wav" },
    { ...TRACK, file: "notes.txt" },
    { ...TRACK, file: "missing.wav" },
    null,
  ]);
  await writeFile(path.join(space.music, "tone.wav"), "x");
  await writeFile(path.join(space.dir, "secret.wav"), "x");
  const tracks = await loadMusicLibrary(space.dir, space.ctx.logger);
  assert.deepEqual(tracks.map((track) => track.file), ["tone.wav"]);
  assert.equal(space.logs.length, 8);
});

test("a missing or broken library changes nothing", async (t) => {
  const video = { buffer: Buffer.from("video"), mimeType: "video/mp4", filename: "a.mp4" };
  const none = await workspace(t, null);
  const first = await addMusicToSilentVideo(none.ctx, video);
  assert.equal(first.video.buffer, video.buffer);
  assert.deepEqual(first.music, { added: false, reason: "no_library" });
  await writeFile(path.join(none.music, "library.json"), "{not json");
  assert.equal((await addMusicToSilentVideo(none.ctx, video)).music.reason, "no_library");
  assert.match(none.logs.join(" "), /not valid JSON/);
});

test("the same video always gets the same track", () => {
  const tracks = Array.from({ length: 5 }, (_, index) => ({ ...TRACK, file: `${index}.mp3` }));
  const clip = Buffer.from("clip-one");
  assert.equal(pickTrack(tracks, clip), pickTrack(tracks, Buffer.from("clip-one")));
  const used = new Set(Array.from({ length: 60 }, (_, index) => pickTrack(tracks, Buffer.from(`clip-${index}`)).file));
  assert.equal(used.size, 5, "different videos spread across the library");
});

for (const [name, mimeType, codec] of [["clip.mp4", "video/mp4", "aac"], ["clip.webm", "video/webm", "opus"]]) {
  test(`a silent ${mimeType} gets music for its full length with the picture untouched`, { skip }, async (t) => {
    const space = await workspace(t);
    const buffer = await makeMedia(space, { name });
    const { video, music } = await addMusicToSilentVideo(space.ctx, { buffer, mimeType, filename: name });
    assert.deepEqual(music, { added: true, title: "Test tone", artist: "Relay tests", source: "generated", license: "CC0" });
    const out = path.join(space.dir, `out-${name}`);
    await writeFile(out, video.buffer);
    const info = probe(out);
    assert.equal(info.streams.find((stream) => stream.codec_type === "audio")?.codec_name, codec);
    assert.ok(Math.abs(Number(info.format.duration) - 3) < 0.3, `duration ${info.format.duration}`);
    assert.equal(videoHash(out), videoHash(path.join(space.dir, name)));
  });
}

test("a video that already has audio, or music turned off, is returned byte for byte", { skip }, async (t) => {
  const space = await workspace(t);
  const buffer = await makeMedia(space, { audio: true });
  const video = { buffer, mimeType: "video/mp4", filename: "clip.mp4" };
  const kept = await addMusicToSilentVideo(space.ctx, video);
  assert.equal(kept.video.buffer, buffer);
  assert.equal(kept.music.reason, "has_audio");
  assert.equal((await addMusicToSilentVideo(space.ctx, video, false)).music.reason, "off");
});

test("an unreadable video or track still uploads the original", { skip }, async (t) => {
  const space = await workspace(t);
  const silent = await makeMedia(space);
  const broken = { buffer: Buffer.from("not a video"), mimeType: "video/mp4", filename: "x.mp4" };
  const first = await addMusicToSilentVideo(space.ctx, broken);
  assert.equal(first.video.buffer, broken.buffer);
  assert.equal(first.music.reason, "failed");
  await writeFile(path.join(space.music, "tone.wav"), "not audio");
  const second = await addMusicToSilentVideo(space.ctx, { buffer: silent, mimeType: "video/mp4", filename: "clip.mp4" });
  assert.equal(second.video.buffer, silent);
  assert.equal(second.music.reason, "failed");
});

test("a TikTok draft uploads the mixed file with matching sizes and reports the track", { skip }, async (t) => {
  const space = await workspace(t);
  const buffer = await makeMedia(space);
  let init;
  const chunks = [];
  const fetchStub = async (url, options = {}) => {
    if (String(url).includes("/inbox/video/init/")) {
      init = JSON.parse(options.body);
      return Response.json({ data: { publish_id: "draft-1", upload_url: "https://upload.test/draft" } });
    }
    if (String(url).startsWith("https://upload.test/")) chunks.push(Buffer.from(options.body));
    return Response.json({});
  };
  const ctx = {
    ...space.ctx, env: {}, fetch: fetchStub, now: () => new Date(), forceMock: false, publicMediaBaseUrl: null,
    mediaPublicUrl: () => null, credentials: () => ({ clientId: "id", clientSecret: "secret" }),
    readMedia: async () => ({ buffer, mimeType: "video/mp4", filename: "clip.mp4" }),
  };
  const result = await new TikTokAdapter().publish(ctx, {
    account: { id: "a", platform: "tiktok", handle: "demo", mode: "live" },
    tokens: { accessToken: "token" },
    post: { platform: "tiktok", parts: [{ text: "Hello", media: [{ kind: "video", path: "clip.mp4" }] }], options: { tiktokMode: "draft" } },
  });
  const uploaded = Buffer.concat(chunks);
  assert.notDeepEqual(uploaded, buffer);
  assert.equal(init.source_info.video_size, uploaded.length);
  assert.equal(result.details.music.added, true);
  assert.equal(result.details.music.title, "Test tone");
});
