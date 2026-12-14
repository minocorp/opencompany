CREATE TABLE "bot_commands" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"bot_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"options" jsonb DEFAULT '[]' NOT NULL,
	"position" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bot_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"bot_id" uuid NOT NULL,
	"payload" jsonb NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "command_invocations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"bot_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"channel_id" uuid NOT NULL,
	"thread_id" uuid,
	"name" text NOT NULL,
	"arguments" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ephemeral_messages" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"channel_id" uuid NOT NULL,
	"thread_id" uuid,
	"recipient_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"invocation_id" uuid,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "webhooks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"channel_id" uuid NOT NULL,
	"name" text NOT NULL,
	"avatar" jsonb,
	"token_hash" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "bots" ADD COLUMN "event_url" text;--> statement-breakpoint
ALTER TABLE "bots" ADD COLUMN "event_secret" text;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "webhook_id" uuid;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "webhook_sender" jsonb;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "invocation_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "bot_commands_bot_id_name_index" ON "bot_commands" ("bot_id","name");--> statement-breakpoint
CREATE INDEX "bot_deliveries_next_attempt_at_index" ON "bot_deliveries" ("next_attempt_at");--> statement-breakpoint
CREATE INDEX "command_invocations_bot_id_id_index" ON "command_invocations" ("bot_id","id");--> statement-breakpoint
CREATE INDEX "ephemeral_messages_recipient_id_channel_id_index" ON "ephemeral_messages" ("recipient_id","channel_id");--> statement-breakpoint
CREATE INDEX "webhooks_channel_id_index" ON "webhooks" ("channel_id");--> statement-breakpoint
ALTER TABLE "bot_commands" ADD CONSTRAINT "bot_commands_bot_id_bots_user_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("user_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "bot_deliveries" ADD CONSTRAINT "bot_deliveries_bot_id_bots_user_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("user_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "command_invocations" ADD CONSTRAINT "command_invocations_bot_id_users_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "command_invocations" ADD CONSTRAINT "command_invocations_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "command_invocations" ADD CONSTRAINT "command_invocations_channel_id_channels_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "channels"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "command_invocations" ADD CONSTRAINT "command_invocations_thread_id_messages_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "messages"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ephemeral_messages" ADD CONSTRAINT "ephemeral_messages_channel_id_channels_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "channels"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ephemeral_messages" ADD CONSTRAINT "ephemeral_messages_thread_id_messages_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "messages"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ephemeral_messages" ADD CONSTRAINT "ephemeral_messages_recipient_id_users_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ephemeral_messages" ADD CONSTRAINT "ephemeral_messages_author_id_users_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ephemeral_messages" ADD CONSTRAINT "ephemeral_messages_invocation_id_command_invocations_id_fkey" FOREIGN KEY ("invocation_id") REFERENCES "command_invocations"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_webhook_id_webhooks_id_fkey" FOREIGN KEY ("webhook_id") REFERENCES "webhooks"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_invocation_id_command_invocations_id_fkey" FOREIGN KEY ("invocation_id") REFERENCES "command_invocations"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "webhooks" ADD CONSTRAINT "webhooks_channel_id_channels_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "channels"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "webhooks" ADD CONSTRAINT "webhooks_created_by_users_id_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL;