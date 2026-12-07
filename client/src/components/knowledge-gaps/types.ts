export type KnowledgeGapStatus =
  | 'NEW'
  | 'UNDER_REVIEW'
  | 'DOCUMENTATION_REQUIRED'
  | 'RESOLVED'
  | 'DISMISSED';

export type QuestionStatus = 'UNANSWERED' | 'UNDER_REVIEW' | 'RESOLVED';

export interface UnansweredQuestionItem {
  id: string;
  question: string;
  answer?: string | null;
  confidence?: string | null;
  status: QuestionStatus;
  createdAt: string;
  user?: {
    id: string;
    name: string;
    email: string;
  };
  department?: {
    id: string;
    name: string;
  } | null;
  knowledgeGap?: {
    id: string;
    title: string;
    status: KnowledgeGapStatus;
    resolvedAt?: string | null;
  } | null;
}

export interface KnowledgeGapItem {
  id: string;
  title: string;
  description?: string | null;
  status: KnowledgeGapStatus;
  occurrences: number;
  distinctUsersCount: number;
  notes?: string | null;
  departmentId?: string | null;
  department?: {
    id: string;
    name: string;
  } | null;
  resolvedAt?: string | null;
  resolvedById?: string | null;
  resolvedBy?: {
    id: string;
    name: string;
    email: string;
  } | null;
  firstSeenAt: string;
  lastSeenAt: string;
  createdAt: string;
  updatedAt: string;
  _count?: {
    questions: number;
  };
  questions?: UnansweredQuestionItem[];
}

export interface KnowledgeGapsResponse {
  gaps: KnowledgeGapItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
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
  recentGaps: KnowledgeGapItem[];
  trends: Array<{
    date: string;
    count: number;
  }>;
}
