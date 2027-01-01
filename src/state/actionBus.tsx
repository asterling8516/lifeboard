import React, { createContext, useContext } from 'react';
import type {
  AiActionExecutionLog,
  AppStateSummaryForAi,
  LifeboardAiAction,
} from '../types/dashboard';

export interface AppActionBusValue {
  appState: AppStateSummaryForAi;
  executeAiActions: (actions: LifeboardAiAction[]) => Promise<AiActionExecutionLog[]>;
}

const AppActionBusContext = createContext<AppActionBusValue | null>(null);

export const AppActionBusProvider: React.FC<{
  value: AppActionBusValue;
  children: React.ReactNode;
}> = ({ value, children }) => {
  return (
    <AppActionBusContext.Provider value={value}>
      {children}
    </AppActionBusContext.Provider>
  );
};

export function useAppActionBus(): AppActionBusValue {
  const ctx = useContext(AppActionBusContext);
  if (!ctx) {
    throw new Error('useAppActionBus must be used inside AppActionBusProvider');
  }
  return ctx;
}
