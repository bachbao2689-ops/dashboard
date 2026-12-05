import {isTaskActive, isTaskDone, taskState} from './taskStatus.ts';

export interface WorkflowPerson { id: number; name: string; avatar_url?: string; role?: 'pic' | 'sub_pic' }
export interface HubPhase {
  id: string; title: string; position: number; start_date: string | null; due_date: string | null;
  status: string; version: number; opportunity: number | null; opportunity_note: string | null;
  can_edit_tasks: boolean; members: WorkflowPerson[];
  description?: string; gate_criteria?: GateCriterion[];
}
export interface GateCriterion { id: string; label: string; weight: number; checked: boolean; starred?: boolean }
export interface KeyGateCriterion extends GateCriterion { phaseId: string; phaseTitle: string; phasePosition: number }
export function extractKeyGateCriteria(track?: Pick<HubTrack, 'phases'> | null): KeyGateCriterion[] {
  if (!track?.phases?.length) return [];
  const result: KeyGateCriterion[] = [];
  for (const phase of track.phases) {
    for (const c of phase.gate_criteria || []) {
      const isStarred = Boolean(c.starred);
      if (isStarred) {
        result.push({ ...c, starred: true, phaseId: phase.id, phaseTitle: phase.title, phasePosition: phase.position });
      }
    }
  }
  return result;
}
export function formatEntityDuration(startDate?: string | null, endDate?: string | null, isEn = false): string {
  const s = startDate ? Date.parse(startDate.slice(0, 10)) : NaN;
  const e = endDate ? Date.parse(endDate.slice(0, 10)) : NaN;
  if (Number.isFinite(s) && Number.isFinite(e) && e >= s) {
    const days = Math.max(1, Math.round((e - s) / 86400000) + 1);
    return isEn ? `Completes in ${days} days` : `Hoàn thành trong ${days} ngày`;
  }
  if (endDate) {
    const rem = daysUntil(endDate);
    if (rem != null) {
      if (rem >= 0) return isEn ? `Completes in ${Math.max(1, rem)} days` : `Hoàn thành trong ${Math.max(1, rem)} ngày`;
      return isEn ? `${Math.abs(rem)}d overdue` : `Trễ ${Math.abs(rem)} ngày`;
    }
  }
  return isEn ? 'No duration set' : 'Chưa định thời gian';
}
export interface HubTrack {
  id: string; entity_type: 'project' | 'campaign'; entity_id: string; name: string; status: string;
  created_at?: string | null; start_date: string | null; due_date: string | null; root: boolean; asset: string | null;
  pics: WorkflowPerson[]; phases: HubPhase[];
  creator?: WorkflowPerson | null;
  sub_pics?: WorkflowPerson[];
  description?: string | null; priority?: string | null; department_id?: string | null;
  campaign_id?: string | null; budget?: number | null; channels?: string[] | null;
}
export function workflowTaskPeople(
  track: Pick<HubTrack, 'root' | 'pics' | 'creator'> | undefined,
  phase: Pick<HubPhase, 'members'> | undefined,
  actor: { id: number; name: string; avatar_url?: string | null } | null | undefined,
): WorkflowPerson[] {
  // The server's root flag grants the parent creator/PIC access without requiring
  // them to be added to every phase. Phase-only participants keep their scope.
  const people: WorkflowPerson[] = [...(phase?.members || []), ...(track?.pics || []), ...(track?.creator ? [track.creator] : [])];
  if (track?.root && actor) people.push({ id: actor.id, name: actor.name, avatar_url: actor.avatar_url || undefined });
  const unique = new Map<string, WorkflowPerson>();
  for (const person of people) if (!unique.has(String(person.id))) unique.set(String(person.id), person);
  return [...unique.values()];
}
/** Single source of truth for Lead (PIC) and SUB (Sub-PIC + contributors) across Workflow Hub cards & Detail Header. */
export function resolveWorkflowEntityPeople(
  entity: { pics?: WorkflowPerson[]; sub_pics?: WorkflowPerson[]; lead?: WorkflowPerson | null; creator?: WorkflowPerson | null; phases?: Array<{ members?: Array<WorkflowPerson & { role?: string }> }> } | null | undefined,
  contributors: WorkflowPerson[] = []
): { primaryLeads: WorkflowPerson[]; subMembers: WorkflowPerson[] } {
  if (!entity) return { primaryLeads: [], subMembers: [] };
  const leadMap = new Map<string, WorkflowPerson>();
  const addLead = (p?: WorkflowPerson | null) => {
    if (!p || p.id == null) return;
    const k = String(p.id);
    if (!leadMap.has(k)) leadMap.set(k, { id: p.id, name: p.name, avatar_url: p.avatar_url });
  };
  if (entity.lead) addLead(entity.lead);
  for (const p of entity.pics || []) addLead(p);
  if (leadMap.size === 0 && entity.creator) addLead(entity.creator);
  const primaryLeads = Array.from(leadMap.values());

  const subMap = new Map<string, WorkflowPerson>();
  const addSub = (p?: WorkflowPerson | null) => {
    if (!p || p.id == null) return;
    const k = String(p.id);
    if (leadMap.has(k) || subMap.has(k)) return;
    subMap.set(k, { id: p.id, name: p.name, avatar_url: p.avatar_url });
  };
  for (const p of entity.sub_pics || []) addSub(p);
  for (const phase of entity.phases || []) {
    for (const m of phase.members || []) {
      if (m.role === 'sub_pic') addSub(m);
    }
  }
  for (const p of contributors) addSub(p);
  for (const phase of entity.phases || []) {
    for (const m of phase.members || []) addSub(m);
  }
  return { primaryLeads, subMembers: Array.from(subMap.values()) };
}
export const workflowLink = (kind: 'project' | 'campaign', id: string, phase?: string) => `/workflow?${kind}=${encodeURIComponent(id)}${phase ? '&phase=' + encodeURIComponent(phase) : ''}`;
export const projectsLink = (kind: 'project' | 'campaign', id: string) => `/projects?${kind}=${encodeURIComponent(id)}`;
export function parentTasks<T extends { project_id?: string | null; campaign_id?: string | null }>(tasks: T[], kind: 'project' | 'campaign', id: string): T[] {
  return tasks.filter(task => kind === 'project' ? task.project_id === id : task.campaign_id === id && !task.project_id);
}
export const daysUntil = (date: string | null | undefined, now = new Date()) => date ? Math.round((Date.parse(date.slice(0, 10)) - Date.parse(localDay(now))) / 86400000) : null;
export const isDone = (status?: string | null) => ['done', 'completed', 'complete'].includes((status || '').trim().toLowerCase());
export function taskProgress(tasks: { status: string; workflow_status?: string | null }[]) {
  const active = tasks.filter(isTaskActive);
  const done = active.filter(isTaskDone).length;
  return { total: active.length, done, percent: active.length ? Math.round(done * 100 / active.length) : null };
}
export function displayDate(s: string | null | undefined, fallback = '—'): string {
  if (!s) return fallback;
  const isoDatePart = s.split('T')[0];
  const parts = isoDatePart.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
  }
  const d = new Date(s);
  if (isNaN(d.getTime())) return s;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export function displayDateTime(s: string | null | undefined, fallback = '—'): string {
  if (!s) return fallback;
  const d = new Date(s);
  if (isNaN(d.getTime())) return s;
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${hours}:${minutes} ${day}/${month}/${year}`;
}

export const inputDate = (s: string) => s.includes('/') ? s.split('/').reverse().join('-') : s || null;

type MetricTask = { status: string; workflow_status?: string | null; due_date?: string | null; start_date?: string | null; created_at?: string | null; completed_at?: string | null };
export const localDay = (date?: Date | string | null) => {
  if (!date) return '';
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
};
export function gateScore(criteria: GateCriterion[]) {
  const total = criteria.reduce((n, c) => n + c.weight, 0);
  return total ? Math.round(criteria.reduce((n, c) => n + (c.checked ? c.weight : 0), 0) * 100 / total) : null;
}
export function gateReady(tasks: { status: string; workflow_status?: string | null }[], criteria: GateCriterion[]) {
  const progress = taskProgress(tasks);
  const total = criteria.reduce((n, c) => n + c.weight, 0);
  const passed = criteria.reduce((n, c) => n + (c.checked ? c.weight : 0), 0);
  const tasksDone = progress.total > 0 && progress.done === progress.total;
  const checklistPassed = total > 0 && (passed / total) >= 0.8;
  return tasksDone || checklistPassed;
}
export function workflowMetrics(tasks: MetricTask[], now = new Date()) {
  const day = localDay(now), month = day.slice(0, 7);
  const current = tasks.filter(isTaskActive);
  // Each task belongs to one slice. Overdue never appears again in Todo/Doing.
  const buckets = [0, 0, 0, 0, 0];
  for (const t of current) {
    const created = t.created_at ? localDay(t.created_at) : (t.start_date ? t.start_date.slice(0, 10) : '');
    const completed = t.completed_at ? localDay(t.completed_at) : null;
    const due = t.due_date ? t.due_date.slice(0, 10) : '';
    const state = taskState(t);
    const done = state === 'done';

    const relevant = (created && created.slice(0, 7) === month) ||
      (completed && completed.slice(0, 7) === month) ||
      (due && due.slice(0, 7) === month) ||
      (!done && (!created || created <= day));

    if (!relevant) continue;

    const isOverdue = due && due < day;
    const isReview = state === 'in_review';
    const isDoing = state === 'in_progress';

    const index = done ? 0 : isOverdue ? 3 : isReview ? 2 : isDoing ? 1 : 4;
    buckets[index]++;
  }
  const completed = current.filter(t => isTaskDone(t) && t.completed_at);
  const cycle = completed.map(t => ({ end: Date.parse(t.completed_at!), start: Date.parse(t.start_date || t.created_at || '') })).filter(t => Number.isFinite(t.start) && t.end >= t.start);
  const dated = completed.filter(t => t.due_date);
  return {
    progress: taskProgress(current).percent,
    velocity: cycle.length ? Math.round(cycle.reduce((n, t) => n + (t.end - t.start) / 86400000, 0) / cycle.length * 10) / 10 : null,
    onTime: dated.length ? Math.round(dated.filter(t => localDay(t.completed_at!) <= t.due_date!.slice(0, 10)).length * 100 / dated.length) : null,
    buckets,
  };
}


export type EntityScheduleTone = "emerald" | "rose" | "amber" | "sky" | "slate";
export interface EntityScheduleMeta {
  isCompleted: boolean;
  daysLeft: number | null;
  daysLeftText: string;
  daysLeftTone: EntityScheduleTone;
  statusLabel: string;
  statusTone: Exclude<EntityScheduleTone, "slate">;
}

export function getEntityScheduleMeta(
  entity: { status?: string | null; isCompletedEntity?: boolean; due_date?: string | null },
  isEn = false,
  now = new Date(),
): EntityScheduleMeta {
  const isCompleted = Boolean(entity.isCompletedEntity || isDone(entity.status));
  const daysLeft = daysUntil(entity.due_date, now);

  if (isCompleted) {
    return {
      isCompleted: true,
      daysLeft,
      daysLeftText: isEn ? "Completed" : "Hoàn thành",
      daysLeftTone: "emerald",
      statusLabel: isEn ? "Completed" : "Hoàn thành",
      statusTone: "emerald",
    };
  }
  if (daysLeft != null && daysLeft < 0) {
    const overdue = Math.abs(daysLeft);
    return {
      isCompleted: false,
      daysLeft,
      daysLeftText: isEn ? `${overdue}d overdue` : `Trễ ${overdue} ngày`,
      daysLeftTone: "rose",
      statusLabel: isEn ? "Overdue" : "Quá hạn",
      statusTone: "rose",
    };
  }
  if (daysLeft != null && daysLeft <= 3) {
    return {
      isCompleted: false,
      daysLeft,
      daysLeftText:
        daysLeft === 0
          ? isEn
            ? "Due today"
            : "Hôm nay"
          : isEn
          ? `${daysLeft}d left`
          : `Còn ${daysLeft} ngày`,
      daysLeftTone: "amber",
      statusLabel: isEn ? "Due Soon" : "Sắp hạn",
      statusTone: "amber",
    };
  }
  if (daysLeft != null) {
    return {
      isCompleted: false,
      daysLeft,
      daysLeftText: isEn ? `${daysLeft}d left` : `Còn ${daysLeft} ngày`,
      daysLeftTone: "sky",
      statusLabel: isEn ? "On Track" : "Đúng hạn",
      statusTone: "sky",
    };
  }
  return {
    isCompleted: false,
    daysLeft: null,
    daysLeftText: isEn ? "No deadline" : "Chưa có hạn",
    daysLeftTone: "slate",
    statusLabel: isEn ? "On Track" : "Đúng hạn",
    statusTone: "sky",
  };
}

export type WorkflowTimelineTone = "sky" | "emerald" | "amber" | "rose" | "slate";
export interface ComputedPhaseDot {
  idx: number;
  posPct: number;
  tone: WorkflowTimelineTone;
  isPhaseDone: boolean;
  linePassedDot: boolean;
  phaseDaysLeft: number | null;
  isAheadOfTimeline?: boolean;
}
export interface ComputedCardTimeline {
  effectiveStartDay: string;
  dueDay: string;
  hasDeadline: boolean;
  progressFillPct: number;
  lineTone: WorkflowTimelineTone;
  gradientStyle: string;
  phaseDots: ComputedPhaseDot[];
}
export function computeWorkflowCardTimeline(
  entity: {
    status?: string | null;
    isCompletedEntity?: boolean;
    created_at?: string | null;
    start_date?: string | null;
    due_date?: string | null;
    phases?: Array<{ id?: string; status?: string | null; start_date?: string | null; due_date?: string | null }> | null;
    tasks?: Array<{ workflow_phase_id?: string | number | null; status?: string | null; workflow_status?: string | null }> | null;
  },
  now = new Date(),
): ComputedCardTimeline {
  const isCompleted = Boolean(entity.isCompletedEntity || isDone(entity.status));
  const createdDay = localDay(entity.created_at);
  const startDay = localDay(entity.start_date);
  const dueDay = localDay(entity.due_date);
  const todayDay = localDay(now);
  const hasDeadline = Boolean(dueDay);
  const daysLeft = hasDeadline ? daysUntil(dueDay, now) : null;

  const phases = entity.phases || [];
  const earliestPhaseDue = phases
    .map((p) => localDay(p.due_date))
    .filter(Boolean)
    .sort()[0] || "";

  // Canonical Project/Campaign axis across UI: start_date first (fallback created_at if missing/inverted) -> due_date
  let effectiveStartDay = startDay || createdDay || todayDay;
  if (
    startDay &&
    createdDay &&
    ((dueDay && startDay > dueDay && createdDay <= dueDay) ||
      (earliestPhaseDue && startDay > earliestPhaseDue && createdDay <= earliestPhaseDue))
  ) {
    effectiveStartDay = createdDay;
  }

  const startMs = effectiveStartDay ? Date.parse(effectiveStartDay) : NaN;
  const endMs = dueDay ? Date.parse(dueDay) : NaN;
  const nowMs = todayDay ? Date.parse(todayDay) : NaN;

  let progressFillPct = 0;
  if (!hasDeadline) {
    progressFillPct = 0;
  } else if (isCompleted) {
    progressFillPct = 100;
  } else if (daysLeft != null && daysLeft < 0) {
    progressFillPct = 100;
  } else if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs && Number.isFinite(nowMs)) {
    const rawPct = ((nowMs - startMs) / (endMs - startMs)) * 100;
    progressFillPct = Math.min(100, Math.max(nowMs >= startMs ? 6 : 0, Math.round(rawPct)));
  } else {
    progressFillPct = daysLeft === 0 ? 100 : 12;
  }

  const totalPhases = phases.length;
  const rawPositions = phases.map((phase, idx) => {
    const fallbackPct = totalPhases <= 1 ? 50 : 6 + (idx / (totalPhases - 1)) * 88;
    const pDueDay = localDay(phase.due_date);
    let rawPct = fallbackPct;

    if (pDueDay && hasDeadline && Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
      const pDueMs = Date.parse(pDueDay);
      if (Number.isFinite(pDueMs)) {
        const ratio = Math.min(1, Math.max(0, (pDueMs - startMs) / (endMs - startMs)));
        rawPct = 6 + ratio * 88;
      }
    }
    return { phase, idx, pDueDay, rawPct, fallbackPct };
  });

  // Spread evenly when all phases coincide on one position; separate colliding clusters locally
  const distinctRawSet = new Set(rawPositions.map((r) => Math.round(r.rawPct * 10)));
  let resolvedPositions = rawPositions.map((r) => r.rawPct);
  if (totalPhases > 1 && distinctRawSet.size <= 1) {
    resolvedPositions = rawPositions.map((r) => r.fallbackPct);
  } else if (totalPhases > 1) {
    const minGap = Math.min(4.5, 84 / Math.max(1, totalPhases - 1));
    let i = 0;
    while (i < resolvedPositions.length) {
      let j = i + 1;
      while (j < resolvedPositions.length && Math.abs(resolvedPositions[j] - resolvedPositions[j - 1]) < minGap) {
        j++;
      }
      if (j - i > 1) {
        const center = resolvedPositions.slice(i, j).reduce((a, b) => a + b, 0) / (j - i);
        const span = (j - i - 1) * minGap;
        const clusterStart = Math.max(6, Math.min(94 - span, center - span / 2));
        for (let k = i; k < j; k++) {
          resolvedPositions[k] = clusterStart + (k - i) * minGap;
        }
      }
      i = j;
    }
  }

  // Timeline bar vs Phase dot/label color contract:
  // Bar (lineTone):
  // - slate (Gray, 0%): missing deadline
  // - emerald (Green): Completed (100%) OR strictly 1 active (sky) Phase ahead of timeline by > 2 days with no unstarted prior phase / overdue phase
  // - rose (Red, 100%): Project/Campaign overdue (now > due_date, daysLeft < 0)
  // - amber (Orange): unfinished phase overdue (>= 1d), OR unstarted (slate) phase precedes active/done phase, OR 2+ active phases with 1 crossed by timeline fill, OR timeline already running (>0%) with no phases created / all phases unstarted (slate)
  // - sky (Blue): actively in progress (0..2d to active Phase, or 2+ active phases with none past timeline)
  // Phase Dot & Hover Label (dotMeta.tone — 4 states):
  // - emerald (Green): Phase Done / Completed
  // - rose (Red): Phase Overdue (overdue/rejected status, phaseDaysLeft <= -1 unfinished, or overdue parent)
  // - sky (Blue): Phase In Progress (in_progress/active/in_review or has active/started tasks)
  // - slate (Gray): No tasks created / Phase Not Started (todo/pending/backlog with 0 or only todo tasks)
  const isParentOverdue = Boolean(hasDeadline && !isCompleted && daysLeft != null && daysLeft < 0);
  const totalSpanDays =
    Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
      ? (endMs - startMs) / 86400000
      : null;

  const tasksByPhaseId = new Map<string, NonNullable<typeof entity.tasks>>();
  for (const t of entity.tasks || []) {
    if (!isTaskActive(t)) continue;
    const pid = t.workflow_phase_id != null ? String(t.workflow_phase_id) : "";
    if (!pid) continue;
    const list = tasksByPhaseId.get(pid);
    if (list) list.push(t);
    else tasksByPhaseId.set(pid, [t]);
  }

  const phaseDots: ComputedPhaseDot[] = rawPositions.map(({ phase, idx, pDueDay }, i) => {
    const posPct = Math.round(resolvedPositions[i] * 10) / 10;
    const rawStatus = (phase.status || "").trim().toLowerCase().replace(/[ _]+/g, "-");
    const isPhaseDone = rawStatus === "completed" || isDone(phase.status);
    const phaseDaysLeft = pDueDay ? daysUntil(pDueDay, now) : null;
    const estUndatedDaysLeft =
      !pDueDay && totalSpanDays != null && hasDeadline
        ? ((posPct - progressFillPct) / 88) * totalSpanDays
        : null;
    const linePassedDot = pDueDay
      ? !isCompleted && !isPhaseDone && phaseDaysLeft != null && phaseDaysLeft <= -1
      : !isCompleted &&
        !isPhaseDone &&
        hasDeadline &&
        progressFillPct > 6 &&
        progressFillPct > posPct &&
        (estUndatedDaysLeft == null || estUndatedDaysLeft <= -1);

    const phaseTasks = phase.id ? tasksByPhaseId.get(String(phase.id)) || [] : [];
    const hasStartedTask = phaseTasks.some((t) => taskState(t) !== "todo");
    const isPhaseActiveStatus = [
      "in-progress",
      "active",
      "doing",
      "in-review",
      "in-qa",
      "review",
      "pending-approval",
    ].includes(rawStatus);
    const isPhaseOverdue =
      !isCompleted &&
      !isPhaseDone &&
      (rawStatus === "overdue" ||
        rawStatus === "rejected" ||
        (phaseDaysLeft != null && phaseDaysLeft <= -1) ||
        (isParentOverdue && (phaseDaysLeft == null || phaseDaysLeft < 0)) ||
        (!pDueDay && linePassedDot));

    let tone: WorkflowTimelineTone = "slate";
    if (isCompleted || isPhaseDone) {
      tone = "emerald";
    } else if (isPhaseOverdue) {
      tone = "rose";
    } else if (isPhaseActiveStatus || hasStartedTask) {
      tone = "sky";
    } else {
      tone = "slate";
    }

    const aheadDays = phaseDaysLeft != null ? phaseDaysLeft : estUndatedDaysLeft;
    const isAheadOfTimeline =
      tone === "sky" &&
      hasDeadline &&
      posPct > progressFillPct &&
      aheadDays != null &&
      aheadDays > 2;

    return {
      idx,
      posPct,
      tone,
      isPhaseDone,
      linePassedDot,
      phaseDaysLeft,
      isAheadOfTimeline,
    };
  });

  const hasDistinctPhaseDueDates =
    totalPhases > 1 ? distinctRawSet.size > 1 : Boolean(rawPositions[0]?.pDueDay);
  const lastProgressedIdx = phaseDots.reduce((max, d, i) => (d.tone !== "slate" ? i : max), -1);
  const hasUnstartedBeforeProgress =
    lastProgressedIdx > 0 && phaseDots.slice(0, lastProgressedIdx).some((d) => d.tone === "slate");
  const activeSkyDots = phaseDots.filter((d) => d.tone === "sky");
  const multiActiveHasTimedOut =
    activeSkyDots.length >= 2 &&
    activeSkyDots.some((d) => d.linePassedDot || (hasDistinctPhaseDueDates && hasDeadline && progressFillPct > d.posPct));
  const hasOverdueOrPassedPhase = phaseDots.some(
    (d) => !d.isPhaseDone && (d.linePassedDot || d.tone === "amber" || d.tone === "rose"),
  );
  const timelineRunningWithoutStartedPhase =
    hasDeadline &&
    !isCompleted &&
    !isParentOverdue &&
    progressFillPct > 0 &&
    (totalPhases === 0 || phaseDots.every((d) => d.tone === "slate"));

  let lineTone: WorkflowTimelineTone = "sky";
  if (!hasDeadline) {
    lineTone = "slate";
  } else if (isCompleted) {
    lineTone = "emerald";
  } else if (isParentOverdue) {
    lineTone = "rose";
  } else if (
    hasOverdueOrPassedPhase ||
    hasUnstartedBeforeProgress ||
    multiActiveHasTimedOut ||
    timelineRunningWithoutStartedPhase
  ) {
    lineTone = "amber";
  } else if (activeSkyDots.length === 1 && Boolean(activeSkyDots[0].isAheadOfTimeline)) {
    lineTone = "emerald";
  } else {
    lineTone = "sky";
  }

  const gradientStyle =
    lineTone === "rose"
      ? "bg-gradient-to-r from-rose-500 to-red-500"
      : lineTone === "amber"
      ? "bg-gradient-to-r from-amber-500 to-orange-400"
      : lineTone === "emerald"
      ? "bg-gradient-to-r from-emerald-500 to-teal-400"
      : lineTone === "sky"
      ? "bg-gradient-to-r from-sky-500 to-blue-500"
      : "bg-slate-400 dark:bg-slate-500";

  return {
    effectiveStartDay,
    dueDay,
    hasDeadline,
    progressFillPct,
    lineTone,
    gradientStyle,
    phaseDots,
  };
}

export type WorkflowHubStatusBucket = "open" | "due_soon" | "overdue" | "unphased" | "done";

/** Map each Project/Campaign card to its top summary filter box; returns null when 0-phase entity has phase creation disabled. */
export function classifyWorkflowHubStatusBucket(
  entity: { status?: string | null; isCompletedEntity?: boolean; phases?: unknown[] | null },
  timeline: Pick<ComputedCardTimeline, "lineTone">,
  allowPhaseCreation = true,
): WorkflowHubStatusBucket | null {
  const isCompleted = Boolean(entity.isCompletedEntity || isDone(entity.status));
  const totalPhases = entity.phases?.length || 0;

  if (totalPhases === 0 && !allowPhaseCreation) return null;
  if (isCompleted) return "done";
  if (totalPhases === 0) return "unphased";
  if (timeline.lineTone === "rose") return "overdue";
  if (timeline.lineTone === "amber") return "due_soon";
  if (timeline.lineTone === "emerald") return "done";
  return "open";
}
