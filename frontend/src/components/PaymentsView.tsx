"use client";

import { useState } from "react";
import {
  CreditCard,
  Loader2,
  Copy,
  Check,
  Terminal,
  Webhook,
} from "lucide-react";
import type {
  AccountResponse,
  CreatePaymentRequest,
  PaymentOrderResponse,
} from "@/lib/types";
import { formatINR } from "@/lib/format";
import { StatusBadge } from "./StatusBadge";

export function PaymentsView({
  accounts,
  payments,
  onCreateOrder,
  onSimulateWebhook,
}: {
  accounts: AccountResponse[];
  payments: PaymentOrderResponse[];
  onCreateOrder: (payload: CreatePaymentRequest) => Promise<void>;
  onSimulateWebhook: (
    payment: PaymentOrderResponse,
    eventType: "payment.captured" | "payment.failed"
  ) => Promise<void>;
}) {
  const [accountNumber, setAccountNumber] = useState(
    accounts[0]?.accountNumber ?? ""
  );
  const [amount, setAmount] = useState("2500");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!accountNumber.trim() || !(num > 0)) return;
    setCreating(true);
    try {
      await onCreateOrder({
        accountNumber: accountNumber.trim(),
        amount: num,
        description: description.trim() || undefined,
      });
      setDescription("");
    } finally {
      setCreating(false);
    }
  };

  const copyText = (id: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const latest = payments[0] ?? null;

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Create Razorpay Order */}
        <div className="lg:col-span-6 card-surface p-6">
          <h2 className="text-base font-semibold text-[#f2f4f8]">
            Create Payment Order
          </h2>
          <p className="text-xs text-[#667085] mt-0.5 mb-5">
            Maps to{" "}
            <span className="font-mono">
              POST /api/v1/payments/create-order
            </span>{" "}
            (supports Razorpay live &amp; mock mode)
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs text-[#98a2b3] mb-1.5">
                Target Account
              </label>
              {accounts.length > 0 && (
                <select
                  className="input-field mb-2"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                >
                  <option value="">Select saved account…</option>
                  {accounts.map((a) => (
                    <option key={a.accountNumber} value={a.accountNumber}>
                      {a.accountHolderName} — {a.accountNumber}
                    </option>
                  ))}
                </select>
              )}
              <input
                className="input-field font-mono"
                placeholder="12-digit account number"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs text-[#98a2b3] mb-1.5">
                  Amount (INR)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  className="input-field font-mono tabular-nums"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="block text-xs text-[#98a2b3] mb-1.5">
                  Description
                </label>
                <input
                  className="input-field"
                  placeholder="Wallet top-up"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={creating || !accountNumber.trim()}
              className="btn-primary w-full py-2.5"
            >
              {creating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Creating Order…
                </>
              ) : (
                <>
                  <CreditCard className="w-4 h-4" />
                  Create Razorpay Order
                </>
              )}
            </button>
          </form>
        </div>

        {/* Webhook Tester / Reference */}
        <div className="lg:col-span-6 card-surface p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Webhook className="w-4 h-4 text-[#d4b06a]" />
              <h3 className="text-sm font-semibold text-[#f2f4f8]">
                Webhook Integration (HMAC-SHA256)
              </h3>
            </div>
            <p className="text-xs text-[#667085] mb-4">
              Maps to{" "}
              <span className="font-mono">POST /api/v1/payments/webhook</span>.
              When <span className="font-mono">RAZORPAY_WEBHOOK_SECRET</span> is
              unset locally, you can simulate events below.
            </p>

            {latest ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-[#0b0f17] border border-white/7 text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-[#667085]">Latest Order ID</span>
                    <span className="font-mono text-[#f2f4f8]">
                      {latest.razorpayOrderId}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#667085]">Payment ID</span>
                    <span className="font-mono text-[#98a2b3]">
                      {latest.paymentId.slice(0, 18)}…
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#667085]">Amount</span>
                    <span className="font-mono text-[#f2f4f8] tabular-nums">
                      {formatINR(Number(latest.amount))} ({latest.currency})
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => onSimulateWebhook(latest, "payment.captured")}
                    className="btn-primary text-xs py-2 flex-1"
                  >
                    Simulate Captured
                  </button>
                  <button
                    type="button"
                    onClick={() => onSimulateWebhook(latest, "payment.failed")}
                    className="btn-danger text-xs py-2 flex-1"
                  >
                    Simulate Failed
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-6 rounded-xl bg-[#0b0f17] border border-white/7 text-center text-xs text-[#667085]">
                Create an order on the left to inspect its Razorpay payload and
                simulate webhook callbacks.
              </div>
            )}
          </div>

          <div className="mt-4 p-3 rounded-xl bg-[#0b0f17] border border-white/7 flex items-start gap-2.5 text-[11px] text-[#667085]">
            <Terminal className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#98a2b3]" />
            <span>
              In production / signed testing mode, send the exact raw JSON body
              with header <span className="font-mono text-[#98a2b3]">X-Razorpay-Signature</span> (HMAC-SHA256 hex).
            </span>
          </div>
        </div>
      </div>

      {/* Created Orders Table */}
      <div className="card-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-white/7">
          <h2 className="text-sm font-semibold text-[#f2f4f8]">
            Payment Orders ({payments.length})
          </h2>
        </div>

        {payments.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#667085]">
            No payment orders created in this session yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/7 text-[11px] uppercase tracking-[0.08em] text-[#667085]">
                  <th className="py-3 px-5 font-medium">Order ID</th>
                  <th className="py-3 px-4 font-medium">Account</th>
                  <th className="py-3 px-4 font-medium">Key ID</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-5 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-sm">
                {payments.map((p) => (
                  <tr
                    key={p.paymentId}
                    className="hover:bg-white/[0.025] transition-colors"
                  >
                    <td className="py-3.5 px-5 font-mono text-xs text-[#f2f4f8]">
                      <div className="flex items-center gap-2">
                        <span>{p.razorpayOrderId}</span>
                        <button
                          type="button"
                          onClick={() =>
                            copyText(p.paymentId, p.razorpayOrderId)
                          }
                          className="text-[#667085] hover:text-[#f2f4f8] cursor-pointer"
                        >
                          {copiedId === p.paymentId ? (
                            <Check className="w-3.5 h-3.5 text-[#34d399]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[#98a2b3]">
                      {p.accountNumber}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[#667085]">
                      {p.razorpayKeyId}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono font-medium tabular-nums text-[#f2f4f8]">
                      {formatINR(Number(p.amount))}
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
