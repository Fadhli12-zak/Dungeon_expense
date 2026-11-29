import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import { useAuth } from './AuthContext';
import { SummaryData, BudgetLimit } from '../types';

export type FinancialTheme = 'theme-prosper' | 'theme-spooky';

interface ThemeContextType {
  theme: FinancialTheme;
  updateFinancialMetrics: (income: number, expense: number, budgetLimit: number) => void;
  syncTheme: (walletId?: string | null) => Promise<void>;
  chartPalette: string[];
  themeLabel: string;
}

const THEME_STORAGE_KEY = 'cointomb_theme';

const THEME_PALETTES: Record<FinancialTheme, string[]> = {
  'theme-prosper': ['#16A34A', '#22C55E', '#10B981', '#059669'],
  'theme-spooky': ['#DC2626', '#EF4444', '#B91C1C', '#991B1B'],
};

const THEME_LABELS: Record<FinancialTheme, string> = {
  'theme-prosper': '⚪ PROSPER (HEMAT)',
  'theme-spooky': '💀 SPOOKY (BOROS)',
};

export function getFinancialTheme(income: number, expense: number, budgetLimit: number): FinancialTheme {
  const isBudgetExceeded = budgetLimit > 0 && expense > (budgetLimit * 0.85);
  const isDeficit = expense > income;

  if (isDeficit || isBudgetExceeded) {
    return 'theme-spooky';
  }

  return 'theme-prosper';
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [theme, setTheme] = useState<FinancialTheme>(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'theme-spooky' || saved === 'theme-prosper' ? saved : 'theme-prosper';
  });

  const updateFinancialMetrics = useCallback((income: number, expense: number, budgetLimit: number) => {
    const computed = getFinancialTheme(income, expense, budgetLimit);
    setTheme(computed);
  }, []);

  const syncTheme = useCallback(async (walletId?: string | null) => {
    if (!user) return;
    try {
      const effectiveWalletId =
        walletId !== undefined ? walletId : localStorage.getItem('activeWalletId');
      const walletQuery = effectiveWalletId ? `?walletId=${effectiveWalletId}` : '';

      const [sumRes, budRes] = await Promise.all([
        api.get<SummaryData>(`/analytics/summary${walletQuery}`),
        api.get<BudgetLimit[]>(`/budgets${walletQuery}`),
      ]);

      const expenseMonth = Number(sumRes.month?.expense || 0);
      const incomeMonth = Number(sumRes.month?.income || 0);
      const expenseLimitBudget = budRes.find((b) => b.type === 'EXPENSE_LIMIT');
      const maxBudget = expenseLimitBudget ? Number(expenseLimitBudget.targetAmount) : 0;

      const computed = getFinancialTheme(incomeMonth, expenseMonth, maxBudget);
      setTheme(computed);
    } catch (err) {
      console.error('Failed to sync financial theme:', err);
    }
  }, [user]);

  // Automatically sync theme from server on login or page refresh on ANY route
  useEffect(() => {
    if (user) {
      void syncTheme();
    } else {
      setTheme('theme-prosper');
      localStorage.removeItem(THEME_STORAGE_KEY);
    }
  }, [user, syncTheme]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('theme-prosper', 'theme-spooky');
    root.classList.add(theme);
    root.setAttribute('data-theme', theme);
    if (user) {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    }
  }, [theme, user]);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        updateFinancialMetrics,
        syncTheme,
        chartPalette: THEME_PALETTES[theme],
        themeLabel: THEME_LABELS[theme],
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
