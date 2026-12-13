import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { LinkedInService, LinkedInStore, coachPost, planByCode } from "../../packages/linkedin/dist/index.js";
import { createSubscriptionCheckout } from "../../apps/web/dist/billing.js";
import { cleanupTempDir, makeTempDir } from "../helpers.mjs";

test("LinkedIn coach flags weak hooks and engagement bait", () => {
  const weak = coachPost({ hook: "Hi", body: "Short post", cta: "", format: "text", hasExternalLink: false, hashtags: [] });
  assert.ok(weak.score < 70);
  assert.ok(weak.issues.some((issue) => issue.code === "hook_short"));
  assert.ok(weak.issues.some((issue) => issue.code === "cta_missing"));
  const bait = coachPost({ hook: "A concrete story about a client result with numbers", body: "Comment YES if you agree and tag someone.", cta: "Follow for more", format: "text", hasExternalLink: false, hashtags: [] });
  assert.ok(bait.issues.some((issue) => issue.code === "engagement_bait"));
});

test("LinkedIn Studio stores settings, metrics and plan entitlement", async () => {
  const dir = await makeTempDir("relay-linkedin-studio-");
  const store = LinkedInStore.open(path.join(dir, "linkedin.sqlite"));
  try {
    const service = new LinkedInService(store);
    const settings = service.saveSettings({ niche: "B2B automation", audience: "Malaysian SME founders", offer: "Practical automation audits", cadencePerWeek: 3 });
    assert.equal(settings.niche, "B2B automation");
    service.addMetric({ postId: "urn:li:share:1", impressions: 1000, reactions: 20, comments: 4, shares: 1, followers: 1200, source: "manual" });
    const report = service.weeklyReport();
    assert.equal(report.postsTracked, 1);
    assert.equal(report.totals.impressions, 1000);
    assert.equal(report.source, "manual");

    assert.equal(service.getEntitlement().active, false);
    assert.equal(planByCode("pro").includedPosts, 60);
    store.setSubscription({ plan: "pro", status: "active", currentPeriodEnd: new Date(Date.now() + 86400000).toISOString() });
    const entitlement = service.getEntitlement();
    assert.equal(entitlement.active, true);
    assert.equal(entitlement.canUseDocument, true);
    assert.equal(entitlement.postsLimit, 60);
    const audit = service.profileAudit(service.getSettings());
    assert.ok(audit.some((item) => item.key === "headline"));
  } finally {
    store.close();
    await cleanupTempDir(dir);
  }
});

test("LinkedIn subscription checkout uses Stripe subscription mode", async () => {
  const original = globalThis.fetch;
  let body = "";
  globalThis.fetch = async (_url, init) => {
    body = String(init.body);
    return new Response(JSON.stringify({ id: "cs_test", url: "https://checkout.example/session" }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const session = await createSubscriptionCheckout(
      { secretKey: "sk_test", webhookSecret: "whsec", currency: "usd", successUrl: "https://relay.example/success", cancelUrl: "https://relay.example/cancel", apiBase: "https://api.stripe.com" },
      { customerId: "cust_1", plan: "pro", amountCents: 2900, productName: "Relay LinkedIn Pro", baseUrl: "https://relay.example" },
    );
    assert.equal(session.id, "cs_test");
    const form = new URLSearchParams(body);
    assert.equal(form.get("mode"), "subscription");
    assert.equal(form.get("line_items[0][price_data][recurring][interval]"), "month");
    assert.equal(form.get("subscription_data[metadata][kind]"), "linkedin");
    assert.equal(form.get("metadata[plan]"), "pro");
  } finally {
    globalThis.fetch = original;
  }
});