-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_live_sessions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "presentation_id" TEXT NOT NULL,
    "presenter_id" TEXT NOT NULL,
    "session_code" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'WAITING',
    "current_question_index" INTEGER NOT NULL DEFAULT 0,
    "results_visible" BOOLEAN NOT NULL DEFAULT true,
    "reveal_after_vote" BOOLEAN NOT NULL DEFAULT false,
    "question_started_at" DATETIME,
    "question_closes_at" DATETIME,
    "question_closed" BOOLEAN NOT NULL DEFAULT false,
    "started_at" DATETIME,
    "ended_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "live_sessions_presentation_id_fkey" FOREIGN KEY ("presentation_id") REFERENCES "Presentation" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "live_sessions_presenter_id_fkey" FOREIGN KEY ("presenter_id") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_live_sessions" ("created_at", "current_question_index", "ended_at", "id", "presentation_id", "presenter_id", "results_visible", "reveal_after_vote", "session_code", "started_at", "status", "updated_at") SELECT "created_at", "current_question_index", "ended_at", "id", "presentation_id", "presenter_id", "results_visible", "reveal_after_vote", "session_code", "started_at", "status", "updated_at" FROM "live_sessions";
DROP TABLE "live_sessions";
ALTER TABLE "new_live_sessions" RENAME TO "live_sessions";
CREATE UNIQUE INDEX "live_sessions_session_code_key" ON "live_sessions"("session_code");
CREATE INDEX "live_sessions_presentation_id_idx" ON "live_sessions"("presentation_id");
CREATE INDEX "live_sessions_presenter_id_idx" ON "live_sessions"("presenter_id");
CREATE INDEX "live_sessions_session_code_idx" ON "live_sessions"("session_code");
CREATE INDEX "live_sessions_presentation_id_status_idx" ON "live_sessions"("presentation_id", "status");
CREATE TABLE "new_question_responses" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "session_id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "participant_id" TEXT NOT NULL,
    "response_type" TEXT NOT NULL,
    "response_data" TEXT NOT NULL,
    "is_answered" BOOLEAN NOT NULL DEFAULT false,
    "is_hidden" BOOLEAN NOT NULL DEFAULT false,
    "upvotes_count" INTEGER NOT NULL DEFAULT 0,
    "is_correct" BOOLEAN,
    "points_awarded" INTEGER NOT NULL DEFAULT 0,
    "response_time_ms" INTEGER,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "question_responses_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "live_sessions" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "question_responses_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "Question" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "question_responses_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "session_participants" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_question_responses" ("created_at", "id", "is_answered", "is_hidden", "participant_id", "question_id", "response_data", "response_type", "session_id", "updated_at", "upvotes_count") SELECT "created_at", "id", "is_answered", "is_hidden", "participant_id", "question_id", "response_data", "response_type", "session_id", "updated_at", "upvotes_count" FROM "question_responses";
DROP TABLE "question_responses";
ALTER TABLE "new_question_responses" RENAME TO "question_responses";
CREATE INDEX "question_responses_session_id_question_id_idx" ON "question_responses"("session_id", "question_id");
CREATE INDEX "question_responses_session_id_question_id_participant_id_idx" ON "question_responses"("session_id", "question_id", "participant_id");
CREATE INDEX "question_responses_session_id_question_id_upvotes_count_idx" ON "question_responses"("session_id", "question_id", "upvotes_count");
CREATE INDEX "question_responses_participant_id_idx" ON "question_responses"("participant_id");
CREATE TABLE "new_session_participants" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "session_id" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "participant_token_hash" TEXT NOT NULL,
    "total_score" INTEGER NOT NULL DEFAULT 0,
    "joined_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "session_participants_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "live_sessions" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_session_participants" ("display_name", "id", "joined_at", "last_seen_at", "participant_token_hash", "session_id") SELECT "display_name", "id", "joined_at", "last_seen_at", "participant_token_hash", "session_id" FROM "session_participants";
DROP TABLE "session_participants";
ALTER TABLE "new_session_participants" RENAME TO "session_participants";
CREATE UNIQUE INDEX "session_participants_participant_token_hash_key" ON "session_participants"("participant_token_hash");
CREATE INDEX "session_participants_session_id_idx" ON "session_participants"("session_id");
CREATE INDEX "session_participants_participant_token_hash_idx" ON "session_participants"("participant_token_hash");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
