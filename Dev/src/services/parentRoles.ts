import { supabase } from './supabase';

export async function saveParentPicAndSubRoles(
  kind: 'project' | 'campaign',
  entityId: string,
  picIds: string[],
  subIds: string[]
): Promise<{ error: Error | null }> {
  const picNums = Array.from(new Set(picIds.map(Number).filter((n) => Number.isFinite(n))));
  const picSet = new Set(picNums);
  const subNums = Array.from(
    new Set(subIds.map(Number).filter((n) => Number.isFinite(n) && !picSet.has(n)))
  );

  // 1. Set Primary / PIC roles via RPC
  const { error: picError } = await supabase.rpc('workflow_set_parent_pics', {
    p_kind: kind,
    p_parent: entityId,
    p_ids: picNums,
  });
  if (picError) {
    return { error: new Error(picError.message || 'Failed to update PICs') };
  }

  // 2. Sync lead_id on parent table
  const parentTable = kind === 'project' ? 'projects' : 'campaigns';
  await supabase
    .from(parentTable)
    .update({ lead_id: picNums[0] ?? null })
    .eq('id', entityId);

  // 3. Sync Sub-PIC rows (workflow_role = 'sub_pic')
  const memberTable = kind === 'project' ? 'project_members' : 'campaign_members';
  const fkCol = kind === 'project' ? 'project_id' : 'campaign_id';

  const { error: delSubErr } = await supabase
    .from(memberTable)
    .delete()
    .eq(fkCol, entityId)
    .eq('workflow_role', 'sub_pic');

  if (delSubErr) {
    return { error: new Error(delSubErr.message || 'Failed to clear old Sub-PICs') };
  }

  if (subNums.length > 0) {
    const rows = subNums.map((userId) => ({
      [fkCol]: entityId,
      user_id: userId,
      workflow_role: 'sub_pic',
    }));
    const { error: insSubErr } = await supabase.from(memberTable).insert(rows);
    if (insSubErr) {
      return { error: new Error(insSubErr.message || 'Failed to insert Sub-PICs') };
    }
  }

  return { error: null };
}
