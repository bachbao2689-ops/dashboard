import type { WorkflowPerson } from '../../../lib/workflowHub';
import { Avatar } from '../../common/Avatar';

export function WorkflowAvatarGroup({ people, label }: { people: WorkflowPerson[]; label: string }) {
  return <div className="workflow-avatar-group" aria-label={label}>
    {people.length ? people.map(person => <span key={person.id} title={person.name} aria-label={person.name} className="workflow-avatar-wrap"><Avatar name={person.name} src={person.avatar_url} className="h-6 w-6 text-[9px]" /></span>) : <span className="text-xs text-gray-400">—</span>}
  </div>;
}

export function WorkflowPeopleRows({ pics, contributors, en, isCampaign = false }: { pics: WorkflowPerson[]; contributors: WorkflowPerson[]; en: boolean; isCampaign?: boolean }) {
  return (
    <div className="workflow-phase-people">
      {/* PIC Row: Compact capsule pill matching SUB row (avatars only, full list) */}
      <div className="workflow-people-row">
        <span className="workflow-people-label">PIC</span>
        {pics.length > 0 ? (
          <div
            className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2 py-0.5 rounded-full border shadow-2xs max-w-full bg-sky-50 dark:bg-sky-950/40 border-sky-200/90 dark:border-sky-800/80 text-sky-700 dark:text-sky-300"
            title={pics.map(p => p.name).join(', ')}
          >
            <span className="text-[9px] font-extrabold tracking-wider text-sky-700 dark:text-sky-300">
              PIC
            </span>
            <div className={pics.length > 5 ? 'grid grid-cols-[repeat(5,16px)] gap-0.5' : 'inline-grid grid-flow-col auto-cols-max -space-x-1.5'}>
              {pics.map(person => (
                <span key={person.id} title={person.name} className="shrink-0 rounded-full ring-1.5 ring-white dark:ring-slate-900 shadow-2xs">
                  <Avatar name={person.name} src={person.avatar_url} className="h-4 w-4 text-[7px]" />
                </span>
              ))}
            </div>
          </div>
        ) : (
          <span className="text-xs text-gray-400">—</span>
        )}
      </div>

      {/* Subtask Row: SUB capsule pill matching Projects/Campaigns tab */}
      <div className="workflow-people-row">
        <span className="workflow-people-label">{en ? 'Subtask' : 'Subtask'}</span>
        {contributors.length > 0 ? (
          <div
            className={`inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2 py-0.5 rounded-full border shadow-2xs max-w-full ${
              isCampaign
                ? 'bg-amber-50 dark:bg-amber-900/30 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400'
                : 'bg-violet-50 dark:bg-violet-900/30 border-violet-200 dark:border-violet-800 text-violet-700 dark:text-violet-400'
            }`}
            title={contributors.map(c => c.name).join(', ')}
          >
            <span className={`text-[9px] font-extrabold tracking-wider ${isCampaign ? 'text-amber-700 dark:text-amber-400' : 'text-violet-700 dark:text-violet-400'}`}>
              SUB
            </span>
            <div className={contributors.length > 5 ? 'grid grid-cols-[repeat(5,16px)] gap-0.5' : 'inline-grid grid-flow-col auto-cols-max -space-x-1.5'}>
              {contributors.map(person => (
                <span key={person.id} title={person.name} className="shrink-0 rounded-full ring-1.5 ring-white dark:ring-slate-900 shadow-2xs">
                  <Avatar name={person.name} src={person.avatar_url} className="h-4 w-4 text-[7px]" />
                </span>
              ))}
            </div>
          </div>
        ) : (
          <span className="text-xs text-gray-400">—</span>
        )}
      </div>
    </div>
  );
}
