package com.banking.transactionservice.service;

import com.banking.transactionservice.entity.OutboxEvent;
import com.banking.transactionservice.entity.OutboxStatus;
import com.banking.transactionservice.repository.OutboxEventRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.support.SendResult;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.CompletableFuture;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class OutboxEventPublisherTest {

    @Mock
    private OutboxEventRepository outboxEventRepository;

    @Mock
    private KafkaTemplate<String, String> outboxKafkaTemplate;

    private OutboxEventPublisher publisher;

    @BeforeEach
    void setUp() {
        publisher = new OutboxEventPublisher(outboxEventRepository, outboxKafkaTemplate);
        ReflectionTestUtils.setField(publisher, "maxRetries", 3);
        ReflectionTestUtils.setField(publisher, "sendTimeoutSeconds", 2L);
    }

    @Test
    void publishPendingEvents_marksEventSentWhenBrokerAcks() {
        OutboxEvent event = pendingEvent("evt-1", "transaction.initiated", 0);
        when(outboxEventRepository.findTop50ByStatusAndNextAttemptAtLessThanEqualOrderByCreatedAtAsc(
                eq(OutboxStatus.PENDING), any(LocalDateTime.class)))
                .thenReturn(List.of(event));
        when(outboxKafkaTemplate.send("transaction.initiated", "txn-1", event.getPayload()))
                .thenReturn(CompletableFuture.completedFuture(mock(SendResult.class)));

        publisher.publishPendingEvents();

        assertThat(event.getStatus()).isEqualTo(OutboxStatus.SENT);
        assertThat(event.getPublishedAt()).isNotNull();
        assertThat(event.getLastError()).isNull();
        verify(outboxEventRepository).save(event);
    }

    @Test
    void publishSingleEvent_keepsPendingWithRetryAndErrorWhenKafkaIsDown() {
        OutboxEvent event = pendingEvent("evt-2", "transaction.completed", 0);
        CompletableFuture<SendResult<String, String>> failed = new CompletableFuture<>();
        failed.completeExceptionally(new RuntimeException("Broker unavailable"));
        when(outboxKafkaTemplate.send("transaction.completed", "txn-1", event.getPayload()))
                .thenReturn(failed);

        LocalDateTime before = LocalDateTime.now();
        publisher.publishSingleEvent(event);

        assertThat(event.getStatus()).isEqualTo(OutboxStatus.PENDING);
        assertThat(event.getRetryCount()).isEqualTo(1);
        assertThat(event.getLastError()).contains("Broker unavailable");
        assertThat(event.getNextAttemptAt()).isAfter(before);
        assertThat(event.getPublishedAt()).isNull();
        verify(outboxEventRepository).save(event);
    }

    @Test
    void publishSingleEvent_marksFailedAfterMaxRetries() {
        OutboxEvent event = pendingEvent("evt-3", "transaction.completed", 2);
        CompletableFuture<SendResult<String, String>> failed = new CompletableFuture<>();
        failed.completeExceptionally(new RuntimeException("Timeout waiting for Kafka"));
        when(outboxKafkaTemplate.send("transaction.completed", "txn-1", event.getPayload()))
                .thenReturn(failed);

        publisher.publishSingleEvent(event);

        assertThat(event.getStatus()).isEqualTo(OutboxStatus.FAILED);
        assertThat(event.getRetryCount()).isEqualTo(3);
        assertThat(event.getLastError()).contains("Timeout waiting for Kafka");
        verify(outboxEventRepository).save(event);
    }

    private OutboxEvent pendingEvent(String id, String topic, int retryCount) {
        return OutboxEvent.builder()
                .id(id)
                .aggregateType("TRANSACTION")
                .aggregateId("txn-1")
                .eventType("TEST_EVENT")
                .topic(topic)
                .messageKey("txn-1")
                .payload("{\"transactionId\":\"txn-1\"}")
                .status(OutboxStatus.PENDING)
                .retryCount(retryCount)
                .nextAttemptAt(LocalDateTime.now().minusSeconds(1))
                .build();
    }
}
