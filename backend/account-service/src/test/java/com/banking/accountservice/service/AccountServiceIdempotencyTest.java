package com.banking.accountservice.service;

import com.banking.accountservice.entity.Account;
import com.banking.accountservice.entity.AccountStatus;
import com.banking.accountservice.entity.ProcessedEvent;
import com.banking.accountservice.repository.AccountRepository;
import com.banking.accountservice.repository.ProcessedEventRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AccountServiceIdempotencyTest {

    @Mock
    private AccountRepository accountRepository;

    @Mock
    private ProcessedEventRepository processedEventRepository;

    @InjectMocks
    private AccountService accountService;

    @Test
    void processTransactionCompleted_firstDeliveryCreditsAndRecordsEvent() {
        Account account = Account.builder()
                .accountNumber("222222222222")
                .status(AccountStatus.ACTIVE)
                .balance(new BigDecimal("1000.00"))
                .build();

        when(processedEventRepository.existsById("transaction.completed:txn-1")).thenReturn(false);
        when(accountRepository.findByAccountNumber("222222222222")).thenReturn(Optional.of(account));

        boolean processed = accountService.processTransactionCompleted(
                "txn-1", "222222222222", new BigDecimal("250.00"));

        assertThat(processed).isTrue();
        assertThat(account.getBalance()).isEqualByComparingTo("1250.00");
        verify(processedEventRepository).saveAndFlush(any(ProcessedEvent.class));
        verify(accountRepository).save(account);
    }

    @Test
    void processTransactionCompleted_duplicateDeliverySkipsCredit() {
        when(processedEventRepository.existsById("transaction.completed:txn-1")).thenReturn(true);

        boolean processed = accountService.processTransactionCompleted(
                "txn-1", "222222222222", new BigDecimal("250.00"));

        assertThat(processed).isFalse();
        verify(accountRepository, never()).findByAccountNumber(any());
        verify(accountRepository, never()).save(any());
    }

    @Test
    void processFraudDetected_duplicateDeliverySkipsBlock() {
        when(processedEventRepository.existsById("fraud.detected:txn-2")).thenReturn(true);

        boolean processed = accountService.processFraudDetected("txn-2", "111111111111");

        assertThat(processed).isFalse();
        verify(accountRepository, never()).findByAccountNumber(any());
    }
}
