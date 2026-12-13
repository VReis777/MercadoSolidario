package com.mercadosolidario.controller;

import com.mercadosolidario.dto.run.RunDtos.RunArrivalRequest;
import com.mercadosolidario.dto.run.RunDtos.RunArrivalResponse;
import com.mercadosolidario.dto.run.RunDtos.RunInfoResponse;
import com.mercadosolidario.dto.run.RunDtos.RunRaceResult;
import com.mercadosolidario.dto.run.RunDtos.RunRegisterRequest;
import com.mercadosolidario.dto.run.RunDtos.RunRegistrationResponse;
import com.mercadosolidario.dto.run.RunDtos.RunStatusResponse;
import com.mercadosolidario.dto.run.RunDtos.RunVerifyResponse;
import com.mercadosolidario.service.PixPayloadGenerator;
import com.mercadosolidario.service.RunPaymentGateway;
import com.mercadosolidario.service.RunService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/public/rum")
@RequiredArgsConstructor
public class PublicRunController {

    private final RunService runService;
    private final PixPayloadGenerator pixPayloadGenerator;

    @GetMapping
    public RunInfoResponse info() {
        return runService.info();
    }

    @PostMapping("/registrations")
    @ResponseStatus(HttpStatus.CREATED)
    public RunRegistrationResponse register(@Valid @RequestBody RunRegisterRequest request) {
        return runService.register(request);
    }

    @GetMapping("/registrations/{id}")
    public RunStatusResponse status(@PathVariable Long id,
                                    @RequestParam(required = false) String key) {
        return runService.status(id, key);
    }

    // Nova cobrança para inscrição pendente — usado pelo link do e-mail de retentativa.
    @GetMapping("/registrations/{id}/payment-link")
    public Map<String, String> paymentLink(@PathVariable Long id,
                                           @RequestParam(required = false) String key,
                                           @RequestParam(required = false) String method) {
        RunPaymentGateway.Charge charge = runService.publicPaymentLink(id, key, method);
        Map<String, String> response = new java.util.HashMap<>();
        if (charge.pixCode() != null) response.put("pixCode", charge.pixCode());
        if (charge.pixCode() != null) {
            response.put("pixQrUri", pixPayloadGenerator.generateQrCodeDataUri(charge.pixCode()));
        }
        if (charge.checkoutUrl() != null) response.put("checkoutUrl", charge.checkoutUrl());
        return response;
    }

    // Verificação pública pelo QR na retirada do kit.
    @GetMapping("/verify/{code}")
    public RunVerifyResponse verify(@PathVariable String code) {
        return runService.verify(code);
    }

    // Busca corredor pelo número de peito (para cronômetro).
    @GetMapping("/by-bib/{bibNumber}")
    public RunVerifyResponse findByBib(@PathVariable Integer bibNumber) {
        return runService.findByBibNumber(bibNumber);
    }

    // Lista todos os inscritos de uma modalidade (para cronômetro).
    @GetMapping("/runners/{modality}")
    public java.util.List<java.util.Map<String, Object>> listRunners(@PathVariable String modality) {
        return runService.listRunnersByModality(modality.toUpperCase());
    }

    // Cronômetro: registra chegada pelo número de peito.
    @PostMapping("/arrival")
    public RunArrivalResponse recordArrival(@Valid @RequestBody RunArrivalRequest request) {
        return runService.recordArrival(request.bibNumber());
    }

    // Resultados parciais por modalidade (3KM ou 7KM).
    @GetMapping("/results/{modality}")
    public RunRaceResult getRaceResults(@PathVariable String modality) {
        return runService.getRaceResults(modality.toUpperCase());
    }

    // Inicia oficialmente uma prova (grava horário da largada).
    @PostMapping("/start/{modality}")
    public RunRaceResult startRace(@PathVariable String modality) {
        return runService.startRace(modality);
    }

    // Webhook do gateway de pagamento (Mercado Pago envia data.id ou ?id&topic).
    // A confirmação real é sempre consultada no gateway — nunca confiamos no corpo.
    @PostMapping("/webhook/{provider}")
    public Map<String, Boolean> webhook(@PathVariable String provider,
                                        @RequestBody(required = false) Map<String, Object> body,
                                        @RequestParam Map<String, String> params) {
        String paymentId = extractPaymentId(body, params);
        if ("mercadopago".equalsIgnoreCase(provider) && paymentId != null) {
            runService.confirmPayment(paymentId);
        }
        return Map.of("received", true);
    }

    private String extractPaymentId(Map<String, Object> body, Map<String, String> params) {
        // MP formato novo: body { "type": "payment", "data": { "id": "123" } }
        if (body != null) {
            Object data = body.get("data");
            if (data instanceof Map<?, ?> dataMap) {
                Object id = dataMap.get("id");
                if (id != null) {
                    return id.toString();
                }
            }
            Object id = body.get("id");
            if (id != null && "payment".equals(String.valueOf(body.get("type")))) {
                return id.toString();
            }
        }
        // MP formato antigo: ?topic=payment&id=123
        if ("payment".equals(params.get("topic"))) {
            return params.get("id");
        }
        return null;
    }
}
