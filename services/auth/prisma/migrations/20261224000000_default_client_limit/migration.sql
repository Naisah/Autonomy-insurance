-- Default client limit taking effect (spec 02 F3, spec 04 assignment.defaultMaxClients).
-- Auth enforces the limit, so auth keeps the default it applies. An agent whose limit nobody
-- set follows the default; a limit set by an Admin or Manager is that agent's own.

CREATE TABLE "auth_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "auth_settings_pkey" PRIMARY KEY ("key")
);

INSERT INTO "auth_settings" ("key", "value") VALUES ('assignment', '{"defaultMaxClients": 10}');

ALTER TABLE "users" ADD COLUMN "max_clients_custom" BOOLEAN NOT NULL DEFAULT false;

-- Existing agents: a limit other than the old fixed default of 10 was set by a person.
UPDATE "users" SET "max_clients_custom" = true
WHERE "role" = 'Agent' AND "max_clients" IS NOT NULL AND "max_clients" <> 10;
