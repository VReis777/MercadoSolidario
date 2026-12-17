package com.mercadosolidario.dto.benefit;

import com.mercadosolidario.dto.distribution.DistributionItemRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;

import java.util.List;

/** Itens efetivamente entregues à família no dia da corrida (quantidade > 0). */
public record BenefitDeliveryRequest(
    List<@Valid DistributionItemRequest> items,
    @Size(max = 2000) String observation
) {
}
