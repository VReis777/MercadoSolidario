package com.mercadosolidario.service;

import com.mercadosolidario.dto.benefit.BenefitQrDtos.BenefitQrResponse;
import com.mercadosolidario.dto.benefit.BenefitQrDtos.BenefitQrSendItem;
import com.mercadosolidario.dto.benefit.BenefitQrDtos.BenefitVerifyResponse;
import com.mercadosolidario.exception.InvitationEmailUnavailableException;
import com.mercadosolidario.exception.ResourceNotFoundException;
import com.mercadosolidario.model.Family;
import com.mercadosolidario.repository.FamilyRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.UUID;

/**
 * QR Code de verificação para famílias beneficiadas: o código só é gerado
 * quando o admin seleciona a família e dispara o envio (WhatsApp + e-mail).
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class BenefitQrService {

    private final FamilyRepository familyRepository;
    private final PixPayloadGenerator pixPayloadGenerator;
    private final InvitationEmailSender emailSender;
    private final JdbcTemplate jdbcTemplate;

    @Value("${app.frontend.base-url:http://localhost:5173}")
    private String frontendBaseUrl;

    /** Pré-visualiza o QR; gera o código se a família ainda não tiver. */
    @Transactional
    public BenefitQrResponse qrFor(Long familyId) {
        Family family = findFamily(familyId);
        ensureBenefitCode(family);
        familyRepository.save(family);
        return toResponse(family);
    }

    /** Dispara QR por WhatsApp (fila wa_outbox, com imagem) e e-mail (com anexo). */
    @Transactional
    public List<BenefitQrSendItem> send(List<Long> familyIds) {
        List<BenefitQrSendItem> results = new ArrayList<>();
        for (Long id : familyIds == null ? List.<Long>of() : familyIds) {
            results.add(sendOne(id));
        }
        return results;
    }

    private BenefitQrSendItem sendOne(Long id) {
        Family family;
        try {
            family = findFamily(id);
        } catch (RuntimeException e) {
            return new BenefitQrSendItem(id, null, false, "Família não encontrada.", false, null);
        }

        ensureBenefitCode(family);
        String verifyUrl = verifyUrl(family.getBenefitCode());
        byte[] qrPng = pixPayloadGenerator.generateQrCodePng(verifyUrl);
        String firstName = firstName(family.getResponsibleName());
        String slotTime = family.getBenefitSlotTime();

        boolean whatsappQueued = false;
        String whatsappError = null;
        String phone = normalizePhone(family.getPhone());
        if (phone == null) {
            whatsappError = "Sem telefone cadastrado.";
        } else {
            try {
                String message = benefitMessage(slotTime, null);
                jdbcTemplate.update(
                    "INSERT INTO wa_outbox(phone, jid, message, media, scheduled_for) VALUES (?, ?, ?, ?, now())",
                    digitsOnly(family.getPhone()), jid(phone), message,
                    Base64.getEncoder().encodeToString(qrPng));
                whatsappQueued = true;
            } catch (RuntimeException e) {
                log.error("Falha ao enfileirar WhatsApp para família {}", id, e);
                whatsappError = "Falha ao enfileirar o envio.";
            }
        }

        boolean emailSent = false;
        String emailError = null;
        if (family.getEmail() == null || family.getEmail().isBlank()) {
            emailError = "Sem e-mail cadastrado.";
        } else {
            try {
                String text = benefitMessage(slotTime, verifyUrl);
                emailSender.sendWithAttachment(
                    family.getEmail().trim(),
                    "Mercado Solidário 2026 — confirme sua vaga",
                    text,
                    "qrcode-verificacao.png",
                    qrPng,
                    "image/png");
                emailSent = true;
            } catch (InvitationEmailUnavailableException e) {
                log.warn("E-mail indisponível para família {}: {}", id, e.getMessage());
                emailError = "E-mail não configurado ou falhou no envio.";
            } catch (RuntimeException e) {
                log.error("Falha ao enviar e-mail para família {}", id, e);
                emailError = "Falha no envio do e-mail.";
            }
        }

        if (whatsappQueued || emailSent) {
            family.setBenefitCodeSentAt(LocalDateTime.now());
            familyRepository.save(family);
        }
        return new BenefitQrSendItem(id, family.getResponsibleName(),
            whatsappQueued, whatsappError, emailSent, emailError);
    }

    /** Verificação pública do código (página do beneficiado). */
    @Transactional(readOnly = true)
    public BenefitVerifyResponse verify(String code) {
        if (code == null || code.isBlank()) {
            return new BenefitVerifyResponse(false, null, null, "Código não informado.");
        }
        return familyRepository.findByBenefitCode(code.trim())
            .map(f -> new BenefitVerifyResponse(true, firstName(f.getResponsibleName()),
                maskCpf(f.getCpf()),
                "Benefício confirmado. Procure a equipe no dia da entrega."))
            .orElseGet(() -> new BenefitVerifyResponse(false, null, null,
                "Código não encontrado. Verifique se o QR Code está correto."));
    }

    private Family findFamily(Long id) {
        return familyRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Família não encontrada"));
    }

    private void ensureBenefitCode(Family family) {
        if (family.getBenefitCode() != null && !family.getBenefitCode().isBlank()) {
            return;
        }
        String code;
        do {
            code = UUID.randomUUID().toString().replace("-", "").substring(0, 16).toUpperCase();
        } while (familyRepository.existsByBenefitCode(code));
        family.setBenefitCode(code);
    }

    private BenefitQrResponse toResponse(Family family) {
        return new BenefitQrResponse(
            family.getId(),
            family.getResponsibleName(),
            family.getBenefitCode(),
            verifyUrl(family.getBenefitCode()),
            pixPayloadGenerator.generateQrCodeDataUri(verifyUrl(family.getBenefitCode())),
            family.getBenefitCodeSentAt());
    }

    private String verifyUrl(String code) {
        return frontendBaseUrl.replaceAll("/+$", "") + "/beneficiario/verificar/" + code;
    }

    /**
     * Mensagem padrão aprovada para o disparo do QR de beneficiados.
     * {slotTime} vira "09:00h"; sem horário atribuído, a família é orientada
     * a confirmar o horário com a equipe. No e-mail, verifyUrl adiciona o link.
     */
    private String benefitMessage(String slotTime, String verifyUrl) {
        String attendance = (slotTime != null && !slotTime.isBlank())
            ? "•Comparecer às " + slotTime + "h no endereço da igreja."
            : "•Comparecer no endereço da igreja no horário que será informado pela equipe.";
        StringBuilder sb = new StringBuilder("""
                Bom dia!
                Você foi selecionado(a) para participar do Mercado Solidário 2026 que acontece neste sábado, dia 19/12/2026.
                Para garantir sua participação preciso que fique atento aos seguintes passos:

                %s
                •Levar sacolas de feira (pelo menos 3)
                •Ir junto com pelo menos mais um adulto, o ideal são três pessoas pois os produtos são pesados.

                Não toleramos nenhum tipo de atraso, pois existe uma programação cronometrada.
                O não comparecimento no horário marcado cancela automaticamente sua vaga.

                O endereço da igreja é : Rua Bernardo de Vasconcelos número 604 - Cascatinha
                Ao lado da Discafer. Igreja Mevam

                Não disponibilizamos transporte, nem para ida e nem volta.

                Nos envie uma mensagem confirmando se entendeu todos os critérios.

                Seu Código Qr para validação é:
                """.formatted(attendance));
        if (verifyUrl != null) {
            sb.append("\nLink de verificação: ").append(verifyUrl).append('\n');
        }
        return sb.toString();
    }

    private String firstName(String name) {
        if (name == null || name.isBlank()) return "beneficiário(a)";
        return name.trim().split("\\s+")[0];
    }

    private String maskCpf(String cpf) {
        if (cpf == null) return null;
        String digits = cpf.replaceAll("\\D", "");
        if (digits.length() < 5) return "***";
        return "***.***.***-" + digits.substring(digits.length() - 2);
    }

    /** Telefone em dígitos para a coluna phone da wa_outbox. */
    private String digitsOnly(String phone) {
        if (phone == null) return "";
        String d = phone.replaceAll("\\D", "");
        if (d.startsWith("0")) d = d.substring(1);
        return d;
    }

    /** JID WhatsApp: 55 + dígitos + @s.whatsapp.net. Null se não houver telefone. */
    private String jid(String phone) {
        String d = digitsOnly(phone);
        if (d.isEmpty()) return null;
        if (!d.startsWith("55")) d = "55" + d;
        return d + "@s.whatsapp.net";
    }

    private String normalizePhone(String phone) {
        String d = digitsOnly(phone);
        if (d.isEmpty()) return null;
        if (!d.startsWith("55")) d = "55" + d;
        return d;
    }
}
