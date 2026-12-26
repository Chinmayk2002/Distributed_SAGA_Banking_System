package com.banking.paymentservice.repository;

import com.banking.paymentservice.entity.OutboxEvent;
import com.banking.paymentservice.entity.OutboxStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDateTime;
import java.util.List;

public interface OutboxEventRepository extends JpaRepository<OutboxEvent, String> {

    List<OutboxEvent> findTop50ByStatusAndNextAttemptAtLessThanEqualOrderByCreatedAtAsc(
            OutboxStatus status,
            LocalDateTime now
    );

    List<OutboxEvent> findByAggregateIdOrderByCreatedAtAsc(String aggregateId);
}
