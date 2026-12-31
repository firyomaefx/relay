// Cloudflare Workers Builds deploys the `relay` Worker from this repo on every
// push to main. Relay itself runs on the relay-prod VM behind the Cloudflare
// tunnel (see deploy/DEPLOY.md), so this Worker only sends any visitor to the
// real console. It has no routes and no workers.dev URL, so it never sits in
// front of relay.duitpoket.fun.
const CONSOLE_ORIGIN = "https://relay.duitpoket.fun";

export default {
  async fetch(request) {
    const url = new URL(request.url);
    return Response.redirect(CONSOLE_ORIGIN + url.pathname + url.search, 302);
  },
};
