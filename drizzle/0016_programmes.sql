-- Programmes and the daily timetable (D27). Only adds; no video or schedule item is changed.
-- Each step is skipped if it was already done, so a re-run after a partial deploy does not stop the app.
-- New tables copy the text collation of `channels`, or the links between them would be refused.
SET @c = (SELECT COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'channels' AND COLUMN_NAME = 'id');
--> statement-breakpoint
SET @q = CONCAT('CREATE TABLE IF NOT EXISTS `programmes` (
	`id` char(36) NOT NULL,
	`slug` varchar(80) NOT NULL,
	`name` varchar(80) NOT NULL,
	`description` varchar(300) NOT NULL,
	`colour` varchar(7) NOT NULL,
	`is_news` boolean NOT NULL DEFAULT false,
	`active` boolean NOT NULL DEFAULT true,
	`position` int NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `programmes_id` PRIMARY KEY(`id`),
	CONSTRAINT `programmes_slug_idx` UNIQUE(`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE ', @c);
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = CONCAT('CREATE TABLE IF NOT EXISTS `timetable_blocks` (
	`id` char(36) NOT NULL,
	`channel_id` char(36) NOT NULL,
	`start_minute` int NOT NULL,
	`programme_id` char(36),
	`name` varchar(80),
	`mode` enum(\'episode\',\'repeat\',\'replay\',\'filler\') NOT NULL DEFAULT \'episode\',
	CONSTRAINT `timetable_blocks_id` PRIMARY KEY(`id`),
	INDEX `timetable_blocks_channel_idx` (`channel_id`,`start_minute`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE ', @c);
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'videos' AND COLUMN_NAME = 'programme_id') = 0, 'ALTER TABLE `videos` ADD `programme_id` char(36)', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'videos' AND INDEX_NAME = 'videos_programme_idx') = 0, 'CREATE INDEX `videos_programme_idx` ON `videos` (`programme_id`)', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = IF((SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'timetable_blocks_channel_id_channels_id_fk') = 0 AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('timetable_blocks', 'channels') AND ENGINE = 'InnoDB') = 2, 'ALTER TABLE `timetable_blocks` ADD CONSTRAINT `timetable_blocks_channel_id_channels_id_fk` FOREIGN KEY (`channel_id`) REFERENCES `channels`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = IF((SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'timetable_blocks_programme_id_programmes_id_fk') = 0 AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('timetable_blocks', 'programmes') AND ENGINE = 'InnoDB') = 2, 'ALTER TABLE `timetable_blocks` ADD CONSTRAINT `timetable_blocks_programme_id_programmes_id_fk` FOREIGN KEY (`programme_id`) REFERENCES `programmes`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = IF((SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'videos_programme_id_programmes_id_fk') = 0 AND (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('videos', 'programmes') AND ENGINE = 'InnoDB') = 2, 'ALTER TABLE `videos` ADD CONSTRAINT `videos_programme_id_programmes_id_fk` FOREIGN KEY (`programme_id`) REFERENCES `programmes`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
INSERT IGNORE INTO `programmes` (`id`, `slug`, `name`, `description`, `colour`, `is_news`, `active`, `position`, `created_at`, `updated_at`) VALUES
('00000000-0000-4000-8000-0000000d2701', 'morning-focus', 'Morning Focus', 'Health, education, lifestyle and inspirational talks', '#f08a12', 0, 1, 0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
('00000000-0000-4000-8000-0000000d2702', 'eye-tv-news', 'EYE TV News', 'National, African and international news, special reports and explainers', '#ee1a10', 1, 1, 1, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
('00000000-0000-4000-8000-0000000d2703', 'business-360', 'Business 360', 'Business, finance, entrepreneurship, investment, markets and the global economy', '#0f8a72', 0, 1, 2, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
('00000000-0000-4000-8000-0000000d2704', 'eye-sports', 'EYE Sports', 'Football, athlete profiles, sports documentaries, competitions and sporting history', '#2f9e3a', 0, 1, 3, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
('00000000-0000-4000-8000-0000000d2705', 'eye-entertainment', 'EYE Entertainment', 'Music, celebrity profiles, film, pop culture and entertainment documentaries', '#b0229a', 0, 1, 4, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
('00000000-0000-4000-8000-0000000d2706', 'young-and-connected', 'Young & Connected', 'Youth culture, technology, careers, innovation, digital lifestyles and opportunities', '#5d4bf0', 0, 1, 5, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
('00000000-0000-4000-8000-0000000d2707', 'world-discovery', 'World Discovery', 'Travel, wildlife, nature, science, history and extraordinary human experiences', '#1c7fd6', 0, 1, 6, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
('00000000-0000-4000-8000-0000000d2708', 'eye-special', 'EYE Special', 'Investigations, social issues, extraordinary stories and in-depth documentaries', '#59606f', 0, 1, 7, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
('00000000-0000-4000-8000-0000000d2709', 'knowledge-hub', 'Knowledge Hub', 'Education, science, health, personal development and informative features', '#0fa0b5', 0, 1, 8, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
('00000000-0000-4000-8000-0000000d270a', 'beyond-limits', 'Beyond Limits', 'Adventure, survival and extraordinary stories', '#c4552a', 0, 1, 9, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
('00000000-0000-4000-8000-0000000d270b', 'the-climate', 'The Climate', 'Climate change, environment, conservation, sustainability and environmental innovations', '#4f9d7a', 0, 1, 10, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
('00000000-0000-4000-8000-0000000d270c', 'trending-today', 'Trending Today', 'Daily trends, viral stories, social media conversations, popular culture and developing public interests', '#ff5d47', 0, 1, 11, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
('00000000-0000-4000-8000-0000000d270d', 'around-the-world', 'Around the World', 'International stories, cultures and places', '#4a6fb0', 0, 1, 12, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3));
--> statement-breakpoint
-- The timetable runs 24 hours from 06:00, so the channel does too.
UPDATE `channels` SET `on_air_start` = '06:00', `on_air_end` = '06:00' WHERE `slug` = 'eye-tv' AND NOT EXISTS (SELECT 1 FROM `timetable_blocks`);
--> statement-breakpoint
INSERT IGNORE INTO `timetable_blocks` (`id`, `channel_id`, `start_minute`, `programme_id`, `name`, `mode`)
SELECT b.`id`, c.`id`, b.`start_minute`, b.`programme_id`, b.`name`, b.`mode` FROM `channels` c JOIN (
SELECT '00000000-0000-4000-8000-0000000d2801' AS `id`, 360 AS `start_minute`, '00000000-0000-4000-8000-0000000d2701' AS `programme_id`, NULL AS `name`, 'episode' AS `mode` UNION ALL
SELECT '00000000-0000-4000-8000-0000000d2802', 420, '00000000-0000-4000-8000-0000000d2702', 'EYE TV Morning News', 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d2803', 440, '00000000-0000-4000-8000-0000000d2707', NULL, 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d2804', 500, '00000000-0000-4000-8000-0000000d2709', NULL, 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d2805', 560, '00000000-0000-4000-8000-0000000d2703', NULL, 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d2806', 600, '00000000-0000-4000-8000-0000000d2702', 'EYE TV News Update', 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d2807', 615, '00000000-0000-4000-8000-0000000d270c', NULL, 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d2808', 645, '00000000-0000-4000-8000-0000000d2706', NULL, 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d2809', 705, '00000000-0000-4000-8000-0000000d2703', 'Business 360 / Feature', 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d280a', 720, '00000000-0000-4000-8000-0000000d2702', 'EYE TV Midday News', 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d280b', 740, '00000000-0000-4000-8000-0000000d2704', NULL, 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d280c', 800, '00000000-0000-4000-8000-0000000d2705', NULL, 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d280d', 860, '00000000-0000-4000-8000-0000000d2708', NULL, 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d280e', 900, '00000000-0000-4000-8000-0000000d2702', 'EYE TV News Update', 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d280f', 915, '00000000-0000-4000-8000-0000000d270b', NULL, 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d2810', 975, '00000000-0000-4000-8000-0000000d270a', NULL, 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d2811', 1035, '00000000-0000-4000-8000-0000000d270d', NULL, 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d2812', 1080, '00000000-0000-4000-8000-0000000d2702', 'EYE TV Evening News', 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d2813', 1100, '00000000-0000-4000-8000-0000000d2708', NULL, 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d2814', 1160, '00000000-0000-4000-8000-0000000d2707', NULL, 'repeat' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d2815', 1220, '00000000-0000-4000-8000-0000000d270c', NULL, 'repeat' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d2816', 1250, NULL, 'Programme continuity', 'filler' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d2817', 1260, '00000000-0000-4000-8000-0000000d2702', 'EYE TV Main News', 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d2818', 1290, '00000000-0000-4000-8000-0000000d2705', NULL, 'repeat' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d2819', 1350, '00000000-0000-4000-8000-0000000d270a', NULL, 'repeat' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d281a', 1410, '00000000-0000-4000-8000-0000000d2709', NULL, 'episode' UNION ALL
SELECT '00000000-0000-4000-8000-0000000d281b', 0, NULL, 'Selected programme repeats', 'replay'
) b WHERE c.`slug` = 'eye-tv';
