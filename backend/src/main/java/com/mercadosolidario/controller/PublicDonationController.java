package com.mercadosolidario.controller;

import com.mercadosolidario.dto.donation.DonationGoalItemResponse;
import com.mercadosolidario.dto.donation.DonationPledgeRequest;
import com.mercadosolidario.dto.donation.DonationPledgeResponse;
import com.mercadosolidario.dto.donation.PublicPixInfoResponse;
import com.mercadosolidario.dto.family.FamilyCreateRequest;
import com.mercadosolidario.dto.family.FamilyResponse;
import com.mercadosolidario.dto.family.ProjectImportResult;
import com.mercadosolidario.dto.publicrequest.CompanyContactRequest;
import com.mercadosolidario.dto.publicrequest.SiteInfoResponse;
import com.mercadosolidario.repository.SystemSettingRepository;
import com.mercadosolidario.service.DonationGoalService;
import com.mercadosolidario.service.DonationService;
import com.mercadosolidario.service.FamilyService;
import com.mercadosolidario.service.ProjectRegistrationService;
import com.mercadosolidario.service.PublicCompanyService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/public")
@RequiredArgsConstructor
public class PublicDonationController {

    private final DonationService donationService;
    private final DonationGoalService donationGoalService;
    private final FamilyService familyService;
    private final PublicCompanyService companyService;
    private final ProjectRegistrationService projectRegistrationService;
    private final SystemSettingRepository settingRepository;

    /** Cadastro público de beneficiados pode ser encerrado via system_settings. */
    private boolean beneficiaryRegistrationClosed() {
        return settingRepository.findByKey("beneficiary.registration.closed")
            .map(s -> "true".equalsIgnoreCase(s.getValue().trim()))
            .orElse(false);
    }

    @GetMapping("/donations/pix-info")
    public PublicPixInfoResponse pixInfo() {
        return donationService.getPublicPixInfo();
    }

    @GetMapping("/site-info")
    public SiteInfoResponse siteInfo() {
        return companyService.siteInfo();
    }

    @GetMapping("/donation-goals")
    public List<DonationGoalItemResponse> donationGoals() {
        return donationGoalService.publicSummary();
    }

    @GetMapping("/donation-donors")
    public List<String> donationDonors() {
        return donationGoalService.confirmedDonors();
    }

    @PostMapping("/donation-pledges")
    @ResponseStatus(HttpStatus.CREATED)
    public DonationPledgeResponse pledge(@Valid @RequestBody DonationPledgeRequest request) {
        return donationGoalService.pledge(request);
    }

    @PostMapping("/companies")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> registerCompany(@Valid @RequestBody CompanyContactRequest request) {
        boolean emailSent = companyService.registerContact(request);
        return Map.of(
                "registered", true,
                "emailSent", emailSent,
                "message", emailSent
                        ? "Recebemos seu contato! Nossa equipe foi avisada por e-mail e vai retornar em breve."
                        : "Recebemos seu contato! Ele já está na nossa lista de empresas.");
    }

    @PostMapping("/beneficiaries")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> registerBeneficiary(@Valid @RequestBody FamilyCreateRequest request) {
        if (beneficiaryRegistrationClosed()) {
            throw new org.springframework.web.server.ResponseStatusException(
                HttpStatus.FORBIDDEN, "As inscrições de beneficiados estão encerradas.");
        }
        FamilyResponse created = familyService.create(request);
        return Map.of(
                "registered", true,
                "familyId", created.getId(),
                "message", "Cadastro recebido. Suas informações foram registradas e serão analisadas pela nossa equipe.");
    }

    @GetMapping("/beneficiaries/project-template")
    public ResponseEntity<byte[]> projectTemplate() {
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"modelo-cadastro-projeto.xlsx\"")
                .contentType(MediaType.parseMediaType(
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .body(projectRegistrationService.buildTemplate());
    }

    @PostMapping(value = "/beneficiaries/project-import", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ProjectImportResult importProjectBeneficiaries(
            @RequestParam("file") MultipartFile file,
            @RequestParam("coordinatorName") String coordinatorName,
            @RequestParam("projectName") String projectName) {
        if (beneficiaryRegistrationClosed()) {
            throw new org.springframework.web.server.ResponseStatusException(
                HttpStatus.FORBIDDEN, "As inscrições de beneficiados estão encerradas.");
        }
        return projectRegistrationService.importSheet(file, coordinatorName, projectName);
    }
}
