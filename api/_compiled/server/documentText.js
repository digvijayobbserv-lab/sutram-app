// Text extraction for uploaded contracts: PDF and DOCX, with no third-party packages.
// Runs on the server only. Files are untrusted input: sizes, object counts and output
// length are capped, and nothing in a document is executed or followed.
import { inflateSync, inflateRawSync } from 'node:zlib';

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const MAX_TEXT_CHARS = 400_000;
const MAX_INFLATED_BYTES = 40 * 1024 * 1024;

export class DocumentError extends Error {
  status        ;
  constructor(message        , status = 422) {
    super(message);
    this.status = status;
  }
}

                                    
               
                                  
                       
                     
 

export function detectFormat(fileName        , mediaType        , bytes        )                                      {
  if (bytes.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (bytes.length > 4 && bytes.readUInt32LE(0) === 0x04034b50 && (/\.docx$/i.test(fileName) || /wordprocessingml/.test(mediaType))) return 'docx';
  if (bytes.length > 4 && bytes.readUInt32LE(0) === 0x04034b50) return 'docx';
  if (/^text\//.test(mediaType) || /\.(txt|md)$/i.test(fileName)) return 'text';
  return 'unknown';
}

export function extractDocumentText(fileName        , mediaType        , bytes        )                    {
  if (!bytes.length) throw new DocumentError('The uploaded file is empty.');
  if (bytes.length > MAX_DOCUMENT_BYTES) throw new DocumentError('The file is larger than 10 MB.', 413);
  const format = detectFormat(fileName, mediaType, bytes);
  if (format === 'pdf') return extractPdf(bytes);
  if (format === 'docx') return extractDocx(bytes);
  if (format === 'text') return { text: clean(bytes.toString('utf8')), format: 'text', pages: null, warnings: [] };
  if (/\.doc$/i.test(fileName)) throw new DocumentError('Old .doc files are not supported. Save the contract as PDF or DOCX and upload it again.', 415);
  throw new DocumentError('Upload the signed contract as a PDF or DOCX file.', 415);
}

function clean(text        )         {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_TEXT_CHARS);
}

// ---------------------------------------------------------------- DOCX

                                                                                                

function zipEntries(buf        )             {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new DocumentError('The DOCX file is damaged (no zip directory).');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out             = [];
  for (let i = 0; i < count && i < 5000; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new DocumentError('The DOCX file is damaged (bad zip entry).');
    const method = buf.readUInt16LE(p + 10);
    const compressedSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    out.push({ name: buf.subarray(p + 46, p + 46 + nameLen).toString('utf8'), method, compressedSize, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function zipRead(buf        , e          )         {
  const p = e.localOffset;
  if (p + 30 > buf.length || buf.readUInt32LE(p) !== 0x04034b50) throw new DocumentError('The DOCX file is damaged (bad local header).');
  const start = p + 30 + buf.readUInt16LE(p + 26) + buf.readUInt16LE(p + 28);
  const data = buf.subarray(start, start + e.compressedSize);
  if (e.method === 0) return data;
  if (e.method === 8) return inflateRawSync(data, { maxOutputLength: MAX_INFLATED_BYTES });
  throw new DocumentError('The DOCX file uses an unsupported compression method.');
}

function xmlDecode(s        )         {
  return s
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n        ) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n        ) => String.fromCodePoint(Number.parseInt(n, 16)))
    .replace(/&amp;/g, '&');
}

/** Word XML to plain text: paragraphs become lines, table cells are separated by " | ". */
export function wordXmlToText(xml        )         {
  return xmlDecode(xml
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<w:(br|cr)\b[^>]*\/>/g, '\n')
    .replace(/<\/w:tc>/g, ' | ')
    .replace(/<\/w:tr>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<w:delText\b[^>]*>[\s\S]*?<\/w:delText>/g, '')
    .replace(/<w:instrText\b[^>]*>[\s\S]*?<\/w:instrText>/g, '')
    .replace(/<[^>]+>/g, ''))
    .replace(/ \| \n/g, '\n');
}

function extractDocx(buf        )                    {
  const entries = zipEntries(buf);
  const main = entries.find((e) => e.name === 'word/document.xml');
  if (!main) throw new DocumentError('This file is not a Word document (word/document.xml is missing).');
  const parts = [main, ...entries.filter((e) => /^word\/(header|footer|footnotes)\d*\.xml$/.test(e.name))];
  const warnings           = [];
  const text = parts.map((e) => wordXmlToText(zipRead(buf, e).toString('utf8'))).join('\n');
  const out = clean(text);
  if (out.length < 40) throw new DocumentError('The Word document has no readable text.');
  if (entries.some((e) => e.name.startsWith('word/media/'))) warnings.push('The document contains images; text inside images (for example a scanned signature page) was not read.');
  return { text: out, format: 'docx', pages: null, warnings };
}

// ---------------------------------------------------------------- PDF

                                                           

/** Find the end of a << ... >> dictionary starting at `start` (which points at "<<"). */
function dictEnd(s        , start        )         {
  let depth = 0;
  for (let i = start; i < s.length - 1; i++) {
    const c = s[i];
    if (c === '(') { // skip literal strings, which may contain << or >>
      let esc = false; let level = 0;
      for (; i < s.length; i++) {
        const d = s[i];
        if (esc) { esc = false; continue; }
        if (d === '\\') esc = true;
        else if (d === '(') level++;
        else if (d === ')') { level--; if (level === 0) break; }
      }
      continue;
    }
    if (c === '<' && s[i + 1] === '<') { depth++; i++; continue; }
    if (c === '>' && s[i + 1] === '>') { depth--; i++; if (depth === 0) return i + 1; }
  }
  return s.length;
}

function decodeStream(dict        , raw        )                {
  const filters = [...(dict.match(/\/Filter\s*(\[[^\]]*\]|\/\w+)/)?.[1] || '').matchAll(/\/(\w+)/g)].map((m) => m[1]);
  let data = raw;
  for (const f of filters) {
    if (f === 'FlateDecode' || f === 'Fl') {
      try { data = inflateSync(data, { maxOutputLength: MAX_INFLATED_BYTES }); }
      catch {
        try { data = inflateRawSync(data.subarray(2), { maxOutputLength: MAX_INFLATED_BYTES }); } catch { return null; }
      }
    } else return null; // images (DCT, JPX), LZW and other filters carry no text we can read here
  }
  if (/\/DecodeParms[\s\S]*?\/Predictor\s+(1[0-5])/.test(dict)) return null; // xref streams; not text
  return data;
}

function parsePdfObjects(buf        )                         {
  const s = buf.toString('latin1');
  const objects = new Map                   ();
  const re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m                        ;
  let guard = 0;
  while ((m = re.exec(s)) && guard++ < 200_000) {
    const num = Number(m[1]);
    let p = m.index + m[0].length;
    while (p < s.length && /\s/.test(s[p])) p++;
    let dict = '';
    let stream                = null;
    if (s.startsWith('<<', p)) {
      const end = dictEnd(s, p);
      dict = s.slice(p, end);
      let q = end;
      while (q < s.length && /\s/.test(s[q])) q++;
      if (s.startsWith('stream', q)) {
        let dataStart = q + 6;
        if (s[dataStart] === '\r') dataStart++;
        if (s[dataStart] === '\n') dataStart++;
        const lenMatch = dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
        let dataEnd = lenMatch ? dataStart + Number(lenMatch[1]) : -1;
        if (dataEnd < 0 || dataEnd > s.length || !/^\s*endstream/.test(s.slice(dataEnd, dataEnd + 20))) {
          dataEnd = s.indexOf('endstream', dataStart);
          if (dataEnd < 0) dataEnd = s.length;
          while (dataEnd > dataStart && (s[dataEnd - 1] === '\n' || s[dataEnd - 1] === '\r')) dataEnd--;
        }
        stream = buf.subarray(dataStart, dataEnd);
        re.lastIndex = dataEnd;
      } else re.lastIndex = end;
    } else {
      const end = s.indexOf('endobj', p);
      dict = s.slice(p, end < 0 ? p + 200 : end).trim();
    }
    objects.set(num, { dict, stream });
  }
  // Objects packed inside object streams (PDF 1.5+, used by Word's PDF export).
  for (const obj of [...objects.values()]) {
    if (!/\/Type\s*\/ObjStm/.test(obj.dict) || !obj.stream) continue;
    const data = decodeStream(obj.dict, obj.stream);
    if (!data) continue;
    const text = data.toString('latin1');
    const n = Number(obj.dict.match(/\/N\s+(\d+)/)?.[1] || 0);
    const first = Number(obj.dict.match(/\/First\s+(\d+)/)?.[1] || 0);
    const header = text.slice(0, first).trim().split(/\s+/).map(Number);
    for (let i = 0; i < n && i * 2 + 1 < header.length; i++) {
      const num = header[i * 2];
      const start = first + header[i * 2 + 1];
      const end = i + 1 < n ? first + header[(i + 1) * 2 + 1] : text.length;
      if (!objects.has(num)) objects.set(num, { dict: text.slice(start, end).trim(), stream: null });
    }
  }
  return objects;
}

function refOf(value                    )                {
  const m = value?.match(/^\s*(\d+)\s+\d+\s+R/);
  return m ? Number(m[1]) : null;
}

/** Value of /Key in a dictionary string: a nested dict, an array, a reference or a name. */
function dictValue(dict        , key        )                     {
  const re = new RegExp(`/${key}(?![A-Za-z0-9])\\s*`, 'g');
  const m = re.exec(dict);
  if (!m) return undefined;
  const p = m.index + m[0].length;
  if (dict.startsWith('<<', p)) return dict.slice(p, dictEnd(dict, p));
  if (dict[p] === '[') return dict.slice(p, dict.indexOf(']', p) + 1);
  const ref = dict.slice(p).match(/^\d+\s+\d+\s+R/);
  if (ref) return ref[0];
  return dict.slice(p).match(/^\/?[^\s/<>[\]()]+/)?.[0];
}

function resolveDict(objects                        , value                    )         {
  const ref = refOf(value);
  if (ref !== null) return objects.get(ref)?.dict || '';
  return value || '';
}

                                

function hexToString(hex        )         {
  let out = '';
  for (let i = 0; i + 3 < hex.length + 0; i += 4) out += String.fromCharCode(Number.parseInt(hex.slice(i, i + 4), 16));
  if (hex.length === 2) out = String.fromCharCode(Number.parseInt(hex, 16));
  return out;
}

export function parseToUnicode(text        )                               {
  const map       = new Map();
  let bytes = 1;
  const range = text.match(/begincodespacerange\s*<([0-9a-fA-F]+)>/);
  if (range && range[1].length >= 4) bytes = 2;
  for (const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) map.set(Number.parseInt(m[1], 16), hexToString(m[2]));
  }
  for (const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]*>|\[[^\]]*\])/g)) {
      const lo = Number.parseInt(m[1], 16);
      const hi = Math.min(Number.parseInt(m[2], 16), lo + 65_535);
      if (m[3].startsWith('[')) {
        const items = [...m[3].matchAll(/<([0-9a-fA-F]*)>/g)].map((x) => hexToString(x[1]));
        for (let c = lo; c <= hi && c - lo < items.length; c++) map.set(c, items[c - lo]);
      } else {
        const base = m[3].slice(1, -1);
        const start = Number.parseInt(base.slice(-4) || base, 16);
        const prefix = hexToString(base.slice(0, Math.max(0, base.length - 4)));
        for (let c = lo; c <= hi; c++) map.set(c, prefix + String.fromCharCode(start + (c - lo)));
      }
    }
  }
  return { map, bytes };
}

                                                       

function fontsFor(objects                        , resources        , cache                       )                        {
  const fonts = new Map                  ();
  const fontDict = resolveDict(objects, dictValue(resources, 'Font'));
  for (const m of fontDict.matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) {
    const num = Number(m[2]);
    let info = cache.get(num);
    if (!info) {
      const font = objects.get(num);
      info = { cmap: null, bytes: 1 };
      if (font) {
        if (/\/Subtype\s*\/Type0/.test(font.dict) || /Identity-H|Identity-V/.test(font.dict)) info.bytes = 2;
        const tu = refOf(dictValue(font.dict, 'ToUnicode'));
        const stream = tu !== null ? objects.get(tu) : undefined;
        const data = stream?.stream ? decodeStream(stream.dict, stream.stream) : null;
        if (data) {
          const parsed = parseToUnicode(data.toString('latin1'));
          info.cmap = parsed.map;
          info.bytes = parsed.bytes;
        }
      }
      cache.set(num, info);
    }
    fonts.set(m[1], info);
  }
  return fonts;
}

function decodeLiteral(raw        )         {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c !== '\\') { out += c; continue; }
    const n = raw[++i];
    if (n === undefined) break;
    if (n === 'n') out += '\n';
    else if (n === 'r') out += '\r';
    else if (n === 't') out += '\t';
    else if (n === 'b') out += '\b';
    else if (n === 'f') out += '\f';
    else if (/[0-7]/.test(n)) {
      let oct = n;
      while (oct.length < 3 && /[0-7]/.test(raw[i + 1] || '')) oct += raw[++i];
      out += String.fromCharCode(Number.parseInt(oct, 8) & 0xff);
    } else if (n === '\r' || n === '\n') { if (n === '\r' && raw[i + 1] === '\n') i++; }
    else out += n;
  }
  return out;
}

/** WinAnsi bytes that differ from Latin-1 (quotes, dashes, bullet, euro). */
const WIN_ANSI                         = { 0x80: '€', 0x85: '…', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x99: '™' };

function showText(bytes        , font                      )         {
  if (font?.cmap && font.cmap.size) {
    let out = '';
    const step = font.bytes;
    for (let i = 0; i + step <= bytes.length; i += step) {
      const code = step === 2 ? (bytes.charCodeAt(i) << 8) | bytes.charCodeAt(i + 1) : bytes.charCodeAt(i);
      out += font.cmap.get(code) ?? '';
    }
    return out;
  }
  if (font?.bytes === 2) return ''; // CID font without a Unicode map: glyph numbers, not text
  let out = '';
  for (const ch of bytes) { const c = ch.charCodeAt(0); out += WIN_ANSI[c] ?? ch; }
  return out;
}

/** Interpret the text operators of one content stream. */
export function contentStreamText(content        , fonts                       )         {
  let out = '';
  let font                      ;
  let lastY                = null;
  let lastX = 0;
  let fontSize = 10;
  let scale = 1;
  let runChars = 0; // characters shown since the last text positioning, to estimate where the run ended
  const operands           = [];
  const push = (t        ) => { out += t; runChars += t.length; };
  const newline = () => { if (!out.endsWith('\n')) out += '\n'; };
  const tokenRe = /\((?:\\[\s\S]|[^\\()]|\((?:\\[\s\S]|[^\\()])*\))*\)|<[0-9A-Fa-f\s]*>|\[|\]|\/[^\s/<>[\]()]+|[+-]?\d*\.?\d+|[A-Za-z'"*]+|<<|>>/g;
  const stack             = [];
  let m                        ;
  while ((m = tokenRe.exec(content))) {
    const tok = m[0];
    if (tok === '[') { stack.push([]); continue; }
    if (tok === ']') { const arr = stack.pop() || []; operands.push('\u0000ARR' + JSON.stringify(arr)); continue; }
    if (stack.length) { stack[stack.length - 1].push(tok); continue; }
    if (tok[0] === '(' || (tok[0] === '<' && tok !== '<<') || tok[0] === '/' || /^[+-]?\d*\.?\d+$/.test(tok)) { operands.push(tok); continue; }
    const str = (t        )         => {
      if (t[0] === '(') return decodeLiteral(t.slice(1, -1));
      const hex = t.slice(1, -1).replace(/\s+/g, '');
      let s = '';
      for (let i = 0; i < hex.length; i += 2) s += String.fromCharCode(Number.parseInt(hex.slice(i, i + 2).padEnd(2, '0'), 16));
      return s;
    };
    switch (tok) {
      case 'Tf': font = fonts.get((operands[operands.length - 2] || '').slice(1)); fontSize = Math.abs(Number(operands[operands.length - 1] || 10)) || 10; break;
      case 'Tj': push(showText(str(operands[operands.length - 1] || '()'), font)); break;
      case "'": case '"': newline(); push(showText(str(operands[operands.length - 1] || '()'), font)); break;
      case 'TJ': {
        const arr           = JSON.parse((operands[operands.length - 1] || '\u0000ARR[]').slice(4));
        for (const item of arr) {
          if (item[0] === '(' || item[0] === '<') push(showText(str(item), font));
          else if (Number(item) < -180 && !out.endsWith(' ')) push(' ');
        }
        break;
      }
      case 'Td': case 'TD': {
        const ty = Number(operands[operands.length - 1] || 0);
        const tx = Number(operands[operands.length - 2] || 0);
        if (Math.abs(ty) > 0.5) newline();
        else if (tx > 0 && !out.endsWith(' ') && !out.endsWith('\n')) push(' ');
        break;
      }
      case 'Tm': {
        const y = Number(operands[operands.length - 1] || 0);
        const x = Number(operands[operands.length - 2] || 0);
        const a = Math.abs(Number(operands[operands.length - 6] || 1)) || 1;
        if (lastY !== null && Math.abs(y - lastY) > 0.5) newline();
        else if (lastY !== null && !out.endsWith(' ') && !out.endsWith('\n')) {
          // Same line: add a space only when the gap is wider than the text already shown would explain.
          const size = fontSize * scale;
          const expectedEnd = lastX + runChars * size * 0.5;
          if (x - expectedEnd > size * 0.3) out += ' ';
        }
        lastY = y;
        lastX = x;
        scale = a;
        runChars = 0;
        break;
      }
      case 'T*': newline(); break;
      case 'ET': break; // word runs are often split across text blocks; spacing comes from positions
      default: break;
    }
    operands.length = 0;
  }
  return out;
}

function pageList(objects                        )           {
  const root = [...objects.values()].find((o) => /\/Type\s*\/Catalog/.test(o.dict));
  const pagesRef = root ? refOf(dictValue(root.dict, 'Pages')) : null;
  const out           = [];
  const seen = new Set        ();
  const walk = (num        ) => {
    if (seen.has(num) || out.length > 2000) return;
    seen.add(num);
    const node = objects.get(num);
    if (!node) return;
    if (/\/Type\s*\/Pages\b/.test(node.dict)) {
      for (const k of (dictValue(node.dict, 'Kids') || '').matchAll(/(\d+)\s+\d+\s+R/g)) walk(Number(k[1]));
    } else if (/\/Type\s*\/Page\b/.test(node.dict)) out.push(num);
  };
  if (pagesRef !== null) walk(pagesRef);
  if (!out.length) for (const [num, o] of objects) if (/\/Type\s*\/Page\b/.test(o.dict)) out.push(num);
  return out;
}

/** Resources may be inherited from a parent /Pages node. */
function pageResources(objects                        , pageNum        )         {
  let num                = pageNum;
  for (let depth = 0; num !== null && depth < 32; depth++) {
    const node = objects.get(num);
    if (!node) break;
    const res = dictValue(node.dict, 'Resources');
    if (res) return resolveDict(objects, res);
    num = refOf(dictValue(node.dict, 'Parent'));
  }
  return '';
}

function extractPdf(buf        )                    {
  if (/\/Encrypt\s/.test(buf.subarray(Math.max(0, buf.length - 4096)).toString('latin1')) || /\/Encrypt\s+\d+\s+\d+\s+R/.test(buf.toString('latin1'))) {
    throw new DocumentError('This PDF is password-protected or encrypted. Upload an unlocked copy.');
  }
  const objects = parsePdfObjects(buf);
  const pages = pageList(objects);
  const fontCache = new Map                  ();
  const parts           = [];
  for (const pageNum of pages) {
    const page = objects.get(pageNum) ;
    const fonts = fontsFor(objects, pageResources(objects, pageNum), fontCache);
    const contents = dictValue(page.dict, 'Contents') || '';
    const refs = [...contents.matchAll(/(\d+)\s+\d+\s+R/g)].map((x) => Number(x[1]));
    let pageText = '';
    for (const ref of refs) {
      const obj = objects.get(ref);
      if (!obj?.stream) continue;
      const data = decodeStream(obj.dict, obj.stream);
      if (data) pageText += contentStreamText(data.toString('latin1'), fonts) + '\n';
    }
    parts.push(pageText);
  }
  const text = clean(parts.join('\n\n'));
  const warnings           = [];
  const letters = (text.match(/[A-Za-z]/g) || []).length;
  if (letters < 40 * Math.max(1, Math.min(pages.length, 3))) {
    throw new DocumentError('No readable text was found in this PDF. It may be a scanned image. Upload the original DOCX or a text-based PDF; scanned contracts need OCR, which is not available yet.');
  }
  const empty = parts.filter((p) => (p.match(/[A-Za-z]/g) || []).length < 20).length;
  if (empty) warnings.push(`${empty} of ${pages.length} page(s) had no readable text (possibly scanned pages or signature images). Check those pages manually.`);
  return { text, format: 'pdf', pages: pages.length || null, warnings };
}


//# sourceURL=server\documentText.ts