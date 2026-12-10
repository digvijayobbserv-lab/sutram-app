import type { EmployeeRosterEntry, ID } from '../core/types.ts';
import { AppError, transact } from './store.ts';
import { uid } from '../core/util.ts';

export function parseRoster(value: unknown): EmployeeRosterEntry[] {
  if (!Array.isArray(value) || !value.length || value.length > 10000) throw new AppError('Expected a non-empty JSON array of at most 10,000 employees.');
  const seenEmails = new Set<string>();
  const seenNames = new Set<string>();
  return value.map((r: unknown) => {
    if (!r || typeof r !== 'object') throw new AppError('Invalid employee record.');
    const o = r as Record<string, unknown>;
    for (const k of ['name','team','jobTitle']) if (typeof o[k] !== 'string' || !(o[k] as string).trim() || (o[k] as string).length > 200) throw new AppError('Each record needs name, team and jobTitle.');
    const row: EmployeeRosterEntry = { id: uid('employee'), name: (o.name as string).trim(), team: (o.team as string).trim(), jobTitle: (o.jobTitle as string).trim() };
    const email = o.officialEmail;
    if (email != null && email !== '' && (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) throw new AppError('Invalid official work email.');
    if (typeof email === 'string' && email.trim()) row.officialEmail = email.trim().toLowerCase();
    for (const key of ['employeeCode'] as const) {
      const field = o[key];
      if (field != null && field !== '') {
        if (typeof field !== 'string' || field.trim().length > 100) throw new AppError('Employee ID must be 100 characters or fewer.');
        row[key] = field.trim();
      }
    }
    if (o.skills != null && o.skills !== '') {
      const skills = Array.isArray(o.skills) ? o.skills : typeof o.skills === 'string' ? o.skills.split(',') : null;
      if (!skills || skills.length > 30 || skills.some((skill) => typeof skill !== 'string' || skill.trim().length > 80)) {
        throw new AppError('Skills must be a comma-separated list of at most 30 items.');
      }
      row.skills = [...new Set(skills.map((skill) => skill.trim()).filter(Boolean))];
    }
    if (o.weeklyCapacityHours != null && o.weeklyCapacityHours !== '') {
      const capacity = Number(o.weeklyCapacityHours);
      if (!Number.isFinite(capacity) || capacity <= 0 || capacity > 168) throw new AppError('Weekly capacity must be between 1 and 168 hours.');
      row.weeklyCapacityHours = capacity;
    }
    const nameKey = `name:${normalized(row.name)}|${normalized(row.team)}|${normalized(row.jobTitle)}`;
    if (seenNames.has(nameKey) || (row.officialEmail && seenEmails.has(normalized(row.officialEmail)))) throw new AppError('Duplicate employee row.');
    seenNames.add(nameKey);
    if (row.officialEmail) seenEmails.add(normalized(row.officialEmail));
    return row;
  });
}

function normalized(value: string | undefined): string {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function rosterIdentity(row: EmployeeRosterEntry): string {
  const email = normalized(row.officialEmail);
  return email ? `email:${email}` : `name:${normalized(row.name)}|${normalized(row.team)}|${normalized(row.jobTitle)}`;
}

export function findRosterDuplicate(existing: EmployeeRosterEntry[], incoming: EmployeeRosterEntry): EmployeeRosterEntry | undefined {
  const email = normalized(incoming.officialEmail);
  if (email) {
    const match = existing.find((row) => normalized(row.officialEmail) === email);
    if (match) return match;
  }
  const name = normalized(incoming.name);
  const team = normalized(incoming.team);
  const title = normalized(incoming.jobTitle);
  return existing.find((row) => normalized(row.name) === name && normalized(row.team) === team && normalized(row.jobTitle) === title);
}

export interface RosterImportSummary {
  added: number;
  updated: number;
  skipped: number;
}

export function importRoster(actorId: ID, value: unknown, duplicateMode: 'skip' | 'update' = 'skip'): RosterImportSummary {
  return transact(db => {
    const actor = db.users.find(u => u.id === actorId && u.active && u.role === 'super_admin' && u.agencyId);
    if (!actor || db.agencies.find((agency) => agency.id === actor.agencyId)?.name !== 'Opositive') {
      throw new AppError('The private Opositive employee import is available only in the registered Opositive agency workspace.', 'forbidden');
    }
    const incoming = parseRoster(value);
    const current = db.employeeRoster || [];
    const agencyRows = current.filter((row) => row.agencyId === actor.agencyId);
    const summary: RosterImportSummary = { added: 0, updated: 0, skipped: 0 };
    const merged = [...current];
    for (const row of incoming) {
      const duplicate = findRosterDuplicate(agencyRows, row);
      if (duplicate) {
        if (duplicateMode === 'skip') { summary.skipped++; continue; }
        const linkedUser = db.users.find((user) => user.employeeId === duplicate.id);
        if (linkedUser && row.officialEmail && linkedUser.email.toLowerCase() !== row.officialEmail.toLowerCase()) {
          throw new AppError('A linked employee email cannot be changed through directory import. Update and verify the account separately.');
        }
        const index = merged.findIndex((entry) => entry === duplicate || (
          entry.agencyId === actor.agencyId && rosterIdentity(entry) === rosterIdentity(duplicate)
        ));
        if (index >= 0) merged[index] = { ...duplicate, ...row, id: duplicate.id, agencyId: actor.agencyId! };
        summary.updated++;
      } else {
        const saved = { ...row, agencyId: actor.agencyId! };
        merged.push(saved);
        agencyRows.push(saved);
        summary.added++;
      }
    }
    db.employeeRoster = merged;
    return summary;
  });
}
