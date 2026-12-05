-- Channel audience counts (FR-14.12). IF NOT EXISTS so a re-run after a partial deploy does not stop the app.
CREATE TABLE IF NOT EXISTS `channel_viewing` (
	`minute` datetime NOT NULL,
	`item_key` varchar(80) NOT NULL,
	`title` varchar(300),
	`state` varchar(16) NOT NULL,
	`viewers` int NOT NULL DEFAULT 0,
	CONSTRAINT `channel_viewing_minute_item_key_pk` PRIMARY KEY(`minute`,`item_key`)
) ENGINE=InnoDB;
