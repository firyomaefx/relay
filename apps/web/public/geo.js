(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const state = { clients: [], clientId: null, auditId: null, poll: null };

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[char] || char));
  }

  async function api(path, options = {}) {
    const response = await fetch(path, {
      credentials: "same-origin",
      ...options,
      headers: { "content-type": "application/json", ...(options.headers || {}) },
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(body?.error || `Request failed (${response.status})`);
      error.code = body?.code;
      throw error;
    }
    return body;
  }

  function formError(message) {
    const el = $("formError");
    el.textContent = message || "";
    el.classList.toggle("hidden", !message);
  }

  function inputValue(id) {
    const el = $(id);
    return el && "value" in el ? el.value.trim() : "";
  }

  function collectClient() {
    const languages = [...document.querySelectorAll('input[name="languages"]:checked')].map((el) => el.value);
    const competitors = inputValue("competitors").split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
    const body = {
      businessName: inputValue("businessName"),
      website: inputValue("website"),
      facebookUrl: inputValue("facebookUrl"),
      instagramUrl: inputValue("instagramUrl"),
      googleMapsUrl: inputValue("googleMapsUrl"),
      service: inputValue("service"),
      area: inputValue("area"),
      state: inputValue("state"),
      languages,
      competitors,
      reportLanguage: inputValue("reportLanguage") || "en",
      retentionDays: 180,
    };
    if ($("halalCertified").checked) body.halalCertified = true;
    const optional = {
      addressLine: "addressLine",
      postcode: "postcode",
      phone: "phone",
      priceRangeRM: "priceRangeRM",
      wazeUrl: "wazeUrl",
      schemaType: "schemaType",
      reportEmail: "reportEmail",
      whatsappNumber: "whatsappNumber",
    };
    for (const [key, id] of Object.entries(optional)) {
      const value = inputValue(id);
      if (value) body[key] = value;
    }
    const openingHours = inputValue("openingHours").split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
    if (openingHours.length) body.openingHours = openingHours;
    return body;
  }

  function setForm(client) {
    state.clientId = client?.id || null;
    $("clientId").value = client?.id || "";
    $("formTitle").textContent = client ? "Edit business" : "New business audit";
    const values = {
      businessName: client?.businessName, website: client?.website, facebookUrl: client?.facebookUrl,
      instagramUrl: client?.instagramUrl, googleMapsUrl: client?.googleMapsUrl, service: client?.service,
      area: client?.area, state: client?.state, competitors: (client?.competitors || []).join("\n"),
      addressLine: client?.addressLine, postcode: client?.postcode, phone: client?.phone,
      priceRangeRM: client?.priceRangeRM, wazeUrl: client?.wazeUrl, schemaType: client?.schemaType,
      reportLanguage: client?.reportLanguage || "en", reportEmail: client?.reportEmail,
      whatsappNumber: client?.whatsappNumber, openingHours: (client?.openingHours || []).join("\n"),
    };
    for (const [id, value] of Object.entries(values)) {
      if ($(id)) $(id).value = value || "";
    }
    $("halalCertified").checked = client?.halalCertified === true;
    for (const checkbox of document.querySelectorAll('input[name="languages"]')) {
      checkbox.checked = client ? (client.languages || []).includes(checkbox.value) : checkbox.value === "en" || checkbox.value === "ms";
    }
    if (client) void loadAudits(client.id);
    else {
      $("auditArea").classList.add("hidden");
      state.auditId = null;
    }
  }

  function renderClients() {
    const root = $("clientList");
    if (!state.clients.length) {
      root.innerHTML = '<p class="muted">No businesses yet. Save one to start.</p>';
      return;
    }
    root.innerHTML = state.clients.map((client) => `
      <div class="client ${client.id === state.clientId ? "active" : ""}" data-client-id="${esc(client.id)}">
        <strong>${esc(client.businessName)}</strong>
        <span>${esc(client.service)} · ${esc(client.area)}, ${esc(client.state)} · ${esc((client.languages || []).join("/"))}</span>
      </div>`).join("");
    for (const item of root.querySelectorAll("[data-client-id]")) {
      item.addEventListener("click", () => {
        const client = state.clients.find((entry) => entry.id === item.dataset.clientId);
        if (client) setForm(client);
      });
    }
  }

  async function loadClients() {
    const data = await api("/api/geo/clients");
    state.clients = data.clients || [];
    renderClients();
    if (!state.clientId && state.clients[0]) setForm(state.clients[0]);
  }

  async function saveClient(event) {
    event.preventDefault();
    formError("");
    const body = collectClient();
    if (!body.languages.length) return formError("Choose at least one language.");
    const button = $("saveClient");
    button.disabled = true;
    try {
      const data = state.clientId
        ? await api(`/api/geo/clients/${encodeURIComponent(state.clientId)}`, { method: "PATCH", body: JSON.stringify(body) })
        : await api("/api/geo/clients", { method: "POST", body: JSON.stringify({ client: body }) });
      await loadClients();
      setForm(data.client);
    } catch (error) {
      formError(error.message);
    } finally {
      button.disabled = false;
    }
  }

  function renderMetrics(audit) {
    const root = $("auditMetrics");
    const pct = (value) => value === null || value === undefined ? "—" : `${Math.round(value * 100)}%`;
    root.innerHTML = `
      <div class="metric"><span>Overall visibility</span><b>${pct(audit.overallScore)}</b></div>
      <div class="metric"><span>Engine coverage</span><b>${audit.coverage?.enginesAvailable ?? 0}/4</b></div>
      <div class="metric"><span>Completed runs</span><b>${audit.coverage?.runsCompleted ?? 0}/${audit.coverage?.runsTotal ?? 0}</b></div>
      <div class="metric"><span>Status</span><b style="font-size:16px">${esc(audit.status)}</b></div>`;
  }

  function renderAudit(data) {
    const audit = data.audit;
    const runs = data.runs || [];
    state.auditId = audit.id;
    $("auditArea").classList.remove("hidden");
    $("auditTitle").textContent = `Audit ${audit.id.slice(-8)}`;
    $("auditSub").textContent = `${new Date(audit.startedAt).toLocaleString()} · ${audit.status}`;
    renderMetrics(audit);
    const engineRows = (audit.engineScores || []).map((engine) => {
      const status = engine.completed === 0 ? "unavailable" : `${engine.mentioned}/${engine.completed}`;
      return `<div class="metric"><span>${esc(engine.engine)}</span><b>${Math.round(engine.score * 100)}%</b><span>${status} · ${engine.unavailable} unavailable</span></div>`;
    }).join("");
    const sources = (audit.sourceRanking || []).slice(0, 20).map((source) =>
      `<span class="pill">${esc(source.domain)} · ${source.citations}${source.malaysian ? " · MY" : ""}</span>`).join("");
    const fixes = (audit.fixes || []).map((fix, index) => `
      <details class="fix" ${index === 0 ? "open" : ""}>
        <summary><strong>${esc(fix.title)}</strong> <span class="pill">${esc(fix.priority)}</span></summary>
        <p class="muted">${esc(fix.expectedImpact)}</p>
        ${fix.notes?.length ? `<p class="muted">${fix.notes.map(esc).join("<br>")}</p>` : ""}
        <pre>${esc(fix.content)}</pre>
      </details>`).join("");
    const pitch = audit.pitch ? `
      <h3>Pitch material</h3>
      <p class="muted">${esc(audit.pitch.evidence)}</p>
      ${(audit.pitch.messages || []).map((message) => `<p><span class="pill">${esc(message.channel)} · ${esc(message.language)}</span><br><span class="muted">${esc(message.text)}</span></p>`).join("")}
      <p class="muted">Pricing placeholders: <code>${esc(audit.pitch.pricing.setup)}</code> / <code>${esc(audit.pitch.pricing.monthly)}</code></p>` : "";
    const failedRuns = runs.filter((run) => run.status !== "ok");
    const failureNote = failedRuns.length
      ? `<p class="muted">${failedRuns.length} engine run(s) failed or unavailable. Coverage is shown above; no score was invented.</p>`
      : "";
    $("auditBody").innerHTML = `
      <h3>Engine scores</h3><div class="metrics">${engineRows}</div>
      ${failureNote}
      <h3>Most-cited sources</h3><div>${sources || '<p class="muted">No citations captured.</p>'}</div>
      <h3>Fix list</h3>${fixes || '<p class="muted">No fixes generated.</p>'}
      ${pitch}
      <h3>Weekly report</h3>
      <p class="muted">${data.whatsappUrl ? `<a href="${esc(data.whatsappUrl)}" target="_blank" rel="noreferrer">Open WhatsApp report</a>` : "Add a WhatsApp number to get a ready-to-send link."}</p>
      <pre class="report">${esc(data.report || "Report is still being generated.")}</pre>`;
  }

  function stopPoll() {
    if (state.poll) window.clearTimeout(state.poll);
    state.poll = null;
  }

  async function pollAudit() {
    if (!state.auditId) return;
    try {
      const data = await api(`/api/geo/audits/${encodeURIComponent(state.auditId)}`);
      renderAudit(data);
      if (data.audit.status === "running") {
        $("auditStatus").textContent = "Audit running… engines are being queried. This can take a few minutes.";
        state.poll = window.setTimeout(pollAudit, 4000);
        return;
      }
      $("auditStatus").textContent = data.audit.status === "failed" ? "Audit finished with no usable engine response." : "Audit complete.";
      stopPoll();
    } catch (error) {
      $("auditStatus").textContent = error.message;
      state.poll = window.setTimeout(pollAudit, 5000);
    }
  }

  async function loadAudits(clientId) {
    const data = await api(`/api/geo/clients/${encodeURIComponent(clientId)}/history`);
    const latest = data.audits?.[0];
    if (latest) {
      const full = await api(`/api/geo/audits/${encodeURIComponent(latest.id)}`);
      renderAudit(full);
      $("auditStatus").textContent = latest.status === "running" ? "Audit running…" : latest.status === "failed" ? "No usable engine response." : "Latest audit loaded.";
      if (latest.status === "running") {
        state.auditId = latest.id;
        pollAudit();
      }
    } else {
      $("auditArea").classList.add("hidden");
    }
  }

  async function runAudit() {
    if (!state.clientId) return;
    stopPoll();
    $("runAudit").disabled = true;
    $("auditStatus").textContent = "Starting audit…";
    try {
      const result = await api(`/api/geo/clients/${encodeURIComponent(state.clientId)}/audits`, { method: "POST", body: "{}" });
      state.auditId = result.auditId;
      $("auditArea").classList.remove("hidden");
      $("auditTitle").textContent = "Audit running";
      $("auditBody").innerHTML = "";
      renderMetrics({ overallScore: null, coverage: { enginesAvailable: 0, runsCompleted: 0, runsTotal: 0 }, status: "running" });
      $("auditStatus").textContent = "Audit running…";
      pollAudit();
    } catch (error) {
      $("auditStatus").textContent = error.message;
    } finally {
      $("runAudit").disabled = false;
    }
  }

  async function scheduleAudit() {
    if (!state.clientId) return;
    try {
      const data = await api(`/api/geo/clients/${encodeURIComponent(state.clientId)}/schedule`, { method: "POST", body: "{}" });
      $("auditStatus").textContent = `Weekly retainer scheduled for ${new Date(data.job.dueAt).toLocaleString()}.`;
    } catch (error) {
      $("auditStatus").textContent = error.message;
    }
  }

  async function loadStatus() {
    try {
      const data = await api("/api/geo/status");
      const available = Object.entries(data.engines || {}).filter(([, ok]) => ok).map(([name]) => name);
      $("auditStatus").textContent = available.length
        ? `Engines configured: ${available.join(", ")}`
        : "No engine API keys configured. Audits will mark every engine unavailable — no results will be invented.";
    } catch {
      // The status line is optional.
    }
  }

  $("clientForm").addEventListener("submit", saveClient);
  $("resetClient").addEventListener("click", () => setForm(null));
  $("runAudit").addEventListener("click", runAudit);
  $("scheduleAudit").addEventListener("click", scheduleAudit);
  void loadStatus();
  void loadClients().catch((error) => {
    $("clientList").innerHTML = `<p class="error">${esc(error.message)}</p>`;
  });
})();
