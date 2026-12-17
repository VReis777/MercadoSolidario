package com.mercadosolidario.service;

import com.mercadosolidario.dto.run.RunDtos.*;
import com.mercadosolidario.exception.ConflictException;
import com.mercadosolidario.exception.ResourceNotFoundException;
import com.mercadosolidario.model.AuditLog;
import com.mercadosolidario.model.Donation;
import com.mercadosolidario.model.RunArrival;
import com.mercadosolidario.model.RunRegistration;
import com.mercadosolidario.model.SystemSetting;
import com.mercadosolidario.model.enums.DonationStatus;
import com.mercadosolidario.model.enums.DonationType;
import com.mercadosolidario.repository.AuditLogRepository;
import com.mercadosolidario.repository.DonationRepository;
import com.mercadosolidario.repository.RunArrivalRepository;
import com.mercadosolidario.repository.RunRegistrationRepository;
import com.mercadosolidario.repository.SystemSettingRepository;
import com.mercadosolidario.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.DefaultTransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class RunService {

    private static final String PRICE_KEY = "RUM_PRICE_CENTS";
    private static final String PIX_KEY = "PIX_KEY";
    private static final String PIX_MERCHANT_NAME = "PIX_MERCHANT_NAME";
    private static final String PIX_MERCHANT_CITY = "PIX_MERCHANT_CITY";
    private static final long DEFAULT_PRICE_CENTS = 7000;
    private static final List<String> MODALITIES = List.of("3KM", "7KM");
    private static final List<String> SHIRT_SIZES = List.of("P", "M", "G", "GG");

    private static final String TEAM_ALERT_EMAIL = "h.reis777@gmail.com";

    /**
     * Silêncio de e-mails durante operações em massa (importação/reconciliação
     * de recuperação). Ligado por request via ThreadLocal — nunca vaza para
     * outras threads/transações.
     */
    private static final ThreadLocal<Boolean> SUPPRESS_EMAILS = ThreadLocal.withInitial(() -> false);

    private final RunRegistrationRepository registrationRepository;
    private final RunArrivalRepository arrivalRepository;
    private final DonationRepository donationRepository;
    private final SystemSettingRepository settingRepository;
    private final AuditLogRepository auditLogRepository;
    private final UserRepository userRepository;
    private final InvitationEmailSender emailSender;
    private final RunPaymentGateway paymentGateway;
    private final PixPayloadGenerator pixPayloadGenerator;
    private final DonationService donationService;
    private final JdbcTemplate jdbcTemplate;
    private final PlatformTransactionManager transactionManager;
    private final BlockedPhoneService blockedPhoneService;

    @Value("${app.mail.from:}")
    private String fromAddress;

    @Value("${app.frontend.base-url:http://localhost:5173}")
    private String frontendBaseUrl;

    @Value("${app.mail.notify:${app.mail.from:}}")
    private String notifyAddress;

    @Transactional(readOnly = true)
    public RunInfoResponse info() {
        BigDecimal amount = RunPaymentGateway.reais(priceCents());
        long totalActive = registrationRepository.countActive();
        long totalRemaining = Math.max(0, totalSlots() - totalActive);
        List<ModalityInfo> modalities = MODALITIES.stream().map(modality -> {
            int slots = slots(modality);
            long registered = registrationRepository.countActiveByModality(modality);
            // Vagas são um bolo único de 150: a sobra de uma modalidade
            // só pode ser usada enquanto o total geral não estourar.
            long remaining = Math.min(Math.max(0, slots - registered), totalRemaining);
            String label = "3KM".equals(modality) ? "3 km — caminhada" : "7 km — corrida";
            return new ModalityInfo(modality, label, slots, registered, remaining);
        }).toList();
        return new RunInfoResponse(amount, paymentGateway.isEnabled(), paymentGateway.isEnabled(),
            registrationsPaused(), registrationRepository.countPaidPendingKit(), modalities);
    }

    private boolean registrationsPaused() {
        return "true".equalsIgnoreCase(setting("run.inscriptions_paused"));
    }

    /** Links pessoais de uso único: "run.invite_tokens" guarda tokens separados por vírgula. */
    private boolean validInviteToken(String token) {
        if (token == null || token.isBlank()) {
            return false;
        }
        return java.util.Arrays.stream(setting("run.invite_tokens").split(","))
            .map(String::trim)
            .anyMatch(token::equals);
    }

    private void consumeInviteToken(String token) {
        String remaining = java.util.Arrays.stream(setting("run.invite_tokens").split(","))
            .map(String::trim)
            .filter(t -> !t.isEmpty() && !t.equals(token))
            .collect(java.util.stream.Collectors.joining(","));
        SystemSetting s = settingRepository.findByKey("run.invite_tokens")
            .orElseGet(() -> {
                SystemSetting n = new SystemSetting();
                n.setKey("run.invite_tokens");
                return n;
            });
        s.setValue(remaining);
        s.setUpdatedAt(LocalDateTime.now());
        settingRepository.save(s);
    }

    @Transactional
    public RunRegistrationResponse register(RunRegisterRequest request) {
        String inviteToken = request.inviteToken() != null ? request.inviteToken().trim() : null;
        boolean invited = validInviteToken(inviteToken);
        if (registrationsPaused() && !invited) {
            throw new ConflictException("Inscrições encerradas.");
        }
        String modality = request.modality().trim().toUpperCase();
        if (!MODALITIES.contains(modality)) {
            throw new IllegalArgumentException("Modalidade inválida — escolha 3KM ou 7KM.");
        }
        String method = request.paymentMethod().trim().toUpperCase();
        if (!method.equals("PIX") && !method.equals("CARTAO")) {
            throw new IllegalArgumentException("Forma de pagamento inválida — PIX ou cartão.");
        }

        if (trimToNull(request.phone()) == null) {
            throw new IllegalArgumentException("Informe telefone/WhatsApp — é por ele que enviaremos os avisos da retirada do kit.");
        }
        if (blockedPhoneService.isBlocked(request.phone())) {
            throw new IllegalArgumentException("Este telefone não pode ser usado em inscrições.");
        }
        LocalDate birthDate = request.birthDate();
        LocalDate today = LocalDate.now();
        if (birthDate == null || birthDate.isAfter(today.minusYears(18)) || birthDate.isAfter(today)) {
            throw new IllegalArgumentException("A corrida e a caminhada são exclusivas para maiores de 18 anos.");
        }
        String shirtSize = request.shirtSize() != null ? request.shirtSize().trim().toUpperCase() : "";
        if (!SHIRT_SIZES.contains(shirtSize)) {
            throw new IllegalArgumentException("Informe o tamanho da camisa — opções: M, G ou GG.");
        }
        if ("P".equals(shirtSize)) {
            throw new IllegalArgumentException("Camisas tamanho P esgotaram — escolha M, G ou GG.");
        }

        // Uma pessoa = uma inscrição ativa: mesmo e-mail ou mesmo telefone
        // (comparando só os dígitos) bloqueia duplicidade e vaga presa.
        String emailNorm = trimToNull(request.email());
        String phoneDigits = digits(trimToNull(request.phone()));
        boolean duplicate = registrationRepository.findByStatusNot("CANCELADA").stream()
            .anyMatch(r -> (emailNorm != null && emailNorm.equalsIgnoreCase(trimToNull(r.getEmail())))
                || (phoneDigits != null && phoneDigits.equals(digits(trimToNull(r.getPhone())))));
        if (duplicate) {
            throw new ConflictException(
                "Já existe uma inscrição ativa com este e-mail ou telefone. "
                    + "Abra o link que enviamos por e-mail ou fale com a equipe — não é preciso se inscrever de novo.");
        }

        int slots = slots(modality);
        long registered = registrationRepository.countActiveByModality(modality);
        if (registered >= slots) {
            throw new ConflictException("Vagas esgotadas para " + modality + ".");
        }
        // Teto global: 150 vagas somando 3KM + 7KM — quem atingir primeiro esgota.
        if (registrationRepository.countActive() >= totalSlots()) {
            throw new ConflictException("Vagas esgotadas — as 150 vagas do evento já foram preenchidas.");
        }

        RunRegistration registration = new RunRegistration();
        registration.setFullName(request.fullName().trim());
        registration.setEmail(trimToNull(request.email()));
        registration.setPhone(trimToNull(request.phone()));
        registration.setBirthDate(birthDate);
        registration.setModality(modality);
        registration.setShirtSize(shirtSize);
        registration.setAmount(RunPaymentGateway.reais(priceCents()));
        if (request.extraDonation() != null) {
            if (request.extraDonation().compareTo(BigDecimal.ZERO) < 0) {
                throw new IllegalArgumentException("Doação extra não pode ser negativa.");
            }
            registration.setExtraDonation(request.extraDonation());
        }
        registration.setPaymentMethod(method);
        registration.setStatus("PENDENTE");
        registration.setAccessKey(UUID.randomUUID().toString().replace("-", ""));
        RunRegistration saved = registrationRepository.save(registration);
        if (invited) {
            consumeInviteToken(inviteToken);
        }
        audit("RUN_REGISTRATION_CREATED", saved.getId(),
            "modality=" + modality + ",method=" + method);

        String pixCode = null;
        String pixQrUri = null;
        String checkoutUrl = null;
        if (paymentGateway.isEnabled()) {
            RunPaymentGateway.Charge charge = (method.equals("PIX")
                ? paymentGateway.createPixCharge(saved)
                : paymentGateway.createCardCheckout(saved)).orElse(null);
            if (charge != null) {
                saved.setPaymentRef(charge.paymentRef());
                registrationRepository.save(saved);
                pixCode = charge.pixCode();
                checkoutUrl = charge.checkoutUrl();
            }
        }
        // PIX sem gateway: gera o copia-e-cola com a chave já configurada
        // (valor total = inscrição + doação extra).
        if (method.equals("PIX") && pixCode == null) {
            Optional<PixData> pix = pixData();
            if (pix.isPresent()) {
                pixCode = pixPayloadGenerator.generate(
                    pix.get().key(), pix.get().name(), pix.get().city(), saved.totalCharged());
                pixQrUri = pixPayloadGenerator.generateQrCodeDataUri(pixCode);
            }
        }
        return new RunRegistrationResponse(
            saved.getId(), saved.getAccessKey(), modality, saved.getAmount(), saved.getExtraDonation(),
            saved.amountDue(), saved.getStatus(),
            method, pixCode, pixQrUri, checkoutUrl, saved.getCreatedAt());
    }

    private record PixData(String key, String name, String city) {}

    private Optional<PixData> pixData() {
        String key = setting(PIX_KEY);
        String name = setting(PIX_MERCHANT_NAME);
        String city = setting(PIX_MERCHANT_CITY);
        if (key.isBlank() || name.isBlank() || city.isBlank()) {
            return Optional.empty();
        }
        return Optional.of(new PixData(key, name, city));
    }

    private String setting(String key) {
        return settingRepository.findByKey(key)
            .map(SystemSetting::getValue)
            .orElse("");
    }

    @Transactional
    public RunStatusResponse status(Long id, String key) {
        RunRegistration registration = registrationRepository.findByIdForUpdate(id)
            .orElseThrow(() -> new ResourceNotFoundException("Inscrição não encontrada"));
        // Sem a chave correta a inscrição "não existe": impede enumeração por id.
        if (key == null || registration.getAccessKey() == null
                || !registration.getAccessKey().equals(key)) {
            throw new ResourceNotFoundException("Inscrição não encontrada");
        }
        // Confirmação sob demanda: se o webhook do gateway não chegou,
        // consultamos o Mercado Pago agora — a tela de retorno faz polling.
        // Legado (IDs do banco antigo) fica de fora: o external_reference
        // numérico pode coincidir com pagamento de outra pessoa. Nesses
        // casos a confirmação vem do webhook via pagador ou da equipe.
        // Roda em transação própria para uma falha aqui nunca derrubar
        // a consulta de status (erro interno na tela de retorno).
        if ("PENDENTE".equals(registration.getStatus()) && paymentGateway.isEnabled()
                && !Boolean.TRUE.equals(registration.getLegacy())) {
            try {
                confirmOnDemandInNewTransaction(id);
            } catch (RuntimeException exception) {
                log.warn("Falha ao confirmar pagamento sob demanda da inscrição {}.", id, exception);
            }
        }
        return toStatus(registration);
    }

    /**
     * Confirma sob demanda em transação REQUIRES_NEW: se a baixa falhar
     * (constraint, gateway, e-mail), a exceção não envenena a transação
     * externa e o status continua respondendo normalmente.
     */
    private void confirmOnDemandInNewTransaction(Long id) {
        DefaultTransactionDefinition definition = new DefaultTransactionDefinition();
        definition.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        new TransactionTemplate(transactionManager, definition).executeWithoutResult(status -> {
            RunRegistration registration = registrationRepository.findByIdForUpdate(id).orElse(null);
            if (registration == null || !"PENDENTE".equals(registration.getStatus())) {
                return;
            }
            boolean approved = registration.getPaymentRef() != null
                && paymentGateway.approvedExternalReference(registration.getPaymentRef())
                    .map(externalRef -> registration.getId().toString().equals(externalRef))
                    .orElse(false);
            if (!approved) {
                approved = paymentGateway.hasApprovedPaymentFor(registration.getId().toString());
            }
            if (approved) {
                confirmViaGateway(registration,
                    () -> paymentGateway.approvedNetReceivedForReference(registration.getId().toString()));
            }
        });
    }

    /**
     * Chamado pelo webhook do gateway: consulta o status real do pagamento e,
     * se aprovado, confirma a inscrição (idempotente).
     */
    @Transactional
    public void confirmPayment(String paymentId) {
        if (!paymentGateway.isEnabled() || paymentId == null || paymentId.isBlank()) {
            return;
        }
        String externalRef = paymentGateway.approvedExternalReference(paymentId).orElse(null);
        // Doações avulsas usam external_reference "DON-<id>".
        if (externalRef != null && externalRef.startsWith("DON-")) {
            try {
                donationService.confirmCardPayment(Long.valueOf(externalRef.substring(4)),
                    paymentGateway.approvedNetReceived(paymentId).orElse(null));
            } catch (NumberFormatException ignored) {
                // referência inesperada — ignora.
            }
            return;
        }
        Long registrationId = parseLong(externalRef);
        if (registrationId != null) {
            var direct = registrationRepository.findByIdForUpdate(registrationId)
                .filter(r -> "PENDENTE".equals(r.getStatus()));
            // Inscrição legada: o external_reference numérico pode ser de
            // um pagamento do banco antigo pertencente a outra pessoa —
            // não confirmar direto, resolve pelo pagador abaixo.
            if (direct.isPresent() && !Boolean.TRUE.equals(direct.get().getLegacy())) {
                RunRegistration r = direct.get();
                r.setPaymentRef(paymentId);
                confirmViaGateway(r, () -> paymentGateway.approvedNetReceived(paymentId));
                return;
            }
            // A referência aponta para inscrição existente que não está
            // pendente (paga/cancelada): o dinheiro é dela — não reatribuir.
            // Legado também não bloqueia: o ID pode ser homônimo de outra
            // inscrição do banco antigo, então segue para o pagador.
            if (registrationRepository.findById(registrationId)
                    .filter(r -> !"CANCELADA".equals(r.getStatus()))
                    .filter(r -> !Boolean.TRUE.equals(r.getLegacy()))
                    .isPresent()) {
                return;
            }
        }
        // Referência vazia/inválida ou apontando para ID inexistente:
        // tenta atribuir pelo pagador (e-mail ou nome único).
        linkByPayer(paymentId);
    }

    /**
     * Atribuição automática por pagador: quando o external_reference não
     * resolve (vazio ou ID de banco antigo), casa o pagamento aprovado
     * com a única inscrição PENDENTE do e-mail/nome do pagador.
     * Ambíguo ou sem candidato → fica para reconciliação manual.
     */
    private void linkByPayer(String paymentId) {
        if (!(paymentGateway instanceof MercadoPagoGateway mp) || !mp.isEnabled()) {
            return;
        }
        if (registrationRepository.findByPaymentRef(paymentId).isPresent()) {
            return; // pagamento já baixado em outra inscrição
        }
        mp.approvedPayerForPayment(paymentId).ifPresent(payer -> {
            List<RunRegistration> pendentes = registrationRepository.findByStatus("PENDENTE");
            RunRegistration target = null;
            if (payer.email() != null) {
                List<RunRegistration> byEmail = pendentes.stream()
                    .filter(r -> payer.email().equalsIgnoreCase(
                        r.getEmail() != null ? r.getEmail() : ""))
                    .toList();
                if (byEmail.size() == 1) {
                    target = byEmail.get(0);
                } else if (byEmail.size() > 1) {
                    audit("RUN_PAYMENT_LINK_SKIPPED", null,
                        "paymentRef=" + paymentId + ",e-mail ambíguo=" + payer.email());
                    return;
                }
            }
            if (target == null && payer.name() != null) {
                Set<String> wanted = nameTokens(payer.name());
                if (!wanted.isEmpty()) {
                    List<RunRegistration> byName = pendentes.stream()
                        .filter(r -> {
                            Set<String> have = nameTokens(r.getFullName());
                            return !have.isEmpty()
                                && (have.containsAll(wanted) || wanted.containsAll(have));
                        })
                        .toList();
                    if (byName.size() == 1) {
                        target = byName.get(0);
                    } else if (byName.size() > 1) {
                        audit("RUN_PAYMENT_LINK_SKIPPED", null,
                            "paymentRef=" + paymentId + ",nome ambíguo=" + payer.name());
                        return;
                    }
                }
            }
            if (target == null) {
                audit("RUN_PAYMENT_LINK_SKIPPED", null,
                    "paymentRef=" + paymentId + ",sem inscrito compatível"
                        + (payer.email() != null ? ",email=" + payer.email() : "")
                        + (payer.name() != null ? ",nome=" + payer.name() : ""));
                notifyOrphanPayment(mp, paymentId, payer);
                return;
            }
            final RunRegistration chosen = target;
            mp.approvedPaymentInfoById(paymentId).ifPresent(info -> {
                chosen.setPaymentRef(paymentId);
                audit("RUN_PAYMENT_LINKED_BY_PAYER", chosen.getId(),
                    "paymentRef=" + paymentId
                        + (payer.email() != null ? ",payerEmail=" + payer.email() : "")
                        + (payer.name() != null ? ",payerName=" + payer.name() : ""));
                applyGatewayPayment(chosen, info);
            });
        });
    }

    /**
     * Pagamento aprovado no MP sem inscrição correspondente no banco —
     * avisa a equipe para vincular manualmente antes que o dinheiro fique órfão.
     */
    private void notifyOrphanPayment(MercadoPagoGateway mp, String paymentId,
                                     MercadoPagoGateway.PayerInfo payer) {
        Set<String> recipients = Set.of(TEAM_ALERT_EMAIL);
        try {
            mp.approvedPaymentInfoById(paymentId)
                .ifPresent(info -> emailSender.sendToMany(recipients.toArray(String[]::new),
                    "Atenção: pagamento do Run sem inscrição correspondente",
                    """
                    Um pagamento foi aprovado no Mercado Pago mas não foi possível
                    identificar a inscrição correspondente no sistema.

                    Pagamento MP: %s
                    Valor bruto: R$ %s
                    Método: %s
                    Referência externa: %s
                    Pagador: %s <%s>

                    Ação necessária: abra /inscritosrum → "Pagamentos no MP" e
                    vincule o pagamento à inscrição correta ("Colar ID do pagto.")
                    ou cadastre a inscrição se a pessoa não estiver na lista.
                    """.formatted(
                        info.paymentId(),
                        info.amount() != null ? info.amount().toPlainString() : "?",
                        info.paymentMethod() != null ? info.paymentMethod() : "?",
                        info.externalReference() != null ? info.externalReference() : "—",
                        payer.name() != null ? payer.name() : "—",
                        payer.email() != null ? payer.email() : "—")));
        } catch (RuntimeException exception) {
            log.warn("Pagamento órfão detectado mas e-mail à equipe não foi enviado.");
        }
    }

    private static Set<String> nameTokens(String name) {
        if (name == null || name.isBlank()) {
            return Set.of();
        }
        String normalized = java.text.Normalizer.normalize(name, java.text.Normalizer.Form.NFD)
            .replaceAll("\\p{M}", "").toLowerCase(java.util.Locale.ROOT);
        Set<String> tokens = new java.util.LinkedHashSet<>();
        for (String token : normalized.split("[^a-z0-9]+")) {
            if (token.length() >= 2) {
                tokens.add(token);
            }
        }
        return tokens;
    }

    /** Confirmação manual (PIX com comprovante) feita por admin enquanto não houver gateway. */
    @Transactional
    public RunStatusResponse markPaidManually(Long id) {
        RunRegistration registration = registrationRepository.findByIdForUpdate(id)
            .orElseThrow(() -> new ResourceNotFoundException("Inscrição não encontrada"));
        if ("PAGA".equals(registration.getStatus())) {
            // Idempotente: não gera doação duplicada na arrecadação.
            return toStatus(registration);
        }
        // PIX manual/comprovante: sem taxa de gateway — líquido = bruto.
        markPaid(registration, registration.totalCharged());
        return toStatus(registration);
    }

    /**
     * Sincroniza com o Mercado Pago: se já existe pagamento aprovado com a
     * referência da inscrição, confirma na hora (cobre webhook atrasado/ausente).
     * Fallback: pagamentos antigos podem ter external_reference de um ID
     * anterior à migração de banco — nesse caso casa pelo e-mail do pagador.
     */
    @Transactional
    public AdminRunRegistrationResponse syncPayment(Long id) {
        RunRegistration registration = registrationRepository.findByIdForUpdate(id)
            .orElseThrow(() -> new ResourceNotFoundException("Inscrição não encontrada"));
        if ("PENDENTE".equals(registration.getStatus()) && paymentGateway.isEnabled()) {
            RunPaymentGateway.ApprovedPaymentInfo byRef = paymentGateway
                .approvedPaymentInfoForReference(registration.getId().toString()).orElse(null);
            if (byRef != null) {
                registration.setPaymentRef(byRef.paymentId());
                applyGatewayPayment(registration, byRef);
            } else if (paymentGateway instanceof MercadoPagoGateway mp) {
                mp.approvedPaymentForRegistrant(registration.getEmail(), registration.getFullName())
                    .ifPresent(match -> {
                    // Segurança: se a referência do pagamento aponta para uma
                    // inscrição ativa existente, o dinheiro é dela — não confirmar aqui.
                    Long refId = parseLong(match.externalReference());
                    boolean belongsToOther = refId != null
                        && registrationRepository.findById(refId)
                            .map(r -> !"CANCELADA".equals(r.getStatus()))
                            .orElse(false);
                    if (belongsToOther) {
                        audit("RUN_SYNC_PAYMENT_SKIPPED", registration.getId(),
                            "paymentRef=" + match.paymentId() + " pertence à inscrição #" + refId);
                        return;
                    }
                    registration.setPaymentRef(match.paymentId());
                    audit("RUN_PAYMENT_SYNCED_BY_PAYER", registration.getId(),
                        "paymentRef=" + match.paymentId() + ",externalRef=" + match.externalReference());
                    applyGatewayPayment(registration, new RunPaymentGateway.ApprovedPaymentInfo(
                        match.paymentId(), match.netAmount(), match.paymentMethod(),
                        match.amount(), match.externalReference()));
                });
            }
        }
        return toAdmin(registrationRepository.save(registration));
    }

    /** Aplica método real, doação extra implícita (legado) e baixa do pagamento aprovado. */
    private void applyGatewayPayment(RunRegistration registration,
                                     RunPaymentGateway.ApprovedPaymentInfo info) {
        if (info.paymentMethod() != null && !info.paymentMethod().isBlank()
                && !info.paymentMethod().equals(registration.getPaymentMethod())) {
            audit("RUN_PAYMENT_METHOD_CORRECTED", registration.getId(),
                "de=" + registration.getPaymentMethod() + ",para=" + info.paymentMethod());
            registration.setPaymentMethod(info.paymentMethod());
        }
        applyLegacyExtraDonation(registration, info.amount());
        markPaid(registration, info.netAmount() != null ? info.netAmount() : estimateNet(registration));
    }

    /**
     * Inscrição legada: o valor bruto cobrado no MP antigo pode incluir
     * doação extra além da inscrição — a diferença vira extraDonation,
     * para a doação financeira registrar o total real pago.
     */
    private void applyLegacyExtraDonation(RunRegistration registration, BigDecimal gross) {
        if (!Boolean.TRUE.equals(registration.getLegacy()) || gross == null) {
            return;
        }
        BigDecimal base = registration.getAmount() != null ? registration.getAmount() : BigDecimal.ZERO;
        // No cartão o bruto inclui a taxa de R$7 que cobre o gateway —
        // não é doação extra.
        if ("CARTAO".equals(registration.getPaymentMethod())) {
            base = base.add(RunRegistration.CARD_SURCHARGE);
        }
        BigDecimal extra = gross.subtract(base);
        if (extra.signum() > 0
                && (registration.getExtraDonation() == null
                    || registration.getExtraDonation().signum() <= 0)) {
            registration.setExtraDonation(extra);
            audit("RUN_EXTRA_DONATION_IMPORTED", registration.getId(), "extra=" + extra.toPlainString());
        }
    }

    private static String sha256Hex(String value) {
        try {
            return java.util.HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static Long parseLong(String value) {
        try {
            return value == null ? null : Long.valueOf(value.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /** Últimos pagamentos aprovados no Mercado Pago (conferência admin). */
    @Transactional(readOnly = true)
    public List<MpPaymentSummary> listMpPayments() {
        if (paymentGateway instanceof MercadoPagoGateway mp) {
            return mp.recentApprovedPayments();
        }
        return List.of();
    }

    /**
     * Importação em massa de inscrições e doações avulsas — usada para
     * reconstruir o banco após migração. Aceita ID original explícito
     * (preserva external_reference do Mercado Pago) quando livre.
     * Registros PAGA geram doação e disparam os e-mails de QR.
     */
    @Transactional
    public RunImportResult importRegistrations(RunImportRequest request) {
        SUPPRESS_EMAILS.set(Boolean.TRUE.equals(request.silent()));
        try {
            return doImportRegistrations(request);
        } finally {
            SUPPRESS_EMAILS.remove();
        }
    }

    private RunImportResult doImportRegistrations(RunImportRequest request) {
        List<String> errors = new ArrayList<>();
        int created = 0;
        int updated = 0;
        int skipped = 0;
        if (request.registrations() != null) {
            for (RunImportRow row : request.registrations()) {
                try {
                    int outcome = importOne(row);
                    if (outcome == 1) {
                        created++;
                    } else if (outcome == 2) {
                        updated++;
                    } else {
                        skipped++;
                    }
                } catch (Exception e) {
                    errors.add((row.fullName() != null ? row.fullName() : "?") + ": " + e.getMessage());
                }
            }
        }
        if (request.donations() != null) {
            for (RunImportDonation d : request.donations()) {
                try {
                    if (d.amount() == null || d.amount().compareTo(BigDecimal.ZERO) <= 0) {
                        throw new IllegalArgumentException("valor inválido");
                    }
                    String donor = trimToNull(d.donorName());
                    String obs = trimToNull(d.observation());
                    // Referência estável por conteúdo: reimportar não duplica a doação.
                    String ref = "IMPORT-" + sha256Hex(
                        d.amount().toPlainString() + "|" + (donor == null ? "" : donor.toLowerCase())
                            + "|" + (obs == null ? "" : obs.toLowerCase()));
                    if (donationRepository.findByExternalReference(ref).isPresent()) {
                        skipped++;
                        continue;
                    }
                    Donation donation = new Donation();
                    donation.setType(DonationType.FINANCEIRA);
                    donation.setAmount(d.amount());
                    donation.setDonorName(donor);
                    donation.setDonorContact(trimToNull(d.donorContact()));
                    donation.setObservation(obs);
                    donation.setExternalReference(ref);
                    donation.setStatus(DonationStatus.PAGA);
                    donation.setConfirmationDate(LocalDateTime.now());
                    donationRepository.save(donation);
                    created++;
                } catch (Exception e) {
                    errors.add("Doação " + (d.donorName() != null ? d.donorName() : "?") + ": " + e.getMessage());
                }
            }
        }
        // Garante que a sequence não colida com IDs explícitos importados.
        jdbcTemplate.execute(
            "SELECT setval(pg_get_serial_sequence('run_registrations','id'), "
                + "COALESCE((SELECT MAX(id) FROM run_registrations), 1))");
        audit("RUN_IMPORT", null,
            "created=" + created + ",updated=" + updated + ",skipped=" + skipped
                + ",errors=" + errors.size());
        return new RunImportResult(created, updated, skipped, errors);
    }

    /**
     * Retorna 1=criado, 2=perfil atualizado (e-mail já existia), 0=pulado.
     * No update só dados de perfil são tocados — status/pagamento intactos,
     * para não afetar quem se cadastrou depois da migração.
     */
    private int importOne(RunImportRow row) {
        String name = trimToNull(row.fullName());
        if (name == null) {
            throw new IllegalArgumentException("nome obrigatório");
        }
        String modality = row.modality() != null ? row.modality().trim().toUpperCase() : "";
        if (!MODALITIES.contains(modality)) {
            throw new IllegalArgumentException("modalidade inválida (use 3KM ou 7KM)");
        }
        String status = row.status() != null ? row.status().trim().toUpperCase() : "PENDENTE";
        if (!status.equals("PENDENTE") && !status.equals("PAGA")) {
            throw new IllegalArgumentException("status inválido (use PENDENTE ou PAGA)");
        }
        String method = row.paymentMethod() != null && !row.paymentMethod().isBlank()
            ? row.paymentMethod().trim().toUpperCase() : "PIX";
        if (!method.equals("PIX") && !method.equals("CARTAO")) {
            throw new IllegalArgumentException("método inválido (PIX ou CARTAO)");
        }
        String emailNorm = trimToNull(row.email());
        String phoneDigits = digits(trimToNull(row.phone()));
        if (blockedPhoneService.isBlocked(row.phone())) {
            return 0; // telefone bloqueado — ignora a linha
        }

        // E-mail já cadastrado → atualiza só o perfil (nome/telefone/nascimento/
        // modalidade/camisa). Status, pagamento e refs nunca são tocados.
        if (emailNorm != null) {
            List<RunRegistration> byEmail = registrationRepository
                .findAllByEmailIgnoreCaseOrderByIdAsc(emailNorm).stream()
                .filter(r -> !"CANCELADA".equals(r.getStatus()))
                .toList();
            if (byEmail.size() > 1) {
                return 0; // ambíguo — não escolhe sozinho
            }
            if (byEmail.size() == 1) {
                RunRegistration existing = byEmail.get(0);
                existing.setFullName(name);
                if (trimToNull(row.phone()) != null) {
                    existing.setPhone(trimToNull(row.phone()));
                }
                if (row.birthDate() != null) {
                    existing.setBirthDate(row.birthDate());
                }
                existing.setModality(modality);
                if (trimToNull(row.shirtSize()) != null) {
                    existing.setShirtSize(trimToNull(row.shirtSize()));
                }
                registrationRepository.save(existing);
                audit("RUN_REGISTRATION_PROFILE_UPDATED", existing.getId(), "via=import");
                return 2;
            }
        }

        boolean duplicate = registrationRepository.findByStatusNot("CANCELADA").stream()
            .anyMatch(r -> (phoneDigits != null && phoneDigits.equals(digits(trimToNull(r.getPhone())))));
        if (duplicate) {
            return 0;
        }
        Long explicitId = row.originalId();
        if (explicitId != null && registrationRepository.existsById(explicitId)) {
            throw new IllegalArgumentException("ID " + explicitId + " já existe");
        }
        Long newId = explicitId != null ? explicitId
            : jdbcTemplate.queryForObject("SELECT nextval('run_registrations_id_seq')", Long.class);
        boolean paid = status.equals("PAGA");
        String checkin = paid ? UUID.randomUUID().toString().replace("-", "") : null;
        jdbcTemplate.update(
            "INSERT INTO run_registrations (id, full_name, email, phone, birth_date, modality,"
                + " shirt_size, amount, payment_method, status, paid_at, net_amount,"
                + " checkin_code, access_key, legacy, created_at)"
                + " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            newId, name, emailNorm, trimToNull(row.phone()), row.birthDate(), modality,
            trimToNull(row.shirtSize()), RunPaymentGateway.reais(priceCents()), method, status,
            paid ? LocalDateTime.now() : null, null, checkin,
            UUID.randomUUID().toString().replace("-", ""), true, row.createdAt() != null ? row.createdAt() : LocalDateTime.now());
        if (paid) {
            RunRegistration saved = registrationRepository.findById(newId).orElseThrow();
            markPaid(saved, estimateNet(saved));
        }
        return 1;
    }

    /**
     * Vincula à inscrição pendente o pagamento aprovado que ficou preso a
     * OUTRA inscrição (ex.: a pessoa pagou pelo link/código de outra).
     * A inscrição de origem precisa estar estornada/cancelada antes.
     */
    @Transactional
    public AdminRunRegistrationResponse claimPayment(Long id, Long fromId) {
        RunRegistration target = registrationRepository.findByIdForUpdate(id)
            .orElseThrow(() -> new ResourceNotFoundException("Inscrição não encontrada"));
        if (!"PENDENTE".equals(target.getStatus())) {
            throw new ConflictException("Só é possível vincular pagamento a inscrição pendente.");
        }
        RunRegistration source = registrationRepository.findByIdForUpdate(fromId)
            .orElseThrow(() -> new ResourceNotFoundException("Inscrição de origem não encontrada"));
        if ("PAGA".equals(source.getStatus())) {
            throw new ConflictException("Estorne o pagamento da inscrição de origem antes de vincular.");
        }
        if (!paymentGateway.isEnabled()) {
            throw new ConflictException("Gateway de pagamento indisponível no momento.");
        }
        RunPaymentGateway.ApprovedPaymentInfo info = paymentGateway
            .approvedPaymentInfoForReference(source.getId().toString())
            .orElseThrow(() -> new ConflictException(
                "Nenhum pagamento aprovado encontrado no Mercado Pago para a inscrição #" + fromId + "."));
        target.setPaymentRef(info.paymentId());
        if (info.paymentMethod() != null && !info.paymentMethod().isBlank()) {
            target.setPaymentMethod(info.paymentMethod());
        }
        source.setPaymentRef(null);
        registrationRepository.save(source);
        audit("RUN_PAYMENT_CLAIMED", target.getId(),
            "from=" + fromId + ",paymentRef=" + info.paymentId()
                + ",method=" + target.getPaymentMethod());
        applyLegacyExtraDonation(target, info.amount());
        markPaid(target, info.netAmount() != null ? info.netAmount() : estimateNet(target));
        return toAdmin(registrationRepository.save(target));
    }

    /**
     * Vínculo manual: o admin informa o ID do pagamento aprovado no MP
     * (conferido na lista "Pagamentos no MP") e ele é baixado na inscrição.
     * Usado na reconstrução do banco antigo, quando o external_reference
     * é de um ID do Neon e o pagador PIX não expõe e-mail/nome.
     */
    @Transactional
    public AdminRunRegistrationResponse linkPayment(Long id, String paymentId) {
        RunRegistration target = registrationRepository.findByIdForUpdate(id)
            .orElseThrow(() -> new ResourceNotFoundException("Inscrição não encontrada"));
        if (!"PENDENTE".equals(target.getStatus())) {
            throw new ConflictException("Só é possível vincular pagamento a inscrição pendente.");
        }
        applyMpLink(target, paymentId);
        return toAdmin(registrationRepository.save(target));
    }

    /** Valida o pagamento no MP e baixa na inscrição informada. */
    private void applyMpLink(RunRegistration target, String paymentId) {
        if (!(paymentGateway instanceof MercadoPagoGateway mp) || !mp.isEnabled()) {
            throw new ConflictException("Gateway de pagamento indisponível no momento.");
        }
        RunPaymentGateway.ApprovedPaymentInfo info = mp.approvedPaymentInfoById(paymentId)
            .orElseThrow(() -> new ConflictException(
                "Pagamento não encontrado ou não aprovado no Mercado Pago."));
        String external = info.externalReference();
        // Referência vazia/não numérica também é aceita no vínculo manual
        // (pagamentos antigos sem external_reference) — o admin confere
        // data/valor na lista do MP antes de vincular.
        Long refId = external != null && external.matches("\\d+")
            ? Long.valueOf(external) : null;
        if (refId != null && !refId.equals(target.getId())) {
            // Em pagamentos antigos a referência é um ID do Neon, sem
            // correspondência confiável com os IDs novos — não bloqueia
            // só por status. A trava real contra contagem dupla é o
            // paymentRef único verificado abaixo.
            registrationRepository.findById(refId)
                .filter(r -> "PAGA".equals(r.getStatus())
                    && info.paymentId() != null
                    && info.paymentId().equals(r.getPaymentRef()))
                .ifPresent(r -> {
                    throw new ConflictException(
                        "Esse pagamento já está baixado na inscrição #" + refId + " (" + r.getFullName() + ").");
                });
        }
        // O mesmo paymentId nunca pode ser baixado em duas inscrições.
        registrationRepository.findByPaymentRef(info.paymentId())
            .filter(r -> !r.getId().equals(target.getId()))
            .ifPresent(r -> {
                throw new ConflictException(
                    "Esse pagamento já está vinculado à inscrição #" + r.getId() + " (" + r.getFullName() + ").");
            });
        target.setPaymentRef(info.paymentId());
        audit("RUN_PAYMENT_LINKED_MANUAL", target.getId(),
            "paymentRef=" + info.paymentId() + ",externalRef=" + external);
        applyGatewayPayment(target, info);
    }

    /**
     * Reconciliação em massa: uma linha por pessoa —
     * "email;ID_DO_PAGAMENTO_MP" vincula ao Mercado Pago;
     * "email;MANUAL" confirma PIX direto (bruto = líquido, sem taxa).
     * Cada linha é independente: erro em uma não impede as demais.
     */
    @Transactional
    public RunImportResult reconcilePayments(RunReconcileRequest request) {
        SUPPRESS_EMAILS.set(Boolean.TRUE.equals(request.silent()));
        try {
            return doReconcilePayments(request);
        } finally {
            SUPPRESS_EMAILS.remove();
        }
    }

    private RunImportResult doReconcilePayments(RunReconcileRequest request) {
        int confirmed = 0;
        int skipped = 0;
        List<String> errors = new ArrayList<>();
        for (RunReconcileRow row : request.rows()) {
            String email = row.email() != null ? row.email().trim() : "";
            String ref = row.paymentRef() != null ? row.paymentRef().trim() : "";
            try {
                if (email.isEmpty()) {
                    errors.add("(vazio): informe o e-mail");
                    continue;
                }
                List<RunRegistration> matches = registrationRepository
                    .findAllByEmailIgnoreCaseOrderByIdAsc(email);
                if (matches.isEmpty()) {
                    errors.add(email + ": inscrição não encontrada");
                    continue;
                }
                RunRegistration target = matches.stream()
                    .filter(r -> "PENDENTE".equals(r.getStatus()))
                    .findFirst()
                    .orElse(null);
                if (target == null) {
                    skipped++;
                    continue; // já paga/cancelada — nada a fazer
                }
                RunRegistration locked = registrationRepository.findByIdForUpdate(target.getId())
                    .orElseThrow(() -> new ResourceNotFoundException("Inscrição não encontrada"));
                if ("MANUAL".equalsIgnoreCase(ref)) {
                    // PIX direto/comprovante: líquido = valor da inscrição.
                    if (!"PIX".equals(locked.getPaymentMethod())) {
                        locked.setPaymentMethod("PIX");
                    }
                    audit("RUN_PAYMENT_MANUAL_CONFIRMED", locked.getId(), "via=reconcile");
                    markPaid(locked, locked.totalCharged());
                } else if (!ref.isEmpty()) {
                    applyMpLink(locked, ref);
                    registrationRepository.save(locked);
                } else {
                    errors.add(email + ": informe o ID do pagamento MP ou MANUAL");
                    continue;
                }
                confirmed++;
            } catch (RuntimeException e) {
                errors.add(email + ": " + e.getMessage());
            }
        }
        return new RunImportResult(confirmed, 0, skipped, errors);
    }

    /**
     * Cria uma nova inscrição PENDENTE copiando os dados de outra —
     * usado quando a inscrição original precisa ser excluída (ex.:
     * pagamento atribuído à pessoa errada).
     */
    @Transactional
    public AdminRunRegistrationResponse recadastrar(Long id) {
        RunRegistration source = registrationRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Inscrição não encontrada"));
        RunRegistration copy = new RunRegistration();
        copy.setFullName(source.getFullName());
        copy.setEmail(source.getEmail());
        copy.setPhone(source.getPhone());
        copy.setBirthDate(source.getBirthDate());
        copy.setModality(source.getModality());
        copy.setShirtSize(source.getShirtSize());
        copy.setAmount(source.getAmount());
        copy.setExtraDonation(source.getExtraDonation());
        copy.setPaymentMethod(source.getPaymentMethod());
        copy.setStatus("PENDENTE");
        copy.setAccessKey(UUID.randomUUID().toString().replace("-", ""));
        RunRegistration saved = registrationRepository.save(copy);
        audit("RUN_REGISTRATION_RECREATED", saved.getId(),
            "from=" + id + ",name=" + saved.getFullName());
        return toAdmin(saved);
    }

    /** Edição de dados cadastrais pela equipe (nome, contato, tamanho da camisa). */
    @Transactional
    public AdminRunRegistrationResponse update(Long id, UpdateRunRegistrationRequest request) {
        RunRegistration registration = registrationRepository.findByIdForUpdate(id)
            .orElseThrow(() -> new ResourceNotFoundException("Inscrição não encontrada"));
        if (request.fullName() == null || request.fullName().isBlank()) {
            throw new IllegalArgumentException("Nome é obrigatório.");
        }
        registration.setFullName(request.fullName().trim());
        registration.setEmail(trimToNull(request.email()));
        registration.setPhone(trimToNull(request.phone()));
        registration.setShirtSize(trimToNull(request.shirtSize()));
        if (request.modality() != null && !request.modality().isBlank()) {
            String modality = request.modality().trim().toUpperCase();
            if (!MODALITIES.contains(modality)) {
                throw new IllegalArgumentException("Modalidade inválida — escolha 3KM ou 7KM.");
            }
            registration.setModality(modality);
        }
        audit("RUN_REGISTRATION_UPDATED", registration.getId(),
            "name=" + registration.getFullName() + ",shirt=" + registration.getShirtSize());
        return toAdmin(registrationRepository.save(registration));
    }

    /** Envia e-mail de retentativa para inscrito pendente (instabilidade no pagamento). */
    @Transactional
    public void sendRetryEmail(Long id) {
        RunRegistration registration = registrationRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Inscrição não encontrada"));
        if (registration.getEmail() == null || registration.getEmail().isBlank()) {
            throw new ConflictException("Inscrição sem e-mail — avise pelo WhatsApp.");
        }
        String statusUrl = frontendBaseUrl + "/run/inscricao/" + registration.getId()
            + "?key=" + registration.getAccessKey();
        emailSender.sendToMany(new String[]{registration.getEmail()},
            "Sua inscrição no Mercado Solidário Run — pagamento",
            """
            Olá, %s!

            Sentimos muito pela instabilidade no pagamento da sua inscrição
            no Mercado Solidário Run (%s). O problema já foi corrigido.

            PRIMEIRO, abra este link da sua inscrição:

            %s

            - Se você JÁ pagou: a confirmação acontece automaticamente
              nesta página e o QR code do kit chega aqui no seu e-mail.
            - Se ainda NÃO pagou: use o botão "Pagar agora" aqui nesta
              mesma página — sua inscrição continua valendo, não precisa
              se inscrever de novo (uma pessoa = uma inscrição).

            Sua vaga está garantida. Obrigado por correr com a gente!
            Equipe Mercado Solidário
            """.formatted(registration.getFullName(), registration.getModality(), statusUrl));
        audit("RUN_RETRY_EMAIL_SENT", registration.getId(), "to=" + registration.getEmail());
    }

    /**
     * Gera link de checkout do gateway para inscrição pendente (ex.: cartão
     * que estava indisponível na inscrição). Retorna a URL e também envia
     * por e-mail ao inscrito quando houver e-mail cadastrado.
     */
    @Transactional
    public String paymentLink(Long id) {
        RunRegistration registration = registrationRepository.findByIdForUpdate(id)
            .orElseThrow(() -> new ResourceNotFoundException("Inscrição não encontrada"));
        if (!"PENDENTE".equals(registration.getStatus())) {
            throw new ConflictException("Só é possível gerar link para inscrição pendente.");
        }
        if (!paymentGateway.isEnabled()) {
            throw new ConflictException("Gateway de pagamento indisponível no momento.");
        }
        RunPaymentGateway.Charge charge = paymentGateway.createCardCheckout(registration)
            .orElseThrow(() -> new ConflictException("Não foi possível gerar o link de pagamento — tente novamente."));
        registration.setPaymentRef(charge.paymentRef());
        registrationRepository.save(registration);
        audit("RUN_PAYMENT_LINK_CREATED", registration.getId(),
            "method=" + registration.getPaymentMethod() + ",ref=" + charge.paymentRef());

        if (registration.getEmail() != null && !registration.getEmail().isBlank()) {
            try {
                emailSender.sendToMany(new String[]{registration.getEmail()},
                    "Link de pagamento — Mercado Solidário Run",
                    """
                    Olá, %s!

                    Aqui está o link para concluir o pagamento da sua inscrição
                    no Mercado Solidário Run (%s — R$ %s):

                    %s

                    Assim que o pagamento for aprovado, o QR code do seu kit
                    chega automaticamente neste e-mail.

                    Obrigado por correr com a gente!
                    Equipe Mercado Solidário
                    """.formatted(registration.getFullName(), registration.getModality(),
                        registration.amountDue().toPlainString(), charge.checkoutUrl()));
            } catch (RuntimeException exception) {
                log.warn("Link de pagamento gerado mas e-mail não enviado.");
            }
        }
        return charge.checkoutUrl();
    }

    /**
     * Link de pagamento self-service: a pessoa abre o link do e-mail de
     * retentativa, cai na tela de status e pode gerar uma nova cobrança
     * (a chave de acesso da inscrição funciona como credencial).
     */
    @Transactional
    public RunPaymentGateway.Charge publicPaymentLink(Long id, String key) {
        return publicPaymentLink(id, key, null);
    }

    /**
     * Gera cobrança para inscrição pendente. Se `method` for informado
     * (PIX/CARTAO) e diferente do método atual, a inscrição é atualizada —
     * permite ao próprio inscrito trocar a forma de pagamento.
     */
    public RunPaymentGateway.Charge publicPaymentLink(Long id, String key, String method) {
        RunRegistration registration = registrationRepository.findByIdForUpdate(id)
            .orElseThrow(() -> new ResourceNotFoundException("Inscrição não encontrada"));
        if (key == null || registration.getAccessKey() == null
                || !registration.getAccessKey().equals(key)) {
            throw new ResourceNotFoundException("Inscrição não encontrada");
        }
        if (!"PENDENTE".equals(registration.getStatus())) {
            throw new ConflictException("Esta inscrição não está pendente de pagamento.");
        }
        if (method != null && !method.isBlank()) {
            String requested = method.trim().toUpperCase();
            if (!requested.equals("PIX") && !requested.equals("CARTAO")) {
                throw new IllegalArgumentException("Forma de pagamento inválida — PIX ou cartão.");
            }
            if (!requested.equals(registration.getPaymentMethod())) {
                registration.setPaymentMethod(requested);
                registration.setPaymentRef(null);
                registrationRepository.save(registration);
                audit("RUN_PAYMENT_METHOD_CHANGED", registration.getId(), "para=" + requested);
            }
        }
        if (!paymentGateway.isEnabled()) {
            throw new ConflictException("Pagamento online indisponível no momento — a equipe enviará as instruções pelo WhatsApp/e-mail.");
        }
        RunPaymentGateway.Charge charge = "PIX".equals(registration.getPaymentMethod())
            ? paymentGateway.createPixCharge(registration).orElse(null)
            : paymentGateway.createCardCheckout(registration).orElse(null);
        if (charge == null) {
            throw new ConflictException("Não foi possível gerar o link de pagamento — tente novamente em instantes.");
        }
        registration.setPaymentRef(charge.paymentRef());
        registrationRepository.save(registration);
        audit("RUN_PUBLIC_PAYMENT_LINK", registration.getId(),
            "method=" + registration.getPaymentMethod());
        return charge;
    }

    /**
     * Dia 10/12: avisa por e-mail as inscrições ainda pendentes que a
     * vaga será liberada se o pagamento não for feito ainda hoje.
     */
    @Transactional
    public int warnPendingExpiry() {
        int sent = 0;
        for (RunRegistration r : registrationRepository.findByStatus("PENDENTE")) {
            if (r.getEmail() == null || r.getEmail().isBlank()) {
                continue;
            }
            String statusUrl = frontendBaseUrl + "/run/inscricao/" + r.getId()
                + "?key=" + r.getAccessKey();
            try {
                emailSender.sendToMany(new String[]{r.getEmail()},
                    "Último dia! Sua vaga no Mercado Solidário Run será liberada",
                    """
                    Olá, %s!

                    Sua inscrição no Mercado Solidário Run ainda está PENDENTE
                    de pagamento e as vagas estão quase esgotando.

                    ⚠️ HOJE, dia 10/12, é o ÚLTIMO DIA para pagar. Amanhã,
                    dia 11/12, as inscrições pendentes serão CANCELADAS e as
                    vagas reabrirão para o público geral.

                    A corrida é dia 13/12 (concentração 6h30, largada 7h) e a
                    entrega dos kits é dia 12/12, das 09h às 15h, na Rua
                    Bernardo de Vasconcellos, 604 — o pagamento precisa
                    estar feito para o seu kit ficar pronto.

                    Para pagar agora, abra seu link de inscrição:

                    %s

                    - Se você JÁ pagou: a confirmação acontece automaticamente.
                    - Se ainda NÃO pagou: use o botão "Pagar agora" — leva
                      menos de 2 minutos.

                    Depois de hoje não será mais possível garantir a vaga.
                    Obrigado por correr com a gente!
                    Equipe Mercado Solidário
                    """.formatted(r.getFullName(), statusUrl));
                sent++;
            } catch (RuntimeException exception) {
                log.warn("Aviso de expiração não enviado para inscrição {}.", r.getId(), exception);
            }
        }
        audit("RUN_PENDING_EXPIRY_WARNED", null, "sent=" + sent);
        return sent;
    }

    /**
     * Fim do dia 10/12: cancela todas as inscrições ainda PENDENTES —
     * só permanecem válidas as pagas. Libera as vagas na hora.
     */
    @Transactional
    public int expirePendingRegistrations() {
        List<RunRegistration> pendentes = registrationRepository.findByStatus("PENDENTE");
        for (RunRegistration r : pendentes) {
            r.setStatus("CANCELADA");
            audit("RUN_REGISTRATION_EXPIRED", r.getId(),
                "motivo=prazo de pagamento encerrado em 10/12,name=" + r.getFullName());
        }
        if (!pendentes.isEmpty()) {
            registrationRepository.saveAll(pendentes);
        }
        audit("RUN_PENDING_EXPIRED", null, "count=" + pendentes.size());
        return pendentes.size();
    }

    /**
     * Cancela inscrições PENDENTES criadas há mais de `maxAge` — a vaga
     * fica presa por no máximo esse tempo se a pessoa não pagar.
     */
    @Transactional
    public int expirePendingOlderThan(java.time.Duration maxAge, java.time.LocalDateTime now) {
        java.time.LocalDateTime cutoff = now.minus(maxAge);
        List<RunRegistration> stale = registrationRepository.findByStatus("PENDENTE").stream()
            .filter(r -> r.getCreatedAt() != null && r.getCreatedAt().isBefore(cutoff))
            .toList();
        for (RunRegistration r : stale) {
            r.setStatus("CANCELADA");
            audit("RUN_REGISTRATION_EXPIRED", r.getId(),
                "motivo=pendente ha mais de " + maxAge.toMinutes() + "min,name=" + r.getFullName());
        }
        if (!stale.isEmpty()) {
            registrationRepository.saveAll(stale);
        }
        return stale.size();
    }

    @Transactional
    public RunStatusResponse cancel(Long id) {
        RunRegistration registration = registrationRepository.findByIdForUpdate(id)
            .orElseThrow(() -> new ResourceNotFoundException("Inscrição não encontrada"));
        if ("PAGA".equals(registration.getStatus())) {
            throw new ConflictException("Inscrição já paga — não pode ser cancelada por aqui.");
        }
        registration.setStatus("CANCELADA");
        audit("RUN_REGISTRATION_CANCELLED", registration.getId(), "modality=" + registration.getModality());
        return toStatus(registrationRepository.save(registration));
    }

    /**
     * Estorna uma confirmação: volta a inscrição para PENDENTE e remove a
     * doação gerada na confirmação — usado quando o pagamento na verdade
     * pertence a outra inscrição (ex.: PIX copia-e-cola trocado).
     */
    @Transactional
    public RunStatusResponse revertPayment(Long id) {
        RunRegistration registration = registrationRepository.findByIdForUpdate(id)
            .orElseThrow(() -> new ResourceNotFoundException("Inscrição não encontrada"));
        if (!"PAGA".equals(registration.getStatus())) {
            throw new ConflictException("Só é possível estornar inscrição paga.");
        }
        revertToPending(registration);
        return toStatus(registrationRepository.save(registration));
    }

    /**
     * Estorna em cascata todas as inscrições PAGAS importadas (legacy):
     * volta cada uma para PENDENTE e remove a doação automática — usado
     * para reconstruir os pagamentos a partir do Mercado Pago real.
     */
    @Transactional
    public int estornarLegado() {
        int count = 0;
        for (RunRegistration registration : registrationRepository.findAll()) {
            if ("PAGA".equals(registration.getStatus()) && Boolean.TRUE.equals(registration.getLegacy())) {
                revertToPending(registration);
                registrationRepository.save(registration);
                count++;
            }
        }
        audit("RUN_LEGACY_REVERTED", null, "count=" + count);
        return count;
    }

    private void revertToPending(RunRegistration registration) {
        // Remove a doação criada na confirmação (mesmo doador, valor e data).
        donationRepository.findAll().stream()
            .filter(d -> d.getType() == DonationType.FINANCEIRA
                && d.getStatus() == DonationStatus.PAGA
                && registration.getFullName().equalsIgnoreCase(d.getDonorName())
                && registration.totalCharged().compareTo(d.getAmount()) == 0
                && registration.getPaidAt() != null
                && d.getConfirmationDate() != null
                && java.time.Duration.between(
                    d.getConfirmationDate(), registration.getPaidAt()).abs()
                    .compareTo(java.time.Duration.ofMinutes(10)) < 0)
            .findFirst()
            .ifPresent(donationRepository::delete);
        registration.setStatus("PENDENTE");
        registration.setPaidAt(null);
        registration.setNetAmount(null);
        registration.setPaymentRef(null);
        audit("RUN_REGISTRATION_PAYMENT_REVERTED", registration.getId(),
            "modality=" + registration.getModality() + ",name=" + registration.getFullName());
    }

    /** Exclui inscrição não paga (PENDENTE ou CANCELADA) — ex.: testes e tentativas duplicadas. */
    @Transactional
    public void delete(Long id) {
        RunRegistration registration = registrationRepository.findByIdForUpdate(id)
            .orElseThrow(() -> new ResourceNotFoundException("Inscrição não encontrada"));
        if ("PAGA".equals(registration.getStatus())) {
            throw new ConflictException("Inscrição paga não pode ser excluída — tem registro financeiro vinculado.");
        }
        audit("RUN_REGISTRATION_DELETED", registration.getId(),
            "modality=" + registration.getModality() + ",name=" + registration.getFullName());
        registrationRepository.delete(registration);
    }

    /** Verificação pública pelo QR: dados do inscrito + status + QR imagem. */
    @Transactional(readOnly = true)
    public RunVerifyResponse verify(String code) {
        RunRegistration registration = registrationRepository.findByCheckinCode(code)
            .orElseThrow(() -> new ResourceNotFoundException("Código de inscrição inválido."));
        String qr = pixPayloadGenerator.generateQrCodeDataUri(
            frontendBaseUrl + "/run/verificar/" + code);
        Integer bib = registration.getBibNumber();
        if (bib == null && "PAGA".equals(registration.getStatus())) {
            int pos = registrationRepository.findPaidIdsInBibOrder().indexOf(registration.getId());
            if (pos >= 0) bib = pos + 1;
        }
        return new RunVerifyResponse(
            registration.getId(), registration.getFullName(), registration.getModality(),
            registration.getShirtSize(), registration.getStatus(),
            registration.getKitDeliveredAt(), registration.getKitDeliveredBy(), bib,
            registration.getGender(), qr);
    }

    private String actor() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication != null ? authentication.getName() : "sistema";
    }

    /** Marca a retirada do kit (camisa + medalha) — usado pela equipe no local. */
    @Transactional
    public RunVerifyResponse markKitDelivered(String code) {
        RunRegistration registration = registrationRepository.findByCheckinCode(code)
            .orElseThrow(() -> new ResourceNotFoundException("Código de inscrição inválido."));
        if (!"PAGA".equals(registration.getStatus())) {
            throw new ConflictException("Inscrição não está paga — kit não liberado.");
        }
        if (registration.getKitDeliveredAt() != null) {
            throw new ConflictException("Kit já retirado em "
                + registration.getKitDeliveredAt() + ".");
        }
        registration.setKitDeliveredAt(LocalDateTime.now());
        registration.setKitDeliveredBy(actor());
        audit("RUN_KIT_DELIVERED", registration.getId(),
            "modality=" + registration.getModality() + ",by=" + actor());
        registrationRepository.save(registration);
        return verify(code);
    }

    @Transactional(readOnly = true)
    public List<AdminRunRegistrationResponse> listAll() {
        return registrationRepository.findAllByOrderByCreatedAtDesc().stream()
            .map(this::toAdmin)
            .toList();
    }

    private AdminRunRegistrationResponse toAdmin(RunRegistration r) {
        return new AdminRunRegistrationResponse(
            r.getId(), r.getFullName(), r.getEmail(), r.getPhone(), r.getModality(),
            r.getShirtSize(), r.getAmount(), r.getExtraDonation(), r.amountDue(),
            r.getPaymentMethod(), r.getStatus(),
            r.getPaidAt(), r.getCreatedAt(),
            r.getKitDeliveredAt(), r.getKitDeliveredBy(), r.getBirthDate(), r.getCheckinCode(),
            r.getPaymentRef(), r.getNetAmount());
    }

    /**
     * Confirma via gateway detectando a forma REAL de pagamento no MP
     * (cobre quem trocou cartão↔PIX dentro do checkout) e o líquido
     * exato; cai na estimativa de taxa quando o valor não vem.
     */
    private void confirmViaGateway(RunRegistration registration,
                                   java.util.function.Supplier<java.util.Optional<BigDecimal>> netLookup) {
        paymentGateway.approvedPaymentMethodForReference(registration.getId().toString())
            .ifPresent(method -> {
                if (!method.equals(registration.getPaymentMethod())) {
                    audit("RUN_PAYMENT_METHOD_CORRECTED", registration.getId(),
                        "de=" + registration.getPaymentMethod() + ",para=" + method);
                    registration.setPaymentMethod(method);
                }
            });
        markPaid(registration, netLookup.get().orElseGet(() -> estimateNet(registration)));
    }

    private void markPaid(RunRegistration registration, BigDecimal netAmount) {
        registration.setStatus("PAGA");
        registration.setPaidAt(LocalDateTime.now());
        registration.setNetAmount(netAmount);
        if (registration.getCheckinCode() == null) {
            registration.setCheckinCode(UUID.randomUUID().toString().replace("-", ""));
        }
        registrationRepository.save(registration);
        audit("RUN_REGISTRATION_PAID", registration.getId(),
            "modality=" + registration.getModality() + ",method=" + registration.getPaymentMethod()
                + ",ref=" + registration.getPaymentRef());

        // Entra na contagem de arrecadação como doação financeira paga.
        Donation donation = new Donation();
        donation.setType(DonationType.FINANCEIRA);
        donation.setAmount(registration.totalCharged());
        donation.setDonorName(registration.getFullName());
        donation.setDonorContact(registration.getEmail() != null
            ? registration.getEmail() : registration.getPhone());
        donation.setStatus(DonationStatus.PAGA);
        donation.setConfirmationDate(registration.getPaidAt());
        donation.setNetAmount(netAmount);
        donation.setObservation(runDonationLabel(registration));
        donationRepository.save(donation);

        notifyPaid(registration);
    }

    /** Discrimina na doação o que é inscrição do Run e o que é doação extra. */
    private String runDonationLabel(RunRegistration r) {
        String base = "Inscrição Mercado Solidário Run — " + r.getModality()
            + " (R$ " + (r.getAmount() != null ? r.getAmount().toPlainString() : "?") + ")";
        return r.getExtraDonation() != null && r.getExtraDonation().signum() > 0
            ? base + " + Doação extra (R$ " + r.getExtraDonation().toPlainString() + ")"
            : base;
    }

    private void notifyPaid(RunRegistration registration) {
        if (Boolean.TRUE.equals(SUPPRESS_EMAILS.get())) {
            return;
        }
        // Notificação à equipe vai só para o e-mail principal — os demais
        // avisos (pendência, pagamento órfão) continuam indo aos admins.
        Set<String> recipients = new LinkedHashSet<>();
        if (fromAddress != null && !fromAddress.isBlank()) {
            recipients.add(fromAddress);
        } else {
            recipients.add(TEAM_ALERT_EMAIL);
        }
        try {
            if (!recipients.isEmpty()) {
                emailSender.sendToMany(recipients.toArray(String[]::new),
                    "Inscrição paga - Mercado Solidário Run " + registration.getModality(),
                    """
                    Inscrição confirmada na corrida Mercado Solidário Run.

                    Nome: %s
                    Modalidade: %s
                    Tamanho da camisa: %s
                    Valor: R$ %s%s
                    Pagamento: %s%s
                    """.formatted(
                        registration.getFullName(),
                        registration.getModality(),
                        registration.getShirtSize() != null ? registration.getShirtSize() : "não informado",
                        registration.getAmount().toPlainString(),
                        registration.getExtraDonation() != null
                            ? " (+ R$ " + registration.getExtraDonation().toPlainString() + " de doação extra)"
                            : "",
                        registration.getPaymentMethod(),
                        registration.getPaymentRef() != null
                            ? " (ref. " + registration.getPaymentRef() + ")" : ""));
            }
        } catch (RuntimeException exception) {
            log.warn("Inscrição paga mas e-mail à equipe não foi enviado.");
        }
        try {
            sendQrEmail(registration);
        } catch (RuntimeException exception) {
            log.warn("Inscrição paga mas e-mail de confirmação não foi enviado.");
        }
    }

    /** Reenvia o e-mail com o QR de retirada — usado pela equipe quando o primeiro envio falhou. */
    @Transactional
    public void resendQrEmail(Long id) {
        RunRegistration registration = registrationRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Inscrição não encontrada"));
        if (!"PAGA".equals(registration.getStatus())) {
            throw new ConflictException("Só é possível reenviar o QR de inscrição paga.");
        }
        sendQrEmail(registration);
        audit("RUN_QR_EMAIL_RESENT", registration.getId(), "to=" + registration.getEmail());
    }

    private void sendQrEmail(RunRegistration registration) {
        if (registration.getEmail() == null || registration.getEmail().isBlank()) {
            log.warn("Inscrição {} sem e-mail — QR não enviado.", registration.getId());
            return;
        }
        String verifyUrl = frontendBaseUrl + "/run/verificar/" + registration.getCheckinCode();
        byte[] qrPng = pixPayloadGenerator.generateQrCodePng(verifyUrl);
        String subject = "Inscrição confirmada - Mercado Solidário Run";
        String body = """
            Olá, %s!

            Sua inscrição na corrida Mercado Solidário Run (%s) está CONFIRMADA.
            Obrigado por correr com a gente — sua inscrição se transforma em dignidade.

            Número da inscrição: %d
            Camisa: %s

            Seu QR de retirada do kit (camisa + medalha) vai em ANEXO
            neste e-mail — apresente-o na retirada. Se preferir, abra:
            %s
            """.formatted(registration.getFullName(), registration.getModality(),
                registration.getId(),
                registration.getShirtSize() != null ? registration.getShirtSize() : "não informado",
                verifyUrl);
        String attachmentName = "qrcode-inscricao-" + registration.getId() + ".png";
        emailSender.sendWithAttachment(registration.getEmail(), subject, body,
            attachmentName, qrPng, "image/png");
        // Cópia de confirmação para a equipe: prova de que o QR foi gerado/enviado.
        // Vai sempre para a caixa de monitoramento do projeto, além do MAIL_NOTIFY.
        Set<String> copyRecipients = new LinkedHashSet<>();
        copyRecipients.add("mevammercadosolidario@gmail.com");
        if (notifyAddress != null && !notifyAddress.isBlank()) {
            copyRecipients.add(notifyAddress);
        }
        copyRecipients.removeIf(addr -> addr.equalsIgnoreCase(registration.getEmail()));
        for (String copyTo : copyRecipients) {
            try {
                emailSender.sendWithAttachment(copyTo,
                    "[cópia] " + subject + " — " + registration.getFullName(),
                    body + "\n\n---\nCópia de confirmação: este QR foi enviado para "
                        + registration.getEmail() + ".",
                    attachmentName, qrPng, "image/png");
            } catch (RuntimeException exception) {
                log.warn("QR enviado ao inscrito mas cópia à equipe ({}) falhou.", copyTo);
            }
        }
    }

    /**
     * Estimativa de líquido quando o gateway não informa o valor exato:
     * PIX 0,99% · cartão 1x 4,98% (taxas do Mercado Pago informadas pela equipe).
     */
    private BigDecimal estimateNet(RunRegistration registration) {
        boolean pix = "PIX".equals(registration.getPaymentMethod());
        BigDecimal percent = new BigDecimal(pix ? "0.99" : "4.98");
        BigDecimal fee = registration.amountDue()
            .multiply(percent.movePointLeft(2))
            .setScale(2, java.math.RoundingMode.HALF_UP);
        return registration.amountDue().subtract(fee);
    }

    private long priceCents() {
        return settingRepository.findByKey(PRICE_KEY)
            .map(s -> {
                try { return Long.parseLong(s.getValue().trim()); }
                catch (Exception e) { return DEFAULT_PRICE_CENTS; }
            })
            .orElse(DEFAULT_PRICE_CENTS);
    }

    private int slots(String modality) {
        return settingRepository.findByKey("RUM_SLOTS_" + modality)
            .map(s -> {
                try { return Integer.parseInt(s.getValue().trim()); }
                catch (Exception e) { return 100; }
            })
            .orElse(100);
    }

    /** Teto total de vagas somando as modalidades (padrão 150). */
    private int totalSlots() {
        return settingRepository.findByKey("RUM_SLOTS_TOTAL")
            .map(s -> {
                try { return Integer.parseInt(s.getValue().trim()); }
                catch (Exception e) { return 150; }
            })
            .orElse(150);
    }

    private RunStatusResponse toStatus(RunRegistration r) {
        return new RunStatusResponse(r.getId(), r.getFullName(), r.getModality(),
            r.getShirtSize(), r.getStatus(), r.getAmount(), r.getPaidAt(),
            r.getCheckinCode(), r.getKitDeliveredAt(), r.getKitDeliveredBy(),
            r.getPaymentMethod());
    }

    private void audit(String action, Long entityId, String details) {
        AuditLog entry = new AuditLog();
        entry.setAction(action);
        entry.setEntityType("RunRegistration");
        entry.setEntityId(entityId);
        entry.setDetails(details);
        auditLogRepository.save(entry);
    }

    private String digits(String value) {
        if (value == null) return null;
        String d = value.replaceAll("\\D", "");
        // Ignora o DDI 55 na comparação para não duplicar a mesma pessoa.
        if (d.length() > 11 && d.startsWith("55")) {
            d = d.substring(2);
        }
        return d.isEmpty() ? null : d;
    }

    private String trimToNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    /** Busca corredor pelo número de peito (fixo ou calculado). */
    @Transactional(readOnly = true)
    public RunVerifyResponse findByBibNumber(Integer bibNumber) {
        // 1. Tentar por bib_number fixo
        RunRegistration reg = registrationRepository.findAll().stream()
            .filter(r -> "PAGA".equals(r.getStatus()) && bibNumber.equals(r.getBibNumber()))
            .findFirst()
            .orElse(null);

        // 2. Se não achou, buscar pela posição calculada
        if (reg == null) {
            List<Long> paidIds = registrationRepository.findPaidIdsInBibOrder();
            if (bibNumber > 0 && bibNumber <= paidIds.size()) {
                Long targetId = paidIds.get(bibNumber - 1);
                reg = registrationRepository.findById(targetId).orElse(null);
            }
        }

        if (reg == null || !"PAGA".equals(reg.getStatus())) {
            throw new ResourceNotFoundException("Número de peito não encontrado ou não está pago.");
        }

        String qr = pixPayloadGenerator.generateQrCodeDataUri(
            frontendBaseUrl + "/run/verificar/" + reg.getCheckinCode());
        Integer bib = reg.getBibNumber();
        if (bib == null) {
            int pos = registrationRepository.findPaidIdsInBibOrder().indexOf(reg.getId());
            if (pos >= 0) bib = pos + 1;
        }

        return new RunVerifyResponse(
            reg.getId(), reg.getFullName(), reg.getModality(),
            reg.getShirtSize(), reg.getStatus(),
            reg.getKitDeliveredAt(), reg.getKitDeliveredBy(), bib,
            reg.getGender(), qr);
    }

    /** Lista todos os inscritos de uma modalidade com número de peito. */
    @Transactional(readOnly = true)
    public List<java.util.Map<String, Object>> listRunnersByModality(String modality) {
        List<Long> paidIds = registrationRepository.findPaidIdsInBibOrder();
        List<java.util.Map<String, Object>> result = new ArrayList<>();
        int pos = 0;
        for (RunRegistration r : registrationRepository.findAll()) {
            if (!"PAGA".equals(r.getStatus()) || !modality.equals(r.getModality())) continue;
            pos++;
            Integer bib = r.getBibNumber();
            if (bib == null) {
                int idx = paidIds.indexOf(r.getId());
                if (idx >= 0) bib = idx + 1;
            }
            java.util.Map<String, Object> map = new java.util.HashMap<>();
            map.put("id", r.getId());
            map.put("fullName", r.getFullName());
            map.put("modality", r.getModality());
            map.put("bibNumber", bib);
            map.put("gender", r.getGender());
            map.put("status", r.getStatus());
            result.add(map);
        }
        return result;
    }

    // ===== CRONOMETRAGEM DA CORRIDA =====

    /** Hora oficial da largada por modalidade (gravada ao clicar "Iniciar Prova"). */
    private LocalDateTime raceStartTime(String modality) {
        String key = "run.race_start_" + modality.toLowerCase();
        return settingRepository.findByKey(key)
            .map(s -> {
                try { return LocalDateTime.parse(s.getValue()); }
                catch (Exception e) { return null; }
            })
            .orElse(null);
    }

    /** Inicia oficialmente uma prova — grava o horário atual como largada. */
    @Transactional
    public RunRaceResult startRace(String modality) {
        String mod = modality.toUpperCase();
        if (!MODALITIES.contains(mod)) {
            throw new IllegalArgumentException("Modalidade inválida: " + modality);
        }
        String key = "run.race_start_" + mod.toLowerCase();
        String now = LocalDateTime.now().toString();
        settingRepository.findByKey(key).ifPresentOrElse(
            s -> { s.setValue(now); s.setUpdatedAt(LocalDateTime.now()); settingRepository.save(s); },
            () -> {
                SystemSetting s = new SystemSetting();
                s.setKey(key);
                s.setValue(now);
                s.setDescription("Hora de largada " + mod + " (cronômetro)");
                settingRepository.save(s);
            }
        );
        audit("RUN_RACE_START", null, "modality=" + mod + ",time=" + now);
        return getRaceResults(mod);
    }

    /** Registra chegada de um corredor pelo número de peito. */
    @Transactional
    public RunArrivalResponse recordArrival(Integer bibNumber) {
        // 1. Tentar por bib_number fixo primeiro
        RunRegistration reg = registrationRepository.findAll().stream()
            .filter(r -> "PAGA".equals(r.getStatus()) && bibNumber.equals(r.getBibNumber()))
            .findFirst()
            .orElse(null);

        // 2. Se não achou, buscar pela posição calculada (numeração dinâmica)
        if (reg == null) {
            List<Long> paidIds = registrationRepository.findPaidIdsInBibOrder();
            if (bibNumber > 0 && bibNumber <= paidIds.size()) {
                Long targetId = paidIds.get(bibNumber - 1);
                reg = registrationRepository.findById(targetId).orElse(null);
            }
        }

        if (reg == null || !"PAGA".equals(reg.getStatus())) {
            throw new ResourceNotFoundException("Número de peito não encontrado ou não está pago.");
        }

        // Verificar se já registrou
        if (arrivalRepository.existsByBibNumberAndModality(bibNumber, reg.getModality())) {
            throw new ConflictException("Chegada já registrada para o número " + bibNumber);
        }

        RunArrival arrival = new RunArrival();
        arrival.setRegistrationId(reg.getId());
        arrival.setBibNumber(bibNumber);
        arrival.setModality(reg.getModality());
        arrival.setGender(reg.getGender());
        arrival.setArrivalTime(LocalDateTime.now());
        arrivalRepository.save(arrival);

        audit("RUN_ARRIVAL", reg.getId(), "bib=" + bibNumber + ",modality=" + reg.getModality());

        return buildArrivalResponse(arrival, reg);
    }

    /** Retorna resultado parcial de uma modalidade. */
    @Transactional(readOnly = true)
    public RunRaceResult getRaceResults(String modality) {
        List<RunArrival> arrivals = arrivalRepository.findByModalityOrderByArrivalTimeAsc(modality);
        LocalDateTime startTime = raceStartTime(modality);
        
        List<RunArrivalResponse> responses = new ArrayList<>();
        int pos = 0;
        int posM = 0, posF = 0;
        
        for (RunArrival a : arrivals) {
            pos++;
            RunRegistration reg = registrationRepository.findById(a.getRegistrationId()).orElse(null);
            String gender = a.getGender() != null ? a.getGender() : (reg != null ? reg.getGender() : null);
            
            if ("M".equals(gender)) posM++;
            else if ("F".equals(gender)) posF++;
            
            RunArrivalResponse resp = buildArrivalResponse(a, reg);
            // Sobrescrever posição calculada
            responses.add(new RunArrivalResponse(
                resp.id(), resp.bibNumber(), resp.fullName(), resp.modality(), resp.gender(),
                resp.arrivalTime(), resp.timeElapsed(), pos, 
                "M".equals(gender) ? posM : ("F".equals(gender) ? posF : null),
                resp.isPrize7k()
            ));
        }
        
        return new RunRaceResult(modality, startTime, startTime != null, responses);
    }

    private RunArrivalResponse buildArrivalResponse(RunArrival arrival, RunRegistration reg) {
        LocalDateTime start = raceStartTime(arrival.getModality());
        long seconds = start != null ? java.time.Duration.between(start, arrival.getArrivalTime()).getSeconds() : 0;
        String timeElapsed = String.format("%d:%02d:%02d", seconds / 3600, (seconds % 3600) / 60, seconds % 60);
        
        String fullName = reg != null ? reg.getFullName() : "Corredor " + arrival.getBibNumber();
        String gender = arrival.getGender() != null ? arrival.getGender() : (reg != null ? reg.getGender() : null);
        
        // Verificar se é premiação (7KM, top 5 por gênero)
        boolean isPrize = false;
        if ("7KM".equals(arrival.getModality()) && gender != null) {
            List<RunArrival> all = arrivalRepository.findByModalityOrderByArrivalTimeAsc("7KM");
            int genderPos = 0;
            for (RunArrival a : all) {
                String g = a.getGender();
                if (g == null && a.getRegistrationId().equals(arrival.getRegistrationId())) g = gender;
                if (gender.equals(g)) {
                    genderPos++;
                    if (a.getId().equals(arrival.getId())) {
                        isPrize = genderPos <= 5;
                        break;
                    }
                }
            }
        }
        
        return new RunArrivalResponse(
            arrival.getId(),
            arrival.getBibNumber(),
            fullName,
            arrival.getModality(),
            gender,
            arrival.getArrivalTime(),
            timeElapsed,
            null, null, isPrize
        );
    }
}
