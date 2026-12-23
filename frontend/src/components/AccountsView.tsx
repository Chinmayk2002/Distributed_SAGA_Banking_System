"use client";

import { useState } from "react";
import {
  Plus,
  Search,
  RefreshCw,
  Ban,
  ArrowDownLeft,
  ArrowUpRight,
  Copy,
  Check,
  Loader2,
  Trash2,
} from "lucide-react";
import type { AccountResponse, AccountType, CreateAccountRequest } from "@/lib/types";
import { formatINR, groupAccountNumber } from "@/lib/format";
import { StatusBadge } from "./StatusBadge";

export function AccountsView({
  accounts,
  onCreateAccount,
  onLookupAccount,
  onRefreshAccount,
  onAdjustBalance,
  onBlockAccount,
  onRemoveLocal,
}: {
  accounts: AccountResponse[];
  onCreateAccount: (payload: CreateAccountRequest) => Promise<void>;
  onLookupAccount: (accountNumber: string) => Promise<void>;
  onRefreshAccount: (accountNumber: string) => Promise<void>;
  onAdjustBalance: (
    accountNumber: string,
    mode: "credit" | "deduct",
    amount: number
  ) => Promise<void>;
  onBlockAccount: (accountNumber: string) => Promise<void>;
  onRemoveLocal: (accountNumber: string) => void;
}) {
  const [lookupInput, setLookupInput] = useState("");
  const [lookingUp, setLookingUp] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [accountType, setAccountType] = useState<AccountType>("SAVINGS");
  const [initialBalance, setInitialBalance] = useState("10000");
  const [creating, setCreating] = useState(false);

  const [adjustTarget, setAdjustTarget] = useState<{
    account: AccountResponse;
    mode: "credit" | "deduct";
  } | null>(null);
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjusting, setAdjusting] = useState(false);
  const [copiedAcc, setCopiedAcc] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const bal = Number(initialBalance);
    if (!name.trim() || !email.trim() || !phone.trim() || !(bal > 0)) return;
    setCreating(true);
    try {
      await onCreateAccount({
        accountHolderName: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        accountType,
        initialBalance: bal,
      });
      setName("");
      setEmail("");
      setPhone("");
      setInitialBalance("10000");
    } finally {
      setCreating(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupInput.trim()) return;
    setLookingUp(true);
    try {
      await onLookupAccount(lookupInput.trim());
      setLookupInput("");
    } finally {
      setLookingUp(false);
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(adjustAmount);
    if (!adjustTarget || !(amt > 0)) return;
    setAdjusting(true);
    try {
      await onAdjustBalance(
        adjustTarget.account.accountNumber,
        adjustTarget.mode,
        amt
      );
      setAdjustTarget(null);
      setAdjustAmount("");
    } finally {
      setAdjusting(false);
    }
  };

  const copyAccount = (num: string) => {
    navigator.clipboard.writeText(num);
    setCopiedAcc(num);
    setTimeout(() => setCopiedAcc(null), 1500);
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Top Row: Lookup + Create Account */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 card-surface p-6">
          <h2 className="text-sm font-semibold text-[#f2f4f8]">
            Create New Account
          </h2>
          <p className="text-xs text-[#667085] mt-0.5 mb-5">
            Maps to <span className="font-mono">POST /api/v1/accounts</span>
          </p>
          <form
            onSubmit={handleCreate}
            className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
          >
            <div>
              <label className="block text-xs text-[#98a2b3] mb-1.5">
                Holder Name
              </label>
              <input
                className="input-field"
                placeholder="e.g. Aarav Sharma"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-xs text-[#98a2b3] mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                className="input-field"
                placeholder="aarav@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-xs text-[#98a2b3] mb-1.5">
                Phone Number
              </label>
              <input
                className="input-field font-mono"
                placeholder="9876543210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs text-[#98a2b3] mb-1.5">
                  Type
                </label>
                <select
                  className="input-field"
                  value={accountType}
                  onChange={(e) =>
                    setAccountType(e.target.value as AccountType)
                  }
                >
                  <option value="SAVINGS">SAVINGS</option>
                  <option value="CURRENT">CURRENT</option>
                  <option value="FIXED_DEPOSIT">FIXED_DEPOSIT</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#98a2b3] mb-1.5">
                  Initial (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  className="input-field font-mono tabular-nums"
                  value={initialBalance}
                  onChange={(e) => setInitialBalance(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="sm:col-span-2 pt-1">
              <button
                type="submit"
                disabled={creating}
                className="btn-primary w-full sm:w-auto px-5"
              >
                {creating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Creating…
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    Open Account
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        <div className="lg:col-span-5 card-surface p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#f2f4f8]">
              Look Up Existing Account
            </h2>
            <p className="text-xs text-[#667085] mt-0.5 mb-5">
              Maps to{" "}
              <span className="font-mono">
                GET /api/v1/accounts/&#123;accountNumber&#125;
              </span>
            </p>
            <form onSubmit={handleLookup} className="space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-[#667085] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  className="input-field pl-10 font-mono"
                  placeholder="Enter 12-digit account number"
                  value={lookupInput}
                  onChange={(e) => setLookupInput(e.target.value)}
                />
              </div>
              <button
                type="submit"
                disabled={lookingUp || !lookupInput.trim()}
                className="btn-secondary w-full"
              >
                {lookingUp ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Fetching…
                  </>
                ) : (
                  "Fetch & Pin Account"
                )}
              </button>
            </form>
          </div>
          <div className="mt-6 p-3.5 rounded-xl bg-[#0b0f17] border border-white/7 text-xs text-[#667085]">
            Pinned accounts are saved locally in your browser so you can switch
            between sender/receiver quickly across sessions.
          </div>
        </div>
      </div>

      {/* Account Cards Grid */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-[#f2f4f8]">
            Managed Accounts ({accounts.length})
          </h2>
        </div>

        {accounts.length === 0 ? (
          <div className="card-surface p-12 text-center text-sm text-[#667085]">
            No accounts yet. Open your first account above or look up an
            existing one.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {accounts.map((acc) => (
              <div
                key={acc.accountNumber}
                className="card-surface p-5 flex flex-col justify-between relative overflow-hidden group hover:border-white/15 transition-colors"
              >
                <div className="absolute right-0 top-0 w-32 h-32 rounded-full bg-[#10b981]/[0.04] blur-2xl pointer-events-none" />
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#f2f4f8] truncate">
                        {acc.accountHolderName}
                      </p>
                      <p className="text-xs text-[#667085] truncate mt-0.5">
                        {acc.email}
                      </p>
                    </div>
                    <StatusBadge status={acc.status} />
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-2">
                    <span className="font-mono text-sm tracking-wider text-[#cbd5e1]">
                      {groupAccountNumber(acc.accountNumber)}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyAccount(acc.accountNumber)}
                      className="text-[#667085] hover:text-[#f2f4f8] cursor-pointer"
                      title="Copy account number"
                    >
                      {copiedAcc === acc.accountNumber ? (
                        <Check className="w-3.5 h-3.5 text-[#34d399]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  <div className="mt-4 pt-4 border-t border-white/7 flex items-end justify-between">
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.08em] text-[#667085]">
                        Available Balance
                      </p>
                      <p className="text-2xl font-semibold font-mono tabular-nums text-[#f2f4f8] mt-0.5">
                        {formatINR(Number(acc.balance))}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-white/5 text-[#98a2b3] border border-white/8">
                      {acc.accountType}
                    </span>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-white/7 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={acc.status !== "ACTIVE"}
                    onClick={() =>
                      setAdjustTarget({ account: acc, mode: "credit" })
                    }
                    className="btn-secondary text-xs py-1.5 px-2.5 flex-1"
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5 text-[#34d399]" />
                    Credit
                  </button>
                  <button
                    type="button"
                    disabled={acc.status !== "ACTIVE"}
                    onClick={() =>
                      setAdjustTarget({ account: acc, mode: "deduct" })
                    }
                    className="btn-secondary text-xs py-1.5 px-2.5 flex-1"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5 text-[#38bdf8]" />
                    Deduct
                  </button>
                  <button
                    type="button"
                    onClick={() => onRefreshAccount(acc.accountNumber)}
                    className="btn-secondary text-xs py-1.5 px-2.5"
                    title="Refresh balance"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  {acc.status === "ACTIVE" && (
                    <button
                      type="button"
                      onClick={() => onBlockAccount(acc.accountNumber)}
                      className="btn-danger text-xs py-1.5 px-2.5"
                      title="Block account"
                    >
                      <Ban className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemoveLocal(acc.accountNumber)}
                    className="p-1.5 rounded-lg text-[#667085] hover:text-[#fb7185] hover:bg-white/5 cursor-pointer"
                    title="Unpin from browser"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Credit / Deduct Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm card-surface p-6 animate-fade-up border-white/15">
            <h3 className="text-base font-semibold text-[#f2f4f8]">
              {adjustTarget.mode === "credit" ? "Credit" : "Deduct"} Balance
            </h3>
            <p className="text-xs text-[#667085] mt-1 font-mono">
              {adjustTarget.account.accountHolderName} ·{" "}
              {adjustTarget.account.accountNumber}
            </p>
            <form onSubmit={handleAdjust} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs text-[#98a2b3] mb-1.5">
                  Amount (INR)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  autoFocus
                  className="input-field font-mono tabular-nums"
                  placeholder="500.00"
                  value={adjustAmount}
                  onChange={(e) => setAdjustAmount(e.target.value)}
                  required
                />
              </div>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="btn-secondary flex-1"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjusting || !(Number(adjustAmount) > 0)}
                  className="btn-primary flex-1"
                >
                  {adjusting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    "Confirm"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
