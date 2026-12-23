# Distributed Banking System

An event-driven, microservices-based banking backend built with **Java 21**, **Spring Boot 4.2.1**, **Spring Cloud Gateway (WebFlux)**, **Apache Kafka**, **Redis**, **MySQL 8.4**, and **Razorpay** integration.

Designed to demonstrate production-grade distributed systems patterns including the **SAGA pattern with compensating transactions**, **real-time Redis-backed fraud detection**, **OTP verification with TTL expiry**, **idempotent Kafka consumers**, **API Gateway rate limiting**, and **HMAC-SHA256 webhook verification**.

![Java](https://img.shields.io/badge/Java-21-orange)
![Spring Boot](https://img.shields.io/badge/Spring%20Boot-4.2.1-brightgreen)
![Spring Cloud](https://img.shields.io/badge/Spring%20Cloud-2026.0.1-blue)
![Apache Kafka](https://img.shields.io/badge/Apache%20Kafka-7.9.11-black)
![Redis](https://img.shields.io/badge/Redis-7+-red)
![MySQL](https://img.shields.io/badge/MySQL-8.4-00758F)
![Docker](https://img.shields.io/badge/Docker%20Compose-Enabled-2496ED)
![Next.js](https://img.shields.io/badge/Next.js-16-000000)

---

## Frontend Preview — Meridian Banking Console

A modern **Next.js (App Router, TypeScript, Tailwind CSS v4)** dashboard wired to every backend endpoint through the API Gateway (`http://localhost:8080`).

### Overview & Live SAGA Pipeline
![Meridian Overview Dashboard](docs/screenshots/01-overview.png)

| Accounts Management | Transfers & Fraud Detection |
| --- | --- |
| ![Accounts View](docs/screenshots/02-accounts.png) | ![Transfers SAGA View](docs/screenshots/03-transfers-saga-otp.png) |

| OTP Verification Modal | Razorpay Payments & Webhooks |
| --- | --- |
| ![OTP Modal](docs/screenshots/04-otp-modal.png) | ![Payments View](docs/screenshots/05-payments.png) |

### Ledger History & Filtering
![Ledger History View](docs/screenshots/06-history.png)

---

## Key Engineering Highlights

- **Database-per-Service Architecture**: Isolated MySQL schemas (`account_db`, `transaction_db`, `payment_db`) with no cross-service database joins.
- **SAGA Pattern & Compensation**: Money transfers deduct the sender synchronously via OpenFeign, validate asynchronously via Kafka + Fraud Detection, and execute compensating refunds (plus automated account blocking on wrong OTP) if verification fails or expires.
- **Real-Time Fraud Detection Engine**: Three configurable Redis-backed checks — transaction velocity (60s sliding counter), amount anomaly (vs. running average, excluding fraudulent spikes), and balance threshold (default `90%`).
- **Idempotent Event Consumers**: Status guards on transaction and payment events prevent double-crediting, duplicate OTPs, or duplicate webhook processing under at-least-once Kafka/webhook delivery.
- **Edge Protection & Rate Limiting**: Reactive Spring Cloud Gateway (WebFlux) enforces per-IP Redis token-bucket rate limiting (`replenishRate: 10`, `burstCapacity: 20`) and centralized CORS with header deduplication.
- **Payment Gateway Integration & Security**: Supports both live/test Razorpay SDK orders (`com.razorpay:razorpay-java`) and a toggleable mock mode (`RAZORPAY_MOCK_ENABLED=true`), with constant-time HMAC-SHA256 `X-Razorpay-Signature` webhook verification.

---

## High-Level Architecture

```mermaid
flowchart TB
    Client["Client / Postman / Frontend"]

    subgraph Edge["Edge Layer"]
        GW["API Gateway (8080)<br/>WebFlux + Redis Rate Limiter"]
    end

    subgraph Services["Microservices Layer"]
        AS["Account Service (8081)"]
        TS["Transaction Service (8082)"]
        FS["Fraud Detection Service (8083)"]
        PS["Payment Service (8084)"]
        NS["Notification Service (8085)"]
    end

    subgraph Infra["Data & Messaging Infrastructure (Docker)"]
        MYSQL[("MySQL 8.4 (3306)<br/>account_db | transaction_db | payment_db")]
        REDIS[("Redis (6379 / 6380)<br/>Rate Limit | OTP | Fraud State")]
        KAFKA{{"Apache Kafka (9092)<br/>+ Zookeeper (2181)"}}
    end

    RZP["Razorpay API / Webhooks"]

    Client -->|"REST /api/v1/**"| GW
    GW -->|"/api/v1/accounts/**"| AS
    GW -->|"/api/v1/transactions/**"| TS
    GW -->|"/api/v1/payments/**"| PS
    GW -.->|"Token Bucket"| REDIS

    TS -->|"OpenFeign (sync deduct/credit)"| AS
    FS -->|"OpenFeign (sync getBalance)"| AS
    PS <-->|"Create Order / Webhook"| RZP

    AS --- MYSQL
    TS --- MYSQL
    PS --- MYSQL
    TS --- REDIS
    FS --- REDIS

    TS <--> KAFKA
    FS <--> KAFKA
    PS --> KAFKA
    KAFKA --> AS
    KAFKA --> NS
```

### Microservices Overview

| Service | Port | Data Store | Responsibility |
| --- | --- | --- | --- |
| **`api-gateway`** | `8080` | Redis (rate limiter) | Single entry point, routing, global CORS + deduplication, IP-based `RequestRateLimiter` |
| **`account-service`** | `8081` | MySQL (`account_db`) | Account lifecycle (`ACTIVE`/`BLOCKED`/`CLOSED`), balance deduct/credit/query, blocks flagged accounts via Kafka |
| **`transaction-service`** | `8082` | MySQL (`transaction_db`), Redis | Transfer SAGA orchestration, OTP generation/verification, compensating refunds, transaction history |
| **`fraud-detection-service`** | `8083` | Redis | Evaluates initiated transfers against velocity, amount anomaly, and balance rules |
| **`payment-service`** | `8084` | MySQL (`payment_db`) | Razorpay order creation (real SDK or mock mode), HMAC-verified webhooks, payment status tracking |
| **`notification-service`** | `8085` | Stateless | Consumes all domain events from Kafka and emits structured alerts (ready for SMTP/SMS provider) |

---

## SAGA Transfer & Fraud Detection Flow

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant TS as Transaction Service
    participant AS as Account Service
    participant K as Kafka
    participant FS as Fraud Detection
    participant R as Redis
    participant NS as Notification Service

    C->>TS: POST /api/v1/transactions/transfer
    TS->>AS: PUT /accounts/{sender}/deduct (OpenFeign)
    AS-->>TS: 200 OK (Balance deducted)
    TS->>TS: Save Transaction (PROCESSING)
    TS->>K: Publish transaction.initiated
    TS-->>C: 201 Created (PROCESSING)

    K->>FS: Consume transaction.initiated
    FS->>AS: GET /accounts/{sender}/balance (OpenFeign)
    FS->>R: Check velocity & running avg amount

    alt Clean Transaction
        FS->>K: Publish fraud.check.clean
        K->>TS: Consume fraud.check.clean (idempotency guard)
        TS->>TS: Update Transaction (COMPLETED)
        TS->>K: Publish transaction.completed
        K->>AS: Credit receiver account
        K->>NS: Send debit & credit alerts
    else Suspicious Transaction
        FS->>K: Publish verification.required
        K->>TS: Consume verification.required (idempotency guard)
        TS->>R: SET verification:otp:{txnId} (TTL 5m)
        TS->>TS: Update Transaction (PENDING_VERIFICATION)
        TS->>K: Publish transaction.otp.generated
        K->>NS: Send OTP verification alert

        alt Valid OTP Submitted
            C->>TS: POST /transactions/{id}/verify?otp=XXXXXX
            TS->>R: Validate & DEL OTP key
            TS->>TS: Update Transaction (COMPLETED)
            TS->>K: Publish transaction.completed
            K->>AS: Credit receiver account
            K->>NS: Send debit & credit alerts
        else Wrong OTP Submitted
            C->>TS: POST /transactions/{id}/verify?otp=WRONG
            TS->>R: DEL OTP key
            TS->>AS: PUT /accounts/{sender}/credit (Compensating refund)
            TS->>TS: Update Transaction (FLAGGED)
            TS->>K: Publish transaction.refunded
            TS->>K: Publish fraud.detected
            K->>AS: Block sender account
            K->>NS: Send refund & security alerts
        else OTP Expired (key missing in Redis)
            C->>TS: POST /transactions/{id}/verify?otp=XXXXXX
            TS->>AS: PUT /accounts/{sender}/credit (Compensating refund)
            TS->>TS: Update Transaction (FLAGGED)
            TS->>K: Publish transaction.refunded
            K->>NS: Send refund alert
        end
    end
```

---

## Kafka Event-Driven Architecture

```mermaid
flowchart LR
    TS["Transaction Service"]
    FS["Fraud Detection Service"]
    PS["Payment Service"]
    AS["Account Service"]
    NS["Notification Service"]

    T1["transaction.initiated"]
    T2["fraud.check.clean"]
    T3["verification.required"]
    T4["transaction.otp.generated"]
    T5["transaction.completed"]
    T6["transaction.refunded"]
    T7["fraud.detected"]
    T8["payment.completed"]
    T9["payment.failed"]

    TS --> T1 --> FS
    FS --> T2 --> TS
    FS --> T3 --> TS
    TS --> T4 --> NS
    TS --> T5 --> AS & NS
    TS --> T6 --> NS
    TS --> T7 --> AS & NS
    PS --> T8 --> NS
    PS --> T9 --> NS
```

### Kafka Topics Reference

| Topic | Producer | Consumers | Key Payload Fields | Purpose |
| --- | --- | --- | --- | --- |
| `transaction.initiated` | `transaction-service` | `fraud-detection-service` | `transactionId`, `senderAccountNumber`, `receiverAccountNumber`, `amount`, `description` | Trigger async fraud checks |
| `fraud.check.clean` | `fraud-detection-service` | `transaction-service` | `transactionId`, `isFraud`, `reason` | Auto-complete clean transfer |
| `verification.required` | `fraud-detection-service` | `transaction-service` | `transactionId`, `accountNumber`, `amount`, `reason`, `status` | Pause transfer & generate OTP |
| `transaction.otp.generated` | `transaction-service` | `notification-service` | `transactionId`, `accountNumber`, `amount`, `reason`, `otp` | Notify user with 6-digit OTP |
| `transaction.completed` | `transaction-service` | `account-service`, `notification-service` | `transactionId`, `senderAccountNumber`, `receiverAccountNumber`, `amount`, `description` | Credit receiver & send debit/credit alerts |
| `transaction.refunded` | `transaction-service` | `notification-service` | `transactionId`, `accountNumber`, `amount`, `reason`, `status` | Notify user of SAGA refund |
| `fraud.detected` | `transaction-service` | `account-service`, `notification-service` | `transactionId`, `accountNumber`, `amount`, `reason`, `status` | Block account & send security alert |
| `payment.completed` | `payment-service` | `notification-service` | `paymentId`, `razorpayOrderId`, `razorpayPaymentId`, `accountNumber`, `amount`, `currency`, `status` | Notify user of captured payment |
| `payment.failed` | `payment-service` | `notification-service` | `paymentId`, `razorpayOrderId`, `razorpayPaymentId`, `accountNumber`, `amount`, `currency`, `reason`, `status` | Notify user of failed payment |

---

## Redis Architecture

Redis powers **edge rate limiting**, **ephemeral OTP storage**, and **real-time fraud scoring** using `StringRedisSerializer` for human-readable keys and values.

| Key Pattern | Owner Service | TTL | Purpose |
| --- | --- | --- | --- |
| `request_rate_limiter.{ip}.tokens` / `.timestamp` | `api-gateway` | Managed by Spring Cloud Gateway | Distributed token-bucket rate limiting (`10 req/s` replenish, `20` burst) |
| `verification:otp:{transactionId}` | `transaction-service` | `5 minutes` | Stores 6-digit OTP generated by `SecureRandom`; deleted immediately upon verification or failure |
| `fraud:velocity:{accountNumber}` | `fraud-detection-service` | `60 seconds` | Atomic `INCR` counter flagging accounts exceeding `5` transactions/minute |
| `fraud:avg_amount:{accountNumber}` | `fraud-detection-service` | Persistent | Running average transaction amount (updated only for non-suspicious transactions) |

### Configurable Fraud Detection Rules

Configured in `backend/fraud-detection-service/src/main/resources/application.yaml`:

```yaml
fraud:
  max-transactions:
    per-minute: 5         # Velocity check threshold (60s window)
  suspicious-amount:
    multiplier: 5         # Flag if amount > 5x running average
  max-balance:
    percentage: 0.90      # Flag if amount > 90% of current sender balance
```

---

## API Reference (via API Gateway `http://localhost:8080`)

| Service | Method | Endpoint | Description |
| --- | --- | --- | --- |
| **Accounts** | `POST` | `/api/v1/accounts` | Create a new account (`SAVINGS`, `CURRENT`, `FIXED_DEPOSIT`) |
| **Accounts** | `GET` | `/api/v1/accounts/{accountNumber}` | Get account details |
| **Accounts** | `GET` | `/api/v1/accounts/{accountNumber}/balance` | Get current account balance |
| **Accounts** | `PUT` | `/api/v1/accounts/{accountNumber}/deduct?amount=` | Deduct balance *(internal / Feign)* |
| **Accounts** | `PUT` | `/api/v1/accounts/{accountNumber}/credit?amount=` | Credit balance *(internal / Feign)* |
| **Accounts** | `PUT` | `/api/v1/accounts/{accountNumber}/block` | Block account *(admin / internal)* |
| **Transactions** | `POST` | `/api/v1/transactions/transfer` | Initiate transfer SAGA |
| **Transactions** | `GET` | `/api/v1/transactions/{transactionId}` | Get transaction status & details |
| **Transactions** | `GET` | `/api/v1/transactions/account/{accountNumber}` | Get sender transaction history (newest first) |
| **Transactions** | `POST` | `/api/v1/transactions/{transactionId}/verify?otp=` | Verify OTP for suspicious transfer |
| **Payments** | `POST` | `/api/v1/payments/create-order` | Create Razorpay order (or mock order in mock mode) |
| **Payments** | `POST` | `/api/v1/payments/webhook` | Razorpay webhook (`payment.captured`, `payment.failed`) with `X-Razorpay-Signature` HMAC check |

### Quick Sample Requests

```bash
# 1. Create an account
curl -X POST http://localhost:8080/api/v1/accounts \
  -H "Content-Type: application/json" \
  -d '{
    "accountHolderName": "Alice",
    "email": "alice@example.com",
    "phone": "9000000001",
    "accountType": "SAVINGS",
    "initialBalance": 10000.00
  }'

# 2. Initiate a transfer
curl -X POST http://localhost:8080/api/v1/transactions/transfer \
  -H "Content-Type: application/json" \
  -d '{
    "senderAccountNumber": "<SENDER_ACC>",
    "receiverAccountNumber": "<RECEIVER_ACC>",
    "amount": 500.00,
    "description": "Rent split"
  }'

# 3. Create a payment order
curl -X POST http://localhost:8080/api/v1/payments/create-order \
  -H "Content-Type: application/json" \
  -d '{
    "accountNumber": "<ACCOUNT_NUMBER>",
    "amount": 2500.00,
    "description": "Wallet deposit"
  }'
```

---

## Getting Started

### Prerequisites
- **Java 21+**
- **Docker Desktop** (with Docker Compose)

### 1. Configure `.env`
Create a `.env` file in the project root (already git-ignored):

```env
TZ=UTC
MYSQL_PORT=3306
MYSQL_ROOT_PASSWORD=root
REDIS_PORT=6379
REDIS_PASSWORD=change_me_redis_pass
ZOOKEEPER_PORT=2181
KAFKA_PORT=9092
```

### 2. Start Infrastructure Containers
```powershell
docker compose up -d --wait
docker compose ps
```

| Container | Image | Host Port |
| --- | --- | --- |
| `banking-mysql` | `mysql:8.4` | `3306` |
| `banking-redis` | `redis:latest` | `${REDIS_PORT:-6379}` |
| `banking-zookeeper` | `confluentinc/cp-zookeeper:7.9.11` | `2181` |
| `banking-kafka` | `confluentinc/cp-kafka:7.9.11` | `9092` |

### 3. Set Environment Variables & Run Backend Services
In each service directory under `backend/` (`account-service`, `transaction-service`, `fraud-detection-service`, `payment-service`, `notification-service`, `api-gateway`), run:

```powershell
# Shared Redis env vars (matching .env)
$env:REDIS_PORT = "6379"
$env:REDIS_PASSWORD = "change_me_redis_pass"

# For payment-service without Razorpay KYC/PAN (local test mode)
$env:RAZORPAY_MOCK_ENABLED = "true"
$env:RAZORPAY_WEBHOOK_SECRET = "test_webhook_secret"

# Start a service
cd backend/account-service
.\mvnw.cmd spring-boot:run
```

> **Live / Test Razorpay Mode:** Set `RAZORPAY_MOCK_ENABLED=false` and provide `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`.

### 4. Start the Next.js Frontend
```powershell
cd frontend
npm install
npm run dev
# Open http://localhost:3000
```

Requests from the frontend go through a same-origin Next.js rewrite proxy (`/api/gateway/*` → `http://localhost:8080/*`), eliminating browser CORS friction and exposing live `X-RateLimit-Remaining` headers in the UI.

---

## Verified End-to-End Test Scenarios

All flows were verified end-to-end both via API and **directly from the browser using Playwright** (**14/14 checks passed, 0 console/page errors**) against Dockerized MySQL 8.4, Redis, Zookeeper, and Kafka:

| Scenario | Outcome |
| --- | --- |
| Gateway rate limiter | Returns `X-RateLimit-Remaining` headers via Redis token bucket |
| Account creation & balance lookup | Persisted in `account_db.accounts` |
| Clean transfer SAGA | Deducted synchronously → `fraud.check.clean` → `COMPLETED`, receiver credited, debit/credit alerts logged |
| Suspicious transfer + valid OTP | Triggered `exceeds 5.0x your average` → OTP stored in Redis → verified → `COMPLETED`, receiver credited, OTP deleted |
| Suspicious transfer + wrong OTP | Triggered `exceeds 90% of account balance` → `FLAGGED`, sender refunded synchronously, account `BLOCKED` via Kafka |
| Payment mock order + webhook HMAC | Invalid signature rejected (`401`); valid `payment.captured` → `COMPLETED` (duplicate idempotently skipped); valid `payment.failed` → `FAILED` |
| Notification fan-out | All 7 alert subjects consumed and logged cleanly from Kafka |

---

## Project Structure

```text
Banking_System/
├── backend/
│   ├── api-gateway/               # Spring Cloud Gateway WebFlux + Redis Rate Limiter (8080)
│   ├── account-service/           # Account management + Kafka balance/block consumer (8081)
│   ├── transaction-service/       # SAGA orchestrator + Redis OTP verification (8082)
│   ├── fraud-detection-service/   # Real-time Redis fraud checks (8083)
│   ├── payment-service/           # Razorpay orders (live/mock) + HMAC webhooks (8084)
│   └── notification-service/      # Event-driven notification consumer (8085)
├── frontend/                      # Next.js 16 + TypeScript + Tailwind v4 UI (3000)
├── docs/screenshots/              # Portfolio UI screenshots
├── docker-compose.yml             # MySQL 8.4, Redis, Zookeeper, Kafka
└── .gitignore
```

---

## Planned Enhancements

- **Authentication & Authorization**: JWT / OAuth2 Resource Server at the API Gateway with role-based access control.
- **Transactional Outbox Pattern & Kafka DLQ**: Guarantee DB + Kafka atomicity and dead-letter queues for poison messages.
- **Service Discovery & Containerization**: Dockerfiles per service + Eureka or Kubernetes manifests.
- **Observability**: Distributed tracing (OpenTelemetry + Zipkin/Grafana Tempo) and Prometheus metrics dashboards.
- **Live Email/SMS Delivery**: Wire `JavaMailSender` (SMTP) into `NotificationService.sendAlert` and look up account holder emails via OpenFeign.
