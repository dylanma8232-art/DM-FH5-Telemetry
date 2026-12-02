import fs from 'node:fs';
import path from 'node:path';
import { stateManager } from '../services/state-manager.js';

// 调校变更较小，同步完成替换后发布到共享对象，避免并发请求交错提交旧快照。
export function commitTune(id, tune, directory = stateManager.DATA_DIR) {
  const next = {...stateManager.tunes};
  if (tune) next[id] = tune;
  else delete next[id];
  const dest = path.join(directory,'tunes.json');
  fs.mkdirSync(directory,{recursive:true});
  fs.writeFileSync(dest+'.tmp',JSON.stringify(next,null,2));
  fs.renameSync(dest+'.tmp',dest);
  if (tune) stateManager.tunes[id] = tune;
  else delete stateManager.tunes[id];
  stateManager.setLeaderboardCache(null);
  try { fs.copyFileSync(dest,dest+'.bak'); }
  catch (err) { console.warn('[调校] 备份未写入',err.message); }
}
