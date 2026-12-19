package com.mercadosolidario.dto.stock;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record StockMovementUpdateRequest(
    @NotNull(message = "Quantidade é obrigatória")
    @Min(value = 1, message = "Quantidade deve ser maior que zero")
    Integer quantity,

    @Size(max = 500)
    String reason,

    @Size(max = 500)
    String observation
) {}
