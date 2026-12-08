-- CreateTable
CREATE TABLE "question_responses" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "session_id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "participant_id" TEXT NOT NULL,
    "response_type" TEXT NOT NULL,
    "response_data" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "question_responses_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "live_sessions" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "question_responses_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "Question" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "question_responses_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "session_participants" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "response_options" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "response_id" TEXT NOT NULL,
    "option_id" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "response_options_response_id_fkey" FOREIGN KEY ("response_id") REFERENCES "question_responses" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "response_options_option_id_fkey" FOREIGN KEY ("option_id") REFERENCES "Option" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "question_responses_session_id_question_id_idx" ON "question_responses"("session_id", "question_id");

-- CreateIndex
CREATE INDEX "question_responses_session_id_question_id_participant_id_idx" ON "question_responses"("session_id", "question_id", "participant_id");

-- CreateIndex
CREATE INDEX "question_responses_participant_id_idx" ON "question_responses"("participant_id");

-- CreateIndex
CREATE INDEX "response_options_option_id_idx" ON "response_options"("option_id");

-- CreateIndex
CREATE UNIQUE INDEX "response_options_response_id_option_id_key" ON "response_options"("response_id", "option_id");
