package com.mercadosolidario.controller;

import com.mercadosolidario.service.BlockedPhoneService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/blocked-phones")
@RequiredArgsConstructor
@PreAuthorize("hasAnyRole('ADMIN', 'RH_TESOURARIA', 'DIACONO')")
public class BlockedPhoneController {

    private final BlockedPhoneService blockedPhoneService;

    @GetMapping
    public List<String> list() {
        return blockedPhoneService.listBlocked();
    }

    @GetMapping("/search")
    public List<BlockedPhoneService.BlockedSearchResult> search(@RequestParam String q) {
        return blockedPhoneService.search(q);
    }

    @PostMapping
    public ResponseEntity<Void> block(@RequestBody Map<String, String> body) {
        blockedPhoneService.block(body.get("phone"));
        return ResponseEntity.ok().build();
    }

    @DeleteMapping("/{phone}")
    public ResponseEntity<Void> unblock(@PathVariable String phone) {
        blockedPhoneService.unblock(phone);
        return ResponseEntity.ok().build();
    }
}
