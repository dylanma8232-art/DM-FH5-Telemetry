import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

import { sqliteDb } from './sqlite-db.js';
import {
  DATA_DIR,
  invalidateTrackDetailCache,
  loadTracksDatabase,
  saveTracksDatabase,
  readTrackDetail,
  readTrackDetailAsync,
  writeTrackDetail,
  deleteTrackDetail
} from './track-store.js';

// 赛道持久化已下沉到 storage/track-store.js（A5），这里保留同名再导出避免改动既有导入方
export {
  invalidateTrackDetailCache,
  loadTracksDatabase,
  saveTracksDatabase,
  readTrackDetail,
  readTrackDetailAsync,
  writeTrackDetail,
  deleteTrackDetail
};


export function loadSession(sessionId, tracks) {
  const sessionsDir = path.join(DATA_DIR, 'sessions');
  const summaryPath = path.join(sessionsDir, `${sessionId}_summary.json`);
  
  if (fs.existsSync(summaryPath)) {
    try {
      const summary = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
      const actualTracks = tracks || loadTracksDatabase();
      if (actualTracks && summary.trackId && actualTracks[summary.trackId]) {
        summary.trackName = actualTracks[summary.trackId].name;
      }
      
      const inlineData = summary.data, inlinePositions = summary.positions;
      const loadDetailOnce = (obj) => {
        if (obj._detailLoaded) return;
        obj._detailLoaded = true;
        // 1. 优先从 SQLite 读取
        try {
          const row = sqliteDb.getSessionDetail(sessionId);
          if (row && row.hifi_data_br) {
            const decompressed = zlib.brotliDecompressSync(row.hifi_data_br);
            const detail = JSON.parse(decompressed.toString('utf8'));
            obj._data = detail.data || [];
            obj._positions = detail.positions || [];
            return;
          }
        } catch (sqliteErr) {
          console.error(`[loadSession] 从 SQLite 读取 ${sessionId} 数据失败:`, sqliteErr.message);
        }

        // 2. 降级从本地 Brotli/Gzip 压缩包读取，并自动迁移至 SQLite
        const hifiPath = path.join(sessionsDir, `${sessionId}_detail_hifi.json.br`);
        const lowfiPath = path.join(sessionsDir, `${sessionId}_detail_lowfi.json.br`);
        const brPath = path.join(sessionsDir, `${sessionId}_detail.json.br`);
        const gzPath = path.join(sessionsDir, `${sessionId}_detail.json.gz`);

        let targetPath = null;
        let isBrotli = true;

        if (fs.existsSync(hifiPath)) {
          targetPath = hifiPath;
        } else if (fs.existsSync(lowfiPath)) {
          targetPath = lowfiPath;
        } else if (fs.existsSync(brPath)) {
          targetPath = brPath;
        } else if (fs.existsSync(gzPath)) {
          targetPath = gzPath;
          isBrotli = false;
        }

        if (targetPath) {
          try {
            const buffer = fs.readFileSync(targetPath);
            const decompressed = isBrotli ? zlib.brotliDecompressSync(buffer) : zlib.gunzipSync(buffer);
            const detail = JSON.parse(decompressed.toString('utf8'));
            obj._data = detail.data || [];
            obj._positions = detail.positions || [];

            // 自动异步迁回 SQLite，以便下次闪电读取
            if (isBrotli && targetPath === hifiPath) {
              let lowfiBr = null;
              if (fs.existsSync(lowfiPath)) {
                lowfiBr = fs.readFileSync(lowfiPath);
              }
              sqliteDb.saveSessionDetail(sessionId, buffer, lowfiBr || buffer);
            }
          } catch (e) {
            console.error(`[loadSession] 解压 ${sessionId} 细节数据失败:`, e.message);
            obj._data = inlineData || [];
            obj._positions = inlinePositions || [];
          }
        } else {
          obj._data = inlineData || [];
          obj._positions = inlinePositions || [];
        }
      };

      Object.defineProperty(summary, 'data', {
        get() {
          if (!this._data) loadDetailOnce(this);
          return this._data;
        },
        set(val) {
          this._data = val;
        },
        configurable: true,
        enumerable: false
      });

      Object.defineProperty(summary, 'positions', {
        get() {
          if (!this._positions) loadDetailOnce(this);
          return this._positions;
        },
        set(val) {
          this._positions = val;
        },
        configurable: true,
        enumerable: false
      });

      return summary;
    } catch (err) {
      console.error(`[loadSession] 读取会话摘要 ${sessionId} 失败:`, err.message);
      return null;
    }
  }
  
  return null;
}



export function migrateOldSessions(baseDir = DATA_DIR) {
  const sessionsDir = path.join(baseDir, 'sessions');
  if (!fs.existsSync(sessionsDir)) return;
  
  try {
    const files = fs.readdirSync(sessionsDir);
    let migratedCount = 0;
    
    for (const file of files) {
      if (/^session_[a-zA-Z0-9_-]+\.json$/.test(file) && !/_(summary|detail|detail_hifi|detail_lowfi)\.json$/.test(file)) {
        const filePath = path.join(sessionsDir, file);
        try {
          const stats = fs.statSync(filePath);
          if (stats.isDirectory()) continue;
          
          console.log(`[Migration] 发现旧的历史会话文件: ${file} (${(stats.size / 1024 / 1024).toFixed(2)} MB)，正在转换并压缩...`);
          
          const rawContent = fs.readFileSync(filePath, 'utf8');
          const sessionData = JSON.parse(rawContent);
          const id = sessionData.id || file.replace('.json', '');
          
          if (!/^[a-zA-Z0-9_-]+$/.test(id) || fs.existsSync(path.join(sessionsDir,id+'_summary.json')) || fs.existsSync(filePath+'.original')) continue;
          const summaryData = {
            id: id,
            trackName: sessionData.trackName || '未知赛道',
            trackId: sessionData.trackId || null,
            savedAt: sessionData.savedAt || stats.mtime.toISOString(),
            autoRecorded: sessionData.autoRecorded ?? true,
            trackMode: sessionData.trackMode ?? false,
            tuneId: sessionData.tuneId || null,
            summary: sessionData.summary || {
              dataCount: sessionData.data ? sessionData.data.length : 0,
              positionCount: sessionData.positions ? sessionData.positions.length : 0,
              duration: sessionData.summary?.duration || 0
            },
            vehicle: sessionData.vehicle || null,
            laps: sessionData.laps || {},
            hasDetail: Boolean(sessionData.data?.length || sessionData.positions?.length)
          };
          
          const summaryPath = path.join(sessionsDir, `${id}_summary.json`);
          if (summaryData.hasDetail) {
            const detailData = {
              id: id,
              data: sessionData.data,
              positions: sessionData.positions || []
            };
            const detailPath = path.join(sessionsDir, `${id}_detail.json.br`);
            const compressed = zlib.brotliCompressSync(Buffer.from(JSON.stringify(detailData)), {
              params: {
                [zlib.constants.BROTLI_PARAM_QUALITY]: 9
              }
            });
            fs.writeFileSync(detailPath+'.tmp', compressed);
            fs.renameSync(detailPath+'.tmp',detailPath);
          }
          
          fs.writeFileSync(summaryPath+'.tmp', JSON.stringify(summaryData, null, 2), 'utf8');
          fs.renameSync(summaryPath+'.tmp',summaryPath);
          fs.renameSync(filePath,filePath+'.original');
          migratedCount++;
        } catch (err) {
          console.error(`[Migration] 转换旧文件失败 ${file}:`, err.message);
        }
      }
    }
    
    if (migratedCount > 0) {
      console.log(`[Migration] 成功转换并压缩了 ${migratedCount} 个旧历史会话文件。`);
    }
  } catch (err) {
    console.error('[Migration] 运行迁移任务失败:', err.message);
  }
}
