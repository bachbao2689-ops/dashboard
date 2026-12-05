import { supabase } from './supabase';
import type { StaffProfile } from '../store/authStore';
import {canSubmitAssetRequest,isAssetApprover} from '../lib/roleScope';

export type BorrowAction = 'approve' | 'reject' | 'return';

export const localToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export const borrowStatusLabel = (status: string, returnedAt?: string | null) => {
  if (returnedAt) return 'Đã trả';
  return ({ pending: 'Chờ duyệt', approved: 'Đang mượn', rejected: 'Từ chối' } as Record<string, string>)[status] || status;
};

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export async function submitBorrowRequests(input: {
  assetIds: string[];
  dueDate: string;
  purpose: string;
  profile: StaffProfile | null;
}) {
  const { assetIds, dueDate, purpose, profile } = input;
  assert(profile?.id, 'Vui lòng đăng nhập bằng tài khoản nhân viên để mượn thiết bị.');
  assert(canSubmitAssetRequest(profile), 'Bạn không có quyền gửi yêu cầu mượn thiết bị.');
  assert(assetIds.length > 0 && new Set(assetIds).size === assetIds.length, 'Danh sách thiết bị không hợp lệ.');
  assert(/^\d{4}-\d{2}-\d{2}$/.test(dueDate) && dueDate >= localToday(), 'Hạn trả phải từ hôm nay trở đi.');
  assert(purpose.trim().length > 0, 'Vui lòng nhập lý do mượn.');

  const { error } = await supabase.rpc('dashboard_submit_asset_requests', {
    p_asset_ids: assetIds,
    p_due_date: dueDate,
    p_purpose: purpose.trim(),
  });
  if (error) throw new Error(error.message);
}

export async function transitionBorrowRequest(id: string, action: BorrowAction, profile: StaffProfile | null) {
  assert(profile?.id && isAssetApprover(profile), 'Chỉ Admin hoặc Leader Design được duyệt và xác nhận trả thiết bị.');
  const { error } = await supabase.rpc('dashboard_transition_asset_request', {
    p_request_id: id,
    p_action: action,
  });
  if (error) throw new Error(error.message);
}
