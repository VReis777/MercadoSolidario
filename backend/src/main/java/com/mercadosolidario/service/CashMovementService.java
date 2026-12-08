package com.mercadosolidario.service;

import com.mercadosolidario.model.AuditLog;
import com.mercadosolidario.model.CashMovement;
import com.mercadosolidario.model.Donation;
import com.mercadosolidario.model.enums.CashMovementType;
import com.mercadosolidario.model.enums.DonationStatus;
import com.mercadosolidario.repository.AuditLogRepository;
import com.mercadosolidario.repository.CashMovementRepository;
import com.mercadosolidario.repository.DonationRepository;
import com.mercadosolidario.repository.RunRegistrationRepository;
import com.mercadosolidario.exception.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Set;

@Service
@RequiredArgsConstructor
@Slf4j
public class CashMovementService {

    private static final long MAX_ATTACHMENT_SIZE = 5 * 1024 * 1024;
    private static final Set<String> ALLOWED_TYPES = Set.of(
        "application/pdf", "image/jpeg", "image/png");

    private final CashMovementRepository cashMovementRepository;
    private final DonationRepository donationRepository;
    private final RunRegistrationRepository runRegistrationRepository;
    private final AuditLogRepository auditLogRepository;
    private final com.mercadosolidario.repository.UserRepository userRepository;
    private final InvitationEmailSender emailSender;

    @Value("${app.mail.notify:${app.mail.from:}}")
    private String notifyAddress;

    @Transactional(readOnly = true)
    public CashSummary summary() {
        BigDecimal donationsGross = donationRepository.sumConfirmedAmount();
        BigDecimal donationsNet = donationRepository.sumConfirmedNetAmount();
        BigDecimal feesTotal = donationsGross.subtract(donationsNet);
        BigDecimal runNet = runRegistrationRepository.sumPaidInscriptionNetAmount();
        BigDecimal movementsBalance = cashMovementRepository.balance();
        List<CashMovement> movements = cashMovementRepository.findAllByOrderByCreatedAtDescIdDesc();
        BigDecimal entriesTotal = movements.stream()
            .filter(m -> m.getType() == CashMovementType.ENTRADA)
            .map(CashMovement::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal exitsTotal = movements.stream()
            .filter(m -> m.getType() == CashMovementType.SAIDA)
            .map(CashMovement::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal grandTotal = donationsNet.add(entriesTotal);
        BigDecimal total = grandTotal.subtract(exitsTotal);
        return new CashSummary(total, grandTotal, runNet, grandTotal.subtract(runNet), exitsTotal,
            feesTotal, donationsNet, movementsBalance, movements.stream().map(this::toItem).toList());
    }

    @Transactional
    public CashMovement create(String type, BigDecimal amount, String description, MultipartFile file) {
        if (amount == null || amount.signum() <= 0) {
            throw new IllegalArgumentException("Informe um valor maior que zero.");
        }
        CashMovementType movementType;
        try {
            movementType = CashMovementType.valueOf(type.toUpperCase());
        } catch (Exception e) {
            throw new IllegalArgumentException("Tipo deve ser ENTRADA ou SAIDA.");
        }
        if (description == null || description.isBlank()) {
            throw new IllegalArgumentException("A descrição é obrigatória.");
        }

        CashMovement movement = new CashMovement();
        movement.setType(movementType);
        movement.setAmount(amount);
        movement.setDescription(description.trim());
        movement.setCreatedBy(currentActor());

        if (file != null && !file.isEmpty()) {
            if (file.getSize() > MAX_ATTACHMENT_SIZE) {
                throw new IllegalArgumentException("Anexo deve ter no máximo 5 MB.");
            }
            String contentType = file.getContentType();
            if (contentType == null || !ALLOWED_TYPES.contains(contentType.toLowerCase())) {
                throw new IllegalArgumentException("Anexo deve ser PDF, JPG ou PNG.");
            }
            try {
                movement.setAttachmentName(file.getOriginalFilename() == null ? "comprovante" : file.getOriginalFilename());
                movement.setAttachmentContentType(contentType);
                movement.setAttachmentData(file.getBytes());
            } catch (IOException e) {
                throw new IllegalStateException("Não foi possível ler o anexo.", e);
            }
        }

        movement = cashMovementRepository.save(movement);
        audit(movement);
        notifyByEmail(movement);
        return movement;
    }

    @Transactional(readOnly = true)
    public CashMovement attachment(Long id) {
        CashMovement movement = cashMovementRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Movimentação não encontrada"));
        if (movement.getAttachmentData() == null) {
            throw new ResourceNotFoundException("Movimentação sem anexo.");
        }
        return movement;
    }

    private void notifyByEmail(CashMovement movement) {
        if (notifyAddress == null || notifyAddress.isBlank()) {
            return;
        }
        try {
            String direction = movement.getType() == CashMovementType.ENTRADA ? "Entrada" : "Saída";
            emailSender.sendWithAttachment(notifyAddress,
                direction + " no caixa - Mercado Solidário",
                "%s de R$ %.2f registrada por %s.\n\nDescrição: %s\n%s".formatted(
                    direction, movement.getAmount(), movement.getCreatedBy(),
                    movement.getDescription(),
                    movement.getAttachmentName() != null
                        ? "Comprovante anexado a este e-mail." : "Sem comprovante anexado."),
                movement.getAttachmentName(), movement.getAttachmentData(),
                movement.getAttachmentContentType());
        } catch (Exception exception) {
            log.warn("Movimentação de caixa salva, mas e-mail com comprovante não foi enviado.");
        }
    }

    private void audit(CashMovement movement) {
        AuditLog audit = new AuditLog();
        audit.setAction("CASH_MOVEMENT_CREATED");
        audit.setEntityType("CashMovement");
        audit.setEntityId(movement.getId());
        audit.setDetails("{\"type\":\"" + movement.getType() + "\",\"amount\":" + movement.getAmount() + "}");
        userRepository.findByUsername(movement.getCreatedBy()).ifPresent(audit::setUser);
        auditLogRepository.save(audit);
    }

    private String currentActor() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || authentication.getName() == null || authentication.getName().isBlank()) {
            throw new IllegalStateException("Usuário autenticado obrigatório.");
        }
        return authentication.getName();
    }

    private static final DateTimeFormatter DATE_FORMAT = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");

    @Transactional(readOnly = true)
    public byte[] exportReport() {
        List<CashMovement> movements = cashMovementRepository.findAllByOrderByCreatedAtAscIdAsc();
        List<Donation> donations = donationRepository.findByStatusInOrderByConfirmationDateAsc(
            List.of(DonationStatus.PAGA, DonationStatus.CONFIRMADA_MANUALMENTE));
        BigDecimal donationsGross = donationRepository.sumConfirmedAmount();
        BigDecimal donationsNet = donationRepository.sumConfirmedNetAmount();
        BigDecimal feesTotal = donationsGross.subtract(donationsNet);
        BigDecimal runGross = runRegistrationRepository.sumPaidInscriptionAmount();
        BigDecimal runNet = runRegistrationRepository.sumPaidInscriptionNetAmount();
        BigDecimal entriesTotal = movements.stream()
            .filter(m -> m.getType() == CashMovementType.ENTRADA)
            .map(CashMovement::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal exitsTotal = movements.stream()
            .filter(m -> m.getType() == CashMovementType.SAIDA)
            .map(CashMovement::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal grandTotal = donationsNet.add(entriesTotal);
        BigDecimal otherTotal = grandTotal.subtract(runNet);
        try (Workbook workbook = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Sheet summary = workbook.createSheet("Resumo");
            String[][] totals = {
                {"Total geral de entradas (LÍQUIDO de taxas)", money(grandTotal)},
                {"  Mercado Solidário Run — inscrições (bruto)", money(runGross)},
                {"  Mercado Solidário Run — líquido recebido", money(runNet)},
                {"  Demais entradas (Pix, doações por fora, upsells, manuais — líquido)", money(otherTotal)},
                {"  Taxas de pagamento (bruto − líquido)", money(feesTotal)},
                {"  Doações confirmadas (líquido)", money(donationsNet)},
                {"  Entradas manuais", money(entriesTotal)},
                {"Total de saídas", money(exitsTotal)},
                {"SALDO ATUAL EM CAIXA", money(grandTotal.subtract(exitsTotal))},
            };
            for (int i = 0; i < totals.length; i++) {
                Row row = summary.createRow(i);
                row.createCell(0).setCellValue(totals[i][0]);
                row.createCell(1).setCellValue(totals[i][1]);
            }
            summary.autoSizeColumn(0);
            summary.autoSizeColumn(1);

            Sheet movementSheet = workbook.createSheet("Entradas e saídas");
            Row movementHeader = movementSheet.createRow(0);
            String[] movementColumns = {"Data", "Tipo", "Descrição", "Valor", "Registrado por"};
            for (int i = 0; i < movementColumns.length; i++) {
                movementHeader.createCell(i).setCellValue(movementColumns[i]);
            }
            int movementRow = 1;
            for (CashMovement m : movements) {
                Row row = movementSheet.createRow(movementRow++);
                row.createCell(0).setCellValue(m.getCreatedAt() == null ? "" : m.getCreatedAt().format(DATE_FORMAT));
                row.createCell(1).setCellValue(m.getType() == CashMovementType.ENTRADA ? "ENTRADA" : "SAIDA");
                row.createCell(2).setCellValue(m.getDescription());
                row.createCell(3).setCellValue(m.getAmount().doubleValue());
                row.createCell(4).setCellValue(m.getCreatedBy() == null ? "" : m.getCreatedBy());
            }
            for (int i = 0; i < movementColumns.length; i++) {
                movementSheet.autoSizeColumn(i);
            }

            Sheet donationSheet = workbook.createSheet("Doações confirmadas");
            Row donationHeader = donationSheet.createRow(0);
            String[] donationColumns = {"Data confirmação", "Doador", "Tipo", "Valor bruto", "Líquido", "Origem", "Observação"};
            for (int i = 0; i < donationColumns.length; i++) {
                donationHeader.createCell(i).setCellValue(donationColumns[i]);
            }
            int donationRow = 1;
            for (Donation d : donations) {
                Row row = donationSheet.createRow(donationRow++);
                row.createCell(0).setCellValue(d.getConfirmationDate() == null ? "" : d.getConfirmationDate().format(DATE_FORMAT));
                row.createCell(1).setCellValue(Boolean.TRUE.equals(d.getIsAnonymous()) ? "Anônimo" : (d.getDonorName() == null ? "" : d.getDonorName()));
                row.createCell(2).setCellValue(d.getType() == null ? "" : d.getType().name());
                row.createCell(3).setCellValue(d.getAmount() == null ? 0 : d.getAmount().doubleValue());
                row.createCell(4).setCellValue((d.getNetAmount() != null ? d.getNetAmount() : d.getAmount()) == null ? 0 : (d.getNetAmount() != null ? d.getNetAmount() : d.getAmount()).doubleValue());
                row.createCell(5).setCellValue(d.getObservation() != null && d.getObservation().startsWith("Inscrição Mercado Solidário Run") ? "Run" : "Por fora");
                row.createCell(6).setCellValue(d.getObservation() == null ? "" : d.getObservation());
            }
            for (int i = 0; i < donationColumns.length; i++) {
                donationSheet.autoSizeColumn(i);
            }
            workbook.write(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException("Não foi possível gerar o relatório de caixa.", e);
        }
    }

    private String money(BigDecimal value) {
        return "R$ " + String.format(java.util.Locale.forLanguageTag("pt-BR"), "%,.2f", value);
    }

    private CashItem toItem(CashMovement m) {
        return new CashItem(m.getId(), m.getType().name(), m.getAmount(), m.getDescription(),
            m.getAttachmentName() != null, m.getCreatedBy(), m.getCreatedAt());
    }

    public record CashSummary(BigDecimal total, BigDecimal grandTotal, BigDecimal runTotal,
                              BigDecimal otherTotal, BigDecimal exitsTotal, BigDecimal feesTotal,
                              BigDecimal donationsTotal, BigDecimal movementsBalance,
                              List<CashItem> movements) {}

    public record CashItem(Long id, String type, BigDecimal amount, String description,
                           boolean hasAttachment, String createdBy, java.time.LocalDateTime createdAt) {}
}
