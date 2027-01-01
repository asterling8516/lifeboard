import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Layers,
  LayoutGrid,
  Maximize2,
  Monitor,
  Palette,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import type {
  AiGlobalSettings,
  DashboardPage,
  DisplayInfo,
  DockEdge,
  DockRuntimeState,
  UpdaterState,
  WindowSettingsConfig,
} from '../types/dashboard';
import { getWidgetDefinition } from '../widgets/registry';
import { UpdateBanner } from './UpdateBanner';

interface DockShellProps {
  pages: DashboardPage[];
  activePage: DashboardPage;
  dockState: DockRuntimeState;
  windowSettings: WindowSettingsConfig;
  globalAi: AiGlobalSettings;
  userName: string;
  updater: UpdaterState;
  showUpdateBanner: boolean;
  onDownloadUpdate: () => void;
  onInstallUpdate: () => void;
  onDismissUpdateBanner: () => void;
  onSelectPage: (pageId: string) => void;
  onUpdateWidgetConfig: (widgetId: string, partial: Record<string, unknown>) => void;
  onOpenWidgetSettings: (widgetId: string) => void;
  onOpenCatalog: () => void;
  onOpenCustomize: () => void;
  onUpdateWindowSettings: (partial: Partial<WindowSettingsConfig>) => void;
  onCloseApp: () => void;
}

export const DockShell: React.FC<DockShellProps> = ({
  pages,
  activePage,
  dockState,
  windowSettings,
  globalAi,
  userName,
  updater,
  showUpdateBanner,
  onDownloadUpdate,
  onInstallUpdate,
  onDismissUpdateBanner,
  onSelectPage,
  onUpdateWidgetConfig,
  onOpenWidgetSettings,
  onOpenCatalog,
  onOpenCustomize,
  onUpdateWindowSettings,
  onCloseApp,
}) => {
  const [focusedWidgetId, setFocusedWidgetId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [now, setNow] = useState(() => new Date());
  const [displays, setDisplays] = useState<DisplayInfo[]>([]);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 15000);
    bridge.listDisplays().then(setDisplays).catch(() => {});
    return () => window.clearInterval(t);
  }, []);

  const activeWidgets = useMemo(
    () => activePage.widgets.filter((w) => !w.hidden),
    [activePage.widgets]
  );

  // Reset focused widget if page changes and widget isn't on the new page
  useEffect(() => {
    if (focusedWidgetId && !activeWidgets.some((w) => w.id === focusedWidgetId)) {
      setFocusedWidgetId(null);
    }
  }, [activeWidgets, focusedWidgetId]);

  const timeHh = String(now.getHours() % 12 || 12).padStart(2, '0');
  const timeMm = String(now.getMinutes()).padStart(2, '0');

  const visibleWidgets = useMemo(() => {
    let list = activeWidgets;
    if (focusedWidgetId) {
      list = list.filter((w) => w.id === focusedWidgetId);
    } else if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter(
        (w) =>
          w.title.toLowerCase().includes(q) || w.type.toLowerCase().includes(q)
      );
    }
    return list;
  }, [activeWidgets, focusedWidgetId, searchQuery]);

  const isExpanded = dockState.expanded;
  const edge = dockState.dockEdge;
  const isLeft = edge === 'left';
  const isBottom = edge === 'bottom';

  const cycleDockEdge = () => {
    const order: DockEdge[] = ['right', 'bottom', 'left'];
    const next = order[(order.indexOf(edge) + 1) % order.length];
    onUpdateWindowSettings({ dockEdge: next });
  };

  const cycleMonitor = async () => {
    const list = await bridge.listDisplays().catch(() => displays);
    setDisplays(list);
    if (list.length <= 1) return;
    const currentIdx = list.findIndex((d) => d.id === windowSettings.displayId);
    const nextDisplay = list[(currentIdx + 1) % list.length];
    onUpdateWindowSettings({ displayId: nextDisplay.id });
  };

  const railElement = (
    <aside
      className={`dock-rail${isBottom ? ' horizontal' : ''}`}
      aria-label="Lifeboard quick rail"
      style={
        isBottom
          ? isExpanded
            ? { minHeight: Math.max(48, (windowSettings.dockRailWidth || 62) - 8) }
            : { height: '100%' }
          : isExpanded
            ? { width: Math.max(52, windowSettings.dockRailWidth || 62) }
            : { width: '100%' }
      }
    >
      <div className="dock-rail-top">
        <button
          type="button"
          className="dock-brand-btn"
          title="Lifeboard — Overview (All Widgets)"
          aria-label="Show all widgets"
          onClick={() => setFocusedWidgetId(null)}
        >
          <Sparkles size={17} />
        </button>

        <div className="dock-mini-clock" title={now.toLocaleString()}>
          {isBottom ? (
            <span>
              {timeHh}:{timeMm}
            </span>
          ) : (
            <>
              <span>{timeHh}</span>
              <span>{timeMm}</span>
            </>
          )}
        </div>
      </div>

      {/* Widget Icon Strip */}
      <nav className="dock-rail-icons" aria-label="Widgets">
        <button
          type="button"
          className={`dock-rail-item${focusedWidgetId === null ? ' active' : ''}`}
          title="All Widgets"
          aria-label="All Widgets"
          onClick={() => setFocusedWidgetId(null)}
        >
          <LayoutGrid size={17} />
        </button>

        {activeWidgets.map((widget) => {
          const def = getWidgetDefinition(widget.type);
          const Icon = def.icon;
          const active = focusedWidgetId === widget.id;
          return (
            <button
              key={widget.id}
              type="button"
              className={`dock-rail-item${active ? ' active' : ''}`}
              title={widget.title}
              aria-label={widget.title}
              onClick={() => setFocusedWidgetId(active ? null : widget.id)}
            >
              <Icon size={17} />
            </button>
          );
        })}
      </nav>

      {/* Bottom / Right Quick Controls */}
      <div className="dock-rail-bottom">
        <button
          type="button"
          className={`dock-rail-item${windowSettings.dockPinned ? ' active' : ''}`}
          title={windowSettings.dockPinned ? 'Unpin (auto-collapse on mouse leave)' : 'Pin dock open'}
          aria-label={windowSettings.dockPinned ? 'Unpin dock' : 'Pin dock open'}
          onClick={() =>
            onUpdateWindowSettings({ dockPinned: !windowSettings.dockPinned })
          }
        >
          {windowSettings.dockPinned ? <Pin size={15} /> : <PinOff size={15} />}
        </button>

        {displays.length > 1 ? (
          <button
            type="button"
            className="dock-rail-item"
            title="Move dock to next monitor"
            aria-label="Switch monitor"
            onClick={() => void cycleMonitor()}
          >
            <Monitor size={15} />
          </button>
        ) : null}

        <button
          type="button"
          className="dock-rail-item"
          title="Cycle dock edge (Right → Bottom → Left)"
          aria-label="Cycle dock screen edge"
          onClick={cycleDockEdge}
        >
          <ArrowLeftRight size={15} />
        </button>

        <button
          type="button"
          className="dock-rail-item"
          title="Open Full Dashboard Window"
          aria-label="Expand to full dashboard"
          onClick={() => onUpdateWindowSettings({ mode: 'full' })}
        >
          <Maximize2 size={15} />
        </button>
      </div>
    </aside>
  );

  const drawerElement = isExpanded ? (
    <div className="dock-drawer">
      {/* Drawer Header */}
      <div className="dock-drawer-head">
        <div className="field-row" style={{ gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <strong style={{ fontSize: '0.96rem', letterSpacing: '-0.02em' }}>
              {userName ? `${userName}'s Lifeboard` : 'Lifeboard'}
            </strong>
            <span
              className="pill"
              style={{ fontSize: '0.68rem', padding: '1px 7px' }}
              title="Always on top status"
            >
              {windowSettings.alwaysOnTop ? 'On Top' : 'Normal'}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              title="Add Widget"
              aria-label="Add Widget"
              onClick={onOpenCatalog}
            >
              <Plus size={15} />
            </button>
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              title="Customize Theme, Colors & Dock"
              aria-label="Customize"
              onClick={onOpenCustomize}
            >
              <Palette size={15} />
            </button>
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              title="Close Lifeboard"
              aria-label="Close Lifeboard"
              onClick={onCloseApp}
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Search / Quick Filter Bar (inspired by screenshot) */}
        <div style={{ position: 'relative' }}>
          <Search
            size={13}
            style={{
              position: 'absolute',
              left: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
            }}
          />
          <input
            className="input"
            style={{ padding: '6px 10px 6px 30px', fontSize: '0.82rem', borderRadius: 11 }}
            placeholder="Filter widgets..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (e.target.value.trim()) setFocusedWidgetId(null);
            }}
          />
        </div>

        {/* Page Tabs */}
        {pages.length > 1 ? (
          <div className="page-tabs" style={{ marginTop: 2 }}>
            {pages.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`page-tab${p.id === activePage.id ? ' active' : ''}`}
                style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                onClick={() => onSelectPage(p.id)}
              >
                <Layers size={11} />
                <span>{p.name}</span>
              </button>
            ))}
          </div>
        ) : null}

        {showUpdateBanner ? (
          <UpdateBanner
            updater={updater}
            compact
            onDownload={onDownloadUpdate}
            onInstall={onInstallUpdate}
            onDismiss={onDismissUpdateBanner}
          />
        ) : null}
      </div>

      {/* Widgets Stack inside Drawer */}
      <div className="dock-drawer-body">
        {visibleWidgets.length === 0 ? (
          <div className="item-card" style={{ textAlign: 'center', padding: 20 }}>
            <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginBottom: 10 }}>
              No matching widgets on this page.
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenCatalog}>
              <Plus size={13} /> Add Widget
            </button>
          </div>
        ) : (
          visibleWidgets.map((widget) => {
            const def = getWidgetDefinition(widget.type);
            const WidgetComp = def.component;
            const Icon = def.icon;
            const isSingleFocus = Boolean(focusedWidgetId === widget.id);

            return (
              <section
                key={widget.id}
                className={`widget-card dock-widget-card${isSingleFocus ? ' dock-widget-focused' : ''}`}
                data-has-accent={widget.customAccent ? 'true' : 'false'}
                style={
                  widget.customAccent
                    ? ({ '--widget-accent': widget.customAccent } as React.CSSProperties)
                    : undefined
                }
              >
                <header className="widget-header">
                  <div className="widget-title-wrap">
                    <Icon
                      size={14}
                      style={{ color: widget.customAccent || 'var(--accent)', flexShrink: 0 }}
                    />
                    <h2 className="widget-title">{widget.title}</h2>
                  </div>
                  <div className="widget-header-actions" style={{ opacity: 0.9 }}>
                    <button
                      type="button"
                      className="btn btn-icon btn-ghost"
                      style={{ width: 26, height: 26 }}
                      title={isSingleFocus ? 'Show all widgets' : 'Focus this widget'}
                      onClick={() =>
                        setFocusedWidgetId(isSingleFocus ? null : widget.id)
                      }
                    >
                      <Maximize2 size={12} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-icon btn-ghost"
                      style={{ width: 26, height: 26 }}
                      title="Widget settings"
                      onClick={() => onOpenWidgetSettings(widget.id)}
                    >
                      <Settings size={13} />
                    </button>
                  </div>
                </header>
                <div className="widget-body">
                  <WidgetComp
                    widget={widget}
                    config={widget.config}
                    onUpdateConfig={(partial) =>
                      onUpdateWidgetConfig(widget.id, partial as Record<string, unknown>)
                    }
                    onOpenSettings={() => onOpenWidgetSettings(widget.id)}
                    globalAi={globalAi}
                    userName={userName}
                  />
                </div>
              </section>
            );
          })
        )}
      </div>
    </div>
  ) : null;

  return (
    <div
      className={`dock-capsule${isExpanded ? ' expanded' : ' collapsed'} edge-${edge}`}
    >
      {isLeft ? (
        <>
          {railElement}
          {drawerElement}
        </>
      ) : (
        <>
          {drawerElement}
          {railElement}
        </>
      )}
    </div>
  );
};
