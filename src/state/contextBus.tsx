import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { WidgetContextSnapshot } from '../types/dashboard';

export interface DashboardActivityEvent {
  id: string;
  kind: 'task-added' | 'task-completed' | 'dice-roll' | 'widget-update' | 'theme-changed';
  widgetType?: string;
  title?: string;
  detail?: string;
  meta?: {
    total?: number;
    formula?: string;
    isNat20?: boolean;
    isNat1?: boolean;
    hasErrors?: boolean;
  };
  timestamp: number;
}

export type ActivityListener = (event: DashboardActivityEvent) => void;

interface DashboardContextBusValue {
  snapshots: Record<string, WidgetContextSnapshot>;
  publishSnapshot: (snapshot: WidgetContextSnapshot) => void;
  removeSnapshot: (widgetId: string) => void;
  emitActivity: (event: Omit<DashboardActivityEvent, 'id' | 'timestamp'>) => void;
  subscribeActivity: (listener: ActivityListener) => () => void;
}

const DashboardContextBus = createContext<DashboardContextBusValue | null>(null);

const SILENT_UPDATE_TYPES = new Set(['clock', 'pet', 'sysmon', 'dice', 'tasks', 'focus']);

export const DashboardContextProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [snapshots, setSnapshots] = useState<Record<string, WidgetContextSnapshot>>({});
  const listenersRef = useRef<Set<ActivityListener>>(new Set());
  const seenSummariesRef = useRef<Map<string, string>>(new Map());

  const emitActivity = useCallback(
    (partial: Omit<DashboardActivityEvent, 'id' | 'timestamp'>) => {
      const full: DashboardActivityEvent = {
        ...partial,
        id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
      };
      for (const listener of listenersRef.current) {
        try {
          listener(full);
        } catch {
          // ignore listener errors
        }
      }
    },
    []
  );

  const subscribeActivity = useCallback((listener: ActivityListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const publishSnapshot = useCallback(
    (snapshot: WidgetContextSnapshot) => {
      const prevSummary = seenSummariesRef.current.get(snapshot.widgetId);
      seenSummariesRef.current.set(snapshot.widgetId, snapshot.summary);

      // Emit a dashboard activity event only on subsequent live updates (not initial mount)
      if (
        prevSummary !== undefined &&
        prevSummary !== snapshot.summary &&
        !SILENT_UPDATE_TYPES.has(snapshot.widgetType)
      ) {
        emitActivity({
          kind: 'widget-update',
          widgetType: snapshot.widgetType,
          title: snapshot.title,
          meta: {
            hasErrors: /\b(error|errors|crashed|down|failed)\b/i.test(snapshot.summary) &&
              !/0 error\(s\)/i.test(snapshot.summary),
          },
        });
      }

      setSnapshots((prev) => {
        const existing = prev[snapshot.widgetId];
        if (
          existing &&
          existing.summary === snapshot.summary &&
          existing.title === snapshot.title
        ) {
          return prev;
        }
        return {
          ...prev,
          [snapshot.widgetId]: snapshot,
        };
      });
    },
    [emitActivity]
  );

  const removeSnapshot = useCallback((widgetId: string) => {
    seenSummariesRef.current.delete(widgetId);
    setSnapshots((prev) => {
      if (!(widgetId in prev)) return prev;
      const next = { ...prev };
      delete next[widgetId];
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ snapshots, publishSnapshot, removeSnapshot, emitActivity, subscribeActivity }),
    [snapshots, publishSnapshot, removeSnapshot, emitActivity, subscribeActivity]
  );

  return (
    <DashboardContextBus.Provider value={value}>
      {children}
    </DashboardContextBus.Provider>
  );
};

export function useDashboardContextBus(): DashboardContextBusValue {
  const ctx = useContext(DashboardContextBus);
  if (!ctx) {
    throw new Error('useDashboardContextBus must be used inside DashboardContextProvider');
  }
  return ctx;
}
