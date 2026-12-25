-- Spec 02 D1, spec 04 claims.claim_number and spec 05 ClaimClient: the CLM- number is created at
-- submit, so a draft has none. Postgres allows many NULLs under the unique index.
ALTER TABLE "claims" ALTER COLUMN "claim_number" DROP NOT NULL;
