# Banking System — Docker Infrastructure

Local Docker Compose setup providing **Redis**, **Zookeeper**, and **Kafka** on a shared bridge network (`banking-net`) with healthchecks and named volumes. MySQL is expected to run locally on your host machine.

## Services & Ports

| Service | Image | Container Name | Host Port | Internal Address (`banking-net`) |
| --- | --- | --- | --- | --- |
| Redis | `redis:latest` | `banking-redis` | `6380` (`.env`) | `redis:6379` |
| Zookeeper | `confluentinc/cp-zookeeper:7.9.11` | `banking-zookeeper` | `2181` | `zookeeper:2181` |
| Kafka | `confluentinc/cp-kafka:7.9.11` | `banking-kafka` | `9092` | `kafka:29092` |

> **Why `7.9.11` instead of `:latest` for Kafka & Zookeeper?** Confluent Platform `latest` (8.x / Apache Kafka 4.x) removed ZooKeeper mode entirely and only supports KRaft. `7.9.11` is the latest release train that supports ZooKeeper.

## Quick Start

1. Review/update local dev credentials in `.env`.
2. Start all services:
   ```powershell
   docker compose up -d
   ```
3. Check service status and healthchecks:
   ```powershell
   docker compose ps
   ```
4. View logs:
   ```powershell
   docker compose logs -f
   # or a single service:
   docker compose logs -f kafka
   ```
5. Stop services (keeps data volumes):
   ```powershell
   docker compose down
   ```
6. Stop services and wipe all persisted data:
   ```powershell
   docker compose down -v
   ```

## Connecting to Services

Use **localhost** when connecting from your host machine, and the **service name** when connecting from another container attached to `banking-net`.

- **MySQL (local host install)**:
  - From host apps: `localhost:3306`
  - From Docker containers: `host.docker.internal:3306` (ensure your local MySQL listens on a reachable interface and allows the user from the Docker subnet)
- **Redis**:
  - Host: `localhost:${REDIS_PORT}` (currently `6380` in `.env` because `voiceledger_redis` occupies `6379`) | Password from `.env`
  - Inside Docker: `redis:6379`
- **Zookeeper**:
  - Host: `localhost:2181`
  - Inside Docker: `zookeeper:2181`
- **Kafka**:
  - Host: `localhost:9092`
  - Inside Docker: `kafka:29092`

> **Note:** `KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR`, `KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR`, and `KAFKA_TRANSACTION_STATE_LOG_MIN_ISR` are set to `1` for a single-broker local setup.

## Adding Your Application Service Later

This folder currently has no application code yet. Once you add your backend service and a `Dockerfile`, add it to `docker-compose.yml` attached to `banking-net` with `depends_on` conditions using `service_healthy` for `redis` and `kafka`. Point it at `host.docker.internal:3306` to reach your local MySQL instance.
