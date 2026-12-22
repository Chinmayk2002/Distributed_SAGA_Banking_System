package com.banking.transactionservice.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class TransferRequest {

    @NotBlank(message = "required")
    private String senderAccountNumber;

    @NotBlank(message = "required")
    private String reciverAccountNumber;

    @NotNull(message = "required")
    @Positive
    private BigDecimal ammount;

    private String description;

}
