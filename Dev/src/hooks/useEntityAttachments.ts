import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { supabase } from '../services/supabase';
import { useAuthStore } from '../store/authStore';
import { getKnownServerEpoch } from '../lib/workspaceEpoch';

const attachmentsCache = new Map<string, { epoch: number | null; list: EntityAttachmentItem[] }>();

export interface EntityAttachmentItem {
  id: string;
  name: string;
  url: string;
  mime_type?: string;
  size?: number;
  created_at: string;
}

export function useEntityAttachments(
  kind: 'project' | 'campaign' | 'task' | 'project_subtask' | 'campaign_subtask',
  entityId?: string | null,
  initialAttachmentUrl?: string | null
) {
  const profile = useAuthStore((s) => s.profile);
  const [attachments, setAttachments] = useState<EntityAttachmentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    if (!entityId) {
      setAttachments([]);
      return;
    }
    const cacheKey = `${kind}:${entityId}`;
    const ep = getKnownServerEpoch();
    const hit = attachmentsCache.get(cacheKey);
    if (hit && ((ep !== null && hit.epoch === ep) || (ep === null && hit.epoch === null))) {
      setAttachments(hit.list);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('activity_log')
        .select('id, metadata, created_at')
        .eq('entity_type', kind)
        .eq('entity_id', entityId)
        .eq('action', 'attachments_updated')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(1);

      if (!error && data && data.length > 0) {
        const list = Array.isArray((data[0] as any)?.metadata?.attachments)
          ? ((data[0] as any).metadata.attachments as EntityAttachmentItem[])
          : [];
        attachmentsCache.set(cacheKey, { epoch: getKnownServerEpoch(), list });
        setAttachments(list);
        return;
      }

      if (initialAttachmentUrl) {
        const cleanName = decodeURIComponent(initialAttachmentUrl.split('/').pop()?.split('?')[0] || 'Attachment');
        const fallback = [
          {
            id: `init-${entityId}`,
            name: cleanName,
            url: initialAttachmentUrl,
            created_at: new Date().toISOString(),
          },
        ];
        attachmentsCache.set(cacheKey, { epoch: getKnownServerEpoch(), list: fallback });
        setAttachments(fallback);
      } else {
        attachmentsCache.set(cacheKey, { epoch: getKnownServerEpoch(), list: [] });
        setAttachments([]);
      }
    } finally {
      setLoading(false);
    }
  }, [kind, entityId, initialAttachmentUrl]);

  useEffect(() => {
    void load();
  }, [load]);

  const persistList = async (nextList: EntityAttachmentItem[]) => {
    if (!entityId) return false;
    const { error } = await supabase.from('activity_log').insert({
      workspace_id: '9000eae0-528c-47a2-b6f3-eba019d4edca',
      user_id: profile?.id || null,
      action: 'attachments_updated',
      entity_type: kind,
      entity_id: entityId,
      metadata: { attachments: nextList },
    });
    if (error) {
      toast.error('Không thể lưu danh sách đính kèm');
      return false;
    }
    attachmentsCache.set(`${kind}:${entityId}`, { epoch: getKnownServerEpoch(), list: nextList });
    setAttachments(nextList);
    return true;
  };

  const uploadFiles = async (files: FileList | File[]) => {
    if (!entityId) return;
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    setUploading(true);
    try {
      const uploaded: EntityAttachmentItem[] = [];
      for (const file of fileArray) {
        const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `${kind}s/${entityId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${cleanName}`;
        const { data, error } = await supabase.storage
          .from('attachments')
          .upload(path, file, { upsert: false });
        if (error || !data) {
          toast.error(`Lỗi tải tệp ${file.name}${error?.message ? `: ${error.message}` : ''}`);
          continue;
        }
        const url = supabase.storage.from('attachments').getPublicUrl(data.path).data.publicUrl;
        uploaded.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: file.name,
          url,
          mime_type: file.type,
          size: file.size,
          created_at: new Date().toISOString(),
        });
      }
      if (uploaded.length > 0) {
        const nextList = [...attachments, ...uploaded];
        if (await persistList(nextList)) {
          toast.success(`Đã đính kèm ${uploaded.length} tệp`);
        }
      }
    } finally {
      setUploading(false);
    }
  };

  const removeAttachment = async (attachmentId: string) => {
    const nextList = attachments.filter((item) => item.id !== attachmentId);
    if (await persistList(nextList)) {
      toast.success('Đã xóa tệp đính kèm');
    }
  };

  return {
    attachments,
    loading,
    uploading,
    uploadFiles,
    removeAttachment,
    reloadAttachments: load,
  };
}
