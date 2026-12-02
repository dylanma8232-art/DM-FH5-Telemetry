import { useState, useEffect, useMemo, useRef } from 'react';
import { toast } from '../components/shared/Toast';
import { api } from '../services/api';
import {
  SESSION_PAGE_SIZE,
  buildGgData,
  buildGroupedAchievements,
  buildSectorTimingData,
  filterSessions,
  formatLeaderboardTime,
  formatSessionDate,
  formatSessionTime,
  getDiagnosisStyle,
  getUniqueTracks,
  getVehicleClass
} from '../utils/sessionHistory';

export function useSessionHistory({ onNavigate, navIntent }) {

  // 比赛记录状态
  const [sessions, setSessions] = useState([]);
  const [vehiclesList, setVehiclesList] = useState({});
  const [selectedSession, setSelectedSession] = useState(null);
  const requests = useRef({});
  function beginRequest(key) {
    const token = Symbol(key);
    requests.current[key] = token;
    return () => requests.current[key] === token;
  }
  const [selectedLap, setSelectedLap] = useState(null);
  const [referenceId, setReferenceId] = useState('');
  const [referenceLap, setReferenceLap] = useState(null);
  const [labelRevision, setLabelRevision] = useState(0);
  const [analysis, setAnalysis] = useState(null);
  const [sessionDetail, setSessionDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('overview'); // Changed from activeChart
  const [diagnosis, setDiagnosis] = useState(null);
  const [sessionTune, setSessionTune] = useState(null);
  const [channelsData, setChannelsData] = useState(null);
  const [channelsLoading, setChannelsLoading] = useState(false);
  const [advancedData, setAdvancedData] = useState(null);
  const [advancedLoading, setAdvancedLoading] = useState(false);
  const [turnsData, setTurnsData] = useState(null);
  const [turnsLoading, setTurnsLoading] = useState(false);
  const [activeTurnIdx, setActiveTurnIdx] = useState(0);
  const [zoomOnSelect, setZoomOnSelect] = useState(false);
  const [trackTurnsData, setTrackTurnsData] = useState(null);
  const [sessionSearchQuery, setSessionSearchQuery] = useState('');
  const [trackFilter, setTrackFilter] = useState('');
  const [tunes, setTunes] = useState({});
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(null);

  // 圈速排行榜状态
  const [lbEntries, setLbEntries] = useState([]);
  const [lbLoading, setLbLoading] = useState(false);
  const [lbExpandedKeys, setLbExpandedKeys] = useState(new Set());
  const [lbTrendData, setLbTrendData] = useState(null);
  const [selectedLbTrackId, setSelectedLbTrackId] = useState(null);
  const [lbTrendLoading, setLbTrendLoading] = useState(false);
  const [lbLoaded, setLbLoaded] = useState(false);
  // Round 6: 排行榜趋势缓存 - 使用Map缓存已加载的趋势数据
  const lbTrendCacheRef = useRef(new Map());
  const lbTrendLoadingSetRef = useRef(new Set());

  // Round 2: session detail是否已加载（延迟加载标记）
  const [detailLoaded, setDetailLoaded] = useState(false);

  // Round 3: Tab缓存 - 已加载的tab数据不重复请求
  const loadedTabsRef = useRef(new Set(['overview']));

  // Round 5: 批量操作
  const [selectedSessionIds, setSelectedSessionIds] = useState(new Set());
  const [batchMode, setBatchMode] = useState(false);



  // Round 9: Session列表分页
  const [sessionPage, setSessionPage] = useState(1);
  // 赛道标签筛选器
  const uniqueTracks = useMemo(() => getUniqueTracks(sessions), [sessions]);

  // 按赛道分组的成就墙数据
  const groupedAchievements = useMemo(
    () => buildGroupedAchievements(lbEntries, sessions, vehiclesList),
    [lbEntries, sessions]
  );

  // G-G 摩擦力圆：降采样 + 缓存峰值
  const ggData = useMemo(() => buildGgData(channelsData), [channelsData]);

  // 分段用时数据缓存
  const sectorTimingData = useMemo(() => buildSectorTimingData(advancedData), [advancedData]);

  const myFilteredSessions = filterSessions(sessions, sessionSearchQuery, trackFilter);

  
  useEffect(() => {
    Promise.all([api.vehicles.list(), api.vehicles.getCatalog()])
      .then(([received, catalog]) => {
        const directory = Object.fromEntries((catalog || []).map(vehicle => [String(vehicle.ordinal), vehicle]));
        setVehiclesList({ ...directory, ...(received || {}) });
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    loadSessions();
    loadTunes();
    loadLeaderboard();
  }, []);

  // Round 5: 键盘快捷键
  useEffect(() => {
    const handleKeyDown = (e) => {
      // 忽略输入框内的按键
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;

      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        // 左右箭头切换Session
        e.preventDefault();
        const idx = myFilteredSessions.findIndex(s => s.id === selectedSession);
          if (e.key === 'ArrowLeft' && idx > 0) {
            loadAnalysis(myFilteredSessions[idx - 1].id);
          } else if (e.key === 'ArrowRight' && idx < myFilteredSessions.length - 1) {
            loadAnalysis(myFilteredSessions[idx + 1].id);
          }
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        // 上下箭头切换Tab
        e.preventDefault();
        const allSubTabs = ['overview', 'professional_review', 'ai_coach'];
        const curIdx = allSubTabs.indexOf(activeTab);
        if (e.key === 'ArrowUp' && curIdx > 0) {
          setActiveTab(allSubTabs[curIdx - 1]);
        } else if (e.key === 'ArrowDown' && curIdx < allSubTabs.length - 1) {
          setActiveTab(allSubTabs[curIdx + 1]);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [myFilteredSessions, selectedSession, activeTab, detailLoaded]);

  // Round 5: 批量删除
  const batchDelete = async () => {
    try {
      const ids = Array.from(selectedSessionIds);
      const results = await Promise.allSettled(ids.map(id => api.sessions.delete(id)));
      const deleted = new Set(ids.filter((_, i) => results[i].status === 'fulfilled'));
      const failed = new Set(ids.filter(id => !deleted.has(id)));
      setSessions(prev => prev.filter(s => !deleted.has(s.id)));
      if (deleted.has(selectedSession)) {
        requests.current = {};
        setLoading(false);
        setSelectedSession(null);
        setAnalysis(null);
        setSessionDetail(null);
        setDiagnosis(null);
        setActiveTab('overview');
        setDetailLoaded(false);
        loadedTabsRef.current = new Set(['overview']);
        setChannelsData(null);
        setAdvancedData(null);
        setTurnsData(null);
      }
      setSelectedSessionIds(failed);
      setBatchMode(failed.size > 0);
      if (failed.size) toast('部分记录删除失败，已保留选中项', 'error');
      else toast(`已删除 ${ids.length} 条记录`, 'success');
    } catch (e) {
      toast('批量删除失败', 'error');
    }
  };

  // B10：把未关联（未知赛道）的比赛记录重新归入正确赛道。
  // 后端 PUT /api/sessions/:id/track 与 /api/sessions/batch/track 早已存在，此前前端无任何入口。
  const linkSessionTrack = async (sessionId, { trackId, trackName }) => {
    if (!trackName) {
      toast('请选择要关联的赛道', 'warning');
      return false;
    }
    try {
      await api.sessions.linkTrack(sessionId, { trackId, trackName });
      toast(`已关联至「${trackName}」`, 'success');
      await loadSessions();
      return true;
    } catch (e) {
      toast('关联赛道失败: ' + e.message, 'error');
      return false;
    }
  };

  const batchLinkTracks = async (sessionIds, { trackId, trackName }) => {
    const ids = [...(sessionIds || [])];
    if (ids.length === 0) {
      toast('请先勾选要关联的比赛记录', 'warning');
      return false;
    }
    if (!trackName) {
      toast('请选择要关联的赛道', 'warning');
      return false;
    }
    try {
      const result = await api.sessions.batchLinkTrack({ sessionIds: ids, trackId, trackName });
      if (result.failed?.length) {
        setSelectedSessionIds(new Set(result.failed));
        await loadSessions();
        toast('已关联 '+result.updatedCount+' 场，失败记录仍被选中','warning');
        return false;
      }
      toast(`已将 ${ids.length} 条记录关联至「${trackName}」`, 'success');
      await loadSessions();
      return true;
    } catch (e) {
      toast('批量关联赛道失败: ' + e.message, 'error');
      return false;
    }
  };

  // Round 5: 批量导出CSV
  // B02：连续触发 <a>.click() 会被浏览器拦成「只下第一个」，这里按 400ms 步进串行下载，
  // 并逐项 toast 进度；纯前端节流，后端契约不变。
  const batchExportCSV = async () => {
    const ids = [...selectedSessionIds];
    if (ids.length === 0) {
      toast('请先勾选要导出的比赛记录', 'warning');
      return;
    }
    let success = 0;
    try {
      for (let i = 0; i < ids.length; i += 1) {
        toast(`正在导出第 ${i + 1}/${ids.length} 个文件…`, 'info', 1200);
        await downloadBlob('csv', ids[i], 'telemetry_' + ids[i] + '.csv');
        success += 1;
        if (i < ids.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 400));
        }
      }
      toast(`已导出 ${success}/${ids.length} 个CSV`, 'success');
    } catch (e) {
      toast(`批量导出中断（已成功 ${success}/${ids.length} 个）`, 'error');
    }
  };



  // Round 5: 切换选择Session
  const toggleSessionSelect = (e, sessionId) => {
    e.stopPropagation();
    setSelectedSessionIds(prev => {
      const next = new Set(prev);
      if (next.has(sessionId)) next.delete(sessionId);
      else next.add(sessionId);
      return next;
    });
  };

  // 处理跨页导航意图
  useEffect(() => {
    if (!navIntent) return;
    // 从其他模块跳转到圈速榜
    if (navIntent._subTab === 'leaderboard') {
      setTrackFilter('');
      setSelectedSession(null);
      // 优先使用直接传递的trackName
      if (navIntent.trackName) {
        setTrackFilter(navIntent.trackName);
      } else if (navIntent.trackId && sessions.length > 0) {
        const matched = sessions.find(s => s.trackId === navIntent.trackId);
        if (matched) setTrackFilter(matched.trackName);
      }
    } else if (navIntent.trackId && !navIntent.trackName) {
      setSelectedSession(null);
      if (sessions.length > 0) {
        const matched = sessions.find(s => s.trackId === navIntent.trackId);
        if (matched) setTrackFilter(matched.trackName);
      }
    } else if (navIntent.trackName) {
      setTrackFilter(navIntent.trackName);
    }
    if (navIntent.tuneId) {
      setSessionSearchQuery(tunes[navIntent.tuneId]?.name || '');
    }
  }, [navIntent, tunes, sessions]);

  const loadSessions = async () => {
    try {
      const data = await api.sessions.list();
      setSessions(data);
    } catch (e) {
      toast('加载比赛记录失败', 'error');
    }
  };

  const loadTunes = async () => {
    try {
      const data = await api.tunes.list();
      const map = {};
      (Array.isArray(data) ? data : []).forEach(t => {
        if (t.id) map[t.id] = t;
      });
      setTunes(map);
    } catch (e) {
      toast('加载调校方案失败', 'error');
    }
  };

  // Round 1: 删除session功能
  const deleteSession = async (id) => {
    try {
      await api.sessions.delete(id);
      setSessions(prev => prev.filter(s => s.id !== id));
      if (selectedSession === id) {
        requests.current = {};
        setLoading(false);
        setSelectedSession(null);
        setAnalysis(null);
        setSessionDetail(null);
        setDiagnosis(null);
        setActiveTab('overview');
        setDetailLoaded(false);
        loadedTabsRef.current = new Set(['overview']);
      }
      setShowDeleteConfirm(null);
      toast('比赛记录已删除', 'success');
    } catch (e) {
      toast('删除失败', 'error');
    }
  };

  // Round 2: 选中session时只加载 analysis + diagnosis（轻量），不加载完整session detail
  const loadAnalysis = async (sessionId) => {
    requests.current = {};
    requests.current.sessionId = sessionId;
    const current = beginRequest('overview');
    setLoading(true);
    try {
      const [analysisData, diagnosisData] = await Promise.all([
        api.analysis.getOverview(sessionId), api.analysis.getDiagnosis(sessionId)
      ]);
      if (!current()) return;
      setAnalysis(analysisData);
      setDiagnosis(diagnosisData);
      setSessionTune(null);
      if (selectedSession !== sessionId) {
        setDetailLoaded(false);
        setSessionDetail(null);
        loadedTabsRef.current = new Set(['overview']);
        setChannelsData(null);
        setAdvancedData(null);
        setTurnsData(null);
      }
      if (selectedSession !== sessionId) { setSelectedLap(null); setReferenceLap(null); setReferenceId(''); }
      setSelectedSession(sessionId);
      if (analysisData.tuneSnapshot) setSessionTune(analysisData.tuneSnapshot);
      else if (diagnosisData?.tuneId) {
        const tune = await api.tunes.get(diagnosisData.tuneId).catch(() => null);
        if (current()) setSessionTune(tune);
      }
    } catch {
      if (current()) toast('加载分析失败', 'error');
    } finally {
      if (current()) setLoading(false);
    }
  };

  // Round 2: 延迟加载回放所需的会话通道（地图兜底走线），只取最小字段集
  const loadSessionDetail = async (sessionId) => {
    if (detailLoaded) return;
    const current = beginRequest('detail');
    try {
      const detailData = await api.sessions.getTelemetryCompact(sessionId, {
        fields: 'positions',
        positionFields: 'x,y,z'
      });
      if (!current()) return;
      setSessionDetail(detailData);
      setDetailLoaded(true);
    } catch (e) {
      if (!current()) return;
      toast('加载遥测数据失败', 'error');
    }
  };

  const saveReviewPlan = async draft => {
    const id = selectedSession;
    try {
      const {plan,tuneId,tuneSnapshot} = await api.sessions.saveReviewPlan(id,draft);
      setAnalysis(prev => prev?.sessionId === id ? {...prev, reviewPlan:plan,tuneId,tuneSnapshot} : prev);
      if (requests.current.sessionId === id && tuneSnapshot) { setSessionTune(tuneSnapshot); setLabelRevision(r=>r+1); }
      await loadSessions();
      toast('验证记录已保存','success');
    } catch (e) { toast(e.message || '保存失败','error'); }
  };
  const labelLap = async (lap, label, range) => {
    const sessionId = selectedSession;
    try {
      const { labels, ranges } = await api.sessions.labelLap(sessionId, lap, label, range);
      setAnalysis(prev => prev?.sessionId === sessionId ? {...prev, trainingLabels:labels, trainingRanges:ranges} : prev);
      if (requests.current.sessionId === sessionId) setLabelRevision(revision => revision + 1);
    } catch (e) { toast(e.message || '保存圈标记失败','error'); }
  };
  const loadTelemetryChannels = async (startDist = null, endDist = null, force = false) => {
    if (!selectedSession) return;
    if (!force && channelsData?.selection === selectedLap && channelsData && channelsData.sessionId === selectedSession && startDist === null && endDist === null) return;
    setChannelsLoading(true);
    const current = beginRequest('channels');
    try {
      const data = await api.analysis.getChannels(selectedSession, 4, startDist, endDist, selectedLap);
      if (!current()) return;
      if (data) data.sessionId = selectedSession;
      setChannelsData({ ...data, selection: selectedLap });
    } catch (e) {
      if (!current()) return;
      toast('加载遥测数据失败', 'error');
    } finally {
      if (current()) setChannelsLoading(false);
    }
  };

  const loadAdvancedAnalysis = async (startDist = null, endDist = null, force = false) => {
    if (!selectedSession) return;
    if (!force && advancedData?.labelRevision === labelRevision && advancedData.selection === selectedLap && advancedData.reference === referenceLap && advancedData.referenceId === referenceId && advancedData.sessionId === selectedSession && startDist === null && endDist === null) return;
    setAdvancedLoading(true);
    const current = beginRequest('advanced');
    try {
      const data = await api.analysis.getAdvanced(selectedSession, 3, startDist, endDist, selectedLap, referenceLap, referenceId);
      if (!current()) return;
      if (data) data.sessionId = selectedSession;
      setAdvancedData({ ...data, labelRevision, selection: selectedLap, reference: referenceLap, referenceId });
    } catch (e) {
      if (!current()) return;
      console.error('加载高级分析失败', e);
    } finally {
      if (current()) setAdvancedLoading(false);
    }
  };

  const loadTurnsData = async () => {
    if (!selectedSession) return;
    if (turnsData?.selection === selectedLap && turnsData && turnsData.sessionId === selectedSession) return;
    setTurnsLoading(true);
    const current = beginRequest('turns');
    try {
      const data = await api.analysis.getTurns(selectedSession, selectedLap);
      if (!current()) return;
      setTurnsData({ ...data, sessionId: selectedSession, selection: selectedLap });
    } catch (e) {
      if (!current()) return;
      toast('加载弯道数据失败', 'error');
    } finally {
      if (current()) setTurnsLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedSession) return;
    if (activeTab === 'overview') {
      loadTelemetryChannels();
      loadAdvancedAnalysis(); // 总览需要：理论最佳圈、圈速趋势、分段对比
      loadTurnsData();         // 总览需要：本场重点弯道
    } else if (activeTab === 'professional_review') {
      loadTurnsData();
      loadTelemetryChannels();
      loadAdvancedAnalysis();
      // 专业复盘已使用轻量级降采样通道，无需强制触发 100MB 全量底层文件解压
    }
  }, [activeTab, selectedSession, selectedLap, referenceLap, referenceId, labelRevision]);

  // 赛道详情页：加载趋势数据（分段演进）
  useEffect(() => {
    if (!trackFilter || selectedSession) return;
    // 找到该赛道的 trackId 和出赛最多的车辆
    const matched = sessions.find(s => s.trackName === trackFilter);
    if (!matched?.trackId) return;
    const trackSessions = sessions.filter(s => s.trackName === trackFilter);
    // 统计每辆车的出赛次数，选最多的
    const vehicleCounts = {};
    trackSessions.forEach(s => {
      const vKey = s.vehicle?.ordinal || 'unknown';
      vehicleCounts[vKey] = (vehicleCounts[vKey] || 0) + 1;
    });
    const primaryVehicle = Object.entries(vehicleCounts).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (primaryVehicle && primaryVehicle !== 'unknown') {
      loadLbTrend(matched.trackId, primaryVehicle);
    }
    // 加载最近一场session的弯道数据用于弯道演进对比
    const latestSession = [...trackSessions].sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt))[0];
    if (latestSession?.id) {
      api.analysis.getTurns(latestSession.id)
        .then(data => setTrackTurnsData(data))
        .catch(() => setTrackTurnsData(null));
    } else {
      setTrackTurnsData(null);
    }
  }, [trackFilter, selectedSession, sessions]);

  // ========== 圈速排行榜函数 ==========
  const loadLeaderboard = async () => {
    setLbLoading(true);
    try {
      const data = await api.leaderboard.getOverview();
      setLbEntries(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error('加载排行榜失败:', e);
      setLbEntries([]);
    } finally {
      setLbLoading(false);
      setLbLoaded(true);
    }
  };


  const loadLbTrend = async (trackId, vehicleOrdinal) => {
    const key = trackId + '_' + vehicleOrdinal;
    // Round 6: 命中缓存则直接返回
    if (lbTrendCacheRef.current.has(key)) {
      setLbTrendData(lbTrendCacheRef.current.get(key));
      return;
    }
    setLbTrendLoading(true);
    lbTrendLoadingSetRef.current.add(key);
    try {
      const data = await api.leaderboard.getTrend(trackId, vehicleOrdinal);
      // Round 6: 写入缓存
      lbTrendCacheRef.current.set(key, data);
      setLbTrendData(data);
    } catch (e) {
      console.error('加载趋势失败:', e);
      setLbTrendData(null);
    } finally {
      lbTrendLoadingSetRef.current.delete(key);
      setLbTrendLoading(false);
    }
  };

  // Round 6: 清除单个排行项的趋势缓存
  const clearLbTrendCache = (key) => {
    lbTrendCacheRef.current.delete(key);
  };

  // Round 6: 清除全部排行榜趋势缓存
  const clearAllLbTrendCache = () => {
    lbTrendCacheRef.current.clear();
    setLbTrendData(null);
    // 同时重新加载排行榜数据
    loadLeaderboard();
  };

  const toggleLbExpand = (entry) => {
    const key = entry.trackId + '_' + entry.vehicleOrdinal;
    // Round 7: 支持多展开 - toggle该key在Set中
    setLbExpandedKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) {
        // Round 6: 收起时保留缓存，不再清除
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
    // 仅在新展开时加载趋势数据（如果不在缓存中）
    if (!lbExpandedKeys.has(key) && !lbTrendCacheRef.current.has(key)) {
      loadLbTrend(entry.trackId, entry.vehicleOrdinal);
    } else if (!lbExpandedKeys.has(key) && lbTrendCacheRef.current.has(key)) {
      // 有缓存，恢复显示
      setLbTrendData(lbTrendCacheRef.current.get(key));
    }
  };

  const lbFormatTime = formatLeaderboardTime;

  // ========== End 圈速排行榜函数 ==========

  // Round 5: 导出改为 fetch + blob 下载，失败时 toast 提示
  const downloadBlob = async (format, sessionId, filename, lapNum = null) => {
    try {
      const res = await api.exports.downloadResponse(format, sessionId, lapNum, referenceId, referenceLap);
      if (!res.ok) throw new Error('导出失败');
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = lapNum == null ? filename : '第'+(lapNum+1)+'圈_'+filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
    } catch (e) {
      toast('导出失败，请重试', 'error');
    }
  };

  const exportCSV = (sessionId) => {
    downloadBlob('csv', sessionId, 'telemetry_' + sessionId + '.csv', selectedLap);
  };

  // Round 6: 增强版CSV导出 - 包含轮胎温度、悬挂行程、G力
  const exportEnhancedCSV = id => downloadBlob('enhanced', id, 'telemetry_enhanced_' + id + '.csv', selectedLap);

  // Round 6: PDF报告导出 - 使用浏览器print功能
  const exportPDFReport = (sessionId) => {
    if (selectedLap != null) {
      const popup = window.open('', '_blank');
      if (!popup) return toast('请允许打开打印窗口', 'error');
      popup.opener = null;
      api.exports.downloadResponse('report',sessionId,selectedLap,referenceId,referenceLap).then(async response => {
        if (!response.ok) throw Error();
        const html = await response.text();
        popup.document.open(); popup.document.write(html); popup.document.close(); popup.print();
      }).catch(()=>{popup.close(); toast('无法打印所选圈','error');});
      return;
    }
    try {
      const session = sessions.find(s => s.id === sessionId);
      const printWindow = window.open('', '_blank');
      if (!printWindow) {
        toast('请允许弹出窗口以生成PDF', 'error');
        return;
      }
      const score = analysis?.驾驶评分;
      const worstItems = worst3 || [];
      const stats = analysis?.成绩 || {};
      const detailStats = analysis?.详细统计 || {};
      const brakeInfo = analysis?.制动分析 || {};
      const accelInfo = analysis?.加速分析 || {};
      const lineInfo = analysis?.走线分析 || {};

      printWindow.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>比赛分析报告 - ${session?.trackName || '未知赛道'}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; padding: 24px; color: #1a1a2e; background: #fff; font-size: 12px; }
  @media print { body { padding: 0; } }
  .header { text-align: center; margin-bottom: 20px; border-bottom: 2px solid #2563eb; padding-bottom: 12px; }
  .header h1 { font-size: 20px; color: #2563eb; margin-bottom: 4px; }
  .header .sub { font-size: 11px; color: #666; }
  .section { margin-bottom: 16px; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden; page-break-inside: avoid; }
  .section-title { background: #f0f4ff; padding: 8px 12px; font-weight: 700; font-size: 13px; color: #2563eb; border-bottom: 1px solid #e5e7eb; }
  .section-body { padding: 10px 12px; }
  .score-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
  .score-big { font-size: 36px; font-weight: 900; color: #2563eb; }
  .grade { font-size: 18px; font-weight: 700; padding: 4px 12px; border-radius: 4px; color: #000; }
  .stats-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .stat-card { background: #f9fafb; border-radius: 6px; padding: 10px; text-align: center; }
  .stat-label { font-size: 9px; color: #888; margin-bottom: 3px; }
  .stat-value { font-size: 16px; font-weight: 700; font-family: monospace; }
  .dim-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin-bottom: 12px; }
  .dim-card { background: #f9fafb; border-radius: 6px; padding: 8px; text-align: center; border: 1px solid #e5e7eb; }
  .dim-name { font-size: 9px; color: #888; margin-bottom: 2px; }
  .dim-score { font-size: 18px; font-weight: 700; font-family: monospace; }
  .dim-bar { height: 3px; background: #e5e7eb; border-radius: 2px; margin-top: 4px; overflow: hidden; }
  .dim-bar-fill { height: 100%; border-radius: 2px; }
  .improve-box { background: #fef2f2; border: 1px solid #fca5a5; border-radius: 6px; padding: 10px; margin-bottom: 10px; }
  .improve-title { font-size: 13px; font-weight: 700; color: #dc2626; margin-bottom: 8px; }
  .improve-item { display: flex; justify-content: space-between; align-items: center; padding: 4px 0; font-size: 11px; }
  .priority-tag { font-size: 8px; font-weight: 700; padding: 1px 6px; border-radius: 3px; }
  .p-high { background: #fee2e2; color: #dc2626; }
  .p-med { background: #fef3c7; color: #d97706; }
  .p-low { background: #dbeafe; color: #2563eb; }
  .eff-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  table { width: 100%; border-collapse: collapse; font-size: 10px; }
  th { text-align: left; padding: 6px 8px; background: #f3f4f6; border-bottom: 1px solid #e5e7eb; color: #555; }
  td { padding: 5px 8px; border-bottom: 1px solid #f3f4f6; }
  .footer { text-align: center; margin-top: 20px; padding-top: 10px; border-top: 1px solid #e5e7eb; font-size: 9px; color: #999; }
  .print-btn { margin: 16px auto; display: block; padding: 10px 32px; background: #2563eb; color: #fff; border: none; border-radius: 6px; font-size: 14px; cursor: pointer; }
  @media print { .print-btn { display: none; } }
</style></head><body>
<div class="header">
  <h1>比赛分析报告</h1>
  <div class="sub">${session?.trackName || '未知赛道'} | ${formatDate(session?.savedAt)} | ${stats.圈数 || 0}圈</div>
</div>
<button class="print-btn" onclick="window.print()">打印 / 保存为PDF</button>
${score ? `<div class="section"><div class="section-title">驾驶综合评分</div><div class="section-body">
<div class="score-header"><div class="score-big">${score.总分}</div><div class="grade" style="background:${score.总分 >= 80 ? '#22c55e' : score.总分 >= 60 ? '#eab308' : '#ef4444'}">${score.等级 || '-'}</div></div>
<div class="dim-grid">
${Object.entries(score.维度 || {}).map(([n, d]) => {
  const r = d.分数 / d.满分;
  const c = r >= 0.8 ? '#22c55e' : r >= 0.6 ? '#eab308' : '#ef4444';
  return `<div class="dim-card"><div class="dim-name">${n}</div><div class="dim-score" style="color:${c}">${d.分数}</div><div style="font-size:9px;color:#aaa">/${d.满分}</div><div class="dim-bar"><div class="dim-bar-fill" style="width:${r*100}%;background:${c}"></div></div></div>`;
}).join('')}
</div>
${worstItems.length > 0 ? `<div class="improve-box"><div class="improve-title">最需改进 (Top ${worstItems.length})</div>${worstItems.map((item, idx) => {
  const pc = idx === 0 ? 'p-high' : idx === 1 ? 'p-med' : 'p-low';
  const pl = idx === 0 ? '最需改进' : idx === 1 ? '次要改进' : '建议关注';
  return `<div class="improve-item"><span class="priority-tag ${pc}">${pl}</span><span>${item.name}</span><span style="font-family:monospace;font-weight:700">${item.分数}/${item.满分} (${Math.round(item.ratio*100)}%)</span></div>`;
}).join('')}</div>` : ''}
</div></div>` : ''}
<div class="section"><div class="section-title">成绩统计</div><div class="section-body"><div class="stats-grid">
<div class="stat-card"><div class="stat-label">最快圈速</div><div class="stat-value" style="color:#eab308">${formatTime(stats.最快圈速)}</div></div>
<div class="stat-card"><div class="stat-label">最高速度</div><div class="stat-value">${detailStats.最高速度 || 0} km/h</div></div>
<div class="stat-card"><div class="stat-label">平均速度</div><div class="stat-value">${detailStats.平均速度 || 0} km/h</div></div>
</div></div></div>
<div class="section"><div class="section-title">制动 & 加速效率</div><div class="section-body"><div class="eff-grid">
<div class="stat-card"><div class="stat-label">制动效率</div><div class="stat-value" style="color:${(brakeInfo.制动效率||0)>=70?'#22c55e':(brakeInfo.制动效率||0)>=50?'#eab308':'#ef4444'}">${brakeInfo.制动效率 || 0}%</div></div>
<div class="stat-card"><div class="stat-label">牵引力利用率</div><div class="stat-value" style="color:${(accelInfo.牵引力利用率||0)>=70?'#22c55e':(accelInfo.牵引力利用率||0)>=50?'#eab308':'#ef4444'}">${accelInfo.牵引力利用率 || 0}%</div></div>
<div class="stat-card"><div class="stat-label">走线评分</div><div class="stat-value" style="color:${(lineInfo.评分||0)>=70?'#22c55e':'#eab308'}">${lineInfo.评分 || 0}%</div></div>
</div></div></div>
<div class="footer">Forza Telemetry - 赛后分析报告 | 生成时间: ${new Date().toLocaleString('zh-CN')}</div>
</body></html>`);
      printWindow.document.close();
    } catch (e) {
      toast('PDF报告导出失败', 'error');
    }
  };

  const exportReport = (sessionId) => {
    downloadBlob('report', sessionId, 'report_' + sessionId + '.html', selectedLap);
  };

  const formatTime = formatSessionTime;
  const formatDate = formatSessionDate;


  // Round 9: 分页后的session列表
  const paginatedSessions = useMemo(() => {
    const start = (sessionPage - 1) * SESSION_PAGE_SIZE;
    return myFilteredSessions.slice(start, start + SESSION_PAGE_SIZE);
  }, [myFilteredSessions, sessionPage]);
  const totalPages = Math.ceil(myFilteredSessions.length / SESSION_PAGE_SIZE);



  // Round 1: 改进优先级 - 从5维度中找得分最低的3个
  const worst3 = useMemo(() => {
    if (!analysis?.驾驶评分?.维度) return [];
    const sorted = Object.entries(analysis.驾驶评分.维度)
      .map(([name, dim]) => ({ name, ratio: dim.分数 / dim.满分, 分数: dim.分数, 满分: dim.满分 }))
      .sort((a, b) => a.ratio - b.ratio);
    return sorted.slice(0, 3);
  }, [analysis?.驾驶评分?.维度]);

  return {
    sessions,
    setSessions,
    vehiclesList,
    setVehiclesList,
    selectedSession, selectedLap, setSelectedLap, referenceLap, setReferenceLap, referenceId, setReferenceId, labelLap, saveReviewPlan,
    setSelectedSession,
    analysis,
    setAnalysis,
    sessionDetail,
    setSessionDetail,
    loading,
    setLoading,
    activeTab,
    setActiveTab,
    diagnosis,
    setDiagnosis,
    channelsData: channelsData?.sessionId === selectedSession && channelsData.selection === selectedLap ? channelsData : null,
    setChannelsData,
    channelsLoading,
    setChannelsLoading,
    advancedData: advancedData?.sessionId === selectedSession && advancedData.selection === selectedLap && advancedData.referenceId === referenceId && advancedData.reference === referenceLap ? advancedData : null,
    setAdvancedData,
    advancedLoading,
    setAdvancedLoading,
    turnsData: turnsData?.sessionId === selectedSession && turnsData.selection === selectedLap ? turnsData : null,
    setTurnsData,
    turnsLoading,
    setTurnsLoading,
    activeTurnIdx,
    setActiveTurnIdx,
    zoomOnSelect,
    setZoomOnSelect,
    trackTurnsData,
    setTrackTurnsData,
    sessionSearchQuery,
    setSessionSearchQuery,
    trackFilter,
    setTrackFilter,
    tunes,
    setTunes,
    showDeleteConfirm,
    setShowDeleteConfirm,
    lbEntries,
    setLbEntries,
    lbLoading,
    setLbLoading,
    lbExpandedKeys,
    setLbExpandedKeys,
    lbTrendData,
    setLbTrendData,
    selectedLbTrackId,
    setSelectedLbTrackId,
    lbTrendLoading,
    setLbTrendLoading,
    lbLoaded,
    setLbLoaded,
    lbTrendCacheRef,
    lbTrendLoadingSetRef,
    detailLoaded,
    setDetailLoaded,
    loadedTabsRef,
    selectedSessionIds,
    setSelectedSessionIds,
    batchMode,
    setBatchMode,
    sessionPage,
    setSessionPage,
    uniqueTracks,
    groupedAchievements,
    ggData,
    sectorTimingData,
    batchDelete,
    batchExportCSV,
    toggleSessionSelect,
    loadSessions,
    loadTunes,
    deleteSession,
    loadAnalysis,
    loadSessionDetail,
    loadTelemetryChannels,
    loadAdvancedAnalysis,
    loadTurnsData,
    loadLeaderboard,
    loadLbTrend,
    clearLbTrendCache,
    clearAllLbTrendCache,
    toggleLbExpand,
    lbFormatTime,
    getVehicleClass,
    downloadBlob,
    linkSessionTrack,
    batchLinkTracks,
    exportCSV,
    exportEnhancedCSV,
    exportPDFReport,
    exportReport,
    formatTime,
    formatDate,
    getDiagnosisStyle,
    paginatedSessions,
    worst3,
    SESSION_PAGE_SIZE,
    myFilteredSessions,
    totalPages,
    sessionTune
  };
}
