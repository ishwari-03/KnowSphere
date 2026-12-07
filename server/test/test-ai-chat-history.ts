import assert from 'assert';
import { db } from '../src/config/db';
import { AuthUser } from '../src/middleware/auth.middleware';
import { aiConversationsService } from '../src/modules/ai/ai-conversations.service';

async function runTests() {
  let conversationId: string | undefined;

  try {
    const owner = await db.user.findFirst();
    assert(owner, 'A seeded user must exist');
    const otherUser = await db.user.findFirst({
      where: { organizationId: owner.organizationId, id: { not: owner.id } },
    });
    assert(otherUser, 'A second user in the same organization must exist to test history privacy');

    const ownerAuth: AuthUser = {
      userId: owner.id,
      organizationId: owner.organizationId,
      role: 'EMPLOYEE',
      isPrimaryAdmin: false,
      departmentId: null,
      departmentMemberships: [],
    };
    const otherAuth: AuthUser = {
      ...ownerAuth,
      userId: otherUser.id,
    };

    const answer = {
      answer: 'The available documents do not answer this question.',
      hasSufficientEvidence: false,
      confidence: 'INSUFFICIENT' as const,
      provider: 'gemini' as const,
      sources: [],
    };

    conversationId = await aiConversationsService.saveTurn(ownerAuth, {
      question: `TEST_CHAT_${Date.now()} What is the retention policy?`,
      result: answer,
    });

    const saved = await aiConversationsService.getConversation(ownerAuth, conversationId);
    assert.equal(saved.turns.length, 1);
    assert.equal(saved.turns[0].answer, answer.answer);
    assert.equal(saved.turns[0].hasSufficientEvidence, false);
    assert.deepEqual(saved.turns[0].sources, []);

    const listed = await aiConversationsService.listConversations(ownerAuth);
    assert(listed.some((conversation) => conversation.id === conversationId));

    await assert.rejects(
      () => aiConversationsService.getConversation(otherAuth, conversationId!),
      (error: any) => error.statusCode === 404,
      'A different user must not be able to read this conversation'
    );
  } finally {
    if (conversationId) {
      await db.aiConversation.delete({ where: { id: conversationId } });
    }
    await db.$disconnect();
  }
}

runTests().catch((error) => {
  console.error('AI chat history test failed:', error);
  process.exit(1);
});
