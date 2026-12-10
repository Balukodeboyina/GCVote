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
    "leaderboard_visible" BOOLEAN NOT NULL DEFAULT true,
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
INSERT INTO "new_live_sessions" ("created_at", "current_question_index", "ended_at", "id", "presentation_id", "presenter_id", "question_closed", "question_closes_at", "question_started_at", "results_visible", "reveal_after_vote", "session_code", "started_at", "status", "updated_at") SELECT "created_at", "current_question_index", "ended_at", "id", "presentation_id", "presenter_id", "question_closed", "question_closes_at", "question_started_at", "results_visible", "reveal_after_vote", "session_code", "started_at", "status", "updated_at" FROM "live_sessions";
DROP TABLE "live_sessions";
ALTER TABLE "new_live_sessions" RENAME TO "live_sessions";
CREATE UNIQUE INDEX "live_sessions_session_code_key" ON "live_sessions"("session_code");
CREATE INDEX "live_sessions_presentation_id_idx" ON "live_sessions"("presentation_id");
CREATE INDEX "live_sessions_presenter_id_idx" ON "live_sessions"("presenter_id");
CREATE INDEX "live_sessions_session_code_idx" ON "live_sessions"("session_code");
CREATE INDEX "live_sessions_presentation_id_status_idx" ON "live_sessions"("presentation_id", "status");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
