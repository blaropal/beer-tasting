CREATE TABLE `participants` (
	`id` text PRIMARY KEY NOT NULL,
	`room_id` text NOT NULL,
	`display_name` text NOT NULL,
	`display_name_key` text NOT NULL,
	`token_hash` text NOT NULL,
	`joined_at` text NOT NULL,
	`last_seen_at` text,
	`removed_at` text,
	FOREIGN KEY (`room_id`) REFERENCES `rooms`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `participants_token_hash_unique` ON `participants` (`token_hash`);--> statement-breakpoint
CREATE INDEX `participants_room` ON `participants` (`room_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `participants_room_name` ON `participants` (`room_id`,`display_name_key`) WHERE "participants"."removed_at" IS NULL;