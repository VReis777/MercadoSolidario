package com.mercadosolidario.dto.family;

import jakarta.validation.constraints.Pattern;

public record BenefitSlotRequest(
        @Pattern(regexp = "^([01]\\d|2[0-3]):[0-5]\\d$", message = "Horário inválido, use HH:mm")
        String time) {
}
