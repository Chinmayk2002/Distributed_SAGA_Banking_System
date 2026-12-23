package com.banking.accountservice.controller;

import com.banking.accountservice.dto.AccountResponse;
import com.banking.accountservice.dto.CreateAccountRequest;
import com.banking.accountservice.service.AccountService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;

@RestController
@RequestMapping("/api/v1/accounts")
@Slf4j
@RequiredArgsConstructor
public class AccountController {
    private final AccountService accountservice;

    @PostMapping
    public ResponseEntity<AccountResponse> createAccount(@Valid @RequestBody CreateAccountRequest createAccountRequest){

        return ResponseEntity.status(HttpStatus.CREATED).body(accountservice.createAccount(createAccountRequest));
    }

    @GetMapping("/{accountNumber}")
    public ResponseEntity<AccountResponse> getAccount(@PathVariable String accountNumber){

        return ResponseEntity.ok(accountservice.getAccount(accountNumber));
    }

    @GetMapping("/{accountNumber}/balance")
    public ResponseEntity<BigDecimal> getBalance(@PathVariable String accountNumber){

        return ResponseEntity.ok(accountservice.getBalance(accountNumber));
    }

    @PutMapping("/{accountNumber}/block")
    public ResponseEntity<String> blockAccount(@PathVariable String accountNumber){
        accountservice.blockAccount(accountNumber);
        return ResponseEntity.ok("Account Blocked Successfully");
    }

//    SAGA step 1 called by transfer service when transaction is initiated

    @PutMapping("/{accountNumber}/deduct")
    public ResponseEntity<String> deductBalance(@PathVariable String accountNumber, @RequestParam BigDecimal amount){
        accountservice.deductBalance(accountNumber, amount);

        return ResponseEntity.ok("Amount Deducted Successfully");
    }

//    SAGA step 4 compensating transaction endpoint called by transaction service in two scanarios - fraud detected-> refund sender Transaction completed -> credit reciveer

    @PutMapping("/{accountNumber}/credit")
    public ResponseEntity<String> creditBalance(@PathVariable String accountNumber, @RequestParam BigDecimal amount){
        accountservice.creditBalance(accountNumber, amount);

        return ResponseEntity.ok("Amount Credited Successfully");
    }



}
