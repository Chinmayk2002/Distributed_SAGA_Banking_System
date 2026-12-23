"use client";

import {
  ArrowUpRight,
  CreditCard,
  ShieldAlert,
  Activity,
  Gauge,
  Plus,
  Send,
  RefreshCw,
  ArrowRight,
  Wallet,
} from "lucide-react";
import type {
  AccountResponse,
  NavTab,
  RateLimitInfo,
  TransactionResponse,
} from "@/lib/types";
import {
  formatDateTime,
  formatINR,
  maskAccountNumber,
  shortId,
  splitCurrency,
} from "@/lib/format";
import { StatusBadge } from "./StatusBadge";
import { SagaTracker } from "./SagaTracker";

export function OverviewView({
  accounts,
  transactions,
  activeSaga,
  rateLimit,
  refreshing,
  onNavigate,
  onRefreshAll,
  onVerifyOtp,
  onOpenCreateAccount,
}: {
  accounts: AccountResponse[];
  transactions: TransactionResponse[];
  activeSaga: TransactionResponse | null;
  rateLimit: RateLimitInfo | null;
  refreshing: boolean;
  onNavigate: (tab: NavTab) => void;
  onRefreshAll: () => void;
  onVerifyOtp: (tx: TransactionResponse) => void;
  onOpenCreateAccount: () => void;
}) {
  const totalBalance = accounts.reduce(
    (sum, a) => sum + Number(a.balance || 0),
    0
  );
  const { whole, cents } = splitCurrency(totalBalance);
  const activeCount = accounts.filter((a) => a.status === "ACTIVE").length;
  const blockedCount = accounts.filter((a) => a.status === "BLOCKED").length;
  const pendingOtp = transactions.filter(
    (t) => t.status === "PENDING_VERIFICATION"
  );
  const completedCount = transactions.filter(
    (t) => t.status === "COMPLETED"
  ).length;
  const flaggedCount = transactions.filter(
    (t) => t.status === "FLAGGED" || t.status === "FAILED"
  ).length;

  const rlRemaining = rateLimit?.remaining ?? null;
  const rlBurst = rateLimit?.burstCapacity ?? 20;
  const rlPercent =
    rlRemaining !== null ? Math.min(100, Math.round((rlRemaining / rlBurst) * 100)) : 100;

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Exception-First OTP Banner */}
      {pendingOtp.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-[#fbbf24]/8 border border-[#fbbf24]/25">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#fbbf24]/15 flex items-center justify-center text-[#fbbf24] shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#fef3c7]">
                {pendingOtp.length} transfer{pendingOtp.length > 1 ? "s" : ""} paused for OTP verification
              </p>
              <p className="text-xs text-[#fde68a]/80 mt-0.5">
                Triggered by real-time fraud detection. Verify within 5 minutes to settle or avoid refund.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onVerifyOtp(pendingOtp[0])}
            className="btn-primary bg-[#fbbf24] hover:bg-[#fcd34d] text-[#241900] text-xs py-2 px-4"
          >
            Verify OTP Now
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top Verdict Row (Asymmetric Bento) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 card-surface p-6 flex flex-col justify-between relative overflow-hidden">
          <div className="absolute -right-10 -top-10 w-44 h-44 rounded-full bg-[#10b981]/8 blur-3xl pointer-events-none" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-[0.12em] text-[#667085]">
              Total Liquidity
            </span>
            <button
              type="button"
              onClick={onRefreshAll}
              disabled={refreshing || accounts.length === 0}
              className="text-[#667085] hover:text-[#f2f4f8] transition-colors cursor-pointer disabled:opacity-40"
              title="Refresh all balances"
            >
              <RefreshCw
                className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`}
              />
            </button>
          </div>
          <div className="mt-5">
            <div className="flex items-baseline gap-1 tabular-nums">
              <span className="text-2xl font-medium text-[#667085]">₹</span>
              <span className="text-4xl sm:text-[42px] font-semibold tracking-tight text-[#f2f4f8]">
                {whole}
              </span>
              <span className="text-xl font-medium text-[#667085]">
                .{cents}
              </span>
            </div>
            <p className="text-xs text-[#98a2b3] mt-2">
              Across {accounts.length} tracked account
              {accounts.length === 1 ? "" : "s"} in MySQL{" "}
              <span className="font-mono text-[#667085]">account_db</span>
            </p>
          </div>
          <div className="mt-6 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate("transfers")}
              className="btn-primary text-xs py-2 px-3.5"
            >
              <Send className="w-3.5 h-3.5" />
              Send Transfer
            </button>
            <button
              type="button"
              onClick={onOpenCreateAccount}
              className="btn-secondary text-xs py-2 px-3.5"
            >
              <Plus className="w-3.5 h-3.5" />
              New Account
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="card-surface p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#667085] font-medium">Accounts</span>
              <Wallet className="w-4 h-4 text-[#34d399]" />
            </div>
            <div className="mt-6">
              <p className="text-3xl font-semibold tabular-nums text-[#f2f4f8]">
                {accounts.length}
              </p>
              <div className="mt-2 flex items-center gap-2 text-xs">
                <span className="text-[#34d399]">{activeCount} active</span>
                {blockedCount > 0 && (
                  <>
                    <span className="text-white/15">•</span>
                    <span className="text-[#fb7185]">
                      {blockedCount} blocked
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="card-surface p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#667085] font-medium">
                SAGA Ledger
              </span>
              <Activity className="w-4 h-4 text-[#38bdf8]" />
            </div>
            <div className="mt-6">
              <p className="text-3xl font-semibold tabular-nums text-[#f2f4f8]">
                {transactions.length}
              </p>
              <div className="mt-2 flex items-center gap-2 text-xs">
                <span className="text-[#34d399]">{completedCount} settled</span>
                {flaggedCount > 0 && (
                  <>
                    <span className="text-white/15">•</span>
                    <span className="text-[#fb7185]">
                      {flaggedCount} flagged
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="card-surface p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#667085] font-medium">
                Gateway Limit
              </span>
              <Gauge className="w-4 h-4 text-[#d4b06a]" />
            </div>
            <div className="mt-6">
              <p className="text-3xl font-semibold tabular-nums text-[#f2f4f8]">
                {rlRemaining !== null ? rlRemaining : "—"}
                <span className="text-sm font-normal text-[#667085]">
                  /{rlBurst}
                </span>
              </p>
              <div className="mt-3 h-1.5 w-full rounded-full bg-white/8 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#10b981] transition-all duration-300"
                  style={{ width: `${rlPercent}%` }}
                />
              </div>
              <p className="text-[11px] text-[#667085] mt-1.5">
                Redis token bucket
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Live SAGA Tracker */}
      {activeSaga && (
        <SagaTracker transaction={activeSaga} onVerifyOtp={onVerifyOtp} />
      )}

      {/* Lower Split: Recent Activity + Quick Accounts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 card-surface overflow-hidden">
          <div className="px-5 py-4 border-b border-white/7 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#f2f4f8]">
                Recent Transfers
              </h2>
              <p className="text-xs text-[#667085] mt-0.5">
                Real-time SAGA status from transaction-service
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("history")}
              className="text-xs font-medium text-[#34d399] hover:text-[#6ee7b7] inline-flex items-center gap-1 cursor-pointer"
            >
              View all <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {transactions.length === 0 ? (
            <div className="p-10 text-center">
              <Activity className="w-8 h-8 text-[#667085] mx-auto mb-3 opacity-60" />
              <p className="text-sm text-[#98a2b3] font-medium">
                No transfers yet
              </p>
              <p className="text-xs text-[#667085] mt-1">
                Create two accounts and initiate a transfer to watch Kafka +
                Redis fraud detection in action.
              </p>
              <button
                type="button"
                onClick={() => onNavigate("transfers")}
                className="btn-secondary text-xs mt-4"
              >
                Go to Transfers
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/7 text-[11px] uppercase tracking-[0.08em] text-[#667085]">
                    <th className="py-3 px-5 font-medium">Route</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Amount</th>
                    <th className="py-3 px-5 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] text-sm">
                  {transactions.slice(0, 6).map((tx) => (
                    <tr
                      key={tx.id}
                      className="hover:bg-white/[0.025] transition-colors"
                    >
                      <td className="py-3.5 px-5">
                        <p className="font-mono text-xs text-[#f2f4f8]">
                          {maskAccountNumber(tx.senderAccountNumber)}{" "}
                          <span className="text-[#667085]">→</span>{" "}
                          {maskAccountNumber(tx.receiverAccountNumber)}
                        </p>
                        <p className="text-[11px] text-[#667085] mt-0.5 truncate max-w-[240px]">
                          {tx.description || shortId(tx.id)}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <StatusBadge status={tx.status} />
                          {tx.status === "PENDING_VERIFICATION" && (
                            <button
                              type="button"
                              onClick={() => onVerifyOtp(tx)}
                              className="text-[11px] font-medium text-[#fbbf24] hover:underline cursor-pointer"
                            >
                              Verify
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-medium tabular-nums text-[#f2f4f8]">
                        {formatINR(Number(tx.amount))}
                      </td>
                      <td className="py-3.5 px-5 text-right text-xs text-[#667085] whitespace-nowrap">
                        {formatDateTime(tx.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 card-surface overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-white/7 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#f2f4f8]">
              Saved Accounts
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("accounts")}
              className="text-xs font-medium text-[#34d399] hover:text-[#6ee7b7] inline-flex items-center gap-1 cursor-pointer"
            >
              Manage <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {accounts.length === 0 ? (
            <div className="p-8 text-center my-auto">
              <CreditCard className="w-8 h-8 text-[#667085] mx-auto mb-3 opacity-60" />
              <p className="text-sm text-[#98a2b3] font-medium">
                No accounts added
              </p>
              <p className="text-xs text-[#667085] mt-1">
                Create an account or look up an existing 12-digit number.
              </p>
              <button
                type="button"
                onClick={onOpenCreateAccount}
                className="btn-primary text-xs mt-4"
              >
                <Plus className="w-3.5 h-3.5" />
                Create Account
              </button>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {accounts.slice(0, 5).map((acc) => (
                <div
                  key={acc.accountNumber}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.025] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#f2f4f8] truncate">
                      {acc.accountHolderName}
                    </p>
                    <p className="text-xs font-mono text-[#667085] mt-0.5">
                      {maskAccountNumber(acc.accountNumber)} · {acc.accountType}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-mono font-medium tabular-nums text-[#f2f4f8]">
                      {formatINR(Number(acc.balance))}
                    </p>
                    <p
                      className={`text-[11px] font-medium ${
                        acc.status === "ACTIVE"
                          ? "text-[#34d399]"
                          : "text-[#fb7185]"
                      }`}
                    >
                      {acc.status}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
