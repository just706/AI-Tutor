SET NAMES utf8mb4;
CREATE TABLE IF NOT EXISTS interactive_demo_progress (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  user_id BIGINT NOT NULL,
  demo_slug VARCHAR(64) NOT NULL,
  content_version VARCHAR(32) NOT NULL,
  state_version INT NOT NULL,
  state_json JSON NOT NULL,
  revision BIGINT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_demo_progress_user (user_id, demo_slug)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS interactive_demo_attempt (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  user_id BIGINT NOT NULL,
  demo_slug VARCHAR(64) NOT NULL,
  content_version VARCHAR(32) NOT NULL,
  question_id VARCHAR(64) NOT NULL,
  request_id VARCHAR(36) NOT NULL,
  answer VARCHAR(32) NOT NULL,
  correct BOOLEAN NOT NULL,
  explanation VARCHAR(500) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_demo_attempt_request (user_id, request_id),
  KEY idx_demo_attempt_latest (user_id, demo_slug, id)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
