-- On-air graphics (D24): the logo settings and the lower thirds. Only adds; nothing existing is changed.
-- Each step is skipped if it was already done, so a re-run after a partial deploy does not stop the app.
CREATE TABLE IF NOT EXISTS `on_air_graphics` (
	`id` char(36) NOT NULL,
	`scope` varchar(36) NOT NULL,
	`kind` enum('name','topic','news') NOT NULL,
	`line1` varchar(90) NOT NULL,
	`line2` varchar(200),
	`hold_seconds` int NOT NULL DEFAULT 0,
	`shown_at` datetime(3),
	`hide_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `on_air_graphics_id` PRIMARY KEY(`id`),
	INDEX `on_air_graphics_scope_idx` (`scope`,`created_at`),
	INDEX `on_air_graphics_shown_idx` (`shown_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
--> statement-breakpoint
SET @q = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'channels' AND COLUMN_NAME = 'logo_on') = 0, 'ALTER TABLE `channels` ADD `logo_on` boolean DEFAULT true NOT NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'channels' AND COLUMN_NAME = 'logo_look') = 0, 'ALTER TABLE `channels` ADD `logo_look` enum(\'colour\',\'white\') DEFAULT \'colour\' NOT NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'channels' AND COLUMN_NAME = 'logo_corner') = 0, 'ALTER TABLE `channels` ADD `logo_corner` enum(\'tl\',\'tr\',\'br\') DEFAULT \'tr\' NOT NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'channels' AND COLUMN_NAME = 'logo_size') = 0, 'ALTER TABLE `channels` ADD `logo_size` int DEFAULT 15 NOT NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'channels' AND COLUMN_NAME = 'logo_opacity') = 0, 'ALTER TABLE `channels` ADD `logo_opacity` int DEFAULT 100 NOT NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'channels' AND COLUMN_NAME = 'auto_now_next') = 0, 'ALTER TABLE `channels` ADD `auto_now_next` boolean DEFAULT true NOT NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'channels' AND COLUMN_NAME = 'burn_logo') = 0, 'ALTER TABLE `channels` ADD `burn_logo` boolean DEFAULT false NOT NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
--> statement-breakpoint
SET @q = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'live_events' AND COLUMN_NAME = 'logo_burned') = 0, 'ALTER TABLE `live_events` ADD `logo_burned` boolean DEFAULT false NOT NULL', 'DO 0');
--> statement-breakpoint
PREPARE s FROM @q;
--> statement-breakpoint
EXECUTE s;
--> statement-breakpoint
DEALLOCATE PREPARE s;
