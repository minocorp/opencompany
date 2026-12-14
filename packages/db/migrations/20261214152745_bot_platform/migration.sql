CREATE TYPE "bot_call_status" AS ENUM('pending', 'deferred', 'completed', 'failed', 'expired');--> statement-breakpoint
CREATE TYPE "bot_delivery_status" AS ENUM('pending', 'leased', 'failed');--> statement-breakpoint
CREATE TYPE "bot_manifest_status" AS ENUM('pending', 'approved', 'rejected', 'superseded');--> statement-breakpoint
CREATE TYPE "run_status" AS ENUM('working', 'waiting', 'completed', 'failed', 'cancelled', 'stalled');--> statement-breakpoint
CREATE TYPE "run_step_status" AS ENUM('running', 'done', 'failed');--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"workspace_id" uuid NOT NULL,
	"actor_id" uuid,
	"bot_id" uuid,
	"action" text NOT NULL,
	"target" jsonb DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bot_blocks" (
	"user_id" uuid,
	"bot_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bot_blocks_pkey" PRIMARY KEY("user_id","bot_id")
);
--> statement-breakpoint
CREATE TABLE "bot_calls" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"bot_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid,
	"type" text NOT NULL,
	"tool" text,
	"surface" text,
	"arguments" jsonb DEFAULT '{}' NOT NULL,
	"context" jsonb DEFAULT '{}' NOT NULL,
	"status" "bot_call_status" DEFAULT 'pending'::"bot_call_status" NOT NULL,
	"result" jsonb,
	"run_id" uuid,
	"once_key" text UNIQUE,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "bot_cursors" (
	"bot_id" uuid PRIMARY KEY,
	"seq" bigint NOT NULL,
	"lease_holder" text,
	"lease_expires_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bot_manifests" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"bot_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"hash" text NOT NULL,
	"manifest" jsonb NOT NULL,
	"status" "bot_manifest_status" NOT NULL,
	"submitted_by" uuid,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bot_usage" (
	"bot_id" uuid,
	"day" date,
	"api_calls" integer DEFAULT 0 NOT NULL,
	"events" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "bot_usage_pkey" PRIMARY KEY("bot_id","day")
);
--> statement-breakpoint
CREATE TABLE "delegated_tokens" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"token_hash" text NOT NULL UNIQUE,
	"bot_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"scopes" text[] NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "idempotency_keys" (
	"actor_id" uuid,
	"key" text,
	"procedure" text NOT NULL,
	"input_hash" text NOT NULL,
	"output" jsonb,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY("actor_id","key")
);
--> statement-breakpoint
CREATE TABLE "run_steps" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"run_id" uuid NOT NULL,
	"label" text NOT NULL,
	"status" "run_step_status" DEFAULT 'running'::"run_step_status" NOT NULL,
	"detail" text,
	"position" integer NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"bot_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"channel_id" uuid NOT NULL,
	"thread_id" uuid,
	"title" text,
	"status" "run_status" DEFAULT 'working'::"run_status" NOT NULL,
	"visible" boolean DEFAULT false NOT NULL,
	"detached" boolean DEFAULT false NOT NULL,
	"cancel_requested_at" timestamp with time zone,
	"requested_by" uuid,
	"waiting_until" timestamp with time zone,
	"usage" jsonb DEFAULT '{}' NOT NULL,
	"last_active_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "schedules" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"bot_id" uuid NOT NULL,
	"name" text NOT NULL,
	"cron" text,
	"time_zone" text DEFAULT 'UTC' NOT NULL,
	"payload" jsonb DEFAULT '{}' NOT NULL,
	"next_run_at" timestamp with time zone,
	"last_run_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedules_bot_id_name_unique" UNIQUE("bot_id","name")
);
--> statement-breakpoint
CREATE TABLE "call_bots" (
	"call_id" uuid,
	"bot_id" uuid,
	"invited_by" uuid,
	"listening" boolean DEFAULT true NOT NULL,
	"muted" boolean DEFAULT false NOT NULL,
	"removed_by" uuid,
	"removed_at" timestamp with time zone,
	"invited_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "call_bots_pkey" PRIMARY KEY("call_id","bot_id")
);
--> statement-breakpoint
CREATE TABLE "call_transcripts" (
	"call_id" uuid,
	"segment_id" text,
	"bot_id" uuid NOT NULL,
	"speaker_id" uuid,
	"text" text NOT NULL,
	"final" boolean NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "call_transcripts_pkey" PRIMARY KEY("call_id","segment_id")
);
--> statement-breakpoint
ALTER TABLE "ephemeral_messages" DROP CONSTRAINT "ephemeral_messages_invocation_id_command_invocations_id_fkey";--> statement-breakpoint
ALTER TABLE "messages" DROP CONSTRAINT "messages_invocation_id_command_invocations_id_fkey";--> statement-breakpoint
DROP TABLE "bot_commands";--> statement-breakpoint
DROP TABLE "command_invocations";--> statement-breakpoint
ALTER TABLE "bots" RENAME COLUMN "event_url" TO "webhook_url";--> statement-breakpoint
ALTER TABLE "bots" RENAME COLUMN "event_secret" TO "webhook_secret";--> statement-breakpoint
DELETE FROM "bot_deliveries";--> statement-breakpoint
DROP INDEX "bot_deliveries_next_attempt_at_index";--> statement-breakpoint
ALTER TABLE "bot_deliveries" ADD COLUMN "type" text NOT NULL;--> statement-breakpoint
ALTER TABLE "bot_deliveries" ADD COLUMN "data" jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "bot_deliveries" ADD COLUMN "actor_id" uuid;--> statement-breakpoint
ALTER TABLE "bot_deliveries" ADD COLUMN "status" "bot_delivery_status" DEFAULT 'pending'::"bot_delivery_status" NOT NULL;--> statement-breakpoint
ALTER TABLE "bot_deliveries" ADD COLUMN "priority" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bot_deliveries" ADD COLUMN "available_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "bot_deliveries" ADD COLUMN "lease_holder" text;--> statement-breakpoint
ALTER TABLE "bot_deliveries" ADD COLUMN "lease_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bot_deliveries" ADD COLUMN "failure" text;--> statement-breakpoint
ALTER TABLE "bot_deliveries" ADD COLUMN "run_id" uuid;--> statement-breakpoint
ALTER TABLE "bots" ADD COLUMN "manifest_id" uuid;--> statement-breakpoint
ALTER TABLE "bots" ADD COLUMN "api_calls_per_day" integer;--> statement-breakpoint
ALTER TABLE "bots" ADD COLUMN "concurrent_runs" integer;--> statement-breakpoint
ALTER TABLE "bots" ADD COLUMN "voice_minutes_per_day" integer;--> statement-breakpoint
ALTER TABLE "ephemeral_messages" ADD COLUMN "call_id" uuid;--> statement-breakpoint
ALTER TABLE "ephemeral_messages" ADD COLUMN "ui" jsonb;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "call_id" uuid;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "run_id" uuid;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "ui" jsonb;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "app" jsonb;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "ui_revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "streaming" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "streamed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "interrupted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "transcripts_allowed" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "transcript_retention_days" integer;--> statement-breakpoint
ALTER TABLE "bot_deliveries" DROP COLUMN "payload";--> statement-breakpoint
ALTER TABLE "bot_deliveries" DROP COLUMN "next_attempt_at";--> statement-breakpoint
ALTER TABLE "ephemeral_messages" DROP COLUMN "invocation_id";--> statement-breakpoint
ALTER TABLE "messages" DROP COLUMN "invocation_id";--> statement-breakpoint
CREATE INDEX "audit_logs_workspace_id_created_at_index" ON "audit_logs" ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_bot_id_created_at_index" ON "audit_logs" ("bot_id","created_at");--> statement-breakpoint
CREATE INDEX "bot_blocks_bot_id_index" ON "bot_blocks" ("bot_id");--> statement-breakpoint
CREATE INDEX "bot_calls_bot_id_created_at_index" ON "bot_calls" ("bot_id","created_at");--> statement-breakpoint
CREATE INDEX "bot_calls_status_expires_at_index" ON "bot_calls" ("status","expires_at");--> statement-breakpoint
CREATE INDEX "bot_deliveries_bot_id_status_available_at_index" ON "bot_deliveries" ("bot_id","status","available_at");--> statement-breakpoint
CREATE INDEX "bot_manifests_bot_id_version_index" ON "bot_manifests" ("bot_id","version");--> statement-breakpoint
CREATE INDEX "delegated_tokens_expires_at_index" ON "delegated_tokens" ("expires_at");--> statement-breakpoint
CREATE INDEX "idempotency_keys_created_at_index" ON "idempotency_keys" ("created_at");--> statement-breakpoint
CREATE INDEX "run_steps_run_id_position_index" ON "run_steps" ("run_id","position");--> statement-breakpoint
CREATE INDEX "runs_bot_id_status_index" ON "runs" ("bot_id","status");--> statement-breakpoint
CREATE INDEX "runs_channel_id_started_at_index" ON "runs" ("channel_id","started_at");--> statement-breakpoint
CREATE INDEX "runs_status_last_active_at_index" ON "runs" ("status","last_active_at");--> statement-breakpoint
CREATE INDEX "schedules_next_run_at_index" ON "schedules" ("next_run_at");--> statement-breakpoint
CREATE INDEX "call_bots_bot_id_index" ON "call_bots" ("bot_id");--> statement-breakpoint
CREATE INDEX "call_transcripts_call_id_started_at_index" ON "call_transcripts" ("call_id","started_at");--> statement-breakpoint
CREATE INDEX "call_transcripts_created_at_index" ON "call_transcripts" ("created_at");--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_users_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_bot_id_users_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "bot_blocks" ADD CONSTRAINT "bot_blocks_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "bot_blocks" ADD CONSTRAINT "bot_blocks_bot_id_bots_user_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("user_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "bot_calls" ADD CONSTRAINT "bot_calls_bot_id_users_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "bot_calls" ADD CONSTRAINT "bot_calls_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "bot_calls" ADD CONSTRAINT "bot_calls_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "bot_calls" ADD CONSTRAINT "bot_calls_run_id_runs_id_fkey" FOREIGN KEY ("run_id") REFERENCES "runs"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "bot_cursors" ADD CONSTRAINT "bot_cursors_bot_id_bots_user_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("user_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "bot_deliveries" ADD CONSTRAINT "bot_deliveries_actor_id_users_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "bot_deliveries" ADD CONSTRAINT "bot_deliveries_run_id_runs_id_fkey" FOREIGN KEY ("run_id") REFERENCES "runs"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "bot_manifests" ADD CONSTRAINT "bot_manifests_bot_id_bots_user_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("user_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "bot_manifests" ADD CONSTRAINT "bot_manifests_submitted_by_users_id_fkey" FOREIGN KEY ("submitted_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "bot_manifests" ADD CONSTRAINT "bot_manifests_reviewed_by_users_id_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "bot_usage" ADD CONSTRAINT "bot_usage_bot_id_bots_user_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("user_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "bots" ADD CONSTRAINT "bots_manifest_id_bot_manifests_id_fkey" FOREIGN KEY ("manifest_id") REFERENCES "bot_manifests"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "delegated_tokens" ADD CONSTRAINT "delegated_tokens_bot_id_users_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "delegated_tokens" ADD CONSTRAINT "delegated_tokens_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_actor_id_users_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "run_steps" ADD CONSTRAINT "run_steps_run_id_runs_id_fkey" FOREIGN KEY ("run_id") REFERENCES "runs"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_bot_id_users_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_channel_id_channels_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "channels"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_thread_id_messages_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "messages"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_requested_by_users_id_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_bot_id_bots_user_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("user_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "call_bots" ADD CONSTRAINT "call_bots_call_id_calls_id_fkey" FOREIGN KEY ("call_id") REFERENCES "calls"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "call_bots" ADD CONSTRAINT "call_bots_bot_id_users_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "call_bots" ADD CONSTRAINT "call_bots_invited_by_users_id_fkey" FOREIGN KEY ("invited_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "call_bots" ADD CONSTRAINT "call_bots_removed_by_users_id_fkey" FOREIGN KEY ("removed_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "call_transcripts" ADD CONSTRAINT "call_transcripts_call_id_calls_id_fkey" FOREIGN KEY ("call_id") REFERENCES "calls"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "call_transcripts" ADD CONSTRAINT "call_transcripts_bot_id_users_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "call_transcripts" ADD CONSTRAINT "call_transcripts_speaker_id_users_id_fkey" FOREIGN KEY ("speaker_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "ephemeral_messages" ADD CONSTRAINT "ephemeral_messages_call_id_bot_calls_id_fkey" FOREIGN KEY ("call_id") REFERENCES "bot_calls"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_call_id_bot_calls_id_fkey" FOREIGN KEY ("call_id") REFERENCES "bot_calls"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_run_id_runs_id_fkey" FOREIGN KEY ("run_id") REFERENCES "runs"("id") ON DELETE SET NULL;