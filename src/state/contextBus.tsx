import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { WidgetContextSnapshot } from '../types/dashboard';

interface DashboardContextBusValue {
  snapshots: Record<string, WidgetContextSnapshot>;
  publishSnapshot: (snapshot: WidgetContextSnapshot) => void;
  removeSnapshot: (widgetId: string) => void;
}

const DashboardContextBus = createContext<DashboardContextBusValue | null>(null);

export const DashboardContextProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [snapshots, setSnapshots] = useState<Record<string, WidgetContextSnapshot>>({});

  const publishSnapshot = useCallback((snapshot: WidgetContextSnapshot) => {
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
  }, []);

  const removeSnapshot = useCallback((widgetId: string) => {
    setSnapshots((prev) => {
      if (!(widgetId in prev)) return prev;
      const next = { ...prev };
      delete next[widgetId];
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ snapshots, publishSnapshot, removeSnapshot }),
    [snapshots, publishSnapshot, removeSnapshot]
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
