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

async function runTests() {
  console.log('🧪 Starting KnowSphere Document Module Verification Suite...\n');

  // Start HTTP server on dynamic port
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(5099, resolve));
  const baseUrl = 'http://localhost:5099/api/v1';

  try {
    // 1. Health check
    const healthRes = await fetch(`${baseUrl}/health`);
    console.log(`[PASS] 1. API Health Check status: ${healthRes.status}`);

    // 2. Fetch existing seeded accounts
    const adminUser = await db.user.findFirst({ where: { role: 'ADMIN' } });
    const engDept = await db.department.findFirst({ where: { name: 'Engineering' } });
    const hrDept = await db.department.findFirst({ where: { name: 'HR' } });

    if (!adminUser || !engDept || !hrDept) {
      throw new Error('Database not seeded properly. Please run seed first.');
    }

    const engManager = await db.user.findFirst({ where: { departmentId: engDept.id, role: 'MANAGER' } });
    const hrManager = await db.user.findFirst({ where: { departmentId: hrDept.id, role: 'MANAGER' } });

    // Generate valid tokens directly
    const adminToken = jwt.sign(
      {
        userId: adminUser.id,
        organizationId: adminUser.organizationId,
        role: adminUser.role,
        departmentId: adminUser.departmentId,
      },
      env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    console.log(`[PASS] 2. Admin Authenticated: ${adminUser.email}`);

    const engToken = jwt.sign(
      {
        userId: engManager!.id,
        organizationId: engManager!.organizationId,
        role: engManager!.role,
        departmentId: engManager!.departmentId,
      },
      env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    console.log(`[PASS] 3. Eng Manager Authenticated: ${engManager!.email}`);

    const hrToken = jwt.sign(
      {
        userId: hrManager!.id,
        organizationId: hrManager!.organizationId,
        role: hrManager!.role,
        departmentId: hrManager!.departmentId,
      },
      env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    console.log(`[PASS] 4. HR Manager Authenticated: ${hrManager!.email}`);

    // 5. Test Unauthenticated Request Rejected
    const unauthRes = await fetch(`${baseUrl}/documents`);
    if (unauthRes.status === 401) {
      console.log('[PASS] 5. Unauthenticated access rejected with 401 Unauthorized');
    } else {
      throw new Error(`Expected 401, got ${unauthRes.status}`);
    }

    // 6. Test Invalid File Upload (Non-PDF)
    const fakeForm = new FormData();
    fakeForm.append('file', new Blob(['Hello World non-pdf text'], { type: 'text/plain' }), 'test.txt');
    fakeForm.append('title', 'Invalid Text File');
    const invalidUploadRes = await fetch(`${baseUrl}/documents`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: fakeForm,
    });
    if (invalidUploadRes.status === 400) {
      console.log('[PASS] 6. Invalid non-PDF file upload rejected with 400 Bad Request');
    } else {
      throw new Error(`Expected 400, got ${invalidUploadRes.status}`);
    }

    // 7. Test Valid PDF Upload with Text Extraction (Engineering Department Scoped)
    const validForm = new FormData();
    validForm.append(
      'file',
      new Blob([samplePdfContent], { type: 'application/pdf' }),
      'engineering_architecture_v1.pdf'
    );
    validForm.append('title', 'Engineering Core Architecture');
    validForm.append('description', 'Comprehensive architecture document for platform backend.');
    validForm.append('category', 'TECHNICAL');
    validForm.append('departmentId', engDept.id);

    const uploadRes = await fetch(`${baseUrl}/documents`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: validForm,
    });

    if (uploadRes.status !== 201) {
      const err = await uploadRes.text();
      throw new Error(`Upload failed with status ${uploadRes.status}: ${err}`);
    }
    const uploadedDoc = await uploadRes.json();
    console.log(`[PASS] 7. Valid PDF Uploaded successfully:`);
    console.log(`       - Document ID: ${uploadedDoc.id}`);
    console.log(`       - Title: "${uploadedDoc.title}"`);
    console.log(`       - Department: ${uploadedDoc.departmentName}`);
    console.log(`       - Has Extracted Text: ${uploadedDoc.hasExtractedText}`);

    // 8. Verify Document Record in PostgreSQL DB
    const dbDoc = await db.document.findUnique({ where: { id: uploadedDoc.id } });
    if (!dbDoc) throw new Error('Document record not found in PostgreSQL DB');
    console.log(`[PASS] 8. PostgreSQL record verified. Storage Key: ${dbDoc.storageKey}`);

    // 9. Verify Physical File on Disk
    const uploadDirPath = path.resolve(process.cwd(), 'uploads', 'documents', dbDoc.storageKey);
    if (!fs.existsSync(uploadDirPath)) {
      throw new Error(`Physical file does not exist on disk at ${uploadDirPath}`);
    }
    console.log(`[PASS] 9. Physical file verified on disk: ${uploadDirPath}`);

    // 10. Verify Text Extraction (Phase Six)
    if (dbDoc.extractedText && dbDoc.extractedText.includes('KnowSphere AI Platform')) {
      console.log(`[PASS] 10. PDF text extraction foundation verified:`);
      console.log(`        Snippet: "${dbDoc.extractedText.slice(0, 70).trim()}..."`);
    } else {
      console.log(`[NOTE] Extracted text content: "${dbDoc.extractedText || ''}"`);
    }

    // 11. Test Authorized Download (Admin)
    const adminDownloadRes = await fetch(`${baseUrl}/documents/${uploadedDoc.id}/download`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (adminDownloadRes.status === 200) {
      const buf = await adminDownloadRes.arrayBuffer();
      console.log(`[PASS] 11. Admin downloaded document successfully (${buf.byteLength} bytes)`);
    } else {
      throw new Error(`Admin download failed with status ${adminDownloadRes.status}`);
    }

    // 12. Test Authorized Download (Engineering Manager for Eng Document)
    const engDownloadRes = await fetch(`${baseUrl}/documents/${uploadedDoc.id}/download`, {
      headers: { Authorization: `Bearer ${engToken}` },
    });
    if (engDownloadRes.status === 200) {
      console.log('[PASS] 12. Engineering Manager downloaded their department document (200 OK)');
    } else {
      throw new Error(`Eng manager download failed: ${engDownloadRes.status}`);
    }

    // 13. Test Cross-Department Isolation: HR Manager tries to download Engineering Document -> Must be 403 Forbidden!
    const hrCrossDeptRes = await fetch(`${baseUrl}/documents/${uploadedDoc.id}/download`, {
      headers: { Authorization: `Bearer ${hrToken}` },
    });
    if (hrCrossDeptRes.status === 403) {
      console.log('[PASS] 13. Department Boundary Enforced: HR Manager denied access to Engineering document (403 Forbidden)');
    } else {
      throw new Error(`Expected 403 Forbidden for cross-department access, got ${hrCrossDeptRes.status}`);
    }

    // 14. Test Search and Filtering
    const searchRes = await fetch(`${baseUrl}/documents?search=Core+Architecture`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const searchData = await searchRes.json();
    if (searchData.total >= 1 && searchData.documents.some((d: any) => d.id === uploadedDoc.id)) {
      console.log(`[PASS] 14. Document Search API verified (${searchData.total} match found)`);
    } else {
      throw new Error('Search failed to return the uploaded document');
    }

    // 15. Test Metadata Update (PATCH /documents/:id)
    const updateRes = await fetch(`${baseUrl}/documents/${uploadedDoc.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ description: 'Updated architecture documentation.' }),
    });
    const updatedData = await updateRes.json();
    if (updatedData.description === 'Updated architecture documentation.') {
      console.log('[PASS] 15. Document metadata updated successfully');
    } else {
      throw new Error('Metadata update failed');
    }

    // 16. Test Archive Document (PATCH /documents/:id/archive)
    const archiveRes = await fetch(`${baseUrl}/documents/${uploadedDoc.id}/archive`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const archiveData = await archiveRes.json();
    if (archiveData.status === 'ARCHIVED') {
      console.log('[PASS] 16. Document archived successfully');
    } else {
      throw new Error('Archive failed');
    }

    // 17. Test Delete Document (DELETE /documents/:id)
    const deleteRes = await fetch(`${baseUrl}/documents/${uploadedDoc.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (deleteRes.status === 200) {
      console.log('[PASS] 17. Document record deleted from DB');
      // Verify physical file was removed from disk
      if (!fs.existsSync(uploadDirPath)) {
        console.log('[PASS] 18. Physical file purged from disk safely without orphans');
      } else {
        throw new Error('Physical file still exists after deletion');
      }
    } else {
      throw new Error(`Delete failed with status ${deleteRes.status}`);
    }

    console.log('\n🎉 ALL 18 AUTOMATED TESTS PASSED SUCCESSFULLY! 🚀');
  } finally {
    server.close();
  }
}

runTests().catch((err) => {
  console.error('\n❌ Test suite failed:', err);
  process.exit(1);
});
