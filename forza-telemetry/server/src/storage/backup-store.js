import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

export function readDirRecursive(dir) {
  const result = {};
  if (!fs.existsSync(dir)) return result;
  const items = fs.readdirSync(dir);
  for (const item of items) {
    const fullPath = path.join(dir, item);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      result[item] = readDirRecursive(fullPath);
    } else if (item.endsWith('.json')) {
      try {
        result[item] = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
      } catch (e) {
        result[item] = null;
      }
    } else if (item.endsWith('.gz') || item.endsWith('.br') || item.endsWith('.db')) {
      try {
        const buffer = fs.readFileSync(fullPath);
        result[item] = buffer.toString('base64');
      } catch (e) {
        result[item] = null;
      }
    }
  }
  return result;
}

function writeDirRecursive(dir, data, baseDir = dir) {
  const resolvedBase = path.resolve(baseDir);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!data || typeof data !== 'object' || Array.isArray(data)) return;

  for (const [key, value] of Object.entries(data)) {
    if (typeof key !== 'string' || !key || key.includes('/') || key.includes('\\') || key.includes('\0') || key.includes('..')) {
      throw new Error(`Invalid or suspicious backup key: ${key}`);
    }
    const fullPath = path.resolve(dir, key);
    const relativeToBase = path.relative(resolvedBase, fullPath);
    if (relativeToBase.startsWith('..') || path.isAbsolute(relativeToBase) || (!fullPath.startsWith(resolvedBase + path.sep) && fullPath !== resolvedBase)) {
      throw new Error(`Path traversal attempt blocked: ${key}`);
    }
    if (key.endsWith('.json')) {
        fs.writeFileSync(fullPath, JSON.stringify(value, null, 2), 'utf8');
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      writeDirRecursive(fullPath, value, baseDir);
    } else if ((key.endsWith('.gz') || key.endsWith('.br') || key.endsWith('.db')) && typeof value === 'string') {
      fs.writeFileSync(fullPath, Buffer.from(value, 'base64'));
    }
  }
}

// Stage on the same filesystem. Keep the complete original directory for recovery.
export function restoreDirectory(dataDir, data, database) {
  const staged = fs.mkdtempSync(dataDir + '_restore_');
  const backup = dataDir + '_backup_' + Date.now();
  let moved = false;
  let installed = false;
  try {
    writeDirRecursive(staged, data);
    const sqlitePath = path.join(staged, 'telemetry.db');
    if (fs.existsSync(sqlitePath)) {
      const probe = new Database(sqlitePath, { readonly: true });
      try {
        if (probe.pragma('quick_check', { simple: true }) !== 'ok') throw new Error('备份数据库校验失败');
      } finally { probe.close(); }
    }
    database.checkpoint();
    database.close();
    try {
      fs.renameSync(dataDir, backup);
      moved = true;
      fs.renameSync(staged, dataDir);
      installed = true;
      database.reopen();
      database.migrateAllOldSessions();
    } catch (err) {
      database.close();
      if (installed) fs.renameSync(dataDir, staged);
      if (moved) fs.renameSync(backup, dataDir);
      database.reopen();
      throw err;
    }
    return backup;
  } finally { fs.rmSync(staged, { recursive: true, force: true }); }
}
