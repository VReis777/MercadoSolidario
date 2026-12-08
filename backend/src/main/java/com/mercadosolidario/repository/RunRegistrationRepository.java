package com.mercadosolidario.repository;

import com.mercadosolidario.model.RunRegistration;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

public interface RunRegistrationRepository extends JpaRepository<RunRegistration, Long> {

    @Query("SELECT COUNT(r) FROM RunRegistration r WHERE r.modality = :modality AND r.status <> 'CANCELADA'")
    long countActiveByModality(String modality);

    @Query("SELECT COUNT(r) FROM RunRegistration r WHERE r.status <> 'CANCELADA'")
    long countActive();

    @Query("SELECT COALESCE(SUM(r.amount), 0) FROM RunRegistration r WHERE r.status = 'PAGA'")
    BigDecimal sumPaidInscriptionAmount();

    @Query("SELECT COALESCE(SUM(r.netAmount), 0) FROM RunRegistration r WHERE r.status = 'PAGA'")
    BigDecimal sumPaidNetAmount();

    @Query("SELECT COALESCE(SUM(r.extraDonation), 0) FROM RunRegistration r WHERE r.status = 'PAGA'")
    BigDecimal sumPaidExtraDonation();

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM RunRegistration r WHERE r.id = :id")
    Optional<RunRegistration> findByIdForUpdate(Long id);

    Optional<RunRegistration> findByPaymentRef(String paymentRef);

    Optional<RunRegistration> findByCheckinCode(String checkinCode);

    List<RunRegistration> findAllByOrderByCreatedAtDesc();

    List<RunRegistration> findAllByEmailIgnoreCaseOrderByIdAsc(String email);

    List<RunRegistration> findByStatusNot(String status);

    List<RunRegistration> findByStatus(String status);
}
