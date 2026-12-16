CREATE TABLE "bot_connections" (
	"id" uuid PRIMARY KEY,
	"bot_id" uuid NOT NULL,
	"types" text[],
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "bot_connections_bot_id_index" ON "bot_connections" ("bot_id");--> statement-breakpoint
CREATE INDEX "bot_deliveries_status_created_at_index" ON "bot_deliveries" ("status","created_at");--> statement-breakpoint
CREATE INDEX "ephemeral_messages_created_at_index" ON "ephemeral_messages" ("created_at");--> statement-breakpoint
CREATE INDEX "messages_author_id_index" ON "messages" ("author_id");--> statement-breakpoint
CREATE INDEX "messages_streaming_index" ON "messages" ("streamed_at") WHERE "streaming";--> statement-breakpoint
CREATE INDEX "events_channel_id_index" ON "events" ("channel_id");--> statement-breakpoint
CREATE INDEX "events_created_at_index" ON "events" ("created_at");--> statement-breakpoint
CREATE INDEX "sessions_expires_at_index" ON "sessions" ("expires_at");--> statement-breakpoint
ALTER TABLE "bot_connections" ADD CONSTRAINT "bot_connections_bot_id_bots_user_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("user_id") ON DELETE CASCADE;