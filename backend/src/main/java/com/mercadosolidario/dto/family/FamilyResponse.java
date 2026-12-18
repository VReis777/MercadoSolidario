package com.mercadosolidario.dto.family;

import com.mercadosolidario.model.enums.FamilyOrigin;
import com.mercadosolidario.model.enums.FamilyStatus;
import com.mercadosolidario.model.enums.RequestReason;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class FamilyResponse {

    private Long id;
    private String responsibleName;
    private String cpf;
    private String spouseName;
    private String phone;
    private String email;
    private String address;
    private Integer dependents;
    private Integer householdSize;
    private BigDecimal totalIncome;
    private Boolean paysRent;
    private BigDecimal rentValue;
    private Integer disabledCount;
    private RequestReason requestReason;
    private FamilyOrigin origin;
    private String referrerName;
    private String observations;
    private Boolean hasChildren;
    private String childrenAges;
    private Boolean hasElderly;
    private String elderlyAges;
    private Boolean receivesBenefit;
    private String benefitDetails;
    private Boolean documentsConsent;
    private String registrationChannel;
    private String referralCoordinator;
    private String benefitCode;
    private LocalDateTime benefitCodeSentAt;
    private LocalDateTime benefitCheckedInAt;
    private Boolean benefitEarlySlot;
    private String benefitSlotTime;
    private LocalDateTime benefitConfirmedAt;
    private LocalDateTime benefitDeliveredAt;
    private Boolean waivesBenefit;
    private String waivesBenefitNote;
    private LocalDateTime waivesBenefitAt;
    private java.math.BigDecimal priorityAdjustment;
    private String priorityAdjustmentNote;
    private Boolean previousBeneficiary;
    private String previousBeneficiaryYears;
    private String previousBeneficiaryNotes;
    private FamilyStatus status;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private List<FamilyMemberResponse> members;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class FamilyMemberResponse {
        private Long id;
        private String name;
        private String cpf;
        private java.time.LocalDate birthDate;
        private String relationship;
        private String observations;
        private LocalDateTime createdAt;
        private LocalDateTime updatedAt;
    }
}
