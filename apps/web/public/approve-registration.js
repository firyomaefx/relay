(() => {
  "use strict";
  const state = document.getElementById("state");
  const details = document.getElementById("details");
  const actions = document.getElementById("actions");
  const name = document.getElementById("applicantName");
  const email = document.getElementById("applicantEmail");
  const time = document.getElementById("applicantTime");
  const message = document.getElementById("message");
  const approveButton = document.getElementById("approveButton");
  const rejectButton = document.getElementById("rejectButton");
  const token = new URLSearchParams(location.hash.slice(1)).get("token") ?? "";
  if (location.hash) history.replaceState(null, "", location.pathname);
  let registrationId = "";

  function setState(text, tone = "") {
    if (!state) return;
    state.textContent = text;
    state.dataset.tone = tone;
  }
  function setMessage(text, tone = "") {
    if (!message) return;
    message.textContent = text;
    message.dataset.tone = tone;
  }
  function setBusy(busy) {
    for (const button of [approveButton, rejectButton]) if (button) button.disabled = busy;
  }
  function showDetails(entry) {
    registrationId = entry.registrationId;
    if (name) name.textContent = entry.name;
    if (email) email.textContent = entry.email;
    const parsed = new Date(entry.createdAt);
    if (time) time.textContent = Number.isNaN(parsed.getTime()) ? entry.createdAt : parsed.toLocaleString();
    if (details) details.hidden = false;
  }
  async function post(path, body) {
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Request failed.");
    return data;
  }
  async function lookup() {
    if (!token) {
      setState("This approval link is missing its token. Open the link from the operator email again.", "error");
      setMessage("You can still approve from the admin console.", "error");
      return;
    }
    try {
      const entry = await post("/api/register/approval/lookup", { token });
      showDetails(entry);
      if (entry.status === "approved") {
        setState("This registration is already approved.");
        setMessage("The customer can sign in.", "ok");
        return;
      }
      if (entry.status === "rejected") {
        setState("This registration was rejected.");
        return;
      }
      if (entry.status !== "pending_approval") {
        setState("This registration is not ready for approval.", "error");
        setMessage("Ask the applicant to verify their email first.", "error");
        return;
      }
      setState("Verified and waiting for your decision.");
      if (actions) actions.hidden = false;
    } catch (error) {
      setState(error.message, "error");
      setMessage("Open the admin console if the link is expired or already used.", "error");
    }
  }
  async function decide(action) {
    if (!token) return;
    setBusy(true);
    setMessage(action === "approve" ? "Approving…" : "Rejecting…");
    try {
      const result = await post("/api/register/approval", { token, action });
      if (actions) actions.hidden = true;
      if (result.status === "approved") {
        setState("Registration approved.");
        const sent = result.emailSent !== false;
        setMessage(sent ? "The customer has been emailed and can sign in." : "Approved, but the customer email could not be sent. They can still sign in.", sent ? "ok" : "error");
      } else {
        setState("Registration rejected.");
        setMessage("No customer account was created.", "ok");
      }
    } catch (error) {
      setMessage(error.message, "error");
    } finally {
      setBusy(false);
    }
  }
  approveButton?.addEventListener("click", () => void decide("approve"));
  rejectButton?.addEventListener("click", () => void decide("reject"));
  void lookup();
})();
