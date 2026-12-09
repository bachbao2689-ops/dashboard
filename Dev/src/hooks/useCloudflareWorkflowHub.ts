import { useMemo, useRef, useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { workspaceScope } from '../services/workspaceResources';
import { readTrialWorkflow } from '../services/cloudflareTrialClient';
import { createSharedResource } from '../lib/sharedResource';
import { useSharedResource } from './useSharedResource';
import { useWorkspaceDirectory } from './useWorkspaceData';
import type { HubTrack } from '../lib/workflowHub';
import type { Task } from './useTasks';

const emptyTracks: HubTrack[] = [];
const emptyTasks: Task[] = [];
const workflow = createSharedResource(async (scope: string) => {
  if (scope !== workspaceScope()) throw new Error('Phiên làm việc đã thay đổi.');
  const { tracks } = await readTrialWorkflow();
  if (scope !== workspaceScope()) throw new Error('Phiên làm việc đã thay đổi.');
  return tracks;
});
let currentScope = workspaceScope();
useAuthStore.subscribe(() => {
  const nextScope = workspaceScope();
  if (nextScope !== currentScope) {
    currentScope = nextScope;
    workflow.reset();
  }
});

export function useWorkflowHub() {
  const profile = useAuthStore(state => state.profile);
  const state = useSharedResource(workflow, workspaceScope(), Boolean(profile));
  const directory = useWorkspaceDirectory();
  const people = useMemo(() => (directory.data?.users ?? []).map(person => ({
    ...person, id: Number(person.id),
  })), [directory.data]);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const refresh = async () => { await Promise.all([state.refetch(), directory.refetch()]); };

  const mutate = async (operation: () => PromiseLike<{ data: any; error: unknown }>) => {
    if (locked.current) throw new Error('Đang lưu. Vui lòng chờ.');
    locked.current = true;
    setBusy(true);
    try {
      const { data, error } = await operation();
      if (error) throw error;
      await state.refetch();
      return data;
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };
  const updateTask = async (_task: Task, _values: Record<string, unknown>, _options?: { isPhasePic?: boolean }) => {
    throw new Error('Chỉnh sửa task chưa có trong bản thử Cloudflare.');
  };
  return {
    tracks: state.data ?? emptyTracks, tasks: emptyTasks, people, profile,
    connected: false, loading: state.loading, error: state.error || directory.error,
    busy, refreshTracks: state.refetch, refresh, mutate, updateTask,
  };
}
