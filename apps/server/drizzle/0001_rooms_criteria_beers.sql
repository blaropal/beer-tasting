CREATE TABLE `beers` (
	`id` text PRIMARY KEY NOT NULL,
	`room_id` text NOT NULL,
	`source` text NOT NULL,
	`external_id` text,
	`name` text NOT NULL,
	`brewery` text,
	`style` text,
	`abv` real,
	`volume_ml` integer,
	`country` text,
	`ibu` integer,
	`description` text,
	`image_url` text,
	`config_position` integer NOT NULL,
	`tasting_position` integer,
	`skipped` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`room_id`) REFERENCES `rooms`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `beers_room` ON `beers` (`room_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `beers_room_catalog` ON `beers` (`room_id`,`source`,`external_id`) WHERE "beers"."external_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `criteria` (
	`id` text PRIMARY KEY NOT NULL,
	`room_id` text NOT NULL,
	`name` text NOT NULL,
	`weight` integer NOT NULL,
	`position` integer NOT NULL,
	FOREIGN KEY (`room_id`) REFERENCES `rooms`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `criteria_room_position` ON `criteria` (`room_id`,`position`);--> statement-breakpoint
CREATE TABLE `rooms` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`password_hash` text NOT NULL,
	`host_token_hash` text NOT NULL,
	`status` text DEFAULT 'LOBBY' NOT NULL,
	`order_mode` text NOT NULL,
	`current_round_index` integer,
	`created_at` text NOT NULL,
	`started_at` text,
	`finished_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rooms_code_unique` ON `rooms` (`code`);