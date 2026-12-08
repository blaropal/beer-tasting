ALTER TABLE `rooms` ADD `last_activity_at` text;--> statement-breakpoint
UPDATE `rooms` SET `last_activity_at` = MAX(
	`created_at`,
	COALESCE(`started_at`, `created_at`),
	COALESCE((SELECT MAX(r.`opened_at`) FROM `rounds` r WHERE r.`room_id` = `rooms`.`id`), `created_at`),
	COALESCE((SELECT MAX(s.`updated_at`) FROM `score_sheets` s JOIN `rounds` r ON r.`id` = s.`round_id` WHERE r.`room_id` = `rooms`.`id`), `created_at`)
);
