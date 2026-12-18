package com.mercadosolidario.controller;

import com.mercadosolidario.dto.family.BenefitConfirmedRequest;
import com.mercadosolidario.dto.family.BenefitEarlySlotRequest;
import com.mercadosolidario.dto.family.BenefitSlotRequest;
import com.mercadosolidario.dto.family.BenefitWaiverRequest;
import com.mercadosolidario.dto.family.FamilyCreateRequest;
import com.mercadosolidario.dto.family.FamilyResponse;
import com.mercadosolidario.dto.family.FamilySearchRequest;
import com.mercadosolidario.dto.family.FamilyUpdateRequest;
import com.mercadosolidario.dto.distribution.DistributionResponse;
import com.mercadosolidario.model.enums.FamilyStatus;
import com.mercadosolidario.dto.benefit.BenefitDeliveryRequest;
import com.mercadosolidario.dto.benefit.BenefitDeliveryResponse;
import com.mercadosolidario.dto.benefit.BenefitQrDtos.BenefitQrResponse;
import com.mercadosolidario.dto.benefit.BenefitQrDtos.BenefitQrSendItem;
import com.mercadosolidario.dto.benefit.BenefitQrDtos.BenefitQrSendRequest;
import com.mercadosolidario.service.BenefitQrService;
import com.mercadosolidario.service.DistributionService;
import com.mercadosolidario.service.FamilyExportService;
import com.mercadosolidario.service.FamilyService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/families")
@RequiredArgsConstructor
public class FamilyController {

    private final FamilyService familyService;
    private final DistributionService distributionService;
    private final BenefitQrService benefitQrService;
    private final FamilyExportService familyExportService;

    @PostMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA')")
    public ResponseEntity<FamilyResponse> create(@Valid @RequestBody FamilyCreateRequest request) {
        FamilyResponse response = familyService.create(request);
        return ResponseEntity.ok(response);
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA', 'DIACONO')")
    public ResponseEntity<Page<FamilyResponse>> search(
            FamilySearchRequest request,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(defaultValue = "createdAt") String sortBy,
            @RequestParam(defaultValue = "desc") String sortDir) {

        Sort sort = sortDir.equalsIgnoreCase("desc") ? 
            Sort.by(sortBy).descending() : Sort.by(sortBy).ascending();
        Pageable pageable = PageRequest.of(page, size, sort);

        Page<FamilyResponse> response = familyService.search(request, pageable);
        return ResponseEntity.ok(response);
    }

    @GetMapping("/export")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA', 'DIACONO')")
    public ResponseEntity<byte[]> export() {
        byte[] data = familyExportService.exportWorkbook();
        return ResponseEntity.ok()
            .header("Content-Disposition", "attachment; filename=\"familias.xlsx\"")
            .header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
            .body(data);
    }

    @GetMapping("/export-contemplated")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA', 'DIACONO')")
    public ResponseEntity<byte[]> exportContemplated() {
        byte[] data = familyExportService.exportContemplatedWorkbook();
        return ResponseEntity.ok()
            .header("Content-Disposition", "attachment; filename=\"contempladas.xlsx\"")
            .header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
            .body(data);
    }

    @GetMapping("/referral-projects")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA', 'DIACONO')")
    public java.util.List<String> referralProjects() {
        return familyService.listProjectNames();
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA', 'DIACONO')")
    public ResponseEntity<FamilyResponse> findById(@PathVariable Long id) {
        FamilyResponse response = familyService.findById(id);
        return ResponseEntity.ok(response);
    }

    @GetMapping("/benefit-lookup/{code}")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA', 'DIACONO')")
    public ResponseEntity<FamilyResponse> benefitLookup(@PathVariable String code) {
        return ResponseEntity.ok(familyService.findByBenefitCode(code));
    }

    @PostMapping("/{id}/benefit-checkin")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA', 'DIACONO')")
    public ResponseEntity<FamilyResponse> benefitCheckin(@PathVariable Long id) {
        return ResponseEntity.ok(familyService.benefitCheckin(id));
    }

    @GetMapping("/contemplated")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA', 'DIACONO')")
    public ResponseEntity<java.util.List<FamilyResponse>> contemplated() {
        return ResponseEntity.ok(familyService.contemplated());
    }

    @PostMapping("/{id}/early-slot")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA')")
    public ResponseEntity<FamilyResponse> setEarlySlot(
            @PathVariable Long id, @Valid @RequestBody BenefitEarlySlotRequest request) {
        return ResponseEntity.ok(familyService.setBenefitEarlySlot(id, request.enabled()));
    }

    @PostMapping("/{id}/benefit-slot")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA', 'DIACONO')")
    public ResponseEntity<FamilyResponse> setBenefitSlot(
            @PathVariable Long id, @Valid @RequestBody BenefitSlotRequest request) {
        return ResponseEntity.ok(familyService.setBenefitSlot(id, request.time()));
    }

    @PostMapping("/assign-benefit-slots")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA')")
    public ResponseEntity<java.util.List<FamilyResponse>> assignBenefitSlots() {
        return ResponseEntity.ok(familyService.assignBenefitSlots());
    }

    @GetMapping("/delivery-queue")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA', 'DIACONO')")
    public ResponseEntity<java.util.List<FamilyResponse>> deliveryQueue() {
        return ResponseEntity.ok(familyService.deliveryQueue());
    }

    @PostMapping("/{id}/benefit-deliver")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA', 'DIACONO')")
    public ResponseEntity<BenefitDeliveryResponse> benefitDeliver(
            @PathVariable Long id, @Valid @RequestBody BenefitDeliveryRequest request) {
        return ResponseEntity.ok(distributionService.deliverBenefit(id, request));
    }

    @PostMapping("/{id}/benefit-complete")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA', 'DIACONO')")
    public ResponseEntity<FamilyResponse> benefitComplete(@PathVariable Long id) {
        return ResponseEntity.ok(familyService.benefitComplete(id));
    }

    @PostMapping("/{id}/contemplate")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA')")
    public ResponseEntity<FamilyResponse> contemplate(@PathVariable Long id) {
        return ResponseEntity.ok(familyService.contemplate(id));
    }

    @PostMapping("/{id}/benefit-confirm")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA', 'DIACONO')")
    public ResponseEntity<FamilyResponse> benefitConfirm(
            @PathVariable Long id,
            @Valid @RequestBody BenefitConfirmedRequest request) {
        return ResponseEntity.ok(familyService.setBenefitConfirmed(id, Boolean.TRUE.equals(request.confirmed())));
    }

    @PostMapping("/{id}/benefit-waiver")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA')")
    public ResponseEntity<FamilyResponse> benefitWaiver(
            @PathVariable Long id,
            @RequestBody BenefitWaiverRequest request) {
        return ResponseEntity.ok(familyService.setBenefitWaiver(
            id, Boolean.TRUE.equals(request.waived()), request.note()));
    }

    @GetMapping("/{id}/benefit-qr")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA', 'DIACONO')")
    public ResponseEntity<BenefitQrResponse> benefitQr(@PathVariable Long id) {
        return ResponseEntity.ok(benefitQrService.qrFor(id));
    }

    @PostMapping("/benefit-qr/send")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA')")
    public ResponseEntity<java.util.List<BenefitQrSendItem>> sendBenefitQr(
            @RequestBody BenefitQrSendRequest request) {
        return ResponseEntity.ok(benefitQrService.send(request.familyIds()));
    }

    @GetMapping("/{familyId}/distributions")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA', 'DIACONO')")
    public java.util.List<DistributionResponse> distributions(@PathVariable Long familyId) {
        return distributionService.byFamily(familyId);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA')")
    public ResponseEntity<FamilyResponse> update(
            @PathVariable Long id,
            @Valid @RequestBody FamilyUpdateRequest request) {
        FamilyResponse response = familyService.update(id, request);
        return ResponseEntity.ok(response);
    }

    @PatchMapping("/{id}/status")
    @PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA')")
    public ResponseEntity<FamilyResponse> updateStatus(
            @PathVariable Long id,
            @RequestParam FamilyStatus status) {
        FamilyResponse response = familyService.updateStatus(id, status);
        return ResponseEntity.ok(response);
    }
}
