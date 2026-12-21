package com.banking.accountservice.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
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
    // credits reciver acc if no fraud detected
    @KafkaListener(topics = "transaction.completed")
    public void consumeTransaction(@Payload Map<String,Object> payload){

        try {
            String receiverAccount = (String) payload.get("receiverAccountNumber");
            BigDecimal ammount = new BigDecimal(payload.get("ammount").toString());

            log.info("Crediting account: {} ammount: {}", receiverAccount, ammount);

            accountService.creditBalance(receiverAccount,ammount);

        } catch (Exception e) {
            log.error("Error Crediting Account: {}", e.getMessage());
        }
    }

    // consume fraud.detected event from kafka - blocks flagged account
    @KafkaListener(topics = "fraud.detected")
    public void consumeFraudDetected(@Payload Map<String,Object> payload){
        try {
            String accountNumber = (String) payload.get("accountNumber");
            log.info(" Fraud detected, blocking {}", accountNumber);
            accountService.blockAccount(accountNumber);

        } catch (Exception e) {
            log.error("Error Blocking Account: {}", e.getMessage());
        }
    }
}
