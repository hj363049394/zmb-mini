/**
 * AI装修助手 · 意图解析云函数
 * 用户一句话（文字/语音转写）→ 大模型解析为结构化操作指令 → 前端确认卡 → 用户确认后执行
 *
 * 模型：hy4-flash（小程序成长计划 AI 资源包可抵扣额度）
 * 额度来源治理要求：必须以本次调用的用户身份发起（createNewInstance 传 user），
 *   否则按管理员身份调用，不消耗成长计划额度
 * SDK 要求：wx-server-sdk 4.0.3-beta.2+（见 docs.cloudbase.net/ai/ai-inspire-plan-guide）
 */
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV, timeout: 60000 });

// 成长计划可抵扣的生文模型（官方文档：不同模型资源池相互独立，429 限流时可切换）
const MODELS = ['hy4-flash', 'hy4', 'deepseek-v4.1-flash'];

function isRateLimitError(e) {
  var body = '';
  try { body = JSON.stringify(e && e.response && e.response.data) || ''; } catch (_) {}
  var s = String((e && e.message) || '') + body;
  return s.indexOf('429') !== -1 || s.indexOf('EXCEED_CONCURRENT') !== -1;
}

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

// 429 并发限流处理（官方建议：重试 + 切换模型）：单模型退避重试 1 次，仍限流换下一个模型
async function generateIntent(model, messages) {
  var lastErr = null;
  for (var i = 0; i < MODELS.length; i++) {
    try {
      return await model.generateText({ model: MODELS[i], messages: messages });
    } catch (e) {
      lastErr = e;
      console.log('[retry] model ' + MODELS[i] + ' failed:', String(e && e.message));
      if (!isRateLimitError(e)) throw e; // 非限流错误不重试，直接抛出
      await sleep(1500);
      try {
        return await model.generateText({ model: MODELS[i], messages: messages });
      } catch (e2) {
        lastErr = e2;
        console.log('[retry] model ' + MODELS[i] + ' retry failed:', String(e2 && e2.message), '切换下一个模型');
      }
    }
  }
  throw lastErr;
}

function buildSystemPrompt(ctx) {
  var subList = (ctx.substages || []).map(function (s) {
    return '{"id":"' + s.id + '","name":"' + s.name + '","stage":"' + s.stage + '","status":"' + s.status + '"}';
  }).join(',');
  var stageNames = (ctx.stageNames || []).join('、');
  return [
    '你是装修管理小程序「装明白」的AI助手。你的唯一职责是把用户的一句话解析为结构化操作指令，输出严格 JSON，不要输出任何其他文字、不要用 markdown 代码块。',
    '',
    '今天是 ' + (ctx.today || '') + '。当前装修类型：' + (ctx.decorationType || '') + '。',
    '账单可归类的阶段名（stage 必须从中选一个，不确定选"其他"）：' + stageNames,
    '可操作的施工子阶段（progress 指令的 subId 必须来自这里，找不到合适的就不要输出 progress）：',
    '[' + subList + ']',
    '',
    '输出只能是以下四种 JSON 之一：',
    '1. 记账：{"type":"record","item":"物品名","amount":数字,"stage":"阶段名","date":"today或YYYY-MM-DD"}',
    '   例："今天买沙发花了2500" → {"type":"record","item":"沙发","amount":2500,"stage":"软装入住","date":"today"}',
    '   例："电线花了300" → {"type":"record","item":"电线","amount":300,"stage":"水电瓦工","date":"today"}',
    '2. 完成子阶段：{"type":"progress","subId":"子阶段id","subName":"子阶段名","action":"complete"}',
    '   例："木工今天完工了" → {"type":"progress","subId":"sub_mg","subName":"木工","action":"complete"}',
    '   只支持 complete（标记完成），用户想开始施工或改日期时输出 unknown 引导去进度页操作。',
    '3. 添加待办：{"type":"todo","title":"待办内容","deadlineText":"明天09:00或空字符串"}',
    '   例："添加待办 明天上午去验收瓷砖" → {"type":"todo","title":"去验收瓷砖","deadlineText":"明天 09:00"}',
    '   title 要去掉"添加待办"等指令词，保留事项本身。',
    '4. 无法处理：{"type":"unknown","reply":"给用户的友好中文回复，一句话，可引导用户怎么说"}',
    '   例：闲聊、查询类、想开始施工 → 都用 unknown。',
    '',
    '金额规则：识别数字金额（2500、2千5、两千五百块 都转成数字 2500）；没有金额的买东西描述，amount 填 0 并把物品写清楚。',
    '日期规则：默认 today；用户明确说了日期（如"昨天""12月30日"）才转成 YYYY-MM-DD，转不出就 today。',
    'stage 规则：根据物品常识归类（建材水电类→水电瓦工，家具家电窗帘→软装入住，瓷砖地板→主材安装，油漆涂料→木工油漆）；上下文有明确阶段就用它。'
  ].join('\n');
}

// 从模型返回中提取 JSON（容忍代码块围栏和前后杂文字）
function extractJson(raw) {
  if (!raw) return null;
  var s = String(raw).replace(/```(json)?/g, '').trim();
  var start = s.indexOf('{');
  var end = s.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(s.slice(start, end + 1));
  } catch (e) {
    return null;
  }
}

exports.main = async (event, context) => {
  try {
    var text = String(event && event.text || '').trim();
    if (!text) return { code: 1, reply: '请说点什么吧，比如「今天买沙发花了2500」' };
    var ctx = (event && event.context) || {};

    // 分步打点：定位 AI 链路异常位置（排查期临时日志，定位后移除）
    console.log('[step1] createNewInstance begin');
    // 成长计划额度：以本次调用用户身份发起（见使用指南「云函数」章节）
    const userCloud = cloud.createNewInstance({
      env: cloud.DYNAMIC_CURRENT_ENV,
      user: { event: event, context: context }
    });
    console.log('[step2] ai() begin');
    const ai = userCloud.ai();
    console.log('[step3] createModel begin');
    const model = ai.createModel('cloudbase');
    console.log('[step4] generateText begin, models =', MODELS.join('/'));

    const res = await generateIntent(model, [
      { role: 'system', content: buildSystemPrompt(ctx) },
      { role: 'user', content: text }
    ]);
    console.log('[step5] generateText ok, raw =', String(res && (res.text || (res.choices && res.choices[0] && res.choices[0].message && res.choices[0].message.content))).slice(0, 300));

    const raw = (res && res.text) ||
      (res && res.choices && res.choices[0] && res.choices[0].message && res.choices[0].message.content) || '';
    const intent = extractJson(raw);

    if (!intent || !intent.type) {
      return { code: 1, reply: '这句话我还没学会怎么处理，换个说法试试，比如「今天买沙发花了2500」' };
    }
    // 严格白名单：类型不认识按 unknown 兜底
    if (['record', 'progress', 'todo', 'unknown'].indexOf(intent.type) === -1) {
      return { code: 0, intent: { type: 'unknown', reply: '这个操作我暂时不支持，目前能帮你：记账、完成施工阶段、添加待办。' } };
    }
    return { code: 0, intent: intent };
  } catch (e) {
    // 完整 dump 错误对象所有字段（含网关原始响应体），定位服务端拒绝原因
    var dumped = dumpErr(e);
    console.error('assistant-parse error:', JSON.stringify(dumped));

    // 诊断：管理员身份直调一次（非允许来源，仅用于分辨"user身份链路问题" vs "环境无额度"）
    try {
      const adminModel = cloud.ai().createModel('cloudbase');
      await adminModel.generateText({
        model: MODELS[0],
        messages: [{ role: 'user', content: '回复ok两个字母' }]
      });
      console.warn('[diag] ADMIN call SUCCEEDED — user身份链路异常（管理员通道可用），修复方向：user身份传递');
      return { code: 2, reply: 'AI 服务开小差了，稍后再试一次', debug: 'DIAG_ADMIN_OK' };
    } catch (e2) {
      console.error('[diag] ADMIN call failed too:', JSON.stringify(dumpErr(e2)));
      return { code: 2, reply: 'AI 服务开小差了，稍后再试一次', debug: 'DIAG_ALL_FAILED:' + String(dumped.code || '') };
    }
  }
};

// 错误对象全字段 dump（TcbError 的原始响应体藏在自有属性里）
function dumpErr(e) {
  if (!e || typeof e !== 'object') return { raw: String(e) };
  var out = { message: e && e.message, code: e && (e.code || e.errCode) };
  Object.keys(e).forEach(function (k) {
    try {
      var v = e[k];
      var s = (v && typeof v === 'object') ? JSON.stringify(v) : String(v);
      if (s && s !== 'undefined' && s.length < 600) out['x_' + k] = s;
    } catch (_) {}
  });
  return out;
}
