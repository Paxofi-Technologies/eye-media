-- EyeReport is for anything happening in a community; elections are one part of it (decision D36).
-- Everyday categories come first in the form, election categories after. Names are only changed where they
-- still hold the launch default, so an editor's rename is kept.
INSERT IGNORE INTO `report_categories` (`id`, `slug`, `name`, `group_key`, `sort_order`) VALUES
  (UUID(), 'emergency-accident', 'Emergency or accident', 'community', 0),
  (UUID(), 'environment', 'Flooding, waste and pollution', 'community', 3),
  (UUID(), 'public-services', 'Public services (hospitals, schools, government offices)', 'community', 5),
  (UUID(), 'community-news', 'Community news and events', 'community', 6);
--> statement-breakpoint
UPDATE `report_categories` SET `sort_order` = 1 WHERE `slug` = 'public-safety';
--> statement-breakpoint
UPDATE `report_categories` SET `name` = 'Crime and public safety' WHERE `slug` = 'public-safety' AND `name` = 'Public safety';
--> statement-breakpoint
UPDATE `report_categories` SET `sort_order` = 2 WHERE `slug` = 'traffic-transport';
--> statement-breakpoint
UPDATE `report_categories` SET `sort_order` = 4 WHERE `slug` = 'infrastructure';
--> statement-breakpoint
UPDATE `report_categories` SET `sort_order` = 50 WHERE `slug` = 'other';
--> statement-breakpoint
UPDATE `report_categories` SET `sort_order` = 100 + `sort_order` WHERE `group_key` = 'election' AND `sort_order` < 100;
