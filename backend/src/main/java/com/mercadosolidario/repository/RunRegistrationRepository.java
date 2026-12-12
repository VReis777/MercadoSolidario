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

    /**
     * Parte do líquido referente apenas à inscrição (sem a doação extra/upsell),
     * rateada proporcionalmente sobre o valor total pago.
     */
    default BigDecimal sumPaidInscriptionNetAmount() {
        return findByStatus("PAGA").stream()
            .map(r -> {
                BigDecimal amount = r.getAmount() == null ? BigDecimal.ZERO : r.getAmount();
                BigDecimal extra = r.getExtraDonation() == null ? BigDecimal.ZERO : r.getExtraDonation();
                BigDecimal surcharge = "CARTAO".equals(r.getPaymentMethod())
                    && !Boolean.TRUE.equals(r.getLegacy()) ? RunRegistration.CARD_SURCHARGE : BigDecimal.ZERO;
                BigDecimal due = amount.add(extra).add(surcharge);
                BigDecimal base = amount.add(surcharge);
                if (due.signum() <= 0 || base.signum() <= 0) {
                    return BigDecimal.ZERO;
                }
                BigDecimal net = r.getNetAmount() != null ? r.getNetAmount() : due;
                return net.multiply(base).divide(due, 2, java.math.RoundingMode.HALF_UP);
            })
            .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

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

    /** IDs dos pagantes na ordem do número de peito: inscrições antigas primeiro, depois as 1000+. */
    @Query("SELECT r.id FROM RunRegistration r WHERE r.status = 'PAGA' ORDER BY CASE WHEN r.id < 1000 THEN 0 ELSE 1 END, r.id")
    List<Long> findPaidIdsInBibOrder();

    @Query("SELECT COUNT(r) FROM RunRegistration r WHERE r.status = 'PAGA' AND r.kitDeliveredAt IS NULL")
    long countPaidPendingKit();
}
