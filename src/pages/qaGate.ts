// AI QA Gate tab on the QA screen: paste or upload a blog post, score it against the
// client's brief and brand rules with Claude (via POST /api/qa-gate), then a human decides.
import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { card, badge, alertBox, progress, empty } from '../ui/components.ts';
import { actions, rerender, toast, me as currentUser, db as getDb, setView, viewState, ui } from '../app/core.ts';
import type { Ctx } from './common.ts';
import { projectsFor, tasksFor, projectName } from '../data/queries.ts';
import { can, canManageProject } from '../core/permissions.ts';
import { userName } from '../core/calc.ts';
import { fmtDateTime } from '../core/util.ts';
import * as S from '../data/services.ts';
import type { DB, Project, Task, ID, AiQaCheck } from '../core/types.ts';
import { AI_QA_MAX_POST_CHARS, aiFixesAsComments, wordCount } from '../core/aiQaGate.ts';
import type { AiQaRequest, AiQaResult } from '../core/aiQaGate.ts';
import { SAMPLE_POST, SAMPLE_POST_KEYWORD } from '../core/aiQaSample.ts';
import { openReview } from './qa.ts'; // circular import is safe: only used inside handlers

interface GateState {
  projectId: ID;
  taskId: ID;
  keyword: string;
  post: string;
  rules: string;
  rulesFor: ID; // project whose rules are loaded into `rules`
  fileName: string;
  running: boolean;
  error: string;
  result: AiQaResult | null;
  resultFor: { projectId: ID; taskId: ID } | null;
}

function state(): GateState {
  return viewState<GateState>('aiqa', { projectId: '', taskId: '', keyword: '', post: '', rules: '', rulesFor: '', fileName: '', running: false, error: '', result: null, resultFor: null });
}

/** Content tasks first (blog work), then anything else in the project that is not finished. */
function candidateTasks(db: DB, tasks: Task[], projectId: ID): Task[] {
  const rank = (t: Task) => (t.status === 'Submitted for QA' ? 0 : t.status === 'Rework Required' ? 1 : 2);
  return tasks
    .filter((t) => t.projectId === projectId && t.team === 'Content' && t.status !== 'Cancelled' && t.status !== 'QA Approved')
    .sort((a, b) => rank(a) - rank(b) || a.code.localeCompare(b.code));
}

function briefFor(db: DB, p: Project, t: Task | undefined) {
  const src = t?.source.kind === 'deliverable' ? db.deliverables.find((d) => d.id === t.source.id) : null;
  const bl = t?.source.kind === 'backlog' ? db.backlog.find((b) => b.id === t.source.id) : null;
  return {
    client: p.productName,
    industry: p.industry,
    targetAudience: p.targetAudience,
    objectives: p.objectives,
    deliverable: t?.deliverableType || 'Blog Content',
    completionCriteria: src?.completionCriteria || (bl ? `Same as the original "${bl.deliverableName}" deliverable` : ''),
    taskTitle: t?.title || '',
    taskNotes: t?.description || '',
  };
}

export function latestAiCheck(db: DB, taskId: ID): AiQaCheck | undefined {
  return (db.aiQaChecks || []).find((c) => c.taskId === taskId);
}

/** Open the gate for a task (used from the review dialog). */
export function openGateForTask(taskId: ID) {
  const db = getDb();
  const t = db.tasks.find((x) => x.id === taskId);
  if (!t) return;
  const s = state();
  if (s.taskId !== taskId) Object.assign(s, { projectId: t.projectId, taskId, result: null, resultFor: null, error: '' });
  const prev = latestAiCheck(db, taskId);
  if (prev && !s.result) {
    s.result = JSON.parse(prev.result) as AiQaResult;
    s.resultFor = { projectId: prev.projectId, taskId };
  }
  setView('qa-tab', 'ai');
}

export function aiGatePanel(ctx: Ctx): Raw {
  const { db, me } = ctx;
  const projects = projectsFor(db, me).filter((p) => p.status === 'Active' || p.status === 'On Hold');
  const s = state();
  if (!projects.some((p) => p.id === s.projectId)) {
    s.projectId = projects[0]?.id || '';
    s.taskId = '';
  }
  const p = projects.find((x) => x.id === s.projectId);
  if (!p) return card('', empty('No active projects', 'You need access to an active project to run the AI QA Gate.', '', 'shield'));
  if (s.rulesFor !== p.id) {
    s.rules = p.brandGuidelines || '';
    s.rulesFor = p.id;
  }
  const tasks = candidateTasks(db, tasksFor(db, me), p.id);
  if (s.taskId && !tasks.some((t) => t.id === s.taskId)) s.taskId = '';
  const t = tasks.find((x) => x.id === s.taskId);
  const brief = briefFor(db, p, t);
  const canSaveRules = canManageProject(me, p);
  const wc = wordCount(s.post);

  const input = card('Content to check', html`<form id="aiqa-form" data-submit="aiqa.run" novalidate>
      <div class="grid-2">
        <div class="field"><label for="aiqa-project">Project</label><select id="aiqa-project" name="projectId" data-change="aiqa.project">${projects.map((x) => html`<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${x.productName}</option>`)}</select></div>
        <div class="field"><label for="aiqa-task">Task <span class="muted small">(optional)</span></label><select id="aiqa-task" name="taskId" data-change="aiqa.task"><option value="">No task: check a draft</option>${tasks.map((x) => html`<option value="${x.id}" ${x.id === s.taskId ? 'selected' : ''}>${x.code} · ${x.title} (${x.status})</option>`)}</select></div>
      </div>
      <div class="field"><label for="aiqa-kw">Target keyword <span class="muted small">(optional)</span></label><input id="aiqa-kw" name="keyword" value="${s.keyword}" data-input="aiqa.field" placeholder="e.g. EV vs hybrid for first-time buyers" maxlength="200"></div>
      <div class="field" data-field="post">
        <div class="aiqa-label-row"><label for="aiqa-post">Blog post<span class="req">*</span></label>
          <span class="aiqa-tools"><label class="btn btn-sm btn-ghost aiqa-upload">${icon('paperclip', 14)} Upload .txt, .md or .html<input type="file" accept=".txt,.md,.markdown,.html,.htm,text/plain,text/markdown,text/html" data-change="aiqa.file" hidden></label>
          <button type="button" class="btn btn-sm btn-ghost" data-act="aiqa.sample">Load sample draft</button></span></div>
        <textarea id="aiqa-post" name="post" rows="14" data-input="aiqa.field" placeholder="Paste the full blog post here, including the title and headings." maxlength="${AI_QA_MAX_POST_CHARS}">${s.post}</textarea>
        <div class="hint"><span id="aiqa-wc">${wc.toLocaleString('en-US')} words</span>${s.fileName ? html` · from ${s.fileName}` : ''}</div>
      </div>
      <details class="aiqa-brief"><summary>Brief sent to the AI</summary>
        <dl class="aiqa-dl">
          <dt>Audience</dt><dd>${brief.targetAudience || '—'}</dd>
          <dt>Objectives</dt><dd>${brief.objectives || '—'}</dd>
          <dt>Deliverable</dt><dd>${brief.deliverable}</dd>
          <dt>Completion criteria</dt><dd>${brief.completionCriteria || '—'}</dd>
          ${t ? html`<dt>Task</dt><dd>${t.code} · ${t.title}${t.description ? html`<span class="muted small block">${t.description}</span>` : ''}</dd>` : ''}
        </dl></details>
      <div class="field" data-field="rules">
        <div class="aiqa-label-row"><label for="aiqa-rules">Brand rules for ${p.productName}</label>
          ${canSaveRules ? html`<button type="button" class="btn btn-sm btn-ghost" data-act="aiqa.saveRules">Save as client's brand rules</button>` : ''}</div>
        <textarea id="aiqa-rules" name="rules" rows="6" data-input="aiqa.field" placeholder="Tone of voice, banned words, claims policy, required call to action…">${s.rules}</textarea>
        <div class="hint">${p.brandGuidelines ? 'Loaded from the client\'s saved brand rules. Edits here apply to this check' : 'No brand rules saved for this client yet. Rules typed here apply to this check'}${canSaveRules ? ' unless you save them.' : '. Only the project\'s Account Manager can change the saved rules.'}</div>
      </div>
      ${s.error ? alertBox('error', s.error) : ''}
      <div class="aiqa-run-row"><button class="btn btn-primary" type="submit" ${s.running ? 'disabled' : ''}>${s.running ? html`<span class="aiqa-spin" aria-hidden="true"></span> Checking… (about 30 seconds)` : html`${icon('shield', 14)} Run AI QA Gate`}</button>
        <span class="muted small">Uses Claude. The post and brand rules are sent to Anthropic's API.</span></div>
    </form>`);

  const sameTarget = s.resultFor && s.resultFor.projectId === p.id && s.resultFor.taskId === s.taskId;
  const output = s.result && sameTarget ? resultCard(db, s.result, t) : card('AI review', html`<div class="aiqa-empty">${icon('shield', 28)}<p><strong>No AI review yet</strong></p><p class="muted small">Paste a post and run the gate. You get a score out of 100, a check against each brand rule, and fixes the writer can apply. A QA reviewer still makes the decision.</p></div>`);

  return html`<div class="aiqa-grid"><div>${input}</div><div>${output}</div></div>${recentChecks(ctx)}`;
}

function scoreTone(score: number) {
  return score >= 85 ? 'green' : score >= 65 ? 'amber' : 'red';
}

function resultCard(db: DB, r: AiQaResult, t: Task | undefined): Raw {
  const me = currentUser()!;
  const inQueue = t && t.status === 'Submitted for QA' && can(me, 'approve', 'qa');
  return card('AI review', html`
    <div class="aiqa-score-row"><div class="aiqa-score aiqa-${scoreTone(r.score)}"><span class="aiqa-score-num">${r.score}</span><span class="aiqa-score-max">/100</span></div>
      <div>${badge(r.verdict, scoreTone(r.score))}<p class="small" style="margin:6px 0 0">${r.summary}</p></div></div>
    <div class="aiqa-crit">${r.criteria.map((c) => html`<div class="aiqa-crit-row"><span class="small strong">${c.name}</span>${progress(c.score * 10, { tone: c.score >= 8 ? 'green' : c.score >= 6 ? 'amber' : 'red', label: false })}<span class="small mono">${c.score}/10</span>${c.comment ? html`<span class="muted small aiqa-crit-comment">${c.comment}</span>` : ''}</div>`)}</div>
    <h4 class="sub-title">Issues and suggested fixes (${r.issues.length})</h4>
    ${r.issues.length ? html`<ol class="aiqa-issues">${r.issues.map((i) => html`<li class="aiqa-issue">
      <div class="badges">${badge(i.severity, i.severity === 'High' ? 'red' : i.severity === 'Medium' ? 'amber' : 'gray')}<span class="muted small">${i.category}</span></div>
      ${i.quote ? html`<blockquote class="aiqa-quote">${i.quote}</blockquote>` : ''}
      <p class="small">${i.problem}</p>
      <p class="small aiqa-fix"><strong>Fix:</strong> ${i.suggestedFix}</p></li>`)}</ol>` : html`<p class="muted small">No issues found.</p>`}
    ${r.strengths.length ? html`<h4 class="sub-title">What works</h4><ul class="small aiqa-strengths">${r.strengths.map((x) => html`<li>${x}</li>`)}</ul>` : ''}
    ${alertBox('info', html`The AI score is advice. Only a QA reviewer's decision marks work as completed.${t ? '' : ' Pick a task to send this into a review.'}`)}
    <div class="aiqa-actions">
      <button type="button" class="btn btn-sm" data-act="aiqa.copy">${icon('download', 14)} Copy fixes</button>
      ${inQueue ? html`<button type="button" class="btn btn-sm" data-act="aiqa.toReview" data-id="${t!.id}" data-prefill="1">${icon('refresh', 14)} Return with these fixes…</button>
        <button type="button" class="btn btn-sm btn-primary" data-act="aiqa.toReview" data-id="${t!.id}">Open QA review</button>` : ''}
    </div>
    <p class="muted small">Model: ${r.model}</p>`);
}

function recentChecks(ctx: Ctx): Raw {
  const { db, me } = ctx;
  const pids = new Set(projectsFor(db, me).map((p) => p.id));
  const rows = (db.aiQaChecks || []).filter((c) => pids.has(c.projectId)).slice(0, 10);
  if (!rows.length) return html``;
  const taskOf = (id: ID | null) => (id ? db.tasks.find((t) => t.id === id) : undefined);
  return card('Recent AI checks', html`<div class="list">${rows.map((c) => html`<div class="list-row" role="button" tabindex="0" data-act="aiqa.reopen" data-id="${c.id}">
    <span class="aiqa-mini aiqa-${scoreTone(c.score)}">${c.score}</span>
    <span class="list-main">${projectName(db, c.projectId)}${taskOf(c.taskId) ? html` · <span class="mono small">${taskOf(c.taskId)!.code}</span>` : html` · <span class="muted small">draft</span>`}
      <span class="muted small block">${c.verdict} · ${c.issueCount} issue(s), ${c.highIssues} high · ${c.wordCount} words · ${userName(db, c.userId)} · ${fmtDateTime(c.createdAt)}</span></span>
    ${icon('chevronRight', 14)}</div>`)}</div>`, { pad: false, sub: 'Saved in this browser with the local simulation data. Click one to reopen it.' });
}

function htmlToText(src: string): string {
  const doc = new DOMParser().parseFromString(src, 'text/html');
  doc.querySelectorAll('script,style,noscript').forEach((n) => n.remove());
  doc.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,br,div,section,article,blockquote,tr').forEach((n) => n.append('\n'));
  return (doc.body.textContent || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

actions({
  'aiqa.field': (el) => {
    const s = state();
    const v = (el as HTMLInputElement).value;
    const name = (el as HTMLInputElement).name;
    if (name === 'post') {
      s.post = v;
      const wc = document.getElementById('aiqa-wc');
      if (wc) wc.textContent = `${wordCount(v).toLocaleString('en-US')} words`;
    } else if (name === 'keyword') s.keyword = v;
    else if (name === 'rules') s.rules = v;
  },
  'aiqa.project': (el) => {
    const s = state();
    s.projectId = (el as HTMLSelectElement).value;
    s.taskId = '';
    s.error = '';
    rerender();
  },
  'aiqa.task': (el) => {
    const s = state();
    s.taskId = (el as HTMLSelectElement).value;
    s.error = '';
    const prev = s.taskId ? latestAiCheck(getDb(), s.taskId) : undefined;
    if (prev) {
      s.result = JSON.parse(prev.result) as AiQaResult;
      s.resultFor = { projectId: prev.projectId, taskId: s.taskId };
    }
    rerender();
  },
  'aiqa.file': async (el) => {
    const inputEl = el as HTMLInputElement;
    const f = inputEl.files?.[0];
    inputEl.value = '';
    if (!f) return;
    const ext = f.name.split('.').pop()?.toLowerCase() || '';
    if (!['txt', 'md', 'markdown', 'html', 'htm'].includes(ext)) { toast('Upload a .txt, .md or .html file. For Word or Google Docs, copy and paste the text.', 'warning'); return; }
    if (f.size > 1_000_000) { toast('That file is over 1 MB. Check one post at a time.', 'warning'); return; }
    const raw = await f.text();
    const s = state();
    s.post = (ext === 'html' || ext === 'htm' ? htmlToText(raw) : raw).slice(0, AI_QA_MAX_POST_CHARS);
    s.fileName = f.name;
    rerender();
  },
  'aiqa.sample': () => {
    const s = state();
    const db = getDb();
    const auto = projectsFor(db, currentUser()!).find((p) => p.productName === 'AutoNova Motors');
    if (auto && s.projectId !== auto.id) { s.projectId = auto.id; s.taskId = ''; }
    s.post = SAMPLE_POST;
    s.keyword = SAMPLE_POST_KEYWORD;
    s.fileName = '';
    rerender();
  },
  'aiqa.saveRules': () => {
    const s = state();
    try {
      S.saveBrandGuidelines(currentUser()!.id, s.projectId, s.rules);
      toast('Brand rules saved for this client.', 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  },
  'aiqa.run': async () => {
    const s = state();
    if (s.running) return;
    const db = getDb();
    const me = currentUser()!;
    const p = db.projects.find((x) => x.id === s.projectId);
    if (!p) return;
    if (s.post.trim().length < 200) { s.error = 'Paste at least 200 characters of the blog post.'; rerender(); return; }
    const t = s.taskId ? db.tasks.find((x) => x.id === s.taskId) : undefined;
    const body: AiQaRequest = { post: s.post, brandRules: s.rules, brief: { ...briefFor(db, p, t), targetKeyword: s.keyword } };
    const target = { projectId: p.id, taskId: s.taskId };
    s.running = true;
    s.error = '';
    rerender();
    try {
      const res = await fetch('/api/qa-gate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => null)) as { ok: boolean; result?: AiQaResult; error?: string } | null;
      if (!res.ok || !data?.ok || !data.result) {
        s.error = data?.error || (res.status === 404 ? 'The AI QA Gate endpoint is not available on this host. Run the app with `npm start` (see README).' : `The AI check failed (HTTP ${res.status}).`);
        return;
      }
      const r = data.result;
      s.result = r;
      s.resultFor = target;
      try {
        S.recordAiQaCheck(me.id, { projectId: p.id, taskId: s.taskId || null, score: r.score, verdict: r.verdict, summary: r.summary, issueCount: r.issues.length, highIssues: r.issues.filter((i) => i.severity === 'High').length, wordCount: wordCount(s.post), model: r.model, result: JSON.stringify(r) });
      } catch (e) {
        toast(`Review shown but not saved: ${(e as Error).message}`, 'warning');
      }
      toast(`AI QA Gate: ${r.score}/100 · ${r.verdict}`, r.score >= 85 ? 'success' : 'info');
    } catch {
      s.error = 'Could not reach the AI QA Gate. Check that the server is running.';
    } finally {
      s.running = false;
      rerender();
    }
  },
  'aiqa.copy': async () => {
    const r = state().result;
    if (!r) return;
    try {
      await navigator.clipboard.writeText(aiFixesAsComments(r));
      toast('Fixes copied. Paste them into the task comments or your review.', 'success');
    } catch {
      toast('Your browser blocked clipboard access.', 'warning');
    }
  },
  'aiqa.toReview': (el) => {
    const r = state().result;
    if (el.dataset.prefill && r) ui.view['qa-prefill'] = { taskId: el.dataset.id, text: aiFixesAsComments(r) };
    openReview(el.dataset.id!);
  },
  'aiqa.reopen': (el) => {
    const c = (getDb().aiQaChecks || []).find((x) => x.id === el.dataset.id);
    if (!c) return;
    const s = state();
    Object.assign(s, { projectId: c.projectId, taskId: c.taskId || '', result: JSON.parse(c.result) as AiQaResult, resultFor: { projectId: c.projectId, taskId: c.taskId || '' }, error: '' });
    rerender();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },
});
