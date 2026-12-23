-- Venn Connections: tables for college email verification.
-- Paste this whole file into your Turso database's SQL console and run it.
-- It only adds new tables, so your existing data is not touched. Safe to run twice.

CREATE TABLE IF NOT EXISTS `email_codes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`email` text NOT NULL,
	`code_hash` text NOT NULL,
	`ip_hash` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`used` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL
);
CREATE INDEX IF NOT EXISTS `email_codes_email_idx` ON `email_codes` (`email`);
CREATE TABLE IF NOT EXISTS `students` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`email` text NOT NULL,
	`submission_id` integer,
	`verified_at` integer NOT NULL,
	FOREIGN KEY (`submission_id`) REFERENCES `submissions`(`id`) ON UPDATE no action ON DELETE set null
);
CREATE UNIQUE INDEX IF NOT EXISTS `students_email_unique` ON `students` (`email`);
CREATE TABLE IF NOT EXISTS `student_sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`student_id` integer NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE cascade
);
