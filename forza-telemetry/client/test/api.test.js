import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../src/services/api.js';

test('自动改装请求使用确定性求解接口、方法和请求体', async () => {
  let request;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({ withinTarget: true, parts: {} }), { status: 200 });
  };

  try {
    const result = await api.vehicles.autoSolve('123', { targetPi: 900, raceType: 'road' });
    assert.equal(request.url, '/api/vehicles/123/upgrades/solve');
    assert.equal(request.options.method, 'POST');
    assert.deepEqual(JSON.parse(request.options.body), { targetPi: 900, raceType: 'road' });
    assert.equal(result.withinTarget, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('API 错误保留状态码和服务端信息', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: '方案无效' }), { status: 422 });

  try {
    await assert.rejects(api.vehicles.autoSolve('123', {}), error => error.status === 422 && error.message === '方案无效');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('遥测诊断接口保持既有请求路径', async () => {
  const requests = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    requests.push(url);
    return new Response(JSON.stringify([]), { status: 200 });
  };

  try {
    await api.sessions.list();
    await api.analysis.getTuningRecommendations('session-1');
    await api.sessions.getTelemetry('session-1');
    assert.deepEqual(requests, [
      '/api/sessions',
      '/api/analysis/session-1/tuning-recommendations',
      '/api/sessions/session-1/telemetry'
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('会话遥测精简通道使用新端点并保留缺省参数语义', async () => {
  const requests = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    requests.push(url);
    return new Response(JSON.stringify({ id: 'session-1', fields: ['positions'], positions: [] }), { status: 200 });
  };

  try {
    await api.sessions.getTelemetryCompact('session-1');
    await api.sessions.getTelemetryCompact('session-1', { fields: 'data,positions', maxPoints: 450 });
    await api.sessions.getTelemetryCompact('session-1', { fields: 'positions', positionFields: 'x,y,z' });
    assert.deepEqual(requests, [
      '/api/sessions/session-1/telemetry/compact?fields=positions',
      '/api/sessions/session-1/telemetry/compact?fields=data%2Cpositions&maxPoints=450',
      '/api/sessions/session-1/telemetry/compact?fields=positions&positionFields=x%2Cy%2Cz'
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('会话遥测精简通道错误沿用统一状态码与消息', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Session not found' }), { status: 404 });

  try {
    await assert.rejects(
      api.sessions.getTelemetryCompact('missing'),
      (error) => error.status === 404 && error.message === 'Session not found'
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('赛道原始响应方法保留页面的状态分支能力与请求语义', async () => {
  let request;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({ error: '重建失败' }), { status: 422 });
  };

  try {
    const response = await api.tracks.rebuildResponse('track-1');
    assert.equal(request.url, '/api/tracks/track-1/rebuild');
    assert.deepEqual(request.options, { method: 'POST' });
    assert.equal(response.ok, false);
    assert.equal(response.status, 422);
    assert.deepEqual(await response.json(), { error: '重建失败' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('录制和路书停止保留原始响应及既有请求方法', async () => {
  const requests = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return new Response(null, { status: 204 });
  };

  try {
    const [record, trackMode] = await Promise.all([
      api.record.stopResponse(),
      api.trackMode.stopResponse()
    ]);
    assert.equal(record.status, 204);
    assert.equal(trackMode.status, 204);
    assert.deepEqual(requests, [
      { url: '/api/record/stop', options: { method: 'POST' } },
      { url: '/api/trackMode/stop', options: { method: 'POST' } }
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('备份恢复与导出分别保留二进制和 Blob 原始响应语义', async () => {
  const requests = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return new Response('backup', { status: 200 });
  };

  try {
    const buffer = new ArrayBuffer(4);
    const restore = await api.backup.restoreResponse(buffer);
    const download = await api.exports.downloadResponse('csv', 'session-1');
    assert.equal(restore.ok, true);
    assert.equal(await download.text(), 'backup');
    assert.equal(requests[0].url, '/api/backup/restore');
    assert.equal(requests[0].options.method, 'POST');
    assert.equal(requests[0].options.headers['Content-Type'], 'application/octet-stream');
    assert.equal(requests[0].options.body, buffer);
    assert.deepEqual(requests[1], { url: '/api/export/csv/session-1', options: undefined });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('单弯道建议速度契约使用 PUT /api/tracks/:id/turns/:index/speedHint', async () => {
  let request;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({ status: 'ok' }), { status: 200 });
  };
  try {
    const res = await api.tracks.updateTurnSpeedHintResponse('track_1', 3, { speedHint: 88 });
    assert.equal(request.url, '/api/tracks/track_1/turns/3/speedHint');
    assert.equal(request.options.method, 'PUT');
    assert.deepEqual(JSON.parse(request.options.body), { speedHint: 88 });
    assert.equal(res.ok, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('AI 配置读写使用通用 ai-config 端点，方法与请求体保持契约', async () => {
  const requests = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return new Response(JSON.stringify({ apiKey: '****1234', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' }), { status: 200 });
  };

  try {
    const config = await api.system.getAiConfig();
    assert.equal(requests[0].url, '/api/system/settings/ai-config');
    assert.equal(requests[0].options?.method ?? 'GET', 'GET');
    assert.equal(config.model, 'deepseek-chat');

    await api.system.setAiConfig({ apiKey: 'sk-real', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' });
    assert.equal(requests[1].url, '/api/system/settings/ai-config');
    assert.equal(requests[1].options.method, 'POST');
    assert.deepEqual(JSON.parse(requests[1].options.body), {
      apiKey: 'sk-real',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat'
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('AI 配置保存失败时透传服务端错误信息', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: '参数不能包含换行符' }), { status: 400 });

  try {
    await assert.rejects(
      api.system.setAiConfig({ apiKey: 'a\nb' }),
      error => error.status === 400 && error.message === '参数不能包含换行符'
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('AI 连通性自检使用 test 子端点并透传当前表单配置', async () => {
  let request;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({ status: 'ok', latencyMs: 321, servedModel: 'deepseek-chat', reply: '连通' }), { status: 200 });
  };

  try {
    const result = await api.system.testAiConfig({ apiKey: 'sk-test', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' });
    assert.equal(request.url, '/api/system/settings/ai-config/test');
    assert.equal(request.options.method, 'POST');
    assert.deepEqual(JSON.parse(request.options.body), {
      apiKey: 'sk-test',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat'
    });
    assert.equal(result.status, 'ok');
    assert.equal(result.latencyMs, 321);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('圈比较传递场次、参考与区间，标记使用 PUT 并保留失败原因', async t => {
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    calls.push({url,options});
    return new Response(JSON.stringify(calls.length===3?{error:'标记失败'}:{}),{status:calls.length===3?400:200});
  });
  await api.analysis.getAdvanced('s',3,30,100,0,1,'old');
  assert.equal(calls[0].url,'/api/analysis/s/advanced?sectors=3&referenceId=old&referenceLap=1&lapNum=0&startDist=30&endDist=100');
  await api.sessions.labelLap('s',0,'事故');
  assert.equal(calls[1].url,'/api/sessions/s/laps/0/label');assert.equal(calls[1].options.method,'PUT');
  assert.deepEqual(JSON.parse(calls[1].options.body),{label:'事故'});
  await assert.rejects(api.sessions.labelLap('s',0,'bad'),err=>err.status===400);
});

test('验证记录、训练区间、工坊和报告保留同一选择', async t => {
  const calls=[];
  const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
  globalThis.fetch=async(url,options)=>{calls.push({url,options});return new Response('{}');};
  const plan={change:'前防倾杆',expected:'弯心转向',section:'二号弯',referenceId:'old'};
  await api.sessions.saveReviewPlan('s',plan);
  assert.equal(calls[0].url,'/api/sessions/s/review-plan');assert.equal(calls[0].options.method,'PUT');assert.deepEqual(JSON.parse(calls[0].options.body),plan);
  await api.sessions.labelLap('s',0,'事故',[2,4]);assert.deepEqual(JSON.parse(calls[1].options.body),{label:'事故',range:[2,4]});
  await api.analysis.getTuningRecommendations('s',{lapNum:0,start:1,end:2});assert.equal(calls[2].url,'/api/analysis/s/tuning-recommendations?lapNum=0&start=1&end=2');
  await api.exports.downloadResponse('report','s',0,'old',1);assert.equal(calls[3].url,'/api/export/report/s?lapNum=0&referenceId=old&referenceLap=1');
  globalThis.fetch=async()=>new Response('{"error":"字段过长"}',{status:400});
  await assert.rejects(api.sessions.saveReviewPlan('s',plan),err=>err.status===400);
});

test('游戏范围与个人基线通过唯一 API 入口并保留错误',async t=>{
  const calls=[];let fail=false;t.mock.method(globalThis,'fetch',async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify(fail?{error:'范围无效'}:{}),{status:fail?422:200})});
  const range={range:{min:0,max:3,step:0.5}};
  await api.vehicles.saveGameRange('123',range);await api.tunes.personalBaselines({vehicleId:123,trackId:'t',targetPi:800});
  assert.equal(calls[0].url,'/api/vehicles/123/upgrades/range');assert.equal(calls[0].options.method,'PUT');assert.deepEqual(JSON.parse(calls[0].options.body),range);
  assert.equal(calls[1].url,'/api/tunes/personal-baselines?vehicleId=123&trackId=t&targetPi=800');assert.equal(calls[1].options,undefined);
  fail=true;await assert.rejects(api.vehicles.saveGameRange('123',range),{status:422});await assert.rejects(api.tunes.personalBaselines({}),{status:422});
});
