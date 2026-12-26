package com.banking.transactionservice.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.stereotype.Service;

import java.util.Map;

@Service
@Slf4j
@RequiredArgsConstructor
public class TransactionEventConsumer {

    private final TransactionService transactionService;

    // consume verification.required - generate otp and ask user to verify

    @KafkaListener(topics = "verification.required")
    public void consumeVerificationRequired(@Payload Map<String,Object> payload){

        try {
            String transactionId = (String) payload.get("transactionId");
            String accountNumber = (String) payload.get("accountNumber");
            String reason = (String) payload.get("reason");
            Object amount = payload.get("amount");

            log.info("Verification Required - transaction {} reason {}", transactionId, reason);

            transactionService.processVerificationRequired(transactionId, accountNumber, reason, amount);

        } catch (Exception e) {
            log.error("Error Handling Verification Required {}", e.getMessage());

        }

    }

    @KafkaListener(topics = "fraud.check.clean")
    public void consumeFraudCheckCleanResult(@Payload Map<String,Object> payload){

        try {
            String transactionId = (String) payload.get("transactionId");
            log.info("Fraud check clean result received for transaction {}", transactionId);

            transactionService.processCleanResult(transactionId);

        } catch (Exception e) {
            log.error("Error handling fraud check clean result: {}", e.getMessage());
        }
    }
}
