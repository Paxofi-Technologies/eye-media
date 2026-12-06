CREATE TABLE `citizen_codes` (
	`id` char(64) NOT NULL,
	`citizen_id` char(36),
	`code_hash` char(64) NOT NULL,
	`attempts` int NOT NULL DEFAULT 0,
	`sends` int NOT NULL DEFAULT 1,
	`expires_at` datetime(3) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `citizen_codes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `citizen_sessions` (
	`id` char(64) NOT NULL,
	`citizen_id` char(36) NOT NULL,
	`expires_at` datetime(3) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `citizen_sessions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `citizens` (
	`id` char(36) NOT NULL,
	`name` varchar(120) NOT NULL,
	`phone` varchar(20) NOT NULL,
	`email` varchar(254) NOT NULL,
	`email_verified_at` datetime(3),
	`terms_version` varchar(20) NOT NULL,
	`terms_accepted_at` datetime(3) NOT NULL,
	`active` boolean NOT NULL DEFAULT true,
	`last_login_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `citizens_id` PRIMARY KEY(`id`),
	CONSTRAINT `citizens_phone_unique` UNIQUE(`phone`),
	CONSTRAINT `citizens_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
ALTER TABLE `citizen_codes` ADD CONSTRAINT `citizen_codes_citizen_id_citizens_id_fk` FOREIGN KEY (`citizen_id`) REFERENCES `citizens`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `citizen_sessions` ADD CONSTRAINT `citizen_sessions_citizen_id_citizens_id_fk` FOREIGN KEY (`citizen_id`) REFERENCES `citizens`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `citizen_codes_citizen_idx` ON `citizen_codes` (`citizen_id`);--> statement-breakpoint
CREATE INDEX `citizen_codes_expires_idx` ON `citizen_codes` (`expires_at`);--> statement-breakpoint
CREATE INDEX `citizen_sessions_citizen_idx` ON `citizen_sessions` (`citizen_id`);--> statement-breakpoint
CREATE INDEX `citizen_sessions_expires_idx` ON `citizen_sessions` (`expires_at`);