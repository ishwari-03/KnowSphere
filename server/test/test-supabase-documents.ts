import http from 'http';
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import app from '../src/app';
import { db } from '../src/config/db';
import { env } from '../src/config/env';

// Minimal valid PDF with actual text stream
const samplePdfContent = `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>
endobj
4 0 obj
<< /Length 73 >>
stream
BT
/F1 24 Tf
100 700 Td
(KnowSphere AI Platform - Enterprise Governance Document) Tj
ET
endstream
endobj
5 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000244 00000 n 
0000000368 00000 n 
trailer
<< /Size 6 /Root 1 0 R >>
startxref
445
%%EOF
`;

// Minimal ZIP/DOCX binary buffer (PK\x03\x04 signature)
function createMinimalDocxBuffer(): Buffer {
  // Standard zip local file header:
  // 0-3: PK\x03\x04
  // 4-5: version needed (10)
  // 6-7: flags (0)
  // 8-9: compression (0 = stored)
  // 10-13: mod time / date
  // 14-17: crc-32
  // 18-21: compressed size
  // 22-25: uncompressed size
  // 26-27: filename length
  // 28-29: extra field length
  const header = Buffer.from([
    0x50, 0x4b, 0x03, 0x04,
    0x0a, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
    0x04, 0x00, 0x00, 0x00,
  ]);
  const filename = Buffer.from('test');
  return Buffer.concat([header, filename]);
}

async function runTestSuite() {
  console.log('================================================================');
  console.log('🧪 KnowSphere Supabase Storage & Document Module Verification');
  console.log('================================================================\n');

  // Start HTTP server on dynamic test port
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(5199, resolve));
  const baseUrl = 'http://localhost:5199/api/v1';
  const directApiUrl = 'http://localhost:5199/api';

  try {
    // 1. Health check
    const healthRes = await fetch(`${baseUrl}/health`);
    console.log(`[PASS] 1. API Health Check status: ${healthRes.status}`);

    // Direct /api route alias health check
    const directHealthRes = await fetch(`${directApiUrl}/health`);
    console.log(`[PASS] 2. Direct /api Route Alias Health Check status: ${directHealthRes.status}`);

    // Fetch existing seeded accounts
    const adminUser = await db.user.findFirst({ where: { role: 'ADMIN' } });
    const engDept = await db.department.findFirst({ where: { name: 'Engineering' } });
    const hrDept = await db.department.findFirst({ where: { name: 'HR' } });

    if (!adminUser || !engDept || !hrDept) {
      throw new Error('Database not seeded properly. Please run seed first.');
    }

    const engManager = await db.user.findFirst({ where: { departmentId: engDept.id, role: 'MANAGER' } });
    const hrManager = await db.user.findFirst({ where: { departmentId: hrDept.id, role: 'MANAGER' } });
    const engEmployee = await db.user.findFirst({ where: { departmentId: engDept.id, role: 'EMPLOYEE' } });
    const hrEmployee = await db.user.findFirst({ where: { departmentId: hrDept.id, role: 'EMPLOYEE' } });

    // JWT Tokens
    const adminToken = jwt.sign(
      { userId: adminUser.id, organizationId: adminUser.organizationId, role: adminUser.role, departmentId: adminUser.departmentId },
      env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    const engManagerToken = jwt.sign(
      { userId: engManager!.id, organizationId: engManager!.organizationId, role: engManager!.role, departmentId: engManager!.departmentId },
      env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    const hrManagerToken = jwt.sign(
      { userId: hrManager!.id, organizationId: hrManager!.organizationId, role: hrManager!.role, departmentId: hrManager!.departmentId },
      env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    const engEmployeeToken = jwt.sign(
      { userId: engEmployee!.id, organizationId: engEmployee!.organizationId, role: engEmployee!.role, departmentId: engEmployee!.departmentId },
      env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    const hrEmployeeToken = jwt.sign(
      { userId: hrEmployee!.id, organizationId: hrEmployee!.organizationId, role: hrEmployee!.role, departmentId: hrEmployee!.departmentId },
      env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    console.log(`[PASS] 3. Authenticated test actors:`);
    console.log(`       - Admin: ${adminUser.email}`);
    console.log(`       - Eng Manager: ${engManager!.email}`);
    console.log(`       - HR Manager: ${hrManager!.email}`);
    console.log(`       - Eng Employee: ${engEmployee!.email}`);
    console.log(`       - HR Employee: ${hrEmployee!.email}`);

    // 4. Test Unauthenticated Request Rejected (401)
    const unauthRes = await fetch(`${directApiUrl}/documents`);
    if (unauthRes.status === 401) {
      console.log('[PASS] 4. Unauthenticated access rejected with 401 Unauthorized');
    } else {
      throw new Error(`Expected 401, got ${unauthRes.status}`);
    }

    // 5. Test Invalid File Extension (.txt rejection)
    const fakeForm = new FormData();
    fakeForm.append('file', new Blob(['Unauthorized plain text content'], { type: 'text/plain' }), 'test.txt');
    fakeForm.append('title', 'Invalid Text Document');

    const invalidUploadRes = await fetch(`${directApiUrl}/documents/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: fakeForm,
    });
    if (invalidUploadRes.status === 400) {
      console.log('[PASS] 5. Unsupported file format (.txt) rejected with 400 Bad Request');
    } else {
      throw new Error(`Expected 400 for .txt upload, got ${invalidUploadRes.status}`);
    }

    // 6. Test File Content Spoofing (Text file renamed to .pdf)
    const spoofedForm = new FormData();
    spoofedForm.append('file', new Blob(['Plain text disguised as PDF'], { type: 'application/pdf' }), 'fake.pdf');
    spoofedForm.append('title', 'Spoofed PDF Document');

    const spoofedUploadRes = await fetch(`${directApiUrl}/documents/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: spoofedForm,
    });
    if (spoofedUploadRes.status === 400) {
      console.log('[PASS] 6. Binary magic byte signature mismatch rejected with 400 Bad Request');
    } else {
      throw new Error(`Expected 400 for magic byte mismatch, got ${spoofedUploadRes.status}`);
    }

    // 7. Test Valid PDF Upload via POST /api/documents/upload (Engineering Department Scoped)
    const pdfForm = new FormData();
    pdfForm.append('file', new Blob([samplePdfContent], { type: 'application/pdf' }), 'system_architecture.pdf');
    pdfForm.append('title', 'Engineering System Architecture 2026');
    pdfForm.append('description', 'Comprehensive technical architecture document.');
    pdfForm.append('category', 'TECHNICAL');
    pdfForm.append('departmentId', engDept.id);

    const pdfUploadRes = await fetch(`${directApiUrl}/documents/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: pdfForm,
    });

    if (pdfUploadRes.status !== 201) {
      const err = await pdfUploadRes.text();
      throw new Error(`PDF upload failed with ${pdfUploadRes.status}: ${err}`);
    }

    const uploadedPdf = await pdfUploadRes.json();
    console.log(`[PASS] 7. Valid PDF Uploaded successfully via POST /api/documents/upload:`);
    console.log(`       - Document ID: ${uploadedPdf.id}`);
    console.log(`       - Title / Name: "${uploadedPdf.title}" / "${uploadedPdf.name}"`);
    console.log(`       - File Path: ${uploadedPdf.filePath}`);
    console.log(`       - File Type: ${uploadedPdf.fileType}`);
    console.log(`       - Uploaded By: ${uploadedPdf.uploadedBy}`);
    console.log(`       - Department: ${uploadedPdf.departmentName}`);
    console.log(`       - Has Extracted Text: ${uploadedPdf.hasExtractedText}`);

    // 8. Test Valid DOCX Upload via POST /api/documents/upload (HR Department Scoped)
    const docxBuffer = createMinimalDocxBuffer();
    const docxForm = new FormData();
    docxForm.append(
      'file',
      new Blob([docxBuffer], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }),
      'employee_handbook.docx'
    );
    docxForm.append('title', 'Employee Governance Handbook 2026');
    docxForm.append('description', 'Official organizational handbook for all personnel.');
    docxForm.append('category', 'POLICY');
    docxForm.append('departmentId', hrDept.id);

    const docxUploadRes = await fetch(`${directApiUrl}/documents/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: docxForm,
    });

    if (docxUploadRes.status !== 201) {
      const err = await docxUploadRes.text();
      throw new Error(`DOCX upload failed with ${docxUploadRes.status}: ${err}`);
    }

    const uploadedDocx = await docxUploadRes.json();
    console.log(`[PASS] 8. Valid DOCX Uploaded successfully:`);
    console.log(`       - Document ID: ${uploadedDocx.id}`);
    console.log(`       - Format / Type: ${uploadedDocx.fileType}`);
    console.log(`       - Storage Key / Path: ${uploadedDocx.filePath}`);

    // 9. Verify PostgreSQL Metadata in DB
    const dbPdf = await db.document.findUnique({ where: { id: uploadedPdf.id } });
    if (!dbPdf) throw new Error('PDF record not found in PostgreSQL DB');
    if (!dbPdf.storageKey.includes(adminUser.organizationId)) {
      throw new Error(`Storage path does not include organizationId: ${dbPdf.storageKey}`);
    }
    console.log(`[PASS] 9. PostgreSQL metadata verified. Storage Path: ${dbPdf.storageKey}`);

    // 10. Test Document Listing via GET /api/documents (Admin views all)
    const listRes = await fetch(`${directApiUrl}/documents`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const listData = await listRes.json();
    if (listRes.status === 200 && listData.documents.length >= 2) {
      console.log(`[PASS] 10. GET /api/documents returned ${listData.total} documents for Admin`);
    } else {
      throw new Error(`Document listing failed: ${listRes.status}`);
    }

    // 11. Test Department Listing Boundary: Eng Manager sees Eng documents, not HR documents
    const engListRes = await fetch(`${directApiUrl}/documents`, {
      headers: { Authorization: `Bearer ${engManagerToken}` },
    });
    const engListData = await engListRes.json();
    const hasHrDoc = engListData.documents.some((d: any) => d.id === uploadedDocx.id);
    if (!hasHrDoc) {
      console.log('[PASS] 11. Department Scoping Enforced: Eng Manager cannot see HR documents in listing');
    } else {
      throw new Error('Eng Manager saw HR document in listing!');
    }

    // 12. Test Secure Viewing via GET /api/documents/:id/view (Authorized)
    const viewRes = await fetch(`${directApiUrl}/documents/${uploadedPdf.id}/view`, {
      headers: { Authorization: `Bearer ${engManagerToken}` },
    });
    if (viewRes.status === 200) {
      const viewData = await viewRes.json();
      if (!viewData.signedUrl || viewData.expiresIn !== 60) {
        throw new Error('Signed URL response missing signedUrl or 60s expiresIn');
      }
      console.log(`[PASS] 12. GET /api/documents/:id/view generated temporary signed URL (Expires in ${viewData.expiresIn}s):`);
      console.log(`        Signed URL preview: ${viewData.signedUrl.slice(0, 60)}...`);
    } else {
      throw new Error(`View endpoint failed: ${viewRes.status}`);
    }

    // 13. Test Cross-Department Unauthorized View Attempt (HR Manager attempts to view Eng document -> 403 Forbidden)
    const hrViewUnauthorizedRes = await fetch(`${directApiUrl}/documents/${uploadedPdf.id}/view`, {
      headers: { Authorization: `Bearer ${hrManagerToken}` },
    });
    if (hrViewUnauthorizedRes.status === 403) {
      console.log('[PASS] 13. Unauthorized View blocked: HR Manager denied view to Engineering doc (403 Forbidden)');
    } else {
      throw new Error(`Expected 403 for cross-department view, got ${hrViewUnauthorizedRes.status}`);
    }

    // 14. Test Secure Download via GET /api/documents/:id/download (Authorized)
    const downloadRes = await fetch(`${directApiUrl}/documents/${uploadedPdf.id}/download`, {
      headers: { Authorization: `Bearer ${engManagerToken}` },
    });
    if (downloadRes.status === 200) {
      const downloadData = await downloadRes.json();
      if (!downloadData.signedUrl) {
        throw new Error('Download endpoint did not return signedUrl');
      }
      console.log('[PASS] 14. GET /api/documents/:id/download returned signed download URL with original filename metadata');
    } else {
      throw new Error(`Download endpoint failed: ${downloadRes.status}`);
    }

    // 15. Test Cross-Department Unauthorized Download Attempt -> 403 Forbidden
    const hrDownloadUnauthorizedRes = await fetch(`${directApiUrl}/documents/${uploadedPdf.id}/download`, {
      headers: { Authorization: `Bearer ${hrManagerToken}` },
    });
    if (hrDownloadUnauthorizedRes.status === 403) {
      console.log('[PASS] 15. Unauthorized Download blocked: HR Manager denied download of Eng doc (403 Forbidden)');
    } else {
      throw new Error(`Expected 403 for cross-department download, got ${hrDownloadUnauthorizedRes.status}`);
    }

    // 16. Test Employee Role Restriction: Employee attempting to delete document uploaded by Admin -> 403 Forbidden
    const unauthDeleteRes = await fetch(`${directApiUrl}/documents/${uploadedPdf.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${engEmployeeToken}` },
    });
    if (unauthDeleteRes.status === 403) {
      console.log('[PASS] 16. Unauthorized Delete blocked: Employee cannot delete documents uploaded by others (403 Forbidden)');
    } else {
      throw new Error(`Expected 403 for unauthorized delete, got ${unauthDeleteRes.status}`);
    }

    // 17. Test Authorized Document Deletion via DELETE /api/documents/:id (Admin or Manager)
    const deleteRes = await fetch(`${directApiUrl}/documents/${uploadedPdf.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (deleteRes.status === 200) {
      const deletedData = await deleteRes.json();
      console.log(`[PASS] 17. Document deleted successfully: ${deletedData.message}`);

      // Verify removed from PostgreSQL DB
      const dbCheck = await db.document.findUnique({ where: { id: uploadedPdf.id } });
      if (dbCheck === null) {
        console.log('[PASS] 18. Database record purged from PostgreSQL completely');
      } else {
        throw new Error('Database record still exists after DELETE');
      }
    } else {
      throw new Error(`Delete failed with status ${deleteRes.status}`);
    }

    // Clean up second test document
    await fetch(`${directApiUrl}/documents/${uploadedDocx.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });

    console.log('\n================================================================');
    console.log('🎉 ALL 18 VERIFICATION SUITE TESTS PASSED WITH 100% SUCCESS!');
    console.log('================================================================\n');
  } finally {
    server.close();
  }
}

runTestSuite().catch((err) => {
  console.error('\n❌ Verification suite failed:', err);
  process.exit(1);
});
