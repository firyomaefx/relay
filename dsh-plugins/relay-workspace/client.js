/**
 * Client half of the Relay workspace bundle.
 *
 * Relay Cloud refuses iframe embedding (X-Frame-Options: DENY), so this
 * launcher uses DSH Desktop's shipped Browser tab type, which is backed by a
 * native Electron webview. Selecting Relay returns to the active conversation
 * and opens Relay there in full-screen presentation.
 */
window.__ModuleLoader__.load({
  id: '@local/relay-workspace',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'relayWorkspace';
    const PANEL_ID = 'relay-workspace';
    const RELAY_LOGIN_URL = 'https://relay.duitpoket.fun/login';
    const RELAY_TABS_KEY = 'dsh.relay-workspace.browser-tabs.v1';
    const relayTabs = Object.create(null);
    try {
      const stored = JSON.parse(window.localStorage.getItem(RELAY_TABS_KEY) || '{}');
      if (stored && typeof stored === 'object') {
        for (const [sessionId, tabId] of Object.entries(stored)) {
          if (typeof tabId === 'string' && tabId) relayTabs[sessionId] = tabId;
        }
      }
    } catch {}
    function rememberRelayTab(sessionId, tabId) {
      relayTabs[sessionId] = tabId;
      try { window.localStorage.setItem(RELAY_TABS_KEY, JSON.stringify(relayTabs)); } catch {}
    }

    const DICTS = {
      en: {
        panelLabel: 'Relay',
        eyebrow: 'Relay workspace',
        title: 'Your publishing workspace, inside DSH.',
        intro: 'Relay opens in DSH\'s built-in desktop browser, where you can sign in and manage accounts, compose posts, and review your queue without leaving Harness.',
        opening: 'Opening Relay workspace…',
        open: 'Open Relay workspace',
        retry: 'Try again',
        external: 'Open in browser',
        error: 'DSH\'s embedded browser could not open the workspace. Try again or open Relay in your system browser.',
        note: 'Uses DSH Desktop\'s native browser tab. Relay signs you in separately from your regular browser.',
      },
      zh: {
        panelLabel: 'Relay',
        eyebrow: 'Relay 工作区',
        title: '在 DSH 中直接使用你的发布工作区。',
        intro: 'Relay 会在 DSH 内置的桌面浏览器中打开。你可以登录并管理账号、撰写帖子、查看发布队列，无需离开 Harness。',
        opening: '正在打开 Relay 工作区…',
        open: '打开 Relay 工作区',
        retry: '重试',
        external: '在浏览器中打开',
        error: 'DSH 内置浏览器未能打开工作区。请重试，或在系统浏览器中打开 Relay。',
        note: '使用 DSH 桌面版的原生浏览器标签页。Relay 需要在此浏览器中单独登录。',
      },
    };

    function RelayMark(props) {
      const size = typeof props.size === 'number' ? props.size : 64;
      return h('svg', {
        viewBox: '0 0 64 64', width: size, height: size, fill: 'none',
        'aria-hidden': true, focusable: false,
        style: { display: 'block', flex: 'none' },
      },
        h('defs', null,
          h('radialGradient', { id: 'relayWsBg', cx: '22%', cy: '8%', r: '110%' },
            h('stop', { offset: '0', stopColor: '#2a2350' }),
            h('stop', { offset: '0.55', stopColor: '#0d0c14' }),
            h('stop', { offset: '1', stopColor: '#050506' }),
          ),
          h('linearGradient', { id: 'relayWsStroke', x1: '0', y1: '0', x2: '64', y2: '64', gradientUnits: 'userSpaceOnUse' },
            h('stop', { offset: '0', stopColor: '#c9c2ff' }),
            h('stop', { offset: '0.55', stopColor: '#8b7cff' }),
            h('stop', { offset: '1', stopColor: '#4bdfa0' }),
          ),
        ),
        h('rect', { width: '64', height: '64', rx: '16', fill: 'url(#relayWsBg)' }),
        h('rect', { x: '0.75', y: '0.75', width: '62.5', height: '62.5', rx: '15.25', fill: 'none', stroke: 'rgba(139,124,255,0.28)', strokeWidth: '1.5' }),
        h('g', { fill: 'none', stroke: 'url(#relayWsStroke)', strokeWidth: '2.4', strokeLinecap: 'round', strokeLinejoin: 'round' },
          h('path', { d: 'M14 45 32 15l18 30' }),
          h('circle', { cx: '32', cy: '15', r: '4', fill: '#0a0a0c' }),
          h('circle', { cx: '14', cy: '45', r: '4', fill: '#0a0a0c' }),
          h('circle', { cx: '50', cy: '45', r: '4', fill: '#0a0a0c' }),
        ),
      );
    }

    function PanelIcon(props) {
      const size = props && typeof props.size === 'number' ? props.size : 20;
      return h('svg', {
        viewBox: '0 0 36 36', width: size, height: size, fill: 'none',
        'aria-hidden': true, focusable: false,
        style: { display: 'block' },
      },
        h('path', { d: 'M8 25.2 18 7.8l10 17.4', stroke: 'currentColor', strokeWidth: '1.9', strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('path', { d: 'M13 22.1a5.9 5.9 0 0 1 10 0', stroke: 'currentColor', strokeWidth: '1.5', strokeLinecap: 'round', opacity: '0.7' }),
        h('circle', { cx: '18', cy: '7.8', r: '2.35', fill: 'currentColor' }),
        h('circle', { cx: '8', cy: '25.2', r: '2.35', fill: 'currentColor' }),
        h('circle', { cx: '28', cy: '25.2', r: '2.35', fill: 'currentColor' }),
      );
    }

    const STYLE = [
      '.dsw-relay-panel { display: flex; align-items: center; justify-content: center; box-sizing: border-box;',
      '  width: 100%; min-height: 100%; padding: 32px 24px 48px; color: var(--dsw-alias-label-primary);',
      '  background: radial-gradient(120% 80% at 50% 0%, color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent), transparent 64%); }',
      '.dsw-relay-card { display: flex; flex-direction: column; align-items: flex-start; gap: 18px; box-sizing: border-box;',
      '  width: 100%; max-width: 540px; padding: 32px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 16px;',
      '  background: var(--dsw-alias-bg-layer-1); box-shadow: 0 18px 48px color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent); }',
      '.dsw-relay-eyebrow { margin: 0; font-size: 11px; line-height: 1.4; font-weight: 650; letter-spacing: 0.1em;',
      '  text-transform: uppercase; color: var(--dsw-alias-label-secondary); }',
      '.dsw-relay-heading { margin: 0; font-size: 24px; line-height: 1.25; letter-spacing: -0.02em; font-weight: 650;',
      '  text-wrap: balance; }',
      '.dsw-relay-intro { margin: 0; max-width: 52ch; font-size: 13px; line-height: 1.7; color: var(--dsw-alias-label-secondary); }',
      '.dsw-relay-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 4px; }',
      '.dsw-relay-primary, .dsw-relay-secondary { display: inline-flex; align-items: center; justify-content: center; gap: 8px;',
      '  min-height: 36px; padding: 0 16px; border-radius: 9px; font: inherit; font-size: 13px; font-weight: 550;',
      '  cursor: pointer; transition: opacity 120ms ease, background-color 120ms ease; }',
      '.dsw-relay-primary { border: 1px solid var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-base); background: var(--dsw-alias-label-primary); }',
      '.dsw-relay-primary:hover { opacity: 0.86; }',
      '.dsw-relay-secondary { border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary);',
      '  background: var(--dsw-alias-bg-layer-1); }',
      '.dsw-relay-secondary:hover { background: var(--dsw-alias-bg-layer-2); }',
      '.dsw-relay-primary:focus-visible, .dsw-relay-secondary:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }',
      '.dsw-relay-note { margin: 0; padding-top: 16px; border-top: 1px solid var(--dsw-alias-border-l1); width: 100%;',
      '  font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }',
      '.dsw-relay-error { margin: 0; width: 100%; padding: 10px 12px; border-radius: 8px; font-size: 12px; line-height: 1.55;',
      '  color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); }',
      '.dsw-relay-status { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: var(--dsw-alias-label-secondary); }',
      '.dsw-relay-spinner { width: 14px; height: 14px; box-sizing: border-box; border-radius: 50%;',
      '  border: 2px solid var(--dsw-alias-border-l1); border-top-color: var(--dsw-alias-brand-primary); animation: dsw-relay-spin 700ms linear infinite; }',
      '@keyframes dsw-relay-spin { to { transform: rotate(360deg); } }',
      '@media (prefers-reduced-motion: reduce) { .dsw-relay-spinner { animation-duration: 1800ms; } .dsw-relay-primary, .dsw-relay-secondary { transition: none; } }',
      '@media (max-width: 520px) { .dsw-relay-card { padding: 24px; } .dsw-relay-heading { font-size: 21px; } }',
    ].join('\n');

    let requestOpen = function noop() {};
    let lastLaunchError = null;

    function RelayWorkspacePanel() {
      const [status, setStatus] = React.useState(lastLaunchError ? 'error' : 'opening');
      const autoStarted = React.useRef(false);
      const t = React.useMemo(() => relayLocale.bind(NS), []);
      React.useEffect(() => {
        if (autoStarted.current) return undefined;
        autoStarted.current = true;
        if (!lastLaunchError) requestOpen(setStatus);
        return undefined;
      }, []);

      const retry = () => {
        lastLaunchError = null;
        setStatus('opening');
        requestOpen(setStatus);
      };
      const openExternal = () => {
        window.open(RELAY_LOGIN_URL, '_blank', 'noopener,noreferrer');
      };

      return h('div', { className: 'dsw-relay-panel', 'data-relay-workspace-launcher': true },
        h('style', null, STYLE),
        h('section', { className: 'dsw-relay-card', 'aria-label': t('eyebrow') },
          h(RelayMark, { size: 64 }),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
            h('p', { className: 'dsw-relay-eyebrow' }, t('eyebrow')),
            h('h2', { className: 'dsw-relay-heading' }, t('title')),
          ),
          h('p', { className: 'dsw-relay-intro' }, t('intro')),
          status === 'opening'
            ? h('div', { className: 'dsw-relay-status', role: 'status', 'aria-live': 'polite' },
                h('span', { className: 'dsw-relay-spinner', 'aria-hidden': true }),
                t('opening'),
              )
            : h('div', { className: 'dsw-relay-actions' },
                h('button', { type: 'button', className: 'dsw-relay-primary', onClick: retry }, status === 'error' ? t('retry') : t('open')),
                h('button', { type: 'button', className: 'dsw-relay-secondary', onClick: openExternal }, t('external')),
              ),
          status === 'error' ? h('p', { className: 'dsw-relay-error', role: 'alert' }, t('error')) : null,
          h('p', { className: 'dsw-relay-note' }, t('note')),
        ),
      );
    }

    let relayLocale = null;

    return {
      inject: ['slots', 'locale', 'layout', 'sidebarRight'],

      apply(ctx) {
        const locale = ctx.locale;
        const layout = ctx.layout;
        const sidebarRight = ctx.sidebarRight;
        relayLocale = locale;
        const t = locale.bind(NS);

        for (const id of Object.keys(DICTS)) {
          ctx.effect(() => locale.register(NS, id, DICTS[id]));
        }

        let timer = null;
        ctx.effect(() => () => {
          if (timer !== null) {
            clearTimeout(timer);
            timer = null;
          }
        }, 'relay-workspace.launch-timer');

        requestOpen = (setStatus) => {
          if (timer !== null) return;
          let attempts = 0;
          let stage = 'start';
          const finishWithError = (error) => {
            const detail = stage + ': ' + (error && error.message ? error.message : String(error));
            lastLaunchError = new Error(detail);
            timer = null;
            try { console.error('[relay-workspace] launch failed: ' + detail); } catch {}
            if (typeof setStatus === 'function') setStatus('error');
            try { layout.selectPanel(PANEL_ID); } catch {}
          };
          const attempt = () => {
            attempts += 1;
            try {
              if (!sidebarRight || typeof sidebarRight.openTab !== 'function') {
                throw new Error('DSH Browser tab service is unavailable');
              }
              const mounted = sidebarRight.mounted && typeof sidebarRight.mounted.getSnapshot === 'function'
                ? sidebarRight.mounted.getSnapshot()
                : undefined;
              if (mounted === undefined) {
                if (attempts < 30) {
                  timer = setTimeout(attempt, 60);
                  return;
                }
                throw new Error('No active DSH session is mounted for the Browser tab');
              }
              const openTabs = sidebarRight.openTabs && typeof sidebarRight.openTabs.getSnapshot === 'function'
                ? sidebarRight.openTabs.getSnapshot()
                : [];
              const trackedId = relayTabs[mounted];
              const existing = trackedId === undefined ? undefined : openTabs.find(tab =>
                tab.sessionId === mounted && tab.kind === 'browser' && tab.tabId === trackedId);
              if (existing !== undefined && typeof sidebarRight.focus === 'function') {
                stage = 'focus';
                sidebarRight.focus(existing.tabId);
                stage = 'enterFullscreen';
                if (typeof sidebarRight.enterFullscreen === 'function') sidebarRight.enterFullscreen();
                else layout.openRightbar(true, true);
                lastLaunchError = null;
                timer = null;
                return;
              }
              const beforeIds = new Set(openTabs
                .filter(tab => tab.sessionId === mounted && tab.kind === 'browser')
                .map(tab => tab.tabId));
              stage = 'openTab';
              sidebarRight.openTab('browser', { params: { url: RELAY_LOGIN_URL } });
              const afterTabs = sidebarRight.openTabs && typeof sidebarRight.openTabs.getSnapshot === 'function'
                ? sidebarRight.openTabs.getSnapshot()
                : [];
              const opened = afterTabs.find(tab =>
                tab.sessionId === mounted && tab.kind === 'browser' && !beforeIds.has(tab.tabId));
              if (opened !== undefined) rememberRelayTab(mounted, opened.tabId);
              stage = 'enterFullscreen';
              if (typeof sidebarRight.enterFullscreen === 'function') sidebarRight.enterFullscreen();
              else layout.openRightbar(true, true);
              lastLaunchError = null;
              timer = null;
            } catch (error) {
              if (attempts < 30) {
                timer = setTimeout(attempt, 60);
                return;
              }
              finishWithError(error);
            }
          };
          try {
            // `null` is the layout contract for returning to the Conversation;
            // the right sidebar only mounts while that main panel is showing.
            layout.selectPanel(null);
          } catch (error) {
            finishWithError(error);
            return;
          }
          timer = setTimeout(attempt, 60);
        };

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 5,
          label: () => t('panelLabel'),
        }, PanelIcon));

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
        }, RelayWorkspacePanel));
      },
    };
  },
});
