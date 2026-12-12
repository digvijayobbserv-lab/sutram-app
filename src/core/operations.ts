// Shared protocol. Database permissions and invariants remain authoritative.
export const collections = [
  'projects','team','work','files','contracts','schedules','gates','invoices','payments','balances','outbox','audit',
] as const;
export const commands = [
  'project','status','assign','reserve','work','complete','contract','schedule','historical_invoice','payment','verify_payment',
] as const;
export type Collection = typeof collections[number];
export type Command = typeof commands[number];
export type FileCategory = 'contract' | 'evidence' | 'invoice' | 'receipt';
export interface OperationRow {
  id: string; agency_id: string; project_id?: string; name?: string; status?: string;
  title?: string; state?: string; kind?: string; assignee?: string; period_start?: string;
  phase?: string; service_on?: string; gross_minor?: number; currency?: string;
  [field: string]: unknown;
}
export const operationId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
