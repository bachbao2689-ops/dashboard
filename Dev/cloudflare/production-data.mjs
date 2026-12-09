import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const localDirectory = new URL('../../.local-supabase/', import.meta.url);
const shapeUrl = new URL('cloudflare-staging/source-table-shape.json', localDirectory);
const schemaUrl = new URL('./schema.sql', import.meta.url);
const mainProject = 'pzomoqgycuwfftrblolr';
const pushTables = ['dashboard_push_config', 'push_subscriptions', 'push_deliveries'];
const integerTypes = new Set(['smallint', 'integer', 'bigint']);
const integerBounds = {
  smallint: [-32_768n, 32_767n],
  integer: [-2_147_483_648n, 2_147_483_647n],
  bigint: [-9_223_372_036_854_775_808n, 9_223_372_036_854_775_807n],
};

class ConversionError extends Error {}

function requireValid(condition, message) {
  if (!condition) throw new ConversionError(message);
}

const sqlIdentifier = (identifier) => '"' + identifier.replaceAll('"', '""') + '"';
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

function parseSnapshot(text) {
  // REST sends PostgreSQL numeric and bigint values as JSON numbers. Keep their original digits.
  return JSON.parse(text, (_key, value, context) => (
    typeof value === 'number' ? JSON.rawJSON(context.source) : value
  ));
}

function sortJson(value) {
  if (Array.isArray(value)) return value.map(sortJson);
  if (value && typeof value === 'object' && !JSON.isRawJSON(value)) {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortJson(value[key])]));
  }
  return value;
}

function integerText(value, type) {
  const numeric = JSON.isRawJSON(value) ? value.rawJSON : value;
  if (typeof numeric !== 'string' || !/^-?\d+$/.test(numeric)) return undefined;
  const parsed = BigInt(numeric);
  const [min, max] = integerBounds[type];
  return min <= parsed && parsed <= max ? parsed.toString() : undefined;
}

function timestampText(value) {
  if (typeof value !== 'string') return undefined;
  const match = /^([0-9]{4}-[0-9]{2}-[0-9]{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}(?::?\d{2})?)$/.exec(value);
  if (!match) return undefined;
  const [, date, time, fraction = '', zone] = match;
  const timezone = zone.length === 3 ? `${zone}:00` : zone;
  const seconds = new Date(`${date}T${time}${timezone}`);
  return Number.isFinite(seconds.valueOf())
    ? `${seconds.toISOString().slice(0, 19)}.${fraction.padEnd(6, '0')}Z`
    : undefined;
}

function arrayElementsMatch(value, elementType) {
  return value.every((item) => item === null || (Array.isArray(item)
    ? arrayElementsMatch(item, elementType)
    : elementType === 'text' ? typeof item === 'string' : integerText(item, 'bigint') !== undefined));
}

function columnValue(value, type) {
  if (value === null) return null;
  if (integerTypes.has(type)) return integerText(value, type);
  if (type === 'boolean') return typeof value === 'boolean' ? String(Number(value)) : undefined;
  if (type === 'jsonb') return JSON.stringify(sortJson(value));
  if (type === 'text[]' || type === 'bigint[]') {
    return Array.isArray(value) && arrayElementsMatch(value, type.slice(0, -2))
      ? JSON.stringify(value) : undefined;
  }
  if (type === 'timestamp with time zone') return timestampText(value);
  if (/^numeric(?:\(\d+,\d+\))?$/.test(type)) {
    const numeric = JSON.isRawJSON(value) ? value.rawJSON : value;
    return typeof numeric === 'string' && /^-?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?$/.test(numeric)
      ? numeric : undefined;
  }
  if (type === 'uuid') {
    return typeof value === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)
      ? value.toLowerCase() : undefined;
  }
  if (type === 'date') return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
  if (type === 'text' || /^character varying(?:\(\d+\))?$/.test(type)) {
    return typeof value === 'string' && !value.includes('\u0000') ? value : undefined;
  }
  return undefined;
}

function sqlValue(value, type) {
  if (value === null) return 'NULL';
  if (integerTypes.has(type) || type === 'boolean') return value;
  // Hex keeps data with line breaks or semicolons within a single SQL statement.
  if (/[;\r\n]/.test(value)) return `CAST(X'${Buffer.from(value).toString('hex')}' AS TEXT)`;
  return `'${value.replaceAll("'", "''")}'`;
}

function tableOrder(shape) {
  const tables = shape.tables.filter(({ name }) => !pushTables.includes(name));
  const names = new Set(tables.map(({ name }) => name));
  const ordered = [];
  const included = new Set();
  while (ordered.length < tables.length) {
    const start = ordered.length;
    for (const table of tables) {
      if (included.has(table.name)) continue;
      const dependencies = table.constraints.filter((key) => key.type === 'f' && key.refTable !== table.name);
      requireValid(dependencies.every(({ refTable }) => names.has(refTable)), `Excluded dependency for ${table.name}`);
      if (dependencies.every(({ refTable }) => included.has(refTable))) {
        included.add(table.name);
        ordered.push(table);
      }
    }
    requireValid(ordered.length > start, 'Foreign-key dependency cycle requires an explicit import order');
  }
  return ordered;
}

function tableRows(table, rows, legacyChatChannels) {
  requireValid(Array.isArray(rows), `Expected rows for ${table.name}`);
  return rows.map((sourceRow) => {
    let row = sourceRow;
    if (legacyChatChannels && table.name === 'chat_channels') {
      requireValid(row && !Object.hasOwn(row, 'is_private') && !Object.hasOwn(row, 'is_locked'),
        'Legacy channel mapping requires both group flags to be absent');
      row = { ...row, is_private: false, is_locked: false };
    }
    requireValid(row && typeof row === 'object' && !Array.isArray(row)
      && Object.keys(row).length === table.columns.length, `Column count differs for ${table.name}`);
    return table.columns.map(({ name, type, required }) => {
      requireValid(Object.hasOwn(row, name), `Missing column ${table.name}.${name}`);
      const value = columnValue(row[name], type);
      requireValid(value !== undefined && (value !== null || !required), `Invalid value for ${table.name}.${name}`);
      return value;
    });
  });
}

function rowDigest(rows) {
  const lines = rows.map((row) => JSON.stringify(row)).sort();
  return { count: lines.length, sha256: sha256(lines.join('\n')) };
}

function checkSource(snapshot, fixture) {
  requireValid(snapshot && typeof snapshot === 'object', 'Missing snapshot');
  requireValid(snapshot.projectRef === (fixture ? 'fixture' : mainProject), 'Unexpected snapshot project ref');
  requireValid(snapshot.captureMode === (fixture ? 'fixture' : 'rest-paginated')
    || (!fixture && snapshot.captureMode === 'postgres-consistent'), 'Unrecognized capture mode');
  requireValid(timestampText(snapshot.capturedAt) !== undefined, 'Missing or invalid capture time');
  requireValid(snapshot.tables && typeof snapshot.tables === 'object' && !Array.isArray(snapshot.tables), 'Missing snapshot tables');
}

function checkRestore(database, manifest, ordered) {
  const result = database.prepare('PRAGMA integrity_check').get();
  requireValid(result?.integrity_check === 'ok', 'SQLite integrity check failed');
  requireValid(!database.prepare('PRAGMA foreign_key_check').get(), 'Foreign-key check failed');
  for (const table of ordered) {
    const projection = table.columns.map(({ name }) => `CAST(${sqlIdentifier(name)} AS TEXT) AS ${sqlIdentifier(name)}`);
    const rows = database.prepare(`SELECT ${projection.join(', ')} FROM ${sqlIdentifier(table.name)}`).all();
    const actual = rowDigest(rows.map((row) => table.columns.map(({ name }) => row[name])));
    const expected = manifest.tables[table.name];
    requireValid(expected?.count === actual.count && expected.sha256 === actual.sha256,
      `Restore content differs for ${table.name}`);
  }
}

async function privatePath(input, existing = true) {
  const root = await realpath(fileURLToPath(localDirectory));
  const absolute = resolve(input);
  const parent = await realpath(dirname(absolute));
  const target = existing ? await realpath(absolute) : join(parent, basename(absolute));
  const delta = relative(root, target);
  requireValid(delta && delta !== '..' && !delta.startsWith('../') && !isAbsolute(delta), 'Use a path under .local-supabase');
  return target;
}

async function convert(snapshotPath, outputPath, shapeSha256, ordered, fixture, legacyChatChannels) {
  const source = await readFile(await privatePath(snapshotPath), 'utf8');
  const snapshot = parseSnapshot(source);
  checkSource(snapshot, fixture);
  requireValid(Object.keys(snapshot.tables).length === ordered.length, 'Snapshot table set differs from the expected business tables');

  const statements = [];
  const manifest = {
    projectRef: snapshot.projectRef,
    capturedAt: timestampText(snapshot.capturedAt),
    captureMode: snapshot.captureMode,
    snapshotSha256: sha256(source),
    shapeSha256,
    excludedTables: pushTables,
    schemaMappings: legacyChatChannels ? {
      'chat_channels.is_private': false,
      'chat_channels.is_locked': false,
    } : {},
    tables: {},
  };

  for (const table of ordered) {
    const rows = tableRows(table, snapshot.tables[table.name], legacyChatChannels);
    manifest.tables[table.name] = rowDigest(rows);
    const columns = table.columns.map(({ name }) => sqlIdentifier(name)).join(', ');
    const insert = `INSERT INTO ${sqlIdentifier(table.name)} (${columns}) VALUES `;
    const values = rows.map((row) => row.map((value, index) => sqlValue(value, table.columns[index].type)).join(', '));
    for (const row of values.sort()) {
      const statement = `${insert}(${row});`;
      requireValid(Buffer.byteLength(statement) <= 100_000, `D1 SQL size limit exceeded for ${table.name}`);
      statements.push(statement);
    }
  }

  const sql = statements.join('\n') + '\n';
  const database = new DatabaseSync(':memory:');
  try {
    database.exec(await readFile(schemaUrl, 'utf8'));
    database.exec('PRAGMA foreign_keys = ON; BEGIN;');
    database.exec(sql);
    checkRestore(database, manifest, ordered);
    database.exec('COMMIT;');
  } finally {
    database.close();
  }

  const output = await privatePath(outputPath, false);
  await mkdir(output, { mode: 0o700 });
  manifest.sqlSha256 = sha256(sql);
  await writeFile(join(output, 'data.sql'), sql, { flag: 'wx', mode: 0o600 });
  await writeFile(join(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  return manifest;
}

async function verify(bundlePath, databasePath, shapeSha256, ordered, fixture) {
  const bundle = await privatePath(bundlePath);
  const manifest = JSON.parse(await readFile(join(bundle, 'manifest.json'), 'utf8'));
  requireValid(manifest.projectRef === (fixture ? 'fixture' : mainProject), 'Unexpected bundle project ref');
  requireValid(manifest.shapeSha256 === shapeSha256, 'Bundle was created with a different source table shape');
  requireValid(manifest.sqlSha256 === sha256(await readFile(join(bundle, 'data.sql'))), 'Bundle SQL checksum differs');
  const database = new DatabaseSync(await privatePath(databasePath), { readOnly: true });
  try {
    checkRestore(database, manifest, ordered);
  } finally {
    database.close();
  }
  return manifest;
}

async function main() {
  const [command, input, output, ...flags] = process.argv.slice(2);
  const shape = await readFile(shapeUrl);
  const ordered = tableOrder(JSON.parse(shape));
  if (command === 'tables') {
    console.log(ordered.map(({ name }) => name).join('\n'));
    return;
  }
  const fixture = flags.includes('--fixture');
  const legacyChatChannels = flags.includes('--legacy-chat-channels');
  requireValid((command === 'convert' || command === 'verify') && input && output
    && flags.every((flag) => flag === '--fixture' || (flag === '--legacy-chat-channels' && command === 'convert')),
    'Usage: production-data.mjs tables | convert <snapshot.json> <bundle directory> [--fixture] [--legacy-chat-channels] | verify <bundle directory> <restored.sqlite> [--fixture]');
  const run = command === 'convert' ? convert : verify;
  const manifest = await run(input, output, sha256(shape), ordered, fixture, legacyChatChannels);
  console.log(JSON.stringify({
    command,
    tables: ordered.length,
    rows: Object.values(manifest.tables).reduce((sum, table) => sum + table.count, 0),
    sqlSha256: manifest.sqlSha256,
  }));
}

try {
  await main();
} catch (error) {
  // Engine or parser errors can contain source data. Print only errors composed by this script.
  console.error(error instanceof ConversionError ? error.message : 'Conversion or verification failed');
  process.exitCode = 1;
}
