package com.mercadosolidario.service;

import com.mercadosolidario.model.Family;
import com.mercadosolidario.model.enums.FamilyStatus;
import com.mercadosolidario.repository.FamilyRepository;
import lombok.RequiredArgsConstructor;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.List;

/** Exporta todas as famílias cadastradas em Excel (.xlsx), incluindo canal de cadastro. */
@Service
@RequiredArgsConstructor
public class FamilyExportService {

    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter DATE_TIME_FMT = DateTimeFormatter.ofPattern("dd/MM HH:mm");

    private final FamilyRepository familyRepository;

    @Transactional(readOnly = true)
    public byte[] exportWorkbook() {
        List<Family> families = familyRepository.findAll().stream()
            .sorted(Comparator.comparing(Family::getCreatedAt,
                Comparator.nullsLast(Comparator.naturalOrder())))
            .toList();

        String[] headers = {
            "Nome do responsável", "CPF", "Telefone", "E-mail", "Endereço", "Cônjuge",
            "Pessoas na família", "Renda familiar (R$)", "Paga aluguel?", "Valor do aluguel (R$)",
            "Tem criança?", "Idade das crianças", "Tem idoso?", "Idade dos idosos",
            "PcD/neurodivergência?", "Quantas pessoas", "Recebe benefício?", "Qual benefício?",
            "Motivo", "Canal de cadastro", "Indicado por", "Responsável pelo projeto",
            "Abre mão do benefício?", "Motivo da recusa", "Prioridade", "1º horário?", "Status", "Data do cadastro"
        };

        try (Workbook wb = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Sheet sheet = wb.createSheet("Famílias");

            CellStyle headerStyle = wb.createCellStyle();
            Font font = wb.createFont();
            font.setBold(true);
            headerStyle.setFont(font);

            Row header = sheet.createRow(0);
            for (int i = 0; i < headers.length; i++) {
                header.createCell(i).setCellValue(headers[i]);
                sheet.setColumnWidth(i, Math.min(40, Math.max(14, headers[i].length() + 4)) * 256);
            }
            header.forEach(cell -> cell.setCellStyle(headerStyle));
            sheet.createFreezePane(0, 1);

            int r = 1;
            for (Family f : families) {
                Row row = sheet.createRow(r++);
                int c = 0;
                row.createCell(c++).setCellValue(nvl(f.getResponsibleName()));
                row.createCell(c++).setCellValue(nvl(f.getCpf()));
                row.createCell(c++).setCellValue(nvl(f.getPhone()));
                row.createCell(c++).setCellValue(nvl(f.getEmail()));
                row.createCell(c++).setCellValue(nvl(f.getAddress()));
                row.createCell(c++).setCellValue(nvl(f.getSpouseName()));
                row.createCell(c++).setCellValue(f.getHouseholdSize() == null ? "" : f.getHouseholdSize().toString());
                row.createCell(c++).setCellValue(money(f.getTotalIncome()));
                row.createCell(c++).setCellValue(yn(f.getPaysRent()));
                row.createCell(c++).setCellValue(money(f.getRentValue()));
                row.createCell(c++).setCellValue(yn(f.getHasChildren()));
                row.createCell(c++).setCellValue(nvl(f.getChildrenAges()));
                row.createCell(c++).setCellValue(yn(f.getHasElderly()));
                row.createCell(c++).setCellValue(nvl(f.getElderlyAges()));
                row.createCell(c++).setCellValue(f.getDisabledCount() != null && f.getDisabledCount() > 0
                    ? "Sim" : "Não");
                row.createCell(c++).setCellValue(f.getDisabledCount() == null ? "" : f.getDisabledCount().toString());
                row.createCell(c++).setCellValue(yn(f.getReceivesBenefit()));
                row.createCell(c++).setCellValue(nvl(f.getBenefitDetails()));
                row.createCell(c++).setCellValue(f.getRequestReason() == null
                    ? "" : f.getRequestReason().name().replace('_', ' '));
                row.createCell(c++).setCellValue(channelLabel(f.getRegistrationChannel()));
                row.createCell(c++).setCellValue(nvl(f.getReferrerName()));
                row.createCell(c++).setCellValue(nvl(f.getReferralCoordinator()));
                row.createCell(c++).setCellValue(yn(f.getWaivesBenefit()));
                row.createCell(c++).setCellValue(nvl(f.getWaivesBenefitNote()));
                row.createCell(c++).setCellValue(f.getPriorityAdjustment() != null
                    && f.getPriorityAdjustment().signum() > 0 ? "Sim" : "Não");
                row.createCell(c++).setCellValue(yn(f.getBenefitEarlySlot()));
                row.createCell(c++).setCellValue(f.getStatus() == null ? "" : f.getStatus().name());
                row.createCell(c++).setCellValue(f.getCreatedAt() == null
                    ? "" : f.getCreatedAt().format(DATE_FMT));
            }

            wb.write(out);
            return out.toByteArray();
        } catch (Exception e) {
            throw new IllegalStateException("Não foi possível gerar a planilha de famílias.", e);
        }
    }

    /** Exporta apenas as famílias contempladas, ordenadas pelo horário designado. */
    @Transactional(readOnly = true)
    public byte[] exportContemplatedWorkbook() {
        // Inclui quem já fez check-in (EM_ATENDIMENTO) e quem já foi entregue
        // (ATENDIDA) — sem isso as colunas de entrada/saída ficavam sempre vazias
        // e quem compareceu sumia da planilha.
        List<Family> families = familyRepository.findByStatusInOrderByIdAsc(
                java.util.List.of(FamilyStatus.CONTEMPLADA, FamilyStatus.EM_ATENDIMENTO,
                    FamilyStatus.ATENDIDA))
            .stream()
            .sorted(Comparator
                .comparing(Family::getBenefitSlotTime,
                    Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(Family::getResponsibleName,
                    Comparator.nullsLast(Comparator.naturalOrder())))
            .toList();

        String[] headers = {
            "Nome do responsável", "CPF", "Telefone", "E-mail", "Endereço",
            "Pessoas na família", "Renda familiar (R$)", "Horário designado",
            "Check-in (entrada)", "Check-out (saída)", "Compareceu?",
            "Prioridade", "Confirmou presença?", "Data da confirmação", "Status"
        };

        try (Workbook wb = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Sheet sheet = wb.createSheet("Contempladas");

            CellStyle headerStyle = wb.createCellStyle();
            Font font = wb.createFont();
            font.setBold(true);
            headerStyle.setFont(font);

            Row header = sheet.createRow(0);
            for (int i = 0; i < headers.length; i++) {
                header.createCell(i).setCellValue(headers[i]);
                sheet.setColumnWidth(i, Math.min(40, Math.max(14, headers[i].length() + 4)) * 256);
            }
            header.forEach(cell -> cell.setCellStyle(headerStyle));
            sheet.createFreezePane(0, 1);

            int r = 1;
            for (Family f : families) {
                Row row = sheet.createRow(r++);
                int c = 0;
                row.createCell(c++).setCellValue(nvl(f.getResponsibleName()));
                row.createCell(c++).setCellValue(nvl(f.getCpf()));
                row.createCell(c++).setCellValue(nvl(f.getPhone()));
                row.createCell(c++).setCellValue(nvl(f.getEmail()));
                row.createCell(c++).setCellValue(nvl(f.getAddress()));
                row.createCell(c++).setCellValue(f.getHouseholdSize() == null ? "" : f.getHouseholdSize().toString());
                row.createCell(c++).setCellValue(money(f.getTotalIncome()));
                row.createCell(c++).setCellValue(nvl(f.getBenefitSlotTime()));
                row.createCell(c++).setCellValue(f.getBenefitCheckedInAt() == null
                    ? "" : f.getBenefitCheckedInAt().format(DATE_TIME_FMT));
                row.createCell(c++).setCellValue(f.getBenefitDeliveredAt() == null
                    ? "" : f.getBenefitDeliveredAt().format(DATE_TIME_FMT));
                row.createCell(c++).setCellValue(f.getBenefitDeliveredAt() != null ? "Sim"
                    : f.getBenefitCheckedInAt() != null ? "Na fila" : "Não");
                row.createCell(c++).setCellValue(f.getBenefitEarlySlot() != null && f.getBenefitEarlySlot()
                    ? "Sim" : "Não");
                row.createCell(c++).setCellValue(f.getBenefitConfirmedAt() != null ? "Sim" : "Não");
                row.createCell(c++).setCellValue(f.getBenefitConfirmedAt() == null
                    ? "" : f.getBenefitConfirmedAt().format(DATE_FMT));
                row.createCell(c++).setCellValue(f.getStatus() == null ? "" : f.getStatus().name());
            }

            wb.write(out);
            return out.toByteArray();
        } catch (Exception e) {
            throw new IllegalStateException("Não foi possível gerar a planilha de contempladas.", e);
        }
    }

    private String channelLabel(String channel) {
        if (channel == null) return "";
        return switch (channel) {
            case "SITE" -> "Site";
            case "INSTAGRAM" -> "Instagram";
            case "PROJETO" -> "Projeto/Indicação";
            default -> channel;
        };
    }

    private String yn(Boolean value) {
        return Boolean.TRUE.equals(value) ? "Sim" : "Não";
    }

    private String money(BigDecimal value) {
        return value == null ? "" : value.toPlainString();
    }

    private String nvl(String value) {
        return value == null ? "" : value;
    }
}
