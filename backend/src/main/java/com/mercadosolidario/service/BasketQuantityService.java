package com.mercadosolidario.service;

import com.mercadosolidario.model.Product;
import com.mercadosolidario.repository.ProductRepository;
import lombok.RequiredArgsConstructor;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Planilha Excel para definir em massa a "quantidade por família" (cesta) de cada item. */
@Service
@RequiredArgsConstructor
public class BasketQuantityService {

    private final ProductRepository productRepository;
    private final AuditService auditService;

    private static final String[] HEADERS = {
        "ID", "Item", "Unidade", "Quantidade por família", "Estoque atual", "Ativo"
    };

    @Transactional(readOnly = true)
    public byte[] exportWorkbook() {
        List<Product> products = productRepository.findAll().stream()
            .sorted(Comparator.comparing(Product::getName, Comparator.nullsLast(String::compareTo)))
            .toList();

        try (Workbook wb = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Sheet sheet = wb.createSheet("Cesta");

            CellStyle headerStyle = wb.createCellStyle();
            Font font = wb.createFont();
            font.setBold(true);
            headerStyle.setFont(font);

            Row header = sheet.createRow(0);
            for (int i = 0; i < HEADERS.length; i++) {
                header.createCell(i).setCellValue(HEADERS[i]);
                sheet.setColumnWidth(i, Math.min(40, Math.max(14, HEADERS[i].length() + 4)) * 256);
            }
            header.forEach(cell -> cell.setCellStyle(headerStyle));
            sheet.createFreezePane(0, 1);

            int rowIndex = 1;
            for (Product p : products) {
                Row row = sheet.createRow(rowIndex++);
                row.createCell(0).setCellValue(p.getId());
                row.createCell(1).setCellValue(p.getName());
                row.createCell(2).setCellValue(p.getUnit());
                if (p.getBasketQuantity() != null) {
                    row.createCell(3).setCellValue(p.getBasketQuantity());
                }
                row.createCell(4).setCellValue(p.getCurrentQuantity() == null ? 0 : p.getCurrentQuantity());
                row.createCell(5).setCellValue(Boolean.TRUE.equals(p.getActive()) ? "Sim" : "Não");
            }
            wb.write(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException("Não foi possível gerar a planilha.", e);
        }
    }

    @Transactional
    public BasketQuantityImportResult importWorkbook(MultipartFile file) {
        List<Product> products = productRepository.findAll();
        Map<Long, Product> byId = new HashMap<>();
        Map<String, Product> byName = new HashMap<>();
        for (Product p : products) {
            byId.put(p.getId(), p);
            byName.putIfAbsent(p.getName().trim().toLowerCase(), p);
        }

        List<String> errors = new ArrayList<>();
        int updated = 0;
        int rowNumber = 0;

        try (Workbook wb = WorkbookFactory.create(file.getInputStream())) {
            Sheet sheet = wb.getSheetAt(0);
            for (int i = 1; i <= sheet.getLastRowNum(); i++) {
                Row row = sheet.getRow(i);
                if (row == null) continue;
                rowNumber = i + 1;
                String name = cellString(row, 1);
                if (name.isBlank()) continue; // linha vazia

                Product product = null;
                Long id = cellLong(row, 0);
                if (id != null) {
                    product = byId.get(id);
                }
                if (product == null) {
                    product = byName.get(name.trim().toLowerCase());
                }
                if (product == null) {
                    errors.add("Linha " + rowNumber + " (" + name + "): item não encontrado.");
                    continue;
                }

                String qtyText = cellString(row, 3).trim();
                Integer quantity;
                if (qtyText.isEmpty()) {
                    quantity = null;
                } else {
                    try {
                        quantity = Integer.valueOf(qtyText.replace(",", ".").split("\\.")[0].trim());
                        if (quantity < 0) throw new NumberFormatException();
                    } catch (NumberFormatException e) {
                        errors.add("Linha " + rowNumber + " (" + name + "): quantidade inválida '" + qtyText + "'.");
                        continue;
                    }
                }
                if (quantity != null && quantity == 0) {
                    quantity = null;
                }
                product.setBasketQuantity(quantity);
                productRepository.save(product);
                updated++;
            }
        } catch (IOException e) {
            throw new IllegalArgumentException("Não foi possível ler a planilha. Envie um arquivo .xlsx.", e);
        }

        auditService.log("BASKET_QUANTITIES_IMPORTED", "Product", null,
            "{\"updated\": " + updated + ", \"errors\": " + errors.size() + "}");
        return new BasketQuantityImportResult(updated, errors);
    }

    private String cellString(Row row, int index) {
        Cell cell = row.getCell(index);
        if (cell == null) return "";
        return switch (cell.getCellType()) {
            case STRING -> cell.getStringCellValue();
            case NUMERIC -> {
                double v = cell.getNumericCellValue();
                yield v == Math.floor(v) ? String.valueOf((long) v) : String.valueOf(v);
            }
            case BOOLEAN -> String.valueOf(cell.getBooleanCellValue());
            default -> "";
        };
    }

    private Long cellLong(Row row, int index) {
        String text = cellString(row, index).trim();
        if (text.isEmpty()) return null;
        try {
            return Long.valueOf(text);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    public record BasketQuantityImportResult(int updated, List<String> errors) {
    }
}
