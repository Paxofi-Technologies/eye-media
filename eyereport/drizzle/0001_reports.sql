CREATE TABLE `report_categories` (
	`id` char(36) NOT NULL,
	`slug` varchar(60) NOT NULL,
	`name` varchar(80) NOT NULL,
	`group_key` enum('election','community') NOT NULL,
	`sort_order` int NOT NULL DEFAULT 0,
	`active` boolean NOT NULL DEFAULT true,
	CONSTRAINT `report_categories_id` PRIMARY KEY(`id`),
	CONSTRAINT `report_categories_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `report_media` (
	`id` char(36) NOT NULL,
	`citizen_id` char(36) NOT NULL,
	`report_id` char(36),
	`kind` enum('photo','video') NOT NULL,
	`storage_key` varchar(200),
	`mime_type` varchar(60) NOT NULL,
	`byte_size` int NOT NULL,
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `report_media_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `reports` (
	`id` char(36) NOT NULL,
	`reference` varchar(12) NOT NULL,
	`citizen_id` char(36) NOT NULL,
	`category_id` char(36) NOT NULL,
	`title` varchar(150) NOT NULL,
	`description` text NOT NULL,
	`occurred_at` datetime(3) NOT NULL,
	`state` varchar(40) NOT NULL,
	`area` varchar(120),
	`location_text` varchar(200) NOT NULL,
	`polling_unit` varchar(120),
	`latitude` decimal(9,6),
	`longitude` decimal(9,6),
	`location_accuracy_m` int,
	`show_name` boolean NOT NULL DEFAULT false,
	`status` enum('submitted','under_review','needs_info','approved','published','rejected') NOT NULL DEFAULT 'submitted',
	`status_message` varchar(500),
	`ip_hash` char(64),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `reports_id` PRIMARY KEY(`id`),
	CONSTRAINT `reports_reference_unique` UNIQUE(`reference`)
);
--> statement-breakpoint
ALTER TABLE `report_media` ADD CONSTRAINT `report_media_citizen_id_citizens_id_fk` FOREIGN KEY (`citizen_id`) REFERENCES `citizens`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `report_media` ADD CONSTRAINT `report_media_report_id_reports_id_fk` FOREIGN KEY (`report_id`) REFERENCES `reports`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reports` ADD CONSTRAINT `reports_citizen_id_citizens_id_fk` FOREIGN KEY (`citizen_id`) REFERENCES `citizens`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reports` ADD CONSTRAINT `reports_category_id_report_categories_id_fk` FOREIGN KEY (`category_id`) REFERENCES `report_categories`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `report_media_report_idx` ON `report_media` (`report_id`);--> statement-breakpoint
CREATE INDEX `report_media_orphan_idx` ON `report_media` (`citizen_id`,`report_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `reports_citizen_idx` ON `reports` (`citizen_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `reports_status_idx` ON `reports` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `reports_category_idx` ON `reports` (`category_id`);