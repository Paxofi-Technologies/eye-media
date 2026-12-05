-- Convert every table to InnoDB + utf8mb4. Older hosts created these as MyISAM/latin1: no foreign keys,
-- no transactions, and non-latin1 characters (arrows, accents, emoji) were stored as '?'.
-- Collation follows the database default when it is utf8mb4, otherwise utf8mb4_unicode_ci. All tables get the
-- same one so foreign keys between them work. Safe to run on tables that are already InnoDB/utf8mb4.
SET @eyetv_cs = IF(@@collation_database LIKE 'utf8mb4%', @@collation_database, 'utf8mb4_unicode_ci');
--> statement-breakpoint
SET @q = CONCAT('ALTER TABLE `audit_log` ENGINE=InnoDB, CONVERT TO CHARACTER SET utf8mb4 COLLATE ', @eyetv_cs);--> statement-breakpoint
PREPARE s FROM @q;--> statement-breakpoint
EXECUTE s;--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = CONCAT('ALTER TABLE `channels` ENGINE=InnoDB, CONVERT TO CHARACTER SET utf8mb4 COLLATE ', @eyetv_cs);--> statement-breakpoint
PREPARE s FROM @q;--> statement-breakpoint
EXECUTE s;--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = CONCAT('ALTER TABLE `channel_fallback_items` ENGINE=InnoDB, CONVERT TO CHARACTER SET utf8mb4 COLLATE ', @eyetv_cs);--> statement-breakpoint
PREPARE s FROM @q;--> statement-breakpoint
EXECUTE s;--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = CONCAT('ALTER TABLE `channel_slots` ENGINE=InnoDB, CONVERT TO CHARACTER SET utf8mb4 COLLATE ', @eyetv_cs);--> statement-breakpoint
PREPARE s FROM @q;--> statement-breakpoint
EXECUTE s;--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = CONCAT('ALTER TABLE `eye_report_events` ENGINE=InnoDB, CONVERT TO CHARACTER SET utf8mb4 COLLATE ', @eyetv_cs);--> statement-breakpoint
PREPARE s FROM @q;--> statement-breakpoint
EXECUTE s;--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = CONCAT('ALTER TABLE `live_events` ENGINE=InnoDB, CONVERT TO CHARACTER SET utf8mb4 COLLATE ', @eyetv_cs);--> statement-breakpoint
PREPARE s FROM @q;--> statement-breakpoint
EXECUTE s;--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = CONCAT('ALTER TABLE `live_stream` ENGINE=InnoDB, CONVERT TO CHARACTER SET utf8mb4 COLLATE ', @eyetv_cs);--> statement-breakpoint
PREPARE s FROM @q;--> statement-breakpoint
EXECUTE s;--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = CONCAT('ALTER TABLE `media_uploads` ENGINE=InnoDB, CONVERT TO CHARACTER SET utf8mb4 COLLATE ', @eyetv_cs);--> statement-breakpoint
PREPARE s FROM @q;--> statement-breakpoint
EXECUTE s;--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = CONCAT('ALTER TABLE `moderation_reviews` ENGINE=InnoDB, CONVERT TO CHARACTER SET utf8mb4 COLLATE ', @eyetv_cs);--> statement-breakpoint
PREPARE s FROM @q;--> statement-breakpoint
EXECUTE s;--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = CONCAT('ALTER TABLE `mux_events` ENGINE=InnoDB, CONVERT TO CHARACTER SET utf8mb4 COLLATE ', @eyetv_cs);--> statement-breakpoint
PREPARE s FROM @q;--> statement-breakpoint
EXECUTE s;--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = CONCAT('ALTER TABLE `schedule_items` ENGINE=InnoDB, CONVERT TO CHARACTER SET utf8mb4 COLLATE ', @eyetv_cs);--> statement-breakpoint
PREPARE s FROM @q;--> statement-breakpoint
EXECUTE s;--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = CONCAT('ALTER TABLE `sessions` ENGINE=InnoDB, CONVERT TO CHARACTER SET utf8mb4 COLLATE ', @eyetv_cs);--> statement-breakpoint
PREPARE s FROM @q;--> statement-breakpoint
EXECUTE s;--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = CONCAT('ALTER TABLE `users` ENGINE=InnoDB, CONVERT TO CHARACTER SET utf8mb4 COLLATE ', @eyetv_cs);--> statement-breakpoint
PREPARE s FROM @q;--> statement-breakpoint
EXECUTE s;--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = CONCAT('ALTER TABLE `videos` ENGINE=InnoDB, CONVERT TO CHARACTER SET utf8mb4 COLLATE ', @eyetv_cs);--> statement-breakpoint
PREPARE s FROM @q;--> statement-breakpoint
EXECUTE s;--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = CONCAT('ALTER TABLE `video_categories` ENGINE=InnoDB, CONVERT TO CHARACTER SET utf8mb4 COLLATE ', @eyetv_cs);--> statement-breakpoint
PREPARE s FROM @q;--> statement-breakpoint
EXECUTE s;--> statement-breakpoint
DEALLOCATE PREPARE s;
