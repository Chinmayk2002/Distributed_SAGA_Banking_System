package com.banking.frauddetectionservice.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.stereotype.Service;

import java.util.Map;

@Service
@Slf4j
@RequiredArgsConstructor
public class FraudDetectionEventConsumer {

    private final FraudDetectionService fraudDetectionService;

    // listens to transactions.initiateed" topic and evert trans goes through fraud check before completeing

    @KafkaListener(topics = "transactions.initiateed", groupId = "fraud-detection-group")
    public void consumeTransactionIniytiated(@Payload Map<String,Object> payload){
        log.info("Recieved transaction for fraud check: {}",payload.get("transactionId"));

        try {
            fraudDetectionService.checkTransaction(payload);

        } catch (Exception e) {

        }
    }
}
