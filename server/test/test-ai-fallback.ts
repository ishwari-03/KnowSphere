import assert from 'assert';
import { AiProvider } from '../src/modules/ai/ai.types';
import {
  AiProviderError,
  AiService,
  GeminiProvider,
  OpenAiProvider,
} from '../src/modules/ai/ai.service';
import { env } from '../src/config/env';

class TestProvider implements AiProvider {
  readonly embeddingSpaceId: string;

  constructor(
    public readonly name: 'gemini' | 'openai',
    private readonly shouldFail: boolean,
    private readonly failure?: AiProviderError
  ) {
    this.embeddingSpaceId = `${name}:test-model:dim${env.VECTOR_DIMENSION}`;
  }

  async generateEmbedding(): Promise<number[]> {
    if (this.shouldFail) throw this.failure || new Error('test provider failure');
    return new Array(env.VECTOR_DIMENSION).fill(0.25);
  }

  async generateAnswer(): Promise<{ answer: string; hasSufficientEvidence: boolean }> {
    if (this.shouldFail) throw new Error('test provider failure');
    return { answer: 'Grounded test answer.', hasSufficientEvidence: true };
  }
}

async function run(): Promise<void> {
  const service = new AiService([
    new TestProvider(
      'gemini',
      true,
      new AiProviderError('gemini', 'rate_limit', true, 429, 'rate_limit_exceeded')
    ),
    new TestProvider('openai', false),
  ]);
  const embedding = await service.generateEmbeddingWithProvider('test content', 'query');
  assert.equal(embedding.embedding.length, 768);
  assert.equal(embedding.provider, 'openai');
  assert.equal(embedding.embeddingSpaceId, 'openai:test-model:dim768');

  const answer = await service.generateAnswer('test question', []);
  assert.deepStrictEqual(answer, {
    answer: 'Grounded test answer.',
    hasSufficientEvidence: true,
    provider: 'openai',
  });

  await assert.rejects(
    () => new AiService([]).generateEmbeddingWithProvider('test content'),
    (error: unknown) =>
      error instanceof Error &&
      'statusCode' in error &&
      error.statusCode === 503
  );

  let openAiCalled = false;
  const unusedFallback = new TestProvider('openai', false);
  const unusedFallbackGenerate = unusedFallback.generateEmbedding.bind(unusedFallback);
  unusedFallback.generateEmbedding = async () => {
    openAiCalled = true;
    return unusedFallbackGenerate();
  };
  const invalidModelService = new AiService([
    new TestProvider(
      'gemini',
      true,
      new AiProviderError('gemini', 'provider', false, 404, 'NOT_FOUND')
    ),
    unusedFallback,
  ]);
  await assert.rejects(() => invalidModelService.generateEmbeddingWithProvider('test content'));
  assert.equal(openAiCalled, false, 'Non-retryable Gemini configuration errors must not use fallback.');

  const originalFetch = globalThis.fetch;
  try {
    let geminiRequest: Record<string, any> | undefined;
    globalThis.fetch = async (_input, init) => {
      geminiRequest = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({
        embedding: { values: new Array(768).fill(0.125) },
      }), { status: 200 });
    };

    const gemini = new GeminiProvider('unit-test-key');
    const docVector = await gemini.generateEmbedding('sample document', 'document');
    assert.equal(docVector.length, 768);
    assert.equal(geminiRequest?.output_dimensionality, 768);
    assert.equal(geminiRequest?.taskType, 'RETRIEVAL_DOCUMENT');

    const queryVector = await gemini.generateEmbedding('sample query', 'query');
    assert.equal(queryVector.length, 768);
    assert.equal(geminiRequest?.output_dimensionality, 768);
    assert.equal(geminiRequest?.taskType, 'RETRIEVAL_QUERY');

    globalThis.fetch = async () => new Response(JSON.stringify({
      error: {
        code: 'insufficient_quota',
        type: 'insufficient_quota',
        message: 'You exceeded your API quota.',
      },
    }), { status: 429 });
    const openAi = new OpenAiProvider('unit-test-key');
    await assert.rejects(
      () => openAi.generateEmbedding('sample query', 'query'),
      (error: unknown) =>
        error instanceof AiProviderError &&
        error.status === 429 &&
        error.category === 'quota' &&
        error.code === 'insufficient_quota'
    );

    globalThis.fetch = async () => new Response(JSON.stringify({
      error: {
        code: 'rate_limit_exceeded',
        type: 'rate_limit_error',
        message: 'Rate limit reached.',
      },
    }), { status: 429 });
    await assert.rejects(
      () => openAi.generateEmbedding('sample query', 'query'),
      (error: unknown) =>
        error instanceof AiProviderError &&
        error.status === 429 &&
        error.category === 'rate_limit' &&
        error.retryable
    );

    globalThis.fetch = async () => new Response(JSON.stringify({
      error: { message: 'Request could not be completed.' },
    }), { status: 429 });
    await assert.rejects(
      () => openAi.generateEmbedding('sample query', 'query'),
      (error: unknown) =>
        error instanceof AiProviderError &&
        error.status === 429 &&
        error.category === 'provider' &&
        error.retryable
    );

    globalThis.fetch = async () => new Response(JSON.stringify({
      embedding: { values: [0.1, Number.NaN] },
    }), { status: 200 });
    await assert.rejects(
      () => gemini.generateEmbedding('invalid vector', 'query'),
      (error: unknown) => error instanceof AiProviderError && error.code === 'invalid_embedding'
    );
  } finally {
    globalThis.fetch = originalFetch;
  }

  console.log('AI fallback tests passed.');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
