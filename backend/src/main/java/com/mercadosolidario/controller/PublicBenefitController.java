package com.mercadosolidario.controller;

import com.mercadosolidario.dto.benefit.BenefitQrDtos.BenefitVerifyResponse;
import com.mercadosolidario.service.BenefitQrService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/public/benefit-verify")
@RequiredArgsConstructor
public class PublicBenefitController {

    private final BenefitQrService benefitQrService;

    @GetMapping("/{code}")
    public ResponseEntity<BenefitVerifyResponse> verify(@PathVariable String code) {
        return ResponseEntity.ok(benefitQrService.verify(code));
    }
}
