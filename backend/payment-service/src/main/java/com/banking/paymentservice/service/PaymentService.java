package com.banking.paymentservice.service;

import com.banking.paymentservice.dto.CreatePaymentRequest;
import com.banking.paymentservice.dto.PaymentOrderResponse;
import com.banking.paymentservice.entity.Payment;
import com.banking.paymentservice.entity.PaymentStatus;
import com.banking.paymentservice.repository.PaymentRepository;
import com.razorpay.Order;
import com.razorpay.RazorpayClient;
import com.razorpay.RazorpayException;
import com.razorpay.Utils;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.json.JSONObject;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

@Service
@Slf4j
@RequiredArgsConstructor
public class PaymentService {

    private final PaymentRepository paymentRepository;

    private final KafkaTemplate<String, Object> kafkaTemplate;

    @Value("${razorpay.key.id}")
    private String razorpayKeyId;

    @Value("${razorpay.key.secret}")
    private String razorpayKeySecret;

    @Value("${razorpay.webhook.secret:}")
    private String razorpayWebhookSecret;

    @Value("${razorpay.mock.enabled:false}")
    private boolean razorpayMockEnabled;

    private static final String DEFAULT_CURRENCY = "INR";

    private static final String PAYMENT_COMPLETED_TOPIC = "payment.completed";

    private static final String PAYMENT_FAILED_TOPIC = "payment.failed";

    // create razorpay payment order
    // create order in razorpay - save payment rec in db - return ord details to frontend - frontend show razorpay checkout page - user pays - razorpay calls webhook
    public PaymentOrderResponse createPaymentOrder(CreatePaymentRequest request) {
        log.info("Creating Razorpay payment order for account {} amount {} {}",
                request.getAccountNumber(), request.getAmount(), DEFAULT_CURRENCY);

        try {
            String razorpayOrderId;
            if (razorpayMockEnabled) {
                razorpayOrderId = "order_mock_" + UUID.randomUUID().toString().replace("-", "").substring(0, 14);
                log.info("Razorpay mock mode enabled - generated mock orderId {}", razorpayOrderId);
            } else {
                RazorpayClient razorpayClient = new RazorpayClient(razorpayKeyId, razorpayKeySecret);

                // Razorpay expects the amount in the smallest currency unit (paise for INR)
                long amountInPaise = request.getAmount()
                        .multiply(BigDecimal.valueOf(100))
                        .longValueExact();

                String receipt = "rcpt_" + System.currentTimeMillis() + UUID.randomUUID().toString().replace("-", "").substring(0, 10);

                JSONObject orderRequest = new JSONObject();
                orderRequest.put("amount", amountInPaise);
                orderRequest.put("currency", DEFAULT_CURRENCY);
                orderRequest.put("receipt", receipt);

                Order razorpayOrder = razorpayClient.orders.create(orderRequest);
                razorpayOrderId = razorpayOrder.get("id");
            }

            Payment payment = Payment.builder()
                    .razorpayOrderId(razorpayOrderId)
                    .accountNumber(request.getAccountNumber())
                    .amount(request.getAmount())
                    .currency(DEFAULT_CURRENCY)
                    .status(PaymentStatus.CREATED)
                    .description(request.getDescription())
                    .build();

            Payment savedPayment = paymentRepository.save(payment);
            log.info("Payment order saved with id {} razorpayOrderId {}",
                    savedPayment.getId(), savedPayment.getRazorpayOrderId());

            return mapToResponse(savedPayment);
        } catch (RazorpayException e) {
            log.error("Failed to create Razorpay order for account {}: {}",
                    request.getAccountNumber(), e.getMessage());
            throw new RuntimeException("Failed to create Razorpay order: " + e.getMessage(), e);
        }
    }

    public boolean verifyWebhookSignature(String rawPayload, String signature) {
        if (razorpayWebhookSecret == null || razorpayWebhookSecret.isBlank()) {
            log.warn("razorpay.webhook.secret is not configured - skipping webhook signature verification");
            return true;
        }
        if (signature == null || signature.isBlank()) {
            log.warn("Missing X-Razorpay-Signature header");
            return false;
        }
        try {
            return Utils.verifyWebhookSignature(rawPayload, signature, razorpayWebhookSecret);
        } catch (RazorpayException e) {
            log.error("Webhook signature verification failed: {}", e.getMessage());
            return false;
        }
    }

    public void handleWebhook(Map<String, Object> payload) {
        log.info("Received Razorpay webhook: {}", payload.get("event"));

        String event = (String) payload.get("event");

        if ("payment.captured".equals(event)) {
            handlePaymentSuccess(payload);
        } else if ("payment.failed".equals(event)) {
            handlePaymentFailure(payload);
        }
    }

    private void handlePaymentSuccess(Map<String, Object> payload) {
        try {
            Map<String, Object> paymentEntity = extractPaymentEntity(payload);
            if (paymentEntity == null) {
                return;
            }

            String razorpayOrderId = (String) paymentEntity.get("order_id");
            String razorpayPaymentId = (String) paymentEntity.get("id");

            Payment payment = paymentRepository.findByRazorpayOrderId(razorpayOrderId)
                    .orElseThrow(() -> new RuntimeException("Payment not found for orderId: " + razorpayOrderId));

            if (payment.getStatus() == PaymentStatus.COMPLETED) {
                log.warn("Payment {} already COMPLETED - skipping duplicate webhook", payment.getId());
                return;
            }

            payment.setRazorpayPaymentId(razorpayPaymentId);
            payment.setStatus(PaymentStatus.COMPLETED);
            paymentRepository.save(payment);

            Map<String, Object> completedEvent = new HashMap<>();
            completedEvent.put("paymentId", payment.getId());
            completedEvent.put("razorpayOrderId", payment.getRazorpayOrderId());
            completedEvent.put("razorpayPaymentId", razorpayPaymentId);
            completedEvent.put("accountNumber", payment.getAccountNumber());
            completedEvent.put("amount", payment.getAmount());
            completedEvent.put("currency", payment.getCurrency());
            completedEvent.put("status", PaymentStatus.COMPLETED.name());

            kafkaTemplate.send(PAYMENT_COMPLETED_TOPIC, payment.getId(), completedEvent);
            log.info("Payment {} marked COMPLETED and published to {}", payment.getId(), PAYMENT_COMPLETED_TOPIC);
        } catch (Exception e) {
            log.error("Error handling payment success webhook: {}", e.getMessage());
        }
    }

    private void handlePaymentFailure(Map<String, Object> payload) {
        try {
            Map<String, Object> paymentEntity = extractPaymentEntity(payload);
            if (paymentEntity == null) {
                return;
            }

            String razorpayOrderId = (String) paymentEntity.get("order_id");
            String razorpayPaymentId = (String) paymentEntity.get("id");
            String failureReason = paymentEntity.get("error_description") != null
                    ? paymentEntity.get("error_description").toString()
                    : "Payment failed";

            Payment payment = paymentRepository.findByRazorpayOrderId(razorpayOrderId)
                    .orElseThrow(() -> new RuntimeException("Payment not found for orderId: " + razorpayOrderId));

            if (payment.getStatus() == PaymentStatus.FAILED || payment.getStatus() == PaymentStatus.COMPLETED) {
                log.warn("Payment {} already in terminal status {} - skipping webhook",
                        payment.getId(), payment.getStatus());
                return;
            }

            payment.setRazorpayPaymentId(razorpayPaymentId);
            payment.setStatus(PaymentStatus.FAILED);
            payment.setFailureReason(failureReason);
            paymentRepository.save(payment);

            Map<String, Object> failedEvent = new HashMap<>();
            failedEvent.put("paymentId", payment.getId());
            failedEvent.put("razorpayOrderId", payment.getRazorpayOrderId());
            failedEvent.put("razorpayPaymentId", razorpayPaymentId);
            failedEvent.put("accountNumber", payment.getAccountNumber());
            failedEvent.put("amount", payment.getAmount());
            failedEvent.put("currency", payment.getCurrency());
            failedEvent.put("reason", failureReason);
            failedEvent.put("status", PaymentStatus.FAILED.name());

            kafkaTemplate.send(PAYMENT_FAILED_TOPIC, payment.getId(), failedEvent);
            log.info("Payment {} marked FAILED and published to {}", payment.getId(), PAYMENT_FAILED_TOPIC);
        } catch (Exception e) {
            log.error("Error handling payment failure webhook: {}", e.getMessage());
        }
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> extractPaymentEntity(Map<String, Object> payload) {
        Map<String, Object> payloadData = (Map<String, Object>) payload.get("payload");
        if (payloadData == null) {
            log.warn("Webhook payload missing 'payload' object");
            return null;
        }

        Map<String, Object> paymentWrapper = (Map<String, Object>) payloadData.get("payment");
        if (paymentWrapper == null) {
            log.warn("Webhook payload missing 'payment' object");
            return null;
        }

        Map<String, Object> paymentEntity = (Map<String, Object>) paymentWrapper.get("entity");
        if (paymentEntity == null) {
            log.warn("Webhook payload missing 'payment.entity' object");
            return null;
        }

        return paymentEntity;
    }

    private PaymentOrderResponse mapToResponse(Payment payment) {
        return new PaymentOrderResponse(
                payment.getId(),
                payment.getRazorpayOrderId(),
                razorpayKeyId,
                payment.getAccountNumber(),
                payment.getAmount(),
                payment.getCurrency(),
                payment.getStatus()
        );
    }
}
