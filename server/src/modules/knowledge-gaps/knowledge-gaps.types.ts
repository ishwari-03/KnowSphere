import { KnowledgeGapStatus, QuestionStatus } from '@prisma/client';

export { KnowledgeGapStatus, QuestionStatus };

export interface RecordQuestionInput {
  userId: string;
  organizationId: string;
  departmentId?: string | null;
  question: string;
  answer?: string;
  confidence?: string;
}

export interface KnowledgeGapFilter {
  departmentId?: string;
  status?: KnowledgeGapStatus;
  search?: string;
  page?: number;
  limit?: number;
  sortBy?: 'lastSeenAt' | 'occurrences' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
}

export interface UpdateKnowledgeGapInput {
  status?: KnowledgeGapStatus;
  title?: string;
  notes?: string;
  departmentId?: string | null;
}

export interface KnowledgeGapAnalytics {
  totalGaps: number;
  newGaps: number;
  underReviewGaps: number;
  docRequiredGaps: number;
  resolvedGaps: number;
  dismissedGaps: number;
  totalUnansweredQuestions: number;
  topAffectedDepartments: Array<{
    departmentId: string | null;
    departmentName: string;
    gapCount: number;
    questionCount: number;
  }>;
  recentGaps: any[];
  trends: Array<{
    date: string;
    count: number;
  }>;
}
