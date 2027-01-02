-- Admin-managed passwords (SCRUM-88, ADR-0018). The admin sets an instructor's password on create
-- and on reset, and no user is forced to change it any more.
--
-- DESTRUCTIVE: drops users.must_change_password. The only thing lost is the "must change" flag of
-- the users that still had it; they now sign in normally with their current password.

-- AlterTable
ALTER TABLE "users" DROP COLUMN "must_change_password";

-- The permission to change one's own password. Only the Admin system role gets it, so an instructor
-- can no longer change their password (the admin resets it). The deploy never runs the seed, so it
-- is written here. Running it twice changes nothing.
INSERT INTO "permissions" ("id", "key", "description", "created_at", "updated_at")
VALUES (gen_random_uuid(), 'account.change_password:own', 'Change your own password', now(), now())
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
JOIN "permissions" p ON p."key" = 'account.change_password:own'
WHERE r."name" = 'Admin' AND r."is_system"
ON CONFLICT DO NOTHING;
