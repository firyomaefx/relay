(function () {
  "use strict";
  const form = document.getElementById("customerLoginForm");
  const error = document.getElementById("customerLoginError");
  const button = document.getElementById("customerLoginBtn");
  const label = document.getElementById("customerLoginLabel");
  const params = new URLSearchParams(window.location.search);
  const oauthPlatform = (params.get("oauth_session_lost") || "").trim();
  const oauthError = (params.get("oauth_error") || "").trim();
  const connectedPlatform = (params.get("connected") || "").trim();
  if (oauthPlatform) {
    error.textContent = `Your ${oauthPlatform} sign-in expired before Relay could finish. Sign in again, then open Accounts and try once more.`;
    error.hidden = false;
  } else if (oauthError) {
    error.textContent = `Sign-in could not finish: ${oauthError}`;
    error.hidden = false;
  } else if (connectedPlatform) {
    error.textContent = `${connectedPlatform} is connected. Sign in to continue.`;
    error.hidden = false;
    error.dataset.tone = "success";
  }

  function fail(message) {
    error.textContent = message;
    error.hidden = false;
    button.disabled = false;
    label.textContent = "Continue";
  }
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.hidden = true;
    const turnstileToken = document.querySelector('[name="cf-turnstile-response"]')?.value ?? "";
    if (!turnstileToken) return fail("Complete the verification challenge.");
    button.disabled = true;
    label.textContent = "Signing in…";
    try {
      const response = await fetch("/api/customer/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: form.email.value.trim(),
          password: form.password.value,
          turnstileToken,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return fail(data.error || "Email or password is incorrect.");
      window.location.replace(connectedPlatform ? "/#accounts" : "/#compose");
    } catch {
      fail("Cannot reach Relay Cloud. Try again.");
    }
  });
})();
