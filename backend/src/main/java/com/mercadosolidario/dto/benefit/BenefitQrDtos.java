package com.mercadosolidario.dto.benefit;

import java.time.LocalDateTime;
import java.util.List;

public class BenefitQrDtos {

    /** Pré-visualização do QR de verificação de uma família (admin). */
    public record BenefitQrResponse(
        Long familyId,
        String responsibleName,
        String benefitCode,
        String verifyUrl,
        String qrCodeDataUri,
        LocalDateTime sentAt
    ) {}

    /** Corpo do disparo: ids das famílias selecionadas como beneficiadas. */
    public record BenefitQrSendRequest(List<Long> familyIds) {}

    /** Resultado por família após tentativa de envio. */
    public record BenefitQrSendItem(
        Long familyId,
        String responsibleName,
        boolean whatsappQueued,
        String whatsappError,
        boolean emailSent,
        String emailError
    ) {}

    /** Resposta pública da verificação do código. */
    public record BenefitVerifyResponse(
        boolean valid,
        String firstName,
        String maskedCpf,
        String message,
        String slotTime,
        LocalDateTime checkedInAt,
        LocalDateTime deliveredAt
    ) {}
}
