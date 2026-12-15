# Relay workspace

Opens your live [Relay Cloud workspace](https://relay.duitpoket.fun/login) inside DSH Desktop.

## Use

1. Select **Relay** in DSH's left sidebar.
2. DSH returns to the active conversation and opens Relay in its built-in, full-screen desktop browser tab.
3. If Relay asks you to sign in, use your Relay account. DSH's embedded browser keeps its own session and does not read your system browser's cookies.

Use the controls on the browser tab to switch between docked and full-screen presentation, reload, or open Relay in your system browser. Selecting **Relay** in the left sidebar again focuses and expands the existing Relay tab for that session rather than opening a duplicate. The plugin remembers that tab's id per session in browser `localStorage`.

## Implementation

Relay Cloud sends `X-Frame-Options: DENY`, so a normal web iframe cannot display it. The bundle uses DSH Desktop's shipped Browser tab (`ctx.sidebarRight.openTab('browser', { params: { url } })`), which is backed by Electron's native webview. The launcher panel is shown only while opening or if no active session is mounted.
