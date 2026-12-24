-- Uploaded logo and symbol (D26). Only adds a table; safe to run twice.
CREATE TABLE IF NOT EXISTS `brand_images` (
	`kind` enum('logo','symbol') NOT NULL,
	`data` mediumblob NOT NULL,
	`hash` char(16) NOT NULL,
	`width` int NOT NULL,
	`height` int NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `brand_images_kind` PRIMARY KEY(`kind`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
