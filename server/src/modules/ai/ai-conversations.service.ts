import { Prisma } from '@prisma/client';
import { db } from '../../config/db';
import { AuthUser } from '../../middleware/auth.middleware';
import { AppError } from '../../middleware/error.middleware';
import { RagAnswerResult } from './ai.types';

export interface SaveChatTurnOptions {
  conversationId?: string;
  departmentId?: string | null;
  question: string;
  result: RagAnswerResult;
  unansweredQuestionId?: string;
}

export class AiConversationsService {
  async assertConversationAccess(authUser: AuthUser, conversationId?: string): Promise<void> {
    if (!conversationId) return;

    const conversation = await db.aiConversation.findFirst({
      where: {
        id: conversationId,
        userId: authUser.userId,
        organizationId: authUser.organizationId,
      },
      select: { id: true },
    });

    if (!conversation) throw new AppError('Conversation not found.', 404);
  }

  async saveTurn(authUser: AuthUser, options: SaveChatTurnOptions): Promise<string> {
    await this.assertConversationAccess(authUser, options.conversationId);

    const turnData = {
      departmentId: options.departmentId || null,
      question: options.question,
      answer: options.result.answer,
      confidence: options.result.confidence,
      hasSufficientEvidence: options.result.hasSufficientEvidence,
      provider: options.result.provider,
      sources: JSON.parse(JSON.stringify(options.result.sources)) as Prisma.InputJsonValue,
      unansweredQuestionId: options.unansweredQuestionId || null,
    };

    const conversationId = options.conversationId;
    if (!conversationId) {
      const conversation = await db.aiConversation.create({
        data: {
          userId: authUser.userId,
          organizationId: authUser.organizationId,
          turns: { create: turnData },
        },
        select: { id: true },
      });
      return conversation.id;
    }

    await db.$transaction(async (transaction) => {
      await transaction.aiChatTurn.create({
        data: {
          ...turnData,
          conversationId,
        },
      });
      await transaction.aiConversation.update({
        where: { id: conversationId },
        data: { updatedAt: new Date() },
      });
    });

    return conversationId;
  }

  async listConversations(authUser: AuthUser) {
    const conversations = await db.aiConversation.findMany({
      where: {
        userId: authUser.userId,
        organizationId: authUser.organizationId,
      },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      include: {
        _count: { select: { turns: true } },
        turns: {
          orderBy: { createdAt: 'asc' },
          take: 1,
          select: { question: true },
        },
      },
    });

    return conversations.map((conversation) => ({
      id: conversation.id,
      title: conversation.turns[0]?.question || 'New conversation',
      updatedAt: conversation.updatedAt,
      turnCount: conversation._count.turns,
    }));
  }

  async getConversation(authUser: AuthUser, conversationId: string) {
    const conversation = await db.aiConversation.findFirst({
      where: {
        id: conversationId,
        userId: authUser.userId,
        organizationId: authUser.organizationId,
      },
      include: { turns: { orderBy: { createdAt: 'asc' } } },
    });

    if (!conversation) throw new AppError('Conversation not found.', 404);
    return conversation;
  }
}

export const aiConversationsService = new AiConversationsService();
