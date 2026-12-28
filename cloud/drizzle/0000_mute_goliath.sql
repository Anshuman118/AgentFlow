CREATE TABLE `reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`key` text NOT NULL,
	`original` text NOT NULL,
	`created` integer NOT NULL,
	`expires` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`output` text,
	`decided` integer,
	`delivery` text,
	`attempted` integer,
	`receipt` text,
	`source` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `one_intent` ON `reviews` (`owner`,`key`);