-- Código de barras (EAN/UPC) dos produtos para baixa por leitura na entrega.
ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode VARCHAR(64);
