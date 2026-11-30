package com.mercadosolidario.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mercadosolidario.service.InvitationEmailSender;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Backup diário do banco enviado por e-mail — roda todo dia às 23:58
 * (America/Sao_Paulo). Gera o mesmo dump JSON do "Exportar banco" do
 * painel admin e anexa no e-mail. Falha de envio só registra log.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class DatabaseBackupTask {

    private final JdbcTemplate jdbcTemplate;
    private final InvitationEmailSender emailSender;
    private final ObjectMapper objectMapper;

    @Value("${app.backup.email:h.reis777@gmail.com}")
    private String backupEmail;

    @Scheduled(cron = "${app.backup.cron:0 58 23 * * *}", zone = "America/Sao_Paulo")
    public void dailyBackup() {
        try {
            List<String> tables = jdbcTemplate.queryForList(
                "SELECT table_name FROM information_schema.tables "
                    + "WHERE LOWER(table_schema) = 'public' AND table_type = 'BASE TABLE' "
                    + "ORDER BY table_name",
                String.class);
            Map<String, Object> dump = new LinkedHashMap<>();
            dump.put("exportedAt", LocalDateTime.now().format(DateTimeFormatter.ISO_LOCAL_DATE_TIME));
            dump.put("app", "mercado-solidario");
            for (String table : tables) {
                dump.put(table, jdbcTemplate.queryForList("SELECT * FROM \"" + table + "\""));
            }
            byte[] json = objectMapper.writerWithDefaultPrettyPrinter().writeValueAsBytes(dump);

            String date = LocalDate.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));
            String filename = "mercado-solidario-backup-"
                + LocalDate.now().format(DateTimeFormatter.BASIC_ISO_DATE) + ".json";
            String subject = "Backup diário do banco — Mercado Solidário — " + date;
            String body = """
                Backup automático do banco de dados do Mercado Solidário.

                Gerado em: %s
                Tabelas: %d
                Tamanho do arquivo: %.1f KB

                O conteúdo vai em anexo (JSON com todas as tabelas).
                Guarde este e-mail — em caso de perda do banco, ele permite restaurar os dados.
                """.formatted(dump.get("exportedAt"), tables.size(), json.length / 1024.0);

            emailSender.sendWithAttachment(backupEmail, subject, body, filename, json, "application/json");
            log.info("Backup diário enviado para {} ({} tabelas, {} KB)",
                backupEmail, tables.size(), json.length / 1024);
        } catch (RuntimeException | com.fasterxml.jackson.core.JsonProcessingException exception) {
            log.error("Backup diário falhou: {}", exception.getMessage(), exception);
        }
    }
}
