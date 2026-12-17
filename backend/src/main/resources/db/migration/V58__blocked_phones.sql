-- Telefone bloqueado para qualquer cadastro (famílias e Run), todos os anos.
INSERT INTO system_settings (setting_key, setting_value, description, updated_at)
SELECT 'blocked.phones', '11840316730',
       'Telefones bloqueados de cadastro, separados por vírgula', CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM system_settings WHERE setting_key = 'blocked.phones');
