CREATE TABLE "desktop_sign_ins" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"user_id" uuid NOT NULL,
	"code_hash" text NOT NULL UNIQUE,
	"challenge" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "desktop_connections" (
	"id" uuid PRIMARY KEY,
	"instance_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"away" boolean DEFAULT false NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "desktop_sign_ins_user_id_index" ON "desktop_sign_ins" ("user_id");--> statement-breakpoint
CREATE INDEX "desktop_connections_user_id_index" ON "desktop_connections" ("user_id");--> statement-breakpoint
CREATE INDEX "desktop_connections_instance_id_index" ON "desktop_connections" ("instance_id");--> statement-breakpoint
CREATE INDEX "desktop_connections_expires_at_index" ON "desktop_connections" ("expires_at");--> statement-breakpoint
ALTER TABLE "desktop_sign_ins" ADD CONSTRAINT "desktop_sign_ins_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "desktop_connections" ADD CONSTRAINT "desktop_connections_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;