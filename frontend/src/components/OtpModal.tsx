"use client";

import { useState } from "react";
import { ShieldAlert, X, Loader2, KeyRound, AlertTriangle } from "lucide-react";
import type { TransactionResponse } from "@/lib/types";
import { formatINR, shortId } from "@/lib/format";

export function OtpModal({
  transaction,
  onClose,
  onSubmit,
}: {
  transaction: TransactionResponse;
  onClose: () => void;
  onSubmit: (transactionId: string, otp: string) => Promise<void>;
}) {
  const [otp, setOtp] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otp.trim()) return;
    setSubmitting(true);
    try {
      await onSubmit(transaction.id, otp.trim());
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-md card-surface p-6 animate-fade-up border-white/15 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#fbbf24]/12 border border-[#fbbf24]/25 flex items-center justify-center text-[#fbbf24]">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#f2f4f8]">
                OTP Verification Required
              </h3>
              <p className="text-xs text-[#98a2b3] font-mono">
                {shortId(transaction.id)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#667085] hover:text-[#f2f4f8] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5 p-4 rounded-xl bg-[#0b0f17] border border-white/7 space-y-2 text-xs">
          <div className="flex justify-between">
            <span className="text-[#667085]">Transfer Amount</span>
            <span className="font-mono font-semibold text-[#f2f4f8] tabular-nums">
              {formatINR(Number(transaction.amount))}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#667085]">Sender</span>
            <span className="font-mono text-[#98a2b3]">
              {transaction.senderAccountNumber}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#667085]">Receiver</span>
            <span className="font-mono text-[#98a2b3]">
              {transaction.receiverAccountNumber}
            </span>
          </div>
        </div>

        <div className="mt-4 flex items-start gap-2.5 p-3 rounded-lg bg-[#fbbf24]/8 border border-[#fbbf24]/20 text-xs text-[#fde68a]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#fbbf24]" />
          <span>
            Check your <span className="font-mono">notification-service</span> logs
            or Redis key <span className="font-mono">verification:otp:{shortId(transaction.id)}</span> for
            the 6-digit OTP (5 min TTL). Entering a wrong OTP triggers an
            automatic refund and blocks the sender account.
          </span>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#98a2b3] mb-1.5">
              6-Digit Verification Code
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#667085] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="Enter 6-digit OTP"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                autoFocus
                className="input-field pl-10 font-mono text-lg tracking-[0.35em] text-center"
              />
            </div>
          </div>

          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary flex-1"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || otp.length !== 6}
              className="btn-primary flex-1"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Verifying…
                </>
              ) : (
                "Verify & Settle"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
