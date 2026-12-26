package com.banking.paymentservice.service;

import com.banking.paymentservice.entity.OutboxEvent;
import com.banking.paymentservice.entity.OutboxStatus;
import com.banking.paymentservice.repository.OutboxEventRepository;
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
        OutboxEvent event = pendingEvent("evt-1", "payment.completed", 0);
        when(outboxEventRepository.findTop50ByStatusAndNextAttemptAtLessThanEqualOrderByCreatedAtAsc(
                eq(OutboxStatus.PENDING), any(LocalDateTime.class)))
                .thenReturn(List.of(event));
        when(outboxKafkaTemplate.send("payment.completed", "pay-1", event.getPayload()))
                .thenReturn(CompletableFuture.completedFuture(mock(SendResult.class)));

        publisher.publishPendingEvents();

        assertThat(event.getStatus()).isEqualTo(OutboxStatus.SENT);
        assertThat(event.getPublishedAt()).isNotNull();
        verify(outboxEventRepository).save(event);
    }

    @Test
    void publishSingleEvent_keepsPendingWithRetryWhenKafkaIsDown() {
        OutboxEvent event = pendingEvent("evt-2", "payment.failed", 0);
        CompletableFuture<SendResult<String, String>> failed = new CompletableFuture<>();
        failed.completeExceptionally(new RuntimeException("Broker down"));
        when(outboxKafkaTemplate.send("payment.failed", "pay-1", event.getPayload()))
                .thenReturn(failed);

        publisher.publishSingleEvent(event);

        assertThat(event.getStatus()).isEqualTo(OutboxStatus.PENDING);
        assertThat(event.getRetryCount()).isEqualTo(1);
        assertThat(event.getLastError()).contains("Broker down");
        verify(outboxEventRepository).save(event);
    }

    private OutboxEvent pendingEvent(String id, String topic, int retryCount) {
        return OutboxEvent.builder()
                .id(id)
                .aggregateType("PAYMENT")
                .aggregateId("pay-1")
                .eventType("PAYMENT_EVENT")
                .topic(topic)
                .messageKey("pay-1")
                .payload("{\"paymentId\":\"pay-1\"}")
                .status(OutboxStatus.PENDING)
                .retryCount(retryCount)
                .nextAttemptAt(LocalDateTime.now().minusSeconds(1))
                .build();
    }
}
