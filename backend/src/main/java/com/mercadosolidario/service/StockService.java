package com.mercadosolidario.service;

import com.mercadosolidario.dto.stock.*;
import com.mercadosolidario.exception.ConflictException;
import com.mercadosolidario.exception.InsufficientStockException;
import com.mercadosolidario.exception.ResourceNotFoundException;
import com.mercadosolidario.model.AuditLog;
import com.mercadosolidario.model.Family;
import com.mercadosolidario.model.Product;
import com.mercadosolidario.model.StockMovement;
import com.mercadosolidario.model.User;
import com.mercadosolidario.model.enums.MovementType;
import com.mercadosolidario.repository.AuditLogRepository;
import com.mercadosolidario.repository.ProductRepository;
import com.mercadosolidario.repository.StockMovementRepository;
import com.mercadosolidario.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.util.Comparator;
import java.util.List;

@Service
@RequiredArgsConstructor
public class StockService {

    private final ProductRepository productRepository;
    private final StockMovementRepository movementRepository;
    private final UserRepository userRepository;
    private final AuditLogRepository auditLogRepository;

    @Transactional(readOnly = true)
    public List<ProductResponse> listProducts(boolean includeInactive) {
        List<Product> products = includeInactive
            ? productRepository.findAll()
            : productRepository.findByActiveTrue();
        return products.stream().map(this::toProductResponse).toList();
    }

    @Transactional(readOnly = true)
    public ProductResponse getProduct(Long id) {
        return toProductResponse(requireProduct(id));
    }

    @Transactional
    public ProductResponse createProduct(ProductRequest request) {
        Product product = new Product();
        apply(product, request);
        product.setCurrentQuantity(0);
        product.setActive(true);
        product.setPickCode(nextPickCode());
        Product saved = productRepository.save(product);
        audit("PRODUCT_CREATED", "Product", saved.getId(), actor());
        Integer initial = request.getInitialQuantity();
        if (initial != null && initial > 0) {
            StockMovementRequest movement = new StockMovementRequest();
            movement.setProductId(saved.getId());
            movement.setType(MovementType.AJUSTE);
            movement.setAdjustmentDirection(StockMovementRequest.AdjustmentDirection.ENTRADA);
            movement.setQuantity(initial);
            movement.setReason("Estoque inicial — cadastro do produto");
            registerMovement(movement, null);
        }
        return toProductResponse(productRepository.findById(saved.getId()).orElse(saved));
    }

    @Transactional
    public ProductResponse updateProduct(Long id, ProductRequest request) {
        Product product = productRepository.findByIdForUpdate(id)
            .orElseThrow(() -> new ResourceNotFoundException("Produto não encontrado"));
        apply(product, request);
        Product saved = productRepository.save(product);
        audit("PRODUCT_UPDATED", "Product", saved.getId(), actor());
        Integer initial = request.getInitialQuantity();
        if (initial != null && initial > 0) {
            StockMovementRequest movement = new StockMovementRequest();
            movement.setProductId(saved.getId());
            movement.setType(MovementType.AJUSTE);
            movement.setAdjustmentDirection(StockMovementRequest.AdjustmentDirection.ENTRADA);
            movement.setQuantity(initial);
            movement.setReason("Estoque informado na edição do produto");
            registerMovement(movement, null);
        }
        return toProductResponse(productRepository.findById(saved.getId()).orElse(saved));
    }

    @Transactional
    public ProductResponse updateStatus(Long id, ProductStatusRequest request) {
        Product product = productRepository.findByIdForUpdate(id)
            .orElseThrow(() -> new ResourceNotFoundException("Produto não encontrado"));
        product.setActive(request.active());
        Product saved = productRepository.save(product);
        audit(request.active() ? "PRODUCT_ACTIVATED" : "PRODUCT_DEACTIVATED",
            "Product", saved.getId(), actor());
        return toProductResponse(saved);
    }

    @Transactional(readOnly = true)
    public StockSummaryResponse summary() {
        List<Product> activeProducts = productRepository.findByActiveTrue();
        List<ProductResponse> response = activeProducts.stream().map(this::toProductResponse).toList();
        long lowStock = response.stream().filter(ProductResponse::lowStock).count();
        return new StockSummaryResponse(activeProducts.size(), lowStock, response);
    }

    @Transactional(readOnly = true)
    public List<ProductResponse> lowStock() {
        return productRepository.findLowStockProducts().stream().map(this::toProductResponse).toList();
    }

    @Transactional(readOnly = true)
    public List<StockMovementResponse> productMovements(Long productId) {
        requireProduct(productId);
        return movementRepository.findByProductIdOrderByCreatedAtDesc(productId)
            .stream().map(this::toMovementResponse).toList();
    }

    @Transactional(readOnly = true)
    public List<StockMovementResponse> recentMovements() {
        return movementRepository.findTop200ByOrderByCreatedAtDescIdDesc()
            .stream().map(this::toMovementResponse).toList();
    }

    @Transactional
    public StockMovementResponse registerMovement(StockMovementRequest request) {
        return toMovementResponse(registerMovement(request, null));
    }

    /**
     * Corrige quantidade/motivo de um lançamento e ajusta o saldo do produto,
     * deslocando os saldos dos lançamentos posteriores do mesmo produto.
     * Movimentações de distribuição não podem ser editadas (vinculadas à entrega).
     */
    @Transactional
    public StockMovementResponse updateMovement(Long id, StockMovementUpdateRequest request) {
        StockMovement movement = movementRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Movimentação não encontrada"));
        if (movement.getType() == MovementType.SAIDA_DISTRIBUICAO) {
            throw new ConflictException(
                "Movimentações de distribuição não podem ser editadas — refaça a entrega da família.");
        }
        if (request.quantity() == null || request.quantity() <= 0) {
            throw new IllegalArgumentException("A quantidade deve ser maior que zero.");
        }
        Product product = productRepository.findByIdForUpdate(movement.getProduct().getId())
            .orElseThrow(() -> new ResourceNotFoundException("Produto não encontrado"));

        int unitEffect = movementEffect(movement);
        int oldQuantity = movement.getQuantity();
        int newQuantity = request.quantity();
        long signedDelta = (long) unitEffect * (newQuantity - oldQuantity);

        int current = product.getCurrentQuantity() == null ? 0 : product.getCurrentQuantity();
        long nextBalance = (long) current + signedDelta;
        if (nextBalance < 0) {
            throw new InsufficientStockException(
                "A correção deixaria o estoque de " + product.getName() + " negativo.");
        }
        if (nextBalance > Integer.MAX_VALUE) {
            throw new ConflictException("A quantidade resultante excede o limite suportado.");
        }
        Integer previous = movement.getPreviousBalance();
        if (previous != null) {
            long corrected = (long) previous + (long) unitEffect * newQuantity;
            if (corrected < 0) {
                throw new IllegalArgumentException(
                    "A correção deixaria o saldo deste lançamento negativo.");
            }
            movement.setNewBalance((int) corrected);
        }
        movement.setQuantity(newQuantity);
        if (request.reason() != null && !request.reason().isBlank()) {
            movement.setReason(request.reason().trim());
        }
        if (request.observation() != null) {
            movement.setObservation(trimToNull(request.observation()));
        }
        product.setCurrentQuantity((int) nextBalance);
        productRepository.save(product);
        if (signedDelta != 0) {
            movementRepository.shiftPreviousBalances(product.getId(), id, (int) signedDelta);
            movementRepository.shiftNewBalances(product.getId(), id, (int) signedDelta);
        }
        StockMovement saved = movementRepository.save(movement);
        audit("STOCK_MOVEMENT_UPDATED", "StockMovement", saved.getId(),
            "username=" + actor() + ",productId=" + product.getId()
                + ",movementId=" + id + ",oldQuantity=" + oldQuantity
                + ",newQuantity=" + newQuantity + ",balanceDelta=" + signedDelta);
        return toMovementResponse(saved);
    }

    /** +1 para entradas, -1 para saídas; AJUSTE usa o sentido gravado nos saldos. */
    private int movementEffect(StockMovement movement) {
        return switch (movement.getType()) {
            case ENTRADA_DOACAO, ENTRADA_COMPRA, DEVOLUCAO -> 1;
            case PERDA, SAIDA_DISTRIBUICAO -> -1;
            case AJUSTE -> movement.getPreviousBalance() != null && movement.getNewBalance() != null
                && movement.getNewBalance() > movement.getPreviousBalance() ? 1 : -1;
        };
    }

    @Transactional
    public StockMovement registerDistributionMovement(Long productId, Integer quantity, Family family, String reason) {
        StockMovementRequest request = new StockMovementRequest();
        request.setProductId(productId);
        request.setType(MovementType.SAIDA_DISTRIBUICAO);
        request.setQuantity(quantity);
        request.setReason(reason);
        return registerMovement(request, family);
    }

    private StockMovement registerMovement(StockMovementRequest request, Family family) {
        Product product = productRepository.findByIdForUpdate(request.getProductId())
            .orElseThrow(() -> new ResourceNotFoundException("Produto não encontrado"));
        if (!Boolean.TRUE.equals(product.getActive())) {
            throw new ConflictException("Produto inativo não pode receber movimentações.");
        }
        if (request.getQuantity() == null || request.getQuantity() <= 0) {
            throw new IllegalArgumentException("A quantidade movimentada deve ser maior que zero.");
        }
        boolean inbound = isInbound(request);
        if (request.getType() == MovementType.AJUSTE && request.getAdjustmentDirection() == null) {
            throw new IllegalArgumentException("Informe se o ajuste aumenta ou reduz o saldo.");
        }
        int previous = product.getCurrentQuantity() == null ? 0 : product.getCurrentQuantity();
        long nextBalance = inbound
            ? (long) previous + request.getQuantity()
            : (long) previous - request.getQuantity();
        if (nextBalance < 0) {
            throw new InsufficientStockException("Estoque insuficiente para esta movimentação.");
        }
        if (nextBalance > Integer.MAX_VALUE) {
            throw new ConflictException("A quantidade resultante excede o limite suportado.");
        }

        String username = actor();
        StockMovement movement = new StockMovement();
        movement.setProduct(product);
        movement.setFamily(family);
        movement.setType(request.getType());
        movement.setQuantity(request.getQuantity());
        movement.setPreviousBalance(previous);
        movement.setNewBalance((int) nextBalance);
        movement.setActorUsername(username);
        userRepository.findByUsername(username).ifPresent(movement::setUser);
        movement.setReason(request.getReason().trim());
        movement.setObservation(trimToNull(request.getObservation()));

        product.setCurrentQuantity((int) nextBalance);
        productRepository.save(product);
        StockMovement saved = movementRepository.save(movement);
        audit(auditAction(request.getType()), "StockMovement", saved.getId(),
            "username=" + username + ",productId=" + product.getId()
                + ",previous=" + previous + ",quantity=" + request.getQuantity()
                + ",new=" + nextBalance + ",type=" + request.getType());
        return saved;
    }

    private boolean isInbound(StockMovementRequest request) {
        return switch (request.getType()) {
            case ENTRADA_DOACAO, ENTRADA_COMPRA, DEVOLUCAO -> true;
            case SAIDA_DISTRIBUICAO, PERDA -> false;
            case AJUSTE -> request.getAdjustmentDirection() == StockMovementRequest.AdjustmentDirection.ENTRADA;
        };
    }

    private String auditAction(MovementType type) {
        return switch (type) {
            case ENTRADA_DOACAO -> "STOCK_DONATION_RECEIVED";
            case ENTRADA_COMPRA -> "STOCK_PURCHASE_RECEIVED";
            case SAIDA_DISTRIBUICAO -> "STOCK_DISTRIBUTION_ISSUED";
            case PERDA -> "STOCK_LOSS_RECORDED";
            case DEVOLUCAO -> "STOCK_RETURN_RECEIVED";
            case AJUSTE -> "STOCK_ADJUSTED";
        };
    }

    private void apply(Product product, ProductRequest request) {
        product.setName(request.getName().trim());
        product.setCategory(trimToNull(request.getCategory()));
        product.setUnit(request.getUnit().trim());
        product.setMinimumQuantity(request.getMinimumQuantity() == null ? 0 : request.getMinimumQuantity());
        product.setBasketQuantity(request.getBasketQuantity());
        if (request.getNotes() != null) {
            product.setNotes(trimToNull(request.getNotes()));
        }
        product.setBarcode(trimToNull(request.getBarcode()));
    }

    /**
     * Garante que todo produto tenha código de bipagem (001, 002...),
     * preenchendo os que ficaram sem na ordem de cadastro. Idempotente.
     */
    @Transactional
    public void ensurePickCodes() {
        List<Product> products = productRepository.findAll().stream()
            .sorted(Comparator.comparing(Product::getId,
                Comparator.nullsLast(Comparator.naturalOrder())))
            .toList();
        int next = nextPickCodeNumber(products);
        boolean changed = false;
        for (Product product : products) {
            if (product.getPickCode() == null || product.getPickCode().isBlank()) {
                product.setPickCode(formatPickCode(next++));
                changed = true;
            }
        }
        if (changed) {
            productRepository.saveAll(products);
        }
    }

    /** Lista de referência para bipagem: código curto, produto e saldo em estoque. */
    @Transactional(readOnly = true)
    public byte[] pickListWorkbook() {
        List<Product> products = productRepository.findAll().stream()
            .sorted(Comparator.comparing(Product::getId,
                Comparator.nullsLast(Comparator.naturalOrder())))
            .toList();

        String[] headers = {
            "Código", "Produto", "Unidade", "Estoque atual",
            "Qtd. por família", "Código de barras"
        };

        try (Workbook wb = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Sheet sheet = wb.createSheet("Bipagem");

            CellStyle headerStyle = wb.createCellStyle();
            Font font = wb.createFont();
            font.setBold(true);
            headerStyle.setFont(font);

            Row header = sheet.createRow(0);
            for (int i = 0; i < headers.length; i++) {
                header.createCell(i).setCellValue(headers[i]);
                sheet.setColumnWidth(i, Math.min(40, Math.max(12, headers[i].length() + 4)) * 256);
            }
            header.forEach(cell -> cell.setCellStyle(headerStyle));
            sheet.createFreezePane(0, 1);

            int r = 1;
            for (Product p : products) {
                Row row = sheet.createRow(r++);
                int c = 0;
                row.createCell(c++).setCellValue(p.getPickCode() == null ? "" : p.getPickCode());
                row.createCell(c++).setCellValue(p.getName() == null ? "" : p.getName());
                row.createCell(c++).setCellValue(p.getUnit() == null ? "" : p.getUnit());
                row.createCell(c++).setCellValue(p.getCurrentQuantity() == null ? 0 : p.getCurrentQuantity());
                row.createCell(c++).setCellValue(p.getBasketQuantity() == null ? "" : p.getBasketQuantity().toString());
                row.createCell(c++).setCellValue(p.getBarcode() == null ? "" : p.getBarcode());
            }

            wb.write(out);
            return out.toByteArray();
        } catch (Exception e) {
            throw new IllegalStateException("Não foi possível gerar a lista de bipagem.", e);
        }
    }

    private String nextPickCode() {
        return formatPickCode(nextPickCodeNumber(productRepository.findAll()));
    }

    private int nextPickCodeNumber(List<Product> products) {
        int max = 0;
        for (Product product : products) {
            String code = product.getPickCode();
            if (code == null) continue;
            try {
                max = Math.max(max, Integer.parseInt(code.trim()));
            } catch (NumberFormatException ignored) {
                // código não numérico — ignora
            }
        }
        return max + 1;
    }

    private String formatPickCode(int number) {
        return String.format("%03d", number);
    }

    private Product requireProduct(Long id) {
        return productRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Produto não encontrado"));
    }

    private ProductResponse toProductResponse(Product product) {
        int current = product.getCurrentQuantity() == null ? 0 : product.getCurrentQuantity();
        int minimum = product.getMinimumQuantity() == null ? 0 : product.getMinimumQuantity();
        return new ProductResponse(
            product.getId(), product.getName(), product.getCategory(), product.getUnit(),
            current, minimum, product.getBasketQuantity(),
            Boolean.TRUE.equals(product.getActive()), current <= minimum,
            product.getCreatedAt(), product.getUpdatedAt(), product.getNotes(),
            product.getBarcode(), product.getPickCode()
        );
    }

    private StockMovementResponse toMovementResponse(StockMovement movement) {
        String username = movement.getActorUsername();
        if (username == null && movement.getUser() != null) {
            username = movement.getUser().getUsername();
        }
        return new StockMovementResponse(
            movement.getId(), movement.getProduct().getId(), movement.getProduct().getName(),
            movement.getType(), movement.getQuantity(), movement.getPreviousBalance(),
            movement.getNewBalance(), username, movement.getReason(), movement.getObservation(),
            movement.getCreatedAt()
        );
    }

    private void audit(String action, String entityType, Long entityId, String details) {
        AuditLog entry = new AuditLog();
        entry.setAction(action);
        entry.setEntityType(entityType);
        entry.setEntityId(entityId);
        entry.setDetails(details);
        String username = actor();
        userRepository.findByUsername(username).ifPresent(entry::setUser);
        auditLogRepository.save(entry);
    }

    private String actor() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()
                || authentication.getName() == null || authentication.getName().isBlank()
                || "anonymousUser".equals(authentication.getName())) {
            throw new IllegalStateException("Usuário autenticado obrigatório para esta operação.");
        }
        return authentication.getName();
    }

    private String trimToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
