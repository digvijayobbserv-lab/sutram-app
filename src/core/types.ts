// Sutram domain model.
// These types mirror the relational schema in supabase/legacy_drafts/001_schema.sql.
// Every persisted record carries audit columns (Base).
import type { WebsiteResearch } from './research.ts';

export type ID = string;
export type ISODate = string; // YYYY-MM-DD
export type ISODateTime = string; // full ISO timestamp
export type Month = string; // YYYY-MM

export interface Base {
  id: ID;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  createdBy: ID | null;
  updatedBy: ID | null;
  /** Local tenant reference only; production authorization must be enforced by the database. */
  agencyId?: ID | null;
}

export type AgencyPlan = 'Trial' | 'Starter' | 'Growth' | 'Scale' | 'Enterprise';
export type AgencyStatus = 'Active' | 'Suspended';

export interface Agency extends Base {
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
}

export type RoleKey =
  | 'platform_owner'
  | 'super_admin'
  | 'account_manager'
  | 'project_manager'
  | 'seo_tl'
  | 'content_tl'
  | 'tech_tl'
  | 'outreach_tl'
  | 'seo_exec'
  | 'content_exec'
  | 'tech_exec'
  | 'outreach_exec'
  | 'qa_exec'
  | 'finance_exec'
  | 'reddit_exec'
  | 'scrub_exec'
  | 'people_exec'
  | 'client_admin'
  | 'client_viewer';

export type TeamKey =
  | 'Analyst' | 'Backlink' | 'BGC' | 'Business Development' | 'CAT' | 'Client Servicing' | 'Content'
  | 'Finance' | 'Finance & Administration' | "Founder's office" | 'IT & Technology' | 'Management'
  | 'Operations' | 'Outreach' | 'People & Culture' | 'QA' | 'Quality Assurance' | 'Reddit' | 'scrub'
  | 'SEO' | 'SGV' | 'Strategy & Innovation' | 'Technical' | 'Account Management';

export interface User extends Base {
  name: string;
  email: string;
  /** Local rehearsal only. Production must use server-side Auth; passwords must not be stored in app tables. */
  demoPassword: string;
  /** Client-side workspace metadata; not an authorization boundary. */
  clientId?: ID | null;
  /** Explicit link to a private Employee Master entry; importing a directory never creates a login. */
  employeeId?: ID | null;
  role: RoleKey;
  employeeCode: string | null;
  designation: string;
  department: TeamKey | 'Client';
  teamId: ID | null;
  managerId: ID | null;
  companyId: ID | null; // client users only
  phone: string;
  active: boolean;
  color: string;
  skills?: string[];
  weeklyCapacityHours?: number;
  /** Industries the person has delivered for, used by allocation. */
  industries?: string[];
}

export interface Team extends Base {
  name: string;
  key: TeamKey;
  leadId: ID | null;
  description: string;
}

export interface Company extends Base {
  /** Company id is the stable Client Master ID referenced by projects and client users. */
  name: string;
  website?: string;
  industry: string;
  city: string;
  state: string;
  country: string;
  gstin: string;
  status: 'Active' | 'Inactive';
}

export interface Contact {
  id: ID;
  name: string;
  designation: string;
  email: string;
  phone: string;
  primary: boolean;
}

export interface Competitor {
  id: ID;
  name: string;
  url: string;
  category: 'Direct' | 'Indirect' | 'SERP' | 'Aspirational';
  notes: string;
}

export interface ProjectTeam {
  accountManagerId: ID | null;
  projectManagerId: ID | null;
  seoTlId: ID | null;
  contentTlId: ID | null;
  techTlId: ID | null;
  outreachTlId: ID | null;
  memberIds: ID[];
}

export type BillingModel = 'Prepaid' | 'Postpaid';

export interface Commercial {
  retainer: number;
  billingFrequency: 'Monthly' | 'Quarterly' | 'Half-Yearly' | 'Yearly';
  billingModel: BillingModel;
  agreementStart: ISODate | '';
  agreementEnd: ISODate | '';
  additionalBudget: number;
  taxRate: number;
  notes: string;
}

export type ProjectStatus = 'Draft' | 'Pending Approval' | 'Active' | 'On Hold' | 'Inactive' | 'Archived';

export interface Project extends Base {
  companyId: ID;
  /** Explicit client-master identifier; currently mirrors companyId. */
  clientId?: ID;
  productName: string;
  founderName: string;
  website: string;
  industry: string;
  businessModel: string;
  startDate: ISODate | '';
  city: string;
  state: string;
  country: string;
  description: string;
  targetAudience: string;
  targetLocation: string;
  targetAge?: string;
  targetGender?: string;
  seoCod?: string;
  amLeadName?: string;
  financePoc?: string;
  objectives: string;
  status: ProjectStatus;
  contacts: Contact[];
  team: ProjectTeam;
  services: string[];
  competitors: Competitor[];
  commercial: Commercial;
  onboardingStep: number; // 1..9, furthest step saved
  submittedBy: ID | null;
  approvedBy: ID | null;
  approvedAt: ISODateTime | null;
  color: string;
  demo: boolean;
  pilotRehearsal?: boolean;
  /** Client brand rules used by the AI QA Gate (tone, banned words, claims policy, formatting). */
  brandGuidelines?: string;
  websiteResearch?: WebsiteResearch;
}

export type Ownership = 'Agency' | 'Client' | 'Third-Party Vendor' | 'Shared';
export type EvidenceRequirement = 'URL' | 'Document' | 'Before/After' | 'Report File' | 'Any';

export interface SowDeliverable {
  id: ID;
  name: string;
  monthlyQty: number;
  team: TeamKey;
  ownership: Ownership;
  completionCriteria: string;
  frequency: 'Monthly' | 'Weekly' | 'Quarterly' | 'One-time';
  evidence: EvidenceRequirement;
}

export interface SowVersion extends Base {
  projectId: ID;
  version: number;
  status: 'Draft' | 'Approved' | 'Superseded';
  effectiveFrom: Month;
  changeNote: string;
  approvedBy: ID | null;
  approvedAt: ISODateTime | null;
  deliverables: SowDeliverable[];
}

export interface MonthlyDeployment extends Base {
  projectId: ID;
  month: Month;
  sowVersionId: ID;
  status: 'Draft' | 'Deployed' | 'Closed';
  deployedBy: ID | null;
  deployedAt: ISODateTime | null;
  notes: string;
}

export interface MonthlyDeliverable extends Base {
  deploymentId: ID;
  projectId: ID;
  month: Month;
  kind: 'SOW' | 'AdHoc';
  sowDeliverableId: ID | null;
  name: string;
  team: TeamKey;
  ownership: Ownership;
  evidence: EvidenceRequirement;
  completionCriteria: string;
  contractedQty: number;
  plannedQty: number;
  varianceReason: string;
  varianceApprovedBy: ID | null;
  dueDate: ISODate;
  teamLeadId: ID | null; // set when Account Manager assigns to a Team Leader
}

export type BacklogStatus = 'Open' | 'In Progress' | 'Cleared' | 'Cancelled';

export interface BacklogAdjustment {
  qty: number;
  reason: string;
  by: ID | null;
  at: ISODateTime;
  kind: 'Cancellation' | 'Scope Adjustment';
}

export interface BacklogItem extends Base {
  code: string;
  projectId: ID;
  originalMonth: Month;
  sourceDeliverableId: ID | null; // the MonthlyDeliverable it originated from
  deliverableName: string;
  team: TeamKey;
  evidence: EvidenceRequirement;
  originalQty: number; // pending quantity at the time the original month closed
  reason: string;
  dependencyId: ID | null;
  carriedToMonth: Month; // latest month it was carried into
  carryHistory: { month: Month; remaining: number }[];
  adjustments: BacklogAdjustment[];
  status: BacklogStatus;
  teamLeadId: ID | null;
}

export type TaskStatus =
  | 'Not Assigned'
  | 'Assigned'
  | 'In Progress'
  | 'Submitted for QA'
  | 'QA Approved'
  | 'Completed'
  | 'On Hold'
  | 'Blocked'
  | 'Rework Required'
  | 'Cancelled';

export type Priority = 'Low' | 'Medium' | 'High' | 'Urgent';

export interface Evidence {
  id: ID;
  kind: 'url' | 'file' | 'link';
  label: string;
  url: string;
  fileName: string;
  fileSize: number;
  mime: string;
  addedBy: ID | null;
  addedAt: ISODateTime;
}

export interface TaskComment {
  id: ID;
  userId: ID | null;
  at: ISODateTime;
  text: string;
  internal: boolean;
}

export interface TaskHistory {
  at: ISODateTime;
  userId: ID | null;
  text: string;
}

export interface Task extends Base {
  code: string;
  projectId: ID;
  month: Month;
  source: { kind: 'deliverable' | 'backlog' | 'standalone'; id: ID | null };
  deliverableType: string;
  title: string;
  description: string;
  team: TeamKey;
  assigneeId: ID | null;
  /** Stable Employee Master link for an explicitly linked, authorized user account. */
  assigneeEmployeeId?: ID | null;
  assignedById: ID | null;
  startDate: ISODate;
  dueDate: ISODate;
  priority: Priority;
  status: TaskStatus;
  quantity: number;
  estimatedHours?: number;
  evidenceRequirement: EvidenceRequirement;
  dependencyNA: boolean;
  dependencyIds: ID[];
  evidence: Evidence[];
  comments: TaskComment[];
  history: TaskHistory[];
  submittedAt: ISODateTime | null;
  approvedAt: ISODateTime | null;
  approvedById: ID | null;
  reworkCount: number;
}

export interface QAReview extends Base {
  taskId: ID;
  projectId: ID;
  reviewerId: ID | null;
  decision: 'Approved' | 'Rejected' | 'Rework Required';
  comments: string;
  criteriaMet: boolean;
  submittedAt: ISODateTime;
  reviewedAt: ISODateTime;
  round: number;
  selfApprovalException: string;
}

/** One AI QA Gate run. Advisory only: the human QA decision is still a QAReview. */
export interface AiQaCheck extends Base {
  projectId: ID;
  taskId: ID | null;
  userId: ID | null;
  score: number;
  verdict: string;
  summary: string;
  issueCount: number;
  highIssues: number;
  wordCount: number;
  model: string;
  /** Full result JSON (AiQaResult) so a reviewer can reopen it. */
  result: string;
}

export type DependencyType =
  | 'Internal Agency'
  | 'Client'
  | 'Technical'
  | 'Content'
  | 'Third-Party'
  | 'Approval'
  | 'Access';

export type DependencyStatus = 'Open' | 'In Progress' | 'Resolved' | 'Escalated';

export interface Dependency extends Base {
  code: string;
  projectId: ID;
  taskIds: ID[];
  type: DependencyType;
  description: string;
  responsibleParty: 'Agency' | 'Client' | 'Third-Party';
  assigneeId: ID | null;
  assigneeName: string;
  raisedAt: ISODate;
  expectedDate: ISODate;
  resolvedAt: ISODate | null;
  impact: 'Low' | 'Medium' | 'High' | 'Critical';
  priority: Priority;
  status: DependencyStatus;
  clientVisible: boolean;
  comments: TaskComment[];
  documents: { name: string; url: string }[];
}

export interface ClosureRow {
  deliverable: string;
  kind: 'SOW' | 'AdHoc';
  planned: number;
  previousBacklog: number;
  totalWorkload: number;
  qaApproved: number;
  pendingQA: number;
  remaining: number;
  completionPct: number;
}

export interface MonthlyClosure extends Base {
  projectId: ID;
  month: Month;
  status: 'Closed' | 'Reopened';
  approvedBy: ID | null;
  approvedAt: ISODateTime;
  comments: string;
  rows: ClosureRow[];
  totals: ClosureRow;
  reopenLog: { by: ID | null; at: ISODateTime; reason: string }[];
  backlogCreated: number;
  createdBacklogIds: ID[];
  relinked: { taskId: ID; deliverableId: ID }[];
}

export interface ClientApproval extends Base {
  projectId: ID;
  title: string;
  description: string;
  type: 'Content' | 'Recommendation' | 'Technical' | 'Report';
  link: string;
  taskId: ID | null;
  status: 'Pending' | 'Approved' | 'Changes Requested';
  requestedBy: ID | null;
  respondedBy: ID | null;
  respondedAt: ISODateTime | null;
  clientComment: string;
}

export interface ReportLink {
  label: string;
  url: string;
  kind: 'PDF' | 'PPT' | 'Excel' | 'Google Sheets' | 'Google Slides' | 'Dashboard' | 'Other';
}

export interface Report extends Base {
  projectId: ID;
  type: 'Weekly' | 'Monthly';
  title: string;
  period: string; // e.g. 2026-11 or 2026-W48
  status: 'Draft' | 'Published';
  completed: string;
  pending: string;
  achievements: string;
  updates: string;
  nextPriorities: string;
  seoNotes: string;
  metrics: { label: string; value: string; change: string }[]; // demo-labelled manual metrics
  links: ReportLink[];
  publishedAt: ISODateTime | null;
  publishedBy: ID | null;
}

export interface DocumentRec extends Base {
  projectId: ID;
  name: string;
  category: 'Client Agreement' | 'Approved SOW' | 'Commercial Proposal' | 'Report' | 'Supporting' | 'Deliverable';
  url: string;
  fileName: string;
  fileSize: number;
  mime: string;
  clientVisible: boolean;
  approved: boolean;
}

export type InvoiceStoredStatus = 'Draft' | 'Generated' | 'Sent' | 'Cancelled';
export type InvoiceStatus = InvoiceStoredStatus | 'Pending' | 'Partially Paid' | 'Paid' | 'Overdue';

export interface Invoice extends Base {
  number: string;
  projectId: ID;
  companyId: ID;
  /** Explicit client-master identifier; currently mirrors companyId. */
  clientId?: ID;
  billingMonth: Month;
  billingModel: BillingModel;
  invoiceDate: ISODate;
  dueDate: ISODate;
  retainer: number;
  additional: number;
  discount: number;
  taxRate: number;
  status: InvoiceStoredStatus;
  notes: string;
}

export interface Payment extends Base {
  invoiceId: ID;
  amount: number;
  date: ISODate;
  reference: string;
  method: 'Bank Transfer' | 'UPI' | 'Cheque' | 'Card' | 'Other';
}

export interface Notification {
  id: ID;
  userId: ID;
  type: string;
  title: string;
  body: string;
  link: string;
  read: boolean;
  createdAt: ISODateTime;
  dedupeKey: string;
}

export interface ActivityLog {
  id: ID;
  at: ISODateTime;
  userId: ID | null;
  action: string;
  entity: string;
  entityId: ID | null;
  projectId: ID | null;
  details: string;
}

export interface EmployeeNomination extends Base {
  nomineeId: ID;
  nominatedBy: ID;
  month: Month;
  reason: string;
  status: 'Nominated' | 'Reviewed' | 'Selected';
}

export interface Settings {
  agencyName: string;
  currency: string;
  defaultTaxRate: number;
  deploymentDay: number; // day of month the deployment draft is generated
  closureReminderDay: number;
  maxUploadMB: number;
  allowSelfApproval: boolean;
  selfApprovalPolicy: string;
  invoicePrefix: string;
  notificationPrefs: Record<ID, Record<string, boolean>>;
}

export interface EmployeeRosterEntry {
  id: ID;
  name: string;
  team: string;
  jobTitle: string;
  officialEmail?: string;
  employeeCode?: string;
  skills?: string[];
  weeklyCapacityHours?: number;
  industries?: string[];
  agencyId?: ID;
}

export interface DB {
  /** Private local directory staging; not login accounts. */
  employeeRoster?: EmployeeRosterEntry[];
  schemaVersion: number;
  seededAt: ISODateTime;
  counters: Record<string, number>;
  agencies: Agency[];
  users: User[];
  teams: Team[];
  companies: Company[];
  projects: Project[];
  sowVersions: SowVersion[];
  deployments: MonthlyDeployment[];
  deliverables: MonthlyDeliverable[];
  backlog: BacklogItem[];
  tasks: Task[];
  qaReviews: QAReview[];
  /** Optional so demo data saved before the AI QA Gate still loads. */
  aiQaChecks?: AiQaCheck[];
  dependencies: Dependency[];
  closures: MonthlyClosure[];
  approvals: ClientApproval[];
  hrNominations?: EmployeeNomination[];
  reports: Report[];
  documents: DocumentRec[];
  invoices: Invoice[];
  payments: Payment[];
  notifications: Notification[];
  activity: ActivityLog[];
  settings: Settings;
}
