package com.mercadosolidario.model;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;

@Entity
@Table(name = "run_arrivals")
@Getter
@Setter
public class RunArrival {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "registration_id", nullable = false)
    private Long registrationId;

    @Column(name = "bib_number", nullable = false)
    private Integer bibNumber;

    // '3KM' | '7KM'
    @Column(name = "modality", nullable = false, length = 10)
    private String modality;

    // 'M' | 'F'
    @Column(name = "gender", length = 1)
    private String gender;

    @Column(name = "arrival_time", nullable = false)
    private LocalDateTime arrivalTime = LocalDateTime.now();

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt = LocalDateTime.now();
}
