package com.mercadosolidario.dto.family;

import java.util.List;

public record ProjectImportResult(
        String fileName,
        int totalRows,
        int created,
        int failed,
        List<String> createdNames,
        List<RowError> errors) {

    public record RowError(int row, String name, List<String> messages) {
    }
}
