"use client";

import { useState } from "react";
import { Search, Loader2, ShieldAlert, Copy, Check } from "lucide-react";
import type {
  AccountResponse,
  TransactionResponse,
  TransactionStatus,
} from "@/lib/types";
import { formatDateTime, formatINR, shortId } from "@/lib/format";
import { StatusBadge } from "./StatusBadge";

const FILTERS: Array<"ALL" | TransactionStatus> = [
  "ALL",
  "COMPLETED",
  "PENDING_VERIFICATION",
  "PROCESSING",
  "FLAGGED",
  "FAILED",
];

export function HistoryView({
  accounts,
  transactions,
  onLoadAccountHistory,
  onLookupTransaction,
  onVerifyOtp,
}: {
  accounts: AccountResponse[];
  transactions: TransactionResponse[];
  onLoadAccountHistory: (accountNumber: string) => Promise<void>;
  onLookupTransaction: (transactionId: string) => Promise<void>;
  onVerifyOtp: (tx: TransactionResponse) => void;
}) {
  const [accountInput, setAccountInput] = useState(
    accounts[0]?.accountNumber ?? ""
  );
  const [txnInput, setTxnInput] = useState("");
  const [filter, setFilter] = useState<"ALL" | TransactionStatus>("ALL");
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const visible =
    filter === "ALL"
      ? transactions
      : transactions.filter((t) => t.status === filter);

  const handleLoadAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountInput.trim()) return;
    setLoading(true);
    try {
      await onLoadAccountHistory(accountInput.trim());
    } finally {
      setLoading(false);
    }
  };

  const handleLookupTxn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txnInput.trim()) return;
    setLoading(true);
    try {
      await onLookupTransaction(txnInput.trim());
      setTxnInput("");
    } finally {
      setLoading(false);
    }
  };

  const copy = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Lookup Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form
          onSubmit={handleLoadAccount}
          className="card-surface p-4 flex flex-wrap sm:flex-nowrap gap-2.5 items-center"
        >
          <input
            className="input-field font-mono flex-1"
            placeholder="Sender account number…"
            value={accountInput}
            onChange={(e) => setAccountInput(e.target.value)}
            list="saved-accounts-list"
          />
          <datalist id="saved-accounts-list">
            {accounts.map((a) => (
              <option key={a.accountNumber} value={a.accountNumber}>
                {a.accountHolderName}
              </option>
            ))}
          </datalist>
          <button
            type="submit"
            disabled={loading || !accountInput.trim()}
            className="btn-secondary whitespace-nowrap"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
            Load History
          </button>
        </form>

        <form
          onSubmit={handleLookupTxn}
          className="card-surface p-4 flex flex-wrap sm:flex-nowrap gap-2.5 items-center"
        >
          <input
            className="input-field font-mono flex-1"
            placeholder="Lookup transaction UUID…"
            value={txnInput}
            onChange={(e) => setTxnInput(e.target.value)}
          />
          <button
            type="submit"
            disabled={loading || !txnInput.trim()}
            className="btn-secondary whitespace-nowrap"
          >
            Find by ID
          </button>
        </form>
      </div>

      {/* Filter Chips */}
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const active = filter === f;
          const count =
            f === "ALL"
              ? transactions.length
              : transactions.filter((t) => t.status === f).length;
          return (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                active
                  ? "bg-[#10b981]/15 border-[#10b981]/40 text-[#34d399]"
                  : "bg-[#0f141d] border-white/8 text-[#98a2b3] hover:border-white/20"
              }`}
            >
              {f.replace("_", " ")} ({count})
            </button>
          );
        })}
      </div>

      {/* Dense Ledger Table */}
      <div className="card-surface overflow-hidden">
        {visible.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#667085]">
            No matching transactions found. Load an account&apos;s history above
            or send a transfer.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/7 text-[11px] uppercase tracking-[0.08em] text-[#667085]">
                  <th className="py-3 px-5 font-medium">Transaction ID</th>
                  <th className="py-3 px-4 font-medium">Sender → Receiver</th>
                  <th className="py-3 px-4 font-medium">Description / Note</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Amount</th>
                  <th className="py-3 px-5 font-medium text-right">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-sm">
                {visible.map((tx) => (
                  <tr
                    key={tx.id}
                    className="hover:bg-white/[0.025] transition-colors"
                  >
                    <td className="py-3.5 px-5 font-mono text-xs text-[#98a2b3] whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span>{shortId(tx.id)}</span>
                        <button
                          type="button"
                          onClick={() => copy(tx.id)}
                          className="text-[#667085] hover:text-[#f2f4f8] cursor-pointer"
                        >
                          {copiedId === tx.id ? (
                            <Check className="w-3 h-3 text-[#34d399]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[#f2f4f8] whitespace-nowrap">
                      {tx.senderAccountNumber}{" "}
                      <span className="text-[#667085]">→</span>{" "}
                      {tx.receiverAccountNumber}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#98a2b3] max-w-[260px]">
                      <p className="truncate">{tx.description || "—"}</p>
                      {tx.failureReason && (
                        <p className="text-[11px] text-[#fda4af] mt-0.5 truncate">
                          {tx.failureReason}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={tx.status} />
                        {tx.status === "PENDING_VERIFICATION" && (
                          <button
                            type="button"
                            onClick={() => onVerifyOtp(tx)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#fbbf24] hover:underline cursor-pointer"
                          >
                            <ShieldAlert className="w-3 h-3" />
                            OTP
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-medium tabular-nums text-[#f2f4f8] whitespace-nowrap">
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
    </div>
  );
}
