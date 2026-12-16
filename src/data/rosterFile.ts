export type RosterColumn = 'name' | 'team' | 'jobTitle' | 'officialEmail' | 'employeeCode' | 'skills' | 'weeklyCapacityHours' | 'manager' | 'serviceGroup';

export interface RosterFileTable {
  allocations?: RosterFileTable;
  headers: string[];
  rows: string[][];
  headerRow: number;
  mapping: Partial<Record<RosterColumn, number>>;
}

export const ROSTER_COLUMNS: { key: RosterColumn; label: string; required: boolean }[] = [
  { key: 'name', label: 'Employee name', required: true },
  { key: 'team', label: 'Department', required: true },
  { key: 'jobTitle', label: 'Designation', required: true },
  { key: 'officialEmail', label: 'Official work email', required: false },
  { key: 'employeeCode', label: 'Employee ID', required: false },
  { key:'manager',label:'Reporting Manager',required:false },
  { key:'serviceGroup',label:'Service group',required:false },
  { key: 'skills', label: 'Skills (comma-separated)', required: false },
  { key: 'weeklyCapacityHours', label: 'Weekly capacity hours', required: false },
];

const HEADER_ALIASES: Record<RosterColumn, string[]> = {
  name: ['name', 'employee', 'employeename', 'fullname', 'staffname'],
  team: ['team', 'department', 'dept', 'departmentname', 'teamname'],
  jobTitle: ['jobtitle', 'designation', 'title', 'position', 'role'],
  officialEmail: ['officialemail', 'officialworkemail', 'workemail', 'email', 'emailaddress', 'companyemail'],
  employeeCode: ['employeeid', 'employeecode', 'staffid', 'empid', 'code'],
  manager:['reportingmanager','reportingmanagerid','manager','managerid','reportsto','reportingto'],
  serviceGroup:['service','servicegroup','servicegroups','servicename','servicecategory'],
  skills: ['skills', 'skillset', 'expertise', 'competencies'],
  weeklyCapacityHours: ['weeklycapacityhours', 'capacityhours', 'availablehours', 'hoursperweek'],
};

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return String(value).trim();
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else cell += char;
      continue;
    }
    if (char === '"' && cell.length === 0) quoted = true;
    else if (char === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i++;
      row.push(cell.trim());
      cell = '';
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else cell += char;
  }
  if (quoted) throw new Error('The CSV file has an unclosed quoted field.');
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function parseXml(xml: string, label: string): XMLDocument {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error(`The XLSX ${label} XML is invalid.`);
  return doc;
}

function descendants(node: ParentNode, localName: string): Element[] {
  return Array.from(node.querySelectorAll('*')).filter((el) => el.localName === localName);
}

function columnIndex(ref: string): number {
  const letters = ref.match(/^[A-Z]+/i)?.[0].toUpperCase();
  if (!letters) return -1;
  let n = 0;
  for (const char of letters) n = n * 26 + char.charCodeAt(0) - 64;
  return n - 1;
}

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot read compressed XLSX files. Save the workbook as CSV and retry.');
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw' as CompressionFormat));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    throw new Error('Could not decompress the XLSX workbook. Save it as CSV and retry.');
  }
}

async function readXlsxEntries(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const min = Math.max(0, bytes.length - 65_557);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= min; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('The selected file is not a valid XLSX workbook.');
  const count = view.getUint16(eocd + 10, true);
  const directoryOffset = view.getUint32(eocd + 16, true);
  if (!count || count > 2_000) throw new Error('The XLSX workbook has no worksheets or too many archive entries.');
  const decoder = new TextDecoder();
  const entries = new Map<string, Uint8Array>();
  let offset = directoryOffset;
  let totalUncompressed = 0;
  for (let i = 0; i < count; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) throw new Error('The XLSX workbook archive is malformed.');
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    offset += 46 + nameLength + extraLength + commentLength;
    if (uncompressedSize > 15 * 1024 * 1024 || (totalUncompressed += uncompressedSize) > 20 * 1024 * 1024) {
      throw new Error('The XLSX workbook expands beyond the 20 MB import limit.');
    }
    if (name.endsWith('/')) continue;
    if (view.getUint32(localOffset, true) !== 0x04034b50) throw new Error('The XLSX workbook archive is malformed.');
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = bytes.subarray(dataStart, dataStart + compressedSize);
    if (dataStart + compressedSize > bytes.length) throw new Error('The XLSX workbook archive is truncated.');
    if (method === 0) entries.set(name, compressed.slice());
    else if (method === 8) entries.set(name, await inflateRaw(compressed));
    else throw new Error('The XLSX workbook uses an unsupported compression method.');
  }
  return entries;
}

async function parseXlsx(buffer: ArrayBuffer): Promise<RosterFileTable> {
  const entries = await readXlsxEntries(buffer);
  const decoder = new TextDecoder();
  const readText = (path: string) => {
    const bytes = entries.get(path);
    return bytes ? decoder.decode(bytes) : '';
  };
  const workbookXml = readText('xl/workbook.xml');
  const relationXml = readText('xl/_rels/workbook.xml.rels');
  if (!workbookXml || !relationXml) throw new Error('The XLSX workbook is missing its worksheet index.');
  const workbook = parseXml(workbookXml, 'workbook');
  const relations = parseXml(relationXml, 'relationships');
  const sheets=descendants(workbook,'sheet');
  const byName=(name:string)=>sheets.find(x=>headerKey(x.getAttribute('name')||'')===name);
  function readSheet(sheet:Element){
  if (!sheet) throw new Error('The XLSX workbook contains no sheets.');
  const relationId = sheet.getAttribute('r:id') || sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  const relation = descendants(relations, 'Relationship').find((item) => item.getAttribute('Id') === relationId);
  const target = relation?.getAttribute('Target')?.replace(/^\/xl\//,'xl/');
  if (!target || target.startsWith('/') || target.includes('..')) throw new Error('The XLSX worksheet path is invalid.');
  const sheetPath = target.startsWith('xl/') ? target : `xl/${target}`;
  const sheetXml = readText(sheetPath);
  if (!sheetXml) throw new Error('The first XLSX worksheet could not be read.');
  const sheetDoc = parseXml(sheetXml, 'worksheet');
  const sharedXml = readText('xl/sharedStrings.xml');
  const shared = sharedXml
    ? descendants(parseXml(sharedXml, 'shared strings'), 'si').map((item) => descendants(item, 't').map((t) => t.textContent || '').join(''))
    : [];
  return descendants(sheetDoc, 'row').map((rowNode) => {
    const row: string[] = [];
    for (const cell of descendants(rowNode, 'c')) {
      const col = columnIndex(cell.getAttribute('r') || '');
      if (col < 0 || col > 2_000) continue;
      const type = cell.getAttribute('t');
      const value = descendants(cell, 'v')[0]?.textContent || '';
      const text = type === 's' ? shared[Number(value)] || '' : type === 'inlineStr'
        ? descendants(cell, 't').map((part) => part.textContent || '').join('')
        : value;
      row[col] = text;
    }
    return Array.from({ length: row.length }, (_, i) => row[i] || '');
  }).filter((row) => row.some((c) => cellText(c).length > 0));
  }
  const employees=byName('employees');
  if(!employees&&sheets.length>1)throw Error('Choose a workbook with an Employees worksheet.');
  const result=detectRosterTable(readSheet(employees||sheets[0]));
  const reference=byName('projectallocation');
  if(reference)result.allocations=detectRosterTable(readSheet(reference));
  return result;
}

function headerKey(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function detectRosterTable(rows: string[][]): RosterFileTable {
  if (!rows.length) throw new Error('The selected file has no rows.');
  let headerRow = -1;
  let mapping: Partial<Record<RosterColumn, number>> = {};
  let best = 0;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const candidate: Partial<Record<RosterColumn, number>> = {};
    for (let j = 0; j < rows[i].length; j++) {
      const key = headerKey(rows[i][j]);
      for (const column of ROSTER_COLUMNS) {
        if (candidate[column.key] === undefined && HEADER_ALIASES[column.key].includes(key)) candidate[column.key] = j;
      }
    }
    const score = Number(candidate.employeeCode!==undefined)+Number(candidate.serviceGroup!==undefined)+Number(candidate.name !== undefined) + Number(candidate.team !== undefined) + Number(candidate.jobTitle !== undefined);
    if (score > best) { best = score; headerRow = i; mapping = candidate; }
  }
  if (headerRow < 0) throw new Error('Could not identify a header row. Add column headings or choose another sheet.');
  return {
    headers: rows[headerRow].map((value, i) => value || `Column ${i + 1}`),
    rows: rows.slice(headerRow + 1).map((row) => row.map(cellText)).filter((row) => row.some(Boolean)),
    headerRow,
    mapping,
  };
}

export async function readRosterFile(file: File): Promise<RosterFileTable> {
  if (file.size > 5 * 1024 * 1024) throw new Error('Choose a CSV or XLSX file smaller than 5 MB.');
  const name = file.name.toLowerCase();
  if(name.endsWith('.xlsx')||file.type==='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')return parseXlsx(await file.arrayBuffer());
  const rows = name.endsWith('.csv') || file.type === 'text/csv'
    ? parseCsv(await file.text())
      : name.endsWith('.json') || file.type === 'application/json'
        ? parseJsonRows(await file.text())
        : (() => { throw new Error('Choose a CSV, XLSX or JSON roster file.'); })();
  return detectRosterTable(rows);
}

function parseJsonRows(text: string): string[][] {
  let input: unknown;
  try { input = JSON.parse(text); } catch { throw new Error('The selected roster file is not valid JSON.'); }
  if (!Array.isArray(input) || !input.length || input.length > 10_000) throw new Error('Expected a non-empty JSON employee array.');
  const records = input as Record<string, unknown>[];
  const headers = [...new Set(records.flatMap((record) => Object.keys(record)))];
  return [headers, ...records.map((record) => headers.map((header) => cellText(record[header])))];
}
