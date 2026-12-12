import { emptyDB } from './empty.ts';
import { transact, AppError } from './store.ts';
import { isValidEmail, isValidUrl, uid } from '../core/util.ts';
import type { Agency, AgencyPlan, AgencyStatus, DB, User } from '../core/types.ts';
import type { WebsiteResearch } from '../core/research.ts';

export function createEmptyPlatformDB(): DB {
  return emptyDB();
}

export function initializeLocalPlatformOwner(name: string, email: string, password: string): User {
  if (!name.trim() || !isValidEmail(email.trim()) || password.length < 8) {
    throw new AppError('Enter your name, a valid email and a unique local password of at least 8 characters.');
  }
  return transact((db) => {
    if (db.users.some((user) => user.role === 'platform_owner' && !user.agencyId)) {
      throw new AppError('Sutram Product Owner setup is already complete.');
    }
    const t = new Date().toISOString();
    const user: User = {
      id: uid('platform_admin'),
      createdAt: t,
      updatedAt: t,
      createdBy: null,
      updatedBy: null,
      agencyId: null,
      clientId: null,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      demoPassword: password,
      role: 'platform_owner',
      employeeCode: null,
      designation: 'Sutram Product Owner',
      department: 'Management',
      teamId: null,
      managerId: null,
      companyId: null,
      phone: '',
      active: true,
      color: '#c81020',
    };
    db.users.push(user);
    return user;
  });
}

export interface RegisterAgencyInput {
  name: string;
  legalName: string;
  website: string;
  industry: string;
  administratorName: string;
  workEmail: string;
  phone: string;
  country: string;
  timeZone: string;
  currency: string;
  logoDataUrl: string;
  logoUrl?: string;
  websiteResearch?: WebsiteResearch;
  plan: AgencyPlan;
  status: AgencyStatus;
  localPassword: string;
}

export function registerAgency(actorId: string, input: RegisterAgencyInput): Agency {
  return transact((db) => {
    const actor = db.users.find((user) => user.id === actorId && user.active);
    if (!actor || actor.role !== 'platform_owner' || actor.agencyId) {
      throw new AppError('Only the Sutram Product Owner can register agencies.', 'forbidden');
    }
    return createAgency(db, actorId, input);
  });
}

// Local rehearsal only. Self-registration cannot select a plan or grant platform access.
export function registerLocalTrial(input: Pick<RegisterAgencyInput, 'name' | 'website' | 'administratorName' | 'workEmail' | 'phone' | 'localPassword'>): User {
  return transact((db) => {
    const adminId = uid('agency_admin');
    const agency = createAgency(db, adminId, {
      name: input.name, legalName: input.name, website: input.website, industry: 'Agency',
      administratorName: input.administratorName, workEmail: input.workEmail, phone: input.phone,
      localPassword: input.localPassword, logoDataUrl: '', country: 'India', currency: 'INR',
      timeZone: 'Asia/Kolkata', plan: 'Trial', status: 'Active',
    }, adminId);
    return db.users.find((u) => u.agencyId === agency.id && u.id === adminId)!;
  });
}

function createAgency(db: DB, actorId: string, input: RegisterAgencyInput, adminId = uid('agency_admin')): Agency {
    const required: ['name' | 'legalName' | 'industry' | 'administratorName' | 'country' | 'timeZone' | 'currency', string][] = [
      ['name', 'Agency name'], ['legalName', 'Legal company name'], ['industry', 'Industry'],
      ['administratorName', 'Administrator name'], ['country', 'Country'], ['timeZone', 'Time zone'],
      ['currency', 'Currency'],
    ];
    for (const [key, label] of required) {
      if (!input[key]?.trim()) throw new AppError(`${label} is required.`, 'validation', key);
    }
    if (!isValidUrl(input.website)) throw new AppError('Enter a valid agency website URL.', 'validation', 'website');
    if (!isValidEmail(input.workEmail)) throw new AppError('Enter a valid official work email.', 'validation', 'workEmail');
    if (!input.phone.trim()) throw new AppError('Phone number is required.', 'validation', 'phone');
    if (!/^[A-Z]{3}$/.test(input.currency.trim().toUpperCase())) {
      throw new AppError('Enter a three-letter ISO currency code.', 'validation', 'currency');
    }
    if (input.localPassword.length < 8) {
      throw new AppError('Use a unique local rehearsal password of at least 8 characters.', 'validation', 'localPassword');
    }
    if (!['Trial', 'Starter', 'Growth', 'Scale', 'Enterprise'].includes(input.plan)) {
      throw new AppError('Select a supported subscription plan.', 'validation', 'plan');
    }
    if (!['Active', 'Suspended'].includes(input.status)) {
      throw new AppError('Select a supported account status.', 'validation', 'status');
    }
    try {
      new Intl.DateTimeFormat('en', { timeZone: input.timeZone.trim() });
    } catch {
      throw new AppError('Select a valid time zone.', 'validation', 'timeZone');
    }
    if (input.logoDataUrl && (!/^data:image\/(?:png|jpeg|webp|svg\+xml);base64,/.test(input.logoDataUrl) || input.logoDataUrl.length > 3_000_000)) {
      throw new AppError('Upload a supported agency logo smaller than 2 MB.', 'validation', 'logo');
    }
    if (db.agencies.some((agency) => agency.name.toLowerCase() === input.name.trim().toLowerCase())) {
      throw new AppError('An agency with this name is already registered.', 'validation', 'name');
    }
    if (db.users.some((user) => user.email.toLowerCase() === input.workEmail.trim().toLowerCase())) {
      throw new AppError('An account already uses this work email.', 'validation', 'workEmail');
    }

    const t = new Date().toISOString();
    const agencyId = uid('agency');
    const agency: Agency = {
      id: agencyId,
      createdAt: t,
      updatedAt: t,
      createdBy: actorId,
      updatedBy: actorId,
      agencyId: null,
      name: input.name.trim(),
      legalName: input.legalName.trim(),
      website: input.website.trim(),
      industry: input.industry.trim(),
      administratorName: input.administratorName.trim(),
      workEmail: input.workEmail.trim().toLowerCase(),
      phone: input.phone.trim(),
      country: input.country.trim(),
      timeZone: input.timeZone.trim(),
      currency: input.currency.trim().toUpperCase(),
      logoDataUrl: input.logoDataUrl,
      logoUrl: input.logoUrl || '',
      websiteResearch: input.websiteResearch,
      plan: input.plan,
      status: input.status,
    };
    const administrator: User = {
      id: adminId,
      createdAt: t,
      updatedAt: t,
      createdBy: actorId,
      updatedBy: actorId,
      agencyId,
      clientId: null,
      name: agency.administratorName,
      email: agency.workEmail,
      demoPassword: input.localPassword,
      role: 'super_admin',
      employeeCode: null,
      designation: 'Agency Administrator',
      department: 'Management',
      teamId: null,
      managerId: null,
      companyId: null,
      phone: agency.phone,
      active: true,
      color: '#c81020',
    };
    db.agencies.push(agency);
    db.users.push(administrator);
    return agency;
}
