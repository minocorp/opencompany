ALTER TABLE "channel_members" ADD COLUMN "last_read_message_id" uuid;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "recipient_id" uuid;--> statement-breakpoint
CREATE INDEX "events_recipient_id_index" ON "events" ("recipient_id");--> statement-breakpoint
ALTER TABLE "channel_members" ADD CONSTRAINT "channel_members_last_read_message_id_messages_id_fkey" FOREIGN KEY ("last_read_message_id") REFERENCES "messages"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_recipient_id_users_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE CASCADE;