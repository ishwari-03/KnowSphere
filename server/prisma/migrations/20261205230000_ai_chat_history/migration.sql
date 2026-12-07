CREATE TABLE "ai_conversations" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ai_conversations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ai_conversations_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ai_conversations_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ai_conversations_userId_updatedAt_idx"
  ON "ai_conversations"("userId", "updatedAt");
CREATE INDEX "ai_conversations_organizationId_idx"
  ON "ai_conversations"("organizationId");

CREATE TABLE "ai_chat_turns" (
  "id" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "departmentId" TEXT,
  "question" TEXT NOT NULL,
  "answer" TEXT NOT NULL,
  "confidence" TEXT NOT NULL,
  "hasSufficientEvidence" BOOLEAN NOT NULL,
  "provider" TEXT NOT NULL,
  "sources" JSONB NOT NULL,
  "unansweredQuestionId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_chat_turns_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ai_chat_turns_conversationId_fkey"
    FOREIGN KEY ("conversationId") REFERENCES "ai_conversations"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ai_chat_turns_departmentId_fkey"
    FOREIGN KEY ("departmentId") REFERENCES "departments"("id")
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "ai_chat_turns_unansweredQuestionId_fkey"
    FOREIGN KEY ("unansweredQuestionId") REFERENCES "unanswered_questions"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "ai_chat_turns_conversationId_createdAt_idx"
  ON "ai_chat_turns"("conversationId", "createdAt");
CREATE INDEX "ai_chat_turns_departmentId_idx"
  ON "ai_chat_turns"("departmentId");
CREATE INDEX "ai_chat_turns_unansweredQuestionId_idx"
  ON "ai_chat_turns"("unansweredQuestionId");
