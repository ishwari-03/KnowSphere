import assert from 'assert';
import { db } from '../src/config/db';
import { AuthUser } from '../src/middleware/auth.middleware';
import { documentsService } from '../src/modules/documents/documents.service';

async function runTests() {
  const createdDocumentIds: string[] = [];

  try {
    const organization = await db.organization.findFirst();
    assert(organization, 'A seeded organization must exist');

    const [admin, managerMembership] = await Promise.all([
      db.user.findUnique({ where: { id: organization.primaryAdminId || '' } }),
      db.departmentMembership.findFirst({
        where: { role: 'MANAGER', department: { organizationId: organization.id } },
        include: { user: true, department: true },
      }),
    ]);

    assert(admin, 'A primary Admin must exist');
    assert(managerMembership, 'A department Manager must exist');
    const otherMembership = await db.departmentMembership.findFirst({
      where: {
        role: 'EMPLOYEE',
        departmentId: { not: managerMembership.departmentId },
        department: { organizationId: organization.id },
        user: { organizationId: organization.id },
      },
      include: { user: true, department: true },
    });
    assert(otherMembership, 'A department Employee must exist');

    const toAuthUser = (
      userId: string,
      isPrimaryAdmin: boolean,
      departmentId: string | null,
      departmentMemberships: AuthUser['departmentMemberships'] = []
    ): AuthUser => ({
      userId,
      organizationId: organization.id,
      role: isPrimaryAdmin
        ? 'ADMIN'
        : departmentMemberships[0]?.role || 'EMPLOYEE',
      isPrimaryAdmin,
      departmentId,
      departmentMemberships,
    });

    const adminAuth = toAuthUser(admin.id, true, null);
    const managerAuth = toAuthUser(
      managerMembership.userId,
      false,
      managerMembership.departmentId,
      [{
        departmentId: managerMembership.departmentId,
        departmentName: managerMembership.department.name,
        role: 'MANAGER',
      }]
    );
    const otherAuth = toAuthUser(
      otherMembership.userId,
      false,
      otherMembership.departmentId,
      [{
        departmentId: otherMembership.departmentId,
        departmentName: otherMembership.department.name,
        role: 'EMPLOYEE',
      }]
    );

    const createTestDocument = async (title: string) => {
      const document = await db.document.create({
        data: {
          title,
          originalName: `${title}.pdf`,
          storageKey: `sharing-test/${Date.now()}-${createdDocumentIds.length}.pdf`,
          mimeType: 'application/pdf',
          fileSize: 1,
          category: 'GENERAL',
          status: 'PUBLISHED',
          organizationId: organization.id,
          departmentId: managerMembership.departmentId,
          uploaderId: managerMembership.userId,
        },
      });
      createdDocumentIds.push(document.id);
      return document;
    };

    const requestedDocument = await createTestDocument('TEST_ORG_SHARE_APPROVE');
    const pending = await documentsService.requestOrganizationShare(managerAuth, requestedDocument.id);
    assert.equal(pending.organizationShareRequested, true);
    assert.equal(pending.departmentId, managerMembership.departmentId);

    await assert.rejects(
      () => documentsService.findById(otherAuth, requestedDocument.id),
      (error: any) => error.statusCode === 403,
      'A pending share request must remain department-restricted'
    );

    const adminDocuments = await documentsService.findAll(adminAuth, {});
    assert(
      adminDocuments.documents.some((document) => document.id === requestedDocument.id),
      'Admin should see documents across all departments'
    );

    const approved = await documentsService.decideOrganizationShare(
      adminAuth,
      requestedDocument.id,
      true
    );
    assert.equal(approved.departmentId, null);
    assert.equal(approved.organizationShareRequested, false);
    assert.equal((await documentsService.findById(otherAuth, requestedDocument.id)).id, requestedDocument.id);
    const employeeDocuments = await documentsService.findAll(otherAuth, {});
    assert(
      employeeDocuments.documents.some((document) => document.id === requestedDocument.id),
      'Employees should see approved organization-wide documents in their default list'
    );

    const declinedDocument = await createTestDocument('TEST_ORG_SHARE_DECLINE');
    await documentsService.requestOrganizationShare(managerAuth, declinedDocument.id);
    const declined = await documentsService.decideOrganizationShare(
      adminAuth,
      declinedDocument.id,
      false
    );
    assert.equal(declined.departmentId, managerMembership.departmentId);
    assert.equal(declined.organizationShareRequested, false);
    await assert.rejects(
      () => documentsService.findById(otherAuth, declinedDocument.id),
      (error: any) => error.statusCode === 403,
      'A declined request must remain department-restricted'
    );

    await assert.rejects(
      () => documentsService.requestOrganizationShare(otherAuth, declinedDocument.id),
      (error: any) => error.statusCode === 403,
      'Only a Manager of the document department may request organization-wide sharing'
    );

    console.log('Document sharing and Admin-wide document visibility tests passed.');
  } finally {
    if (createdDocumentIds.length > 0) {
      await db.document.deleteMany({ where: { id: { in: createdDocumentIds } } });
    }
    await db.$disconnect();
  }
}

runTests().catch((error) => {
  console.error('Document sharing test failed:', error);
  process.exit(1);
});
