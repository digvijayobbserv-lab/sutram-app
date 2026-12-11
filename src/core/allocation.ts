import type { DB, TeamKey, User } from './types.ts';
import { EXEC_ROLE_FOR_TEAM, LEAD_ROLE_FOR_TEAM, isClient } from './permissions.ts';
import { userWorkload, isOpenTask } from './calc.ts';
import { addDays, today } from './util.ts';

export interface AssigneeRecommendation {
  userId: string;
  score: number;
  reasons: string[];
  activeTasks: number;
  activeUnits: number;
  overdueTasks: number;
  capacityHours: number | null;
  plannedHours: number;
}

function normalized(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function tokens(value: string): string[] {
  const stop = new Set(['and', 'the', 'for', 'with', 'from', 'work', 'task', 'client', 'project', 'services']);
  return [...new Set(value.toLowerCase().split(/[^a-z0-9+#.-]+/).filter((part) => part.length > 2 && !stop.has(part)))];
}

function rolesForTeam(team: string): string[] {
  const roles: string[] = [];
  if (EXEC_ROLE_FOR_TEAM[team]) roles.push(EXEC_ROLE_FOR_TEAM[team]);
  if (LEAD_ROLE_FOR_TEAM[team]) roles.push(LEAD_ROLE_FOR_TEAM[team]);
  if (team === 'Account Management') roles.push('account_manager', 'project_manager');
  return roles;
}

function rosterForUser(db: DB, user: User, agencyId: string | null | undefined) {
  const rows = db.employeeRoster || [];
  return rows.find((row) => !!user.employeeId && row.agencyId === agencyId && row.id === user.employeeId)
    || rows.find((row) => row.agencyId === agencyId && !!row.officialEmail && normalized(row.officialEmail) === normalized(user.email));
}

export function recommendAssignees(
  db: DB,
  team: TeamKey,
  projectId: string,
  dueDate: string,
  taskContext = '',
  limit = 4,
): AssigneeRecommendation[] {
  const project = db.projects.find((item) => item.id === projectId);
  if (!project) return [];
  const eligibleRoles = rolesForTeam(team);
  const agencyRoster = (db.employeeRoster || []).filter((row) => row.agencyId === project.agencyId);
  const simulatedProject = project.demo || project.pilotRehearsal;
  const requiredTerms = tokens([project.industry, ...project.services, taskContext].join(' '));
  const todayDate = today();
  return db.users
    .filter((user) => user.active && !isClient(user) && user.agencyId === project.agencyId && eligibleRoles.includes(user.role))
    .filter((user) => simulatedProject || !agencyRoster.length || !!rosterForUser(db, user, project.agencyId))
    .map((user) => {
      const roster = rosterForUser(db, user, project.agencyId);
      const workload = userWorkload(db, user.id, todayDate);
      const profileSkills = [...(user.skills || []), ...(roster?.skills || [])];
      const skillMatches = profileSkills.filter((skill) => {
        const terms = tokens(skill);
        return terms.some((term) => requiredTerms.some((need) => need === term || need.includes(term) || term.includes(need)));
      });
      const capacityWindowEnd = dueDate < addDays(todayDate, 7) ? dueDate : addDays(todayDate, 7);
      const relevantOpenTasks = db.tasks.filter((task) =>
        task.assigneeId === user.id && isOpenTask(task) && task.dueDate >= todayDate && task.dueDate <= capacityWindowEnd,
      );
      const plannedHours = relevantOpenTasks.reduce((sum, task) => sum + (task.estimatedHours || 0), 0);
      const capacity = user.weeklyCapacityHours ?? roster?.weeklyCapacityHours ?? null;
      const department = roster?.team || user.department;
      const sameDepartment = normalized(department) === normalized(team);
      let score = 100;
      const reasons = ['Eligible active account for this delivery team'];
      if (sameDepartment) {
        score += 15;
        reasons.push(`Department match: ${department}`);
      } else if (roster) reasons.push(`Role match; directory department is ${department}`);
      if (skillMatches.length) {
        score += Math.min(30, skillMatches.length * 10);
        reasons.push(`Declared skills match: ${[...new Set(skillMatches)].join(', ')}`);
      } else reasons.push(profileSkills.length ? 'No declared skill match' : 'Skills not provided');
      score -= workload.activeTasks * 5 + workload.overdue * 12 + Math.min(workload.activeQty, 100) * 0.25;
      reasons.push(`${workload.activeTasks} active tasks · ${workload.activeQty} active units · ${workload.overdue} overdue`);
      if (capacity === null) reasons.push('Capacity not provided; bandwidth is unknown');
      else {
        const remaining = Math.max(0, capacity - plannedHours);
        score += Math.min(20, (remaining / capacity) * 20);
        if (plannedHours > capacity) score -= 30;
        reasons.push(`${remaining} of ${capacity} declared weekly hours remain in the next 7 days`);
      }
      if (relevantOpenTasks.length) score -= relevantOpenTasks.length * 3;
      // Industry experience
      const industries = [...(user.industries || []), ...(roster?.industries || [])];
      const industryTerms = tokens(project.industry || '');
      const industryMatch = industries.filter((item) => tokens(item).some((term) => industryTerms.some((need) => need === term || need.includes(term) || term.includes(need))));
      if (industryMatch.length) {
        score += 12;
        reasons.push(`Industry experience: ${[...new Set(industryMatch)].join(', ')}`);
      } else if (industries.length) reasons.push(`No listed experience in ${project.industry || 'this industry'}`);
      // Existing client assignments
      const clientProjects = new Set(db.tasks.filter((task) => task.assigneeId === user.id && isOpenTask(task)).map((task) => task.projectId));
      const onThisClient = clientProjects.has(project.id) || project.team.memberIds.includes(user.id);
      clientProjects.delete(project.id);
      score -= clientProjects.size * 3;
      if (onThisClient) {
        score += 5;
        reasons.push('Already works on this client');
      }
      reasons.push(`${clientProjects.size} other active client account${clientProjects.size === 1 ? '' : 's'}`);
      // Verified history: only QA-approved work counts
      const verified = db.tasks.filter((task) => task.assigneeId === user.id && !!task.approvedAt);
      if (verified.length >= 3) {
        const onTime = verified.filter((task) => (task.approvedAt || '').slice(0, 10) <= task.dueDate).length / verified.length;
        const rework = verified.reduce((sum, task) => sum + (task.reworkCount || 0), 0) / verified.length;
        score += (onTime - 0.5) * 20 - rework * 5;
        reasons.push(`Verified history: ${verified.length} QA-approved tasks, ${Math.round(onTime * 100)}% on time, ${rework.toFixed(1)} rework per task`);
      } else reasons.push('Not enough QA-verified history yet; not scored');
      return {
        userId: user.id,
        score,
        reasons,
        activeTasks: workload.activeTasks,
        activeUnits: workload.activeQty,
        overdueTasks: workload.overdue,
        capacityHours: capacity,
        plannedHours,
      };
    })
    .sort((a, b) => b.score - a.score || a.activeTasks - b.activeTasks || a.userId.localeCompare(b.userId))
    .slice(0, Math.max(0, limit));
}
