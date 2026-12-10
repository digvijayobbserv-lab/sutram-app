import type { DB } from '../core/types.ts';

export function emptyDB(): DB {
  const t = new Date().toISOString();
  return {
    schemaVersion: 3, seededAt: t, counters: {}, agencies: [], users: [], teams: [], companies: [], projects: [], sowVersions: [], deployments: [],
    deliverables: [], backlog: [], tasks: [], qaReviews: [], aiQaChecks: [], dependencies: [], closures: [], approvals: [], hrNominations: [], reports: [], documents: [],
    invoices: [], payments: [], notifications: [], activity: [],
    settings: {
      agencyName: 'Sutram', currency: 'INR', defaultTaxRate: 18, deploymentDay: 1, closureReminderDay: 3, maxUploadMB: 10,
      allowSelfApproval: false, selfApprovalPolicy: '', invoicePrefix: 'SUT', notificationPrefs: {},
    },
  };
}
