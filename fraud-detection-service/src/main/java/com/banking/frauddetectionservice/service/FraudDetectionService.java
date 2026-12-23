package com.banking.frauddetectionservice.service;

import com.banking.frauddetectionservice.client.AccountServiceClient;
import com.banking.frauddetectionservice.model.FraudCheckResult;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;

@Slf4j
@Service
@RequiredArgsConstructor
public class FraudDetectionService {

    private final AccountServiceClient accountServiceClient;

    private final KafkaTemplate<String,Object> kafkaTemplate;

    private final RedisTemplate<String,String> redisTemplate;

    private static final String VERIFICATION_REQUIRED_TOPIC="verification.required";

    private static final String FRAUD_CHECK_CLEAN_RESULT_TOPIC ="fraud.check.clean";

    @Value("${fraud.max-transactions.per-minute}")
    private int maxTransactionsPerMinute;

    @Value("${fraud.suspicious-ammount.multiplier}")
    private double suspicicousAmmountMultiplier;

    @Value("${fraud.max-balance.percentage}")
    private double maxBalancePercentage;

    public void checkTransaction(Map<String,Object> payload){
        String transactionId = (String) payload.get("transactionId");
        String accountNumber = (String) payload.get("senaderAccountNumber");
        BigDecimal ammount = new BigDecimal( payload.get("ammount").toString());

//        fetch real balance from account service
        BigDecimal senderBalance = accountServiceClient.getBalance(accountNumber);

        log.info("Checking Transaction {} account {} ammount {} balance {}", transactionId,accountNumber,ammount, senderBalance);

        // perform fraud checks

        FraudCheckResult result = performFraudChecks(accountNumber,ammount,senderBalance);

        if(result.isFraud()){
            log.info("Suspicious activity detected in account {} "+
                    "reason: {} - requesting OPT verification",
                    accountNumber,result.getReason());

            Map<String,Object> verificationEvent =  new HashMap<>();
            verificationEvent.put("transactionId",transactionId);
            verificationEvent.put("accountNumber", accountNumber);
            verificationEvent.put("ammount", ammount);
            verificationEvent.put("reason", result.getReason());
            verificationEvent.put("status", "PENDING_VERIFICATION");

            kafkaTemplate.send(VERIFICATION_REQUIRED_TOPIC,transactionId,verificationEvent);

        }else {
            // clean transaction
            log.info("Transaction clean");

            Map<String,Object> transactionCleanEvent =  new HashMap<>();
            transactionCleanEvent.put("transactionId",transactionId);
            transactionCleanEvent.put("isFraud", false);
            transactionCleanEvent.put("reason", null);

            kafkaTemplate.send(FRAUD_CHECK_CLEAN_RESULT_TOPIC, transactionId,transactionCleanEvent);

        }

    }

    private FraudCheckResult performFraudChecks(String accountNumber,
                                                BigDecimal ammount,
                                                BigDecimal senderBalance){
        // velocity check - more than 5 transactions under 1 min is suspicious
        if(isVelocityExceeded(accountNumber)){
            return new FraudCheckResult(true,"Too many transactions in 60 second");
        }

        // transaction is 5x his average transactions ammmount

        if (isAmmountSuspicious(accountNumber,ammount)){
            return new FraudCheckResult(true, "Unusual transaction ammouunt: exceeds 3x your average");
        }

        // balance check - transaction is 90% of users balance;

        if(senderBalance.compareTo(BigDecimal.ZERO)>0 && isBalanceCheckFailed(senderBalance,ammount)){
            return new FraudCheckResult(true, "Transaction exceeds 90% of account balance");
        }

        return new FraudCheckResult(false, null);
    }

    private boolean isVelocityExceeded(String accountNumber){
        String key = "fraud:velocity"+accountNumber;
        Long count = redisTemplate.opsForValue().increment(key);
        if (count!=null && count ==1){
            redisTemplate.expire(key,60, TimeUnit.SECONDS);
        }

        log.info("Velocity Check - account: {} count: {}/{}",accountNumber,count,maxTransactionsPerMinute);

        return count != null && count > maxTransactionsPerMinute;
    }

    private boolean isAmmountSuspicious(String accountNumber, BigDecimal ammount){
        String avgKey = "fraud:avg_ammount"+accountNumber;
        String avgStr = redisTemplate.opsForValue().get(avgKey);

        if(avgStr==null){
            redisTemplate.opsForValue().set(avgKey,ammount.toString());
            return false;
        }

        BigDecimal avgAmmount = new BigDecimal(avgStr);
        BigDecimal threshold =  avgAmmount.multiply(BigDecimal.valueOf(suspicicousAmmountMultiplier));

        // update running avg

        BigDecimal newAvg = avgAmmount.add(ammount).divide(BigDecimal.valueOf(2),2, RoundingMode.HALF_UP);

        redisTemplate.opsForValue().set(avgKey,newAvg.toString());

        log.info("Ammount check - ammount {} threshold {} suspicious {}",ammount,threshold,ammount.compareTo(threshold)>0);

        return ammount.compareTo(threshold)>0;
    }

    private boolean isBalanceCheckFailed(BigDecimal senderBalance, BigDecimal ammount){
        BigDecimal maxAllowed = senderBalance.multiply(BigDecimal.valueOf(maxBalancePercentage));

        log.info("Balance check ammount {} maxallowed {} suspicious {}", ammount, maxAllowed, ammount.compareTo(maxAllowed)>0);

        return  ammount.compareTo(maxAllowed)>0;
    }
}
