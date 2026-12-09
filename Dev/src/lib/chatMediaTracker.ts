import type { ChatMessageItem } from '../services/chatLocalStore';

export interface TrackedChatFile {
  id: string;
  messageId: string;
  name: string;
  url: string;
  isImage: boolean;
  authorName: string;
  createdAt: string;
}

export interface TrackedChatLink {
  id: string;
  messageId: string;
  title: string;
  url: string;
  domain: string;
  authorName: string;
  createdAt: string;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|avif|svg|bmp|heic)(\?.*)?$/i;
const FILE_EXT_RE = /\.(pdf|docx?|xlsx?|pptx?|csv|txt|zip|rar|7z|mp4|mov|mp3|wav|fig|ai|psd|sketch|dmg|pkg)(\?.*)?$/i;
const STORAGE_FILE_RE = /(\/storage\/v1\/|chat-files\/|task-attachments\/)/i;

function isFileUrl(url: string): boolean {
  return IMAGE_EXT_RE.test(url) || FILE_EXT_RE.test(url) || STORAGE_FILE_RE.test(url);
}

function isImageUrl(url: string, label?: string): boolean {
  if (IMAGE_EXT_RE.test(url)) return true;
  if (label && IMAGE_EXT_RE.test(label)) return true;
  return false;
}

function fileNameFromUrl(url: string, fallback = 'Tệp đính kèm'): string {
  try {
    const clean = url.split('?')[0];
    const seg = decodeURIComponent(clean.slice(clean.lastIndexOf('/') + 1));
    if (seg && seg.length <= 120) return seg;
  } catch {}
  return fallback;
}

function domainFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function scanBody(
  body: string,
  messageId: string,
  authorName: string,
  createdAt: string,
  files: TrackedChatFile[],
  links: TrackedChatLink[],
  seenFileUrls: Set<string>,
  seenLinkUrls: Set<string>
) {
  if (!body) return;
  const handledUrls = new Set<string>();

  // 1) Markdown images & links: ![alt](url) or [label](url)
  const mdRe = /(!?)\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = mdRe.exec(body)) !== null) {
    const isBang = m[1] === '!';
    const label = (m[2] || '').trim();
    const url = (m[3] || '').trim();
    if (!url) continue;
    handledUrls.add(url);

    if (isBang || isFileUrl(url)) {
      const key = `${messageId}:${url}`;
      if (!seenFileUrls.has(key)) {
        seenFileUrls.add(key);
        files.push({
          id: key,
          messageId,
          name: label && label !== 'image' ? label : fileNameFromUrl(url),
          url,
          isImage: isBang || isImageUrl(url, label),
          authorName,
          createdAt,
        });
      }
    } else {
      const key = `${messageId}:${url}`;
      if (!seenLinkUrls.has(key)) {
        seenLinkUrls.add(key);
        links.push({
          id: key,
          messageId,
          title: label || domainFromUrl(url),
          url,
          domain: domainFromUrl(url),
          authorName,
          createdAt,
        });
      }
    }
  }

  // 2) Bare URLs not already captured in markdown
  const bareRe = /https?:\/\/[^\s<>)"'\]]+/g;
  while ((m = bareRe.exec(body)) !== null) {
    const url = m[0].replace(/[.,;!?]+$/, '');
    if (!url || handledUrls.has(url)) continue;
    handledUrls.add(url);

    if (isFileUrl(url)) {
      const key = `${messageId}:${url}`;
      if (!seenFileUrls.has(key)) {
        seenFileUrls.add(key);
        files.push({
          id: key,
          messageId,
          name: fileNameFromUrl(url),
          url,
          isImage: isImageUrl(url),
          authorName,
          createdAt,
        });
      }
    } else {
      const key = `${messageId}:${url}`;
      if (!seenLinkUrls.has(key)) {
        seenLinkUrls.add(key);
        links.push({
          id: key,
          messageId,
          title: domainFromUrl(url),
          url,
          domain: domainFromUrl(url),
          authorName,
          createdAt,
        });
      }
    }
  }
}

export function extractChatFilesAndLinks(messages: ChatMessageItem[]): {
  files: TrackedChatFile[];
  links: TrackedChatLink[];
} {
  const files: TrackedChatFile[] = [];
  const links: TrackedChatLink[] = [];
  const seenFileUrls = new Set<string>();
  const seenLinkUrls = new Set<string>();

  for (const msg of messages) {
    scanBody(msg.body, msg.id, msg.authorName || 'Thành viên', msg.createdAt, files, links, seenFileUrls, seenLinkUrls);
    if (Array.isArray(msg.replies)) {
      for (const rep of msg.replies) {
        scanBody(rep.body, msg.id, rep.authorName || 'Thành viên', rep.createdAt, files, links, seenFileUrls, seenLinkUrls);
      }
    }
  }

  files.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  links.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return { files, links };
}
