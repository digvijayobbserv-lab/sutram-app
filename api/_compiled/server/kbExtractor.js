/**
 * server/kbExtractor.ts
 * Extracts clean text from uploaded PDF, DOCX, TXT, and Markdown documents
 * for indexing inside Sutram's Central Business Knowledge Base. Zero external paid APIs.
 */
import zlib from 'node:zlib';

function extractTextFromDocxZip(buf        )         {
  // Scan ZIP local file headers (PK\x03\x04) for word/document.xml
  let offset = 0;
  while (offset + 30 <= buf.length) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) break;
    const method = buf.readUInt16LE(offset + 8);
    const compSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const entryName = buf.subarray(nameStart, nameStart + nameLen).toString('utf8');

    if (entryName === 'word/document.xml' && compSize > 0 && dataStart + compSize <= buf.length) {
      const compressed = buf.subarray(dataStart, dataStart + compSize);
      const xmlBytes =
        method === 0 ? compressed
        : method === 8 ? zlib.inflateRawSync(compressed)
        : Buffer.alloc(0);
      const xmlStr = xmlBytes.toString('utf8');
      return xmlStr
        .replace(/<\/w:p>/gi, '\n')
        .replace(/<\/w:tr>/gi, '\n')
        .replace(/<w:tab\/>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }
    if (compSize === 0 && buf.subarray(dataStart).includes(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
      const nextSig = buf.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), dataStart);
      if (nextSig <= offset) break;
      offset = nextSig;
    } else {
      offset = dataStart + compSize;
    }
  }
  return '';
}

export async function extractKnowledgeDocumentText(params   
                   
                 
 )                                                                     {
  const lower = String(params.filename || '').toLowerCase();
  const ext = lower.endsWith('.pdf')
    ? 'pdf'
    : lower.endsWith('.docx')
      ? 'docx'
      : lower.endsWith('.md') || lower.endsWith('.markdown')
        ? 'md'
        : 'txt';

  const bytes = Buffer.from(String(params.base64 || ''), 'base64');
  if (!bytes.length) throw new Error('Uploaded document is empty.');

  if (ext === 'txt' || ext === 'md') {
    const text = bytes.toString('utf8').replace(/\0/g, '').trim();
    if (!text) throw new Error('Text/Markdown file contains no readable content.');
    return { fileType: ext, text: text.slice(0, 80000) };
  }

  if (ext === 'docx') {
    const text = extractTextFromDocxZip(bytes);
    if (!text) throw new Error('Could not extract text from DOCX (expected word/document.xml).');
    return { fileType: 'docx', text: text.slice(0, 80000) };
  }

  // PDF text extraction via pdfjs-dist
  if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('Invalid PDF signature.');
  }
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loading = getDocument({ data: new Uint8Array(bytes), verbosity: 0, isEvalSupported: false });
  try {
    const pdf = await loading.promise;
    const pages           = [];
    const limit = Math.min(pdf.numPages, 40);
    for (let i = 1; i <= limit; i++) {
      const p = await pdf.getPage(i);
      const tc = await p.getTextContent();
      const pageTxt = tc.items.map((v     ) => (v.str || '') + (v.hasEOL ? '\n' : ' ')).join('');
      pages.push(pageTxt);
      p.cleanup();
    }
    const text = pages.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!text) throw new Error('No extractable text found in PDF.');
    return { fileType: 'pdf', text: text.slice(0, 80000) };
  } finally {
    await loading.destroy();
  }
}


//# sourceURL=server\kbExtractor.ts