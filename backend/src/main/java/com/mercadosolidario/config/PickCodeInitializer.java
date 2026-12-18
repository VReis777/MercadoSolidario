package com.mercadosolidario.config;

import com.mercadosolidario.service.StockService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/**
 * Atribui o código de bipagem (001, 002...) aos produtos que ainda não
 * têm um, na ordem de cadastro. Roda na subida e é idempotente.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class PickCodeInitializer implements ApplicationRunner {

    private final StockService stockService;

    @Override
    public void run(ApplicationArguments args) {
        try {
            stockService.ensurePickCodes();
        } catch (Exception e) {
            log.warn("Não foi possível garantir códigos de bipagem dos produtos", e);
        }
    }
}
