package com.banking.transactionservice.service;

import com.banking.transactionservice.client.AccountServiceClient;
import com.banking.transactionservice.dto.TransactionResponse;
import com.banking.transactionservice.dto.TransferRequest;
import com.banking.transactionservice.entity.Transaction;
import com.banking.transactionservice.entity.TransactionStatus;
import com.banking.transactionservice.entity.TransactionType;
import com.banking.transactionservice.event.TransactionCompletedEvent;
import com.banking.transactionservice.event.TransactionInitiatedEvent;
import com.banking.transactionservice.repository.TransactionRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;

@Service
@Slf4j
@RequiredArgsConstructor
public class TransactionService {

    private final TransactionRepository transactionRepository;

    private final AccountServiceClient accountServiceClient;

    private final RedisTemplate<String,String> redisTemplate;

    private final OutboxService outboxService;

    private static final String AGGREGATE_TYPE = "TRANSACTION";

    private static final String TRANSACTION_INITIATED_TOPIC = "transaction.initiated";

    private static final String TRANSACTION_COMPLETED_TOPIC = "transaction.completed";

    private static final String TRANSACTION_REFUNDED_TOPIC = "transaction.refunded";

    private static final String TRANSACTION_OTP_GENERATED_TOPIC = "transaction.otp.generated";

    private static final String FRAUD_DETECTED_TOPIC = "fraud.detected";

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    static final long OTP_EXPIRY_MINUTES = 5;

    // saga step 1 initiate transfer - deduct from sender via feign(account service client) - save transaction as processing + outbox event atomically
    @Transactional
    public TransactionResponse transfer(TransferRequest transferRequest){
        log.info("saga start - transfer: {} -> {} amount:{}",
                transferRequest.getSenderAccountNumber(),
                transferRequest.getReceiverAccountNumber(),
                transferRequest.getAmount());


        // saga deduct from sender
        accountServiceClient.deductBalance(transferRequest.getSenderAccountNumber(), transferRequest.getAmount());

        // save transaction as processing
        Transaction transaction = new Transaction();
        transaction.setSenderAccountNumber(transferRequest.getSenderAccountNumber());
        transaction.setReceiverAccountNumber(transferRequest.getReceiverAccountNumber());
        transaction.setAmount(transferRequest.getAmount());
        transaction.setType(TransactionType.TRANSFER);
        transaction.setStatus(TransactionStatus.PROCESSING);
        transaction.setDescription(transferRequest.getDescription());
        transaction.setReferenceNumber(UUID.randomUUID().toString());

        Transaction savedTransaction = transactionRepository.save(transaction);
        log.info("Transaction saved as PROCESSING with id: {}, ref: {}",
                savedTransaction.getId(), savedTransaction.getReferenceNumber());

        // enqueue for fraud check in the same DB transaction (transactional outbox)
        TransactionInitiatedEvent transactionInitiatedEvent = new TransactionInitiatedEvent(
                savedTransaction.getId(),
                savedTransaction.getSenderAccountNumber(),
                savedTransaction.getReceiverAccountNumber(),
                savedTransaction.getAmount(),
                savedTransaction.getDescription());

        outboxService.enqueue(
                AGGREGATE_TYPE,
                savedTransaction.getId(),
                "TRANSACTION_INITIATED",
                TRANSACTION_INITIATED_TOPIC,
                savedTransaction.getId(),
                transactionInitiatedEvent
        );

        log.info("Saga step 2 transaction initiated event queued in outbox {}", savedTransaction.getId());

        return mapToResponse(savedTransaction);
    }

    public TransactionResponse getTransaction(String transactionId) {
        Transaction transaction = transactionRepository.findById(transactionId)
                .orElseThrow(() -> new RuntimeException("Transaction not found: " + transactionId));

        return mapToResponse(transaction);
    }

    public List<TransactionResponse> getTransactionHistory(String accountNumber) {
        return transactionRepository
                .findBySenderAccountNumberOrderByCreatedAtDesc(accountNumber)
                .stream()
                .map(this::mapToResponse)
                .collect(Collectors.toList());
    }

    private TransactionResponse mapToResponse(Transaction transaction) {
        TransactionResponse response = new TransactionResponse();
        response.setId(transaction.getId());
        response.setSenderAccountNumber(transaction.getSenderAccountNumber());
        response.setReceiverAccountNumber(transaction.getReceiverAccountNumber());
        response.setAmount(transaction.getAmount());
        response.setType(transaction.getType());
        response.setStatus(transaction.getStatus());
        response.setDescription(transaction.getDescription());
        response.setFailureReason(transaction.getFailureReason());
        response.setReferenceNumber(transaction.getReferenceNumber());
        response.setCreatedAt(transaction.getCreatedAt());
        response.setCompletedAt(transaction.getCompletedAt());
        return response;
    }

    @Transactional
    public TransactionResponse verifyOTP(String transactionId,String otp){
        log.info("OTP verification for the transaction {}", transactionId);

        Transaction transaction = transactionRepository.findById(transactionId)
                .orElseThrow(()-> new RuntimeException("Transaction not found " + transactionId));

        String otpKey = "verification:otp:" + transactionId;
        String storedOTP = redisTemplate.opsForValue().get(otpKey);

        if(storedOTP==null){
            // otp expired
            log.warn("otp expired for transaction {} ", transactionId);
            compensateTransaction(transaction,"OTP expired - transaction cancelled and amount refunded");

            return mapToResponse(transaction);
        }

        if(!storedOTP.equals(otp)){
            // block account and refund
            log.warn("wrong OTP blocking account and refunding transaction {}", transactionId);
            redisTemplate.delete(otpKey);
            blockAccountAndCompensate(transaction,"Wrong OTP entered - transaction cancelled and account blocked for security");

            return mapToResponse(transaction);
        }

        // otp correct - complete transaction

        log.info("OTP verified, completing transaction {}", transactionId);
        redisTemplate.delete(otpKey);
        completeTransaction(transaction);
        return  mapToResponse(transaction);
    }

    private void compensateTransaction(Transaction transaction, String reason){
        log.warn("SAGA COMPENSATION - refunding {} amount {}", transaction.getSenderAccountNumber(), transaction.getAmount());

        // credit money back synchronously to sender via feign client
        accountServiceClient.creditBalance(transaction.getSenderAccountNumber(), transaction.getAmount());

        transaction.setStatus(TransactionStatus.FLAGGED);
        transaction.setFailureReason(reason + " - SAGA compensation executed amount refunded at " + LocalDateTime.now());

        transactionRepository.save(transaction);

        // enqueue refund event in the same DB transaction (transactional outbox)

        Map<String,Object> refundEvent = new HashMap<>();
        refundEvent.put("transactionId", transaction.getId());
        refundEvent.put("accountNumber", transaction.getSenderAccountNumber());
        refundEvent.put("amount", transaction.getAmount());
        refundEvent.put("reason", reason);
        refundEvent.put("status", transaction.getStatus().name());

        outboxService.enqueue(
                AGGREGATE_TYPE,
                transaction.getId(),
                "TRANSACTION_REFUNDED",
                TRANSACTION_REFUNDED_TOPIC,
                transaction.getId(),
                refundEvent
        );

        log.info("SAGA compensation completed - refund event queued in outbox for transaction {}", transaction.getId());
    }

    private void blockAccountAndCompensate(Transaction transaction, String reason){
        log.warn("SAGA COMPENSATION + FRAUD BLOCK - transaction {} account {}",
                transaction.getId(), transaction.getSenderAccountNumber());

        // refund first while the account is still ACTIVE (creditBalance rejects non-ACTIVE accounts)
        compensateTransaction(transaction, reason);

        // enqueue fraud.detected event in the same DB transaction - account-service will block the flagged account
        Map<String,Object> fraudEvent = new HashMap<>();
        fraudEvent.put("transactionId", transaction.getId());
        fraudEvent.put("accountNumber", transaction.getSenderAccountNumber());
        fraudEvent.put("amount", transaction.getAmount());
        fraudEvent.put("reason", reason);
        fraudEvent.put("status", transaction.getStatus().name());

        outboxService.enqueue(
                AGGREGATE_TYPE,
                transaction.getId(),
                "FRAUD_DETECTED",
                FRAUD_DETECTED_TOPIC,
                transaction.getSenderAccountNumber(),
                fraudEvent
        );

        log.info("Fraud detected event queued in outbox to block account {} for transaction {}",
                transaction.getSenderAccountNumber(), transaction.getId());
    }

    private void completeTransaction(Transaction transaction){
        log.info("SAGA COMPLETE - transaction {} sender {} -> receiver {} amount {}",
                transaction.getId(), transaction.getSenderAccountNumber(),
                transaction.getReceiverAccountNumber(), transaction.getAmount());

        transaction.setStatus(TransactionStatus.COMPLETED);
        transaction.setCompletedAt(LocalDateTime.now());
        transactionRepository.save(transaction);

        // enqueue transaction.completed event in the same DB transaction - account-service will credit receiver
        TransactionCompletedEvent transactionCompletedEvent = new TransactionCompletedEvent(
                transaction.getId(),
                transaction.getSenderAccountNumber(),
                transaction.getReceiverAccountNumber(),
                transaction.getAmount(),
                transaction.getDescription());

        outboxService.enqueue(
                AGGREGATE_TYPE,
                transaction.getId(),
                "TRANSACTION_COMPLETED",
                TRANSACTION_COMPLETED_TOPIC,
                transaction.getId(),
                transactionCompletedEvent
        );

        log.info("SAGA completed - transaction.completed event queued in outbox for transaction {}", transaction.getId());
    }

    @Transactional
    public void processCleanResult(String transactionId){

        Transaction transaction = transactionRepository.findById(transactionId).orElseThrow(()-> new RuntimeException("Transaction not found "+ transactionId));

        if(transaction.getStatus()!= TransactionStatus.PROCESSING){
            log.warn("Transaction {} not processing - skipping", transactionId);
            return;
        }

        completeTransaction(transaction);
    }

    @Transactional
    public void processVerificationRequired(String transactionId, String accountNumber, String reason, Object amount) {
        Transaction transaction = transactionRepository.findById(transactionId)
                .orElseThrow(() -> new RuntimeException("Transaction Not Found: " + transactionId));

        // idempotency guard
        if (transaction.getStatus() != TransactionStatus.PROCESSING) {
            log.warn("Transaction {} not processing - skipping", transactionId);
            return;
        }

        // generate 6 digit otp
        String otp = String.format("%06d", SECURE_RANDOM.nextInt(900000) + 100000);
        String otpKey = "verification:otp:" + transactionId;

        // update status & enqueue OTP notification in the same DB transaction
        transaction.setStatus(TransactionStatus.PENDING_VERIFICATION);
        transactionRepository.save(transaction);

        Map<String, Object> otpEvent = new HashMap<>();
        otpEvent.put("transactionId", transactionId);
        otpEvent.put("accountNumber", accountNumber);
        otpEvent.put("reason", reason);
        otpEvent.put("otp", otp);
        otpEvent.put("amount", amount);

        outboxService.enqueue(
                AGGREGATE_TYPE,
                transactionId,
                "TRANSACTION_OTP_GENERATED",
                TRANSACTION_OTP_GENERATED_TOPIC,
                transactionId,
                otpEvent
        );

        // store otp in redis - expires 5 min (best-effort cleanup if Redis write fails causes DB rollback)
        redisTemplate.opsForValue().set(otpKey, otp, OTP_EXPIRY_MINUTES, TimeUnit.MINUTES);

        log.info("OTP generated and event queued in outbox for transaction {} expires in {} mins",
                transactionId, OTP_EXPIRY_MINUTES);
    }



}
