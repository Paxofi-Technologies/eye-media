ALTER TABLE `reports` ADD `council` varchar(80);--> statement-breakpoint
CREATE INDEX `reports_council_idx` ON `reports` (`state`,`council`,`status`);