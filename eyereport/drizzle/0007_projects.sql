CREATE TABLE `project_updates` (
	`id` char(36) NOT NULL,
	`project_id` char(36) NOT NULL,
	`citizen_id` char(36) NOT NULL,
	`progress` enum('completed','ongoing','stalled','abandoned','no_work') NOT NULL,
	`note` varchar(2000) NOT NULL,
	`observed_at` datetime(3) NOT NULL,
	`review` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
	`review_note` varchar(500),
	`reviewer_id` char(36),
	`reviewed_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `project_updates_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `projects` (
	`id` char(36) NOT NULL,
	`reference` varchar(12) NOT NULL,
	`citizen_id` char(36) NOT NULL,
	`state` varchar(40) NOT NULL,
	`council` varchar(80) NOT NULL,
	`title` varchar(150) NOT NULL,
	`type` enum('road','borehole','clinic','school','market','drainage','other') NOT NULL,
	`location_text` varchar(200) NOT NULL,
	`latitude` decimal(9,6),
	`longitude` decimal(9,6),
	`location_accuracy_m` int,
	`description` text NOT NULL,
	`contractor` varchar(150),
	`budget` varchar(60),
	`started_on` char(7),
	`source` varchar(300),
	`review` enum('pending','published','rejected','merged') NOT NULL DEFAULT 'pending',
	`review_note` varchar(500),
	`reviewer_id` char(36),
	`reviewed_at` datetime(3),
	`merged_into_id` char(36),
	`progress` enum('completed','ongoing','stalled','abandoned','no_work'),
	`progress_at` datetime(3),
	`published_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `projects_id` PRIMARY KEY(`id`),
	CONSTRAINT `projects_reference_unique` UNIQUE(`reference`)
);
--> statement-breakpoint
ALTER TABLE `report_media` ADD `project_update_id` char(36);--> statement-breakpoint
ALTER TABLE `project_updates` ADD CONSTRAINT `project_updates_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `project_updates` ADD CONSTRAINT `project_updates_citizen_id_citizens_id_fk` FOREIGN KEY (`citizen_id`) REFERENCES `citizens`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `project_updates` ADD CONSTRAINT `project_updates_reviewer_id_staff_users_id_fk` FOREIGN KEY (`reviewer_id`) REFERENCES `staff_users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `projects` ADD CONSTRAINT `projects_citizen_id_citizens_id_fk` FOREIGN KEY (`citizen_id`) REFERENCES `citizens`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `projects` ADD CONSTRAINT `projects_reviewer_id_staff_users_id_fk` FOREIGN KEY (`reviewer_id`) REFERENCES `staff_users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `project_updates_project_idx` ON `project_updates` (`project_id`,`review`,`observed_at`);--> statement-breakpoint
CREATE INDEX `project_updates_review_idx` ON `project_updates` (`review`,`created_at`);--> statement-breakpoint
CREATE INDEX `projects_council_idx` ON `projects` (`state`,`council`,`review`);--> statement-breakpoint
CREATE INDEX `projects_review_idx` ON `projects` (`review`,`created_at`);--> statement-breakpoint
CREATE INDEX `projects_citizen_idx` ON `projects` (`citizen_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `report_media` ADD CONSTRAINT `report_media_project_update_id_project_updates_id_fk` FOREIGN KEY (`project_update_id`) REFERENCES `project_updates`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `report_media_update_idx` ON `report_media` (`project_update_id`);