
    class SoulheartErrorBoundary extends React.Component {
      constructor(props) { super(props); this.state = { error: null }; }
      static getDerivedStateFromError(error) { return { error }; }
      componentDidCatch(error) {
        try {
          if (typeof this.props.onError === 'function') this.props.onError(error);
        } catch { /* reporting must not throw */ }
      }
      render() {
        if (this.state.error) {
          return h('div', { role: 'alert', className: 'soulheart-message soulheart-message-error', style: { margin: '16px' } },
            'Soulheart 主面板渲染失败 / Soulheart main panel failed to render. 请重新启动 DSH 后重读入口健康；不会自动重装或重置配置。 / Restart DSH and re-read entry health; nothing is reinstalled or reset automatically.');
        }
        return this.props.children;
      }
    }

    const plugin = {
      name: 'soulheart-prototype-client',
      inject: ['slots', 'locale', 'connection'],
      __consoleRegistry: Object.freeze({ cards: CONSOLE_CARDS, createRegistry: createConsoleCardRegistry, readCard: readConsoleCard, heartbeatView: consoleHeartbeatView, cardAvailability: consoleCardAvailability }),
      __continuityQuickIntent: resolveContinuityQuickIntent,
      __createApplyPreviewGuard: createApplyPreviewGuard,

      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICTIONARY), 'soulheart.locale');
        const t = ctx.locale.bind(NS);

        function SoulheartPanel(slotProps) {
          const useDocumentPortal = slotProps && typeof slotProps.useDocumentPortal === 'function' ? slotProps.useDocumentPortal : null;
          const active = useActiveLocale(ctx);
          const lang = typeof active === 'string' && active.toLowerCase().startsWith('zh') ? 'zh' : 'en';
          const [data, setData] = React.useState(null);
          const [loading, setLoading] = React.useState(true);
          const [error, setError] = React.useState(null);
          const rpcSeq = React.useRef(0);
          const viewRef = React.useRef({ viewId: null, viewRevision: null, directoryRevision: null });

          const rpcCall = React.useCallback(async (method, payload, signal) => {
            const controller = new AbortController();
            let timeoutHandle = null;
            try {
              if (!ctx.connection?.rpc?.call) throw new Error('Host connection is unavailable.');
              const timeoutPromise = new Promise((_, reject) => {
                timeoutHandle = setTimeout(() => {
                  controller.abort();
                  reject(newSoulheartHostError(lang));
                }, SOULHEART_RPC_TIMEOUT_MS);
              });
              const envelope = method === 'snapshot' ? { method: 'snapshot', payload } : { method, payload };
              const result = await Promise.race([
                ctx.connection.rpc.call('/api', 'soulheart', envelope, signal || controller.signal),
                timeoutPromise,
              ]);
              if (!result?.ok) throw new Error(result?.error?.message || 'Soulheart request failed.');
              return result.value;
            } catch (error) {
              if (isSoulheartHostTransportError(error)) throw newSoulheartHostError(lang);
              throw error;
            } finally {
              if (timeoutHandle !== null) clearTimeout(timeoutHandle);
            }
          }, [ctx, lang]);

          const adoptSnapshot = React.useCallback((snapshot) => {
            if (!snapshot) return;
            const current = viewRef.current;
            current.directoryRevision = snapshot.consoleDirectory?.directoryRevision ?? current.directoryRevision ?? null;
            if (snapshot.consoleContext?.viewId) {
              current.viewId = snapshot.consoleContext.viewId;
              current.viewRevision = snapshot.consoleContext.targetRevision;
            } else {
              // Empty, choose-required and invalid-target states must not keep
              // a foreground target that could leak into later RPC payloads.
              current.viewId = null;
              current.viewRevision = null;
            }
            setData(snapshot);
          }, []);

          const loadSnapshot = React.useCallback(async ({ viewId = null, viewRevision = null } = {}) => {
            const seq = ++rpcSeq.current;
            setLoading(true);
            setError(null);
            try {
              const payload = { consoleViews: true };
              if (viewId) {
                payload.viewId = viewId;
                if (Number.isInteger(viewRevision)) payload.viewRevision = viewRevision;
              }
              const snapshot = await rpcCall('snapshot', payload);
              if (seq !== rpcSeq.current) return { ok: false, code: 'stale-snapshot' };
              adoptSnapshot(snapshot);
              setLoading(false);
              return { ok: true, snapshot };
            } catch (err) {
              if (seq === rpcSeq.current) {
                setData(null);
                setError(isSoulheartHostTransportError(err) ? newSoulheartHostError(lang).message : (err instanceof Error ? err.message : String(err)));
                setLoading(false);
              }
              return { ok: false, code: isSoulheartHostTransportError(err) ? 'host-unreachable' : 'snapshot-failed' };
            }
          }, [rpcCall, adoptSnapshot, lang]);

          React.useEffect(() => { void loadSnapshot({}); }, []);

          const refresh = React.useCallback(async () => {
            const current = viewRef.current;
            return await loadSnapshot(current.viewId
              ? { viewId: current.viewId, viewRevision: current.viewRevision }
              : {});
          }, [loadSnapshot]);

          const reloadDefault = React.useCallback(async () => {
            viewRef.current = { ...viewRef.current, viewId: null, viewRevision: null };
            return await loadSnapshot({});
          }, [loadSnapshot]);

          const call = React.useCallback(async (method, payload = {}) => {
            const enriched = { ...(payload && typeof payload === 'object' ? payload : {}) };
            if (method === 'snapshot') enriched.consoleViews = true;
            const current = viewRef.current;
            if (current.viewId && enriched.viewId === undefined) enriched.viewId = current.viewId;
            if (Number.isInteger(current.viewRevision) && enriched.viewRevision === undefined) enriched.viewRevision = current.viewRevision;
            return await rpcCall(method, enriched);
          }, [rpcCall]);

          const activateView = React.useCallback(async (view) => {
            if (!view?.viewId) return { ok: false, code: 'view-required' };
            rpcSeq.current += 1;
            const dirRev = viewRef.current.directoryRevision;
            const selected = await rpcCall('console.select', {
              viewId: view.viewId,
              ...(Number.isInteger(dirRev) ? { expectedDirectoryRevision: dirRev } : {}),
            });
            if (!selected?.ok) return { ok: false, code: selected?.code || 'view-select-failed' };
            const targetRevision = Number.isInteger(selected.targetRevision) ? selected.targetRevision : view.targetRevision;
            // The next request must carry the new view's target revision, never
            // the previously focused fish's revision.
            viewRef.current = { ...viewRef.current, viewId: view.viewId, viewRevision: targetRevision };
            return await loadSnapshot({ viewId: view.viewId, viewRevision: targetRevision });
          }, [rpcCall, loadSnapshot]);

          const applySnapshot = React.useCallback((snapshot) => {
            if (!snapshot) return;
            rpcSeq.current += 1;
            adoptSnapshot(snapshot);
            setLoading(false);
            setError(null);
          }, [adoptSnapshot]);

          React.useEffect(() => {
            if (!data) return;
            const sidebar = soulheartObserveSidebar();
            soulheartReportClientHealth(ctx, {
              frontendRegistered: true,
              mainPanelAvailable: true,
              sidebarVisible: sidebar ? sidebar.visible : null,
              sidebarObservation: sidebar ? sidebar.observation : 'dom-observation-unavailable',
              mainObservation: 'panel-rendered',
            });
          }, [data]);

          return h(SoulheartErrorBoundary, {
            onError: (err) => {
              const sidebar = soulheartObserveSidebar();
              soulheartReportClientHealth(ctx, {
                frontendRegistered: true, mainPanelAvailable: false,
                sidebarVisible: sidebar ? sidebar.visible : null,
                sidebarObservation: sidebar ? sidebar.observation : 'dom-observation-unavailable',
                renderError: String(err?.message ?? err ?? 'render-error').slice(0, 120),
              });
            },
          }, h(Sh51Root, {
            t, lang, data, loading, error,
            onRefresh: refresh, onReloadDefault: reloadDefault, call,
            onSnapshot: applySnapshot, onActivateView: activateView,
            useDocumentPortal,
          }));
        }

        ctx.effect(
          () => ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'soulheart' }, SoulheartPanel)),
          'soulheart.main',
        );
        ctx.effect(
          () => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
            name: 'sidebar.panellist', id: 'soulheart', order: 20, label: () => t('nav'),
          }, SidebarIcon)),
          'soulheart.sidebar',
        );
        soulheartReportClientHealth(ctx, {
          frontendRegistered: true,
          mainPanelAvailable: null,
          sidebarVisible: null,
          sidebarObservation: 'awaiting-render',
          mainObservation: 'awaiting-panel-render',
        });
      },
    };
