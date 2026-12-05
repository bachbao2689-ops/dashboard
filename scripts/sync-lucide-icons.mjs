#!/usr/bin/env node
/**
 * Syncs exact SVG source geometry from `/Users/admin/Documents/antigravity/DASHBOARD/lucide-main`
 * (Lucide Icons source archive, ISC License) into standalone React components under
 * `Dev/src/components/common/icons/` so Dashboard builds cleanly on local and Vercel
 * without shipping the full `lucide-main` monorepo.
 *
 * Usage:
 *   node scripts/sync-lucide-icons.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const LUCIDE_ROOT = path.join(ROOT, 'lucide-main');
const LUCIDE_ICONS_DIR = path.join(LUCIDE_ROOT, 'icons');
const OUT_DIR = path.join(ROOT, 'Dev/src/components/common/icons');

const ALLOWED_TAGS = new Set(['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse']);

const ATTR_TO_REACT = {
  'stroke-width': 'strokeWidth',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'stroke-dasharray': 'strokeDasharray',
  'stroke-dashoffset': 'strokeDashoffset',
  'stroke-miterlimit': 'strokeMiterlimit',
  'stroke-opacity': 'strokeOpacity',
  'fill-opacity': 'fillOpacity',
  'fill-rule': 'fillRule',
  'clip-rule': 'clipRule',
};

/**
 * Curated Lucide Icons registry for Dashboard K COFFEE.
 * Each entry references an exact SVG filename (without `.svg`) in `lucide-main/icons/`.
 * `aliases` lists official Lucide aliases (from `lucide-main/icons/<name>.json`)
 * re-exported alongside the canonical PascalCase name for seamless codebase compatibility.
 */
export const LUCIDE_ICON_MANIFEST = [
  // Navigation & Layout
  { lucideName: 'layout-dashboard', aliases: [] },
  { lucideName: 'layout-grid', aliases: [] },
  { lucideName: 'folder-kanban', aliases: [] },
  { lucideName: 'panel-left', aliases: ['Sidebar'] },
  { lucideName: 'panel-left-close', aliases: [] },
  { lucideName: 'house', aliases: ['Home'] },
  { lucideName: 'menu', aliases: [] },
  { lucideName: 'list', aliases: [] },
  { lucideName: 'columns-2', aliases: [] },
  { lucideName: 'columns-3', aliases: [] },
  { lucideName: 'compass', aliases: [] },
  { lucideName: 'network', aliases: [] },
  { lucideName: 'navigation', aliases: [] },
  { lucideName: 'maximize-2', aliases: [] },
  { lucideName: 'ellipsis', aliases: ['MoreHorizontal'] },
  { lucideName: 'grip', aliases: [] },
  { lucideName: 'grip-vertical', aliases: [] },

  // Arrows & Chevrons
  { lucideName: 'arrow-left', aliases: [] },
  { lucideName: 'arrow-right', aliases: [] },
  { lucideName: 'arrow-up', aliases: [] },
  { lucideName: 'arrow-right-left', aliases: [] },
  { lucideName: 'arrow-up-down', aliases: [] },
  { lucideName: 'chevron-down', aliases: [] },
  { lucideName: 'chevron-left', aliases: [] },
  { lucideName: 'chevron-right', aliases: [] },
  { lucideName: 'chevron-up', aliases: [] },
  { lucideName: 'chevrons-right', aliases: [] },
  { lucideName: 'reply', aliases: [] },
  { lucideName: 'external-link', aliases: [] },

  // Actions & Controls
  { lucideName: 'plus', aliases: [] },
  { lucideName: 'circle-plus', aliases: ['PlusCircle'] },
  { lucideName: 'x', aliases: [] },
  { lucideName: 'check', aliases: [] },
  { lucideName: 'search', aliases: [] },
  { lucideName: 'funnel', aliases: ['Filter'] },
  { lucideName: 'sliders-horizontal', aliases: [] },
  { lucideName: 'pen-line', aliases: ['Edit3'] },
  { lucideName: 'pencil', aliases: [] },
  { lucideName: 'trash', aliases: ['Trash2'] },
  { lucideName: 'copy', aliases: [] },
  { lucideName: 'save', aliases: [] },
  { lucideName: 'download', aliases: [] },
  { lucideName: 'printer', aliases: [] },
  { lucideName: 'send', aliases: [] },
  { lucideName: 'refresh-cw', aliases: [] },
  { lucideName: 'refresh-ccw', aliases: [] },
  { lucideName: 'rotate-ccw', aliases: [] },
  { lucideName: 'archive', aliases: [] },
  { lucideName: 'bookmark', aliases: [] },
  { lucideName: 'list-filter', aliases: [] },
  { lucideName: 'rows-3', aliases: [] },
  { lucideName: 'eye', aliases: [] },
  { lucideName: 'eye-off', aliases: [] },
  { lucideName: 'scan-eye', aliases: [] },
  { lucideName: 'pin', aliases: [] },
  { lucideName: 'settings', aliases: [] },
  { lucideName: 'log-in', aliases: [] },
  { lucideName: 'log-out', aliases: [] },
  { lucideName: 'lock', aliases: [] },
  { lucideName: 'key-round', aliases: [] },

  // Status, Feedback & Progress
  { lucideName: 'circle', aliases: [] },
  { lucideName: 'circle-check', aliases: ['CheckCircle2'] },
  { lucideName: 'circle-check-big', aliases: ['CheckCircle'] },
  { lucideName: 'circle-x', aliases: ['XCircle'] },
  { lucideName: 'circle-play', aliases: ['PlayCircle'] },
  { lucideName: 'pause', aliases: [] },
  { lucideName: 'circle-exclamation-point', aliases: ['AlertCircle'] },
  { lucideName: 'triangle-exclamation-point', aliases: ['AlertTriangle'] },
  { lucideName: 'info', aliases: [] },
  { lucideName: 'loader-circle', aliases: ['Loader2'] },
  { lucideName: 'flame', aliases: [] },
  { lucideName: 'star', aliases: [] },
  { lucideName: 'sparkles', aliases: [] },
  { lucideName: 'shield', aliases: [] },
  { lucideName: 'shield-check', aliases: [] },
  { lucideName: 'shield-exclamation-point', aliases: ['ShieldAlert'] },

  // Workflow, Projects, Campaigns & Tasks
  { lucideName: 'megaphone', aliases: [] },
  { lucideName: 'list-todo', aliases: [] },
  { lucideName: 'square-check-big', aliases: ['CheckSquare'] },
  { lucideName: 'clipboard-list', aliases: [] },
  { lucideName: 'layers', aliases: ['Layers3'] },
  { lucideName: 'briefcase', aliases: [] },
  { lucideName: 'briefcase-business', aliases: [] },
  { lucideName: 'tag', aliases: [] },
  { lucideName: 'hash', aliases: [] },

  // Calendar & Time
  { lucideName: 'calendar', aliases: [] },
  { lucideName: 'calendar-days', aliases: [] },
  { lucideName: 'clock', aliases: [] },
  { lucideName: 'clock-3', aliases: [] },
  { lucideName: 'rotate-ccw-clock', aliases: ['History'] },

  // People & Organization
  { lucideName: 'user', aliases: [] },
  { lucideName: 'user-plus', aliases: [] },
  { lucideName: 'users', aliases: [] },
  { lucideName: 'users-round', aliases: [] },
  { lucideName: 'building', aliases: [] },
  { lucideName: 'building-complex', aliases: ['Building2'] },
  { lucideName: 'map-pin', aliases: [] },
  { lucideName: 'globe', aliases: [] },

  // Communication & Notifications
  { lucideName: 'bell', aliases: [] },
  { lucideName: 'bell-off', aliases: [] },
  { lucideName: 'bell-ring', aliases: [] },
  { lucideName: 'message-square', aliases: [] },
  { lucideName: 'mail', aliases: [] },
  { lucideName: 'phone', aliases: [] },
  { lucideName: 'at-sign', aliases: [] },
  { lucideName: 'bot', aliases: [] },

  // Documents, Media & Rich Text Editor
  { lucideName: 'file-text', aliases: [] },
  { lucideName: 'book-open', aliases: [] },
  { lucideName: 'image', aliases: [] },
  { lucideName: 'image-plus', aliases: [] },
  { lucideName: 'paperclip', aliases: [] },
  { lucideName: 'link-2', aliases: [] },
  { lucideName: 'letter-b', aliases: ['Bold'] },
  { lucideName: 'italic', aliases: [] },
  { lucideName: 'underline', aliases: [] },
  { lucideName: 'text-align-start', aliases: ['AlignLeft'] },
  { lucideName: 'code-xml', aliases: ['Code2'] },

  // Analytics & Charts
  { lucideName: 'activity', aliases: [] },
  { lucideName: 'chart-no-axes-column', aliases: ['BarChart2'] },
  { lucideName: 'chart-column', aliases: ['BarChart3'] },
  { lucideName: 'trending-up', aliases: [] },
  { lucideName: 'trending-down', aliases: [] },

  // Assets, Inventory & Devices
  { lucideName: 'box', aliases: [] },
  { lucideName: 'package', aliases: [] },
  { lucideName: 'qr-code', aliases: [] },
  { lucideName: 'camera', aliases: [] },
  { lucideName: 'camera-off', aliases: [] },
  { lucideName: 'laptop', aliases: [] },
  { lucideName: 'smartphone', aliases: [] },
  { lucideName: 'monitor-smartphone', aliases: [] },
  { lucideName: 'hard-drive', aliases: [] },
  { lucideName: 'database', aliases: [] },

  // Theme & Appearance
  { lucideName: 'sun', aliases: [] },
  { lucideName: 'moon', aliases: [] },
  { lucideName: 'palette', aliases: [] },
];

function toPascalCase(kebab) {
  return kebab
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function toKebabCase(pascal) {
  return pascal
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([a-zA-Z])([0-9])/g, '$1-$2')
    .toLowerCase();
}

function parseSvgNodes(svgContent, sourcePath) {
  const stripped = svgContent.replace(/<!--[\s\S]*?-->/g, '').trim();
  const innerMatch = stripped.match(/^<svg\b[^>]*>([\s\S]*?)<\/svg>$/);
  if (!innerMatch) {
    throw new Error(`Unexpected SVG wrapper in ${sourcePath}`);
  }

  const inner = innerMatch[1].trim();
  const nodes = [];
  const tagRegex = /<([a-zA-Z0-9]+)\b([^>]*?)\/>/g;
  let match;

  while ((match = tagRegex.exec(inner)) !== null) {
    const [, tag, rawAttrs] = match;
    if (!ALLOWED_TAGS.has(tag)) {
      throw new Error(`Unsupported SVG tag <${tag}> in ${sourcePath}`);
    }
    const attrs = {};
    const attrRegex = /([a-zA-Z0-9:-]+)="([^"]*)"/g;
    let attrMatch;
    while ((attrMatch = attrRegex.exec(rawAttrs)) !== null) {
      const [, rawKey, value] = attrMatch;
      const key = ATTR_TO_REACT[rawKey] ?? rawKey;
      attrs[key] = value;
    }
    nodes.push([tag, attrs]);
  }

  const leftover = inner.replace(tagRegex, '').trim();
  if (leftover.length > 0) {
    throw new Error(`Unparsed SVG inner content in ${sourcePath}: ${leftover}`);
  }

  if (nodes.length === 0) {
    throw new Error(`No SVG nodes found in ${sourcePath}`);
  }

  return nodes;
}

function main() {
  if (!fs.existsSync(LUCIDE_ICONS_DIR)) {
    console.error(`Missing Lucide source directory: ${LUCIDE_ICONS_DIR}`);
    process.exit(1);
  }

  const definitions = [];
  const aliasExports = [];
  const seenExports = new Set();

  for (const item of LUCIDE_ICON_MANIFEST) {
    const svgRel = path.join('icons', `${item.lucideName}.svg`);
    const svgAbs = path.join(LUCIDE_ROOT, svgRel);
    if (!fs.existsSync(svgAbs)) {
      throw new Error(`Lucide SVG not found: ${svgAbs}`);
    }

    const svgContent = fs.readFileSync(svgAbs, 'utf8');
    const nodes = parseSvgNodes(svgContent, svgRel);
    const canonicalName = toPascalCase(item.lucideName);

    if (seenExports.has(canonicalName)) {
      throw new Error(`Duplicate canonical Lucide export: ${canonicalName}`);
    }
    seenExports.add(canonicalName);

    const kebabAliases = item.aliases.map(toKebabCase);
    const aliasArg = kebabAliases.length > 0 ? `, ${JSON.stringify(kebabAliases)}` : '';

    definitions.push(
      `export const ${canonicalName} = /*#__PURE__*/ createLucideIcon(${JSON.stringify(item.lucideName)}, ${JSON.stringify(nodes)}${aliasArg});`,
    );

    for (const alias of item.aliases) {
      if (seenExports.has(alias)) {
        throw new Error(`Duplicate Lucide alias export: ${alias}`);
      }
      seenExports.add(alias);
      aliasExports.push(`export const ${alias} = ${canonicalName};`);
    }
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });

  const lucideIconsContent = `// AUTO-GENERATED from lucide-main (ISC License) by scripts/sync-lucide-icons.mjs
// Source archive: /Users/admin/Documents/antigravity/DASHBOARD/lucide-main/icons/*.svg
// Do not hand-edit SVG paths; update scripts/sync-lucide-icons.mjs and re-run \`node scripts/sync-lucide-icons.mjs\`.

import { createLucideIcon } from './createLucideIcon';

// Canonical Lucide Icons (${definitions.length} icons)
${definitions.join('\n')}

// Official Lucide Aliases (${aliasExports.length} aliases)
${aliasExports.join('\n')}
`;

  const indexContent = `export { createLucideIcon } from './createLucideIcon';
export type {
  LucideIcon,
  LucideIconData,
  LucideIconNode,
  LucideProps,
  SvgElementName,
} from './createLucideIcon';
export * from './lucideIcons';
`;

  fs.writeFileSync(path.join(OUT_DIR, 'lucideIcons.ts'), lucideIconsContent, 'utf8');
  fs.writeFileSync(path.join(OUT_DIR, 'index.ts'), indexContent, 'utf8');

  console.log(
    `Synced ${definitions.length} Lucide Icons (${aliasExports.length} official aliases) from lucide-main -> Dev/src/components/common/icons/`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
