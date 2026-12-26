package com.banking.paymentservice.service;

import com.banking.paymentservice.entity.Payment;
import com.banking.paymentservice.entity.PaymentStatus;
import com.banking.paymentservice.repository.PaymentRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PaymentServiceOutboxTest {

    @Mock
    private PaymentRepository paymentRepository;

    @Mock
    private OutboxService outboxService;

    @InjectMocks
    private PaymentService paymentService;

    @Test
    void handleWebhook_captured_marksCompletedAndQueuesOutboxEvent() {
        Payment payment = Payment.builder()
                .id("pay-1")
                .razorpayOrderId("order_1")
                .accountNumber("111111111111")
                .amount(new BigDecimal("500.00"))
                .currency("INR")
                .status(PaymentStatus.CREATED)
                .build();

        when(paymentRepository.findByRazorpayOrderId("order_1")).thenReturn(Optional.of(payment));

        paymentService.handleWebhook(Map.of(
                "event", "payment.captured",
                "payload", Map.of("payment", Map.of("entity", Map.of(
                        "id", "rzp_pay_1",
                        "order_id", "order_1"
                )))
        ));

        assertThat(payment.getStatus()).isEqualTo(PaymentStatus.COMPLETED);
        verify(paymentRepository).save(payment);
        verify(outboxService).enqueue(
                eq("PAYMENT"),
                eq("pay-1"),
                eq("PAYMENT_COMPLETED"),
                eq("payment.completed"),
                eq("pay-1"),
                any()
        );
    }

    @Test
    void handleWebhook_duplicateCaptured_skipsOutboxEnqueue() {
        Payment payment = Payment.builder()
                .id("pay-1")
                .razorpayOrderId("order_1")
                .status(PaymentStatus.COMPLETED)
                .build();

        when(paymentRepository.findByRazorpayOrderId("order_1")).thenReturn(Optional.of(payment));

        paymentService.handleWebhook(Map.of(
                "event", "payment.captured",
                "payload", Map.of("payment", Map.of("entity", Map.of(
                        "id", "rzp_pay_1",
                        "order_id", "order_1"
                )))
        ));

        verifyNoInteractions(outboxService);
    }
}
