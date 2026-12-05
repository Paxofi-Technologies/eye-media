-- Add the foreign keys that tables created as MyISAM never got (MySQL silently ignores them there).
-- Each key is added only when it is missing, both tables are InnoDB, and no row points at a missing parent.
-- 'ON DELETE SET NULL' links: a dangling reference is cleared first (what the key itself would have done).
-- 'ON DELETE CASCADE' links with orphans are skipped, never deleted; `eyetv:db-check` lists them.
-- Re-runnable and a no-op on databases that already have every key.
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'audit_log_actor_id_users_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('audit_log', 'users') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @q = IF(@ok, 'UPDATE `audit_log` c LEFT JOIN `users` p ON p.`id` = c.`actor_id` SET c.`actor_id` = NULL WHERE c.`actor_id` IS NOT NULL AND p.`id` IS NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `audit_log` c LEFT JOIN `users` p ON p.`id` = c.`actor_id` WHERE c.`actor_id` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `audit_log` ADD CONSTRAINT `audit_log_actor_id_users_id_fk` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'channel_fallback_items_channel_id_channels_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('channel_fallback_items', 'channels') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `channel_fallback_items` c LEFT JOIN `channels` p ON p.`id` = c.`channel_id` WHERE c.`channel_id` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `channel_fallback_items` ADD CONSTRAINT `channel_fallback_items_channel_id_channels_id_fk` FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'channel_fallback_items_video_id_videos_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('channel_fallback_items', 'videos') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `channel_fallback_items` c LEFT JOIN `videos` p ON p.`id` = c.`video_id` WHERE c.`video_id` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `channel_fallback_items` ADD CONSTRAINT `channel_fallback_items_video_id_videos_id_fk` FOREIGN KEY (`video_id`) REFERENCES `videos`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'channel_slots_channel_id_channels_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('channel_slots', 'channels') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `channel_slots` c LEFT JOIN `channels` p ON p.`id` = c.`channel_id` WHERE c.`channel_id` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `channel_slots` ADD CONSTRAINT `channel_slots_channel_id_channels_id_fk` FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'channel_slots_video_id_videos_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('channel_slots', 'videos') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `channel_slots` c LEFT JOIN `videos` p ON p.`id` = c.`video_id` WHERE c.`video_id` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `channel_slots` ADD CONSTRAINT `channel_slots_video_id_videos_id_fk` FOREIGN KEY (`video_id`) REFERENCES `videos`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'channel_slots_live_event_id_live_events_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('channel_slots', 'live_events') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `channel_slots` c LEFT JOIN `live_events` p ON p.`id` = c.`live_event_id` WHERE c.`live_event_id` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `channel_slots` ADD CONSTRAINT `channel_slots_live_event_id_live_events_id_fk` FOREIGN KEY (`live_event_id`) REFERENCES `live_events`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'channel_slots_created_by_users_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('channel_slots', 'users') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @q = IF(@ok, 'UPDATE `channel_slots` c LEFT JOIN `users` p ON p.`id` = c.`created_by` SET c.`created_by` = NULL WHERE c.`created_by` IS NOT NULL AND p.`id` IS NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `channel_slots` c LEFT JOIN `users` p ON p.`id` = c.`created_by` WHERE c.`created_by` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `channel_slots` ADD CONSTRAINT `channel_slots_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'eye_report_events_video_id_videos_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('eye_report_events', 'videos') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `eye_report_events` c LEFT JOIN `videos` p ON p.`id` = c.`video_id` WHERE c.`video_id` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `eye_report_events` ADD CONSTRAINT `eye_report_events_video_id_videos_id_fk` FOREIGN KEY (`video_id`) REFERENCES `videos`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'live_events_category_id_video_categories_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('live_events', 'video_categories') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @q = IF(@ok, 'UPDATE `live_events` c LEFT JOIN `video_categories` p ON p.`id` = c.`category_id` SET c.`category_id` = NULL WHERE c.`category_id` IS NOT NULL AND p.`id` IS NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `live_events` c LEFT JOIN `video_categories` p ON p.`id` = c.`category_id` WHERE c.`category_id` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `live_events` ADD CONSTRAINT `live_events_category_id_video_categories_id_fk` FOREIGN KEY (`category_id`) REFERENCES `video_categories`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'live_events_replay_video_id_videos_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('live_events', 'videos') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @q = IF(@ok, 'UPDATE `live_events` c LEFT JOIN `videos` p ON p.`id` = c.`replay_video_id` SET c.`replay_video_id` = NULL WHERE c.`replay_video_id` IS NOT NULL AND p.`id` IS NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `live_events` c LEFT JOIN `videos` p ON p.`id` = c.`replay_video_id` WHERE c.`replay_video_id` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `live_events` ADD CONSTRAINT `live_events_replay_video_id_videos_id_fk` FOREIGN KEY (`replay_video_id`) REFERENCES `videos`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'live_events_created_by_users_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('live_events', 'users') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @q = IF(@ok, 'UPDATE `live_events` c LEFT JOIN `users` p ON p.`id` = c.`created_by` SET c.`created_by` = NULL WHERE c.`created_by` IS NOT NULL AND p.`id` IS NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `live_events` c LEFT JOIN `users` p ON p.`id` = c.`created_by` WHERE c.`created_by` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `live_events` ADD CONSTRAINT `live_events_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'live_stream_category_id_video_categories_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('live_stream', 'video_categories') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @q = IF(@ok, 'UPDATE `live_stream` c LEFT JOIN `video_categories` p ON p.`id` = c.`category_id` SET c.`category_id` = NULL WHERE c.`category_id` IS NOT NULL AND p.`id` IS NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `live_stream` c LEFT JOIN `video_categories` p ON p.`id` = c.`category_id` WHERE c.`category_id` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `live_stream` ADD CONSTRAINT `live_stream_category_id_video_categories_id_fk` FOREIGN KEY (`category_id`) REFERENCES `video_categories`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'media_uploads_uploaded_by_users_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('media_uploads', 'users') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @q = IF(@ok, 'UPDATE `media_uploads` c LEFT JOIN `users` p ON p.`id` = c.`uploaded_by` SET c.`uploaded_by` = NULL WHERE c.`uploaded_by` IS NOT NULL AND p.`id` IS NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `media_uploads` c LEFT JOIN `users` p ON p.`id` = c.`uploaded_by` WHERE c.`uploaded_by` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `media_uploads` ADD CONSTRAINT `media_uploads_uploaded_by_users_id_fk` FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'moderation_reviews_video_id_videos_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('moderation_reviews', 'videos') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `moderation_reviews` c LEFT JOIN `videos` p ON p.`id` = c.`video_id` WHERE c.`video_id` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `moderation_reviews` ADD CONSTRAINT `moderation_reviews_video_id_videos_id_fk` FOREIGN KEY (`video_id`) REFERENCES `videos`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'moderation_reviews_reviewer_id_users_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('moderation_reviews', 'users') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @q = IF(@ok, 'UPDATE `moderation_reviews` c LEFT JOIN `users` p ON p.`id` = c.`reviewer_id` SET c.`reviewer_id` = NULL WHERE c.`reviewer_id` IS NOT NULL AND p.`id` IS NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `moderation_reviews` c LEFT JOIN `users` p ON p.`id` = c.`reviewer_id` WHERE c.`reviewer_id` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `moderation_reviews` ADD CONSTRAINT `moderation_reviews_reviewer_id_users_id_fk` FOREIGN KEY (`reviewer_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'schedule_items_category_id_video_categories_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('schedule_items', 'video_categories') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @q = IF(@ok, 'UPDATE `schedule_items` c LEFT JOIN `video_categories` p ON p.`id` = c.`category_id` SET c.`category_id` = NULL WHERE c.`category_id` IS NOT NULL AND p.`id` IS NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `schedule_items` c LEFT JOIN `video_categories` p ON p.`id` = c.`category_id` WHERE c.`category_id` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `schedule_items` ADD CONSTRAINT `schedule_items_category_id_video_categories_id_fk` FOREIGN KEY (`category_id`) REFERENCES `video_categories`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'sessions_user_id_users_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('sessions', 'users') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `sessions` c LEFT JOIN `users` p ON p.`id` = c.`user_id` WHERE c.`user_id` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `sessions` ADD CONSTRAINT `sessions_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'videos_category_id_video_categories_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('videos', 'video_categories') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @q = IF(@ok, 'UPDATE `videos` c LEFT JOIN `video_categories` p ON p.`id` = c.`category_id` SET c.`category_id` = NULL WHERE c.`category_id` IS NOT NULL AND p.`id` IS NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `videos` c LEFT JOIN `video_categories` p ON p.`id` = c.`category_id` WHERE c.`category_id` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `videos` ADD CONSTRAINT `videos_category_id_video_categories_id_fk` FOREIGN KEY (`category_id`) REFERENCES `video_categories`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @ok = (SELECT COUNT(*) = 0 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'videos_reporter_id_users_id_fk') AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('videos', 'users') AND ENGINE = 'InnoDB') = 2;
--> statement-breakpoint
SET @q = IF(@ok, 'UPDATE `videos` c LEFT JOIN `users` p ON p.`id` = c.`reporter_id` SET c.`reporter_id` = NULL WHERE c.`reporter_id` IS NOT NULL AND p.`id` IS NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @orphans = (SELECT COUNT(*) FROM `videos` c LEFT JOIN `users` p ON p.`id` = c.`reporter_id` WHERE c.`reporter_id` IS NOT NULL AND p.`id` IS NULL);
--> statement-breakpoint
SET @q = IF(@ok AND @orphans = 0, 'ALTER TABLE `videos` ADD CONSTRAINT `videos_reporter_id_users_id_fk` FOREIGN KEY (`reporter_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
