export type ToastLang = 'en' | 'vi';

interface BilingualPair {
  en: string;
  vi: string;
}

const EXACT_PAIRS: BilingualPair[] = [
  // Workflow / Task / Phase / Campaign calendar & permission errors
  {
    en: 'Task dates must fit the phase and Project/Campaign calendar',
    vi: 'Lịch task phải nằm trong lịch của chặng và Dự án/Chiến dịch',
  },
  {
    en: 'Task dates must fit the phase calendar.',
    vi: 'Lịch task phải nằm trong lịch của chặng.',
  },
  {
    en: 'Invalid task dates',
    vi: 'Ngày bắt đầu / hạn chót của task không hợp lệ',
  },
  {
    en: 'Task PIC must be assigned to this phase',
    vi: 'Người phụ trách task phải được phân công trong chặng này',
  },
  {
    en: 'Reopen the phase before editing its gate',
    vi: 'Hãy mở lại chặng trước khi chỉnh sửa tiêu chí hoàn thành',
  },
  {
    en: 'Only Admin, Manager, Leader, or Phase PIC can complete or cancel a task',
    vi: 'Chỉ Admin, Manager, Leader hoặc PIC của chặng mới có thể hoàn thành hoặc hủy task',
  },
  {
    en: 'Only task status can be updated with this assignment',
    vi: 'Phân quyền hiện tại chỉ cho phép cập nhật trạng thái task',
  },
  {
    en: 'Cannot complete task: unavailable or update denied',
    vi: 'Không thể hoàn thành task: task không khả dụng hoặc bạn không có quyền cập nhật',
  },
  {
    en: 'Complete all tasks or at least 80% of the gate checklist',
    vi: 'Cần hoàn thành toàn bộ task hoặc tối thiểu 80% checklist của chặng',
  },
  {
    en: 'Task changed before details were saved',
    vi: 'Dữ liệu task vừa được cập nhật bởi người khác, vui lòng tải lại',
  },
  {
    en: 'Assign an active PIC',
    vi: 'Vui lòng chọn một PIC đang hoạt động',
  },
  {
    en: 'Invalid priority',
    vi: 'Mức độ ưu tiên không hợp lệ',
  },
  {
    en: 'Invalid gate checklist',
    vi: 'Danh sách tiêu chí chặng không hợp lệ',
  },
  {
    en: 'Invalid key criterion mark',
    vi: 'Đánh dấu tiêu chí trọng tâm không hợp lệ',
  },
  {
    en: 'Invalid task kind',
    vi: 'Loại task không hợp lệ',
  },
  // Auth / Account / Security
  {
    en: 'Authentication required',
    vi: 'Vui lòng đăng nhập để tiếp tục',
  },
  {
    en: 'Only Admin can manage Admin accounts',
    vi: 'Chỉ Admin mới có thể quản lý tài khoản Admin',
  },
  {
    en: 'Cannot change your own access',
    vi: 'Không thể tự thay đổi quyền truy cập của chính mình',
  },
  {
    en: 'Cannot edit another staff account',
    vi: 'Không thể chỉnh sửa tài khoản của nhân sự khác',
  },
  {
    en: 'Cannot remove the last Admin',
    vi: 'Không thể gỡ quyền Admin cuối cùng của hệ thống',
  },
  // Chat RPC errors
  {
    en: 'Invalid message length',
    vi: 'Độ dài tin nhắn không hợp lệ (1–64.000 ký tự)',
  },
  {
    en: 'Invalid destination',
    vi: 'Kênh hoặc người nhận không hợp lệ',
  },
  {
    en: 'Message has not been published',
    vi: 'Tin nhắn hẹn giờ chưa đến thời điểm gửi',
  },
  {
    en: 'Unknown channel action',
    vi: 'Thao tác kênh không hợp lệ',
  },
  {
    en: 'Reply missing',
    vi: 'Không tìm thấy phản hồi trong chuỗi',
  },
  {
    en: 'Invalid reaction',
    vi: 'Biểu tượng cảm xúc không hợp lệ',
  },
  {
    en: 'Invalid recipient',
    vi: 'Người nhận không hợp lệ',
  },
  // Common Vietnamese hardcoded controller messages -> EN support
  {
    en: 'Unable to create Campaign Subtask',
    vi: 'Không thể tạo Subtask Campaign',
  },
  {
    en: 'Unable to create Campaign Subtask. Check PIC/department permissions and try again.',
    vi: 'Không thể tạo Subtask Campaign. Kiểm tra quyền PIC/phòng ban rồi thử lại.',
  },
  {
    en: 'Status updated',
    vi: 'Đã cập nhật trạng thái',
  },
  {
    en: 'Unable to post comment',
    vi: 'Không thể gửi bình luận',
  },
  {
    en: 'Subtask created, but failed to save deliverable quantity',
    vi: 'Đã tạo subtask nhưng chưa lưu được sản lượng',
  },
  {
    en: 'Connection error',
    vi: 'Lỗi kết nối',
  },
];

const REGEX_TRANSLATIONS: Array<{
  pattern: RegExp;
  en: string;
  vi: string;
}> = [
  {
    pattern: /new row violates row-level security policy|insufficient_privilege|permission denied/i,
    en: 'You do not have permission to perform this action.',
    vi: 'Bạn không có quyền thực hiện thao tác này.',
  },
  {
    pattern: /duplicate key value violates unique constraint/i,
    en: 'This record already exists.',
    vi: 'Dữ liệu này đã tồn tại trong hệ thống.',
  },
  {
    pattern: /JWT expired|session.*expired|refresh_token_not_found/i,
    en: 'Your session has expired. Please sign in again.',
    vi: 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.',
  },
  {
    pattern: /Failed to fetch|NetworkError|Load failed|ERR_NETWORK|fetch failed/i,
    en: 'Network connection failed. Please try again.',
    vi: 'Không thể kết nối máy chủ, vui lòng thử lại.',
  },
];

function translateSegment(segment: string, lang: ToastLang): string {
  const trimmed = segment.trim();
  if (!trimmed) return segment;
  const lower = trimmed.toLowerCase();

  for (const pair of EXACT_PAIRS) {
    if (pair.en.toLowerCase() === lower || pair.vi.toLowerCase() === lower) {
      return pair[lang];
    }
  }

  for (const rule of REGEX_TRANSLATIONS) {
    if (rule.pattern.test(trimmed)) {
      return rule[lang];
    }
  }

  return trimmed;
}

/**
 * Translates system/backend toast messages (including "Prefix: English system error")
 * into the active UI language ('en' | 'vi') without altering JSX or non-matching text.
 */
export function localizeToastMessage(raw: string, lang: ToastLang): string {
  const trimmed = raw.trim();
  if (!trimmed) return raw;

  const exact = translateSegment(trimmed, lang);
  if (exact !== trimmed) return exact;

  const colonIdx = trimmed.indexOf(': ');
  if (colonIdx > 0 && colonIdx < trimmed.length - 2) {
    const prefix = trimmed.slice(0, colonIdx);
    const detail = trimmed.slice(colonIdx + 2);
    const translatedPrefix = translateSegment(prefix, lang);
    const translatedDetail = translateSegment(detail, lang);
    if (translatedPrefix !== prefix || translatedDetail !== detail) {
      return `${translatedPrefix}: ${translatedDetail}`;
    }
  }

  return raw;
}
