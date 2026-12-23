"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  Wallet,
  ArrowLeftRight,
  CreditCard,
  History,
  ShieldCheck,
  Gauge,
  Menu,
  X,
  RefreshCw,
} from "lucide-react";
import { api, ApiError, subscribeRateLimit } from "@/lib/api";
import type {
  AccountResponse,
  CreateAccountRequest,
  CreatePaymentRequest,
  NavTab,
  PaymentOrderResponse,
  RateLimitInfo,
  TransactionResponse,
  TransferRequest,
} from "@/lib/types";
import { OverviewView } from "./OverviewView";
import { AccountsView } from "./AccountsView";
import { TransfersView } from "./TransfersView";
import { PaymentsView } from "./PaymentsView";
import { HistoryView } from "./HistoryView";
import { OtpModal } from "./OtpModal";
import { ToastContainer, type ToastItem } from "./Toast";

const STORAGE_ACCOUNTS = "meridian_accounts_v1";
const STORAGE_PAYMENTS = "meridian_payments_v1";

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "accounts", label: "Accounts", icon: Wallet },
  { id: "transfers", label: "Transfers", icon: ArrowLeftRight },
  { id: "payments", label: "Payments", icon: CreditCard },
  { id: "history", label: "Ledger History", icon: History },
];

const TITLES: Record<NavTab, { title: string; subtitle: string }> = {
  overview: {
    title: "Overview",
    subtitle: "Portfolio liquidity, real-time SAGA pipeline & exception alerts",
  },
  accounts: {
    title: "Accounts",
    subtitle: "Create, look up, fund, deduct, or block accounts",
  },
  transfers: {
    title: "Transfers",
    subtitle: "SAGA orchestration with Redis-backed fraud detection & OTP",
  },
  payments: {
    title: "Payments",
    subtitle: "Razorpay order creation (live or mock mode) & HMAC webhooks",
  },
  history: {
    title: "Ledger History",
    subtitle: "Inspect transaction status, failure reasons & pending OTPs",
  },
};

export function BankingApp() {
  const [tab, setTab] = useState<NavTab>("overview");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [gatewayUp, setGatewayUp] = useState<boolean | null>(null);
  const [rateLimit, setRateLimit] = useState<RateLimitInfo | null>(null);

  const [accounts, setAccounts] = useState<AccountResponse[]>([]);
  const [transactions, setTransactions] = useState<TransactionResponse[]>([]);
  const [payments, setPayments] = useState<PaymentOrderResponse[]>([]);
  const [activeSaga, setActiveSaga] = useState<TransactionResponse | null>(null);
  const [otpTarget, setOtpTarget] = useState<TransactionResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const pushToast = useCallback(
    (tone: ToastItem["tone"], title: string, description?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, tone, title, description }]);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const upsertAccount = useCallback((acc: AccountResponse) => {
    setAccounts((prev) => {
      const idx = prev.findIndex((a) => a.accountNumber === acc.accountNumber);
      const next =
        idx >= 0
          ? prev.map((a, i) => (i === idx ? acc : a))
          : [acc, ...prev];
      try {
        localStorage.setItem(STORAGE_ACCOUNTS, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const upsertTransaction = useCallback((tx: TransactionResponse) => {
    setTransactions((prev) => {
      const idx = prev.findIndex((t) => t.id === tx.id);
      const next =
        idx >= 0
          ? prev.map((t, i) => (i === idx ? tx : t))
          : [tx, ...prev];
      return next.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    });
  }, []);

  const persistPayments = useCallback((next: PaymentOrderResponse[]) => {
    setPayments(next);
    try {
      localStorage.setItem(STORAGE_PAYMENTS, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  // Subscribe to API Gateway X-RateLimit-* headers
  useEffect(() => subscribeRateLimit(setRateLimit), []);

  // Hydrate saved accounts & payments from localStorage, then ping gateway
  useEffect(() => {
    try {
      const rawAcc = localStorage.getItem(STORAGE_ACCOUNTS);
      if (rawAcc) {
        const parsed = JSON.parse(rawAcc) as AccountResponse[];
        if (Array.isArray(parsed)) setAccounts(parsed);
      }
      const rawPay = localStorage.getItem(STORAGE_PAYMENTS);
      if (rawPay) {
        const parsed = JSON.parse(rawPay) as PaymentOrderResponse[];
        if (Array.isArray(parsed)) setPayments(parsed);
      }
    } catch {
      // ignore
    }

    let mounted = true;
    const check = async () => {
      const ok = await api.checkGatewayHealth();
      if (mounted) setGatewayUp(ok);
    };
    check();
    const timer = setInterval(check, 20000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  const refreshAccount = useCallback(
    async (accountNumber: string) => {
      try {
        const fresh = await api.getAccount(accountNumber);
        upsertAccount(fresh);
      } catch (e) {
        pushToast(
          "error",
          "Could not refresh account",
          e instanceof ApiError ? e.message : String(e)
        );
      }
    },
    [upsertAccount, pushToast]
  );

  const refreshAll = useCallback(async () => {
    if (accounts.length === 0) return;
    setRefreshing(true);
    try {
      const updated = await Promise.all(
        accounts.map((a) =>
          api.getAccount(a.accountNumber).catch(() => a)
        )
      );
      setAccounts(updated);
      try {
        localStorage.setItem(STORAGE_ACCOUNTS, JSON.stringify(updated));
      } catch {
        // ignore
      }
      const histories = await Promise.all(
        updated.map((a) =>
          api.getTransactionHistory(a.accountNumber).catch(() => [])
        )
      );
      const map = new Map<string, TransactionResponse>();
      histories.flat().forEach((tx) => map.set(tx.id, tx));
      setTransactions(
        Array.from(map.values()).sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        )
      );
      pushToast("success", "Synced with backend", "Balances and ledger updated");
    } finally {
      setRefreshing(false);
    }
  }, [accounts, pushToast]);

  // Real-time polling while a SAGA transfer is in PROCESSING state
  const stopPolling = useCallback(() => {
    if (pollTimer.current) {
      clearInterval(pollTimer.current);
      pollTimer.current = null;
    }
  }, []);

  useEffect(() => stopPolling, [stopPolling]);

  const pollSaga = useCallback(
    (txId: string, senderAcc: string, receiverAcc: string) => {
      stopPolling();
      let attempts = 0;
      pollTimer.current = setInterval(async () => {
        attempts += 1;
        try {
          const fresh = await api.getTransaction(txId);
          setActiveSaga(fresh);
          upsertTransaction(fresh);
          if (fresh.status !== "PROCESSING" && fresh.status !== "PENDING") {
            stopPolling();
            if (fresh.status === "COMPLETED") {
              pushToast(
                "success",
                "Transfer settled",
                `Kafka completed ${txId.slice(0, 8)}…`
              );
            } else if (fresh.status === "PENDING_VERIFICATION") {
              pushToast(
                "warn",
                "OTP verification required",
                "Fraud detection flagged this transfer"
              );
            } else {
              pushToast(
                "error",
                `Transfer ${fresh.status}`,
                fresh.failureReason || undefined
              );
            }
            // Give Kafka consumer a brief moment to update balances
            setTimeout(() => {
              refreshAccount(senderAcc);
              refreshAccount(receiverAcc);
            }, 800);
          }
        } catch {
          // ignore transient poll errors
        }
        if (attempts >= 25) stopPolling();
      }, 1000);
    },
    [stopPolling, upsertTransaction, pushToast, refreshAccount]
  );

  // ---- Action Handlers ----
  const handleCreateAccount = async (payload: CreateAccountRequest) => {
    try {
      const created = await api.createAccount(payload);
      upsertAccount(created);
      pushToast(
        "success",
        "Account opened",
        `${created.accountHolderName} · ${created.accountNumber}`
      );
    } catch (e) {
      pushToast(
        "error",
        "Account creation failed",
        e instanceof ApiError ? e.message : String(e)
      );
    }
  };

  const handleLookupAccount = async (accountNumber: string) => {
    try {
      const acc = await api.getAccount(accountNumber);
      upsertAccount(acc);
      pushToast(
        "success",
        "Account pinned",
        `${acc.accountHolderName} (${acc.status})`
      );
      const hist = await api.getTransactionHistory(accountNumber).catch(() => []);
      hist.forEach(upsertTransaction);
    } catch (e) {
      pushToast(
        "error",
        "Account not found",
        e instanceof ApiError ? e.message : String(e)
      );
    }
  };

  const handleAdjustBalance = async (
    accountNumber: string,
    mode: "credit" | "deduct",
    amount: number
  ) => {
    try {
      if (mode === "credit") {
        await api.creditBalance(accountNumber, amount);
      } else {
        await api.deductBalance(accountNumber, amount);
      }
      await refreshAccount(accountNumber);
      pushToast(
        "success",
        mode === "credit" ? "Balance credited" : "Balance deducted",
        `Account ${accountNumber}`
      );
    } catch (e) {
      pushToast(
        "error",
        `Could not ${mode} balance`,
        e instanceof ApiError ? e.message : String(e)
      );
    }
  };

  const handleBlockAccount = async (accountNumber: string) => {
    try {
      await api.blockAccount(accountNumber);
      await refreshAccount(accountNumber);
      pushToast("warn", "Account blocked", `Account ${accountNumber} is now BLOCKED`);
    } catch (e) {
      pushToast(
        "error",
        "Failed to block account",
        e instanceof ApiError ? e.message : String(e)
      );
    }
  };

  const handleRemoveLocal = (accountNumber: string) => {
    setAccounts((prev) => {
      const next = prev.filter((a) => a.accountNumber !== accountNumber);
      try {
        localStorage.setItem(STORAGE_ACCOUNTS, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    pushToast("warn", "Unpinned account", "Removed from local view only");
  };

  const handleTransfer = async (payload: TransferRequest) => {
    try {
      const tx = await api.transfer(payload);
      setActiveSaga(tx);
      upsertTransaction(tx);
      await refreshAccount(payload.senderAccountNumber);
      pushToast(
        "success",
        "SAGA initiated",
        "Evaluating transaction via Kafka + Fraud Detection…"
      );
      pollSaga(tx.id, payload.senderAccountNumber, payload.receiverAccountNumber);
    } catch (e) {
      pushToast(
        "error",
        "Transfer failed",
        e instanceof ApiError ? e.message : String(e)
      );
    }
  };

  const handleVerifyOtp = async (transactionId: string, otp: string) => {
    try {
      const updated = await api.verifyOTP(transactionId, otp);
      setActiveSaga(updated);
      upsertTransaction(updated);
      setOtpTarget(null);
      if (updated.status === "COMPLETED") {
        pushToast("success", "OTP verified", "Transfer completed and queued for credit");
      } else {
        pushToast(
          "error",
          `Verification failed (${updated.status})`,
          updated.failureReason || "Sender refunded and account protected"
        );
      }
      setTimeout(() => {
        refreshAccount(updated.senderAccountNumber);
        refreshAccount(updated.receiverAccountNumber);
      }, 900);
    } catch (e) {
      pushToast(
        "error",
        "OTP verification error",
        e instanceof ApiError ? e.message : String(e)
      );
    }
  };

  const handleLoadHistory = async (accountNumber: string) => {
    try {
      const list = await api.getTransactionHistory(accountNumber);
      list.forEach(upsertTransaction);
      pushToast("success", "History loaded", `${list.length} transaction(s) found`);
    } catch (e) {
      pushToast(
        "error",
        "Failed to load history",
        e instanceof ApiError ? e.message : String(e)
      );
    }
  };

  const handleLookupTransaction = async (transactionId: string) => {
    try {
      const tx = await api.getTransaction(transactionId);
      upsertTransaction(tx);
      setActiveSaga(tx);
      pushToast("success", "Transaction loaded", `Status: ${tx.status}`);
    } catch (e) {
      pushToast(
        "error",
        "Transaction not found",
        e instanceof ApiError ? e.message : String(e)
      );
    }
  };

  const handleCreateOrder = async (payload: CreatePaymentRequest) => {
    try {
      const order = await api.createPaymentOrder(payload);
      persistPayments([
        { ...order, createdAt: new Date().toISOString(), description: payload.description },
        ...payments,
      ]);
      pushToast(
        "success",
        "Payment order created",
        `Order ${order.razorpayOrderId}`
      );
    } catch (e) {
      pushToast(
        "error",
        "Order creation failed",
        e instanceof ApiError ? e.message : String(e)
      );
    }
  };

  const handleSimulateWebhook = async (
    payment: PaymentOrderResponse,
    eventType: "payment.captured" | "payment.failed"
  ) => {
    const body = JSON.stringify({
      event: eventType,
      payload: {
        payment: {
          entity: {
            id: `pay_ui_${Math.random().toString(36).slice(2, 10)}`,
            order_id: payment.razorpayOrderId,
            ...(eventType === "payment.failed"
              ? { error_description: "Simulated card decline from UI" }
              : {}),
          },
        },
      },
    });
    try {
      await api.sendWebhook(body);
      const nextStatus =
        eventType === "payment.captured" ? "COMPLETED" : "FAILED";
      persistPayments(
        payments.map((p) =>
          p.paymentId === payment.paymentId ? { ...p, status: nextStatus } : p
        )
      );
      pushToast(
        eventType === "payment.captured" ? "success" : "warn",
        `Webhook sent: ${eventType}`,
        "Check notification-service logs & payment_db"
      );
    } catch (e) {
      pushToast(
        "error",
        e instanceof ApiError && e.status === 401
          ? "Webhook signature required (401)"
          : "Webhook request failed",
        e instanceof ApiError && e.status === 401
          ? "RAZORPAY_WEBHOOK_SECRET is enabled on backend. Sign the raw payload with HMAC-SHA256."
          : e instanceof ApiError
            ? e.message
            : String(e)
      );
    }
  };

  const pendingCount = transactions.filter(
    (t) => t.status === "PENDING_VERIFICATION"
  ).length;

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div className="px-5 py-6 flex items-center gap-3 border-b border-white/[0.06]">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#10b981] to-[#047857] flex items-center justify-center shadow-lg shadow-[#10b981]/20">
          <ShieldCheck className="w-5 h-5 text-[#041d15]" />
        </div>
        <div>
          <p className="text-[15px] font-semibold tracking-tight text-[#f2f4f8] leading-none">
            Meridian
          </p>
          <p className="text-[11px] text-[#667085] mt-1">
            Banking Console
          </p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setMobileMenu(false);
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                active
                  ? "bg-[#10b981]/12 text-[#34d399] border border-[#10b981]/20"
                  : "text-[#98a2b3] hover:text-[#f2f4f8] hover:bg-white/[0.04] border border-transparent"
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className="w-4 h-4" />
                {item.label}
              </span>
              {item.id === "history" && pendingCount > 0 && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-[#fbbf24]/20 text-[#fbbf24]">
                  {pendingCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer Status */}
      <div className="p-4 border-t border-white/[0.06] space-y-2.5 text-xs">
        <div className="p-3 rounded-xl bg-[#0b0f17] border border-white/[0.06]">
          <div className="flex items-center justify-between">
            <span className="text-[#667085]">API Gateway</span>
            <span
              className={`inline-flex items-center gap-1.5 font-medium ${
                gatewayUp === true
                  ? "text-[#34d399]"
                  : gatewayUp === false
                    ? "text-[#fb7185]"
                    : "text-[#98a2b3]"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  gatewayUp === true
                    ? "bg-[#34d399] animate-pulse"
                    : gatewayUp === false
                      ? "bg-[#fb7185]"
                      : "bg-[#667085]"
                }`}
              />
              {gatewayUp === true
                ? "Online"
                : gatewayUp === false
                  ? "Offline"
                  : "Checking…"}
            </span>
          </div>
          <p className="font-mono text-[10px] text-[#667085] mt-1.5">
            Proxy → localhost:8080
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 bg-[#0c1018] border-r border-white/[0.06] sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenu && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileMenu(false)}
          />
          <aside className="relative z-50 w-64 max-w-[80vw] bg-[#0c1018] border-r border-white/10 h-full">
            <button
              type="button"
              onClick={() => setMobileMenu(false)}
              className="absolute right-3 top-4 text-[#667085] hover:text-[#f2f4f8] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-[#090c12]/85 backdrop-blur-md border-b border-white/[0.06]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenu(true)}
                className="lg:hidden p-2 rounded-lg text-[#98a2b3] hover:text-[#f2f4f8] hover:bg-white/5 cursor-pointer"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-semibold text-[#f2f4f8] truncate">
                  {TITLES[tab].title}
                </h1>
                <p className="hidden sm:block text-xs text-[#667085] truncate">
                  {TITLES[tab].subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {rateLimit && (
                <div className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#111620] border border-white/8 text-xs font-mono text-[#98a2b3] tabular-nums">
                  <Gauge className="w-3.5 h-3.5 text-[#d4b06a]" />
                  <span>
                    {rateLimit.remaining}/{rateLimit.burstCapacity}
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={refreshAll}
                disabled={refreshing || accounts.length === 0}
                className="btn-secondary text-xs py-2 px-3"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
                />
                <span className="hidden sm:inline">Sync</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {tab === "overview" && (
            <OverviewView
              accounts={accounts}
              transactions={transactions}
              activeSaga={activeSaga}
              rateLimit={rateLimit}
              refreshing={refreshing}
              onNavigate={setTab}
              onRefreshAll={refreshAll}
              onVerifyOtp={setOtpTarget}
              onOpenCreateAccount={() => setTab("accounts")}
            />
          )}
          {tab === "accounts" && (
            <AccountsView
              accounts={accounts}
              onCreateAccount={handleCreateAccount}
              onLookupAccount={handleLookupAccount}
              onRefreshAccount={refreshAccount}
              onAdjustBalance={handleAdjustBalance}
              onBlockAccount={handleBlockAccount}
              onRemoveLocal={handleRemoveLocal}
            />
          )}
          {tab === "transfers" && (
            <TransfersView
              accounts={accounts}
              activeSaga={activeSaga}
              onTransfer={handleTransfer}
              onVerifyOtp={setOtpTarget}
            />
          )}
          {tab === "payments" && (
            <PaymentsView
              accounts={accounts}
              payments={payments}
              onCreateOrder={handleCreateOrder}
              onSimulateWebhook={handleSimulateWebhook}
            />
          )}
          {tab === "history" && (
            <HistoryView
              accounts={accounts}
              transactions={transactions}
              onLoadAccountHistory={handleLoadHistory}
              onLookupTransaction={handleLookupTransaction}
              onVerifyOtp={setOtpTarget}
            />
          )}
        </main>
      </div>

      {otpTarget && (
        <OtpModal
          transaction={otpTarget}
          onClose={() => setOtpTarget(null)}
          onSubmit={handleVerifyOtp}
        />
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
