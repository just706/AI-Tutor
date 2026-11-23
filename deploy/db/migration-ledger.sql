CREATE TABLE IF NOT EXISTS deployment_migration_ledger (
    id BIGINT NOT NULL AUTO_INCREMENT,
    script_name VARCHAR(191) NOT NULL,
    checksum CHAR(64) NOT NULL,
    status VARCHAR(16) NOT NULL,
    applied_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    details VARCHAR(500) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_deployment_migration_script (script_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
