/**
 * AI装修助手 · 意图解析云函数（GLM 直调版）
 * 用户一句话（文字/语音转写）→ 大模型解析为结构化操作指令 → 前端确认卡 → 用户确认后执行
 *
 * 直调智谱开放平台 OpenAI 兼容接口：Token 费用由智谱侧按量计费（Flash 系列免费），与云开发套餐/成长计划解耦
 * API Key 从云函数环境变量 ZHIPU_API_KEY 读取（控制台 → 云函数 → assistant-parse → 配置 → 环境变量），不进代码库
 * 零 npm 依赖（Node 原生 https）：部署选「上传并部署：所有文件」即可，无需云端安装依赖
 */
const https = require('https');

const API_HOST = 'open.bigmodel.cn';
const API_PATH = '/api/paas/v4/chat/completions';
// 智谱免费模型降级链：glm-4-flash 最稳定放首位（实测限流为瞬时随机，Flash 系列互为备份）
const MODELS = ['glm-4-flash', 'glm-4.5-flash', 'glm-4.7-flash'];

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
    'stage 规则：根据物品常识归类（建材水电类→水电瓦工，家具家电窗帘→软装入住，瓷砖地板→主材安装，油漆涂料→木工油漆）；上下文有明确阶段就用它。',
    '',
    '5. 查询（只读，不修改任何数据）：{"type":"query","q":"progress|today_cost|total_cost|stage_bill|todo","stage":"阶段名或空字符串"}',
    '   例："帮我看下我现在的装修进度" → {"type":"query","q":"progress"}',
    '   例："我今天花了多少钱" → {"type":"query","q":"today_cost"}',
    '   例："装修到现在总共花了多少" → {"type":"query","q":"total_cost"}',
    '   例："水电瓦工花了多少钱" → {"type":"query","q":"stage_bill","stage":"水电瓦工"}',
    '   例："我还有哪些待办没做" → {"type":"query","q":"todo"}',
    '   用户想「看/查/问」进度、花费、金额、待办时都用 query；用户报数字报花钱动作才是 record。'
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

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

// 调用智谱 chat/completions，统一返回 { status, body }（网络错误 status=0）
function postChat(model, messages) {
  var apiKey = process.env.ZHIPU_API_KEY;
  if (!apiKey) return Promise.resolve({ status: 0, body: { error: { message: 'ZHIPU_API_KEY 未配置（云函数环境变量）' } } });
  // thinking disabled：意图解析不需要思考模式，提速省 Token（glm-4-flash 忽略该参数，实测安全）
  var payload = JSON.stringify({ model: model, messages: messages, temperature: 0.1, thinking: { type: 'disabled' } });
  return new Promise(function (resolve) {
    var req = https.request({
      hostname: API_HOST,
      path: API_PATH,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey,
        'Content-Length': Buffer.byteLength(payload)
      },
      timeout: 25000
    }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        var raw = Buffer.concat(chunks).toString('utf8');
        var body;
        try { body = JSON.parse(raw); } catch (_) { body = { raw: raw.slice(0, 500) }; }
        resolve({ status: res.statusCode, body: body });
      });
    });
    req.on('timeout', function () { req.destroy(new Error('request timeout')); });
    req.on('error', function (err) { resolve({ status: 0, body: { error: { message: err.message } } }); });
    req.write(payload);
    req.end();
  });
}

// 可重试条件：限流或模型不可用。注意智谱限流返回 HTTP 200 + body.error.code 13xx（1301 繁忙/1302 并发/1305 访问量过大），不能只看状态码
function isRetryable(res) {
  if (res.status === 429) return true;
  var err = res.body && res.body.error;
  if (err && String(err.code || '').indexOf('13') === 0) return true;
  if (res.status === 400 || res.status === 404) {
    return JSON.stringify(res.body || {}).indexOf('model') !== -1;
  }
  return false;
}

function pickText(res) {
  try { return res.body.choices[0].message.content || ''; } catch (_) { return ''; }
}

// 单模型退避重试 1 次，仍失败换下一个免费模型；全部失败抛出最后一次的 { status, body }
async function generateIntent(messages) {
  var last = null;
  for (var i = 0; i < MODELS.length; i++) {
    console.log('[ai] call', MODELS[i]);
    var res = await postChat(MODELS[i], messages);
    if (res.status === 200 && pickText(res)) return res;
    last = res;
    console.log('[ai] failed', MODELS[i], res.status, JSON.stringify(res.body).slice(0, 300));
    if (!isRetryable(res)) break;
    await sleep(1000);
    res = await postChat(MODELS[i], messages);
    if (res.status === 200 && pickText(res)) return res;
    last = res;
    console.log('[ai] retry failed', MODELS[i], res.status, '→ 切换下一个模型');
  }
  throw last;
}

exports.main = async (event, context) => {
  try {
    var text = String(event && event.text || '').trim();
    if (!text) return { code: 1, reply: '请说点什么吧，比如「今天买沙发花了2500」' };
    var ctx = (event && event.context) || {};

    var res = await generateIntent([
      { role: 'system', content: buildSystemPrompt(ctx) },
      { role: 'user', content: text }
    ]);
    var raw = pickText(res);
    console.log('[ai] ok, raw =', raw.slice(0, 300));

    var intent = extractJson(raw);
    if (!intent || !intent.type) {
      return { code: 1, reply: '这句话我还没学会怎么处理，换个说法试试，比如「今天买沙发花了2500」' };
    }
    // 严格白名单：类型不认识按 unknown 兜底
    if (['record', 'progress', 'todo', 'query', 'unknown'].indexOf(intent.type) === -1) {
      return { code: 0, intent: { type: 'unknown', reply: '这个操作我暂时不支持，目前能帮你：记账、完成施工阶段、添加待办、查进度查花费。' } };
    }
    // query 意图的查询类型二次校验：无效 q 转友好引导
    if (intent.type === 'query' && ['progress', 'today_cost', 'total_cost', 'stage_bill', 'todo'].indexOf(intent.q || '') === -1) {
      return { code: 0, intent: { type: 'unknown', reply: '这个我还不太会查。可以问我：装修进度、今天花了多少、总共花了多少、某阶段花了多少、待办情况。' } };
    }
    return { code: 0, intent: intent };
  } catch (e) {
    var status = e && e.status;
    var body = e && e.body;
    console.error('assistant-parse error:', status, JSON.stringify(body || e).slice(0, 500));
    var detail = (body && body.error && body.error.message) || (body && body.msg) || '';
    return { code: 2, reply: 'AI 服务开小差了，稍后再试一次', debug: 'HTTP ' + status + (detail ? ' ' + String(detail).slice(0, 100) : '') };
  }
};
