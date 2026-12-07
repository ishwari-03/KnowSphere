import assert from 'assert';
import { db } from '../src/config/db';
import { aiService } from '../src/modules/ai/ai.service';
import { knowledgeGapsService } from '../src/modules/knowledge-gaps/knowledge-gaps.service';
import { KnowledgeGapStatus, QuestionStatus } from '../src/modules/knowledge-gaps/knowledge-gaps.types';
import { AuthUser } from '../src/middleware/auth.middleware';

async function runTests() {
  console.log('🧪 Starting Knowledge Gap Detection & Management Tests...\n');

  // Retrieve test users and departments from seed
  const org = await db.organization.findFirst();
  assert(org, 'Organization must exist');

  const admin = await db.user.findFirst({ where: { role: 'ADMIN', organizationId: org.id } });
  assert(admin, 'Admin user must exist');

  const hrManager = await db.user.findFirst({
    where: { role: 'MANAGER', email: { contains: 'hr' }, organizationId: org.id },
    include: { department: true },
  });
  assert(hrManager && hrManager.departmentId, 'HR Manager must exist');

  const engManager = await db.user.findFirst({
    where: { role: 'MANAGER', email: { contains: 'eng' }, organizationId: org.id },
    include: { department: true },
  });
  assert(engManager && engManager.departmentId, 'Engineering Manager must exist');

  const hrEmp = await db.user.findFirst({
    where: { role: 'EMPLOYEE', email: { contains: 'hr' }, organizationId: org.id },
  });
  assert(hrEmp, 'HR Employee must exist');

  const engEmp = await db.user.findFirst({
    where: { role: 'EMPLOYEE', email: { contains: 'eng' }, organizationId: org.id },
  });
  assert(engEmp, 'Engineering Employee must exist');

  const adminAuth: AuthUser = {
    userId: admin.id,
    organizationId: org.id,
    role: 'ADMIN',
    departmentId: null,
  };

  const hrManagerAuth: AuthUser = {
    userId: hrManager.id,
    organizationId: org.id,
    role: 'MANAGER',
    departmentId: hrManager.departmentId,
  };

  const engManagerAuth: AuthUser = {
    userId: engManager.id,
    organizationId: org.id,
    role: 'MANAGER',
    departmentId: engManager.departmentId,
  };

  const hrEmpAuth: AuthUser = {
    userId: hrEmp.id,
    organizationId: org.id,
    role: 'EMPLOYEE',
    departmentId: hrEmp.departmentId,
  };

  // Clean up any test gaps created during previous test runs
  await db.unansweredQuestion.deleteMany({
    where: { question: { contains: 'TEST_KG_' } },
  });
  await db.knowledgeGap.deleteMany({
    where: { title: { contains: 'TEST_KG_' } },
  });

  console.log('1. Testing Unanswered Question Recording & Gap Creation...');
  const q1 = await knowledgeGapsService.recordUnansweredQuestion({
    userId: hrEmp.id,
    organizationId: org.id,
    departmentId: hrManager.departmentId,
    question: 'TEST_KG_ Does our company provide relocation assistance?',
    answer: 'I could not find any authorized documents in your organization containing information to answer this question.',
    confidence: 'INSUFFICIENT',
  });

  assert(q1, 'Unanswered question should be recorded');
  assert(q1.knowledgeGapId, 'Question should be linked to a KnowledgeGap');

  const gap1 = await db.knowledgeGap.findUnique({
    where: { id: q1.knowledgeGapId! },
  });
  assert(gap1, 'KnowledgeGap record should exist');
  assert.equal(gap1.occurrences, 1);
  assert.equal(gap1.distinctUsersCount, 1);
  assert.equal(gap1.status, KnowledgeGapStatus.NEW);
  console.log('   ✓ Gap created successfully with occurrences=1, distinctUsers=1');

  console.log('2. Testing De-duplication of Rapid Identical Question...');
  const duplicate = await knowledgeGapsService.recordUnansweredQuestion({
    userId: hrEmp.id,
    organizationId: org.id,
    departmentId: hrManager.departmentId,
    question: 'TEST_KG_ Does our company provide relocation assistance?',
    answer: 'I could not find any authorized documents...',
    confidence: 'INSUFFICIENT',
  });
  assert.equal(duplicate?.id, q1.id, 'Duplicate query from same user within 15 min must be de-duplicated');

  const gapAfterDup = await db.knowledgeGap.findUnique({ where: { id: gap1.id } });
  assert.equal(gapAfterDup?.occurrences, 1, 'Occurrences should not increment on de-duplicated question');
  console.log('   ✓ Rapid duplicate correctly de-duplicated without inflating occurrences');

  console.log('3. Testing Semantic Grouping of Similar Questions...');
  // Second user asks semantically similar question
  const q2 = await knowledgeGapsService.recordUnansweredQuestion({
    userId: engEmp.id,
    organizationId: org.id,
    departmentId: hrManager.departmentId,
    question: 'TEST_KG_ Does our company provide relocation assistance?',
    answer: 'I could not find any authorized documents...',
    confidence: 'INSUFFICIENT',
  });

  assert(q2, 'Second question should be recorded');
  assert.equal(q2.knowledgeGapId, gap1.id, 'Similar question must be grouped into existing KnowledgeGap');

  const gapAfterSimilar = await db.knowledgeGap.findUnique({ where: { id: gap1.id } });
  assert.equal(gapAfterSimilar?.occurrences, 2, 'Occurrences should increment to 2');
  assert.equal(gapAfterSimilar?.distinctUsersCount, 2, 'Distinct users count should increment to 2');
  console.log('   ✓ Similar question grouped into existing topic with occurrences=2, distinctUsers=2');

  console.log('4. Testing Manager Visibility of Organization-Wide Gaps...');
  const orgWideQuestion = await knowledgeGapsService.recordUnansweredQuestion({
    userId: hrEmp.id,
    organizationId: org.id,
    departmentId: null,
    question: `TEST_KG_ORG_WIDE_${Date.now()} What is the organization-wide remote work allowance?`,
    answer: 'I could not find any authorized documents...',
    confidence: 'INSUFFICIENT',
  });
  assert(orgWideQuestion?.knowledgeGapId, 'Organization-wide unanswered question should create a gap');
  const hrManagerGaps = await knowledgeGapsService.getKnowledgeGaps(hrManagerAuth, {
    departmentId: hrManager.departmentId!,
    search: 'TEST_KG_ORG_WIDE_',
  });
  assert(
    hrManagerGaps.gaps.some((gap) => gap.id === orgWideQuestion.knowledgeGapId),
    'Manager list filtered to their department should include organization-wide gaps counted by analytics'
  );
  console.log('   ✓ Manager gap list includes organization-wide gaps shown in analytics');

  console.log('5. Testing Exact-Question Grouping When Embeddings Are Unavailable...');
  const generateEmbedding = aiService.generateEmbeddingWithProvider;
  aiService.generateEmbeddingWithProvider = async () => {
    throw new Error('Simulated embedding provider outage');
  };
  let qFallback;
  try {
    qFallback = await knowledgeGapsService.recordUnansweredQuestion({
      userId: admin.id,
      organizationId: org.id,
      departmentId: hrManager.departmentId,
      question: 'TEST_KG_ Does our company provide relocation assistance?',
      answer: 'I could not find any authorized documents...',
      confidence: 'INSUFFICIENT',
    });
  } finally {
    aiService.generateEmbeddingWithProvider = generateEmbedding;
  }
  assert(qFallback, 'Question must still be recorded when embedding generation fails');
  assert.equal(qFallback.knowledgeGapId, gap1.id, 'Exact repeated question should reuse its active gap');
  const gapAfterFallback = await db.knowledgeGap.findUnique({ where: { id: gap1.id } });
  assert.equal(gapAfterFallback?.occurrences, 3);
  assert.equal(gapAfterFallback?.distinctUsersCount, 3);
  console.log('   ✓ Exact repeat grouped correctly without embedding support');

  console.log('6. Testing Distinct Topic Creation for Materially Different Question...');
  const q3 = await knowledgeGapsService.recordUnansweredQuestion({
    userId: engEmp.id,
    organizationId: org.id,
    departmentId: engManager.departmentId,
    question: 'TEST_KG_ What is the company policy on continuous integration test timeouts?',
    answer: 'I could not find any authorized documents...',
    confidence: 'INSUFFICIENT',
  });

  assert(q3, 'Third question should be recorded');
  assert.notEqual(q3.knowledgeGapId, gap1.id, 'Distinct topic must NOT be grouped into relocation gap');

  const gap2 = await db.knowledgeGap.findUnique({ where: { id: q3.knowledgeGapId! } });
  assert(gap2, 'Second gap should exist');
  assert.equal(gap2.occurrences, 1);
  console.log('   ✓ Materially different question cleanly created separate knowledge gap');

  console.log('7. Testing RBAC Permission Enforcement on Backend...');
  // Admin can list all gaps
  const adminList = await knowledgeGapsService.getKnowledgeGaps(adminAuth, { search: 'TEST_KG_' });
  assert(adminList.total >= 2, 'Admin should see both test gaps');

  // HR Manager can only see HR department or org-wide gaps
  const hrList = await knowledgeGapsService.getKnowledgeGaps(hrManagerAuth, { search: 'TEST_KG_' });
  const hasEngGapInHr = hrList.gaps.some((g) => g.id === gap2.id);
  assert.equal(hasEngGapInHr, false, 'HR Manager must not see Engineering department gaps');

  // HR Manager trying to query Engineering department explicitly should be forbidden (403)
  await assert.rejects(
    () => knowledgeGapsService.getKnowledgeGaps(hrManagerAuth, { departmentId: engManager.departmentId! }),
    (err: any) => err.statusCode === 403,
    'Manager must be forbidden from querying another department'
  );

  // Employee attempting to access knowledge gap listing must be forbidden (403)
  await assert.rejects(
    () => knowledgeGapsService.getKnowledgeGaps(hrEmpAuth, {}),
    (err: any) => err.statusCode === 403,
    'Employee must be forbidden from accessing organization knowledge gaps'
  );

  // Employee CAN access their personal question history
  const empQuestions = await knowledgeGapsService.getEmployeeQuestions(hrEmpAuth);
  assert(empQuestions.length > 0, 'Employee should be able to view their own questions');
  assert.equal(empQuestions[0].userId, hrEmp.id, 'Must only contain the authenticated employee questions');
  console.log('   ✓ RBAC strictly prevents cross-department and employee access violations');

  console.log('8. Testing Knowledge Gap Lifecycle & Status Management...');
  // Update status to UNDER_REVIEW with internal notes
  const underReview = await knowledgeGapsService.updateKnowledgeGap(adminAuth, gap1.id, {
    status: KnowledgeGapStatus.UNDER_REVIEW,
    notes: 'HR policy review scheduled for next week.',
  });
  assert.equal(underReview.status, KnowledgeGapStatus.UNDER_REVIEW);
  assert.equal(underReview.notes, 'HR policy review scheduled for next week.');

  // Update status to DOCUMENTATION_REQUIRED
  const docRequired = await knowledgeGapsService.updateKnowledgeGap(hrManagerAuth, gap1.id, {
    status: KnowledgeGapStatus.DOCUMENTATION_REQUIRED,
  });
  assert.equal(docRequired.status, KnowledgeGapStatus.DOCUMENTATION_REQUIRED);

  // Update status to RESOLVED
  const resolved = await knowledgeGapsService.updateKnowledgeGap(hrManagerAuth, gap1.id, {
    status: KnowledgeGapStatus.RESOLVED,
  });
  assert.equal(resolved.status, KnowledgeGapStatus.RESOLVED);
  assert(resolved.resolvedAt, 'resolvedAt timestamp must be set');
  assert.equal(resolved.resolvedById, hrManager.id, 'resolvedById must match user');

  // Check that associated questions were also marked RESOLVED
  const relatedQuestions = await db.unansweredQuestion.findMany({
    where: { knowledgeGapId: gap1.id },
  });
  assert(relatedQuestions.every((q) => q.status === QuestionStatus.RESOLVED));

  // Dismiss gap2
  const dismissed = await knowledgeGapsService.updateKnowledgeGap(engManagerAuth, gap2.id, {
    status: KnowledgeGapStatus.DISMISSED,
    notes: 'Covered in external team wiki.',
  });
  assert.equal(dismissed.status, KnowledgeGapStatus.DISMISSED);
  console.log('   ✓ Status transitions (NEW -> UNDER_REVIEW -> DOC_REQUIRED -> RESOLVED / DISMISSED) work correctly');

  console.log('9. Testing Analytics & Reporting Metrics...');
  const analytics = await knowledgeGapsService.getAnalytics(adminAuth);
  assert(analytics.totalGaps >= 2);
  assert(analytics.totalUnansweredQuestions >= 2);
  assert(Array.isArray(analytics.topAffectedDepartments));
  assert(Array.isArray(analytics.trends));
  assert.equal(analytics.trends.length, 14, 'Trends should cover 14 days');
  console.log('   ✓ Analytics metrics correctly aggregate gaps, questions, departments, and trends');

  // Cleanup test gaps
  await db.unansweredQuestion.deleteMany({
    where: { question: { contains: 'TEST_KG_' } },
  });
  await db.knowledgeGap.deleteMany({
    where: { title: { contains: 'TEST_KG_' } },
  });

  console.log('\n🎉 ALL KNOWLEDGE GAP BACKEND & SECURITY TESTS PASSED!\n');
}

runTests()
  .catch((err) => {
    console.error('❌ Test failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
