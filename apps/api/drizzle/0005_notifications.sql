ALTER TABLE "users" ADD COLUMN "email_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "notifications" jsonb;--> statement-breakpoint
-- Las cuentas que ya existían se dan por verificadas, para que nadie se quede fuera.
UPDATE "users" SET "email_verified_at" = "created_at";
