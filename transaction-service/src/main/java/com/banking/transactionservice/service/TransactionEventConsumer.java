package com.banking.transactionservice.service;

import com.banking.transactionservice.entity.Transaction;
import com.banking.transactionservice.entity.TransactionStatus;
import com.banking.transactionservice.repository.TransactionRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;

@Service
@Slf4j
@RequiredArgsConstructor
public class TransactionEventConsumer {

    private final TransactionRepository transactionRepository;

    private final TransactionService transactionService;

    private final RedisTemplate<String,String> redisTemplate;

    private final KafkaTemplate<String,Object> kafkaTemplate;

    private static final String TRANSACTION_OTP_GENERATED_TOPIC = "transaction.otp.generated";

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    static final long OTP_EXPIRY_MINUTES = 5;
    // consume verification.required - generate otp and ask user to verify

    @KafkaListener(topics = "verification.required")
    public void consumeVerificationRequired(@Payload Map<String,Object> payload){

        try {
            String transactionId = (String) payload.get("transactionId");
            String accountNumber = (String) payload.get("accountNumber");
            String reason = (String) payload.get("reason");

            log.info("Verification Required - transaction {} reason {}", transactionId, reason);

            Transaction transaction = transactionRepository.findById(transactionId)
                    .orElseThrow(() -> new RuntimeException("Transaction Not Found: " + transactionId));

            // idempotency guard

            if(transaction.getStatus()!= TransactionStatus.PROCESSING){
                log.warn("Transaction {} not processing - skipping", transactionId);
                return;
            }

            // generate 6 digit otp
            String otp = String.format("%06d", SECURE_RANDOM.nextInt(900000) + 100000);

            // store otp in redis - expires 5 min
            String otpKey = "verification:otp:" + transactionId;
            redisTemplate.opsForValue().set(otpKey,otp, OTP_EXPIRY_MINUTES, TimeUnit.MINUTES);

            //update status
            transaction.setStatus(TransactionStatus.PENDING_VERIFICATION);
            transactionRepository.save(transaction);

            log.info("OTP generated for transaction {} expires in {} mins", transactionId, OTP_EXPIRY_MINUTES);

            // notify user - publishing event consumed by notification service which calls verify otp in transaction service
            Map<String,Object> otpEvent = new HashMap<>();
            otpEvent.put("transactionId",transactionId);
            otpEvent.put("accountNumber",accountNumber);
            otpEvent.put("reason",reason);
            otpEvent.put("otp",otp);
            otpEvent.put("amount", payload.get("amount"));

            kafkaTemplate.send(TRANSACTION_OTP_GENERATED_TOPIC,transactionId, otpEvent);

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
