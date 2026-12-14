CREATE TABLE "presences" (
	"instance_id" uuid,
	"workspace_id" uuid,
	"user_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "presences_pkey" PRIMARY KEY("instance_id","workspace_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "channel_members" ADD COLUMN "muted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "avatar" jsonb;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "status_emoji" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "status_text" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "status_expires_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "presences_workspace_id_index" ON "presences" ("workspace_id");--> statement-breakpoint
CREATE INDEX "presences_expires_at_index" ON "presences" ("expires_at");--> statement-breakpoint
ALTER TABLE "presences" ADD CONSTRAINT "presences_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "presences" ADD CONSTRAINT "presences_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;