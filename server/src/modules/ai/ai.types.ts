export interface EmbeddingResult {
  embedding: number[];
  dimension: number;
}

export interface GroundedSourceReference {
  documentId: string;
  documentTitle: string;
  category?: string;
  pageNumber?: number | null;
  chunkIndex: number;
  similarity: number;
  excerpt: string;
}

export interface RagAnswerResult {
  answer: string;
  hasSufficientEvidence: boolean;
  sources: GroundedSourceReference[];
  confidence: 'HIGH' | 'MEDIUM' | 'LOW' | 'INSUFFICIENT';
  provider: 'gemini' | 'openai' | 'local-fallback';
}

export interface AiProvider {
  name: string;
  generateEmbedding(text: string): Promise<number[]>;
  generateAnswer(question: string, contextPassages: GroundedSourceReference[]): Promise<{
    answer: string;
    hasSufficientEvidence: boolean;
  }>;
}
