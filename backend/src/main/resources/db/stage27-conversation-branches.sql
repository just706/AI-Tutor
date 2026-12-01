-- 保存分支来源；旧会话保持为空，重复执行安全。
SET @stage27_exists = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'conversation' AND column_name = 'parent_conversation_id');
SET @stage27_sql = IF(@stage27_exists = 0, 'ALTER TABLE conversation ADD COLUMN parent_conversation_id BIGINT NULL', 'SELECT 1');
PREPARE stage27_statement FROM @stage27_sql;
EXECUTE stage27_statement;
DEALLOCATE PREPARE stage27_statement;
SET @stage27_exists = (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'conversation' AND column_name = 'parent_message_id');
SET @stage27_sql = IF(@stage27_exists = 0, 'ALTER TABLE conversation ADD COLUMN parent_message_id BIGINT NULL', 'SELECT 1');
PREPARE stage27_statement FROM @stage27_sql;
EXECUTE stage27_statement;
DEALLOCATE PREPARE stage27_statement;
