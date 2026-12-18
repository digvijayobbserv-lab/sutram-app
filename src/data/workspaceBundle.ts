import { accountApi } from './authClient.ts';
import { computeCanonicalDelivery, computeCanonicalFinance, resolveContractRetainerMinor } from '../core/canonicalMetrics.ts';
import type { FreshnessStatus } from '../core/dateRange.ts';

type Row = Record<string, any>;

export interface IntegrationSyncInfo {
  source: string;
  status: 'connected' | 'not_configured' | 'sync_required';
  syncedAt: string | null;
}

export interface WorkspaceBundle {
  ok: boolean;
  agencyId: string;
  agencyName: string;
  currency: string;
  timeZone: string;
  fetchedAt: string;
  today: string;
  clients: Row[];
  projects: Row[];
  contracts: Row[];
  schedules: Row[];
  invoices: Row[];
  balances: Row[];
  payments: Row[];
  tasks: Row[];
  evidence: Row[];
  qaDecisions: Row[];
  reports: Row[];
  employees: Row[];
  integrationSyncs: IntegrationSyncInfo[];
  views: Array<{ project: Row; view: Row }>;
  cacheHit?: boolean;
  queryMs?: number;
}

const FRONTEND_CACHE_TTL_MS = 90_000;
const STALE_THRESHOLD_MS = 10 * 60_000;

interface CacheEntry {
  at: number;
  bundle: WorkspaceBundle;
}

const clientBundleCache = new Map<string, CacheEntry>();
const inflightRequests = new Map<string, Promise<WorkspaceBundle>>();
const activeControllers = new Map<string, AbortController>();
const activeRefreshFlags = new Set<string>();

function cacheKey(agencyId: string, role: string, clientId = ''): string {
  const norm = !role || ['agency_admin', 'account_manager', 'operations', 'finance', 'super_admin', 'cod', 'finance_lead', 'finance_exec'].includes(role)
    ? 'internal_fin'
    : role;
  return `${agencyId}:${norm}:${clientId || 'all'}`;
}

export function invalidateClientBundle(agencyId?: string): void {
  if (!agencyId) {
    clientBundleCache.clear();
    for (const ac of activeControllers.values()) ac.abort();
    activeControllers.clear();
    return;
  }
  const pfx = `${agencyId}:`;
  for (const k of clientBundleCache.keys()) {
    if (k.startsWith(pfx)) clientBundleCache.delete(k);
  }
  for (const [k, ac] of activeControllers.entries()) {
    if (k.startsWith(pfx)) {
      ac.abort();
      activeControllers.delete(k);
    }
  }
}

export function cancelWorkspaceBundleRequests(exceptAgencyId?: string): void {
  for (const [k, ac] of activeControllers.entries()) {
    if (!exceptAgencyId || !k.startsWith(`${exceptAgencyId}:`)) {
      ac.abort();
      activeControllers.delete(k);
      inflightRequests.delete(k);
    }
  }
}

export function getCachedWorkspaceBundle(agencyId: string, role = 'agency_admin', clientId = ''): WorkspaceBundle | null {
  const entry = clientBundleCache.get(cacheKey(agencyId, role, clientId));
  return entry?.bundle || null;
}

export function isBundleUpdating(agencyId: string, role = 'agency_admin', clientId = ''): boolean {
  return activeRefreshFlags.has(cacheKey(agencyId, role, clientId));
}

export function getBundleFreshnessStatus(
  bundle: WorkspaceBundle | null | undefined,
  role = 'agency_admin',
  clientId = '',
  hasError = false,
): FreshnessStatus {
  if (hasError) return 'error';
  if (!bundle) return 'updating';
  if (isBundleUpdating(bundle.agencyId, role, clientId)) return 'updating';
  const fetchedMs = Date.parse(bundle.fetchedAt || '');
  if (Number.isFinite(fetchedMs) && Date.now() - fetchedMs > STALE_THRESHOLD_MS) return 'stale';
  if (bundle.integrationSyncs?.some((s) => s.status === 'sync_required')) return 'sync_required';
  return 'up_to_date';
}

export function synthesizeProjectViews(raw: Omit<WorkspaceBundle, 'views'>): Array<{ project: Row; view: Row }> {
  const today = raw.today || new Date().toISOString().slice(0, 10);
  const currency = raw.currency || 'INR';
  const balMap = new Map((raw.balances || []).map((b: Row) => [b.invoice_id, b]));
  const clientRetainerFallback = new Map<string, number>();

  for (const p of raw.projects || []) {
    const pContracts = (raw.contracts || []).filter((c: Row) => c.project_id === p.id);
    const pSched = (raw.schedules || []).filter((s: Row) => s.project_id === p.id);
    if (pContracts.length) {
      const fee = resolveContractRetainerMinor(pContracts[0], pSched);
      if (fee > 0 && !clientRetainerFallback.has(p.client_id)) {
        clientRetainerFallback.set(p.client_id, fee);
      }
    }
  }

  return (raw.projects || [])
    .filter((p: Row) => p.status === 'active')
    .map((p: Row) => {
      const pContracts = (raw.contracts || []).filter((c: Row) => c.project_id === p.id);
      const pSchedules = (raw.schedules || []).filter((s: Row) => s.project_id === p.id);
      const pInvoices = (raw.invoices || []).filter((i: Row) => i.project_id === p.id);
      const pPayments = (raw.payments || []).filter((pay: Row) => pay.project_id === p.id);
      const pWork = (raw.tasks || []).filter((w: Row) => w.project_id === p.id);

      const feeMinor = pContracts.length
        ? resolveContractRetainerMinor(pContracts[0], pSchedules)
        : pSchedules.length
          ? resolveContractRetainerMinor(null, pSchedules)
          : null;

      const expectedMinor = pSchedules.reduce((s: number, x: Row) => s + Number(x.base_minor || 0), 0);
      const canonFin = computeCanonicalFinance({
        contracts: pContracts,
        schedules: pSchedules,
        invoices: pInvoices,
        payments: pPayments,
        balances: raw.balances || [],
        today,
      });

      const normWork = pWork.map((w: Row) => ({
        ...w,
        owner: w.assigned_to || w.owner || '',
        due: w.due_on || w.due || '',
        ready: w.details?.blocked_by_dependency ? false : w.state !== 'blocked',
      }));

      const delivery = pWork
        .filter((w: Row) => w.kind === 'task')
        .map((w: Row) => ({
          title: w.title,
          task: w.id,
          due: w.due_on || today,
          verified:
            w.state === 'approved' ||
            w.details?.workflow_stage === 'Verified Completion' ||
            w.details?.stage === 'released_to_client'
              ? w.details?.verified_at || w.due_on || today
              : null,
          accepted: w.state === 'approved' || w.details?.stage === 'released_to_client',
          quantity: 1,
        }));

      const normInvoices = pInvoices
        .filter((inv: Row) => !['draft', 'cancelled', 'void'].includes(String(inv.state || '').toLowerCase()))
        .map((inv: Row) => {
          const bal = balMap.get(inv.id);
          const gross = Number(inv.gross_minor || Number(inv.base_minor || 0) + Number(inv.gst_minor || 0));
          const received = Number(bal?.received_minor ?? 0);
          const tds = Number(bal?.tds_minor ?? 0);
          const balance = Number(bal?.outstanding_minor ?? Math.max(0, gross - received - tds));
          return {
            ...inv,
            currency: inv.currency || currency,
            collected: received + tds,
            balance,
          };
        });

      const pipeline = pContracts.flatMap((c: Row) =>
        Array.isArray(c.terms?.growth_opportunities)
          ? c.terms.growth_opportunities.map((g: Row) => ({
              state: 'qualified',
              target_service: g.service || g.target_service || p.name,
              finding: g.evidence || g.summary || g.title || '',
              source: 'SOW & Performance Signals',
              contribution_minor: g.estimated_minor || 0,
            }))
          : [],
      );

      const purchased = Array.from(
        new Set(
          [
            p.name,
            ...pContracts.map((c: Row) => c.terms?.service).filter(Boolean),
          ].map(String),
        ),
      );

      const staff = (raw.employees || []).map((e: Row) => ({
        id: e.id,
        user: e.user_id,
        name: e.full_name,
        department: e.department,
        free: e.active ? 240 : 0,
      }));

      const deliveryStats = computeCanonicalDelivery(pWork, delivery, today);

      return {
        project: p,
        view: {
          role: 'super_admin',
          today,
          currency,
          finance: pInvoices.length > 0 || pSchedules.length > 0 || pContracts.length > 0,
          fee: feeMinor != null && feeMinor > 0 ? feeMinor : p.slot === 1 && clientRetainerFallback.has(p.client_id) ? clientRetainerFallback.get(p.client_id)! : null,
          expected: expectedMinor || canonFin.expectedBillingMinor || 0,
          invoices: normInvoices,
          payments: pPayments,
          schedules: pSchedules,
          work: normWork,
          delivery,
          pipeline,
          purchased,
          staff,
          canonicalDelivery: deliveryStats,
        },
      };
    });
}

export async function fetchWorkspaceBundle(
  agencyId: string,
  options: { role?: string; clientId?: string; forceFresh?: boolean } = {},
): Promise<WorkspaceBundle> {
  const role = options.role || 'agency_admin';
  const clientId = options.clientId || '';
  const key = cacheKey(agencyId, role, clientId);
  const existing = clientBundleCache.get(key);

  if (!options.forceFresh && existing) {
    if (Date.now() - existing.at < FRONTEND_CACHE_TTL_MS) {
      return existing.bundle;
    }
    // Stale-while-revalidate: render cached snapshot immediately and silently refresh in background
    if (!inflightRequests.has(key) && Date.now() - existing.at < STALE_THRESHOLD_MS) {
      void fetchWorkspaceBundle(agencyId, { ...options, forceFresh: true }).catch(() => {});
      return existing.bundle;
    }
  }

  const inflight = inflightRequests.get(key);
  if (inflight && !options.forceFresh) return inflight;

  const prevController = activeControllers.get(key);
  if (prevController && options.forceFresh) prevController.abort();

  const controller = new AbortController();
  activeControllers.set(key, controller);
  activeRefreshFlags.add(key);

  const reqPromise = (async () => {
    try {
      const qs = new URLSearchParams({
        agencyId,
        role,
        ...(clientId ? { clientId } : {}),
        ...(options.forceFresh ? { fresh: '1' } : {}),
      });
      const raw = await accountApi<WorkspaceBundle>(`/workspace-bundle?${qs.toString()}`, {
        signal: AbortSignal.any
          ? AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)])
          : controller.signal,
      });
      const synth = synthesizeProjectViews(raw);
      const serverViewMap = new Map(
        Array.isArray(raw.views)
          ? raw.views.map((v: any) => [String(v?.project?.id || ''), v?.view])
          : [],
      );
      const views = synth.length
        ? synth.map((item) => {
            const sv = serverViewMap.get(String(item.project.id));
            if (!sv) return item;
            const mergedPurchased = Array.from(new Set([...(item.view.purchased || []), ...(Array.isArray(sv.purchased) ? sv.purchased : [])]));
            return {
              project: item.project,
              view: {
                ...item.view,
                today: sv.today || item.view.today,
                currency: sv.currency || item.view.currency,
                finance: sv.finance ?? item.view.finance,
                growth: sv.growth ?? item.view.growth,
                role: sv.role || item.view.role,
                fee: item.view.fee != null && Number(item.view.fee) > 0 ? item.view.fee : (sv.fee != null && Number(sv.fee) > 0 ? Number(sv.fee) : null),
                expected: item.view.expected || Number(sv.expected || 0),
                delivery: Array.isArray(sv.delivery) && sv.delivery.length ? sv.delivery : item.view.delivery,
                pipeline: Array.isArray(sv.pipeline) && sv.pipeline.length ? sv.pipeline : item.view.pipeline,
                purchased: mergedPurchased,
                staff: Array.isArray(sv.staff) && sv.staff.length ? sv.staff : item.view.staff,
                work: item.view.work?.length ? item.view.work : (Array.isArray(sv.work) ? sv.work : []),
                invoices: item.view.invoices?.length ? item.view.invoices : (Array.isArray(sv.invoices) ? sv.invoices : []),
              },
            };
          })
        : (Array.isArray(raw.views) ? raw.views : []);
      const bundle: WorkspaceBundle = {
        ...raw,
        views,
      };
      clientBundleCache.set(key, { at: Date.now(), bundle });
      return bundle;
    } finally {
      activeRefreshFlags.delete(key);
      if (inflightRequests.get(key) === reqPromise) inflightRequests.delete(key);
      if (activeControllers.get(key) === controller) activeControllers.delete(key);
    }
  })();

  inflightRequests.set(key, reqPromise);
  return reqPromise;
}
