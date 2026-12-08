CREATE TABLE `council_facts` (
	`id` char(36) NOT NULL,
	`state` varchar(40) NOT NULL,
	`council` varchar(80) NOT NULL,
	`kind` enum('chairman','population','allocation') NOT NULL,
	`value` varchar(200) NOT NULL,
	`period` char(7),
	`as_of` char(10) NOT NULL,
	`source` varchar(300) NOT NULL,
	`source_url` varchar(500),
	`created_by_id` char(36),
	`created_by_name` varchar(120) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`withdrawn_at` datetime(3),
	`withdrawn_reason` varchar(300),
	CONSTRAINT `council_facts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `council_facts` ADD CONSTRAINT `council_facts_created_by_id_staff_users_id_fk` FOREIGN KEY (`created_by_id`) REFERENCES `staff_users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `council_facts_council_idx` ON `council_facts` (`state`,`council`,`kind`,`as_of`);--> statement-breakpoint
CREATE INDEX `council_facts_kind_idx` ON `council_facts` (`kind`,`period`);