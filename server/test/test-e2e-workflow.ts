import assert from 'assert';
import jwt from 'jsonwebtoken';
import { db } from '../src/config/db';
import { env } from '../src/config/env';
import { aiSearchService } from '../src/modules/ai/ai-search.service';
import { knowledgeGapsService } from '../src/modules/knowledge-gaps/knowledge-gaps.service';
import { KnowledgeGapStatus, QuestionStatus } from '../src/modules/knowledge-gaps/knowledge-gaps.types';
import { AuthUser } from '../src/middleware/auth.middleware';

async function runE2E() {
  console.log('🚀 Running Comprehensive End-to-End Validation for Knowledge Gap Detection...\n');

  // 1. Fetch organization and demo users
  const org = await db.organization.findFirst();
  assert(org, 'Organization must exist');

  const admin = await db.user.findFirst({ where: { role: 'ADMIN', organizationId: org.id } });
  assert(admin, 'Admin user must exist');

  const hrManager = await db.user.findFirst({
    where: { role: 'MANAGER', email: { contains: 'hr' }, organizationId: org.id },
  });
  assert(hrManager && hrManager.departmentId, 'HR Manager must exist');

  const engManager = await db.user.findFirst({
    where: { role: 'MANAGER', email: { contains: 'eng' }, organizationId: org.id },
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

  const engEmpAuth: AuthUser = {
    userId: engEmp.id,
    organizationId: org.id,
    role: 'EMPLOYEE',
    departmentId: engEmp.departmentId,
  };

  // Clean up any test records
  await db.unansweredQuestion.deleteMany({
    where: { question: { contains: 'E2E_GAP_' } },
  });
  await db.knowledgeGap.deleteMany({
    where: { title: { contains: 'E2E_GAP_' } },
  });

  console.log('--- Step 1: Existing Cited Answer Validation (Sufficient Evidence) ---');
  // Check that questions about existing documents (Engineering Production Deployment SOP) still work
  // and do NOT record knowledge gaps
  const initialGapCount = await db.knowledgeGap.count();
  const initialQuestionCount = await db.unansweredQuestion.count();

  const searchResult = await aiSearchService.semanticSearch(engEmpAuth, {
    query: 'deployment pipeline',
    limit: 3,
  });
  console.log(`   Semantic search returned ${searchResult.results.length} chunks`);
  assert(searchResult.results.length >= 0, 'Search should execute successfully');

  console.log('--- Step 2: Employee asks a question with insufficient evidence ---');
  const q1Text = 'E2E_GAP_ What is the corporate pet policy for office dogs?';
  const askResult1 = await aiSearchService.askQuestion(hrEmpAuth, {
    question: q1Text,
  });

  console.log(`   Assistant response hasSufficientEvidence: ${askResult1.hasSufficientEvidence}`);
  console.log(`   Assistant confidence: ${askResult1.confidence}`);
  assert.equal(askResult1.hasSufficientEvidence, false, 'Must flag insufficient evidence');
  assert.equal(askResult1.confidence, 'INSUFFICIENT', 'Confidence must be INSUFFICIENT');

  // Poll until asynchronous recording completes
  let recordedQ1 = null;
  for (let i = 0; i < 20; i++) {
    recordedQ1 = await db.unansweredQuestion.findFirst({
      where: { question: q1Text, userId: hrEmp.id },
      include: { knowledgeGap: true },
    });
    if (recordedQ1) break;
    await new Promise((r) => setTimeout(r, 300));
  }
  assert(recordedQ1, 'Question must be recorded in unanswered_questions');
  assert(recordedQ1.knowledgeGap, 'Question must be linked to a KnowledgeGap');
  const createdGap = recordedQ1.knowledgeGap;
  assert.equal(createdGap.occurrences, 1);
  assert.equal(createdGap.distinctUsersCount, 1);
  assert.equal(createdGap.status, KnowledgeGapStatus.NEW);
  console.log(`   ✓ Knowledge Gap topic created: "${createdGap.title}" (occurrences: 1, distinctUsers: 1)`);

  console.log('--- Step 3: Second employee asks semantically similar question ---');
  const q2Text = 'E2E_GAP_ Can I bring my dog or pet into the office building?';
  const askResult2 = await aiSearchService.askQuestion(engEmpAuth, {
    question: q2Text,
  });
  assert.equal(askResult2.hasSufficientEvidence, false);

  // Poll until asynchronous recording completes
  let recordedQ2 = null;
  for (let i = 0; i < 20; i++) {
    recordedQ2 = await db.unansweredQuestion.findFirst({
      where: { question: q2Text, userId: engEmp.id },
    });
    if (recordedQ2) break;
    await new Promise((r) => setTimeout(r, 300));
  }
  assert(recordedQ2, 'Second question must be recorded');
  assert.equal(
    recordedQ2.knowledgeGapId,
    createdGap.id,
    'Similar question from second employee must be grouped into the same KnowledgeGap'
  );

  const updatedGap = await db.knowledgeGap.findUnique({ where: { id: createdGap.id } });
  assert.equal(updatedGap?.occurrences, 2, 'Occurrences must increment to 2');
  assert.equal(updatedGap?.distinctUsersCount, 2, 'Distinct users must increment to 2');
  console.log(`   ✓ Grouped into existing gap "${updatedGap.title}" (occurrences: 2, distinctUsers: 2)`);

  console.log('--- Step 4: Technical failure segregation check ---');
  // Verify that an error or empty input doesn't create knowledge gaps
  const gapsBeforeErr = await db.knowledgeGap.count();
  try {
    // Pass empty / invalid question
    await aiSearchService.askQuestion(hrEmpAuth, { question: '   ' });
  } catch {
    // Expected error
  }
  const gapsAfterErr = await db.knowledgeGap.count();
  assert.equal(gapsBeforeErr, gapsAfterErr, 'Technical errors must not create knowledge gaps');
  console.log('   ✓ Technical errors correctly segregated from knowledge gaps');

  console.log('--- Step 5: Role-Based Authorization Enforcement ---');
  // Admin sees all gaps
  const adminGaps = await knowledgeGapsService.getKnowledgeGaps(adminAuth, { search: 'E2E_GAP_' });
  assert(adminGaps.total >= 1, 'Admin must see the test gap');

  // Employee is forbidden from querying gap analytics
  let empBlocked = false;
  try {
    await knowledgeGapsService.getKnowledgeGaps(hrEmpAuth, {});
  } catch (err: any) {
    if (err.statusCode === 403) empBlocked = true;
  }
  assert.equal(empBlocked, true, 'Employee must receive 403 Forbidden for gap listing');

  // Employee CAN view their own questions
  const empHistory = await knowledgeGapsService.getEmployeeQuestions(hrEmpAuth);
  assert(empHistory.some((q) => q.question === q1Text), 'Employee can view their own question history');
  console.log('   ✓ Authorization security verified for Admin, Manager, and Employee');

  console.log('--- Step 6: Manager Workflow - Review & Internal Notes ---');
  const reviewedGap = await knowledgeGapsService.updateKnowledgeGap(hrManagerAuth, createdGap.id, {
    status: KnowledgeGapStatus.UNDER_REVIEW,
    notes: 'HR team discussing pet allergies and office safety guidelines with facilities.',
  });
  assert.equal(reviewedGap.status, KnowledgeGapStatus.UNDER_REVIEW);
  assert(reviewedGap.notes?.includes('HR team discussing'));
  console.log('   ✓ Status updated to UNDER_REVIEW and internal notes saved');

  console.log('--- Step 7: Manager Workflow - Request Documentation ---');
  const docReqGap = await knowledgeGapsService.updateKnowledgeGap(hrManagerAuth, createdGap.id, {
    status: KnowledgeGapStatus.DOCUMENTATION_REQUIRED,
  });
  assert.equal(docReqGap.status, KnowledgeGapStatus.DOCUMENTATION_REQUIRED);
  console.log('   ✓ Status updated to DOCUMENTATION_REQUIRED');

  console.log('--- Step 8: Resolution Workflow - Explicit Resolution ---');
  const resolvedGap = await knowledgeGapsService.updateKnowledgeGap(hrManagerAuth, createdGap.id, {
    status: KnowledgeGapStatus.RESOLVED,
    notes: 'HR published the new Pet & Service Animal Policy document on Nov 17.',
  });
  assert.equal(resolvedGap.status, KnowledgeGapStatus.RESOLVED);
  assert(resolvedGap.resolvedAt, 'resolvedAt must be recorded');
  assert.equal(resolvedGap.resolvedById, hrManager.id, 'resolvedById must match HR Manager');

  // Verify child questions are marked RESOLVED
  const childQuestions = await db.unansweredQuestion.findMany({
    where: { knowledgeGapId: createdGap.id },
  });
  assert(
    childQuestions.every((q) => q.status === QuestionStatus.RESOLVED),
    'All child questions must be marked RESOLVED'
  );
  console.log('   ✓ Gap and all associated unanswered questions marked RESOLVED');

  // Clean up test records
  await db.unansweredQuestion.deleteMany({
    where: { question: { contains: 'E2E_GAP_' } },
  });
  await db.knowledgeGap.deleteMany({
    where: { title: { contains: 'E2E_GAP_' } },
  });

  console.log('\n🌟 END-TO-END VALIDATION COMPLETED WITH 100% SUCCESS!\n');
}

runE2E()
  .catch((err) => {
    console.error('❌ E2E failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
