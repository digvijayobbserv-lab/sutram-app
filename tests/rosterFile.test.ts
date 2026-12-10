import test from 'node:test';
import assert from 'node:assert/strict';
import { detectRosterTable, parseCsv } from '../src/data/rosterFile.ts';

test('CSV parser handles quoted commas, escaped quotes and CRLF rows', () => {
  assert.deepEqual(parseCsv('Name,Department,Designation,Email\r\n"Patel, Asha","People & Culture","HR ""Partner""",asha@example.com\r\n'), [
    ['Name', 'Department', 'Designation', 'Email'],
    ['Patel, Asha', 'People & Culture', 'HR "Partner"', 'asha@example.com'],
  ]);
});

test('header detection maps employee fields and leaves unverified optional columns unmapped', () => {
  const table = detectRosterTable([
    ['Employee Name', 'Department', 'Designation', 'Official Work Email', 'Office'],
    ['Asha Patel', 'People & Culture', 'HR Partner', 'asha@example.com', 'Mumbai'],
  ]);
  assert.equal(table.headerRow, 0);
  assert.deepEqual(table.mapping, { name: 0, team: 1, jobTitle: 2, officialEmail: 3 });
  assert.deepEqual(table.rows, [['Asha Patel', 'People & Culture', 'HR Partner', 'asha@example.com', 'Mumbai']]);
});

test('column mapping supports unfamiliar but readable spreadsheet headings', () => {
  const table = detectRosterTable([
    ['Colleague', 'Function', 'Position'],
    ['Asha Patel', 'Content', 'Writer'],
  ]);
  assert.deepEqual(table.mapping, { jobTitle: 2 });
  assert.deepEqual(table.headers, ['Colleague', 'Function', 'Position']);
});
