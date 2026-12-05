USE pmjay_platform;

ALTER TABLE otp_challenges
  ADD COLUMN failed_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0;
