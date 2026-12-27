import React from 'react';
import { Wallet, ArrowUpRight, ArrowDownLeft } from 'lucide-react';

interface VaultFlowSummaryProps {
  totalIncome: number;
  incomeCount: number;
  totalExpense: number;
  expenseCount: number;
  syncState?: string;
}

export const VaultFlowSummary: React.FC<VaultFlowSummaryProps> = ({
  totalIncome,
  incomeCount,
  totalExpense,
  expenseCount,
  syncState = 'synced'
}) => {
  const formatAmount = (amount: number) => {
    return amount.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  };

  return (
    <section className="space-y-2.5">
      {/* Section Header */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
          <Wallet className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span>VAULT FLOW SUMMARY</span>
        </div>

        <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--status-income-bg)] border border-[var(--status-income-border)] text-[10px] font-semibold text-[var(--status-income-text)]">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-income-text)]" aria-hidden="true" />
          <span>{syncState === 'synced' ? 'Local Sync Live' : syncState === 'syncing' ? 'Syncing...' : 'Local Vault'}</span>
        </div>
      </div>

      {/* 2-Column Summary Cards */}
      <div className="grid grid-cols-2 gap-3">
        {/* Total Income Card */}
        <div className="apple-card p-3.5 bg-gradient-to-br from-[var(--bg-secondary)] to-emerald-950/20 border-emerald-500/20 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
              Total Income
            </span>
            <div className="w-6 h-6 rounded-lg bg-[var(--status-income-bg)] text-[var(--status-income-text)] flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
          </div>
          <div>
            <div className="text-lg sm:text-xl font-bold font-mono text-[var(--status-income-text)] tracking-tight">
              +${formatAmount(totalIncome)}
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 font-medium">
              {incomeCount} deposits logged
            </p>
          </div>
        </div>

        {/* Total Expenses Card */}
        <div className="apple-card p-3.5 bg-gradient-to-br from-[var(--bg-secondary)] to-rose-950/20 border-rose-500/20 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
              Total Expenses
            </span>
            <div className="w-6 h-6 rounded-lg bg-[var(--status-expense-bg)] text-[var(--status-expense-text)] flex items-center justify-center shrink-0">
              <ArrowDownLeft className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
          </div>
          <div>
            <div className="text-lg sm:text-xl font-bold font-mono text-[var(--status-expense-text)] tracking-tight">
              -${formatAmount(totalExpense)}
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 font-medium">
              {expenseCount} debits tracked
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
