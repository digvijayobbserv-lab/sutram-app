// Unified Cross-Workspace Synchronization, Audit Trail, Notification Engine,
// Standardized Status Engine, Role-Scoped Global Search, and Admin Workspace Switcher.

export type PreviewWorkspaceKey =
  | 'overview'
  | 'client-management'
  | 'department'
  | 'content'
  | 'finance'
  | 'operations'
  | 'portal';

export interface WorkspacePreviewState {
  active: boolean;
  agencyId: string;
  agencyName: string;
  initiatorUserId: string;
  targetWorkspace: PreviewWorkspaceKey;
  targetLabel: string;
  repUserId?: string;
  repUserName?: string;
  clientId?: string;
  clientName?: string;
  startedAt: string;
  readOnly: boolean;
}

export type NotificationCategory = 'action_required' | 'approvals' | 'deadlines' | 'system';

export interface SyncNotification {
  id: string;
  agencyId: string;
  category: NotificationCategory;
  title: string;
  detail: string;
  href: string;
  dedupeKey: string;
  read: boolean;
  createdAt: string;
  targetRoles?: string[];
  clientId?: string;
}

export interface AuditEntry {
  id: string;
  agencyId: string;
  actorUserId: string;
  effectiveRole: string;
  action: string;
  recordId: string;
  previousValue?: string;
  updatedValue?: string;
  reason?: string;
  timestamp: string;
}

export const PREVIEW_WORKSPACES: { key: PreviewWorkspaceKey; label: string; desc: string; role: string }[] = [
  { key: 'overview', label: 'Agency Admin', desc: 'Full agency governance, clients, team & settings', role: 'super_admin' },
  { key: 'client-management', label: 'Account Manager', desc: 'Assigned portfolio, approvals, meetings & growth', role: 'account_manager' },
  { key: 'department', label: 'Execution Workspace', desc: 'Service tasks, evidence submission & QA', role: 'cod' },
  { key: 'content', label: 'Content Workspace', desc: 'Briefs, Content Studio, editorial review & library', role: 'content_tl' },
  { key: 'finance', label: 'Finance Workspace', desc: 'Retainers, invoices, collections & profitability', role: 'finance_lead' },
  { key: 'operations', label: 'Operations Workspace', desc: 'Cross-department delivery, billing & monthly closure', role: 'ops_head' },
  { key: 'portal', label: 'Client Workspace', desc: 'Client-facing scope, deliverables, approvals & billing', role: 'client_admin' },
];

// Standardized Status Engine: valid forward transitions (prevents bypassing mandatory stages)
export const DELIVERABLE_TRANSITIONS: Record<string, string[]> = {
  Planned: ['Awaiting Inputs', 'Assigned', 'Blocked', 'Cancelled'],
  'Awaiting Inputs': ['Assigned', 'Blocked', 'Cancelled'],
  Assigned: ['In Progress', 'Blocked', 'Cancelled'],
  'In Progress': ['Awaiting QC', 'Blocked', 'Cancelled'],
  'Awaiting QC': ['Corrections Required', 'Awaiting Account Manager Approval', 'Blocked'],
  'Corrections Required': ['In Progress', 'Awaiting QC', 'Blocked'],
  'Awaiting Account Manager Approval': ['Awaiting Client Approval', 'Ready for Execution', 'Corrections Required'],
  'Awaiting Client Approval': ['Ready for Execution', 'Corrections Required'],
  'Ready for Execution': ['Executed', 'Blocked'],
  Executed: ['Evidence Under Review', 'Blocked'],
  'Evidence Under Review': ['Verified', 'Corrections Required'],
  Verified: ['Released to Client', 'Completed'],
  'Released to Client': ['Completed'],
  Completed: [],
  Blocked: ['Assigned', 'In Progress', 'Ready for Execution', 'Cancelled'],
  Cancelled: [],
};

export function canTransitionDeliverable(fromStatus: string, toStatus: string): boolean {
  if (fromStatus === toStatus) return true;
  const allowed = DELIVERABLE_TRANSITIONS[fromStatus];
  if (!allowed) return false;
  return allowed.includes(toStatus);
}

const PREVIEW_STORAGE_KEY = 'sutram.workspace.preview';

// In-memory state scoped by session (persists across workspace switches and browser refresh via sessionStorage)
let currentPreview: WorkspacePreviewState | null = null;
const lastRepByWorkspace: Record<string, { id: string; name: string }> = {};
const notifications: SyncNotification[] = [];
const auditLogs: AuditEntry[] = [];

function loadStoredPreview(): WorkspacePreviewState | null {
  if (currentPreview) return currentPreview;
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(PREVIEW_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkspacePreviewState;
    if (parsed && parsed.active && parsed.agencyId && parsed.targetWorkspace) {
      currentPreview = parsed;
      return parsed;
    }
  } catch { /* ignore */ }
  return null;
}

function saveStoredPreview(p: WorkspacePreviewState | null): void {
  currentPreview = p;
  if (typeof sessionStorage === 'undefined') return;
  try {
    if (p) sessionStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(p));
    else sessionStorage.removeItem(PREVIEW_STORAGE_KEY);
  } catch { /* ignore */ }
}

export function getWorkspacePreview(): WorkspacePreviewState | null {
  return loadStoredPreview();
}

export function getLastRepUser(ws: PreviewWorkspaceKey): { id: string; name: string } | undefined {
  return lastRepByWorkspace[ws];
}

export function startWorkspacePreview(opts: {
  isSuperAdmin: boolean;
  initiatorUserId: string;
  agencyId: string;
  agencyName: string;
  targetWorkspace: PreviewWorkspaceKey;
  repUserId?: string;
  repUserName?: string;
  clientId?: string;
  clientName?: string;
}): WorkspacePreviewState {
  if (!opts.isSuperAdmin) {
    throw new Error('Only an active Agency Super Admin can switch workspace previews.');
  }
  const meta = PREVIEW_WORKSPACES.find((w) => w.key === opts.targetWorkspace);
  const remembered = opts.repUserId ? { id: opts.repUserId, name: opts.repUserName || '' } : lastRepByWorkspace[opts.targetWorkspace];
  if (opts.repUserId) {
    lastRepByWorkspace[opts.targetWorkspace] = { id: opts.repUserId, name: opts.repUserName || '' };
  }
  const label = opts.targetWorkspace === 'portal' && opts.clientName
    ? `Client — ${opts.clientName}`
    : remembered?.name
      ? `${meta?.label || opts.targetWorkspace} (${remembered.name})`
      : (meta?.label || opts.targetWorkspace);
  const next: WorkspacePreviewState = {
    active: true,
    agencyId: opts.agencyId,
    agencyName: opts.agencyName,
    initiatorUserId: opts.initiatorUserId,
    targetWorkspace: opts.targetWorkspace,
    targetLabel: label,
    repUserId: remembered?.id,
    repUserName: remembered?.name,
    clientId: opts.clientId,
    clientName: opts.clientName,
    startedAt: new Date().toISOString(),
    readOnly: opts.targetWorkspace === 'portal',
  };
  saveStoredPreview(next);
  recordAudit({
    agencyId: opts.agencyId,
    actorUserId: opts.initiatorUserId,
    effectiveRole: meta?.role || 'super_admin',
    action: 'workspace_switch',
    recordId: opts.clientId || opts.targetWorkspace,
    updatedValue: label,
  });
  return next;
}

export function stopWorkspacePreview(actorUserId: string): void {
  const existing = loadStoredPreview();
  if (!existing) return;
  recordAudit({
    agencyId: existing.agencyId,
    actorUserId,
    effectiveRole: 'super_admin',
    action: 'workspace_switch_end',
    recordId: existing.targetWorkspace,
    previousValue: existing.targetLabel,
    updatedValue: 'Agency Admin',
  });
  saveStoredPreview(null);
}

export function recordAudit(entry: Omit<AuditEntry, 'id' | 'timestamp'>): AuditEntry {
  const full: AuditEntry = {
    ...entry,
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
  };
  auditLogs.unshift(full);
  if (auditLogs.length > 500) auditLogs.length = 500;
  return full;
}

export function getAuditLogs(agencyId?: string): AuditEntry[] {
  return agencyId ? auditLogs.filter((a) => a.agencyId === agencyId) : [...auditLogs];
}

export function emitNotification(input: Omit<SyncNotification, 'id' | 'read' | 'createdAt'>): SyncNotification | null {
  if (notifications.some((n) => n.agencyId === input.agencyId && n.dedupeKey === input.dedupeKey && !n.read)) {
    return null;
  }
  const ntf: SyncNotification = {
    ...input,
    id: `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    read: false,
    createdAt: new Date().toISOString(),
  };
  notifications.unshift(ntf);
  if (notifications.length > 300) notifications.length = 300;
  return ntf;
}

export function listNotifications(agencyId?: string, category?: string): SyncNotification[] {
  return notifications.filter((n) => {
    if (agencyId && n.agencyId !== agencyId) return false;
    if (category && category !== 'all' && n.category !== category) return false;
    return true;
  });
}

export function markNotificationRead(id: string | 'all', agencyId?: string): void {
  for (const n of notifications) {
    if (agencyId && n.agencyId !== agencyId) continue;
    if (id === 'all' || n.id === id) n.read = true;
  }
}

export interface GlobalSearchHit {
  category: 'Client' | 'Deliverable' | 'Invoice' | 'Team' | 'Module';
  title: string;
  subtitle: string;
  href: string;
}

export function searchWorkspaceRecords(opts: {
  query: string;
  agencyId: string;
  isClientRole: boolean;
  clientId?: string;
  clients?: Array<{ id: string; name?: string; industry?: string }>;
  tasks?: Array<{ id: string; title?: string; name?: string; client_id?: string; state?: string; status?: string }>;
  invoices?: Array<{ id: string; invoice_number?: string; client_id?: string; state?: string }>;
  employees?: Array<{ id: string; name?: string; department?: string; designation?: string }>;
  baseHref: string;
}): GlobalSearchHit[] {
  const q = opts.query.trim().toLowerCase();
  if (!q) return [];
  const hits: GlobalSearchHit[] = [];

  for (const c of opts.clients || []) {
    if (opts.isClientRole && c.id !== opts.clientId) continue;
    if (`${c.name || ''} ${c.industry || ''}`.toLowerCase().includes(q)) {
      hits.push({
        category: 'Client',
        title: c.name || 'Client',
        subtitle: c.industry || 'Active engagement',
        href: opts.isClientRole ? `#/portal/${opts.agencyId}/${c.id}/dashboard` : `${opts.baseHref}/clients`,
      });
    }
  }

  for (const t of opts.tasks || []) {
    if (opts.isClientRole && t.client_id !== opts.clientId) continue;
    const title = t.title || t.name || '';
    if (title.toLowerCase().includes(q)) {
      hits.push({
        category: 'Deliverable',
        title,
        subtitle: String(t.state || t.status || 'Active'),
        href: opts.isClientRole ? `#/portal/${opts.agencyId}/${opts.clientId}/deliverables` : `${opts.baseHref}/my-tasks`,
      });
    }
  }

  if (!opts.isClientRole) {
    for (const e of opts.employees || []) {
      if (`${e.name || ''} ${e.department || ''} ${e.designation || ''}`.toLowerCase().includes(q)) {
        hits.push({
          category: 'Team',
          title: e.name || 'Team Member',
          subtitle: `${e.department || 'Agency'} · ${e.designation || ''}`,
          href: `#/agency/${opts.agencyId}/employees`,
        });
      }
    }
  }

  for (const inv of opts.invoices || []) {
    if (opts.isClientRole && inv.client_id !== opts.clientId) continue;
    const num = inv.invoice_number || inv.id || '';
    if (num.toLowerCase().includes(q)) {
      hits.push({
        category: 'Invoice',
        title: num,
        subtitle: String(inv.state || 'Issued'),
        href: opts.isClientRole ? `#/portal/${opts.agencyId}/${opts.clientId}/billing` : `#/agency/${opts.agencyId}/finance`,
      });
    }
  }

  return hits.slice(0, 12);
}
