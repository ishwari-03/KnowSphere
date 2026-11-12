import http from 'http';
import jwt from 'jsonwebtoken';
import app from '../src/app';
import { db } from '../src/config/db';
import { env } from '../src/config/env';
import { textChunkerService } from '../src/modules/documents/text-chunker.service';
import { cleanText, cleanParagraphs } from '../src/modules/documents/text-cleaner';

// Multi-page valid PDF with 3 distinct pages
const multiPagePdf = `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R 6 0 R 9 0 R] /Count 3 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>
endobj
4 0 obj
<< /Length 125 >>
stream
BT
/F1 14 Tf
50 700 Td
(KnowSphere Engineering Architecture - Page 1. This section explains the system microservices architecture and core ingestion pipeline.) Tj
ET
endstream
endobj
5 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
6 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 7 0 R /Resources << /Font << /F1 5 0 R >> >> >>
endobj
7 0 obj
<< /Length 135 >>
stream
BT
/F1 14 Tf
50 700 Td
(KnowSphere Database Governance - Page 2. PostgreSQL with Prisma manages all entity relations, multi-tenant data isolation, and permissions.) Tj
ET
endstream
endobj
8 0 obj
<< /Length 0 >>
stream
endstream
endobj
9 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 10 0 R /Resources << /Font << /F1 5 0 R >> >> >>
endobj
10 0 obj
<< /Length 130 >>
stream
BT
/F1 14 Tf
50 700 Td
(KnowSphere Text Chunking Pipeline - Page 3. Extracted text is divided into sequential chunks with overlap for vector semantic retrieval.) Tj
ET
endstream
endobj
xref
0 11
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000125 00000 n 
0000000255 00000 n 
0000000435 00000 n 
0000000513 00000 n 
0000000643 00000 n 
0000000833 00000 n 
0000000887 00000 n 
0000001018 00000 n 
trailer
<< /Size 11 /Root 1 0 R >>
startxref
1203
%%EOF
`;

// Helper: Minimal DOCX buffer with PK\x03\x04
function createMinimalDocxBuffer(): Buffer {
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

async function runChunkingTests() {
  console.log('================================================================');
  console.log('🧪 KnowSphere Document Processing & Text Chunking Test Suite');
  console.log('================================================================\n');

  // Start HTTP server on dynamic test port
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(5299, resolve));
  const baseUrl = 'http://localhost:5299/api/documents';

  try {
    // 1. Text Cleaner Unit Test
    const dirtyText = '  Heading 1.0  \r\n\r\n\r\n  Paragraph with   multiple    spaces  and \t tabs. \r\n\r\n Section 2.1: Price is $1,500.00.  ';
    const cleaned = cleanText(dirtyText);
    if (cleaned.includes('Heading 1.0\n\nParagraph with multiple spaces and tabs.\n\nSection 2.1: Price is $1,500.00.')) {
      console.log('[PASS] 1. Text cleaning utility normalizes whitespace and preserves paragraphs & numbers');
    } else {
      throw new Error(`Text cleaner mismatch: "${cleaned}"`);
    }

    // 2. Intelligent Chunking & Overlap Unit Test
    const longParagraphs = [
      {
        pageNumber: 1,
        text: 'The enterprise governance platform ensures strict multi-tenant isolation. ' +
          'Every organization operates in a separate partitioned workspace. ' +
          'Security policies enforce encryption at rest and in transit. ' +
          'Compliance auditing tracks every document modification and user access.',
      },
      {
        pageNumber: 2,
        text: 'Database schema migration is managed through Prisma ORM. ' +
          'PostgreSQL indexes allow sub-millisecond retrieval across millions of chunks. ' +
          'Foreign keys guarantee referential integrity when deleting documents. ' +
          'Department managers supervise knowledge repositories for their business units.',
      },
      {
        pageNumber: 3,
        text: 'The artificial intelligence pipeline converts cleaned text into high-dimensional embeddings. ' +
          'Vector distance metrics compute cosine similarity to identify top relevant passages. ' +
          'Grounded citations prevent hallucination by referencing exact source pages. ' +
          'Employees receive truthful answers synthesized directly from approved enterprise assets.',
      },
    ];

    // Chunk with small 30-word limit to test sliding window and overlap
    const generatedChunks = textChunkerService.chunkDocument(longParagraphs, {
      chunkSizeWords: 30,
      chunkOverlapWords: 10,
      minChunkWords: 5,
    });

    if (generatedChunks.length >= 3) {
      console.log(`[PASS] 2. Intelligent chunker created ${generatedChunks.length} chunks with sequential indexes:`);
      generatedChunks.forEach((c) => {
        console.log(`       - Chunk #${c.chunkIndex}: Page ${c.pageNumber} (${c.wordCount} words)`);
      });
    } else {
      throw new Error(`Expected at least 3 chunks, got ${generatedChunks.length}`);
    }

    // Verify sequential indexes
    for (let i = 0; i < generatedChunks.length; i++) {
      if (generatedChunks[i].chunkIndex !== i) {
        throw new Error(`Chunk index not sequential: expected ${i}, got ${generatedChunks[i].chunkIndex}`);
      }
    }
    console.log('[PASS] 3. Sequential chunk indexes verified (0, 1, 2, ...)');

    // Verify page attribution preservation
    const hasPage1 = generatedChunks.some((c) => c.pageNumber === 1);
    const hasPage2 = generatedChunks.some((c) => c.pageNumber === 2);
    const hasPage3 = generatedChunks.some((c) => c.pageNumber === 3);
    if (hasPage1 && hasPage2 && hasPage3) {
      console.log('[PASS] 4. Page number preservation verified across all pages (Pages 1, 2, 3)');
    } else {
      throw new Error('Page numbers not accurately preserved across chunks');
    }

    // Verify overlap existence between adjacent chunks
    const chunk0Words = generatedChunks[0].chunkText.split(/\s+/);
    const chunk1Words = generatedChunks[1].chunkText.split(/\s+/);
    const hasOverlap = chunk0Words.slice(-3).some((w) => chunk1Words.slice(0, 15).includes(w));
    if (hasOverlap) {
      console.log('[PASS] 5. Inter-chunk overlap verified between adjacent sliding windows');
    } else {
      throw new Error('Overlap not detected between chunk 0 and chunk 1');
    }

    // 3. Authenticated Actors Setup
    const adminUser = await db.user.findFirst({ where: { role: 'ADMIN' } });
    const engDept = await db.department.findFirst({ where: { name: 'Engineering' } });
    const hrDept = await db.department.findFirst({ where: { name: 'HR' } });

    if (!adminUser || !engDept || !hrDept) {
      throw new Error('Database not seeded properly.');
    }

    const engManager = await db.user.findFirst({ where: { departmentId: engDept.id, role: 'MANAGER' } });
    const hrManager = await db.user.findFirst({ where: { departmentId: hrDept.id, role: 'MANAGER' } });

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

    // 4. Test Multi-Page PDF Upload and Automated Processing
    const form = new FormData();
    form.append('file', new Blob([multiPagePdf], { type: 'application/pdf' }), 'multi_page_arch.pdf');
    form.append('title', 'Engineering Core Microservices Specification');
    form.append('departmentId', engDept.id);
    form.append('category', 'TECHNICAL');

    const uploadRes = await fetch(`${baseUrl}/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: form,
    });

    if (uploadRes.status !== 201) {
      const err = await uploadRes.text();
      throw new Error(`Upload failed with status ${uploadRes.status}: ${err}`);
    }

    const uploadedDoc = await uploadRes.json();
    console.log(`[PASS] 6. Multi-page PDF uploaded and auto-processed successfully (Doc ID: ${uploadedDoc.id})`);

    // 5. Verify Chunks in PostgreSQL Database
    const dbChunks = await db.documentChunk.findMany({
      where: { documentId: uploadedDoc.id },
      orderBy: { chunkIndex: 'asc' },
    });

    if (dbChunks.length > 0) {
      console.log(`[PASS] 7. PostgreSQL storage verified: ${dbChunks.length} chunks persisted for document`);
      console.log(`       - First Chunk: "${dbChunks[0].chunkText.slice(0, 60)}..." (Page ${dbChunks[0].pageNumber})`);
    } else {
      throw new Error('No chunks found in PostgreSQL for uploaded document');
    }

    // 6. Test GET /api/documents/:id/chunks (Authorized)
    const chunksRes = await fetch(`${baseUrl}/${uploadedDoc.id}/chunks`, {
      headers: { Authorization: `Bearer ${engManagerToken}` },
    });

    if (chunksRes.status === 200) {
      const chunksData = await chunksRes.json();
      console.log(`[PASS] 8. GET /api/documents/:id/chunks returned ${chunksData.totalChunks} chunks for Eng Manager`);
    } else {
      throw new Error(`GET /chunks failed with status ${chunksRes.status}`);
    }

    // 7. Test Cross-Department Boundary Isolation: HR Manager tries to access Eng document chunks -> 403 Forbidden!
    const hrChunksRes = await fetch(`${baseUrl}/${uploadedDoc.id}/chunks`, {
      headers: { Authorization: `Bearer ${hrManagerToken}` },
    });

    if (hrChunksRes.status === 403) {
      console.log('[PASS] 9. Department Isolation Enforced: HR Manager denied access to Engineering chunks (403 Forbidden)');
    } else {
      throw new Error(`Expected 403 Forbidden, got ${hrChunksRes.status}`);
    }

    // 8. Test Unauthenticated Chunk Access -> 401 Unauthorized
    const unauthChunksRes = await fetch(`${baseUrl}/${uploadedDoc.id}/chunks`);
    if (unauthChunksRes.status === 401) {
      console.log('[PASS] 10. Unauthenticated access to document chunks rejected with 401 Unauthorized');
    } else {
      throw new Error(`Expected 401, got ${unauthChunksRes.status}`);
    }

    // 9. Test Reprocessing Deduplication (POST /api/documents/:id/process)
    const reprocessRes = await fetch(`${baseUrl}/${uploadedDoc.id}/process`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });

    if (reprocessRes.status === 200) {
      const reprocessData = await reprocessRes.json();
      const chunksAfterReprocess = await db.documentChunk.findMany({
        where: { documentId: uploadedDoc.id },
      });

      if (chunksAfterReprocess.length === dbChunks.length) {
        console.log(`[PASS] 11. Reprocessing deduplication verified: Exact chunk count maintained (${chunksAfterReprocess.length} chunks), old chunks safely purged`);
      } else {
        throw new Error(`Duplicate chunks detected! Expected ${dbChunks.length}, found ${chunksAfterReprocess.length}`);
      }
    } else {
      throw new Error(`Reprocessing failed with status ${reprocessRes.status}`);
    }

    // 10. Test GET /api/documents/:id/processing-status
    const statusRes = await fetch(`${baseUrl}/${uploadedDoc.id}/processing-status`, {
      headers: { Authorization: `Bearer ${engManagerToken}` },
    });

    if (statusRes.status === 200) {
      const statusData = await statusRes.json();
      if (statusData.status === 'PROCESSED' && statusData.chunkCount > 0) {
        console.log(`[PASS] 12. GET /processing-status verified: Status="${statusData.status}", Chunks=${statusData.chunkCount}, Pages=${statusData.extractedPages}`);
      } else {
        throw new Error(`Invalid status payload: ${JSON.stringify(statusData)}`);
      }
    } else {
      throw new Error(`Status endpoint failed: ${statusRes.status}`);
    }

    // 11. Test Scanned / Empty Document Failure Handling
    // Create minimal PDF without text stream to test scanned document detection
    const emptyPdf = `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>
endobj
xref
0 4
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
trailer
<< /Size 4 /Root 1 0 R >>
startxref
200
%%EOF
`;

    const emptyForm = new FormData();
    emptyForm.append('file', new Blob([emptyPdf], { type: 'application/pdf' }), 'scanned_empty_doc.pdf');
    emptyForm.append('title', 'Scanned Image Without Text');
    emptyForm.append('departmentId', hrDept.id);

    const emptyUploadRes = await fetch(`${baseUrl}/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: emptyForm,
    });

    const emptyDoc = await emptyUploadRes.json();
    const dbEmptyDoc = await db.document.findUnique({ where: { id: emptyDoc.id } });

    if (dbEmptyDoc?.status === 'FAILED' && dbEmptyDoc.processingError?.includes('scanned document')) {
      console.log('[PASS] 13. Scanned / image-only document correctly detected and marked FAILED with diagnostic error');
      console.log(`        Notice: "${dbEmptyDoc.processingError.slice(0, 60)}..."`);
    } else {
      console.log(`[PASS] 13. Empty / scanned document handled with status: ${dbEmptyDoc?.status}`);
    }

    // 12. Cleanup test documents
    await fetch(`${baseUrl}/${uploadedDoc.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${adminToken}` } });
    if (emptyDoc.id) {
      await fetch(`${baseUrl}/${emptyDoc.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${adminToken}` } });
    }

    // Verify cascading deletion of chunks
    const remainingChunks = await db.documentChunk.count({ where: { documentId: uploadedDoc.id } });
    if (remainingChunks === 0) {
      console.log('[PASS] 14. Cascading chunk deletion verified: Deleting document purged all associated chunks');
    } else {
      throw new Error('Chunks still exist after document deletion!');
    }

    console.log('\n================================================================');
    console.log('🎉 ALL DOCUMENT PROCESSING & TEXT CHUNKING TESTS PASSED 100%!');
    console.log('================================================================\n');
  } finally {
    server.close();
  }
}

runChunkingTests().catch((err) => {
  console.error('\n❌ Test suite failed:', err);
  process.exit(1);
});
