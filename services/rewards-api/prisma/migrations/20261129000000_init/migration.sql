-- CreateEnum
CREATE TYPE "StepSource" AS ENUM ('Sensor', 'Sample');

-- CreateEnum
CREATE TYPE "RewardStatus" AS ENUM ('Bronze', 'Silver', 'Gold', 'Platinum');

-- CreateTable
CREATE TABLE "rewards_users" (
    "user_id" UUID NOT NULL,
    "display_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rewards_users_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "daily_steps" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "steps" INTEGER NOT NULL,
    "points" SMALLINT NOT NULL DEFAULT 0,
    "source" "StepSource" NOT NULL,
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "period_summary" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "period" TEXT NOT NULL,
    "total_points" SMALLINT NOT NULL DEFAULT 0,
    "reward_status" "RewardStatus" NOT NULL DEFAULT 'Bronze',
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "computed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "period_summary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "period_summary_id" UUID NOT NULL,
    "payload" JSONB NOT NULL,
    "attempts" SMALLINT NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "delivered_at" TIMESTAMPTZ(6),
    "last_error" TEXT,

    CONSTRAINT "outbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "daily_steps_user_id_idx" ON "daily_steps"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "daily_steps_user_id_day_key" ON "daily_steps"("user_id", "day");

-- CreateIndex
CREATE INDEX "period_summary_user_id_idx" ON "period_summary"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "period_summary_user_id_period_key" ON "period_summary"("user_id", "period");

-- CreateIndex
CREATE UNIQUE INDEX "outbox_period_summary_id_key" ON "outbox"("period_summary_id");

-- AddForeignKey
ALTER TABLE "daily_steps" ADD CONSTRAINT "daily_steps_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "rewards_users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "period_summary" ADD CONSTRAINT "period_summary_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "rewards_users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbox" ADD CONSTRAINT "outbox_period_summary_id_fkey" FOREIGN KEY ("period_summary_id") REFERENCES "period_summary"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Hand-written constraints (spec 04 sections 1 and 5; Prisma cannot express these).

-- daily_steps: steps 0 to 100,000; points from the reward.rules bands only.
ALTER TABLE "daily_steps" ADD CONSTRAINT "daily_steps_steps_range_check"
  CHECK ("steps" BETWEEN 0 AND 100000);
ALTER TABLE "daily_steps" ADD CONSTRAINT "daily_steps_points_check"
  CHECK ("points" IN (0, 10, 20, 30));

-- Updates are rejected when locked is true (day closed). Locking itself (false -> true) is allowed.
CREATE FUNCTION "daily_steps_reject_locked_update"() RETURNS trigger AS $$
BEGIN
  IF OLD."locked" THEN
    RAISE EXCEPTION 'daily_steps row for % is locked', OLD."day" USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "daily_steps_locked_update_trg"
  BEFORE UPDATE ON "daily_steps"
  FOR EACH ROW EXECUTE FUNCTION "daily_steps_reject_locked_update"();

-- period_summary: period is YYYY-MM; level matches points (0-199 Bronze, 200-399 Silver, 400-599 Gold, 600+ Platinum).
ALTER TABLE "period_summary" ADD CONSTRAINT "period_summary_period_format_check"
  CHECK ("period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
ALTER TABLE "period_summary" ADD CONSTRAINT "period_summary_total_points_check"
  CHECK ("total_points" >= 0);
ALTER TABLE "period_summary" ADD CONSTRAINT "period_summary_status_matches_points_check"
  CHECK (
    ("total_points" < 200 AND "reward_status" = 'Bronze') OR
    ("total_points" BETWEEN 200 AND 399 AND "reward_status" = 'Silver') OR
    ("total_points" BETWEEN 400 AND 599 AND "reward_status" = 'Gold') OR
    ("total_points" >= 600 AND "reward_status" = 'Platinum')
  );

-- outbox: attempts never negative; delivery worker scans only undelivered rows.
ALTER TABLE "outbox" ADD CONSTRAINT "outbox_attempts_check" CHECK ("attempts" >= 0);
CREATE INDEX "outbox_undelivered_idx" ON "outbox"("next_attempt_at") WHERE "delivered_at" IS NULL;
