CREATE TYPE "push_purpose" AS ENUM('alerts', 'calls');--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD COLUMN "purpose" "push_purpose" DEFAULT 'alerts'::"push_purpose" NOT NULL;