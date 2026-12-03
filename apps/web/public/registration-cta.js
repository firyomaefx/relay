(() => {
  "use strict";
  const links = Array.from(document.querySelectorAll("[data-register-cta]"));
  if (links.length === 0) return;
  fetch("/api/registration", { headers: { accept: "application/json" } })
    .then((response) => response.ok ? response.json() : null)
    .then((data) => {
      if (!data || data.open !== true) {
        for (const link of links) link.hidden = true;
      }
    })
    .catch(() => {
      for (const link of links) link.hidden = true;
    });
})();
