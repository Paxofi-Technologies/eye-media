CREATE TABLE `council_ratings` (
	`id` char(36) NOT NULL,
	`citizen_id` char(36) NOT NULL,
	`state` varchar(40) NOT NULL,
	`council` varchar(80) NOT NULL,
	`month` char(7) NOT NULL,
	`infrastructure` int,
	`health` int,
	`water` int,
	`education` int,
	`sanitation` int,
	`agriculture` int,
	`economy` int,
	`registration` int,
	`governance` int,
	`comment` varchar(500),
	`comment_status` enum('none','pending','approved','rejected') NOT NULL DEFAULT 'none',
	`comment_reviewer_id` char(36),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `council_ratings_id` PRIMARY KEY(`id`),
	CONSTRAINT `council_ratings_once_unique` UNIQUE(`citizen_id`,`state`,`council`,`month`)
);
--> statement-breakpoint
CREATE TABLE `site_settings` (
	`key` varchar(60) NOT NULL,
	`value` varchar(200) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	`updated_by` varchar(120),
	CONSTRAINT `site_settings_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
ALTER TABLE `council_ratings` ADD CONSTRAINT `council_ratings_citizen_id_citizens_id_fk` FOREIGN KEY (`citizen_id`) REFERENCES `citizens`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `council_ratings` ADD CONSTRAINT `council_ratings_comment_reviewer_id_staff_users_id_fk` FOREIGN KEY (`comment_reviewer_id`) REFERENCES `staff_users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `council_ratings_council_idx` ON `council_ratings` (`state`,`council`,`month`);--> statement-breakpoint
CREATE INDEX `council_ratings_month_idx` ON `council_ratings` (`month`);--> statement-breakpoint
CREATE INDEX `council_ratings_comment_idx` ON `council_ratings` (`comment_status`,`updated_at`);