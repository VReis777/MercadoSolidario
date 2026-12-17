package com.mercadosolidario.service;

import com.mercadosolidario.model.Family;
import com.mercadosolidario.model.HistoricalBeneficiary;
import com.mercadosolidario.repository.FamilyRepository;
import com.mercadosolidario.repository.HistoricalBeneficiaryRepository;
import com.mercadosolidario.repository.SystemSettingRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Lista de telefones bloqueados para cadastro e para avançar na triagem
 * (system_settings.chave "blocked.phones", separados por vírgula). Vale para
 * todos os fluxos de inscrição — famílias e Run — e para todos os anos.
 */
@Service
@RequiredArgsConstructor
public class BlockedPhoneService {

    public static final String BLOCKED_PHONES_KEY = "blocked.phones";
    private static final int SEARCH_LIMIT = 60;

    private final SystemSettingRepository settingRepository;
    private final FamilyRepository familyRepository;
    private final HistoricalBeneficiaryRepository historicalRepository;

    public boolean isBlocked(String phone) {
        String normalized = normalize(phone);
        if (normalized == null) {
            return false;
        }
        return blockedNumbers().contains(normalized);
    }

    @Transactional(readOnly = true)
    public List<String> listBlocked() {
        return settingRepository.findByKey(BLOCKED_PHONES_KEY)
            .map(s -> Arrays.stream(s.getValue().split("[,;\\s]+"))
                .map(String::trim)
                .filter(v -> !v.isBlank())
                .collect(Collectors.toList()))
            .orElse(List.of());
    }

    @Transactional
    public void block(String phone) {
        String digits = digitsOnly(phone);
        if (digits == null) {
            throw new IllegalArgumentException("Informe um telefone válido.");
        }
        List<String> current = new ArrayList<>(new LinkedHashSet<>(listBlocked()));
        String normalized = normalize(digits);
        boolean exists = current.stream().anyMatch(p -> normalize(p).equals(normalized));
        if (!exists) {
            current.add(digits);
            save(new LinkedHashSet<>(current));
        }
    }

    @Transactional
    public void unblock(String phone) {
        String normalized = normalize(phone);
        if (normalized == null) {
            return;
        }
        List<String> remaining = listBlocked().stream()
            .filter(p -> !Objects.equals(normalize(p), normalized))
            .collect(Collectors.toList());
        save(new LinkedHashSet<>(remaining));
    }

    /**
     * Busca pessoas por nome ou telefone em todos os cadastros de 2026
     * (qualquer status — a triagem pode barrar quem mentiu) e nos
     * contemplados dos anos anteriores (histórico).
     */
    @Transactional(readOnly = true)
    public List<BlockedSearchResult> search(String query) {
        String q = query == null ? "" : query.trim();
        if (q.length() < 2) {
            return List.of();
        }
        String nameNeedle = normalizeName(q);
        String digitsNeedle = digitsOnly(q);
        Set<String> blocked = blockedNumbers();
        List<BlockedSearchResult> results = new ArrayList<>();

        for (Family f : familyRepository.findAll()) {
            if (matches(f.getResponsibleName(), f.getPhone(), nameNeedle, digitsNeedle)) {
                results.add(new BlockedSearchResult(
                    f.getResponsibleName(), f.getPhone(), f.getCpf(), f.getAddress(),
                    f.getHouseholdSize(), f.getTotalIncome(),
                    "Cadastro 2026 · " + f.getStatus(),
                    blocked.contains(normalize(f.getPhone()))));
            }
        }
        for (HistoricalBeneficiary h : historicalRepository.findAll()) {
            if (matches(h.getFullName(), h.getPhone(), nameNeedle, digitsNeedle)) {
                results.add(new BlockedSearchResult(
                    h.getFullName(), h.getPhone(), h.getCpf(), h.getAddress(),
                    h.getHouseholdSize(), null,
                    "Contemplada " + h.getCampaignYear(),
                    blocked.contains(normalize(h.getPhone()))));
            }
        }
        return results.stream().limit(SEARCH_LIMIT).toList();
    }

    private boolean matches(String name, String phone, String nameNeedle, String digitsNeedle) {
        if (nameNeedle != null && normalizeName(name).contains(nameNeedle)) {
            return true;
        }
        String normalizedPhone = normalize(phone);
        return digitsNeedle != null && normalizedPhone != null
            && normalizedPhone.contains(digitsNeedle);
    }

    private void save(Set<String> phones) {
        String value = phones.stream().collect(Collectors.joining(","));
        settingRepository.findByKey(BLOCKED_PHONES_KEY).ifPresentOrElse(
            s -> {
                s.setValue(value);
                settingRepository.save(s);
            },
            () -> {
                com.mercadosolidario.model.SystemSetting s = new com.mercadosolidario.model.SystemSetting();
                s.setKey(BLOCKED_PHONES_KEY);
                s.setValue(value);
                s.setDescription("Telefones bloqueados de cadastro, separados por vírgula");
                settingRepository.save(s);
            });
    }

    private Set<String> blockedNumbers() {
        return listBlocked().stream()
            .map(this::normalize)
            .filter(Objects::nonNull)
            .collect(Collectors.toSet());
    }

    /** Só dígitos, sem zero inicial, com DDI 55 — mesma regra do WhatsApp. */
    public String normalize(String phone) {
        String d = digitsOnly(phone);
        if (d == null) {
            return null;
        }
        if (d.startsWith("0")) {
            d = d.substring(1);
        }
        if (d.isEmpty()) {
            return null;
        }
        if (!d.startsWith("55")) {
            d = "55" + d;
        }
        return d;
    }

    private String digitsOnly(String phone) {
        if (phone == null) {
            return null;
        }
        String d = phone.replaceAll("\\D", "");
        return d.isEmpty() ? null : d;
    }

    private String normalizeName(String name) {
        if (name == null) {
            return "";
        }
        return java.text.Normalizer.normalize(name, java.text.Normalizer.Form.NFD)
            .replaceAll("\\p{M}", "")
            .toLowerCase(Locale.ROOT)
            .replaceAll("\\s+", " ")
            .trim();
    }

    public record BlockedSearchResult(
        String name, String phone, String cpf, String address,
        Integer householdSize, java.math.BigDecimal income,
        String source, boolean blocked) {
    }
}
