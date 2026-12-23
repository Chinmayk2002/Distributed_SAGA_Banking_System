"use client";

import { Check, Loader2, ShieldAlert, X, ArrowRight } from "lucide-react";
import type { TransactionResponse } from "@/lib/types";

interface Step {
  title: string;
  subtitle: string;
  state: "done" | "active" | "warn" | "error" | "idle";
}

function getSteps(tx: TransactionResponse): Step[] {
  const s = tx.status;

  if (s === "PROCESSING" || s === "PENDING") {
    return [
      { title: "Sender Debited", subtitle: "OpenFeign sync", state: "done" },
      { title: "Fraud Check", subtitle: "Kafka + Redis", state: "active" },
      { title: "Verification", subtitle: "Awaiting result", state: "idle" },
      { title: "Settlement", subtitle: "Pending", state: "idle" },
    ];
  }

  if (s === "PENDING_VERIFICATION") {
    return [
      { title: "Sender Debited", subtitle: "OpenFeign sync", state: "done" },
      { title: "Fraud Flagged", subtitle: "Risk rule triggered", state: "warn" },
      { title: "OTP Verification", subtitle: "Redis TTL 5 min", state: "active" },
      { title: "Settlement", subtitle: "Awaiting OTP", state: "idle" },
    ];
  }

  if (s === "COMPLETED") {
    return [
      { title: "Sender Debited", subtitle: "OpenFeign sync", state: "done" },
      { title: "Fraud Checked", subtitle: "Cleared / Verified", state: "done" },
      { title: "Event Published", subtitle: "transaction.completed", state: "done" },
      { title: "Receiver Credited", subtitle: "Settled", state: "done" },
    ];
  }

  return [
    { title: "Sender Debited", subtitle: "OpenFeign sync", state: "done" },
    { title: "Fraud Flagged", subtitle: "Blocked by rule", state: "error" },
    { title: "Compensated", subtitle: "Sender refunded", state: "warn" },
    { title: "Flagged", subtitle: "Account protected", state: "error" },
  ];
}

export function SagaTracker({
  transaction,
  onVerifyOtp,
}: {
  transaction: TransactionResponse;
  onVerifyOtp?: (tx: TransactionResponse) => void;
}) {
  const steps = getSteps(transaction);

  return (
    <div className="card-elevated p-5 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#667085] font-medium">
            Live SAGA Orchestration Pipeline
          </p>
          <p className="text-sm font-mono text-[#98a2b3] mt-0.5">
            ID: {transaction.id}
          </p>
        </div>
        {transaction.status === "PENDING_VERIFICATION" && onVerifyOtp && (
          <button
            type="button"
            onClick={() => onVerifyOtp(transaction)}
            className="btn-primary text-xs py-2 px-3.5"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Enter OTP
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        {steps.map((step, i) => {
          const icon =
            step.state === "done" ? (
              <Check className="w-3.5 h-3.5 text-[#062118]" />
            ) : step.state === "active" ? (
              <Loader2 className="w-3.5 h-3.5 text-[#38bdf8] animate-spin" />
            ) : step.state === "warn" ? (
              <ShieldAlert className="w-3.5 h-3.5 text-[#fbbf24]" />
            ) : step.state === "error" ? (
              <X className="w-3.5 h-3.5 text-[#fb7185]" />
            ) : (
              <span className="w-1.5 h-1.5 rounded-full bg-white/25" />
            );

          const circleClass =
            step.state === "done"
              ? "bg-[#34d399] border-[#34d399]"
              : step.state === "active"
                ? "bg-[#38bdf8]/15 border-[#38bdf8]/50"
                : step.state === "warn"
                  ? "bg-[#fbbf24]/15 border-[#fbbf24]/50"
                  : step.state === "error"
                    ? "bg-[#fb7185]/15 border-[#fb7185]/50"
                    : "bg-white/5 border-white/15";

          return (
            <div key={step.title} className="relative flex items-start gap-3">
              <div
                className={`w-7 h-7 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${circleClass}`}
              >
                {icon}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#f2f4f8] flex items-center gap-1">
                  {step.title}
                </p>
                <p className="text-[11px] text-[#667085] mt-0.5">
                  {step.subtitle}
                </p>
              </div>
              {i < steps.length - 1 && (
                <ArrowRight className="hidden sm:block w-3.5 h-3.5 text-white/15 shrink-0 mt-2 ml-auto" />
              )}
            </div>
          );
        })}
      </div>

      {transaction.failureReason && (
        <div className="mt-4 px-3.5 py-2.5 rounded-lg bg-[#fb7185]/8 border border-[#fb7185]/20 text-xs text-[#fda4af]">
          {transaction.failureReason}
        </div>
      )}
    </div>
  );
}
