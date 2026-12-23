export type AccountType = "SAVINGS" | "CURRENT" | "FIXED_DEPOSIT";
export type AccountStatus = "ACTIVE" | "BLOCKED" | "CLOSED";

export interface AccountResponse {
  id: string;
  accountNumber: string;
  accountHolderName: string;
  email: string;
  phone: string;
  accountType: AccountType;
  status: AccountStatus;
  balance: number;
  dailyTransactionLimit: number;
  createdAt: string;
}

export interface CreateAccountRequest {
  accountHolderName: string;
  email: string;
  phone: string;
  accountType: AccountType;
  initialBalance: number;
}

export type TransactionType = "DEPOSIT" | "WITHDRAWAL" | "PAYMENT" | "TRANSFER";
export type TransactionStatus =
  | "PENDING"
  | "PROCESSING"
  | "PENDING_VERIFICATION"
  | "COMPLETED"
  | "FAILED"
  | "FLAGGED";

export interface TransactionResponse {
  id: string;
  senderAccountNumber: string;
  receiverAccountNumber: string;
  amount: number;
  type: TransactionType;
  status: TransactionStatus;
  description?: string | null;
  failureReason?: string | null;
  referenceNumber: string;
  createdAt: string;
  completedAt?: string | null;
}

export interface TransferRequest {
  senderAccountNumber: string;
  receiverAccountNumber: string;
  amount: number;
  description?: string;
}

export type PaymentStatus =
  | "CREATED"
  | "PENDING"
  | "COMPLETED"
  | "FAILED"
  | "REFUNDED";

export interface CreatePaymentRequest {
  accountNumber: string;
  amount: number;
  description?: string;
}

export interface PaymentOrderResponse {
  paymentId: string;
  razorpayOrderId: string;
  razorpayKeyId: string;
  accountNumber: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  createdAt?: string;
  description?: string;
}

export interface RateLimitInfo {
  remaining: number | null;
  burstCapacity: number | null;
  replenishRate: number | null;
  updatedAt: string;
}

export type NavTab = "overview" | "accounts" | "transfers" | "payments" | "history";
