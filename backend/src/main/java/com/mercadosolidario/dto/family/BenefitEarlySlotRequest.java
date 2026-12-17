package com.mercadosolidario.dto.family;

import jakarta.validation.constraints.NotNull;

public record BenefitEarlySlotRequest(@NotNull Boolean enabled) {
}
