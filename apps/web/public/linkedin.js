(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const state = { workspace: null, media: null, report: null };

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] || char));
  }

  async function api(path, options = {}) {
    const response = await fetch(path, {
      credentials: "same-origin",
      ...options,
      headers: { "content-type": "application/json", ...(options.headers || {}) },
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) throw new Error(body?.error || `Request failed (${response.status})`);
    return body;
  }

  function setText(id, text, isError = false) {
    const el = $(id);
    if (!el) return;
    el.textContent = text || "";
    el.className = isError ? "error" : "ok";
  }

  function metricCard(label, value, hint = "") {
    return `<div class="metric"><span>${esc(label)}</span><b>${esc(value)}</b>${hint ? `<span>${esc(hint)}</span>` : ""}</div>`;
  }

  function latestPlan() {
    return state.workspace?.entitlement?.plan ?? null;
  }

  function applyWorkspace(data) {
    state.workspace = data;
    const settings = data.settings || {};
    $("niche").value = settings.niche || "";
    $("audience").value = settings.audience || "";
    $("offer").value = settings.offer || "";
    $("tone").value = settings.tone || "direct";
    $("cadence").value = settings.cadencePerWeek || 3;
    $("goals").value = (settings.goals || []).join(", ");
    const account = data.account;
    $("accountLine").textContent = account
      ? `LinkedIn account: ${account.displayName || account.handle} · ${account.mode}`
      : "No LinkedIn account connected. Connect one from Accounts before publishing.";
    const entitlement = data.entitlement || {};
    $("planLine").innerHTML = entitlement.active
      ? `<span class="pill">${esc(entitlement.plan?.name)}</span> ${entitlement.postsUsed}/${entitlement.postsLimit} posts this month`
      : `<span class="pill">Free / prepaid</span> Studio plan inactive. Text and image posts use prepaid credit.`;
    const report = data.report || {};
    $("metrics").innerHTML = [
      metricCard("Tracked posts", report.postsTracked ?? 0),
      metricCard("Impressions", report.totals?.impressions ?? 0),
      metricCard("Comments", report.totals?.comments ?? 0),
      metricCard("Followers", report.totals?.followers ?? 0),
    ].join("");
    $("calendar").innerHTML = calendarHtml(data);
    $("report").innerHTML = reportHtml(report);
    $("plans").innerHTML = plansHtml(data.plans || [], entitlement);
    const document = $("documentFile");
    if (document) document.disabled = !entitlement.canUseDocument;
    if (!entitlement.canUseDocument && $("format").value === "document") $("format").value = "text";
    $("format").querySelector('option[value="document"]').textContent = entitlement.canUseDocument
      ? "Document carousel (PDF)"
      : "Document carousel (requires Pro)";
  }

  function calendarHtml(data) {
    const scheduled = data.scheduled || [];
    const published = data.published || [];
    if (!scheduled.length && !published.length) return '<p class="muted">No LinkedIn posts scheduled or published yet.</p>';
    return [
      ...scheduled.map((item) => `<div class="item"><strong>Scheduled · ${esc(new Date(item.scheduleAt).toLocaleString())}</strong>${esc(item.text || "(media post)")} <span class="pill">${esc(item.status)}</span></div>`),
      ...published.map((item) => `<div class="item"><strong>Published · ${esc(new Date(item.createdAt).toLocaleString())}</strong>${esc(item.text || "(media post)")}${(item.results || []).map((result) => `<div class="muted">${esc(result.ok ? "Published" : result.error || "Failed")}</div>`).join("")}</div>`),
    ].join("");
  }

  function reportHtml(report) {
    if (!report) return '<p class="muted">No report yet.</p>';
    return `<p class="muted">Source: ${esc(report.source || "manual")} · ${esc(report.postsTracked || 0)} posts tracked</p>
      <p class="muted">${esc((report.actions || []).join(" "))}</p>
      ${(report.topPosts || []).map((post) => `<div class="item"><strong>${esc(post.postId)}</strong>${post.impressions} impressions · ${post.comments} comments · ${post.reactions} reactions</div>`).join("")}`;
  }

  function plansHtml(plans, entitlement) {
    return plans.map((plan) => `
      <div class="plan ${entitlement.plan?.code === plan.code ? "active" : ""}">
        <h3>${esc(plan.name)} <span class="pill">USD ${(plan.priceUsdCents / 100).toFixed(2)}/mo</span></h3>
        <p class="muted">~RM${esc(plan.priceRmEstimate)} · ${esc(plan.includedPosts)} posts · ${esc(plan.maxProfiles)} profile(s)</p>
        <p class="muted">${esc(plan.features.join(" · "))}</p>
        <button type="button" class="secondary" data-plan="${esc(plan.code)}" ${entitlement.plan?.code === plan.code ? "disabled" : ""}>${entitlement.plan?.code === plan.code ? "Current plan" : "Choose plan"}</button>
      </div>`).join("");
  }

  async function load() {
    try {
      const data = await api("/api/linkedin/workspace");
      applyWorkspace(data);
      setText("loadError", "");
    } catch (error) {
      setText("loadError", error.message, true);
    }
  }

  async function saveSettings(event) {
    event.preventDefault();
    setText("settingsMsg", "Saving…");
    try {
      const result = await api("/api/linkedin/settings", {
        method: "PUT",
        body: JSON.stringify({
          niche: $("niche").value.trim(),
          audience: $("audience").value.trim(),
          offer: $("offer").value.trim(),
          tone: $("tone").value,
          cadencePerWeek: Number($("cadence").value),
          goals: $("goals").value.split(",").map((value) => value.trim()).filter(Boolean),
        }),
      });
      state.workspace.settings = result.settings;
      setText("settingsMsg", "Saved.");
    } catch (error) {
      setText("settingsMsg", error.message, true);
    }
  }

  function coachPayload() {
    const text = [$("hook").value, $("body").value, $("cta").value].join("\n\n");
    return {
      hook: $("hook").value.trim(),
      body: $("body").value.trim(),
      cta: $("cta").value.trim(),
      format: $("format").value,
      hasExternalLink: /https?:\/\//i.test(text),
      hashtags: [...text.matchAll(/(^|\s)#[\p{L}\p{N}_]+/gu)].map((match) => match[0].trim()),
    };
  }

  async function coach() {
    setText("composeMsg", "");
    try {
      const result = await api("/api/linkedin/coach", { method: "POST", body: JSON.stringify(coachPayload()) });
      const data = result.result;
      $("coachScore").textContent = String(data.score);
      $("coachNote").textContent = `${data.wordCount} words · hook ${data.hookLength} chars · recommended: ${data.recommendedFormat}`;
      $("coachIssues").innerHTML = (data.issues || []).map((issue) => `<div class="issue ${esc(issue.severity)}"><strong>${esc(issue.code)}</strong><br>${esc(issue.message)}<br><span class="muted">${esc(issue.suggestion)}</span></div>`).join("") || '<p class="ok">No blocking issues found.</p>';
    } catch (error) {
      setText("composeError", error.message, true);
    }
  }

  async function uploadFile(file, document) {
    if (!file) return null;
    if (document && file.type !== "application/pdf") throw new Error("Choose a PDF file for a document post.");
    const bytes = await file.arrayBuffer();
    let binary = "";
    const chunk = 0x8000;
    const view = new Uint8Array(bytes);
    for (let i = 0; i < view.length; i += chunk) binary += String.fromCharCode(...view.subarray(i, i + chunk));
    const uploaded = await api("/api/media", { method: "POST", body: JSON.stringify({ filename: file.name, dataBase64: btoa(binary) }) });
    return { path: uploaded.path, url: uploaded.url, kind: uploaded.kind || (document ? "document" : undefined), name: uploaded.filename || file.name };
  }
  async function publish() {
    setText("composeMsg", "");
    setText("composeError", "");
    const format = $("format").value;
    if (format === "document" && !state.workspace?.entitlement?.canUseDocument) {
      setText("composeError", "Document carousels require a Pro or Agency plan.", true);
      return;
    }
    const text = [$("hook").value.trim(), $("body").value.trim(), $("cta").value.trim()].filter(Boolean).join("\n\n");
    if (!text) {
      setText("composeError", "Write a hook, body or CTA first.", true);
      return;
    }
    const button = $("publishBtn");
    button.disabled = true;
    try {
      const file = format === "document" ? $("documentFile").files?.[0] : $("mediaFile").files?.[0];
      const media = await uploadFile(file, format === "document");
      const draft = {
        platforms: ["linkedin"],
        text,
        ...(media ? { media: [media] } : {}),
        ...($("scheduleAt").value ? { scheduleAt: new Date($("scheduleAt").value).toISOString() } : {}),
        options: {
          linkedin: {
            ...($("documentTitle").value.trim() ? { linkedinDocumentTitle: $("documentTitle").value.trim() } : {}),
          },
        },
      };
      const result = await api("/api/posts", { method: "POST", body: JSON.stringify({ draft }) });
      const scheduled = result.scheduled ? `Scheduled for ${new Date(result.scheduleAt).toLocaleString()}.` : "Published to LinkedIn.";
      setText("composeMsg", scheduled);
      await load();
    } catch (error) {
      setText("composeError", error.message, true);
    } finally {
      button.disabled = false;
    }
  }

  async function saveMetric(event) {
    event.preventDefault();
    setText("metricMsg", "Saving…");
    try {
      await api("/api/linkedin/metrics", {
        method: "POST",
        body: JSON.stringify({
          postId: $("metricPostId").value.trim(),
          impressions: Number($("impressions").value) || 0,
          reactions: Number($("reactions").value) || 0,
          comments: Number($("comments").value) || 0,
          shares: Number($("shares").value) || 0,
          followers: Number($("followers").value) || 0,
          source: "manual",
        }),
      });
      setText("metricMsg", "Saved as manual metrics.");
      await load();
    } catch (error) {
      setText("metricMsg", error.message, true);
    }
  }

  async function checkout(plan) {
    setText("planMsg", "Opening checkout…");
    try {
      const result = await api("/api/linkedin/plan/checkout", { method: "POST", body: JSON.stringify({ plan }) });
      window.location.assign(result.url);
    } catch (error) {
      setText("planMsg", error.message, true);
    }
  }

  $("settingsForm").addEventListener("submit", saveSettings);
  $("coachBtn").addEventListener("click", coach);
  $("publishBtn").addEventListener("click", publish);
  $("metricForm").addEventListener("submit", saveMetric);
  $("refreshBtn").addEventListener("click", load);
  $("format").addEventListener("change", () => {
    $("documentFile").classList.toggle("hidden", $("format").value !== "document");
  });
  $("plans").addEventListener("click", (event) => {
    const button = event.target.closest("[data-plan]");
    if (button) void checkout(button.dataset.plan);
  });
  void load();
})();
