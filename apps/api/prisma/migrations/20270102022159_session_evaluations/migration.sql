-- Session evaluations from the nightly task (SCRUM-90, ADR-0019). SAFE: two new tables, one
-- nullable column on sessions (every existing session gets NULL), an index, checks on the new
-- tables only, and permission rows. No existing row is changed.

-- CreateEnum
CREATE TYPE "session_evaluation_band" AS ENUM ('excellent', 'good', 'needs_follow_up', 'needs_review');

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "meet_code" TEXT;

-- CreateTable
CREATE TABLE "integration_keys" (
    "id" UUID NOT NULL,
    "academy_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "key_prefix" TEXT NOT NULL,
    "key_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "integration_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session_evaluations" (
    "id" UUID NOT NULL,
    "academy_id" UUID NOT NULL,
    "meet_code" TEXT NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL,
    "score" INTEGER NOT NULL,
    "band" "session_evaluation_band" NOT NULL,
    "criteria" JSONB NOT NULL,
    "admin_report" TEXT NOT NULL,
    "instructor_report" TEXT NOT NULL,
    "recording_url" TEXT,
    "session_id" UUID,
    "session_academy_id" UUID,
    "instructor_id" UUID,
    "instructor_academy_id" UUID,
    "linked_at" TIMESTAMPTZ(3),
    "linked_manually" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "session_evaluations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "integration_keys_key_hash_key" ON "integration_keys"("key_hash");

-- CreateIndex
CREATE UNIQUE INDEX "integration_keys_id_academy_id_key" ON "integration_keys"("id", "academy_id");

-- CreateIndex
CREATE INDEX "session_evaluations_academy_id_recorded_at_idx" ON "session_evaluations"("academy_id", "recorded_at");

-- CreateIndex
CREATE INDEX "session_evaluations_session_id_idx" ON "session_evaluations"("session_id");

-- CreateIndex
CREATE UNIQUE INDEX "session_evaluations_id_academy_id_key" ON "session_evaluations"("id", "academy_id");

-- CreateIndex
CREATE UNIQUE INDEX "session_evaluations_academy_id_meet_code_recorded_at_key" ON "session_evaluations"("academy_id", "meet_code", "recorded_at");

-- CreateIndex
CREATE INDEX "sessions_academy_id_meet_code_idx" ON "sessions"("academy_id", "meet_code");

-- AddForeignKey
ALTER TABLE "integration_keys" ADD CONSTRAINT "integration_keys_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_evaluations" ADD CONSTRAINT "session_evaluations_academy_id_fkey" FOREIGN KEY ("academy_id") REFERENCES "academies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_evaluations" ADD CONSTRAINT "session_evaluations_session_id_session_academy_id_fkey" FOREIGN KEY ("session_id", "session_academy_id") REFERENCES "sessions"("id", "academy_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_evaluations" ADD CONSTRAINT "session_evaluations_instructor_id_instructor_academy_id_fkey" FOREIGN KEY ("instructor_id", "instructor_academy_id") REFERENCES "users"("id", "academy_id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Constraints Prisma cannot express.

-- A meet code is the code of a Google Meet link: abc-defg-hij, lowercase.
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_meet_code_check"
  CHECK ("meet_code" IS NULL OR "meet_code" ~ '^[a-z]{3}-[a-z]{4}-[a-z]{3}$');
ALTER TABLE "session_evaluations" ADD CONSTRAINT "session_evaluations_meet_code_check"
  CHECK ("meet_code" ~ '^[a-z]{3}-[a-z]{4}-[a-z]{3}$');
-- Each nullable reference keeps its mirror column: set together, and equal to academy_id.
ALTER TABLE "session_evaluations" ADD CONSTRAINT "session_evaluations_session_academy_check"
  CHECK (("session_id" IS NULL AND "session_academy_id" IS NULL)
      OR ("session_id" IS NOT NULL AND "session_academy_id" = "academy_id"));
ALTER TABLE "session_evaluations" ADD CONSTRAINT "session_evaluations_instructor_academy_check"
  CHECK (("instructor_id" IS NULL AND "instructor_academy_id" IS NULL)
      OR ("instructor_id" IS NOT NULL AND "instructor_academy_id" = "academy_id"));
-- Linked means a session, its instructor and the time of the link; unlinked means none of them.
ALTER TABLE "session_evaluations" ADD CONSTRAINT "session_evaluations_link_check"
  CHECK (("session_id" IS NULL) = ("instructor_id" IS NULL)
     AND ("session_id" IS NULL) = ("linked_at" IS NULL)
     AND ("session_id" IS NOT NULL OR NOT "linked_manually"));
-- The same limits the API validates.
ALTER TABLE "session_evaluations" ADD CONSTRAINT "session_evaluations_score_check"
  CHECK ("score" BETWEEN 0 AND 100);
ALTER TABLE "session_evaluations" ADD CONSTRAINT "session_evaluations_reports_check"
  CHECK (char_length("admin_report") BETWEEN 1 AND 100000
     AND char_length("instructor_report") BETWEEN 1 AND 20000);
ALTER TABLE "session_evaluations" ADD CONSTRAINT "session_evaluations_criteria_check"
  CHECK (jsonb_typeof("criteria") = 'array'
     AND jsonb_array_length("criteria") BETWEEN 1 AND 20);

-- The permissions of session evaluations and integration keys. The deploy never runs the seed,
-- so they are written here as well. Running it twice changes nothing.
INSERT INTO "permissions" ("id", "key", "description", "created_at", "updated_at")
VALUES
  (gen_random_uuid(), 'session_evaluations.read:any', 'View every session evaluation', now(), now()),
  (gen_random_uuid(), 'session_evaluations.read:own', 'View the delivered evaluations of your own sessions', now(), now()),
  (gen_random_uuid(), 'session_evaluations.manage:any', 'Link session evaluations to sessions', now(), now()),
  (gen_random_uuid(), 'integrations.manage:any', 'Create and revoke integration keys', now(), now())
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
JOIN "permissions" p ON p."key" IN
  ('session_evaluations.read:any', 'session_evaluations.manage:any', 'integrations.manage:any')
WHERE r."name" = 'Admin' AND r."is_system"
ON CONFLICT DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
JOIN "permissions" p ON p."key" = 'session_evaluations.read:own'
WHERE r."name" = 'Instructor' AND r."is_system"
ON CONFLICT DO NOTHING;
