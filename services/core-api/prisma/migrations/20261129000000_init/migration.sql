-- CreateEnum
CREATE TYPE "Role" AS ENUM ('Admin', 'Manager', 'Agent', 'Client');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('Active', 'Deactivated');

-- CreateEnum
CREATE TYPE "Availability" AS ENUM ('Available', 'Away');

-- CreateEnum
CREATE TYPE "MessageKind" AS ENUM ('Text', 'System', 'Handoff', 'Attachment');

-- CreateEnum
CREATE TYPE "AttachmentType" AS ENUM ('ImageJpeg', 'ImagePng', 'Pdf');

-- CreateEnum
CREATE TYPE "EscalationStatus" AS ENUM ('Open', 'Resolved');

-- CreateEnum
CREATE TYPE "AiRole" AS ENUM ('User', 'Assistant');

-- CreateEnum
CREATE TYPE "EstimateStatus" AS ENUM ('Draft', 'Sent', 'ChangesRequested', 'Approved');

-- CreateEnum
CREATE TYPE "PolicyStatus" AS ENUM ('Active', 'Lapsed', 'Closed');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('Upcoming', 'Paid');

-- CreateEnum
CREATE TYPE "ClaimType" AS ENUM ('Death', 'CriticalIllness', 'Disability');

-- CreateEnum
CREATE TYPE "ClaimStatus" AS ENUM ('Draft', 'Submitted', 'UnderReview', 'NeedsInfo', 'Approved', 'Paid', 'Rejected');

-- CreateEnum
CREATE TYPE "RewardStatus" AS ENUM ('Bronze', 'Silver', 'Gold', 'Platinum');

-- CreateEnum
CREATE TYPE "EffectKind" AS ENUM ('CollectionExtension', 'PayoutDelay');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('NoAgentAvailable', 'ClientAssigned');

-- CreateTable
CREATE TABLE "directory_users" (
    "user_id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "reports_to" UUID,
    "status" "UserStatus" NOT NULL,
    "availability" "Availability",
    "max_clients" SMALLINT,
    "version" INTEGER NOT NULL,
    "synced_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "directory_users_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "conversations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversation_reads" (
    "conversation_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "last_read_message_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversation_reads_pkey" PRIMARY KEY ("conversation_id","user_id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "conversation_id" UUID NOT NULL,
    "sender_user_id" UUID,
    "kind" "MessageKind" NOT NULL,
    "body" TEXT NOT NULL,
    "client_message_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "message_attachments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "message_id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "uploaded_by_user_id" UUID NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime_type" "AttachmentType" NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "storage_key" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "escalations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "conversation_id" UUID NOT NULL,
    "escalated_by_user_id" UUID NOT NULL,
    "manager_user_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "EscalationStatus" NOT NULL,
    "resolved_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(6),

    CONSTRAINT "escalations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_conversations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_user_id" UUID NOT NULL,
    "unknown_count" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "ai_conversation_id" UUID NOT NULL,
    "role" "AiRole" NOT NULL,
    "body" TEXT NOT NULL,
    "refused" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estimates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_user_id" UUID NOT NULL,
    "age" SMALLINT NOT NULL,
    "coverage_amount" DECIMAL(14,2) NOT NULL,
    "term_years" SMALLINT NOT NULL,
    "monthly_premium" DECIMAL(14,2) NOT NULL,
    "formula_version" TEXT NOT NULL,
    "breakdown" JSONB NOT NULL,
    "status" "EstimateStatus" NOT NULL,
    "reviewer_user_id" UUID,
    "review_note" TEXT,
    "sent_at" TIMESTAMPTZ(6),
    "reviewed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "estimates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "policies" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "policy_number" TEXT NOT NULL,
    "estimate_id" UUID NOT NULL,
    "client_user_id" UUID NOT NULL,
    "agent_user_id" UUID NOT NULL,
    "product_name" TEXT NOT NULL,
    "coverage_amount" DECIMAL(14,2) NOT NULL,
    "term_years" SMALLINT NOT NULL,
    "monthly_premium" DECIMAL(14,2) NOT NULL,
    "start_date" DATE NOT NULL,
    "status" "PolicyStatus" NOT NULL DEFAULT 'Active',
    "beneficiaries" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "premium_schedule_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "policy_id" UUID NOT NULL,
    "sequence" SMALLINT NOT NULL,
    "due_date" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'Upcoming',
    "paid_at" TIMESTAMPTZ(6),

    CONSTRAINT "premium_schedule_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "claims" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "claim_number" TEXT NOT NULL,
    "client_user_id" UUID NOT NULL,
    "policy_id" UUID NOT NULL,
    "claim_type" "ClaimType" NOT NULL,
    "event_date" DATE NOT NULL,
    "amount_requested" DECIMAL(14,2) NOT NULL,
    "description" TEXT NOT NULL,
    "status" "ClaimStatus" NOT NULL,
    "amount_approved" DECIMAL(14,2),
    "standard_processing_days" SMALLINT,
    "payout_delay_days" SMALLINT NOT NULL DEFAULT 0,
    "payout_due_date" DATE,
    "reward_effect_id" UUID,
    "assigned_agent_user_id" UUID,
    "submitted_at" TIMESTAMPTZ(6),
    "decided_at" TIMESTAMPTZ(6),
    "paid_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "claim_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "claim_id" UUID NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "mime_type" TEXT NOT NULL,
    "uploaded_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "claim_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "claim_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "claim_id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "from_status" "ClaimStatus",
    "to_status" "ClaimStatus" NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "claim_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reward_results" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_user_id" UUID NOT NULL,
    "period" TEXT NOT NULL,
    "points" SMALLINT NOT NULL,
    "reward_status" "RewardStatus" NOT NULL,
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reward_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reward_status_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_user_id" UUID NOT NULL,
    "period" TEXT NOT NULL,
    "reward_status" "RewardStatus" NOT NULL,
    "points" SMALLINT NOT NULL,
    "effective_from" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reward_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reward_effects" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_user_id" UUID NOT NULL,
    "history_id" UUID NOT NULL,
    "kind" "EffectKind" NOT NULL,
    "policy_id" UUID,
    "claim_id" UUID,
    "days" SMALLINT NOT NULL,
    "reason_label" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reward_effects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by_user_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "user_preferences" (
    "user_id" UUID NOT NULL,
    "notifications" JSONB NOT NULL DEFAULT '{"chatMessages": true, "estimateUpdates": true, "claimUpdates": true}',
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_preferences_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recipient_user_id" UUID NOT NULL,
    "type" "NotificationType" NOT NULL,
    "body" TEXT NOT NULL,
    "related_user_id" UUID,
    "read_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "directory_users_reports_to_idx" ON "directory_users"("reports_to");

-- CreateIndex
CREATE INDEX "directory_users_role_idx" ON "directory_users"("role");

-- CreateIndex
CREATE UNIQUE INDEX "conversations_client_user_id_key" ON "conversations"("client_user_id");

-- CreateIndex
CREATE INDEX "conversation_reads_user_id_idx" ON "conversation_reads"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "messages_conversation_id_sender_user_id_client_message_id_key" ON "messages"("conversation_id", "sender_user_id", "client_message_id");

-- CreateIndex
CREATE UNIQUE INDEX "message_attachments_message_id_key" ON "message_attachments"("message_id");

-- CreateIndex
CREATE UNIQUE INDEX "message_attachments_storage_key_key" ON "message_attachments"("storage_key");

-- CreateIndex
CREATE INDEX "message_attachments_conversation_id_idx" ON "message_attachments"("conversation_id");

-- CreateIndex
CREATE INDEX "escalations_conversation_id_idx" ON "escalations"("conversation_id");

-- CreateIndex
CREATE INDEX "escalations_manager_user_id_status_idx" ON "escalations"("manager_user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ai_conversations_client_user_id_key" ON "ai_conversations"("client_user_id");

-- CreateIndex
CREATE INDEX "ai_messages_ai_conversation_id_created_at_idx" ON "ai_messages"("ai_conversation_id", "created_at");

-- CreateIndex
CREATE INDEX "estimates_client_user_id_idx" ON "estimates"("client_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "policies_policy_number_key" ON "policies"("policy_number");

-- CreateIndex
CREATE UNIQUE INDEX "policies_estimate_id_key" ON "policies"("estimate_id");

-- CreateIndex
CREATE INDEX "policies_client_user_id_idx" ON "policies"("client_user_id");

-- CreateIndex
CREATE INDEX "premium_schedule_items_policy_id_due_date_idx" ON "premium_schedule_items"("policy_id", "due_date");

-- CreateIndex
CREATE UNIQUE INDEX "premium_schedule_items_policy_id_sequence_key" ON "premium_schedule_items"("policy_id", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "claims_claim_number_key" ON "claims"("claim_number");

-- CreateIndex
CREATE INDEX "claims_client_user_id_idx" ON "claims"("client_user_id");

-- CreateIndex
CREATE INDEX "claims_policy_id_idx" ON "claims"("policy_id");

-- CreateIndex
CREATE INDEX "claims_assigned_agent_user_id_status_idx" ON "claims"("assigned_agent_user_id", "status");

-- CreateIndex
CREATE INDEX "claim_documents_claim_id_idx" ON "claim_documents"("claim_id");

-- CreateIndex
CREATE INDEX "claim_events_claim_id_created_at_idx" ON "claim_events"("claim_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "reward_results_client_user_id_period_key" ON "reward_results"("client_user_id", "period");

-- CreateIndex
CREATE INDEX "reward_status_history_client_user_id_effective_from_idx" ON "reward_status_history"("client_user_id", "effective_from" DESC);

-- CreateIndex
CREATE INDEX "reward_effects_client_user_id_idx" ON "reward_effects"("client_user_id");

-- CreateIndex
CREATE INDEX "reward_effects_history_id_idx" ON "reward_effects"("history_id");

-- CreateIndex
CREATE INDEX "notifications_recipient_user_id_created_at_idx" ON "notifications"("recipient_user_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "conversation_reads" ADD CONSTRAINT "conversation_reads_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "escalations" ADD CONSTRAINT "escalations_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_ai_conversation_id_fkey" FOREIGN KEY ("ai_conversation_id") REFERENCES "ai_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "policies" ADD CONSTRAINT "policies_estimate_id_fkey" FOREIGN KEY ("estimate_id") REFERENCES "estimates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "premium_schedule_items" ADD CONSTRAINT "premium_schedule_items_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claims" ADD CONSTRAINT "claims_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claims" ADD CONSTRAINT "claims_reward_effect_id_fkey" FOREIGN KEY ("reward_effect_id") REFERENCES "reward_effects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_documents" ADD CONSTRAINT "claim_documents_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "claims"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_events" ADD CONSTRAINT "claim_events_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "claims"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reward_effects" ADD CONSTRAINT "reward_effects_history_id_fkey" FOREIGN KEY ("history_id") REFERENCES "reward_status_history"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reward_effects" ADD CONSTRAINT "reward_effects_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reward_effects" ADD CONSTRAINT "reward_effects_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "claims"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ===== Hand-written constraints (spec 04 sections 3 and 5). Prisma cannot express these. =====

-- Sequences for display numbers: INS-4829 and CLM-1042 (spec 04 "Sequences").
CREATE SEQUENCE "policy_number_seq" START WITH 4829;
CREATE SEQUENCE "claim_number_seq" START WITH 1042;

-- Shared guard for append-only tables.
CREATE FUNCTION "forbid_update_delete"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

-- directory_users: only agents have availability and max_clients.
ALTER TABLE "directory_users" ADD CONSTRAINT "directory_users_agent_fields_check"
  CHECK ("role" = 'Agent' OR ("availability" IS NULL AND "max_clients" IS NULL));

-- messages: ordered paging index, body length by kind, only System and Handoff may have no sender.
CREATE INDEX "messages_conversation_id_id_desc_idx" ON "messages"("conversation_id", "id" DESC);
ALTER TABLE "messages" ADD CONSTRAINT "messages_body_length_check"
  CHECK (
    ("kind" = 'Attachment' AND char_length("body") BETWEEN 0 AND 2000)
    OR ("kind" <> 'Attachment' AND char_length("body") BETWEEN 1 AND 2000)
  );
ALTER TABLE "messages" ADD CONSTRAINT "messages_system_sender_check"
  CHECK ("sender_user_id" IS NOT NULL OR "kind" IN ('System', 'Handoff'));

-- message_attachments (B5): size 1 to 5 MiB, 64 hex sha256, name length.
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_size_check"
  CHECK ("size_bytes" BETWEEN 1 AND 5242880);
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_sha256_check"
  CHECK ("sha256" ~ '^[0-9a-f]{64}$');
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_file_name_check"
  CHECK (char_length("file_name") BETWEEN 1 AND 255);

-- An attachment row belongs to a message of kind Attachment in the same conversation.
-- (The reverse rule, "an Attachment message has exactly one row", is checked in code in the same transaction.)
CREATE FUNCTION "message_attachments_consistency"() RETURNS trigger AS $$
DECLARE
  m_kind "MessageKind";
  m_conv uuid;
BEGIN
  SELECT "kind", "conversation_id" INTO m_kind, m_conv FROM "messages" WHERE "id" = NEW."message_id";
  IF m_kind IS DISTINCT FROM 'Attachment' THEN
    RAISE EXCEPTION 'message_attachments: message % is not of kind Attachment', NEW."message_id";
  END IF;
  IF m_conv IS DISTINCT FROM NEW."conversation_id" THEN
    RAISE EXCEPTION 'message_attachments: conversation_id must equal the message conversation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "message_attachments_consistency_trg"
  BEFORE INSERT ON "message_attachments"
  FOR EACH ROW EXECUTE FUNCTION "message_attachments_consistency"();

-- No update or delete on attachments.
CREATE TRIGGER "message_attachments_immutable_trg"
  BEFORE UPDATE OR DELETE ON "message_attachments"
  FOR EACH ROW EXECUTE FUNCTION "forbid_update_delete"();

-- escalations: one Open escalation per conversation; reason 1 to 300; resolved fields match status.
CREATE UNIQUE INDEX "escalations_one_open_per_conversation_key"
  ON "escalations"("conversation_id") WHERE "status" = 'Open';
ALTER TABLE "escalations" ADD CONSTRAINT "escalations_reason_check"
  CHECK (char_length("reason") BETWEEN 1 AND 300);
ALTER TABLE "escalations" ADD CONSTRAINT "escalations_resolved_shape_check"
  CHECK (
    ("status" = 'Open' AND "resolved_at" IS NULL AND "resolved_by_user_id" IS NULL)
    OR ("status" = 'Resolved' AND "resolved_at" IS NOT NULL AND "resolved_by_user_id" IS NOT NULL)
  );

-- ai_conversations: unknown_count is never negative.
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_unknown_count_check"
  CHECK ("unknown_count" >= 0);

-- estimates: input ranges (C1), review note required when changes are requested.
ALTER TABLE "estimates" ADD CONSTRAINT "estimates_age_check" CHECK ("age" BETWEEN 18 AND 65);
ALTER TABLE "estimates" ADD CONSTRAINT "estimates_coverage_check"
  CHECK ("coverage_amount" BETWEEN 500000.00 AND 20000000.00);
ALTER TABLE "estimates" ADD CONSTRAINT "estimates_term_check" CHECK ("term_years" IN (10, 20, 30));
ALTER TABLE "estimates" ADD CONSTRAINT "estimates_premium_check" CHECK ("monthly_premium" >= 0);
ALTER TABLE "estimates" ADD CONSTRAINT "estimates_review_note_check"
  CHECK ("status" <> 'ChangesRequested' OR char_length(btrim(coalesce("review_note", ''))) > 0);

-- policies: number shape, positive money, term.
ALTER TABLE "policies" ADD CONSTRAINT "policies_number_check" CHECK ("policy_number" ~ '^INS-[0-9]{4,}$');
ALTER TABLE "policies" ADD CONSTRAINT "policies_coverage_check" CHECK ("coverage_amount" > 0);
ALTER TABLE "policies" ADD CONSTRAINT "policies_premium_check" CHECK ("monthly_premium" >= 0);
ALTER TABLE "policies" ADD CONSTRAINT "policies_term_check" CHECK ("term_years" IN (10, 20, 30));

-- premium_schedule_items: sequence 1 to 360; paid_at set exactly when Paid.
ALTER TABLE "premium_schedule_items" ADD CONSTRAINT "premium_schedule_items_sequence_check"
  CHECK ("sequence" BETWEEN 1 AND 360);
ALTER TABLE "premium_schedule_items" ADD CONSTRAINT "premium_schedule_items_amount_check" CHECK ("amount" >= 0);
ALTER TABLE "premium_schedule_items" ADD CONSTRAINT "premium_schedule_items_paid_shape_check"
  CHECK (("status" = 'Paid') = ("paid_at" IS NOT NULL));

-- claims: number shape, money, delay days, description.
ALTER TABLE "claims" ADD CONSTRAINT "claims_number_check" CHECK ("claim_number" ~ '^CLM-[0-9]{4,}$');
ALTER TABLE "claims" ADD CONSTRAINT "claims_amount_requested_check" CHECK ("amount_requested" > 0);
ALTER TABLE "claims" ADD CONSTRAINT "claims_amount_approved_check"
  CHECK ("amount_approved" IS NULL OR "amount_approved" >= 0);
ALTER TABLE "claims" ADD CONSTRAINT "claims_payout_delay_check" CHECK ("payout_delay_days" BETWEEN 0 AND 60);
ALTER TABLE "claims" ADD CONSTRAINT "claims_standard_days_check"
  CHECK ("standard_processing_days" IS NULL OR "standard_processing_days" BETWEEN 0 AND 365);
ALTER TABLE "claims" ADD CONSTRAINT "claims_description_check" CHECK (char_length(btrim("description")) > 0);

-- claim_documents: names and sizes only.
ALTER TABLE "claim_documents" ADD CONSTRAINT "claim_documents_size_check" CHECK ("file_size_bytes" >= 0);

-- claim_events: append only; note required for NeedsInfo and Rejected (D2, D3).
ALTER TABLE "claim_events" ADD CONSTRAINT "claim_events_note_check"
  CHECK ("to_status" NOT IN ('NeedsInfo', 'Rejected') OR char_length(btrim(coalesce("note", ''))) > 0);
CREATE TRIGGER "claim_events_immutable_trg"
  BEFORE UPDATE OR DELETE ON "claim_events"
  FOR EACH ROW EXECUTE FUNCTION "forbid_update_delete"();

-- reward_results: period shape, points, status matches the default thresholds 0/200/400/600.
-- The live thresholds are the editable `reward.rules` setting, so core also checks on write (spec 04 section 5).
ALTER TABLE "reward_results" ADD CONSTRAINT "reward_results_period_check"
  CHECK ("period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
ALTER TABLE "reward_results" ADD CONSTRAINT "reward_results_points_check" CHECK ("points" >= 0);
ALTER TABLE "reward_results" ADD CONSTRAINT "reward_results_status_matches_points_check"
  CHECK (
    "reward_status" = CASE
      WHEN "points" >= 600 THEN 'Platinum'::"RewardStatus"
      WHEN "points" >= 400 THEN 'Gold'::"RewardStatus"
      WHEN "points" >= 200 THEN 'Silver'::"RewardStatus"
      ELSE 'Bronze'::"RewardStatus"
    END
  );

-- reward_status_history: append only.
ALTER TABLE "reward_status_history" ADD CONSTRAINT "reward_status_history_period_check"
  CHECK ("period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
ALTER TABLE "reward_status_history" ADD CONSTRAINT "reward_status_history_points_check" CHECK ("points" >= 0);
CREATE TRIGGER "reward_status_history_immutable_trg"
  BEFORE UPDATE OR DELETE ON "reward_status_history"
  FOR EACH ROW EXECUTE FUNCTION "forbid_update_delete"();

-- reward_effects: append only; days never negative (no reduction kind); target matches kind.
ALTER TABLE "reward_effects" ADD CONSTRAINT "reward_effects_days_check" CHECK ("days" >= 0);
ALTER TABLE "reward_effects" ADD CONSTRAINT "reward_effects_target_check"
  CHECK (
    ("kind" = 'CollectionExtension' AND "claim_id" IS NULL)
    OR ("kind" = 'PayoutDelay' AND "policy_id" IS NULL AND "claim_id" IS NOT NULL)
  );
CREATE TRIGGER "reward_effects_immutable_trg"
  BEFORE UPDATE OR DELETE ON "reward_effects"
  FOR EACH ROW EXECUTE FUNCTION "forbid_update_delete"();

-- settings: only the four known keys.
ALTER TABLE "settings" ADD CONSTRAINT "settings_key_check"
  CHECK ("key" IN ('estimate.rate', 'reward.rules', 'claims.processing', 'assignment'));

-- user_preferences: JSON object; biometric unlock is never stored (A5).
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_shape_check"
  CHECK (jsonb_typeof("notifications") = 'object' AND NOT ("notifications" ? 'biometric'));

-- notifications: short body.
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_body_check"
  CHECK (char_length("body") BETWEEN 1 AND 500);
