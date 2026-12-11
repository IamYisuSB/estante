ALTER TABLE "bookmarks" ADD COLUMN "last_visited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bookmarks" ADD COLUMN "visit_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "bookmarks_user_id_last_visited_at_index" ON "bookmarks" USING btree ("user_id","last_visited_at");