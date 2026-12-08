package com.mercadosolidario.controller;

import com.mercadosolidario.service.WhatsAppLinkService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/public/whatsapp-link")
@RequiredArgsConstructor
public class WhatsAppLinkController {

    private final WhatsAppLinkService linkService;

    public record PushRequest(String key, String qr, String status) {}

    @PostMapping("/qr")
    public ResponseEntity<Map<String, String>> push(@RequestBody PushRequest request) {
        linkService.push(request.key(), request.qr(), request.status());
        return ResponseEntity.ok(Map.of("result", "ok"));
    }

    @GetMapping("/qr")
    public WhatsAppLinkService.LinkState current(@RequestParam String key) {
        return linkService.current(key);
    }
}
