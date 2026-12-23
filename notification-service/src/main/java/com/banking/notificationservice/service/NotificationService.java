package com.banking.notificationservice.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.stereotype.Service;

import java.util.Map;

@Service
@Slf4j
public class NotificationService {

    // user notified with otp
    @KafkaListener(topics = "transaction.otp.generated")
    public void consumeOTPGenerated(@Payload Map<String, Object> payload){

        try {
            String accountNumber = (String) payload.get("accountNumber");
            String transactionId = (String) payload.get("transactionId");
            String reason = (String) payload.get("reason");
            String otp = (String) payload.get("otp");
            Object ammount = payload.get("ammount");

            log.info("Sending OTP notification - account: {}, transactionId: {}, ammount: {}, reason: {}, otp: {}",
                    accountNumber, transactionId, ammount, reason, otp);

            sendAlert(accountNumber,"TRANSACTION VERIFICATION REQUIRED", String.format("suspicious activity detected on your account "+"reason %s "+ "a transaction of %s is pending verification "+"your otp is %s valid for 5 minuts "+"If this wasn't you then ignore this message"));
        } catch (Exception e) {
            log.error("Error handling OTP generated event: {}", e.getMessage());
        }

    }

    private void sendAlert(String accountNumber,String subject, String message){

    }

}
