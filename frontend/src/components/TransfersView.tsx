"use client";

import { useState } from "react";
import { Send, Loader2, ShieldAlert, ArrowDown } from "lucide-react";
import type {
  AccountResponse,
  TransactionResponse,
  TransferRequest,
} from "@/lib/types";
import { formatINR } from "@/lib/format";
import { SagaTracker } from "./SagaTracker";

export function TransfersView({
  accounts,
  activeSaga,
  onTransfer,
  onVerifyOtp,
}: {
  accounts: AccountResponse[];
  activeSaga: TransactionResponse | null;
  onTransfer: (payload: TransferRequest) => Promise<void>;
  onVerifyOtp: (tx: TransactionResponse) => void;
}) {
  const [sender, setSender] = useState(accounts[0]?.accountNumber ?? "");
  const [receiver, setReceiver] = useState(accounts[1]?.accountNumber ?? "");
  const [amount, setAmount] = useState("500");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const senderAcc = accounts.find((a) => a.accountNumber === sender.trim());
  const numAmount = Number(amount || 0);
  const ratio =
    senderAcc && senderAcc.balance > 0 ? numAmount / senderAcc.balance : 0;
  const likelyOtp = ratio > 0.9;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sender.trim() || !receiver.trim() || !(numAmount > 0)) return;
    setSubmitting(true);
    try {
      await onTransfer({
        senderAccountNumber: sender.trim(),
        receiverAccountNumber: receiver.trim(),
        amount: numAmount,
        description: description.trim() || undefined,
      });
      setDescription("");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Composer */}
        <div className="lg:col-span-7 card-surface p-6">
          <h2 className="text-base font-semibold text-[#f2f4f8]">
            Initiate SAGA Transfer
          </h2>
          <p className="text-xs text-[#667085] mt-0.5 mb-5">
            Maps to{" "}
            <span className="font-mono">POST /api/v1/transactions/transfer</span>{" "}
            with live polling
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="p-4 rounded-xl bg-[#0b0f17] border border-white/7 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs text-[#98a2b3] font-medium">
                  From Account (Sender)
                </label>
                {senderAcc && (
                  <span className="text-xs font-mono text-[#34d399] tabular-nums">
                    Bal: {formatINR(Number(senderAcc.balance))}
                  </span>
                )}
              </div>
              {accounts.length > 0 && (
                <select
                  className="input-field"
                  value={sender}
                  onChange={(e) => setSender(e.target.value)}
                >
                  <option value="">Select saved account…</option>
                  {accounts.map((a) => (
                    <option key={a.accountNumber} value={a.accountNumber}>
                      {a.accountHolderName} — {a.accountNumber} (
                      {formatINR(Number(a.balance))}) [{a.status}]
                    </option>
                  ))}
                </select>
              )}
              <input
                className="input-field font-mono"
                placeholder="Or enter 12-digit sender account number"
                value={sender}
                onChange={(e) => setSender(e.target.value)}
                required
              />
            </div>

            <div className="flex justify-center -my-2 relative z-10">
              <div className="w-8 h-8 rounded-full bg-[#151b27] border border-white/15 flex items-center justify-center text-[#98a2b3]">
                <ArrowDown className="w-4 h-4" />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#0b0f17] border border-white/7 space-y-2.5">
              <label className="text-xs text-[#98a2b3] font-medium block">
                To Account (Receiver)
              </label>
              {accounts.length > 0 && (
                <select
                  className="input-field"
                  value={receiver}
                  onChange={(e) => setReceiver(e.target.value)}
                >
                  <option value="">Select saved account…</option>
                  {accounts.map((a) => (
                    <option key={a.accountNumber} value={a.accountNumber}>
                      {a.accountHolderName} — {a.accountNumber} [{a.status}]
                    </option>
                  ))}
                </select>
              )}
              <input
                className="input-field font-mono"
                placeholder="Or enter 12-digit receiver account number"
                value={receiver}
                onChange={(e) => setReceiver(e.target.value)}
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
                  min="0.01"
                  className="input-field font-mono text-base tabular-nums"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="block text-xs text-[#98a2b3] mb-1.5">
                  Description (Optional)
                </label>
                <input
                  className="input-field"
                  placeholder="Invoice #104 / Rent split"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>

            {likelyOtp && (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#fbbf24]/8 border border-[#fbbf24]/25 text-xs text-[#fde68a]">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#fbbf24]" />
                <span>
                  This transfer is{" "}
                  <strong className="font-mono">
                    {Math.round(ratio * 100)}%
                  </strong>{" "}
                  of the sender&apos;s balance (exceeds the 90% threshold). The
                  fraud engine will pause it for <strong>OTP verification</strong>.
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !sender.trim() || !receiver.trim()}
              className="btn-primary w-full py-3"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Initiating SAGA…
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Send {numAmount > 0 ? formatINR(numAmount) : "Transfer"}
                </>
              )}
            </button>
          </form>
        </div>

        {/* Fraud Rule Reference Panel */}
        <div className="lg:col-span-5 space-y-4">
          <div className="card-surface p-6">
            <h3 className="text-sm font-semibold text-[#f2f4f8]">
              Active Fraud Detection Rules
            </h3>
            <p className="text-xs text-[#667085] mt-0.5 mb-4">
              Evaluated asynchronously by{" "}
              <span className="font-mono">fraud-detection-service</span>
            </p>
            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[#0b0f17] border border-white/7">
                <div className="flex justify-between font-medium text-[#f2f4f8]">
                  <span>Velocity Limit</span>
                  <span className="font-mono text-[#38bdf8]">&gt; 5 / min</span>
                </div>
                <p className="text-[#667085] mt-1">
                  Redis counter (<span className="font-mono">fraud:velocity:*</span>) with 60s TTL.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#0b0f17] border border-white/7">
                <div className="flex justify-between font-medium text-[#f2f4f8]">
                  <span>Amount Anomaly</span>
                  <span className="font-mono text-[#fbbf24]">&gt; 5.0× avg</span>
                </div>
                <p className="text-[#667085] mt-1">
                  Compared against running average (<span className="font-mono">fraud:avg_amount:*</span>). Spikes don&apos;t skew future averages.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#0b0f17] border border-white/7">
                <div className="flex justify-between font-medium text-[#f2f4f8]">
                  <span>Balance Drain Threshold</span>
                  <span className="font-mono text-[#fb7185]">&gt; 90% bal</span>
                </div>
                <p className="text-[#667085] mt-1">
                  Fetches real-time sender balance via OpenFeign before checking.
                </p>
              </div>
            </div>
          </div>

          <div className="card-surface p-5 text-xs text-[#98a2b3] leading-relaxed">
            <p className="font-semibold text-[#f2f4f8] mb-1.5">
              Demo tip: Test both paths
            </p>
            <p>
              • Send <strong>5%</strong> of an account&apos;s balance to watch
              instant Kafka settlement.<br />
              • Send <strong>&gt; 90%</strong> to trigger OTP verification, then
              try the real OTP from Redis or a wrong OTP to trigger SAGA refund +
              account block.
            </p>
          </div>
        </div>
      </div>

      {activeSaga && (
        <SagaTracker transaction={activeSaga} onVerifyOtp={onVerifyOtp} />
      )}
    </div>
  );
}
