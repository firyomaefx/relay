(() => {
  "use strict";
  const form = document.getElementById("registerForm");
  const message = document.getElementById("message");
  const submit = document.getElementById("submit");
  const submitLabel = document.getElementById("submitLabel");
  const successCard = document.getElementById("successCard");
  const successEyebrow = document.getElementById("successEyebrow");
  const successTitle = document.getElementById("successTitle");
  const position = document.getElementById("position");
  const successText = document.getElementById("successText");
  const params = new URLSearchParams(location.search);
  const verificationToken = location.pathname === "/register/verify" ? params.get("token") ?? "" : "";

  function showSuccess(eyebrow, title, step, text) {
    if (form) form.hidden = true;
    if (!successCard) return;
    successCard.hidden = false;
    if (successEyebrow) successEyebrow.textContent = eyebrow;
    if (successTitle) successTitle.textContent = title;
    if (position) position.textContent = step;
    if (successText) successText.textContent = text;
    successCard.focus({ preventScroll: true });
  }

  function setMessage(text) {
    if (!message) return;
    message.textContent = text;
    message.className = "form-msg error";
  }

  async function verifyEmail() {
    if (!verificationToken) {
      showSuccess("Link invalid", "This link is missing its token.", "Error", "Open the verification link from your email again, or register once more.");
      return;
    }
    position.textContent = "Verifying…";
    try {
      const response = await fetch("/api/register/verify", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ token: verificationToken }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "This verification link is invalid or expired.");
      showSuccess("Email verified", "Waiting for approval.", "Step 2 of 2", "Your email is verified. A person reviews your registration. Once approved, sign in with the email and password you chose.");
    } catch (error) {
      showSuccess("Verification failed", "We could not verify this email.", "Error", error instanceof Error ? error.message : "Try opening the link again.");
    }
  }

  if (form) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (message) { message.textContent = ""; message.className = "form-msg"; }
      const name = String(form.elements.namedItem("name")?.value ?? "").trim();
      const email = String(form.elements.namedItem("email")?.value ?? "").trim();
      const password = String(form.elements.namedItem("password")?.value ?? "");
      const confirmPassword = String(form.elements.namedItem("confirmPassword")?.value ?? "");
      if (!name) { setMessage("Add your name."); form.elements.namedItem("name")?.focus?.(); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setMessage("Add a valid email."); form.elements.namedItem("email")?.focus?.(); return; }
      if (password.length < 10) { setMessage("Use a password with at least 10 characters."); form.elements.namedItem("password")?.focus?.(); return; }
      if (password !== confirmPassword) { setMessage("Passwords do not match."); form.elements.namedItem("confirmPassword")?.focus?.(); return; }
      submit.disabled = true;
      if (submitLabel) submitLabel.textContent = "Creating…";
      try {
        const response = await fetch("/api/register", {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({
            name,
            email,
            password,
            confirmPassword,
            website: form.elements.namedItem("website")?.value ?? "",
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Could not create your registration. Try again.");
        if (data.duplicate) {
          showSuccess("Already registered", "This email is already registered.", "Check your inbox", data.message || "Check your email for the verification link, or wait for approval.");
          return;
        }
        if (data.emailSent === false) {
          showSuccess("Registration saved", "Check your email.", "Step 1 of 2", "Your registration was saved, but the verification email may be delayed. Contact support if it does not arrive.");
          return;
        }
        showSuccess("Check your email", "Verify your email.", "Step 1 of 2", "We sent a verification link to your email. After you verify, a person reviews your registration. Once approved, sign in with the email and password you chose.");
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Could not create your registration.");
        submit.disabled = false;
        if (submitLabel) submitLabel.textContent = "Create account";
      }
    });
  }

  if (verificationToken) void verifyEmail();
})();
