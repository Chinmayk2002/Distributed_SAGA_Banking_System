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
            Object amount = payload.get("amount");

            log.info("Sending OTP notification - account: {}, transactionId: {}, amount: {}, reason: {}, otp: {}",
                    accountNumber, transactionId, amount, reason, otp);

            sendAlert(accountNumber,
                    "TRANSACTION VERIFICATION REQUIRED",
                    String.format("Suspicious activity detected on your account. Reason: %s. A transaction of %s is pending verification. Your OTP is %s, valid for 5 minutes. If this wasn't you, ignore this message.",
                            reason, amount, otp));
        } catch (Exception e) {
            log.error("Error handling OTP generated event: {}", e.getMessage());
        }

    }

    @KafkaListener(topics = "transaction.completed")
    public void consumeTransactionCompleted(@Payload Map<String,Object> payload){
        try {
            String transactionId = (String) payload.get("transactionId");
            String senderAccountNumber = (String) payload.get("senderAccountNumber");
            String receiverAccountNumber = (String) payload.get("receiverAccountNumber");
            Object amount = payload.get("amount");
            String description = (String) payload.get("description");

            log.info("Transaction completed notification - transactionId: {}, sender: {}, receiver: {}, amount: {}",
                    transactionId, senderAccountNumber, receiverAccountNumber, amount);

            sendAlert(senderAccountNumber,
                    "TRANSACTION DEBIT ALERT",
                    String.format("Your transfer of %s to account %s is completed. Transaction ID: %s. Description: %s",
                            amount, receiverAccountNumber, transactionId, description));

            sendAlert(receiverAccountNumber,
                    "TRANSACTION CREDIT ALERT",
                    String.format("Your account has been credited with %s from account %s. Transaction ID: %s. Description: %s",
                            amount, senderAccountNumber, transactionId, description));
        } catch (Exception e) {
            log.error("Error handling transaction completed event: {}", e.getMessage());
        }
    }

    @KafkaListener(topics = "fraud.detected")
    public void consumeFraudDetected(@Payload Map<String,Object> payload){
        try {
            String transactionId = (String) payload.get("transactionId");
            String accountNumber = (String) payload.get("accountNumber");
            Object amount = payload.get("amount");
            String reason = (String) payload.get("reason");
            String status = (String) payload.get("status");

            log.warn("Fraud detected notification - account: {}, transactionId: {}, amount: {}, reason: {}, status: {}",
                    accountNumber, transactionId, amount, reason, status);

            sendAlert(accountNumber,
                    "SECURITY ALERT: ACCOUNT BLOCKED",
                    String.format("Fraudulent activity was detected on your account. Transaction ID: %s, Amount: %s, Reason: %s, Status: %s. Your account has been blocked for security and the amount has been refunded.",
                            transactionId, amount, reason, status));
        } catch (Exception e) {
            log.error("Error handling fraud detected event: {}", e.getMessage());
        }
    }

    @KafkaListener(topics = "transaction.refunded")
    public void consumeTransactionRefunded(@Payload Map<String,Object> payload){
        try {
            String transactionId = (String) payload.get("transactionId");
            String accountNumber = (String) payload.get("accountNumber");
            Object amount = payload.get("amount");
            String reason = (String) payload.get("reason");
            String status = (String) payload.get("status");

            log.info("Transaction refunded notification - account: {}, transactionId: {}, amount: {}, reason: {}, status: {}",
                    accountNumber, transactionId, amount, reason, status);

            sendAlert(accountNumber,
                    "TRANSACTION REFUNDED",
                    String.format("Your transaction has been refunded. Transaction ID: %s, Amount: %s, Reason: %s, Status: %s.",
                            transactionId, amount, reason, status));
        } catch (Exception e) {
            log.error("Error handling transaction refunded event: {}", e.getMessage());
        }
    }

    @KafkaListener(topics = "payment.completed")
    public void consumePaymentCompleted(@Payload Map<String,Object> payload){
        try {
            String paymentId = (String) payload.get("paymentId");
            String razorpayOrderId = (String) payload.get("razorpayOrderId");
            String razorpayPaymentId = (String) payload.get("razorpayPaymentId");
            String accountNumber = (String) payload.get("accountNumber");
            Object amount = payload.get("amount");
            String currency = (String) payload.get("currency");
            String status = (String) payload.get("status");

            log.info("Payment completed notification - account: {}, paymentId: {}, orderId: {}, razorpayPaymentId: {}, amount: {} {}, status: {}",
                    accountNumber, paymentId, razorpayOrderId, razorpayPaymentId, amount, currency, status);

            sendAlert(accountNumber,
                    "PAYMENT SUCCESSFUL",
                    String.format("Your payment of %s %s has been completed. Payment ID: %s, Order ID: %s, Status: %s.",
                            amount, currency, paymentId, razorpayOrderId, status));
        } catch (Exception e) {
            log.error("Error handling payment completed event: {}", e.getMessage());
        }
    }

    @KafkaListener(topics = "payment.failed")
    public void consumePaymentFailed(@Payload Map<String,Object> payload){
        try {
            String paymentId = (String) payload.get("paymentId");
            String razorpayOrderId = (String) payload.get("razorpayOrderId");
            String razorpayPaymentId = (String) payload.get("razorpayPaymentId");
            String accountNumber = (String) payload.get("accountNumber");
            Object amount = payload.get("amount");
            String currency = (String) payload.get("currency");
            String reason = (String) payload.get("reason");
            String status = (String) payload.get("status");

            log.warn("Payment failed notification - account: {}, paymentId: {}, orderId: {}, razorpayPaymentId: {}, amount: {} {}, reason: {}, status: {}",
                    accountNumber, paymentId, razorpayOrderId, razorpayPaymentId, amount, currency, reason, status);

            sendAlert(accountNumber,
                    "PAYMENT FAILED",
                    String.format("Your payment of %s %s has failed. Payment ID: %s, Order ID: %s, Reason: %s, Status: %s.",
                            amount, currency, paymentId, razorpayOrderId, reason, status));
        } catch (Exception e) {
            log.error("Error handling payment failed event: {}", e.getMessage());
        }
    }

    private void sendAlert(String accountNumber,String subject, String message){
        log.info("==================================================");
        log.info("NOTIFICATION ALERT");
        log.info("Account : {}", accountNumber);
        log.info("Subject : {}", subject);
        log.info("Message : {}", message);
        log.info("==================================================");
    }

}
