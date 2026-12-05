CREATE TABLE IF NOT EXISTS `channel_fallback_items` (
	`id` char(36) NOT NULL,
	`channel_id` char(36) NOT NULL,
	`video_id` char(36) NOT NULL,
	`position` int NOT NULL DEFAULT 0,
	CONSTRAINT `channel_fallback_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `channel_slots` (
	`id` char(36) NOT NULL,
	`channel_id` char(36) NOT NULL,
	`kind` enum('video','live_event') NOT NULL,
	`video_id` char(36),
	`live_event_id` char(36),
	`starts_at` datetime(3) NOT NULL,
	`ends_at` datetime(3) NOT NULL,
	`pinned` boolean NOT NULL DEFAULT false,
	`created_by` char(36),
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `channel_slots_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `channels` (
	`id` char(36) NOT NULL,
	`slug` varchar(40) NOT NULL,
	`name` varchar(80) NOT NULL,
	`on_air_start` varchar(5) NOT NULL DEFAULT '07:00',
	`on_air_end` varchar(5) NOT NULL DEFAULT '23:00',
	`starting_soon_minutes` int NOT NULL DEFAULT 10,
	`off_air_message` varchar(300),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `channels_id` PRIMARY KEY(`id`),
	CONSTRAINT `channels_slug_idx` UNIQUE(`slug`)
);
--> statement-breakpoint
ALTER TABLE `eye_report_events` MODIFY COLUMN `event` enum('approved','published','rejected','unpublished') NOT NULL;--> statement-breakpoint
ALTER TABLE `moderation_reviews` MODIFY COLUMN `decision` enum('approved','approved_channel','rejected','flagged','note') NOT NULL;--> statement-breakpoint
ALTER TABLE `videos` MODIFY COLUMN `status` enum('draft','pending','flagged','approved','published','rejected','unpublished') NOT NULL DEFAULT 'draft';--> statement-breakpoint
ALTER TABLE `videos` ADD `rights_basis` enum('original','contributor_agreement','licensed','other');--> statement-breakpoint
ALTER TABLE `videos` ADD `rights_valid_until` datetime(3);--> statement-breakpoint
ALTER TABLE `videos` ADD `rights_notes` varchar(500);--> statement-breakpoint
ALTER TABLE `channel_fallback_items` ADD CONSTRAINT `channel_fallback_items_channel_id_channels_id_fk` FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
SET @fk = IF((SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'videos') = 'InnoDB', 'ALTER TABLE `channel_fallback_items` ADD CONSTRAINT `channel_fallback_items_video_id_videos_id_fk` FOREIGN KEY (`video_id`) REFERENCES `videos`(`id`) ON DELETE cascade ON UPDATE no action', 'DO 0');--> statement-breakpoint
PREPARE fk_stmt FROM @fk;--> statement-breakpoint
EXECUTE fk_stmt;--> statement-breakpoint
DEALLOCATE PREPARE fk_stmt;--> statement-breakpoint
ALTER TABLE `channel_slots` ADD CONSTRAINT `channel_slots_channel_id_channels_id_fk` FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
SET @fk = IF((SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'videos') = 'InnoDB', 'ALTER TABLE `channel_slots` ADD CONSTRAINT `channel_slots_video_id_videos_id_fk` FOREIGN KEY (`video_id`) REFERENCES `videos`(`id`) ON DELETE cascade ON UPDATE no action', 'DO 0');--> statement-breakpoint
PREPARE fk_stmt FROM @fk;--> statement-breakpoint
EXECUTE fk_stmt;--> statement-breakpoint
DEALLOCATE PREPARE fk_stmt;--> statement-breakpoint
SET @fk = IF((SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'live_events') = 'InnoDB', 'ALTER TABLE `channel_slots` ADD CONSTRAINT `channel_slots_live_event_id_live_events_id_fk` FOREIGN KEY (`live_event_id`) REFERENCES `live_events`(`id`) ON DELETE cascade ON UPDATE no action', 'DO 0');--> statement-breakpoint
PREPARE fk_stmt FROM @fk;--> statement-breakpoint
EXECUTE fk_stmt;--> statement-breakpoint
DEALLOCATE PREPARE fk_stmt;--> statement-breakpoint
SET @fk = IF((SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users') = 'InnoDB', 'ALTER TABLE `channel_slots` ADD CONSTRAINT `channel_slots_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action', 'DO 0');--> statement-breakpoint
PREPARE fk_stmt FROM @fk;--> statement-breakpoint
EXECUTE fk_stmt;--> statement-breakpoint
DEALLOCATE PREPARE fk_stmt;--> statement-breakpoint
CREATE INDEX `channel_fallback_pos_idx` ON `channel_fallback_items` (`channel_id`,`position`);--> statement-breakpoint
CREATE INDEX `channel_slots_range_idx` ON `channel_slots` (`channel_id`,`starts_at`,`ends_at`);
--> statement-breakpoint
INSERT IGNORE INTO `channels` (`id`, `slug`, `name`, `on_air_start`, `on_air_end`, `starting_soon_minutes`, `created_at`, `updated_at`) VALUES ('00000000-0000-4000-8000-00000000e7e1', 'eye-tv', 'Eye TV', '07:00', '23:00', 10, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3));
