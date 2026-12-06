CREATE TABLE `audit_log` (
	`id` char(36) NOT NULL,
	`actor_id` char(36),
	`actor_name` varchar(120) NOT NULL,
	`action` varchar(60) NOT NULL,
	`target_type` varchar(40) NOT NULL,
	`target_id` varchar(64),
	`target_label` varchar(200),
	`notes` text,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `audit_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `report_messages` (
	`id` char(36) NOT NULL,
	`report_id` char(36) NOT NULL,
	`author` enum('citizen','staff') NOT NULL,
	`staff_id` char(36),
	`staff_name` varchar(120),
	`internal` boolean NOT NULL DEFAULT false,
	`body` text NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `report_messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `staff_sessions` (
	`id` char(64) NOT NULL,
	`staff_id` char(36) NOT NULL,
	`expires_at` datetime(3) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `staff_sessions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `staff_users` (
	`id` char(36) NOT NULL,
	`email` varchar(254) NOT NULL,
	`name` varchar(120) NOT NULL,
	`role` enum('admin','editor','moderator') NOT NULL DEFAULT 'moderator',
	`password_hash` varchar(255) NOT NULL,
	`must_change_password` boolean NOT NULL DEFAULT true,
	`active` boolean NOT NULL DEFAULT true,
	`last_login_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `staff_users_id` PRIMARY KEY(`id`),
	CONSTRAINT `staff_users_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
ALTER TABLE `reports` MODIFY COLUMN `status` enum('submitted','under_review','needs_info','approved','published','rejected','duplicate','spam','forwarded','resolved') NOT NULL DEFAULT 'submitted';--> statement-breakpoint
ALTER TABLE `reports` ADD `reviewer_id` char(36);--> statement-breakpoint
ALTER TABLE `reports` ADD `reviewed_at` datetime(3);--> statement-breakpoint
ALTER TABLE `reports` ADD `duplicate_of_id` char(36);--> statement-breakpoint
ALTER TABLE `reports` ADD `agency` varchar(120);--> statement-breakpoint
ALTER TABLE `audit_log` ADD CONSTRAINT `audit_log_actor_id_staff_users_id_fk` FOREIGN KEY (`actor_id`) REFERENCES `staff_users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `report_messages` ADD CONSTRAINT `report_messages_report_id_reports_id_fk` FOREIGN KEY (`report_id`) REFERENCES `reports`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `report_messages` ADD CONSTRAINT `report_messages_staff_id_staff_users_id_fk` FOREIGN KEY (`staff_id`) REFERENCES `staff_users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `staff_sessions` ADD CONSTRAINT `staff_sessions_staff_id_staff_users_id_fk` FOREIGN KEY (`staff_id`) REFERENCES `staff_users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `audit_log_created_idx` ON `audit_log` (`created_at`);--> statement-breakpoint
CREATE INDEX `audit_log_target_idx` ON `audit_log` (`target_type`,`target_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `report_messages_report_idx` ON `report_messages` (`report_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `staff_sessions_staff_idx` ON `staff_sessions` (`staff_id`);--> statement-breakpoint
CREATE INDEX `staff_sessions_expires_idx` ON `staff_sessions` (`expires_at`);--> statement-breakpoint
ALTER TABLE `reports` ADD CONSTRAINT `reports_reviewer_id_staff_users_id_fk` FOREIGN KEY (`reviewer_id`) REFERENCES `staff_users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `reports_state_idx` ON `reports` (`state`);