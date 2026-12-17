package com.mercadosolidario.service;

import com.mercadosolidario.dto.family.FamilyCreateRequest;
import com.mercadosolidario.dto.family.ProjectImportResult;
import com.mercadosolidario.model.enums.FamilyOrigin;
import com.mercadosolidario.model.enums.RequestReason;
import lombok.RequiredArgsConstructor;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import static com.mercadosolidario.util.SpreadsheetText.*;

/**
 * Importação em massa de cadastros de famílias por projetos/parceiros.
 * O responsável pelo projeto baixa a planilha modelo, preenche uma família por
 * linha e envia o arquivo; cada linha válida vira um cadastro com canal PROJETO.
 */
@Service
@RequiredArgsConstructor
public class ProjectRegistrationService {

    private static final int HEADER_SCAN_ROWS = 5;
    private static final int MAX_ROWS = 500;

    /** Ordem e nomes das colunas da planilha modelo (a chave é o cabeçalho normalizado). */
    private static final LinkedHashMap<String, String> COLUMNS = new LinkedHashMap<>();

    static {
        COLUMNS.put("NOME COMPLETO", "Nome completo");
        COLUMNS.put("CPF", "CPF");
        COLUMNS.put("TELEFONE", "Telefone");
        COLUMNS.put("EMAIL", "E-mail (opcional)");
        COLUMNS.put("ENDERECO", "Endereço");
        COLUMNS.put("CONJUGE", "Cônjuge");
        COLUMNS.put("PESSOAS NA FAMILIA", "Pessoas na família");
        COLUMNS.put("RENDA FAMILIAR R", "Renda familiar (R$)");
        COLUMNS.put("PAGA ALUGUEL SIM NAO", "Paga aluguel? (SIM/NÃO)");
        COLUMNS.put("VALOR DO ALUGUEL R", "Valor do aluguel (R$)");
        COLUMNS.put("TEM CRIANCA SIM NAO", "Tem criança? (SIM/NÃO)");
        COLUMNS.put("IDADE DAS CRIANCAS", "Idade das crianças");
        COLUMNS.put("TEM IDOSO SIM NAO", "Tem idoso? (SIM/NÃO)");
        COLUMNS.put("IDADE DOS IDOSOS", "Idade dos idosos");
        COLUMNS.put("PESSOA COM DEFICIENCIA NEURODIVERGENCIA SIM NAO",
            "Pessoa com deficiência/neurodivergência? (SIM/NÃO)");
        COLUMNS.put("QUANTAS PESSOAS PCD NEURODIVERGENCIA", "Quantas pessoas PcD/neurodivergência");
        COLUMNS.put("RECEBE BENEFICIO SIM NAO", "Recebe benefício? (SIM/NÃO)");
        COLUMNS.put("QUAL BENEFICIO", "Qual benefício?");
        COLUMNS.put("MAIOR NECESSIDADE", "Maior necessidade");
        COLUMNS.put("OBSERVACAO", "Observação");
        COLUMNS.put("ESTOU CIENTE E AUTORIZO A VERIFICACAO SIM", "Estou ciente e autorizo a verificação? (SIM)");
    }

    private static final Map<String, RequestReason> REASONS = new LinkedHashMap<>();
    private static final Map<String, String> REASON_LABELS = new LinkedHashMap<>();

    static {
        addReason("DESEMPREGO", "Desemprego", RequestReason.DESEMPREGO);
        addReason("BAIXA RENDA", "Baixa renda", RequestReason.BAIXA_RENDA);
        addReason("EMERGENCIA FINANCEIRA", "Emergência financeira", RequestReason.EMERGENCIA_FINANCEIRA);
        addReason("DOENCA NA FAMILIA", "Doença na família", RequestReason.DOENCA_FAMILIA);
        addReason("PERDA DE RENDA", "Perda de renda", RequestReason.PERDA_RENDA);
        addReason("SITUACAO HABITACIONAL", "Situação habitacional", RequestReason.SITUACAO_HABITACIONAL);
        addReason("FAMILIA NUMEROSA", "Família numerosa", RequestReason.FAMILIA_NUMEROSA);
        addReason("OUTRO", "Outro", RequestReason.OUTRO);
    }

    private static void addReason(String normalized, String label, RequestReason reason) {
        REASONS.put(normalized, reason);
        REASON_LABELS.put(normalized, label);
    }

    private final FamilyService familyService;
    private final BlockedPhoneService blockedPhoneService;

    /** Planilha modelo para o projeto: colunas fixas, instruções e valores aceitos. */
    public byte[] buildTemplate() {
        try (Workbook wb = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Sheet sheet = wb.createSheet("Cadastros");
            Row header = sheet.createRow(0);
            CellStyle headerStyle = wb.createCellStyle();
            Font font = wb.createFont();
            font.setBold(true);
            headerStyle.setFont(font);
            int i = 0;
            for (String name : COLUMNS.values()) {
                Cell cell = header.createCell(i++);
                cell.setCellValue(name);
                cell.setCellStyle(headerStyle);
                sheet.setColumnWidth(i - 1, 24 * 256);
            }
            sheet.createFreezePane(0, 1);

            Sheet help = wb.createSheet("Instruções");
            String[] lines = {
                "Cadastro de famílias via projeto — Mercado Solidário",
                "Preencha somente a aba 'Cadastros', uma família por linha, a partir da linha 2.",
                "Colunas com * são obrigatórias: se a linha tiver nome, todos os obrigatórios devem estar preenchidos.",
                "Não altere a linha 1 (cabeçalho), a ordem das colunas ou o nome das abas.",
                "",
                "Responda SIM ou NÃO nas colunas de pergunta (aluguel, criança, idoso, deficiência/neurodivergência, benefício, ciência).",
                "Se marcar SIM em 'Tem criança?', 'Tem idoso?', 'deficiência/neurodivergência' ou 'Recebe benefício?', o campo de detalhe correspondente é obrigatório.",
                "CPF: escreva os 11 dígitos; o formato 000.000.000-00 também é aceito.",
                "E-mail é opcional; quando informado, é usado para enviar o QR Code de beneficiado.",
                "Renda familiar e valor do aluguel: use vírgula para centavos (ex.: 1.500,00) ou apenas números.",
                "'Estou ciente e autorizo a verificação?' deve ser SIM em todas as linhas — ao preencher, a pessoa declara que os dados são verdadeiros e autoriza a verificação de documentos.",
                "Maior necessidade: escolha uma das opções — Desemprego, Baixa renda, Emergência financeira, Doença na família, Perda de renda, Situação habitacional, Família numerosa, Outro.",
                "Linhas incompletas ou inválidas não são cadastradas; o sistema mostra quais nomes foram aceitos e o que falta em cada linha recusada.",
                "Corrija a planilha e envie novamente — linhas já cadastradas serão recusadas como duplicadas."
            };
            for (int r = 0; r < lines.length; r++) {
                help.createRow(r).createCell(0).setCellValue(lines[r]);
            }
            help.setColumnWidth(0, 110 * 256);

            wb.write(out);
            return out.toByteArray();
        } catch (Exception e) {
            throw new IllegalStateException("Não foi possível gerar a planilha modelo.");
        }
    }

    /**
     * Lê a planilha e cadastra cada linha válida. Não é transacional como um todo:
     * cada família é salva em transação própria para que uma linha com erro
     * não impeça as demais.
     */
    public ProjectImportResult importSheet(MultipartFile file, String coordinatorName, String projectName) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Selecione uma planilha.");
        }
        String fileName = truncate(Objects.requireNonNullElse(file.getOriginalFilename(), "planilha"), 255);
        String lower = fileName.toLowerCase(Locale.ROOT);
        if (!lower.endsWith(".xlsx") && !lower.endsWith(".xls")) {
            throw new IllegalArgumentException("Formato não suportado. Envie um arquivo .xlsx ou .xls (Excel).");
        }
        String coordinator = truncate(coordinatorName, 255);
        String project = truncate(projectName, 255);
        if (coordinator == null || project == null) {
            throw new IllegalArgumentException("Informe o nome do responsável pelo projeto e o nome do projeto.");
        }

        List<RowData> rows = readRows(file);
        List<String> createdNames = new ArrayList<>();
        List<ProjectImportResult.RowError> errors = new ArrayList<>();
        Set<String> seenCpfs = new HashSet<>();
        Set<String> seenNames = new HashSet<>();
        int failed = 0;

        for (RowData row : rows) {
            List<String> messages = validateRow(row, seenCpfs, seenNames);
            if (!messages.isEmpty()) {
                failed++;
                errors.add(new ProjectImportResult.RowError(row.rowNumber(), row.name(), messages));
                continue;
            }
            try {
                familyService.create(toRequest(row, coordinator, project));
                createdNames.add(row.name());
                if (row.cpf() != null) seenCpfs.add(row.cpf());
                seenNames.add(normalize(row.name()));
            } catch (Exception e) {
                failed++;
                String reason = e.getMessage() != null ? e.getMessage() : "erro ao cadastrar";
                errors.add(new ProjectImportResult.RowError(row.rowNumber(), row.name(), List.of(reason)));
            }
        }

        return new ProjectImportResult(fileName, rows.size(), createdNames.size(), failed, createdNames, errors);
    }

    // ---------- leitura da planilha ----------

    private record RowData(int rowNumber, Map<String, String> cells,
                           String name, String cpf) {
    }

    private List<RowData> readRows(MultipartFile file) {
        try (InputStream in = file.getInputStream(); Workbook workbook = org.apache.poi.ss.usermodel.WorkbookFactory.create(in)) {
            List<RowData> rows = new ArrayList<>();
            for (Sheet sheet : workbook) {
                if (normalize(sheet.getSheetName()).startsWith("INSTRUC")) continue;
                Map<String, Integer> cols = detectColumns(sheet);
                if (cols == null) continue;
                int last = Math.min(sheet.getLastRowNum(), cols.get("__header__") + MAX_ROWS + 1);
                for (int r = cols.get("__header__") + 1; r <= last; r++) {
                    Row excelRow = sheet.getRow(r);
                    if (excelRow == null) continue;
                    Map<String, String> cells = new HashMap<>();
                    boolean any = false;
                    for (Map.Entry<String, Integer> e : cols.entrySet()) {
                        if (e.getKey().startsWith("__")) continue;
                        String value = text(excelRow, e.getValue());
                        cells.put(e.getKey(), value);
                        if (!value.isBlank()) any = true;
                    }
                    if (!any) continue;
                    String name = truncate(cells.getOrDefault("NOME COMPLETO", "").replaceAll("\\s+", " "), 255);
                    String cpf = validCpfOrNull(cells.getOrDefault("CPF", ""));
                    rows.add(new RowData(r + 1, cells, name == null ? "" : name, cpf));
                }
            }
            return rows;
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("Não foi possível ler a planilha. Verifique se o arquivo está íntegro e use o modelo fornecido.");
        }
    }

    /** Localiza a linha de cabeçalho e devolve mapa coluna-normalizada → índice. */
    private Map<String, Integer> detectColumns(Sheet sheet) {
        for (int r = 0; r <= Math.min(sheet.getLastRowNum(), HEADER_SCAN_ROWS); r++) {
            Row row = sheet.getRow(r);
            if (row == null) continue;
            Map<String, Integer> found = new HashMap<>();
            for (Cell cell : row) {
                String key = normalize(cellText(cell));
                if (COLUMNS.containsKey(key)) found.put(key, cell.getColumnIndex());
            }
            if (found.size() >= COLUMNS.size() / 2 && found.containsKey("CPF") && found.containsKey("NOME COMPLETO")) {
                found.put("__header__", r);
                return found;
            }
        }
        return null;
    }

    private String text(Row row, Integer col) {
        if (col == null) return "";
        Cell cell = row.getCell(col);
        return cell == null ? "" : cellText(cell).trim();
    }

    // ---------- validação ----------

    private List<String> validateRow(RowData row, Set<String> seenCpfs, Set<String> seenNames) {
        List<String> m = new ArrayList<>();
        Map<String, String> c = row.cells();
        String v;

        if (row.name() == null || normalize(row.name()).length() < 3) {
            m.add("Nome completo é obrigatório.");
        }
        if (row.cpf() == null) {
            String raw = c.getOrDefault("CPF", "");
            m.add(raw.isBlank() ? "CPF é obrigatório." : "CPF inválido.");
        } else if (seenCpfs.contains(row.cpf())) {
            m.add("CPF repetido na planilha.");
        }
        String phone = phoneOrNull(c.getOrDefault("TELEFONE", ""));
        if (phone == null) {
            m.add(c.getOrDefault("TELEFONE", "").isBlank() ? "Telefone é obrigatório." : "Telefone inválido.");
        } else if (blockedPhoneService.isBlocked(phone)) {
            m.add("Telefone bloqueado — não pode se cadastrar.");
        }
        String email = blankToNull(c.getOrDefault("EMAIL", ""));
        if (email != null && (email.length() > 255 || !email.matches("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$"))) {
            m.add("E-mail inválido.");
        }
        if (truncate(c.getOrDefault("ENDERECO", ""), 500) == null) {
            m.add("Endereço é obrigatório.");
        }
        Integer household = parseInt(c.getOrDefault("PESSOAS NA FAMILIA", ""));
        if (household == null || household < 1) {
            m.add("Pessoas na família é obrigatório (número total, mínimo 1).");
        }
        BigDecimal income = parseMoney(c.getOrDefault("RENDA FAMILIAR R", ""));
        if (income == null) {
            m.add("Renda familiar é obrigatória (use 0 se não houver renda).");
        }

        Boolean rent = yesNo(c.getOrDefault("PAGA ALUGUEL SIM NAO", ""), m, "Paga aluguel?");
        if (rent != null && rent && parseMoney(c.getOrDefault("VALOR DO ALUGUEL R", "")) == null
                && !c.getOrDefault("VALOR DO ALUGUEL R", "").isBlank()) {
            m.add("Valor do aluguel inválido.");
        }

        Boolean children = yesNo(c.getOrDefault("TEM CRIANCA SIM NAO", ""), m, "Tem criança?");
        if (Boolean.TRUE.equals(children) && truncate(c.getOrDefault("IDADE DAS CRIANCAS", ""), 255) == null) {
            m.add("Informe a idade das crianças.");
        }
        Boolean elderly = yesNo(c.getOrDefault("TEM IDOSO SIM NAO", ""), m, "Tem idoso?");
        if (Boolean.TRUE.equals(elderly) && truncate(c.getOrDefault("IDADE DOS IDOSOS", ""), 255) == null) {
            m.add("Informe a idade dos idosos.");
        }
        Boolean disabled = yesNo(c.getOrDefault("PESSOA COM DEFICIENCIA NEURODIVERGENCIA SIM NAO", ""), m,
            "Pessoa com deficiência/neurodivergência?");
        Integer disabledCount = parseInt(c.getOrDefault("QUANTAS PESSOAS PCD NEURODIVERGENCIA", ""));
        if (Boolean.TRUE.equals(disabled) && (disabledCount == null || disabledCount < 1)) {
            m.add("Informe quantas pessoas com deficiência/neurodivergência.");
        }

        Boolean benefit = yesNo(c.getOrDefault("RECEBE BENEFICIO SIM NAO", ""), m, "Recebe benefício?");
        if (Boolean.TRUE.equals(benefit) && truncate(c.getOrDefault("QUAL BENEFICIO", ""), 255) == null) {
            m.add("Informe qual benefício é recebido.");
        }

        String reasonRaw = normalize(c.getOrDefault("MAIOR NECESSIDADE", ""));
        if (!REASONS.containsKey(reasonRaw)) {
            m.add("Maior necessidade é obrigatória. Opções: " + String.join(", ", REASON_LABELS.values()) + ".");
        }

        String consent = normalize(c.getOrDefault("ESTOU CIENTE E AUTORIZO A VERIFICACAO SIM", ""));
        if (!consent.equals("SIM")) {
            m.add("Marque SIM em 'Estou ciente e autorizo a verificação?'.");
        }

        if (m.isEmpty() && row.cpf() != null && seenCpfs.contains(row.cpf())) {
            m.add("CPF repetido na planilha.");
        }
        if (m.isEmpty() && seenNames.contains(normalize(row.name()))) {
            m.add("Nome repetido na planilha.");
        }
        return m;
    }

    /** SIM/NÃO obrigatório; devolve null quando a célula está em branco ou inválida (erro já registrado). */
    private Boolean yesNo(String raw, List<String> messages, String label) {
        String n = normalize(raw);
        if (n.equals("SIM") || n.equals("S")) return true;
        if (n.equals("NAO") || n.equals("N")) return false;
        messages.add(label + " deve ser respondido com SIM ou NÃO.");
        return null;
    }

    private Integer parseInt(String raw) {
        String v = raw == null ? "" : raw.trim().replace(" ", "");
        if (!v.matches("\\d+")) return null;
        try {
            return Integer.valueOf(v);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /** Aceita "1.500,00", "1500.50", "1500" e "0". */
    private BigDecimal parseMoney(String raw) {
        String v = raw.trim().replace(" ", "");
        if (v.isEmpty()) return null;
        try {
            if (v.contains(",")) {
                v = v.replace(".", "").replace(",", ".");
            } else if (v.matches("\\d{1,3}(\\.\\d{3})+")) {
                v = v.replace(".", "");
            }
            BigDecimal value = new BigDecimal(v);
            return value.signum() < 0 ? null : value;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    // ---------- montagem do cadastro ----------

    private FamilyCreateRequest toRequest(RowData row, String coordinator, String project) {
        Map<String, String> c = row.cells();
        boolean children = yesOrNo(c.getOrDefault("TEM CRIANCA SIM NAO", ""));
        boolean elderly = yesOrNo(c.getOrDefault("TEM IDOSO SIM NAO", ""));
        boolean disabled = yesOrNo(c.getOrDefault("PESSOA COM DEFICIENCIA NEURODIVERGENCIA SIM NAO", ""));
        boolean benefit = yesOrNo(c.getOrDefault("RECEBE BENEFICIO SIM NAO", ""));
        boolean rent = yesOrNo(c.getOrDefault("PAGA ALUGUEL SIM NAO", ""));

        return FamilyCreateRequest.builder()
            .responsibleName(row.name())
            .cpf(row.cpf())
            .phone(phoneOrNull(c.getOrDefault("TELEFONE", "")))
            .email(blankToNull(c.getOrDefault("EMAIL", "")))
            .address(truncate(c.getOrDefault("ENDERECO", ""), 500))
            .spouseName(blankToNull(c.getOrDefault("CONJUGE", "")))
            .householdSize(parseInt(c.getOrDefault("PESSOAS NA FAMILIA", "")))
            .totalIncome(parseMoney(c.getOrDefault("RENDA FAMILIAR R", "")))
            .paysRent(rent)
            .rentValue(rent ? parseMoney(c.getOrDefault("VALOR DO ALUGUEL R", "")) : null)
            .disabledCount(disabled ? parseInt(c.getOrDefault("QUANTAS PESSOAS PCD NEURODIVERGENCIA", "")) : 0)
            .requestReason(REASONS.get(normalize(c.getOrDefault("MAIOR NECESSIDADE", ""))))
            .origin(FamilyOrigin.INDICACAO)
            .referrerName(project)
            .referralCoordinator(coordinator)
            .observations(blankToNull(c.getOrDefault("OBSERVACAO", "")))
            .hasChildren(children)
            .childrenAges(children ? truncate(c.getOrDefault("IDADE DAS CRIANCAS", ""), 255) : null)
            .hasElderly(elderly)
            .elderlyAges(elderly ? truncate(c.getOrDefault("IDADE DOS IDOSOS", ""), 255) : null)
            .receivesBenefit(benefit)
            .benefitDetails(benefit ? truncate(c.getOrDefault("QUAL BENEFICIO", ""), 255) : null)
            .documentsConsent(true)
            .registrationChannel("PROJETO")
            .build();
    }

    private boolean yesOrNo(String raw) {
        String n = normalize(raw);
        return n.equals("SIM") || n.equals("S");
    }

    private String blankToNull(String raw) {
        if (raw == null) return null;
        String t = truncate(raw.replaceAll("\\s+", " "), 2000);
        return t;
    }
}
