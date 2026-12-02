import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { analyzeSectors } from '../src/services/physics/telemetry-stats.js';
import { getBestLapNum } from '../src/services/physics/scoring.js';
import { restoreDirectory } from '../src/storage/backup-store.js';

test('两个 40 秒短圈分别计算分段，第一圈参与默认回放', () => {
  const points = [0, 1].flatMap(lapNum => Array.from({ length: 400 }, (_, i) => ({
    x: 90 * Math.cos(i * Math.PI / 200), z: 90 * Math.sin(i * Math.PI / 200), lapTime: i / 10, lapNum
  })));
  const result = analyzeSectors(points, 3, 40);
  assert.ok(result.totalDist > 560 && result.totalDist < 566);
  assert.ok(Math.abs(result.totalSectorTime - 39.9) < 0.001);
  assert.ok(result.sectors.every(s => s.sectorTime > 13));
  assert.equal(getBestLapNum([...Array(900).fill({ lapNumber: 0 }), { lapNumber: 1 }]), 0);
});

test('恢复中断时原目录完整，成功恢复支持数组并移除旧文件', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fh5-switch-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const dir = path.join(root, 'data');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'old.json'), '{}');
  const db = {checkpoint() {}, close() {}, reopen() {}, migrateAllOldSessions() {throw Error('interrupted');}};
  const archive = {'vehicles.json': [1, 2]};
  assert.throws(() => restoreDirectory(dir, archive, db), /interrupted/);
  assert.deepEqual(fs.readdirSync(dir), ['old.json']);
  db.migrateAllOldSessions = () => {};
  const backup = restoreDirectory(dir, archive, db);
  assert.deepEqual(fs.readdirSync(backup), ['old.json']);
  assert.deepEqual(fs.readdirSync(dir), ['vehicles.json']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'vehicles.json'))), [1, 2]);
});
