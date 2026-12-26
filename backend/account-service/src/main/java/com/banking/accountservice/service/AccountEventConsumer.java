package com.banking.accountservice.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.Map;

@Service
@Slf4j
@RequiredArgsConstructor
public class AccountEventConsumer {

    private final AccountService accountService;

    // consume transaction completed events from kafka
    // credits receiver acc if no fraud detected (idempotent by transactionId)
    @KafkaListener(topics = "transaction.completed")
    public void consumeTransaction(@Payload Map<String,Object> payload){

        try {
            String transactionId = (String) payload.get("transactionId");
            String receiverAccount = (String) payload.get("receiverAccountNumber");
            BigDecimal amount = new BigDecimal(payload.get("amount").toString());

            log.info("Crediting account: {} amount: {} transactionId: {}", receiverAccount, amount, transactionId);

            if (transactionId != null && !transactionId.isBlank()) {
                accountService.processTransactionCompleted(transactionId, receiverAccount, amount);
            } else {
                log.warn("transaction.completed event missing transactionId - falling back to non-idempotent credit");
                accountService.creditBalance(receiverAccount, amount);
            }

        } catch (DataIntegrityViolationException e) {
            log.warn("Duplicate transaction.completed event ignored (race guard): {}", e.getMessage());
        } catch (Exception e) {
            log.error("Error Crediting Account: {}", e.getMessage());
        }
    }

    // consume fraud.detected event from kafka - blocks flagged account (idempotent by transactionId)
    @KafkaListener(topics = "fraud.detected")
    public void consumeFraudDetected(@Payload Map<String,Object> payload){
        try {
            String transactionId = (String) payload.get("transactionId");
            String accountNumber = (String) payload.get("accountNumber");
            log.info("Fraud detected, blocking {} transactionId: {}", accountNumber, transactionId);

            if (transactionId != null && !transactionId.isBlank()) {
                accountService.processFraudDetected(transactionId, accountNumber);
            } else {
                accountService.blockAccount(accountNumber);
            }

        } catch (DataIntegrityViolationException e) {
            log.warn("Duplicate fraud.detected event ignored (race guard): {}", e.getMessage());
        } catch (Exception e) {
            log.error("Error Blocking Account: {}", e.getMessage());
        }
    }
}
