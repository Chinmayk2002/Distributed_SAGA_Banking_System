package com.banking.accountservice.service;

import com.banking.accountservice.dto.AccountResponse;
import com.banking.accountservice.dto.CreateAccountRequest;
import com.banking.accountservice.entity.Account;
import com.banking.accountservice.entity.AccountStatus;
import com.banking.accountservice.entity.AccountType;
import com.banking.accountservice.entity.ProcessedEvent;
import com.banking.accountservice.repository.AccountRepository;
import com.banking.accountservice.repository.ProcessedEventRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.security.SecureRandom;

@Service
@Slf4j
@RequiredArgsConstructor
public class AccountService {
    private final AccountRepository accountRepository;
    private final ProcessedEventRepository processedEventRepository;
    private static SecureRandom secureRandom = new SecureRandom();

    public AccountResponse createAccount(CreateAccountRequest request){
        log.info("Creating account for: {}", request.getEmail());

        if(accountRepository.existsByEmail(request.getEmail())){
            throw new RuntimeException(("Account Already Exists For this Email"));
        }

        Account account = new Account();
        account.setEmail(request.getEmail());
        account.setAccountHolderName(request.getAccountHolderName());
        account.setPhone(request.getPhone());
        account.setAccountType(request.getAccountType());
        account.setStatus(AccountStatus.ACTIVE);
        account.setBalance(request.getInitialBalance());
        account.setAccountNumber(generateAccountNumber());
        account.setDailyTransactionLimit(
                request.getAccountType()== AccountType.SAVINGS
                        ? new BigDecimal("100000")
                        :new BigDecimal("500000"));

        Account savedAccount = accountRepository.save(account);
        log.info("Account created: {}", savedAccount.getAccountNumber());

        return mapToResponse(savedAccount);
    }

    // deduct amount called by transaction service
    public void deductBalance(String accountNumber, BigDecimal amount){
        log.info("Deducting Balance {} from : {}", amount, accountNumber);
        Account account = accountRepository.findByAccountNumber(accountNumber)
                .orElseThrow(()->new RuntimeException("Account not found"));

        if(account.getStatus()!=AccountStatus.ACTIVE){
            throw new RuntimeException("Account not active "+accountNumber);
        }

        if(account.getBalance().compareTo(amount)<0){
            throw new RuntimeException("Insufficient Balance for "+accountNumber);
        }

        account.setBalance(account.getBalance().subtract(amount));
        accountRepository.save(account);
        log.info("Balance updated. New Balance: {}", account.getBalance());
    }

//    called by transactional service via kafka
    public void creditBalance(String accountNumber, BigDecimal amount){
        log.info("Crediting Balance {} to : {}", amount, accountNumber);
        Account account = accountRepository.findByAccountNumber(accountNumber)
                .orElseThrow(()->new RuntimeException("Account not found"));

        if(account.getStatus()!=AccountStatus.ACTIVE){
            throw new RuntimeException("Account not active "+accountNumber);
        }


        account.setBalance(account.getBalance().add(amount));
        accountRepository.save(account);
        log.info("Balance updated. New Balance: {}", account.getBalance());
    }



    public BigDecimal getBalance(String accountNumber){
        Account account = accountRepository.findByAccountNumber(accountNumber)
                .orElseThrow(()-> new RuntimeException("Account not found"));

        return account.getBalance();
    }

    // block acc called by fraud detection service via kafka
    public void blockAccount(String accountNumber){
            log.info("Blocking Account: {}",accountNumber);
            Account account = accountRepository.findByAccountNumber(accountNumber)
                            .orElseThrow(()-> new RuntimeException("Account not found"));
            account.setStatus(AccountStatus.BLOCKED);
            accountRepository.save(account);
            log.info("Account Blocked: {}",accountNumber);
    }

    @Transactional
    public boolean processTransactionCompleted(String transactionId, String receiverAccountNumber, BigDecimal amount) {
        String eventKey = "transaction.completed:" + transactionId;
        if (processedEventRepository.existsById(eventKey)) {
            log.warn("Duplicate transaction.completed event skipped for transaction {}", transactionId);
            return false;
        }
        processedEventRepository.saveAndFlush(ProcessedEvent.builder()
                .eventKey(eventKey)
                .topic("transaction.completed")
                .build());
        creditBalance(receiverAccountNumber, amount);
        return true;
    }

    @Transactional
    public boolean processFraudDetected(String transactionId, String accountNumber) {
        String eventKey = "fraud.detected:" + transactionId;
        if (processedEventRepository.existsById(eventKey)) {
            log.warn("Duplicate fraud.detected event skipped for transaction {}", transactionId);
            return false;
        }
        processedEventRepository.saveAndFlush(ProcessedEvent.builder()
                .eventKey(eventKey)
                .topic("fraud.detected")
                .build());
        blockAccount(accountNumber);
        return true;
    }

    public AccountResponse getAccount(String accountNumber){
        Account account = accountRepository.findByAccountNumber(accountNumber)
                .orElseThrow(()->new RuntimeException("Account Not Found"));

        return mapToResponse(account);
    }

    private AccountResponse mapToResponse(Account account){
        AccountResponse accountResponse = new AccountResponse();
        accountResponse.setId(account.getId());
        accountResponse.setAccountNumber(account.getAccountNumber());
        accountResponse.setAccountHolderName(account.getAccountHolderName());
        accountResponse.setEmail(account.getEmail());
        accountResponse.setPhone(account.getPhone());
        accountResponse.setAccountType(account.getAccountType());
        accountResponse.setStatus(account.getStatus());
        accountResponse.setBalance(account.getBalance());
        accountResponse.setDailyTransactionLimit(account.getDailyTransactionLimit());
        accountResponse.setCreatedAt(account.getCreatedAt());
        return accountResponse;
    }

    // generate unique 12 digit account number
    private String generateAccountNumber(){
        String accountNumber;

        do{
            long number = secureRandom.nextLong(1_000_000_000_000L);
            accountNumber = String.format("%012d", number);
        }while(accountRepository.existsByAccountNumber(accountNumber));

        return  accountNumber;
    }
}
