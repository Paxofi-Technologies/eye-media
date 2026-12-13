CREATE TABLE `eyetv_handoffs` (
	`id` char(36) NOT NULL,
	`report_id` char(36) NOT NULL,
	`media_id` char(36) NOT NULL,
	`status` enum('waiting_video','preparing_mp4','sending','sent','published','rejected','unpublished','failed') NOT NULL DEFAULT 'waiting_video',
	`attempts` int NOT NULL DEFAULT 0,
	`next_attempt_at` datetime(3) NOT NULL,
	`last_error` varchar(500),
	`eyetv_video_id` varchar(64),
	`eyetv_url` varchar(500),
	`decided_at` datetime(3),
	`requested_by_id` char(36),
	`requested_by_name` varchar(120) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `eyetv_handoffs_id` PRIMARY KEY(`id`),
	CONSTRAINT `eyetv_handoffs_report_uq` UNIQUE(`report_id`)
);
--> statement-breakpoint
ALTER TABLE `eyetv_handoffs` ADD CONSTRAINT `eyetv_handoffs_report_id_reports_id_fk` FOREIGN KEY (`report_id`) REFERENCES `reports`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `eyetv_handoffs` ADD CONSTRAINT `eyetv_handoffs_media_id_report_media_id_fk` FOREIGN KEY (`media_id`) REFERENCES `report_media`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `eyetv_handoffs` ADD CONSTRAINT `eyetv_handoffs_requested_by_id_staff_users_id_fk` FOREIGN KEY (`requested_by_id`) REFERENCES `staff_users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `eyetv_handoffs_due_idx` ON `eyetv_handoffs` (`status`,`next_attempt_at`);