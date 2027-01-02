var config = require('../../config/assistant.js');
var stagesData = require('../../data/stages.js');
var subStageDetails = require('../../data/subStageDetails.js');
var todoStore = require('../../data/todoStore.js');

/**
 * AI 装修助手：一句话 → 云函数意图解析 → 确认卡 → 用户确认 → 执行真实操作
 * v1 支持三类操作：记账 / 完成施工子阶段 / 添加待办
 * 所有操作必须经用户在确认卡上点击确认后才生效（合规：AI 生成内容已标注）
 */
Page({
  data: {
    messages: [],      // {id, role:'ai'|'user', kind:'text'|'card', text, thinking, card:{...}, done}
    inputValue: '',
    sending: false,
    canVoice: false,
    recording: false,
    scrollInto: '',
    dayText: ''
  },

  _ctx: null,       // 发给云函数的上下文（子阶段列表/阶段名/日期）
  _seq: 0,
  _recorder: null,

  onLoad: function () {
    this._buildContext();
    this._pushAiText('你好，我是装明白 AI 助手 🏠\n说一句话就能记账、改进度、加待办，也可以随时问我「装修进度」「今天花了多少」。');
    this._initVoice();
  },

  onUnload: function () {
    if (this._recorder && this.data.recording) {
      try { this._recorder.stop(); } catch (e) {}
    }
  },

  // ===== 上下文构建 =====
  _buildContext: function () {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var prefix = type + '_';
    var stages = stagesData.getStages(type, true);
    var statusMap = wx.getStorageSync(prefix + 'subStageStatus') || {};
    var substages = [];
    var stageNames = [];
    var currentStage = '';
    stages.forEach(function (stage) {
      stageNames.push(stage.name);
      (stage.sub_stages || []).forEach(function (sub) {
        if (sub.custom) return; // 自定义子阶段 v1 不开放给 AI
        var st = statusMap[sub.id] || 'pending';
        if (st === 'in_progress' && !currentStage) currentStage = stage.name;
        if (st === 'pending' || st === 'in_progress') {
          substages.push({ id: sub.id, name: sub.name, stage: stage.name, status: st });
        }
      });
    });
    var now = new Date();
    var today = now.getFullYear() + '-' +
      String(now.getMonth() + 1).padStart(2, '0') + '-' +
      String(now.getDate()).padStart(2, '0');
    this._ctx = {
      decorationType: type,
      today: today,
      stageNames: stageNames,
      substages: substages
    };
    // 顶部上下文条：装修第 X 天 · 当前阶段
    var dayText = '';
    var startDate = wx.getStorageSync('progress_start_date');
    if (startDate) {
      var days = Math.max(1, Math.ceil((Date.now() - new Date(startDate).getTime()) / 86400000));
      dayText = '装修第 ' + days + ' 天' + (currentStage ? ' · ' + currentStage + '进行中' : '');
    } else {
      dayText = '装修准备中';
    }
    this.setData({ dayText: dayText });
  },

  // ===== 消息流 =====
  _mkId: function () {
    this._seq += 1;
    return 'm' + this._seq;
  },

  _pushAiText: function (text, thinking) {
    var id = this._mkId();
    var messages = this.data.messages.concat([{
      id: id, role: 'ai', kind: 'text', text: text, thinking: !!thinking
    }]);
    this.setData({ messages: messages, scrollInto: id });
    return id;
  },

  _pushUserText: function (text) {
    var id = this._mkId();
    var messages = this.data.messages.concat([{
      id: id, role: 'user', kind: 'text', text: text
    }]);
    this.setData({ messages: messages, scrollInto: id });
  },

  _pushCard: function (card) {
    var id = this._mkId();
    var messages = this.data.messages.concat([{
      id: id, role: 'ai', kind: 'card', text: '', card: card, done: false
    }]);
    this.setData({ messages: messages, scrollInto: id });
  },

  _updateMsg: function (id, patch) {
    var messages = this.data.messages.map(function (m) {
      if (m.id !== id) return m;
      var next = {};
      for (var k in patch) next[k] = patch[k];
      return Object.assign({}, m, next);
    });
    this.setData({ messages: messages });
  },

  _toast: function (t) { wx.showToast({ title: t, icon: 'none' }); },

  // ===== 发送与解析 =====
  onInputChange: function (e) {
    this.setData({ inputValue: e.detail.value });
  },

  onSend: function () {
    var text = (this.data.inputValue || '').trim();
    if (!text || this.data.sending) return;
    this.setData({ inputValue: '', sending: true });
    this._pushUserText(text);
    this._parse(text);
  },

  _parse: function (text) {
    var that = this;
    var thinkId = this._pushAiText('', true);
    var app = getApp();
    app.callCloudFunction('assistant-parse', {
      text: text,
      context: this._ctx
    }, { timeout: 30000 }).then(function (res) {
      that.setData({ sending: false });
      if (!res || res.code !== 0) {
        if (res && res.debug) console.error('[assistant-parse debug]', res.debug); // 排查期：输出云函数错误摘要
        that._updateMsg(thinkId, { thinking: false, text: (res && res.reply) || 'AI 服务开小差了，稍后再试一次' });
        return;
      }
      var intent = res.intent;
      if (intent.type === 'unknown') {
        that._updateMsg(thinkId, { thinking: false, text: intent.reply || '这个操作我暂时不支持。' });
        return;
      }
      // 查询类：只读操作，不走确认卡，本地数据直接计算回复（金额/进度不经过模型，杜绝幻觉）
      if (intent.type === 'query') {
        that._updateMsg(thinkId, { thinking: false, text: that._runQuery(intent) });
        return;
      }
      that._updateMsg(thinkId, { thinking: false, text: that._leadText(intent) });
      that._pushCard(that._buildCard(intent));
    }).catch(function () {
      that.setData({ sending: false });
      that._updateMsg(thinkId, { thinking: false, text: '网络开小差了，请检查网络后重试' });
    });
  },

  _leadText: function (intent) {
    if (intent.type === 'record') return '好的，这笔帮你记下，请确认：';
    if (intent.type === 'progress') return '帮你更新装修进度，请确认：';
    if (intent.type === 'todo') return '帮你添加待办，请确认：';
    return '请确认：';
  },

  // ===== 查询类意图（只读）：数据本地计算，模型只负责识别意图 =====
  _runQuery: function (intent) {
    var q = intent.q || '';
    if (q === 'progress') return this._queryProgress();
    if (q === 'today_cost') return this._queryCost('today');
    if (q === 'total_cost') return this._queryCost('all');
    if (q === 'stage_bill') return this._queryCost('stage', intent.stage || '');
    if (q === 'todo') return this._queryTodo();
    return '这个我还不太会查，可以问我：装修进度、今天花了多少、总共花了多少、某阶段花了多少、待办情况。';
  },

  // 装修进度总览（口径与进度页一致：不含自定义子阶段）
  _queryProgress: function () {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var prefix = type + '_';
    var stages = stagesData.getStages(type, true);
    var statusMap = wx.getStorageSync(prefix + 'subStageStatus') || {};
    var total = 0, done = 0;
    var inProgressNames = [];
    var nextPending = '';
    stages.forEach(function (stage) {
      (stage.sub_stages || []).forEach(function (sub) {
        if (sub.custom) return;
        total += 1;
        var st = statusMap[sub.id] || 'pending';
        if (st === 'completed') done += 1;
        else if (st === 'in_progress') {
          if (inProgressNames.indexOf(stage.name + ' · ' + sub.name) === -1) inProgressNames.push(stage.name + ' · ' + sub.name);
        } else if (st === 'pending' && !nextPending) {
          nextPending = stage.name + ' · ' + sub.name;
        }
      });
    });
    var lines = [];
    var startDate = wx.getStorageSync('progress_start_date');
    if (startDate) {
      var days = Math.max(1, Math.ceil((Date.now() - new Date(startDate).getTime()) / 86400000));
      lines.push('🗓 装修第 ' + days + ' 天');
    } else {
      lines.push('🗓 还没设定开工日期（可在进度页设置）');
    }
    if (inProgressNames.length) {
      lines.push('🔨 进行中：' + inProgressNames.slice(0, 3).join('、') + (inProgressNames.length > 3 ? ' 等 ' + inProgressNames.length + ' 项' : ''));
    } else if (done === 0) {
      lines.push('🔨 还没有开始施工的项目');
    } else {
      lines.push('🔨 当前没有施工中的项目');
    }
    var pct = total ? Math.round(done * 100 / total) : 0;
    lines.push('📊 整体进度：' + done + '/' + total + ' 项已完成（' + pct + '%）');
    if (nextPending) lines.push('⏭ 下一项：' + nextPending);
    return lines.join('\n');
  },

  // 花费查询：mode = today | all | stage
  _queryCost: function (mode, stageName) {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    var records = wx.getStorageSync(type + '_bookkeepingRecords') || [];
    var today = (this._ctx && this._ctx.today) || '';
    var list;
    if (mode === 'today') {
      list = records.filter(function (r) { return r.date === today; });
    } else if (mode === 'stage') {
      list = records.filter(function (r) { return stageName && ((r.stage === stageName) || (r.stage || '').indexOf(stageName) !== -1); });
    } else {
      list = records;
    }
    if (!list.length) {
      if (mode === 'today') return '💰 今天还没有记账支出。记一笔可以说「今天买水泥花了300」。';
      if (mode === 'stage') return '💰「' + stageName + '」阶段还没有记账记录。';
      return '💰 还没有任何记账记录。记一笔可以说「今天买沙发花了2500」。';
    }
    var sum = 0;
    list.forEach(function (r) { sum += Number(r.amount) || 0; });
    var lines = [];
    if (mode === 'today') {
      lines.push('💰 今天共支出 ' + this._fmtMoney(sum) + '，共 ' + list.length + ' 笔：');
    } else if (mode === 'stage') {
      lines.push('💰「' + stageName + '」阶段共支出 ' + this._fmtMoney(sum) + '，共 ' + list.length + ' 笔：');
    } else {
      lines.push('💰 装修至今总支出 ' + this._fmtMoney(sum) + '，共 ' + list.length + ' 笔');
      if (list.length > 5) lines.push('（最近 5 笔如下，明细见「记账」页）');
    }
    list.slice(0, 5).forEach(function (r) {
      var name = r.item || r.category || (r.note || '支出').replace(/（.*?）/g, '');
      lines.push('· ' + name + '  ' + this._fmtMoney(Number(r.amount) || 0));
    }.bind(this));
    if (mode !== 'all' && list.length > 5) lines.push('…共 ' + list.length + ' 笔，明细见「记账」页');
    return lines.join('\n');
  },

  // 待办概览
  _queryTodo: function () {
    var todos = todoStore.getLocalTodos() || [];
    var pending = todos.filter(function (t) {
      var st = t.status || 'pending';
      return st !== 'done' && st !== 'completed';
    });
    if (!pending.length) {
      var doneCount = todos.length;
      return doneCount ? '📋 待办都清空啦（共完成 ' + doneCount + ' 项）。' : '📋 暂无待办。施工开始后会自动生成下一步准备待办。';
    }
    var lines = ['📋 有 ' + pending.length + ' 项待办未完成：'];
    pending.slice(0, 5).forEach(function (t) {
      var dl = t.deadline ? '（' + t.deadline + '）' : '';
      lines.push('· ' + (t.title || '待办') + dl);
    });
    if (pending.length > 5) lines.push('…共 ' + pending.length + ' 项，明细见「待办」页');
    return lines.join('\n');
  },

  _fmtMoney: function (n) {
    var v = Number(n) || 0;
    return '¥ ' + v.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  },

  _buildCard: function (intent) {
    if (intent.type === 'record') {
      return {
        type: 'record', icon: '📝', title: '记账确认',
        rows: [
          { k: '物品', v: intent.item || '物品' },
          { k: '金额', v: this._fmtMoney(intent.amount), money: true },
          { k: '归类', v: intent.stage || '其他' },
          { k: '日期', v: intent.date === 'today' ? '今天' : (intent.date || '今天') }
        ],
        tip: '确认后记入账单，可在「记账」页查看',
        confirmText: '✓ 确认记账', intent: intent
      };
    }
    if (intent.type === 'progress') {
      var sub = this._findSub(intent.subId, intent.subName);
      return {
        type: 'progress', icon: '🔨', title: '进度确认',
        rows: [
          { k: '操作', v: '将「' + (sub ? sub.name : intent.subName) + '」标记为已完成' },
          { k: '位置', v: sub ? (sub.stage + (sub.status === 'in_progress' ? ' · 施工中' : ' · 待开始')) : '装修进度' },
          { k: '影响', v: '自动生成下一步准备待办' }
        ],
        tip: '确认后时间轴同步更新，可在进度页查看',
        confirmText: '✓ 确认完成', intent: intent, sub: sub
      };
    }
    if (intent.type === 'todo') {
      var dl = intent.deadlineText || '';
      return {
        type: 'todo', icon: '✅', title: '待办确认',
        rows: [
          { k: '内容', v: intent.title || '待办' },
          { k: '提醒', v: dl || '不设提醒' }
        ],
        tip: '确认后加入待办清单',
        confirmText: '✓ 添加待办', intent: intent
      };
    }
    return { type: 'unknown', title: '确认', rows: [], tip: '', confirmText: '确认', intent: intent };
  },

  _findSub: function (subId, subName) {
    var list = (this._ctx && this._ctx.substages) || [];
    for (var i = 0; i < list.length; i++) {
      if (subId && list[i].id === subId) return list[i];
    }
    if (subName) {
      for (var j = 0; j < list.length; j++) {
        if (list[j].name.indexOf(subName) !== -1 || subName.indexOf(list[j].name) !== -1) return list[j];
      }
    }
    return null;
  },

  // ===== 确认卡操作 =====
  onCardConfirm: function (e) {
    var id = e.currentTarget.dataset.id;
    var msg = null;
    this.data.messages.forEach(function (m) { if (m.id === id) msg = m; });
    if (!msg || msg.done || !msg.card) return;
    var card = msg.card;
    this._updateMsg(id, { done: true });
    if (card.type === 'record') this._applyRecord(card);
    else if (card.type === 'progress') this._applyProgress(card);
    else if (card.type === 'todo') this._applyTodo(card);
  },

  onCardCancel: function (e) {
    var id = e.currentTarget.dataset.id;
    var msg = null;
    this.data.messages.forEach(function (m) { if (m.id === id) msg = m; });
    if (!msg || msg.done) return;
    this._updateMsg(id, { done: true, cancelled: true });
    this._pushAiText('好的，已取消，没有做任何修改。');
  },

  // 记账：与采购清单自动记账同一数据结构（云端优先，本地兜底）
  _applyRecord: function (card) {
    var intent = card.intent;
    var amount = Number(intent.amount) || 0;
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    var stageName = intent.stage || '其他';
    var stageId = '';
    var stages = stagesData.getStages(typePrefix);
    for (var i = 0; i < stages.length; i++) {
      if (stages[i].name.indexOf(stageName) !== -1 || stageName.indexOf(stages[i].name) !== -1) {
        stageName = stages[i].name; stageId = stages[i].id; break;
      }
    }
    var item = intent.item || '支出';
    var record = {
      id: 'book_' + Date.now(),
      amount: amount,
      stage: stageName,
      stage_id: stageId,
      category: item,
      sub_stage_id: '',
      date: intent.date === 'today' ? this._ctx.today : (intent.date || this._ctx.today),
      note: item + '（AI助手记账）',
      sfItemId: '',
      images: [],
      created_at: new Date().toISOString()
    };
    var app = getApp();
    var openid = app.globalData && app.globalData.openid;
    if (openid && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction('bookkeeping', {
        type: 'add', openid: openid,
        amount: record.amount, stage: record.stage, stage_id: record.stage_id,
        category: record.category, sub_stage_id: '', date: record.date,
        note: record.note, images: [], sfItemId: ''
      }).then(function (res) {
        if (res && res.code === 0) record._id = res.record_id;
      }).catch(function () {});
    }
    var records = wx.getStorageSync(typePrefix + '_bookkeepingRecords') || [];
    records.unshift(record);
    wx.setStorageSync(typePrefix + '_bookkeepingRecords', records);
    this._toast('✓ 已记入账单 ' + this._fmtMoney(amount));
    this._pushAiText('已记入账单：' + item + ' ' + this._fmtMoney(amount) + '（' + stageName + '）✓\n可以在「记账」页查看这笔支出。');
  },

  // 进度：复用进度页的状态写法（状态+更新时间戳+待办生成+云同步）
  _applyProgress: function (card) {
    var sub = card.sub;
    if (!sub) {
      this._pushAiText('没有找到对应的施工阶段，请到「进度」页手动操作。');
      return;
    }
    var prefix = (wx.getStorageSync('decoration_type') || 'rough') + '_';
    var subStageStatus = wx.getStorageSync(prefix + 'subStageStatus') || {};
    subStageStatus[sub.id] = 'completed';
    wx.setStorageSync(prefix + 'subStageStatus', subStageStatus);
    var subStageUpdatedAt = wx.getStorageSync(prefix + 'subStageUpdatedAt') || {};
    subStageUpdatedAt[sub.id] = Date.now();
    wx.setStorageSync(prefix + 'subStageUpdatedAt', subStageUpdatedAt);
    getApp().pushAllToCloud();
    // 生成该子阶段的下一步准备待办（与子阶段详情页完成时一致）
    var details = subStageDetails[sub.id] || {};
    var nextPrepare = details.next_prepare || [];
    if (nextPrepare.length > 0) {
      todoStore.generateSystemTodos({
        stage_id: '', sub_stage_id: sub.id,
        stage_name: sub.stage, sub_stage_name: sub.name,
        next_prepare: nextPrepare
      }, function () {});
    }
    this._toast('✓ ' + sub.name + '已完工');
    this._pushAiText('已更新进度：' + sub.name + '完成 ✓\n' +
      (nextPrepare.length > 0 ? '已生成 ' + nextPrepare.length + ' 条下一步准备待办。' : '时间轴已同步更新。'));
    this._buildContext(); // 刷新子阶段可操作列表
  },

  // 待办：todoStore.addTodo 自动处理本地+云端
  _applyTodo: function (card) {
    var intent = card.intent;
    var that = this;
    var deadline = this._parseDeadline(intent.deadlineText || '');
    todoStore.addTodo({
      title: intent.title || '待办',
      type: 'custom',
      category: 'custom',
      status: 'pending',
      deadline: deadline
    }, function () {});
    this._toast('✓ 已添加待办');
    this._pushAiText('已添加待办：' + (intent.title || '待办') + ' ✓' +
      (deadline ? '\n到时会在待办页提醒你。' : ''));
  },

  // 简易中文时间解析：今天/明天/后天 + HH:MM（X点/X点半）
  _parseDeadline: function (text) {
    if (!text) return 0;
    var dayOffset = -1;
    if (text.indexOf('今天') !== -1) dayOffset = 0;
    else if (text.indexOf('明天') !== -1) dayOffset = 1;
    else if (text.indexOf('后天') !== -1) dayOffset = 2;
    if (dayOffset < 0) return 0;
    var h = 9, m = 0;
    var hm = text.match(/(\d{1,2})[点:：时]\s*(半|\d{1,2})?/);
    if (hm) {
      h = parseInt(hm[1], 10) || 9;
      if (hm[2] === '半') m = 30;
      else if (hm[2]) m = parseInt(hm[2], 10) || 0;
    }
    var d = new Date();
    d.setDate(d.getDate() + dayOffset);
    d.setHours(h, m, 0, 0);
    return d.getTime();
  },

  // ===== 语音输入（微信同声传译插件） =====
  _initVoice: function () {
    try {
      var plugin = requirePlugin('WechatSI');
      var that = this;
      var manager = plugin.getRecordRecognitionManager();
      manager.onStart = function () { that.setData({ recording: true }); };
      manager.onRecognize = function (res) {
        if (res && res.result) that.setData({ inputValue: res.result });
      };
      manager.onStop = function (res) {
        that.setData({ recording: false, sending: false });
        var text = (res && res.result || '').trim();
        if (text) {
          that.setData({ inputValue: '', sending: true });
          that._pushUserText(text);
          that._parse(text);
        }
      };
      manager.onError = function () {
        that.setData({ recording: false });
        that._toast('语音识别失败，请重试或改用文字');
      };
      this._recorder = manager;
      this.setData({ canVoice: true });
    } catch (e) {
      // 插件未添加/基础库不支持 → 隐藏语音按钮
      this.setData({ canVoice: false });
    }
  },

  onMicTap: function () {
    if (!this.data.canVoice) {
      this._toast('语音功能需在微信后台添加「同声传译」插件');
      return;
    }
    if (this.data.sending) return;
    if (this.data.recording) {
      try { this._recorder.stop(); } catch (e) { this.setData({ recording: false }); }
    } else {
      try {
        this.setData({ inputValue: '' });
        this._recorder.start({ lang: 'zh_CN', duration: 30000 });
        this._toast('请说话…再次点击结束');
      } catch (e) {
        this.setData({ recording: false });
        this._toast('语音启动失败，请重试');
      }
    }
  }
});
