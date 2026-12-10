// Dev utility: build the demo DB in Node and print a summary.  Run: node scripts/seed-check.ts
import { buildDemoDB } from '../tests/fixtures/demoSeed.ts';
import { reconcile } from '../src/core/calc.ts';
import type { DB } from '../src/core/types.ts';

const t0 = Date.now();
const db: DB = buildDemoDB(new Date(process.argv[2] || '2026-12-02T11:00:00'));
console.log('built in', Date.now() - t0, 'ms; size', (JSON.stringify(db).length / 1024).toFixed(0), 'KB');
const counts: Record<string, number> = {};
for (const [k, v] of Object.entries(db)) if (Array.isArray(v)) counts[k] = v.length;
console.log(counts);
const st: Record<string, number> = {};
for (const t of db.tasks) st[t.status] = (st[t.status] || 0) + 1;
console.log(st);
for (const p of db.projects) console.log(p.productName.padEnd(24), p.status.padEnd(17), db.deployments.filter((d) => d.projectId === p.id).map((d) => d.month + ':' + d.status).join(' '));
const auto = db.projects[0];
const m = process.argv[3] || '2026-11';
console.log(`\n${auto.productName} reconciliation ${m}`);
for (const r of reconcile(db, auto.id, m).rows) console.log(`  ${r.deliverable.padEnd(28)} P${r.planned} B${r.previousBacklog} W${r.totalWorkload} A${r.qaApproved} Q${r.pendingQA} R${r.remaining} ${r.completionPct}%`);
console.log('\nBacklog sample');
for (const b of db.backlog.slice(0, 12)) console.log(`  ${b.code} ${b.deliverableName.padEnd(26)} orig ${b.originalMonth} q${b.originalQty} ${b.status} → ${b.carriedToMonth}`);
