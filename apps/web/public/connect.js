/* Relay Cloud connect guide. External so the page works under script-src self. */
document.querySelectorAll(".copy:not([data-ai-copy])").forEach((button) => {
  button.addEventListener("click", async () => {
    const code = button.parentElement.querySelector("code");
    if (!code) return;
    const text = code.innerText;
    try { await navigator.clipboard.writeText(text); button.textContent = "Copied"; }
    catch { button.textContent = "Select"; }
    setTimeout(() => { button.textContent = "Copy"; }, 1600);
  });
});
const params = new URLSearchParams(location.search);
const personalToken = params.get("token");
const mcpBase = "https://cloud-mcp.duitpoket.fun/mcp";
if (!personalToken) {
  document.querySelectorAll("[data-ai-copy]").forEach((button) => {
    button.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(mcpBase); button.textContent = "Copied"; }
      catch { button.textContent = "Select manually"; }
      setTimeout(() => { button.textContent = "Copy link"; }, 1600);
    });
  });
}
if (personalToken) {
  const personalUrl = `${mcpBase}?token=${encodeURIComponent(personalToken)}`;
  document.getElementById("personal").style.display = "block";
  document.getElementById("keybar").style.display = "none";
  document.getElementById("personalUrl").textContent = personalUrl;
  const claudeLink = document.getElementById("aiClaude");
  if (claudeLink) {
    claudeLink.href = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${encodeURIComponent("Relay Cloud")}&connectorUrl=${encodeURIComponent(personalUrl)}`;
  }
  document.querySelectorAll("[data-ai-copy]").forEach((button) => {
    button.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(personalUrl); button.textContent = "Copied"; }
      catch { button.textContent = "Select link above"; }
      setTimeout(() => { button.textContent = "Copy link"; }, 1600);
    });
  });
  const cursor = document.getElementById("personalCursor");
  cursor.href = `cursor://anysphere.cursor-deeplink/mcp/install?name=relay-cloud&config=${encodeURIComponent(btoa(JSON.stringify({ url: personalUrl })))}`;
  document.getElementById("personalCopy").addEventListener("click", async () => {
    await navigator.clipboard.writeText(personalUrl).catch(() => undefined);
    document.getElementById("personalCopy").textContent = "Copied";
  });
}
const keyInput = document.getElementById("apiKey");
const install = document.getElementById("cursorInstall");
function setKey() {
  const key = keyInput.value.trim();
  document.querySelectorAll("code .key").forEach((node) => { node.textContent = key || "<customer-api-key>"; });
  install.classList.toggle("disabled", !key);
  install.setAttribute("aria-disabled", key ? "false" : "true");
  if (key) {
    const config = { url: "https://cloud-mcp.duitpoket.fun/mcp", headers: { Authorization: `Bearer ${key}` } };
    install.href = `cursor://anysphere.cursor-deeplink/mcp/install?name=relay-cloud&config=${encodeURIComponent(btoa(JSON.stringify(config)))}`;
  } else {
    install.href = "/connect";
  }
}
keyInput?.addEventListener("input", setKey);
setKey();
