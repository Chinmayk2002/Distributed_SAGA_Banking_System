package com.banking.transactionservice.entity;

// pending - processing - completed
//- pending verification (sus detected)
//-completed (verified)
//-flagged (SAGA refund) - block account for fraud
//-failed

public enum TransactionStatus {
    PENDING,
    PROCESSING,
    PENDING_VERIFICATION,
    COMPLETED,
    FAILED,
    FLAGGED;
}
