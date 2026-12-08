ALTER TABLE `report_media` ADD `mux_upload_id` varchar(64);--> statement-breakpoint
ALTER TABLE `report_media` ADD `mux_asset_id` varchar(64);--> statement-breakpoint
ALTER TABLE `report_media` ADD `mux_playback_id` varchar(64);--> statement-breakpoint
ALTER TABLE `report_media` ADD `video_status` enum('uploading','processing','ready','errored');--> statement-breakpoint
ALTER TABLE `report_media` ADD `video_error` varchar(200);--> statement-breakpoint
ALTER TABLE `report_media` ADD `duration_seconds` int;--> statement-breakpoint
ALTER TABLE `report_media` ADD `checked_at` datetime(3);--> statement-breakpoint
CREATE INDEX `report_media_asset_idx` ON `report_media` (`mux_asset_id`);--> statement-breakpoint
CREATE INDEX `report_media_upload_idx` ON `report_media` (`mux_upload_id`);