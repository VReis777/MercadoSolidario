package com.mercadosolidario.service;

import com.mercadosolidario.repository.SystemSettingRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;

@Service
@RequiredArgsConstructor
public class WhatsAppLinkService {

    public static final String LINK_KEY_SETTING = "WHATSAPP_LINK_KEY";

    private final SystemSettingRepository settingRepository;

    private volatile String qr;
    private volatile String status = "WAITING";
    private volatile LocalDateTime updatedAt;

    public boolean keyMatches(String key) {
        if (key == null || key.isBlank()) {
            return false;
        }
        return settingRepository.findByKey(LINK_KEY_SETTING)
            .map(s -> s.getValue().equals(key))
            .orElse(false);
    }

    public synchronized void push(String key, String qrCode, String newStatus) {
        if (!keyMatches(key)) {
            throw new IllegalArgumentException("Chave inválida.");
        }
        if (qrCode != null && !qrCode.isBlank()) {
            this.qr = qrCode;
            this.status = "QR";
        } else if (newStatus != null && !newStatus.isBlank()) {
            this.status = newStatus;
        }
        this.updatedAt = LocalDateTime.now();
    }

    public record LinkState(String status, String qr, LocalDateTime updatedAt) {}

    public LinkState current(String key) {
        if (!keyMatches(key)) {
            throw new IllegalArgumentException("Chave inválida.");
        }
        return new LinkState(status, qr, updatedAt);
    }
}
