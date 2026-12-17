package com.mercadosolidario.dto.benefit;

/** Resultado da entrega: id da distribuição gerada (null se nada foi entregue) e status final da família. */
public record BenefitDeliveryResponse(Long distributionId, String familyStatus) {
}
