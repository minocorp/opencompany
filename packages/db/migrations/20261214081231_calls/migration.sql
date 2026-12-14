CREATE TYPE "join_request_status" AS ENUM('pending', 'admitted', 'denied');--> statement-breakpoint
ALTER TYPE "user_kind" ADD VALUE 'guest';--> statement-breakpoint
ALTER TYPE "channel_kind" ADD VALUE 'call';--> statement-breakpoint
CREATE TABLE "call_join_requests" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"link_id" uuid NOT NULL,
	"call_id" uuid,
	"user_id" uuid NOT NULL,
	"status" "join_request_status" DEFAULT 'pending'::"join_request_status" NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "call_links" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"workspace_id" uuid NOT NULL,
	"code" text NOT NULL UNIQUE,
	"title" text NOT NULL,
	"guests_allowed" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "call_participants" (
	"call_id" uuid,
	"user_id" uuid,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone,
	CONSTRAINT "call_participants_pkey" PRIMARY KEY("call_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "calls" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"workspace_id" uuid NOT NULL,
	"channel_id" uuid,
	"link_id" uuid,
	"chat_channel_id" uuid NOT NULL,
	"card_message_id" uuid,
	"started_by" uuid,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "calls_place_check" CHECK (("channel_id" is null) <> ("link_id" is null))
);
--> statement-breakpoint
CREATE INDEX "call_join_requests_link_id_status_index" ON "call_join_requests" ("link_id","status");--> statement-breakpoint
CREATE INDEX "call_join_requests_user_id_index" ON "call_join_requests" ("user_id");--> statement-breakpoint
CREATE INDEX "call_links_workspace_id_index" ON "call_links" ("workspace_id");--> statement-breakpoint
CREATE INDEX "call_participants_user_id_index" ON "call_participants" ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "calls_active_channel_index" ON "calls" ("channel_id") WHERE "ended_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "calls_active_link_index" ON "calls" ("link_id") WHERE "ended_at" is null;--> statement-breakpoint
CREATE INDEX "calls_card_message_id_index" ON "calls" ("card_message_id");--> statement-breakpoint
CREATE INDEX "calls_workspace_id_ended_at_index" ON "calls" ("workspace_id","ended_at");--> statement-breakpoint
ALTER TABLE "call_join_requests" ADD CONSTRAINT "call_join_requests_link_id_call_links_id_fkey" FOREIGN KEY ("link_id") REFERENCES "call_links"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "call_join_requests" ADD CONSTRAINT "call_join_requests_call_id_calls_id_fkey" FOREIGN KEY ("call_id") REFERENCES "calls"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "call_join_requests" ADD CONSTRAINT "call_join_requests_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "call_join_requests" ADD CONSTRAINT "call_join_requests_decided_by_users_id_fkey" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "call_links" ADD CONSTRAINT "call_links_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "call_links" ADD CONSTRAINT "call_links_created_by_users_id_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "call_participants" ADD CONSTRAINT "call_participants_call_id_calls_id_fkey" FOREIGN KEY ("call_id") REFERENCES "calls"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "call_participants" ADD CONSTRAINT "call_participants_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_channel_id_channels_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "channels"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_link_id_call_links_id_fkey" FOREIGN KEY ("link_id") REFERENCES "call_links"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_chat_channel_id_channels_id_fkey" FOREIGN KEY ("chat_channel_id") REFERENCES "channels"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_card_message_id_messages_id_fkey" FOREIGN KEY ("card_message_id") REFERENCES "messages"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_started_by_users_id_fkey" FOREIGN KEY ("started_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_credentials_check", ADD CONSTRAINT "users_credentials_check" CHECK (("kind" = 'human' and "email" is not null) or ("kind" <> 'human' and "email" is null and "password_hash" is null));