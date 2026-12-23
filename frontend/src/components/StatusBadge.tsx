"use client";

import {
  CheckCircle2,
  Clock,
  ShieldAlert,
  Loader2,
  XCircle,
  Ban,
  Sparkles,
} from "lucide-react";
import type { AccountStatus, PaymentStatus, TransactionStatus } from "@/lib/types";

type AnyStatus = AccountStatus | TransactionStatus | PaymentStatus;

const STATUS_MAP: Record<
  AnyStatus,
  { label: string; color: string; bg: string; border: string; icon: React.ReactNode }
> = {
  ACTIVE: {
    label: "Active",
    color: "text-[#34d399]",
    bg: "bg-[#34d399]/10",
    border: "border-[#34d399]/25",
    icon: <CheckCircle2 className="w-3.5 h-3.5" />,
  },
  COMPLETED: {
    label: "Completed",
    color: "text-[#34d399]",
    bg: "bg-[#34d399]/10",
    border: "border-[#34d399]/25",
    icon: <CheckCircle2 className="w-3.5 h-3.5" />,
  },
  PROCESSING: {
    label: "Processing",
    color: "text-[#38bdf8]",
    bg: "bg-[#38bdf8]/10",
    border: "border-[#38bdf8]/25",
    icon: <Loader2 className="w-3.5 h-3.5 animate-spin" />,
  },
  PENDING: {
    label: "Pending",
    color: "text-[#fbbf24]",
    bg: "bg-[#fbbf24]/10",
    border: "border-[#fbbf24]/25",
    icon: <Clock className="w-3.5 h-3.5" />,
  },
  PENDING_VERIFICATION: {
    label: "OTP Required",
    color: "text-[#fbbf24]",
    bg: "bg-[#fbbf24]/12",
    border: "border-[#fbbf24]/30",
    icon: <ShieldAlert className="w-3.5 h-3.5" />,
  },
  CREATED: {
    label: "Order Created",
    color: "text-[#38bdf8]",
    bg: "bg-[#38bdf8]/10",
    border: "border-[#38bdf8]/25",
    icon: <Sparkles className="w-3.5 h-3.5" />,
  },
  REFUNDED: {
    label: "Refunded",
    color: "text-[#d4b06a]",
    bg: "bg-[#d4b06a]/10",
    border: "border-[#d4b06a]/25",
    icon: <Clock className="w-3.5 h-3.5" />,
  },
  FLAGGED: {
    label: "Flagged · Refunded",
    color: "text-[#fb7185]",
    bg: "bg-[#fb7185]/10",
    border: "border-[#fb7185]/25",
    icon: <ShieldAlert className="w-3.5 h-3.5" />,
  },
  FAILED: {
    label: "Failed",
    color: "text-[#fb7185]",
    bg: "bg-[#fb7185]/10",
    border: "border-[#fb7185]/25",
    icon: <XCircle className="w-3.5 h-3.5" />,
  },
  BLOCKED: {
    label: "Blocked",
    color: "text-[#fb7185]",
    bg: "bg-[#fb7185]/10",
    border: "border-[#fb7185]/25",
    icon: <Ban className="w-3.5 h-3.5" />,
  },
  CLOSED: {
    label: "Closed",
    color: "text-[#98a2b3]",
    bg: "bg-white/5",
    border: "border-white/10",
    icon: <XCircle className="w-3.5 h-3.5" />,
  },
};

export function StatusBadge({ status }: { status: AnyStatus }) {
  const cfg = STATUS_MAP[status] ?? {
    label: status,
    color: "text-[#98a2b3]",
    bg: "bg-white/5",
    border: "border-white/10",
    icon: null,
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border whitespace-nowrap ${cfg.color} ${cfg.bg} ${cfg.border}`}
    >
      {cfg.icon}
      {cfg.label}
    </span>
  );
}
