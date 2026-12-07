CREATE TABLE `catalog_beers` (
	`source` text NOT NULL,
	`external_id` text NOT NULL,
	`name` text NOT NULL,
	`brewery` text,
	`style_code` text,
	`style` text,
	`abv` real,
	`volume_ml` integer,
	`country` text,
	`description` text,
	`image_url` text,
	`price_isk` integer,
	`search_text` text NOT NULL,
	`available` integer DEFAULT true NOT NULL,
	`synced_at` text NOT NULL,
	PRIMARY KEY(`source`, `external_id`)
);
