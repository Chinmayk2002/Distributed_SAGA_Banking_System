# Distributed Banking System

An event-driven, microservices-based banking backend built with **Java 21**, **Spring Boot 4.2.1**, **Spring Cloud Gateway (WebFlux)**, **Apache Kafka**, **Redis**, **MySQL 8.4**, and **Razorpay** integration.

Designed to demonstrate production-grade distributed systems patterns including the **SAGA pattern with compensating transactions**, the **transactional outbox pattern** (polling publisher with exponential backoff), **real-time Redis-backed fraud detection**, **OTP verification with TTL expiry**, **idempotent Kafka consumers** (`processed_events` deduplication), **API Gateway rate limiting**, and **HMAC-SHA256 webhook verification**.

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
- **Transactional Outbox Pattern**: `transaction-service` and `payment-service` persist domain updates and `outbox_events` rows inside the same MySQL `@Transactional` boundary (`OutboxService.enqueue` enforces `Propagation.MANDATORY`). A `@Scheduled` relay (`OutboxEventPublisher`) publishes due `PENDING` rows via a dedicated idempotent `StringSerializer` Kafka producer (`acks=all`, `enable.idempotence=true`, fast-fail timeouts), tracks `retry_count`/`last_error` with exponential backoff, and marks events `SENT` (or `FAILED` after max retries).
- **SAGA Pattern & Compensation**: Money transfers deduct the sender synchronously via OpenFeign, validate asynchronously via Kafka + Fraud Detection, and execute compensating refunds (plus automated account blocking on wrong OTP) if verification fails or expires.
- **Real-Time Fraud Detection Engine**: Three configurable Redis-backed checks — transaction velocity (60s sliding counter), amount anomaly (vs. running average, excluding fraudulent spikes), and balance threshold (default `90%`).
- **Idempotent Event Consumers**: `account-service` persists a `processed_events` record (`{topic}:{transactionId}` primary key with `saveAndFlush` + duplicate-key race guard) in the same `@Transactional` boundary as balance crediting and account blocking, preventing double-crediting under at-least-once outbox delivery. Status guards on transaction and payment events likewise skip duplicate webhooks/events.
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
| **`account-service`** | `8081` | MySQL (`account_db`) | Account lifecycle (`ACTIVE`/`BLOCKED`/`CLOSED`), balance deduct/credit/query, idempotent Kafka consumer (`processed_events`) |
| **`transaction-service`** | `8082` | MySQL (`transaction_db`), Redis | Transfer SAGA orchestration, transactional outbox + `@Scheduled` relay, OTP verification, compensating refunds, history |
| **`fraud-detection-service`** | `8083` | Redis | Evaluates initiated transfers against velocity, amount anomaly, and balance rules |
| **`payment-service`** | `8084` | MySQL (`payment_db`) | Razorpay order creation (real SDK or mock mode), HMAC-verified webhooks, transactional outbox + `@Scheduled` relay |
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

## Transactional Outbox & Consumer Idempotency

To eliminate dual-write event loss between MySQL and Kafka **without** adding Debezium/Kafka Connect infrastructure, `transaction-service` and `payment-service` implement the **polling publisher** outbox pattern:

```mermaid
flowchart LR
    subgraph Service["transaction-service / payment-service"]
        SVC["@Transactional Service<br/>(save entity + OutboxService.enqueue)"]
        RELAY["@Scheduled OutboxEventPublisher<br/>(acks=all, idempotent StringSerializer)"]
    end

    subgraph DB["MySQL (transaction_db / payment_db)"]
        BIZ[("transactions / payments")]
        OUT[("outbox_events<br/>PENDING → SENT / FAILED")]
    end

    KAFKA{{"Apache Kafka"}}

    subgraph AS["account-service (account_db)"]
        CONS["@Transactional Consumer<br/>(processed_events + balance/block)"]
    end

    SVC -->|"Single DB Tx"| BIZ
    SVC -->|"Single DB Tx"| OUT
    RELAY -->|"Poll due PENDING"| OUT
    RELAY -->|"Publish + wait ACK"| KAFKA
    KAFKA --> CONS
```

- **Atomic enqueue (`Propagation.MANDATORY`)**: `OutboxService.enqueue(...)` refuses to execute outside an active DB transaction, preventing accidental dual-writes.
- **No double-JSON encoding**: Outbox payloads are serialized once to JSON in `outbox_events.payload` and published byte-for-byte via a dedicated `KafkaTemplate<String, String>` (`StringSerializer`), configured with `acks=all`, `enable.idempotence=true`, `max.block.ms=3000`, `request.timeout.ms=3000`, and `delivery.timeout.ms=5000`.
- **Retry & backoff**: On broker failure, `retry_count` increments, `last_error` is persisted, and `next_attempt_at` backs off exponentially (`1s, 2s, 4s, 8s, 16s, 30s...`). After `max-retries`, rows move to `FAILED`.
- **At-least-once consumer safety**: `account-service` records `{topic}:{transactionId}` in `account_db.processed_events` (`saveAndFlush` + `DataIntegrityViolationException` guard) atomically alongside `creditBalance(...)` and `blockAccount(...)`.
- **Scope note**: `fraud-detection-service` is stateless (Redis-only, no MySQL database), so it does not use an outbox table.

### Outbox Relay Configuration

Configured in `transaction-service` and `payment-service` `application.yaml`:

| Environment Variable | Default | Purpose |
| --- | --- | --- |
| `OUTBOX_RELAY_FIXED_DELAY_MS` | `1000` | Delay between polling runs |
| `OUTBOX_RELAY_MAX_RETRIES` | `10` | Max publish attempts before marking `FAILED` |
| `OUTBOX_RELAY_SEND_TIMEOUT_SECONDS` | `5` | Per-message broker ACK wait timeout |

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

## AWS Deployment & CI/CD (Docker + ECR + EC2 + GitHub Actions)

Each microservice is containerized with a lightweight, non-root `eclipse-temurin:21-jre-alpine` `Dockerfile` tuned for container memory limits (`-XX:+UseContainerSupport -XX:MaxRAMPercentage=75.0`), configured to communicate over Docker DNS (`mysql:3306`, `redis:6379`, `kafka:29092`, `http://account-service:8081`) with full env-var override support.

```mermaid
flowchart LR
    Dev["git push origin main"]
    GHA["GitHub Actions<br/>(Maven JAR + Docker Build)"]
    ECR["Amazon ECR (us-east-1)<br/>Private Image Registry"]
    EC2["AWS EC2 (Ubuntu)<br/>Docker Compose + banking-net"]
    Vercel["Vercel<br/>Next.js Frontend"]

    Dev --> GHA -->|"Push :latest & :sha"| ECR
    EC2 -->|"IAM Role -> docker compose pull"| ECR
    Vercel -->|"Rewrite /api/gateway/*"| EC2
```

### Container Images & Amazon ECR Repositories

All 6 repositories are hosted privately in **`us-east-1`** with **`scanOnPush=true`** enabled:

| Service | ECR Repository | Exposed Port |
| --- | --- | --- |
| `api-gateway` | `<ACCOUNT_ID>.dkr.ecr.us-east-1.amazonaws.com/banking-system/api-gateway` | `8080` *(public)* |
| `account-service` | `<ACCOUNT_ID>.dkr.ecr.us-east-1.amazonaws.com/banking-system/account-service` | `8081` *(internal)* |
| `transaction-service` | `<ACCOUNT_ID>.dkr.ecr.us-east-1.amazonaws.com/banking-system/transaction-service` | `8082` *(internal)* |
| `fraud-detection-service` | `<ACCOUNT_ID>.dkr.ecr.us-east-1.amazonaws.com/banking-system/fraud-detection-service` | `8083` *(internal)* |
| `payment-service` | `<ACCOUNT_ID>.dkr.ecr.us-east-1.amazonaws.com/banking-system/payment-service` | `8084` *(internal)* |
| `notification-service` | `<ACCOUNT_ID>.dkr.ecr.us-east-1.amazonaws.com/banking-system/notification-service` | `8085` *(internal)* |

### Deploying on AWS EC2

1. **Provision EC2**: Launch Ubuntu 22.04/24.04 LTS (`x86_64`, `t3.large` recommended or `t3.medium` with 2–4 GB swap, 25–30 GB gp3 EBS).
2. **Attach IAM Role**: Assign a role with `AmazonEC2ContainerRegistryReadOnly` to the EC2 instance (no static AWS keys on the server).
3. **Security Group**: Allow inbound **SSH (`22`)** from your IP and **TCP (`8080`)** *(or `80`/`443` behind Nginx/Caddy)* for `api-gateway`. All database, cache, broker, and internal service ports remain bound to `127.0.0.1` in `docker-compose.yml`.
4. **Create `.env` on EC2** *(never committed to Git or baked into images)*:
   ```env
   MYSQL_ROOT_PASSWORD=<strong-password>
   REDIS_PASSWORD=<strong-password>
   RAZORPAY_MOCK_ENABLED=true
   RAZORPAY_WEBHOOK_SECRET=<optional-secret>
   ```
   ```bash
   chmod 600 .env
   ```
5. **Pull from ECR & Launch**:
   ```bash
   aws ecr get-login-password --region us-east-1 | \
     docker login --username AWS --password-stdin <ACCOUNT_ID>.dkr.ecr.us-east-1.amazonaws.com
   docker compose pull
   docker compose up -d
   docker compose ps
   ```

### Runtime `.env` Secret Flow

```text
Local .env (git-ignored) / GitHub Secrets ──▶ EC2 ~/banking-system/.env (chmod 600)
  ──▶ docker-compose.yml (${VAR}) ──▶ Container OS Env ──▶ Spring Boot application.yaml (${VAR:default})
```

- Changing `.env` values does **not** require rebuilding or pushing Docker images — run `docker compose up -d` so Compose recreates only the affected containers with the new values.
- Only changes to Java code, `pom.xml`, `application.yaml`, or `Dockerfile` require rebuilding and pushing to ECR.

### GitHub Actions CI/CD Pipeline

To automate build-and-deploy on every push to `main`, configure a workflow (`.github/workflows/deploy-backend.yml`) with two jobs:

1. **`build-and-push` (matrix across all 6 services)**:
   - Checks out code and sets up **Java 21 (Temurin)** with Maven caching.
   - Runs `./mvnw -B clean package -DskipTests` in `backend/<service>`.
   - Authenticates to AWS and Amazon ECR.
   - Builds and pushes both `:latest` and `:<commit-sha>` tags for traceability and fast rollbacks.
2. **`deploy` (after builds succeed)**:
   - Copies the latest `docker-compose.yml` to EC2 via SCP.
   - SSHes into EC2, logs into ECR, writes `.env` from GitHub Secrets (`chmod 600`), runs `docker compose pull && docker compose up -d --remove-orphans`, and prunes dangling images.

**Required GitHub Actions Secrets:** `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `ECR_REGISTRY`, `EC2_HOST`, `EC2_USER`, `EC2_SSH_KEY`, plus runtime app secrets (`MYSQL_ROOT_PASSWORD`, `REDIS_PASSWORD`, `RAZORPAY_*`).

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
| Payment mock order + webhook HMAC | Invalid signature rejected (`401`); valid `payment.captured` → `COMPLETED` (duplicate idempotently skipped, single outbox row); valid `payment.failed` → `FAILED` |
| Notification fan-out | All 7 alert subjects consumed and logged cleanly from Kafka |
| **Double-write failure (`banking-kafka` stopped & restarted)** | Transfer committed `PROCESSING` and payment committed `COMPLETED` (duplicate webhook kept 1 outbox row). Both `outbox_events` rows stayed `PENDING` (`retry_count=1`, `last_error` recorded) and Bob stayed uncredited. After restarting Kafka, both automatically retried (`retry_count=2`) to `SENT`, `TRANSACTION_COMPLETED` published, balances converged, and `notification-service` logged both recovered events |
| **Duplicate `transaction.completed` replay** | Replaying the exact event via `kafka-console-producer` did not double-credit Bob (`processed_events` count = `1`) |
| **Outbox & idempotency unit tests** | Passed across `transaction-service`, `payment-service`, and `account-service` (broker ACK → `SENT`, failure retry/backoff, `maxRetries` → `FAILED`, duplicate webhook/consumer skips) |

---

## Project Structure

```text
Banking_System/
├── backend/
│   ├── api-gateway/               # Spring Cloud Gateway WebFlux + Redis Rate Limiter (8080) + Dockerfile
│   ├── account-service/           # Account management + idempotent Kafka consumer (processed_events) (8081) + Dockerfile
│   ├── transaction-service/       # SAGA orchestrator + transactional outbox + Redis OTP (8082) + Dockerfile
│   ├── fraud-detection-service/   # Real-time Redis fraud checks (8083) + Dockerfile
│   ├── payment-service/           # Razorpay orders (live/mock) + HMAC webhooks + transactional outbox (8084) + Dockerfile
│   └── notification-service/      # Event-driven notification consumer (8085) + Dockerfile
├── frontend/                      # Next.js 16 + TypeScript + Tailwind v4 UI (3000)
├── docs/screenshots/              # Portfolio UI screenshots
├── docker-compose.yml             # Full stack (MySQL 8.4, Redis, Zookeeper, Kafka + 6 ECR services)
└── .gitignore
```

---

## Planned Enhancements

- **Authentication & Authorization**: JWT / OAuth2 Resource Server at the API Gateway with role-based access control.
- **Kafka Dead-Letter Queues (DLQ)**: Route poison/permanently failed messages to DLQ topics with replay tooling.
- **Service Discovery & Orchestration**: Eureka or Kubernetes (EKS) manifests with horizontal pod autoscaling.
- **Keyless CI/CD Auth**: Upgrade GitHub Actions from IAM access keys to **GitHub OIDC → AWS IAM Role** and path-filtered per-service rebuilds.
- **Observability**: Distributed tracing (OpenTelemetry + Zipkin/Grafana Tempo) and Prometheus metrics dashboards.
- **Live Email/SMS Delivery**: Wire `JavaMailSender` (SMTP) into `NotificationService.sendAlert` and look up account holder emails via OpenFeign.
