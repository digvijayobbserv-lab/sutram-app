import type { AgencyPlan } from './types.ts';

const limits: Partial<Record<AgencyPlan, number>> = { Trial: 3 };
export const projectLimit = (plan: AgencyPlan) => limits[plan] ?? Infinity;

// Shared labels, with distinct destinations for local operations and secure accounts.
export const adminSections = [
  ['Overview', 'dashboard', '', 'overview'],
  ['Projects', 'folder', 'projects', 'projects'],
  ['Team', 'users', 'admin/employees', 'employees'],
  ['My Tasks', 'checkSquare', 'my-tasks', 'my-tasks'],
  ['Finance', 'receipt', 'finance/invoices', 'finance'],
  ['Reports', 'chart', 'reports/monthly', 'reports'],
  ['Integrations', 'link', 'integrations', 'integrations'],
  ['Settings', 'settings', 'admin/settings', 'settings'],
] as const;
