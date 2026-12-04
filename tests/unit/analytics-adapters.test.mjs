
import assert from "node:assert/strict";
import test from "node:test";
import { YouTubeAdapter } from "../../packages/platforms/dist/adapters/youtube.js";

function context(responseBody) {
  return {
    dataDir: "/tmp",
    env: {},
    fetch: async () => new Response(JSON.stringify(responseBody), { status: 200, headers: { "content-type": "application/json" } }),
    logger: () => undefined,
    readMedia: async () => ({ bytes: Buffer.alloc(0), contentType: "application/octet-stream" }),
    mediaPublicUrl: () => null,
    credentials: () => ({}),
    now: () => new Date("2026-12-04T00:00:00.000Z"),
  };
}

test("YouTube metrics normalize statistics for requested post ids", async () => {
  const adapter = new YouTubeAdapter();
  const result = await adapter.fetchMetrics(context({
    items: [
      { id: "vid123", statistics: { viewCount: "1240", likeCount: "84", commentCount: "9" } },
    ],
  }), {
    account: { id: "youtube:demo" },
    tokens: { accessToken: "token" },
    posts: [{ postId: "vid123", url: "https://youtube.com/watch?v=vid123" }],
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].platform, "youtube");
  assert.equal(result[0].postId, "vid123");
  assert.equal(result[0].views, 1240);
  assert.equal(result[0].likes, 84);
  assert.equal(result[0].comments, 9);
  assert.equal(result[0].url, "https://youtube.com/watch?v=vid123");
});
