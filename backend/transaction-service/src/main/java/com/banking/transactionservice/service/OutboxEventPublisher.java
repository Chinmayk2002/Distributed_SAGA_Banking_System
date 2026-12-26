package com.banking.transactionservice.service;

import com.banking.transactionservice.entity.OutboxEvent;
import com.banking.transactionservice.entity.OutboxStatus;
import com.banking.transactionservice.repository.OutboxEventRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.TimeUnit;

@Service
@Slf4j
public class OutboxEventPublisher {

    private final OutboxEventRepository outboxEventRepository;
    private final KafkaTemplate<String, String> outboxKafkaTemplate;

    @Value("${outbox.relay.max-retries:10}")
    private int maxRetries;

    @Value("${outbox.relay.send-timeout-seconds:5}")
    private long sendTimeoutSeconds;

    public OutboxEventPublisher(
            OutboxEventRepository outboxEventRepository,
            @Qualifier("outboxKafkaTemplate") KafkaTemplate<String, String> outboxKafkaTemplate
    ) {
        this.outboxEventRepository = outboxEventRepository;
        this.outboxKafkaTemplate = outboxKafkaTemplate;
    }

    @Scheduled(fixedDelayString = "${outbox.relay.fixed-delay-ms:1000}")
    public void publishPendingEvents() {
        List<OutboxEvent> dueEvents = outboxEventRepository
                .findTop50ByStatusAndNextAttemptAtLessThanEqualOrderByCreatedAtAsc(
                        OutboxStatus.PENDING,
                        LocalDateTime.now()
                );

        for (OutboxEvent event : dueEvents) {
            publishSingleEvent(event);
        }
    }

    void publishSingleEvent(OutboxEvent event) {
        try {
            outboxKafkaTemplate
                    .send(event.getTopic(), event.getMessageKey(), event.getPayload())
                    .get(sendTimeoutSeconds, TimeUnit.SECONDS);

            event.setStatus(OutboxStatus.SENT);
            event.setPublishedAt(LocalDateTime.now());
            event.setLastError(null);
            outboxEventRepository.save(event);

            log.info("Outbox event published - id: {}, topic: {}, aggregateId: {}",
                    event.getId(), event.getTopic(), event.getAggregateId());
        } catch (Exception e) {
            if (e instanceof InterruptedException) {
                Thread.currentThread().interrupt();
            }

            int nextRetry = event.getRetryCount() + 1;
            event.setRetryCount(nextRetry);
            event.setLastError(truncate(rootMessage(e), 1000));

            if (nextRetry >= maxRetries) {
                event.setStatus(OutboxStatus.FAILED);
                log.error("Outbox event permanently failed after {} retries - id: {}, topic: {}, error: {}",
                        nextRetry, event.getId(), event.getTopic(), event.getLastError());
            } else {
                long backoffSeconds = Math.min(1L << Math.min(nextRetry - 1, 5), 30L);
                event.setNextAttemptAt(LocalDateTime.now().plusSeconds(backoffSeconds));
                log.warn("Outbox event publish failed (attempt {}/{}) - id: {}, topic: {}, nextAttemptIn={}s, error: {}",
                        nextRetry, maxRetries, event.getId(), event.getTopic(), backoffSeconds, event.getLastError());
            }

            outboxEventRepository.save(event);
        }
    }

    private String rootMessage(Throwable t) {
        Throwable curr = t;
        while (curr.getCause() != null) {
            curr = curr.getCause();
        }
        return curr.getMessage() != null ? curr.getMessage() : curr.getClass().getSimpleName();
    }

    private String truncate(String value, int maxLen) {
        if (value == null) {
            return null;
        }
        return value.length() <= maxLen ? value : value.substring(0, maxLen);
    }
}
