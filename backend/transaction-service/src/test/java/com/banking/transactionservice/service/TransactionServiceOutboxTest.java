package com.banking.transactionservice.service;

import com.banking.transactionservice.client.AccountServiceClient;
import com.banking.transactionservice.dto.TransactionResponse;
import com.banking.transactionservice.dto.TransferRequest;
import com.banking.transactionservice.entity.Transaction;
import com.banking.transactionservice.entity.TransactionStatus;
import com.banking.transactionservice.event.TransactionCompletedEvent;
import com.banking.transactionservice.event.TransactionInitiatedEvent;
import com.banking.transactionservice.repository.TransactionRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

import java.math.BigDecimal;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class TransactionServiceOutboxTest {

    @Mock
    private TransactionRepository transactionRepository;
    @Mock
    private AccountServiceClient accountServiceClient;
    @Mock
    private RedisTemplate<String, String> redisTemplate;
    @Mock
    private ValueOperations<String, String> valueOperations;
    @Mock
    private OutboxService outboxService;

    @InjectMocks
    private TransactionService transactionService;

    @Test
    void transfer_savesTransactionAndQueuesOutboxEvent() {
        TransferRequest request = new TransferRequest();
        request.setSenderAccountNumber("111111111111");
        request.setReceiverAccountNumber("222222222222");
        request.setAmount(new BigDecimal("250.00"));
        request.setDescription("Rent");

        when(transactionRepository.save(any(Transaction.class))).thenAnswer(inv -> {
            Transaction txn = inv.getArgument(0);
            txn.setId("txn-100");
            return txn;
        });

        TransactionResponse response = transactionService.transfer(request);

        assertThat(response.getId()).isEqualTo("txn-100");
        assertThat(response.getStatus()).isEqualTo(TransactionStatus.PROCESSING);
        verify(accountServiceClient).deductBalance("111111111111", new BigDecimal("250.00"));
        verify(outboxService).enqueue(
                eq("TRANSACTION"),
                eq("txn-100"),
                eq("TRANSACTION_INITIATED"),
                eq("transaction.initiated"),
                eq("txn-100"),
                any(TransactionInitiatedEvent.class)
        );
    }

    @Test
    void processCleanResult_marksCompletedAndQueuesOutboxEvent() {
        Transaction txn = new Transaction();
        txn.setId("txn-101");
        txn.setSenderAccountNumber("111111111111");
        txn.setReceiverAccountNumber("222222222222");
        txn.setAmount(new BigDecimal("100.00"));
        txn.setStatus(TransactionStatus.PROCESSING);

        when(transactionRepository.findById("txn-101")).thenReturn(Optional.of(txn));

        transactionService.processCleanResult("txn-101");

        assertThat(txn.getStatus()).isEqualTo(TransactionStatus.COMPLETED);
        verify(transactionRepository).save(txn);
        verify(outboxService).enqueue(
                eq("TRANSACTION"),
                eq("txn-101"),
                eq("TRANSACTION_COMPLETED"),
                eq("transaction.completed"),
                eq("txn-101"),
                any(TransactionCompletedEvent.class)
        );
    }

    @Test
    void verifyOtp_withWrongOtp_refundsAndQueuesRefundAndFraudEvents() {
        Transaction txn = new Transaction();
        txn.setId("txn-102");
        txn.setSenderAccountNumber("111111111111");
        txn.setReceiverAccountNumber("222222222222");
        txn.setAmount(new BigDecimal("9500.00"));
        txn.setStatus(TransactionStatus.PENDING_VERIFICATION);

        when(transactionRepository.findById("txn-102")).thenReturn(Optional.of(txn));
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
        when(valueOperations.get("verification:otp:txn-102")).thenReturn("123456");

        TransactionResponse response = transactionService.verifyOTP("txn-102", "000000");

        assertThat(response.getStatus()).isEqualTo(TransactionStatus.FLAGGED);
        verify(accountServiceClient).creditBalance("111111111111", new BigDecimal("9500.00"));
        verify(outboxService).enqueue(
                eq("TRANSACTION"),
                eq("txn-102"),
                eq("TRANSACTION_REFUNDED"),
                eq("transaction.refunded"),
                eq("txn-102"),
                any()
        );
        verify(outboxService).enqueue(
                eq("TRANSACTION"),
                eq("txn-102"),
                eq("FRAUD_DETECTED"),
                eq("fraud.detected"),
                eq("111111111111"),
                any()
        );
    }
}
