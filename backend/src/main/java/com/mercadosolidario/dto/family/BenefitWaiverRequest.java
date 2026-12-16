package com.mercadosolidario.dto.family;

import jakarta.validation.constraints.Size;

public record BenefitWaiverRequest(
    Boolean waived,
    @Size(max = 500, message = "Observação deve ter no máximo 500 caracteres")
    String note
) {}
