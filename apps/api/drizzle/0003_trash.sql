ALTER TABLE "bookmarks" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "bookmarks_user_id_deleted_at_index" ON "bookmarks" USING btree ("user_id","deleted_at");