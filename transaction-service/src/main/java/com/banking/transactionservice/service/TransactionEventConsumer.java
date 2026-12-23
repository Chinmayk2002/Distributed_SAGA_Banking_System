package com.banking.transactionservice.service;

import com.banking.transactionservice.dto.TransactionResponse;
import com.banking.transactionservice.entity.Transaction;
import com.banking.transactionservice.entity.TransactionStatus;
import com.banking.transactionservice.repository.TransactionRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.concurrent.TimeUnit;

@Service
@Slf4j
@RequiredArgsConstructor
public class TransactionEventConsumer {

    private final TransactionRepository transactionRepository;

    private final RedisTemplate<String,String> redisTemplate;

    static final long OTP_EXPIRY_MINUTES = 5;
    // consume verification.required - generate otp and ask user to verify
    public void consumeVerificationRequired(@Payload Map<String,Object> payload){

        try {
            String transactionId = (String) payload.get("transactionId");
            String accountNumber = (String) payload.get("accountNumber");
            String reason = (String) payload.get("reason");

            log.info("Verification Required - transaction {} reason {}", transactionId, reason);

            Transaction transaction = transactionRepository.findById(transactionId)
                    .orElseThrow(()-> new RuntimeException("Transaction Not Found" + transactionId));

            // idempotency guard

            if(transaction.getStatus()!= TransactionStatus.PROCESSING){
                log.warn("Transaction {} not processing - skipping", transactionId);
                return;
            }

            // generate 6 digit otp
            String otp = String.format("%06d",(Math.random()*900000)+100000);

            // store otp in redis - expires 5 min
            String otpKey = "verification:otp"+transactionId;
            redisTemplate.opsForValue().set(otpKey,otp, OTP_EXPIRY_MINUTES, TimeUnit.MINUTES);

            //update status
            transaction.setStatus(TransactionStatus.PENDING_VERIFICATION);
            transactionRepository.save(transaction);

            log.info("OTP generated for transaction {} expires in {} mins", transactionId, OTP_EXPIRY_MINUTES);

            // notify user


        } catch (Exception e) {

        }

    }
}
