package com.mercadosolidario.config;

import com.mercadosolidario.service.RunService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.ZoneId;

/**
 * Regra do prazo de pagamento do Run: em 10/12 as inscrições pendentes
 * recebem aviso por e-mail de manhã e, se não pagarem até o fim do dia,
 * são canceladas automaticamente — liberando as vagas.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class RunPendingExpiryTask {

    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");
    private static final LocalDate DEADLINE = LocalDate.of(2026, 12, 10);

    private final RunService runService;

    /** 10/12 às 08:00 — e-mail de último aviso para quem ainda não pagou. */
    @Scheduled(cron = "0 0 8 * * *", zone = "America/Sao_Paulo")
    public void warnPending() {
        if (!LocalDate.now(ZONE).equals(DEADLINE)) {
            return;
        }
        try {
            int sent = runService.warnPendingExpiry();
            log.info("Aviso de expiração de pendências enviado para {} inscritos.", sent);
        } catch (RuntimeException exception) {
            log.error("Falha ao enviar avisos de expiração: {}", exception.getMessage(), exception);
        }
    }

    /** 10/12 às 23:59 — cancela as pendências restantes e libera as vagas. */
    @Scheduled(cron = "0 59 23 * * *", zone = "America/Sao_Paulo")
    public void expirePending() {
        if (!LocalDate.now(ZONE).equals(DEADLINE)) {
            return;
        }
        try {
            int count = runService.expirePendingRegistrations();
            log.info("Expiração de pendências: {} inscrições canceladas.", count);
        } catch (RuntimeException exception) {
            log.error("Falha ao expirar pendências: {}", exception.getMessage(), exception);
        }
    }
}
