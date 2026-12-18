package com.mercadosolidario.service;

import com.mercadosolidario.dto.family.FamilyCreateRequest;
import com.mercadosolidario.dto.family.FamilyMemberRequest;
import com.mercadosolidario.dto.family.FamilyResponse;
import com.mercadosolidario.dto.family.FamilySearchRequest;
import com.mercadosolidario.dto.family.FamilyUpdateRequest;
import com.mercadosolidario.exception.ConflictException;
import com.mercadosolidario.exception.ResourceNotFoundException;
import com.mercadosolidario.model.Family;
import com.mercadosolidario.model.FamilyMember;
import com.mercadosolidario.model.enums.FamilyStatus;
import com.mercadosolidario.repository.FamilyRepository;
import com.mercadosolidario.repository.FamilyMemberRepository;
import com.mercadosolidario.util.CpfValidator;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class FamilyService {

    private final FamilyRepository familyRepository;
    private final FamilyMemberRepository familyMemberRepository;
    private final AuditService auditService;
    private final BlockedPhoneService blockedPhoneService;

    @Transactional
    public FamilyResponse create(FamilyCreateRequest request) {
        // Validate CPF
        String cpf = CpfValidator.unformat(request.getCpf());
        if (!CpfValidator.isValid(cpf)) {
            throw new IllegalArgumentException("CPF inválido");
        }

        // Check CPF uniqueness
        if (familyRepository.existsByCpf(cpf)) {
            throw new ConflictException("CPF já cadastrado");
        }
        if (blockedPhoneService.isBlocked(request.getPhone())) {
            throw new IllegalArgumentException("Este telefone não pode ser usado em cadastros.");
        }

        // Create family
        Family family = new Family();
        family.setResponsibleName(request.getResponsibleName());
        family.setCpf(cpf);
        family.setSpouseName(request.getSpouseName());
        family.setPhone(request.getPhone());
        family.setAddress(request.getAddress());
        family.setHouseholdSize(request.getHouseholdSize());
        family.setTotalIncome(request.getTotalIncome());
        family.setPaysRent(Boolean.TRUE.equals(request.getPaysRent()));
        family.setRentValue(Boolean.TRUE.equals(request.getPaysRent()) ? request.getRentValue() : null);
        family.setDisabledCount(request.getDisabledCount() == null ? 0 : request.getDisabledCount());
        family.setRequestReason(request.getRequestReason());
        family.setOrigin(request.getOrigin());
        family.setReferrerName(request.getReferrerName());
        family.setObservations(request.getObservations());
        family.setHasChildren(Boolean.TRUE.equals(request.getHasChildren()));
        family.setChildrenAges(Boolean.TRUE.equals(request.getHasChildren()) ? request.getChildrenAges() : null);
        family.setHasElderly(Boolean.TRUE.equals(request.getHasElderly()));
        family.setElderlyAges(Boolean.TRUE.equals(request.getHasElderly()) ? request.getElderlyAges() : null);
        family.setReceivesBenefit(Boolean.TRUE.equals(request.getReceivesBenefit()));
        family.setBenefitDetails(Boolean.TRUE.equals(request.getReceivesBenefit()) ? request.getBenefitDetails() : null);
        family.setDocumentsConsent(Boolean.TRUE.equals(request.getDocumentsConsent()));
        String channel = request.getRegistrationChannel();
        channel = channel == null || channel.isBlank() ? "SITE" : channel.toUpperCase();
        if (!Set.of("SITE", "INSTAGRAM", "PROJETO").contains(channel)) {
            throw new IllegalArgumentException("Canal de cadastro inválido");
        }
        if ("PROJETO".equals(channel) && (request.getReferrerName() == null || request.getReferrerName().isBlank())) {
            throw new IllegalArgumentException("Informe qual projeto ou pessoa te indicou");
        }
        family.setRegistrationChannel(channel);
        family.setReferralCoordinator(request.getReferralCoordinator() != null && !request.getReferralCoordinator().isBlank()
            ? request.getReferralCoordinator().trim() : null);
        family.setStatus(FamilyStatus.CADASTRADA);

        // Calculate dependents
        int membersCount = request.getMembers() != null ? request.getMembers().size() : 0;
        family.setDependents(membersCount);

        family = familyRepository.save(family);

        // Log audit
        auditService.logFamilyCreated(family.getId(), family.getResponsibleName());

        // Create members
        if (request.getMembers() != null && !request.getMembers().isEmpty()) {
            for (FamilyMemberRequest memberRequest : request.getMembers()) {
                FamilyMember member = new FamilyMember();
                member.setFamily(family);
                member.setName(memberRequest.getName());
                member.setCpf(memberRequest.getCpf() != null ? 
                    CpfValidator.unformat(memberRequest.getCpf()) : null);
                member.setBirthDate(memberRequest.getBirthDate());
                member.setRelationship(memberRequest.getRelationship());
                member.setObservations(memberRequest.getObservations());
                familyMemberRepository.save(member);
            }
        }

        return mapToResponse(family);
    }

    @Transactional(readOnly = true)
    public Page<FamilyResponse> search(FamilySearchRequest request, Pageable pageable) {
        // Build specification based on filters
        // For simplicity, using repository methods directly
        // This could be improved with Specification in the future
        
        Page<Family> families;
        
        if (request.getName() != null && !request.getName().isEmpty()) {
            families = familyRepository.findByResponsibleNameContainingIgnoreCase(
                request.getName(), pageable);
        } else if (request.getCpf() != null && !request.getCpf().isEmpty()) {
            String cpf = CpfValidator.unformat(request.getCpf());
            Family family = familyRepository.findByCpf(cpf)
                .orElseThrow(() -> new IllegalArgumentException("Família não encontrada"));
            List<Family> familyList = List.of(family);
            families = new PageImpl<>(familyList, pageable, 1);
        } else if (request.getStatus() != null) {
            families = familyRepository.findByStatus(request.getStatus(), pageable);
        } else if (request.getProjectName() != null && !request.getProjectName().isBlank()) {
            families = familyRepository.findByRegistrationChannelAndReferrerNameContainingIgnoreCase(
                "PROJETO", request.getProjectName().trim(), pageable);
        } else {
            families = familyRepository.findAll(pageable);
        }

        return families.map(this::mapToResponse);
    }

    @Transactional(readOnly = true)
    public List<String> listProjectNames() {
        return familyRepository.findDistinctProjectNames();
    }

    @Transactional(readOnly = true)
    public FamilyResponse findById(Long id) {
        Family family = familyRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Família não encontrada"));
        return mapToResponse(family);
    }

    @Transactional
    public FamilyResponse update(Long id, FamilyUpdateRequest request) {
        Family family = familyRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Família não encontrada"));

        if (blockedPhoneService.isBlocked(request.getPhone())
                && !java.util.Objects.equals(
                    blockedPhoneService.normalize(request.getPhone()),
                    blockedPhoneService.normalize(family.getPhone()))) {
            throw new IllegalArgumentException("Este telefone não pode ser usado em cadastros.");
        }

        family.setResponsibleName(request.getResponsibleName());
        family.setSpouseName(request.getSpouseName());
        family.setPhone(request.getPhone());
        family.setEmail(request.getEmail());
        family.setAddress(request.getAddress());
        family.setHouseholdSize(request.getHouseholdSize());
        family.setTotalIncome(request.getTotalIncome());
        family.setPaysRent(Boolean.TRUE.equals(request.getPaysRent()));
        family.setRentValue(Boolean.TRUE.equals(request.getPaysRent()) ? request.getRentValue() : null);
        family.setDisabledCount(request.getDisabledCount() == null ? 0 : request.getDisabledCount());
        family.setRequestReason(request.getRequestReason());
        family.setOrigin(request.getOrigin());
        family.setReferrerName(request.getReferrerName());
        family.setObservations(request.getObservations());

        // Update members
        if (request.getMembers() != null) {
            // Remove existing members
            familyMemberRepository.deleteByFamilyId(id);
            
            // Add new members
            for (FamilyMemberRequest memberRequest : request.getMembers()) {
                FamilyMember member = new FamilyMember();
                member.setFamily(family);
                member.setName(memberRequest.getName());
                member.setCpf(memberRequest.getCpf() != null ? 
                    CpfValidator.unformat(memberRequest.getCpf()) : null);
                member.setBirthDate(memberRequest.getBirthDate());
                member.setRelationship(memberRequest.getRelationship());
                member.setObservations(memberRequest.getObservations());
                familyMemberRepository.save(member);
            }
            
            family.setDependents(request.getMembers().size());
        }

        family = familyRepository.save(family);

        // Log audit
        auditService.logFamilyUpdated(family.getId(), family.getResponsibleName());

        return mapToResponse(family);
    }

    /** Lookup por código de benefício para a equipe (scanner de QR). */
    @Transactional(readOnly = true)
    public FamilyResponse findByBenefitCode(String code) {
        if (code == null || code.isBlank()) {
            throw new ResourceNotFoundException("Código de benefício não informado");
        }
        Family family = familyRepository.findByBenefitCode(code.trim())
            .orElseThrow(() -> new ResourceNotFoundException("QR Code de benefício não encontrado"));
        return mapToResponse(family);
    }

    /** Estágio 1 do atendimento: check-in quando a família contemplada chega. */
    @Transactional
    public FamilyResponse benefitCheckin(Long id) {
        Family family = familyRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Família não encontrada"));
        if (family.getBenefitCode() == null || family.getBenefitCode().isBlank()) {
            throw new IllegalArgumentException("Esta família não tem QR Code de beneficiado gerado.");
        }
        FamilyStatus status = family.getStatus();
        if (status != FamilyStatus.CONTEMPLADA && status != FamilyStatus.APROVADA) {
            throw new IllegalArgumentException(
                "Check-in só pode ser registrado para família aprovada/contemplada (status atual: "
                    + status + ")");
        }
        return updateStatus(id, FamilyStatus.EM_ATENDIMENTO);
    }

    /** Estágio 2: atendimento concluído — família marcada como beneficiada. */
    @Transactional
    public FamilyResponse benefitComplete(Long id) {
        Family family = familyRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Família não encontrada"));
        if (family.getBenefitCode() == null || family.getBenefitCode().isBlank()) {
            throw new IllegalArgumentException("Esta família não tem QR Code de beneficiado gerado.");
        }
        FamilyStatus status = family.getStatus();
        if (status != FamilyStatus.EM_ATENDIMENTO && status != FamilyStatus.CONTEMPLADA) {
            throw new IllegalArgumentException(
                "Só é possível concluir o atendimento de família em atendimento/contemplada (status atual: "
                    + status + ")");
        }
        return updateStatus(id, FamilyStatus.ATENDIDA);
    }

    /** Famílias contempladas do ciclo: contempladas, em atendimento e já beneficiadas. */
    @Transactional(readOnly = true)
    public List<FamilyResponse> contemplated() {
        return familyRepository.findByStatusInOrderByIdAsc(
                java.util.List.of(FamilyStatus.CONTEMPLADA, FamilyStatus.EM_ATENDIMENTO, FamilyStatus.ATENDIDA))
            .stream().map(this::mapToResponse).toList();
    }

    /** Marca/desmarca prioridade de horário (famílias sem WhatsApp vão nos primeiros horários). */
    @Transactional
    public FamilyResponse setBenefitEarlySlot(Long id, boolean enabled) {
        Family family = familyRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Família não encontrada"));
        boolean current = Boolean.TRUE.equals(family.getBenefitEarlySlot());
        if (current == enabled) {
            return mapToResponse(family);
        }
        family.setBenefitEarlySlot(enabled);
        family = familyRepository.save(family);
        auditService.logFamilyUpdated(family.getId(), family.getResponsibleName());
        return mapToResponse(family);
    }

    /** Define manualmente o horário da entrega (HH:mm) de uma família contemplada. */
    @Transactional
    public FamilyResponse setBenefitSlot(Long id, String time) {
        Family family = familyRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Família não encontrada"));
        String normalized = (time == null || time.isBlank()) ? null : time.trim();
        if (normalized != null) {
            if (!normalized.matches("^([01]\\d|2[0-3]):[0-5]\\d$")) {
                throw new IllegalArgumentException("Horário inválido, use HH:mm");
            }
            int minute = Integer.parseInt(normalized.substring(3));
            if (minute % 15 != 0) {
                throw new IllegalArgumentException("Horário deve ser de 15 em 15 minutos (:00, :15, :30 ou :45)");
            }
        }
        if (java.util.Objects.equals(normalized, family.getBenefitSlotTime())) {
            return mapToResponse(family);
        }
        family.setBenefitSlotTime(normalized);
        family = familyRepository.save(family);
        auditService.logFamilyUpdated(family.getId(), family.getResponsibleName());
        return mapToResponse(family);
    }

    /**
     * Atribui horários automaticamente às famílias aguardando entrega.
     * Esquema do evento: intervalos de 15 min — manhã (09:00–10:45) com 2
     * famílias por horário, tarde das 11:00 às 16:00 com 3 e depois 2.
     * Ordem de preenchimento: sempre da manhã para a tarde (09:00 → 18:45),
     * assim quem desiste libera horário com tempo de avisar substituto.
     * Quem tem prioridade (ex.: sem WhatsApp) é alocado primeiro.
     */
    @Transactional
    public List<FamilyResponse> assignBenefitSlots() {
        List<Family> pending = familyRepository.findByStatusInOrderByIdAsc(
                java.util.List.of(FamilyStatus.CONTEMPLADA, FamilyStatus.EM_ATENDIMENTO))
            .stream().filter(f -> !Boolean.TRUE.equals(f.getWaivesBenefit())).toList();
        List<Family> early = pending.stream()
            .filter(f -> Boolean.TRUE.equals(f.getBenefitEarlySlot())).toList();
        List<Family> regular = pending.stream()
            .filter(f -> !Boolean.TRUE.equals(f.getBenefitEarlySlot())).toList();

        java.util.Map<String, Integer> load = new java.util.HashMap<>();
        java.util.LinkedHashMap<String, Integer> plan = deliverySlotPlan();

        // 1) Prioritárias primeiro — com o plano cronológico elas ficam nas
        // primeiras vagas da manhã.
        List<Family> deferred = new java.util.ArrayList<>();
        for (Family family : early) {
            if (!tryPlace(family, plan, load)) deferred.add(family);
        }
        // 2) Excedentes + demais famílias: 09:00 → 10:45, depois 11:00 → 18:45.
        List<Family> rest = new java.util.ArrayList<>(deferred);
        rest.addAll(regular);
        for (Family family : rest) {
            if (!tryPlace(family, plan, load)) placeBeyondPlan(family, load);
        }

        List<Family> ordered = new java.util.ArrayList<>(pending.size());
        ordered.addAll(early);
        ordered.addAll(regular);
        familyRepository.saveAll(ordered);
        if (!ordered.isEmpty()) {
            auditService.logFamilyUpdated(ordered.get(0).getId(),
                ordered.size() + " família(s) com horário de entrega atribuído");
        }
        return ordered.stream().map(this::mapToResponse).toList();
    }

    /**
     * Atribui o próximo horário livre no momento da contemplação.
     * A atribuição segue a ordem cronológica do evento: manhã (09:00–10:45)
     * primeiro, depois tarde (11:00–18:45). Prioritárias são alocadas antes.
     */
    private void autoAssignBenefitSlot(Family family) {
        if (family.getBenefitSlotTime() != null && !family.getBenefitSlotTime().isBlank()) {
            return;
        }
        java.util.Map<String, Integer> load = new java.util.HashMap<>();
        for (Family other : familyRepository.findByBenefitSlotTimeIsNotNull()) {
            if (java.util.Objects.equals(other.getId(), family.getId())
                    || Boolean.TRUE.equals(other.getWaivesBenefit())) {
                continue;
            }
            FamilyStatus s = other.getStatus();
            if (s == FamilyStatus.CONTEMPLADA || s == FamilyStatus.EM_ATENDIMENTO || s == FamilyStatus.ATENDIDA) {
                load.merge(other.getBenefitSlotTime(), 1, Integer::sum);
            }
        }

        java.util.LinkedHashMap<String, Integer> plan = deliverySlotPlan();
        if (!tryPlace(family, plan, load)) {
            placeBeyondPlan(family, load);
        }
    }

    /**
     * Plano de horários do evento em ordem de preenchimento — sempre do
     * início para o fim do dia, para desistências liberarem vagas cedo.
     * Manhã: 09:00–10:45 (8 intervalos, 2 famílias cada = 16 vagas).
     * Tarde: 11:00–18:45 (32 intervalos; 3 famílias das 11:00 às 16:00,
     * 2 famílias das 16:15 às 18:45 = 85 vagas).
     */
    private java.util.LinkedHashMap<String, Integer> deliverySlotPlan() {
        java.util.LinkedHashMap<String, Integer> plan = new java.util.LinkedHashMap<>();
        List<List<String>> ordered = java.util.List.of(
            slotTimes(LocalTime.of(9, 0), 8),
            slotTimes(LocalTime.of(11, 0), 32));
        for (List<String> group : ordered) {
            for (String time : group) {
                plan.put(time, isTripleSlot(time) ? 3 : 2);
            }
        }
        return plan;
    }

    /** 3 vagas por intervalo das 11:00 às 16:00; demais, 2. */
    private boolean isTripleSlot(String hhmm) {
        return hhmm.compareTo("11:00") >= 0 && hhmm.compareTo("16:00") <= 0;
    }

    private List<String> slotTimes(LocalTime start, int count) {
        List<String> times = new java.util.ArrayList<>(count);
        LocalTime t = start;
        for (int i = 0; i < count; i++) {
            times.add(String.format("%02d:%02d", t.getHour(), t.getMinute()));
            t = t.plusMinutes(15);
        }
        return times;
    }

    private boolean tryPlace(Family family, java.util.LinkedHashMap<String, Integer> plan,
                             java.util.Map<String, Integer> load) {
        for (var entry : plan.entrySet()) {
            if (load.getOrDefault(entry.getKey(), 0) < entry.getValue()) {
                family.setBenefitSlotTime(entry.getKey());
                load.merge(entry.getKey(), 1, Integer::sum);
                return true;
            }
        }
        return false;
    }

    /** Último recurso: horários a partir das 19:00, 2 por intervalo. */
    private void placeBeyondPlan(Family family, java.util.Map<String, Integer> load) {
        LocalTime t = LocalTime.of(19, 0);
        while (true) {
            String time = String.format("%02d:%02d", t.getHour(), t.getMinute());
            if (load.getOrDefault(time, 0) < 2) {
                family.setBenefitSlotTime(time);
                load.merge(time, 1, Integer::sum);
                return;
            }
            t = t.plusMinutes(15);
        }
    }

    /** Fila de entrega do dia: famílias que já fizeram check-in, em ordem de chegada. */
    @Transactional(readOnly = true)
    public List<FamilyResponse> deliveryQueue() {
        return familyRepository.findDeliveryQueue(FamilyStatus.EM_ATENDIMENTO)
            .stream().map(this::mapToResponse).toList();
    }

    /** Contemplação direta: a equipe marca quem entra no benefício com certeza. */
    @Transactional
    public FamilyResponse contemplate(Long id) {
        Family family = familyRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Família não encontrada"));
        FamilyStatus current = family.getStatus();
        if (current == FamilyStatus.CONTEMPLADA) {
            return mapToResponse(family);
        }
        if (current == FamilyStatus.EM_ATENDIMENTO || current == FamilyStatus.ATENDIDA
                || current == FamilyStatus.CANCELADA || current == FamilyStatus.INATIVA) {
            throw new IllegalArgumentException(
                "Não é possível contemplar família com status " + current);
        }
        auditService.logFamilyStatusChanged(id, current.name(), FamilyStatus.CONTEMPLADA.name());
        assertCanAdvanceTriage(family, FamilyStatus.CONTEMPLADA);
        family.setStatus(FamilyStatus.CONTEMPLADA);
        autoAssignBenefitSlot(family);
        family = familyRepository.save(family);
        return mapToResponse(family);
    }

    /** Marca/desmarca que a família confirmou presença (respondeu à mensagem do QR). */
    @Transactional
    public FamilyResponse setBenefitConfirmed(Long id, boolean confirmed) {
        Family family = familyRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Família não encontrada"));
        family.setBenefitConfirmedAt(confirmed ? LocalDateTime.now() : null);
        family = familyRepository.save(family);
        auditService.logFamilyUpdated(family.getId(), family.getResponsibleName());
        return mapToResponse(family);
    }

    /** Marca/desmarca "abre mão do benefício" — família sai da disputa de contemplação. */
    @Transactional
    public FamilyResponse setBenefitWaiver(Long id, boolean waived, String note) {
        Family family = familyRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Família não encontrada"));

        boolean wasWaived = Boolean.TRUE.equals(family.getWaivesBenefit());
        family.setWaivesBenefit(waived);
        if (waived) {
            family.setWaivesBenefitNote(note == null || note.isBlank() ? null : note.trim());
            family.setWaivesBenefitAt(LocalDateTime.now());
            // Quem abre mão não segue contemplada: volta para Aprovada e
            // libera o horário de entrega.
            if (family.getStatus() == FamilyStatus.CONTEMPLADA) {
                family.setStatus(FamilyStatus.APROVADA);
                family.setBenefitSlotTime(null);
            }
        } else {
            family.setWaivesBenefitNote(null);
            family.setWaivesBenefitAt(null);
        }
        family = familyRepository.save(family);
        if (waived != wasWaived) {
            auditService.logFamilyUpdated(family.getId(), family.getResponsibleName());
        }
        return mapToResponse(family);
    }

    @Transactional
    public FamilyResponse updateStatus(Long id, FamilyStatus newStatus) {
        Family family = familyRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Família não encontrada"));

        FamilyStatus currentStatus = family.getStatus();

        // Log audit before change
        auditService.logFamilyStatusChanged(id, currentStatus.name(), newStatus.name());

        // Validate status transition
        if (!isValidStatusTransition(currentStatus, newStatus)) {
            throw new IllegalArgumentException(
                "Transição de status inválida: " + currentStatus + " -> " + newStatus);
        }
        // Bloqueio de triagem só barra quem está antes da aprovação tentando
        // avançar — não impede reverter uma contemplação feita por engano.
        if (currentStatus == FamilyStatus.CADASTRADA || currentStatus == FamilyStatus.EM_ANALISE) {
            assertCanAdvanceTriage(family, newStatus);
        }

        family.setStatus(newStatus);
        // Ao voltar de CONTEMPLADA, libera o horário para não travar a vaga.
        if (currentStatus == FamilyStatus.CONTEMPLADA
                && (newStatus == FamilyStatus.APROVADA || newStatus == FamilyStatus.EM_ANALISE)) {
            family.setBenefitSlotTime(null);
        }
        if (newStatus == FamilyStatus.EM_ATENDIMENTO) {
            family.setBenefitCheckedInAt(LocalDateTime.now());
        }
        // Qualquer caminho que marque a família como beneficiada registra a saída.
        if (newStatus == FamilyStatus.ATENDIDA && family.getBenefitDeliveredAt() == null) {
            family.setBenefitDeliveredAt(LocalDateTime.now());
        }
        // Ao desfazer a entrega, limpa o horário do check-out.
        if (currentStatus == FamilyStatus.ATENDIDA && newStatus != FamilyStatus.ATENDIDA) {
            family.setBenefitDeliveredAt(null);
        }
        family = familyRepository.save(family);
        return mapToResponse(family);
    }

    /**
     * Telefone bloqueado não passa da triagem: não pode ir para APROVADA
     * nem para qualquer etapa posterior (contemplada, atendimento, beneficiada).
     */
    private void assertCanAdvanceTriage(Family family, FamilyStatus newStatus) {
        boolean pastTriage = newStatus == FamilyStatus.APROVADA
            || newStatus == FamilyStatus.CONTEMPLADA
            || newStatus == FamilyStatus.EM_ATENDIMENTO
            || newStatus == FamilyStatus.ATENDIDA;
        if (pastTriage && blockedPhoneService.isBlocked(family.getPhone())) {
            throw new IllegalArgumentException(
                "Este telefone está bloqueado — a família não pode avançar na triagem.");
        }
    }

    private boolean isValidStatusTransition(FamilyStatus from, FamilyStatus to) {
        // Allow same status
        if (from == to) {
            return true;
        }

        // Define valid transitions
        switch (from) {
            case CADASTRADA:
                return to == FamilyStatus.EM_ANALISE || to == FamilyStatus.CANCELADA;
            case EM_ANALISE:
                return to == FamilyStatus.APROVADA || to == FamilyStatus.CANCELADA;
            case APROVADA:
                return to == FamilyStatus.CONTEMPLADA || to == FamilyStatus.EM_ATENDIMENTO
                    || to == FamilyStatus.INATIVA;
            case CONTEMPLADA:
                // Permite desfazer uma contemplação feita por engano.
                return to == FamilyStatus.EM_ATENDIMENTO || to == FamilyStatus.ATENDIDA
                    || to == FamilyStatus.APROVADA || to == FamilyStatus.EM_ANALISE;
            case EM_ATENDIMENTO:
                return to == FamilyStatus.ATENDIDA || to == FamilyStatus.CONTEMPLADA;
            case ATENDIDA:
                return false; // Final state
            case INATIVA:
                return to == FamilyStatus.CADASTRADA; // Reactivate
            case CANCELADA:
                return false; // Final state
            default:
                return false;
        }
    }

    private FamilyResponse mapToResponse(Family family) {
        return FamilyResponse.builder()
            .id(family.getId())
            .responsibleName(family.getResponsibleName())
            .cpf(CpfValidator.format(family.getCpf()))
            .spouseName(family.getSpouseName())
            .phone(family.getPhone())
            .email(family.getEmail())
            .address(family.getAddress())
            .dependents(family.getDependents())
            .householdSize(family.getHouseholdSize())
            .totalIncome(family.getTotalIncome())
            .paysRent(family.getPaysRent())
            .rentValue(family.getRentValue())
            .disabledCount(family.getDisabledCount())
            .requestReason(family.getRequestReason())
            .origin(family.getOrigin())
            .referrerName(family.getReferrerName())
            .observations(family.getObservations())
            .hasChildren(family.getHasChildren())
            .childrenAges(family.getChildrenAges())
            .hasElderly(family.getHasElderly())
            .elderlyAges(family.getElderlyAges())
            .receivesBenefit(family.getReceivesBenefit())
            .benefitDetails(family.getBenefitDetails())
            .documentsConsent(family.getDocumentsConsent())
            .registrationChannel(family.getRegistrationChannel())
            .referralCoordinator(family.getReferralCoordinator())
            .benefitCode(family.getBenefitCode())
            .benefitCodeSentAt(family.getBenefitCodeSentAt())
            .benefitCheckedInAt(family.getBenefitCheckedInAt())
            .benefitEarlySlot(family.getBenefitEarlySlot())
            .benefitSlotTime(family.getBenefitSlotTime())
            .benefitConfirmedAt(family.getBenefitConfirmedAt())
            .benefitDeliveredAt(family.getBenefitDeliveredAt())
            .waivesBenefit(family.getWaivesBenefit())
            .waivesBenefitNote(family.getWaivesBenefitNote())
            .waivesBenefitAt(family.getWaivesBenefitAt())
            .priorityAdjustment(family.getPriorityAdjustment())
            .priorityAdjustmentNote(family.getPriorityAdjustmentNote())
            .previousBeneficiary(family.getPreviousBeneficiary())
            .previousBeneficiaryYears(family.getPreviousBeneficiaryYears())
            .previousBeneficiaryNotes(family.getPreviousBeneficiaryNotes())
            .status(family.getStatus())
            .createdAt(family.getCreatedAt())
            .updatedAt(family.getUpdatedAt())
            .members(family.getMembers().stream()
                .map(member -> FamilyResponse.FamilyMemberResponse.builder()
                    .id(member.getId())
                    .name(member.getName())
                    .cpf(member.getCpf() != null ? CpfValidator.format(member.getCpf()) : null)
                    .birthDate(member.getBirthDate())
                    .relationship(member.getRelationship())
                    .observations(member.getObservations())
                    .createdAt(member.getCreatedAt())
                    .updatedAt(member.getUpdatedAt())
                    .build())
                .collect(Collectors.toList()))
            .build();
    }
}
