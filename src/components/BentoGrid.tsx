import React, { useMemo, useRef, useState } from 'react';
import {
  Copy,
  EyeOff,
  GripVertical,
  Maximize2,
  Settings,
  Trash2,
} from 'lucide-react';
import type { AiGlobalSettings, WidgetInstance } from '../types/dashboard';
import { getWidgetDefinition } from '../widgets/registry';

interface BentoGridProps {
  widgets: WidgetInstance[];
  editMode: boolean;
  gridGap: number;
  rowHeight: number;
  globalAi: AiGlobalSettings;
  userName: string;
  onUpdateWidgets: (next: WidgetInstance[]) => void;
  onUpdateWidgetConfig: (widgetId: string, partial: Record<string, unknown>) => void;
  onOpenWidgetSettings: (widgetId: string) => void;
  onDuplicateWidget: (widgetId: string) => void;
  onHideWidget: (widgetId: string) => void;
  onRemoveWidget: (widgetId: string) => void;
}

interface ActiveInteraction {
  widgetId: string;
  mode: 'move' | 'resize';
  startClientX: number;
  startClientY: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  curX: number;
  curY: number;
  curW: number;
  curH: number;
  colWidth: number;
  rowStep: number;
  minW: number;
  minH: number;
}

const COLS = 12;

function rectsOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number }
): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function resolveCollisions(
  items: WidgetInstance[],
  movedId: string,
  target: { x: number; y: number; w: number; h: number }
): WidgetInstance[] {
  const next = items.map((item) =>
    item.id === movedId ? { ...item, ...target } : { ...item }
  );

  // Iteratively push down any colliding items (except the actively moved one)
  const queue: string[] = [movedId];
  let safety = 0;
  while (queue.length > 0 && safety < 200) {
    safety++;
    const currentId = queue.shift()!;
    const current = next.find((w) => w.id === currentId);
    if (!current) continue;

    for (const other of next) {
      if (other.id === current.id || other.id === movedId || other.hidden) continue;
      if (rectsOverlap(current, other)) {
        other.y = current.y + current.h;
        queue.push(other.id);
      }
    }
  }
  return next;
}

export const BentoGrid: React.FC<BentoGridProps> = ({
  widgets,
  editMode,
  gridGap,
  rowHeight,
  globalAi,
  userName,
  onUpdateWidgets,
  onUpdateWidgetConfig,
  onOpenWidgetSettings,
  onDuplicateWidget,
  onHideWidget,
  onRemoveWidget,
}) => {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [interaction, setInteraction] = useState<ActiveInteraction | null>(null);

  const startPointerInteraction = (
    e: React.PointerEvent,
    widget: WidgetInstance,
    mode: 'move' | 'resize'
  ) => {
    if (!editMode) return;
    // Don't start drag when clicking interactive buttons inside header
    if (
      mode === 'move' &&
      (e.target as HTMLElement).closest('button, input, select, textarea, a')
    ) {
      return;
    }

    const gridEl = gridRef.current;
    if (!gridEl) return;

    e.preventDefault();
    e.stopPropagation();

    const rect = gridEl.getBoundingClientRect();
    const colWidth = (rect.width + gridGap) / COLS;
    const rowStep = rowHeight + gridGap;
    const def = getWidgetDefinition(widget.type);

    const state: ActiveInteraction = {
      widgetId: widget.id,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: widget.x,
      origY: widget.y,
      origW: widget.w,
      origH: widget.h,
      curX: widget.x,
      curY: widget.y,
      curW: widget.w,
      curH: widget.h,
      colWidth,
      rowStep,
      minW: def.minSize.w,
      minH: def.minSize.h,
    };

    setInteraction(state);

    let latest = state;

    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - latest.startClientX;
      const dy = moveEvent.clientY - latest.startClientY;
      const deltaCols = Math.round(dx / latest.colWidth);
      const deltaRows = Math.round(dy / latest.rowStep);

      if (latest.mode === 'move') {
        const nextX = Math.max(0, Math.min(COLS - latest.origW, latest.origX + deltaCols));
        const nextY = Math.max(0, latest.origY + deltaRows);
        latest = { ...latest, curX: nextX, curY: nextY };
      } else {
        const maxW = COLS - latest.origX;
        const nextW = Math.max(latest.minW, Math.min(maxW, latest.origW + deltaCols));
        const nextH = Math.max(latest.minH, Math.min(12, latest.origH + deltaRows));
        latest = { ...latest, curW: nextW, curH: nextH };
      }
      setInteraction(latest);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);

      const resolved = resolveCollisions(widgets, latest.widgetId, {
        x: latest.curX,
        y: latest.curY,
        w: latest.curW,
        h: latest.curH,
      });
      onUpdateWidgets(resolved);
      setInteraction(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const visibleWidgets = useMemo(
    () => widgets.filter((w) => !w.hidden),
    [widgets]
  );

  const renderedWidgets = useMemo(() => {
    if (!interaction) return visibleWidgets;
    return resolveCollisions(visibleWidgets, interaction.widgetId, {
      x: interaction.curX,
      y: interaction.curY,
      w: interaction.curW,
      h: interaction.curH,
    });
  }, [visibleWidgets, interaction]);

  return (
    <div
      ref={gridRef}
      className={`bento-grid${editMode ? ' is-editing' : ''}`}
      aria-label="Dashboard widget grid"
    >
      {interaction ? (
        <div
          className="bento-placeholder"
          style={{
            gridColumn: `${interaction.curX + 1} / span ${interaction.curW}`,
            gridRow: `${interaction.curY + 1} / span ${interaction.curH}`,
          }}
        />
      ) : null}

      {renderedWidgets.map((widget) => {
        const def = getWidgetDefinition(widget.type);
        const WidgetComp = def.component;
        const Icon = def.icon;
        const isDragging = interaction?.widgetId === widget.id;
        const hideHeader = Boolean(widget.hideHeader && !editMode);

        return (
          <section
            key={widget.id}
            className={`widget-card${editMode ? ' is-editing' : ''}${isDragging ? ' is-dragging' : ''}${hideHeader ? ' no-header' : ''}`}
            data-has-accent={widget.customAccent ? 'true' : 'false'}
            style={{
              gridColumn: `${widget.x + 1} / span ${widget.w}`,
              gridRow: `${widget.y + 1} / span ${widget.h}`,
              ...(widget.customAccent
                ? ({ '--widget-accent': widget.customAccent } as React.CSSProperties)
                : {}),
            }}
            aria-label={widget.title}
          >
            {hideHeader ? (
              <div className="widget-floating-actions">
                <button
                  type="button"
                  className="btn btn-icon btn-ghost"
                  title="Widget settings"
                  aria-label={`Configure ${widget.title}`}
                  onClick={() => onOpenWidgetSettings(widget.id)}
                >
                  <Settings size={14} />
                </button>
              </div>
            ) : (
              <header
                className={`widget-header${editMode ? ' drag-handle' : ''}`}
                onPointerDown={(e) => startPointerInteraction(e, widget, 'move')}
              >
                <div className="widget-title-wrap">
                  {editMode ? (
                    <GripVertical size={15} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                  ) : (
                    <Icon
                      size={15}
                      style={{
                        color: widget.customAccent || 'var(--accent)',
                        flexShrink: 0,
                      }}
                    />
                  )}
                  <h2 className="widget-title">{widget.title}</h2>
                </div>
                <div className="widget-header-actions">
                  {editMode ? (
                    <span
                      className="pill"
                      style={{ fontSize: '0.7rem', padding: '1px 6px', marginRight: 4 }}
                    >
                      {widget.w}×{widget.h}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-icon btn-ghost"
                    title="Widget settings"
                    aria-label={`Configure ${widget.title}`}
                    onClick={() => onOpenWidgetSettings(widget.id)}
                  >
                    <Settings size={14} />
                  </button>
                  {editMode ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-icon btn-ghost"
                        title="Hide widget (keeps settings saved)"
                        aria-label={`Hide ${widget.title}`}
                        onClick={() => onHideWidget(widget.id)}
                      >
                        <EyeOff size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-icon btn-ghost"
                        title="Duplicate widget"
                        aria-label={`Duplicate ${widget.title}`}
                        onClick={() => onDuplicateWidget(widget.id)}
                      >
                        <Copy size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-icon btn-ghost"
                        title="Remove widget"
                        aria-label={`Remove ${widget.title}`}
                        style={{ color: 'var(--danger)' }}
                        onClick={() => onRemoveWidget(widget.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </>
                  ) : null}
                </div>
              </header>
            )}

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

            {editMode ? (
              <div
                className="resize-handle"
                title="Drag to resize widget"
                role="separator"
                aria-label={`Resize ${widget.title}`}
                onPointerDown={(e) => startPointerInteraction(e, widget, 'resize')}
              >
                <Maximize2 size={11} style={{ transform: 'rotate(90deg)' }} />
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
};
