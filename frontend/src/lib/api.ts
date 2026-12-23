import type {
  AccountResponse,
  CreateAccountRequest,
  CreatePaymentRequest,
  PaymentOrderResponse,
  RateLimitInfo,
  TransactionResponse,
  TransferRequest,
} from "./types";

// Routed through Next.js rewrite proxy (/api/gateway/* -> http://localhost:8080/*)
// so browser calls stay same-origin (no CORS issues) and can read X-RateLimit-* headers.
const DEFAULT_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") || "/api/gateway";

let rateLimitListener: ((info: RateLimitInfo) => void) | null = null;

export function subscribeRateLimit(cb: (info: RateLimitInfo) => void): () => void {
  rateLimitListener = cb;
  return () => {
    if (rateLimitListener === cb) rateLimitListener = null;
  };
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  isText = false
): Promise<T> {
  const url = `${DEFAULT_BASE}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    cache: "no-store",
  });

  const rem = res.headers.get("x-ratelimit-remaining");
  const burst = res.headers.get("x-ratelimit-burst-capacity");
  const replenish = res.headers.get("x-ratelimit-replenish-rate");
  if (rem !== null && rateLimitListener) {
    rateLimitListener({
      remaining: Number(rem),
      burstCapacity: burst !== null ? Number(burst) : 20,
      replenishRate: replenish !== null ? Number(replenish) : 10,
      updatedAt: new Date().toISOString(),
    });
  }

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const text = await res.text();
      if (text) {
        try {
          const parsed = JSON.parse(text);
          msg = parsed.message || parsed.error || text;
        } catch {
          msg = text;
        }
      }
    } catch {
      // ignore
    }
    throw new ApiError(msg, res.status);
  }

  if (isText) {
    return (await res.text()) as T;
  }
  const body = await res.text();
  if (!body) return undefined as T;
  return JSON.parse(body) as T;
}

export const api = {
  // ---- Health (via gateway proxy) ----
  checkGatewayHealth: async (): Promise<boolean> => {
    try {
      const data = await request<{ status?: string }>("/actuator/health");
      return data?.status === "UP";
    } catch {
      return false;
    }
  },

  // ---- Account Service (/api/v1/accounts) ----
  createAccount: (payload: CreateAccountRequest) =>
    request<AccountResponse>("/api/v1/accounts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getAccount: (accountNumber: string) =>
    request<AccountResponse>(
      `/api/v1/accounts/${encodeURIComponent(accountNumber.trim())}`
    ),

  getBalance: (accountNumber: string) =>
    request<number>(
      `/api/v1/accounts/${encodeURIComponent(accountNumber.trim())}/balance`
    ),

  deductBalance: (accountNumber: string, amount: number) =>
    request<string>(
      `/api/v1/accounts/${encodeURIComponent(accountNumber.trim())}/deduct?amount=${encodeURIComponent(String(amount))}`,
      { method: "PUT" },
      true
    ),

  creditBalance: (accountNumber: string, amount: number) =>
    request<string>(
      `/api/v1/accounts/${encodeURIComponent(accountNumber.trim())}/credit?amount=${encodeURIComponent(String(amount))}`,
      { method: "PUT" },
      true
    ),

  blockAccount: (accountNumber: string) =>
    request<string>(
      `/api/v1/accounts/${encodeURIComponent(accountNumber.trim())}/block`,
      { method: "PUT" },
      true
    ),

  // ---- Transaction Service (/api/v1/transactions) ----
  transfer: (payload: TransferRequest) =>
    request<TransactionResponse>("/api/v1/transactions/transfer", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getTransaction: (transactionId: string) =>
    request<TransactionResponse>(
      `/api/v1/transactions/${encodeURIComponent(transactionId.trim())}`
    ),

  getTransactionHistory: (accountNumber: string) =>
    request<TransactionResponse[]>(
      `/api/v1/transactions/account/${encodeURIComponent(accountNumber.trim())}`
    ),

  verifyOTP: (transactionId: string, otp: string) =>
    request<TransactionResponse>(
      `/api/v1/transactions/${encodeURIComponent(transactionId.trim())}/verify?otp=${encodeURIComponent(otp.trim())}`,
      { method: "POST" }
    ),

  // ---- Payment Service (/api/v1/payments) ----
  createPaymentOrder: (payload: CreatePaymentRequest) =>
    request<PaymentOrderResponse>("/api/v1/payments/create-order", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  sendWebhook: (
    rawBody: string,
    signature?: string
  ) =>
    request<string>(
      "/api/v1/payments/webhook",
      {
        method: "POST",
        body: rawBody,
        headers: signature ? { "X-Razorpay-Signature": signature } : {},
      },
      true
    ),
};
