package com.mercadosolidario.dto.family;

import jakarta.validation.constraints.NotNull;

public record BenefitConfirmedRequest(@NotNull Boolean confirmed) {
}
