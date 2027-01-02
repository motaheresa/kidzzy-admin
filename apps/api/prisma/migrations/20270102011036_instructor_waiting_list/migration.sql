-- Instructor waiting list (SCRUM-89). SAFE: one column with a default, so every existing user gets
-- false and keeps its current status (active or inactive). No row is changed otherwise.

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "on_waiting_list" BOOLEAN NOT NULL DEFAULT false;
