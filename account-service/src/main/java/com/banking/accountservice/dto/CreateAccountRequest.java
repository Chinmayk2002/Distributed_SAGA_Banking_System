package com.banking.accountservice.dto;

import com.banking.accountservice.entity.AccountType;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class CreateAccountRequest {

    @NotBlank(message = "Account Holder Name Required")
    private String accountHolderName;

    @NotBlank(message = "Email Required")
    @Email(message = "Invalid Email Format")
    private String email;

    @NotBlank(message = "Phone number required")
    private String phone;

    @NotNull(message = "Account Type Required")
    private AccountType accountType;

    @NotNull(message = "Initial Deposit Required")
    @Positive(message = "Initial deposit must be positive")
    private BigDecimal initialBalance;
}
