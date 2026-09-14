/**
 * 灵感广场 V2.0 云函数
 *
 * Action 列表：
 *   - publishCase       案例发布（内容安全检测 + 频率限制 + 重复图片检测）
 *   - getDiscoverFeed   案例流加载（多字段排序 + 筛选 + 空状态兜底）
 *   - getCaseDetail     案例详情
 *   - collectCase       收藏案例 → 同步写入 inspirations 集合（让"我的灵感"页可见）
 *   - uncollectCase     取消收藏 → 同步删除 inspirations 中对应记录
 *   - markCaseUseful    案例有用标记（幂等，允许取消）
 *   - listMyPublished   我的发布列表（一期预留）
 *
 * 关键设计：
 *   1. collectCase 写入 inspirations 集合时，字段名必须与 inspiration 云函数 addInspiration 一致
 *      （note/stage_id/sub_stage_id/stageName），否则灵感页列表/详情读不到数据
 *   2. getDiscoverFeed 多字段排序采用链式 orderBy，避免只生效第一个字段
 *   3. 所有写操作均校验 openid，匿名案例脱敏 _openid
 */

var cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
var db = cloud.database();
var _ = db.command;

// 集合名常量
var COLLECTION_CASES = 'square_cases';
var COLLECTION_COLLECTS = 'square_collects';
var COLLECTION_USEFUL = 'square_useful';
var COLLECTION_INSPIRATIONS = 'inspirations';
var COLLECTION_COMMENTS = 'square_comments';
var COLLECTION_COMMENT_USEFUL = 'square_comment_useful';

// 排序方式常量
var SORT_LATEST = 'latest';
var SORT_HOT = 'hot';
var SORT_RECOMMEND = 'recommend';

// 频率限制
var DAILY_PUBLISH_LIMIT = 3;
var NEW_USER_COOLDOWN_MS = 24 * 60 * 60 * 1000;

// 管理员 openid 白名单（可发布官方案例）
// 新增管理员：将 openid 添加到此数组即可
var ADMIN_OPENIDS = [
  'oyd9W3WM_s1vmGwvgULd1qIWkw88'
];

// 判断是否管理员
function isAdmin(openid) {
  return ADMIN_OPENIDS.indexOf(openid) > -1;
}

// 判断错误是否为集合不存在（502005 / -502005 / NOT_EXIST / collection not exist）
function isCollectionNotExistError(e) {
  if (!e) return false;
  var code = e.errCode;
  if (code === 502005 || code === -502005) return true;
  var msg = (e.errMsg || '') + (e.message || '');
  return /502005|collection not exist|NOT_EXIST/i.test(msg);
}

// 确保集合存在：若不存在则创建。
// 微信云开发 createCollection 需传对象 { collectionName }，部分 SDK 版本也兼容字符串。
async function ensureCollection(name) {
  // 快速路径：集合已存在
  try {
    await db.collection(name).count();
    return true;
  } catch (e) {
    if (!isCollectionNotExistError(e)) {
      console.warn('[square.ensureCollection] count 异常（非集合不存在）:', name, e);
      return false;
    }
  }
  // 集合不存在 → 尝试创建
  console.log('[square.ensureCollection] 集合不存在，尝试创建:', name);
  try {
    await db.createCollection({ collectionName: name });
    console.log('[square.ensureCollection] 已创建集合:', name);
    return true;
  } catch (c1) {
    // 部分旧版 SDK 仅接受字符串参数
    console.warn('[square.ensureCollection] 对象参数创建失败，尝试字符串:', name, c1 && (c1.errMsg || c1.message));
    try {
      await db.createCollection(name);
      console.log('[square.ensureCollection] 已创建集合（字符串参数）:', name);
      return true;
    } catch (c2) {
      console.warn('[square.ensureCollection] 创建集合失败:', name, c2 && (c2.errMsg || c2.message));
      return false;
    }
  }
}

// 获取真实 openid：优先云函数上下文，回退 event 传入
function resolveOpenid(event) {
  try {
    var ctx = cloud.getWXContext();
    if (ctx.OPENID) return ctx.OPENID;
  } catch (e) {}
  if (event.openid && event.openid !== 'local_dev_user') return event.openid;
  return '';
}

// 内容安全检测统一封装：复用 contentCheck 云函数
// - contentCheck 已正确使用 msgSecCheck v2（version:2 + openid + scene + label 判断）
// - 文本/图片检测在 square 内不再自行调用 openapi，保证检测逻辑一致
// 返回：{ safe: boolean, reason?: string }
//   - safe=false 表示内容含违规信息
//   - 服务异常时仍返回 safe=true（避免阻塞用户），但审核已能检测生效
async function checkContentSafety(text, fileIDs, openid) {
  var checks = [];
  // 文本检测
  if (text && text.trim()) {
    checks.push(
      cloud.callFunction({
        name: 'contentCheck',
        data: { action: 'checkText', content: text, scene: 2, openid: openid }
      }).then(function (r) {
        return { type: 'text', result: r.result };
      }).catch(function (e) {
        console.warn('[square.checkContentSafety] 文本检测异常，已放行:', e);
        return { type: 'text', result: { code: 0, msg: '检测服务异常，已放行' } };
      })
    );
  }
  // 图片检测（批量）
  if (fileIDs && Array.isArray(fileIDs) && fileIDs.length > 0) {
    checks.push(
      cloud.callFunction({
        name: 'contentCheck',
        data: { action: 'checkImages', fileIDs: fileIDs }
      }).then(function (r) {
        return { type: 'img', result: r.result };
      }).catch(function (e) {
        console.warn('[square.checkContentSafety] 图片检测异常，已放行:', e);
        return { type: 'img', result: { code: 0, msg: '检测服务异常，已放行' } };
      })
    );
  }
  var results = await Promise.all(checks);
  // 任一返回 code=1 即内容不合规
  for (var i = 0; i < results.length; i++) {
    var r = results[i];
    if (r.result && r.result.code === 1) {
      return { safe: false, reason: '内容含违规信息，请修改后重新发布' };
    }
  }
  return { safe: true };
}

// 格式化热门分数（浏览数 + 收藏数*2 + 有用数*3）
function computeHotScore(item) {
  var view = item.viewCount || 0;
  var collect = item.collectCount || 0;
  var useful = item.usefulCount || 0;
  return view + collect * 2 + useful * 3;
}

// 案例列表返回字段（包含排序依赖字段 recommendWeight / hotScore，用于索引缺失时的内存排序回退）
var CASE_LIST_PROJECTION = {
  _id: true, _openid: true, source: true, contentType: true,
  title: true, space: true, spaceList: true, coverIndex: true,
  style: true, photos: true, photos_thumb: true,
  cost: true, duration: true, spaceArea: true, userNote: true,
  stageId: true, stageNameSnapshot: true, subStageId: true, subStageNameSnapshot: true,
  renovationType: true, city: true, areaRange: true,
  viewCount: true, usefulCount: true, collectCount: true, commentCount: true,
  isAnonymous: true, isOfficial: true, hasInspectionRecord: true,
  recommendWeight: true, hotScore: true,
  createTime: true
};

// 判断数据库错误是否为排序/索引相关
function isSortIndexError(e) {
  if (!e) return false;
  var code = e.errCode || (e.errMsg && e.errMsg.indexOf('502001') > -1 ? 502001 : 0);
  if (code === 502001 || code === -502001) return true;
  var msg = (e.message || '') + (e.errMsg || '');
  return /index|orderBy|索引/i.test(msg);
}

// 内存多字段排序（与链式 orderBy 语义一致）
function sortInMemory(list, orderMap) {
  var keys = Object.keys(orderMap);
  list.sort(function (a, b) {
    for (var i = 0; i < keys.length; i++) {
      var f = keys[i];
      var dir = orderMap[f] === -1 ? -1 : 1;
      var av = a[f] === undefined ? 0 : a[f];
      var bv = b[f] === undefined ? 0 : b[f];
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
    }
    return 0;
  });
  return list;
}

exports.main = async (event, context) => {
  console.log('[square] v2.1 action:', event.action, 'ts:', Date.now());
  switch (event.action) {
    case 'publishCase':
      return await publishCase(event);
    case 'getDiscoverFeed':
      return await getDiscoverFeed(event);
    case 'getCaseDetail':
      return await getCaseDetail(event);
    case 'collectCase':
      return await collectCase(event);
    case 'uncollectCase':
      return await uncollectCase(event);
    case 'markCaseUseful':
      return await markCaseUseful(event);
    case 'listMyPublished':
      return await listMyPublished(event);
    case 'markCaseCommentsRead':
      return await markCaseCommentsRead(event);
    case 'publishOfficialCase':
      return await publishOfficialCase(event);
    case 'updateCase':
      return await updateCase(event);
    case 'deleteCase':
      return await deleteCase(event);
    case 'checkAdmin':
      return await checkAdmin(event);
    case 'addComment':
      return await addComment(event);
    case 'getCaseComments':
      return await getCaseComments(event);
    case 'deleteComment':
      return await deleteComment(event);
    case 'markCommentUseful':
      return await markCommentUseful(event);
    case 'fixCaseCommentCounts':
      return await fixCaseCommentCounts(event);
    default:
      return { code: 400, message: '未知 action: ' + event.action };
  }
};

// ========== 案例发布 ==========
async function publishCase(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未登录' };

  // 参数校验
  if (!event.photos || !Array.isArray(event.photos) || event.photos.length < 1 || event.photos.length > 10) {
    return { code: 400, message: '请上传 1-10 张照片' };
  }
  if (!event.space) return { code: 400, message: '请选择空间类型' };
  if (!event.style) return { code: 400, message: '请选择装修风格' };
  if (event.userNote && event.userNote.length > 1000) {
    return { code: 400, message: '文字说明不超过 1000 字' };
  }
  var contentType = event.contentType || 'real_case';
  if (['real_case', 'inspiration', 'official_case'].indexOf(contentType) === -1) {
    return { code: 400, message: '非法内容类型' };
  }

  await ensureCollection(COLLECTION_CASES);

  // 并行执行所有检查（频率限制 + 重复图片 + 文本安全 + 图片安全）
  // 总耗时 ≈ max(各检查耗时)，避免串行累加导致云函数超时（-504003）
  var todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  var checks = await Promise.all([
    // 每日发布频率限制
    db.collection(COLLECTION_CASES)
      .where({ _openid: openid, createTime: _.gt(todayStart.getTime()) })
      .count().then(function (r) { return { type: 'rate', total: r.total }; })
      .catch(function (e) {
        console.warn('[square.publishCase] 频率检查异常:', e);
        return { type: 'rate', total: 0 };
      }),
    // 重复图片检测（24 小时内同一用户不能发布相同 fileID 的图片）
    db.collection(COLLECTION_CASES)
      .where({
        _openid: openid,
        createTime: _.gt(Date.now() - 24 * 60 * 60 * 1000),
        photos: _.in(event.photos)
      })
      .count().then(function (r) { return { type: 'dup', total: r.total }; })
      .catch(function (e) {
        console.warn('[square.publishCase] 重复图片检测异常:', e);
        return { type: 'dup', total: 0 };
      }),
    // 内容安全检测：文本 + 图片（统一复用 contentCheck，保证 msgSecCheck v2 + label 判断一致）
    checkContentSafety(event.userNote, event.photos, openid)
      .then(function (r) { return { type: 'content', safe: r.safe, reason: r.reason }; })
  ]);

  // 统一校验结果
  if (checks[0].total >= DAILY_PUBLISH_LIMIT) {
    return { code: 429, message: '今日发布次数已达上限（' + DAILY_PUBLISH_LIMIT + ' 条）' };
  }
  if (checks[1].total > 0) {
    return { code: 400, message: '检测到重复图片，请勿重复发布相同内容' };
  }
  if (!checks[2].safe) {
    return { code: 400, message: checks[2].reason || '内容含违规信息，请修改后重新发布' };
  }

  // 写入案例
  var now = Date.now();
  var source = contentType === 'official_case' ? 'official'
             : contentType === 'inspiration' ? 'inspiration'
             : 'user';

  var caseData = {
    _openid: openid,
    source: source,
    contentType: contentType,
    title: event.title || '',
    space: event.space,
    spaceList: Array.isArray(event.spaceList) ? event.spaceList : (event.space ? [event.space] : []),
    coverIndex: typeof event.coverIndex === 'number' ? event.coverIndex : 0,
    style: event.style,
    photos: event.photos,
    photos_thumb: event.photos_thumb || event.photos,
    cost: event.cost || null,
    duration: event.duration || null,
    spaceArea: event.spaceArea || null,
    userNote: event.userNote || '',
    stageId: event.stageId || '',
    stageNameSnapshot: event.stageNameSnapshot || '',
    subStageId: event.subStageId || '',
    subStageNameSnapshot: event.subStageNameSnapshot || '',
    renovationType: event.renovationType || '',
    city: event.city || '',
    areaRange: event.areaRange || '',
    viewCount: 0,
    usefulCount: 0,
    collectCount: 0,
    commentCount: 0,
    status: 'published',
    auditStatus: 'approved',
    isAnonymous: event.isAnonymous !== false,
    isOfficial: contentType === 'official_case',
    hasInspectionRecord: !!event.hasInspectionRecord,
    recommendWeight: 0,
    hotScore: 0,
    createTime: now,
    updateTime: now
  };

  try {
    var res = await db.collection(COLLECTION_CASES).add({ data: caseData });
    return { code: 200, data: { _id: res._id } };
  } catch (e) {
    console.error('[square.publishCase] 写入失败:', e);
    return { code: 500, message: '发布失败: ' + e.message };
  }
}

// ========== 案例流加载 ==========
async function getDiscoverFeed(event) {
  var pageNum = event.pageNum || 1;
  var pageSize = Math.min(event.pageSize || 20, 50);
  var sort = event.sort || SORT_RECOMMEND;
  var skip = (pageNum - 1) * pageSize;

  var where = { status: 'published', auditStatus: 'approved' };
  if (event.space) where.space = event.space;
  if (event.style) where.style = event.style;
  if (event.renovationType) where.renovationType = event.renovationType;
  if (event.stageId) where.stageId = event.stageId;

  var orderField;
  if (sort === SORT_LATEST) {
    orderField = { createTime: -1 };
  } else if (sort === SORT_HOT) {
    orderField = { hotScore: -1, createTime: -1 };
  } else {
    // recommend：官方优先 + 推荐权重 + 时间衰减
    orderField = { isOfficial: -1, recommendWeight: -1, createTime: -1 };
  }

  var emptyResult = { code: 200, data: { list: [], total: 0, pageNum: pageNum, pageSize: pageSize, isEmpty: true } };

  try {
    // 若集合尚未创建（如首次进入），先自动创建，避免 count 抛 502005
    var collectionReady = await ensureCollection(COLLECTION_CASES);

    // 集合创建失败时直接返回空列表，不继续查询
    if (!collectionReady) {
      return emptyResult;
    }

    // count 查询：集合不存在时返回空列表（createCollection 可能有延迟）
    var countRes;
    try {
      countRes = await db.collection(COLLECTION_CASES).where(where).count();
    } catch (countErr) {
      if (isCollectionNotExistError(countErr)) {
        console.warn('[square.getDiscoverFeed] count 时集合仍不存在，返回空列表');
        return emptyResult;
      }
      throw countErr;
    }
    var total = countRes.total;

    if (total === 0) {
      return {
        code: 200, data: { list: [], total: 0, pageNum: pageNum, pageSize: pageSize, isEmpty: true }
      };
    }

    // 多字段排序：微信云数据库支持链式 orderBy 实现多字段排序
    var listRes;
    try {
      var query = db.collection(COLLECTION_CASES).where(where);
      var orderKeys = Object.keys(orderField);
      for (var i = 0; i < orderKeys.length; i++) {
        query = query.orderBy(orderKeys[i], orderField[orderKeys[i]] === -1 ? 'desc' : 'asc');
      }
      listRes = await query
        .skip(skip)
        .limit(pageSize)
        .field(CASE_LIST_PROJECTION)
        .get();
    } catch (sortErr) {
      // 索引缺失时回退到内存排序，避免首次上线/新集合无复合索引导致页面白屏
      if (!isSortIndexError(sortErr)) {
        throw sortErr;
      }
      console.warn('[square.getDiscoverFeed] 链式排序失败，回退内存排序:', sortErr);
      var need = skip + pageSize;
      var batchSize = Math.min(need, 100);
      var fallbackData = [];
      try {
        var fbRes = await db.collection(COLLECTION_CASES)
          .where(where)
          .orderBy('createTime', 'desc')
          .limit(batchSize)
          .field(CASE_LIST_PROJECTION)
          .get();
        fallbackData = fbRes.data || [];
      } catch (fbErr) {
        console.warn('[square.getDiscoverFeed] 单字段排序失败，直接拉取:', fbErr);
        var rawRes = await db.collection(COLLECTION_CASES)
          .where(where)
          .limit(batchSize)
          .field(CASE_LIST_PROJECTION)
          .get();
        fallbackData = rawRes.data || [];
      }
      fallbackData = sortInMemory(fallbackData, orderField);
      listRes = { data: fallbackData.slice(skip, skip + pageSize) };
    }

    // 脱敏：匿名时不返回 _openid
    var list = listRes.data.map(function (item) {
      if (item.isAnonymous) delete item._openid;
      return item;
    });

    return {
      code: 200,
      data: {
        list: list,
        total: total,
        pageNum: pageNum,
        pageSize: pageSize,
        hasMore: (skip + list.length) < total
      }
    };
  } catch (e) {
    console.error('[square.getDiscoverFeed] 加载失败:', e);
    // 集合不存在等数据库错误，返回空列表而非 500，避免前端报错
    if (isCollectionNotExistError(e)) {
      return emptyResult;
    }
    return { code: 500, message: '加载失败: ' + (e.message || e.errMsg || '未知错误') };
  }
}

// ========== 案例详情 ==========
async function getCaseDetail(event) {
  if (!event.caseId) return { code: 400, message: '缺少 caseId' };
  var openid = resolveOpenid(event);

  try {
    var res = await db.collection(COLLECTION_CASES).doc(event.caseId).get();
    if (!res.data) return { code: 404, message: '案例不存在' };
    var caseData = res.data;
    // 软删除拦截：已删除的案例返回 404，避免详情页打开已删内容
    if (caseData.status === 'deleted') return { code: 404, message: '案例已删除' };
    // 脱敏
    if (caseData.isAnonymous) delete caseData._openid;

    // 异步增加浏览数（自己看自己不计入）
    if (openid && caseData._openid !== openid) {
      try {
        await db.collection(COLLECTION_CASES).doc(event.caseId).update({
          data: { viewCount: _.inc(1), hotScore: _.inc(1) }
        });
        caseData.viewCount = (caseData.viewCount || 0) + 1;
      } catch (e) {}
    }

    // 查询当前用户的收藏/有用状态
    var collected = false;
    var useful = false;
    if (openid) {
      try {
        await ensureCollection(COLLECTION_COLLECTS);
        await ensureCollection(COLLECTION_USEFUL);
        var colRes = await db.collection(COLLECTION_COLLECTS)
          .where({ _openid: openid, caseId: event.caseId }).count();
        collected = colRes.total > 0;
        var useRes = await db.collection(COLLECTION_USEFUL)
          .where({ _openid: openid, caseId: event.caseId, action: 'useful' }).count();
        useful = useRes.total > 0;
      } catch (e) {}
    }

    caseData._collected = collected;
    caseData._useful = useful;
    return { code: 200, data: caseData };
  } catch (e) {
    console.error('[square.getCaseDetail] 加载失败:', e);
    // 集合不存在时返回 404 而非 500，避免前端显示"加载失败"
    if (isCollectionNotExistError(e)) {
      return { code: 404, message: '案例不存在' };
    }
    return { code: 500, message: '加载失败: ' + e.message };
  }
}

// ========== 收藏案例 ==========
async function collectCase(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未登录' };
  if (!event.caseId) return { code: 400, message: '缺少 caseId' };

  await ensureCollection(COLLECTION_COLLECTS);

  // 检查是否已收藏
  try {
    var existRes = await db.collection(COLLECTION_COLLECTS)
      .where({ _openid: openid, caseId: event.caseId }).count();
    if (existRes.total > 0) {
      return { code: 200, data: { collected: true, message: '已收藏过' } };
    }
  } catch (e) {}

  var now = Date.now();
  var collectData = {
    _openid: openid,
    caseId: event.caseId,
    caseSnapshot: event.caseSnapshot || {},
    collectTime: now,
    createTime: now
  };

  try {
    await db.collection(COLLECTION_COLLECTS).add({ data: collectData });

    // 案例收藏数自增
    try {
      await db.collection(COLLECTION_CASES).doc(event.caseId).update({
        data: { collectCount: _.inc(1), hotScore: _.inc(2) }
      });
    } catch (e) {}

    // 同步写入 inspirations 集合（让"我的灵感"页能看到来自案例的内容）
    // 字段名必须与 inspiration 云函数 addInspiration 一致，否则灵感页列表/详情读不到数据
    //   inspirations 字段语义：stage=父阶段名, stage_id=父阶段ID, sub_stage_id=子阶段ID, stageName=子阶段名, note=文字说明
    //   caseSnapshot 字段语义：stageNameSnapshot=父阶段名, subStageNameSnapshot=子阶段名, stageId=父阶段ID, subStageId=子阶段ID
    await ensureCollection(COLLECTION_INSPIRATIONS);
    var snap = event.caseSnapshot || {};
    var insData = {
      _openid: openid,
      images: snap.photos || [],
      note: snap.userNote || '',
      stage: snap.stageNameSnapshot || '',
      stage_id: snap.stageId || '',
      sub_stage_id: snap.subStageId || '',
      stageName: snap.subStageNameSnapshot || '',
      renovationType: snap.renovationType || '',
      fromCase: true,
      caseId: event.caseId,
      sourceType: 'case',
      coverIndex: typeof snap.coverIndex === 'number' ? snap.coverIndex : 0,
      createTime: now,
      updateTime: now
    };
    try {
      await db.collection(COLLECTION_INSPIRATIONS).add({ data: insData });
    } catch (e) {
      console.warn('[square.collectCase] 写入 inspirations 失败:', e);
    }

    return { code: 200, data: { collected: true } };
  } catch (e) {
    console.error('[square.collectCase] 收藏失败:', e);
    return { code: 500, message: '收藏失败', error: e.message };
  }
}

// ========== 取消收藏 ==========
async function uncollectCase(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未登录' };
  if (!event.caseId) return { code: 400, message: '缺少 caseId' };

  try {
    var delRes = await db.collection(COLLECTION_COLLECTS)
      .where({ _openid: openid, caseId: event.caseId })
      .remove();

    if (delRes.stats.removed > 0) {
      // 案例收藏数自减
      try {
        await db.collection(COLLECTION_CASES).doc(event.caseId).update({
          data: { collectCount: _.inc(-1), hotScore: _.inc(-2) }
        });
      } catch (e) {}
      // 同步删除 inspirations 中对应记录
      try {
        await db.collection(COLLECTION_INSPIRATIONS)
          .where({ _openid: openid, caseId: event.caseId, fromCase: true })
          .remove();
      } catch (e) {}
    }

    return { code: 200, data: { collected: false, removed: delRes.stats.removed } };
  } catch (e) {
    console.error('[square.uncollectCase] 取消收藏失败:', e);
    return { code: 500, message: '取消收藏失败', error: e.message };
  }
}

// ========== 有用标记 ==========
async function markCaseUseful(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未登录' };
  if (!event.caseId) return { code: 400, message: '缺少 caseId' };
  var action = event.usefulAction || 'useful'; // useful / unuseful

  await ensureCollection(COLLECTION_USEFUL);

  try {
    if (action === 'useful') {
      // 幂等：已标记则跳过
      var existRes = await db.collection(COLLECTION_USEFUL)
        .where({ _openid: openid, caseId: event.caseId, action: 'useful' }).count();
      if (existRes.total > 0) {
        return { code: 200, data: { useful: true, message: '已标记过' } };
      }
      await db.collection(COLLECTION_USEFUL).add({
        data: {
          _openid: openid,
          caseId: event.caseId,
          action: 'useful',
          createTime: Date.now()
        }
      });
      try {
        await db.collection(COLLECTION_CASES).doc(event.caseId).update({
          data: { usefulCount: _.inc(1), hotScore: _.inc(3) }
        });
      } catch (e) {}
      return { code: 200, data: { useful: true } };
    } else {
      // 取消有用
      var delRes = await db.collection(COLLECTION_USEFUL)
        .where({ _openid: openid, caseId: event.caseId, action: 'useful' })
        .remove();
      if (delRes.stats.removed > 0) {
        try {
          await db.collection(COLLECTION_CASES).doc(event.caseId).update({
            data: { usefulCount: _.inc(-1), hotScore: _.inc(-3) }
          });
        } catch (e) {}
      }
      return { code: 200, data: { useful: false, removed: delRes.stats.removed } };
    }
  } catch (e) {
    console.error('[square.markCaseUseful] 失败:', e);
    return { code: 500, message: '操作失败', error: e.message };
  }
}

// ========== 一次性数据修复：补齐历史案例评论数 ==========
// 背景：V2.5.1 评论功能上线前发布的案例未初始化 commentCount 字段，
//       且云开发 inc 对不存在字段会报错（已被静默吞掉），导致列表/详情评论数一直为 0。
// 用法：管理员在云开发控制台调用 { action: 'fixCaseCommentCounts' }，按 square_comments 实际数量回写。
async function fixCaseCommentCounts(event) {
  var openid = resolveOpenid(event);
  if (!openid || !isAdmin(openid)) return { code: 403, message: '无权限，仅管理员可执行' };
  try {
    var collectionReady = await ensureCollection(COLLECTION_CASES);
    if (!collectionReady) {
      return { code: 200, data: { total: 0, fixed: 0 } };
    }
    await ensureCollection(COLLECTION_COMMENTS);
    var casesRes = await db.collection(COLLECTION_CASES).get();
    var cases = casesRes.data || [];
    var fixed = 0;
    for (var i = 0; i < cases.length; i++) {
      var c = cases[i];
      try {
        var cntRes = await db.collection(COLLECTION_COMMENTS)
          .where({ caseId: c._id }).count();
        var count = cntRes.total || 0;
        if ((c.commentCount || 0) !== count) {
          await db.collection(COLLECTION_CASES).doc(c._id).update({
            data: { commentCount: count }
          });
          fixed++;
        }
      } catch (e) {}
    }
    return { code: 200, data: { total: cases.length, fixed: fixed } };
  } catch (e) {
    console.error('[square.fixCaseCommentCounts] 修复失败:', e);
    return { code: 500, message: '修复失败: ' + e.message };
  }
}

// ========== 我的发布列表 ==========
async function listMyPublished(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未登录' };

  try {
    var collectionReady = await ensureCollection(COLLECTION_CASES);
    if (!collectionReady) {
      return { code: 200, data: { list: [], total: 0, isEmpty: true, unreadTotal: 0 } };
    }
    var countRes = await db.collection(COLLECTION_CASES)
      .where({ _openid: openid, status: 'published' }).count();
    var total = countRes.total;
    if (total === 0) {
      return { code: 200, data: { list: [], total: 0, isEmpty: true, unreadTotal: 0 } };
    }
    // V2.5.4 拉取全部（个人发布量小，上限 100），内存按"最后活跃时间"排序
    var listRes = await db.collection(COLLECTION_CASES)
      .where({ _openid: openid, status: 'published' })
      .limit(100)
      .get();
    var list = listRes.data;

    // V2.5.4 每个案例并行统计：最新评论/回复时间（用于排序键）
    var statTasks = list.map(function (c) {
      return db.collection(COLLECTION_COMMENTS)
        .where({ caseId: c._id })
        .orderBy('createTime', 'desc')
        .limit(1)
        .field({ createTime: true })
        .get()
        .then(function (r) {
          var latest = (r.data && r.data[0] && r.data[0].createTime) || 0;
          return { _id: c._id, latestCommentTime: latest };
        })
        .catch(function () { return { _id: c._id, latestCommentTime: 0 }; });
    });
    var statResults = await Promise.all(statTasks);
    var statMap = {};
    statResults.forEach(function (s) { statMap[s._id] = s; });

    // V2.5.2 附加未读评论数：统计该案例下 createTime > lastReadCommentTime 的评论（含回复）
    var unreadTasks = list.map(function (c) {
      return db.collection(COLLECTION_COMMENTS)
        .where({ caseId: c._id, createTime: _.gt(c.lastReadCommentTime || 0) })
        .count().then(function (r) { return { _id: c._id, n: r.total || 0 }; })
        .catch(function () { return { _id: c._id, n: 0 }; });
    });
    var unreadResults = await Promise.all(unreadTasks);
    var unreadMap = {};
    unreadResults.forEach(function (u) { unreadMap[u._id] = u.n; });

    var unreadTotal = 0;
    list.forEach(function (c) {
      var latest = (statMap[c._id] && statMap[c._id].latestCommentTime) || 0;
      c.unreadCount = unreadMap[c._id] || 0;
      unreadTotal += c.unreadCount;
      // V2.5.4 排序键 = max(发布时间, 最新评论时间)
      c.sortTime = Math.max(c.createTime || 0, latest);
    });

    // V2.5.4 按最后活跃时间倒序（有评论按最新评论时间，无评论按发布时间）
    list.sort(function (a, b) { return (b.sortTime || 0) - (a.sortTime || 0); });

    return {
      code: 200,
      data: {
        list: list,
        total: total,
        pageNum: 1,
        pageSize: list.length,
        hasMore: false,
        unreadTotal: unreadTotal
      }
    };
  } catch (e) {
    console.error('[square.listMyPublished] 失败:', e);
    return { code: 500, message: '加载失败: ' + e.message };
  }
}

// ========== 标记案例评论已读（作者本人） ==========
// 进入案例详情时清零 lastReadCommentTime，未读角标随之消失
async function markCaseCommentsRead(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未登录' };
  if (!event.caseId) return { code: 400, message: '缺少 caseId' };
  try {
    var caseDoc = await db.collection(COLLECTION_CASES).doc(event.caseId).get();
    if (!caseDoc.data) return { code: 404, message: '案例不存在' };
    if (caseDoc.data._openid !== openid) return { code: 403, message: '无权限，仅作者可标记已读' };
    await db.collection(COLLECTION_CASES).doc(event.caseId).update({
      data: { lastReadCommentTime: Date.now() }
    });
    return { code: 200, data: { ok: true } };
  } catch (e) {
    console.error('[square.markCaseCommentsRead] 失败:', e);
    if (isCollectionNotExistError(e)) return { code: 404, message: '案例不存在' };
    return { code: 500, message: '操作失败: ' + e.message };
  }
}

// ========== 管理员校验 ==========
async function checkAdmin(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: 200, data: { isAdmin: false, openid: '' } };
  return { code: 200, data: { isAdmin: isAdmin(openid), openid: openid } };
}

// ========== 官方案例发布（仅管理员）==========
async function publishOfficialCase(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未登录' };
  if (!isAdmin(openid)) return { code: 403, message: '无权限，仅管理员可发布官方案例' };

  // 参数校验（与 publishCase 一致）
  if (!event.photos || !Array.isArray(event.photos) || event.photos.length < 1 || event.photos.length > 10) {
    return { code: 400, message: '请上传 1-10 张照片' };
  }
  if (!event.space) return { code: 400, message: '请选择空间类型' };
  if (!event.style) return { code: 400, message: '请选择装修风格' };
  if (event.userNote && event.userNote.length > 1000) {
    return { code: 400, message: '文字说明不超过 1000 字' };
  }

  await ensureCollection(COLLECTION_CASES);

  // 内容安全检测（与 publishCase 一致，官方案例也必须接入）
  var safeCheck = await checkContentSafety(event.userNote, event.photos, openid);
  if (!safeCheck.safe) {
    return { code: 400, message: safeCheck.reason || '内容含违规信息，请修改后重新发布' };
  }

  var now = Date.now();
  var caseData = {
    _openid: openid,
    source: 'official',
    contentType: 'official_case',
    title: event.title || '',
    space: event.space,
    spaceList: Array.isArray(event.spaceList) ? event.spaceList : (event.space ? [event.space] : []),
    coverIndex: typeof event.coverIndex === 'number' ? event.coverIndex : 0,
    style: event.style,
    photos: event.photos,
    photos_thumb: event.photos_thumb || event.photos,
    cost: event.cost || null,
    duration: event.duration || null,
    spaceArea: event.spaceArea || null,
    userNote: event.userNote || '',
    stageId: event.stageId || '',
    stageNameSnapshot: event.stageNameSnapshot || '',
    subStageId: event.subStageId || '',
    subStageNameSnapshot: event.subStageNameSnapshot || '',
    renovationType: event.renovationType || '',
    city: event.city || '',
    areaRange: event.areaRange || '',
    viewCount: 0,
    usefulCount: 0,
    collectCount: 0,
    commentCount: 0,
    status: 'published',
    auditStatus: 'approved',
    isAnonymous: false,
    isOfficial: true,
    hasInspectionRecord: !!event.hasInspectionRecord,
    recommendWeight: event.recommendWeight || 100,
    hotScore: 0,
    createTime: now,
    updateTime: now
  };

  try {
    var res = await db.collection(COLLECTION_CASES).add({ data: caseData });
    return { code: 200, data: { _id: res._id } };
  } catch (e) {
    console.error('[square.publishOfficialCase] 写入失败:', e);
    return { code: 500, message: '发布失败: ' + e.message };
  }
}

// ========== 编辑案例（仅作者本人或管理员）==========
async function updateCase(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未登录' };
  if (!event.caseId) return { code: 400, message: '缺少 caseId' };

  // 查原案例，校验权限
  var originRes;
  try {
    originRes = await db.collection(COLLECTION_CASES).doc(event.caseId).get();
  } catch (e) {
    return { code: 404, message: '案例不存在' };
  }
  var origin = originRes.data;
  if (!origin) return { code: 404, message: '案例不存在' };

  // 权限：仅作者本人或管理员
  var isAdminUser = isAdmin(openid);
  if (origin._openid !== openid && !isAdminUser) {
    return { code: 403, message: '无权限编辑他人案例' };
  }

  // 参数校验
  if (event.photos !== undefined) {
    if (!Array.isArray(event.photos) || event.photos.length < 1 || event.photos.length > 9) {
      return { code: 400, message: '请上传 1-9 张照片' };
    }
  }
  if (event.userNote && event.userNote.length > 1000) {
    return { code: 400, message: '文字说明不超过 1000 字' };
  }

  // 内容安全检测：文本 + 图片（仅当 photos 发生变化时才重新检测图片，避免编辑场景重复检测导致超时）
  var photosChanged = !origin.photos || !Array.isArray(event.photos) ||
    event.photos.length !== origin.photos.length ||
    event.photos.some(function (id, i) { return id !== origin.photos[i]; });
  var photosToCheck = (event.photos && event.photos.length > 0 && photosChanged) ? event.photos : null;
  var editSafeCheck = await checkContentSafety(event.userNote, photosToCheck, openid);
  if (!editSafeCheck.safe) {
    return { code: 400, message: editSafeCheck.reason || '内容含违规信息，请修改后重新发布' };
  }

  // 构造更新数据（仅更新传入的字段）
  var updateData = { updateTime: Date.now() };
  var fields = ['title', 'space', 'spaceList', 'coverIndex', 'style', 'renovationType', 'cost', 'duration', 'spaceArea',
                'userNote', 'stageId', 'stageNameSnapshot', 'subStageId',
                'subStageNameSnapshot', 'hasInspectionRecord', 'isAnonymous', 'contentType'];
  for (var i = 0; i < fields.length; i++) {
    if (event[fields[i]] !== undefined) {
      updateData[fields[i]] = event[fields[i]];
    }
  }
  if (event.photos) {
    updateData.photos = event.photos;
    updateData.photos_thumb = event.photos_thumb || event.photos;
  }

  try {
    await db.collection(COLLECTION_CASES).doc(event.caseId).update({ data: updateData });
    return { code: 200, data: { caseId: event.caseId } };
  } catch (e) {
    console.error('[square.updateCase] 更新失败:', e);
    return { code: 500, message: '更新失败: ' + e.message };
  }
}

// ========== 删除案例（软删除） ==========
// 仅作者本人或管理员可删；官方案例仅管理员可删
// 软删除：标记 status='deleted'，列表查询 where status:'published' 自动过滤
// 同步清理：inspirations 中引用该案例的记录（避免"我的灵感"点进去 404）
async function deleteCase(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未登录' };
  if (!event.caseId) return { code: 400, message: '缺少 caseId' };

  try {
    // 1. 读案例，判断权限
    var res = await db.collection(COLLECTION_CASES).doc(event.caseId).get();
    if (!res.data) return { code: 404, message: '案例不存在' };
    var caseData = res.data;

    var isOwner = caseData._openid === openid;
    var isAdminUser = isAdmin(openid);

    // 官方案例仅管理员可删；普通案例作者本人或管理员可删
    if (caseData.contentType === 'official_case') {
      if (!isAdminUser) return { code: 403, message: '官方案例仅管理员可删除' };
    } else {
      if (!isOwner && !isAdminUser) return { code: 403, message: '无权删除他人案例' };
    }

    // 已删除的幂等返回
    if (caseData.status === 'deleted') {
      return { code: 200, data: { caseId: event.caseId, alreadyDeleted: true } };
    }

    // 2. 软删除：标记 deleted，保留原数据供审计
    await db.collection(COLLECTION_CASES).doc(event.caseId).update({
      data: { status: 'deleted', deletedAt: Date.now(), deletedBy: openid }
    });

    // 3. 同步清理 inspirations 中引用该案例的记录
    //    避免"我的灵感"页点进去 404（collectCase 时双写 inspirations）
    try {
      await ensureCollection(COLLECTION_INSPIRATIONS);
      await db.collection(COLLECTION_INSPIRATIONS)
        .where({ caseId: event.caseId }).remove();
    } catch (e) {
      console.warn('[deleteCase] 清理 inspirations 失败:', e);
    }

    return { code: 200, data: { caseId: event.caseId } };
  } catch (e) {
    console.error('[square.deleteCase] 删除失败:', e);
    if (isCollectionNotExistError(e)) {
      return { code: 404, message: '案例不存在' };
    }
    return { code: 500, message: '删除失败: ' + e.message };
  }
}

// ========== 案例评论 ==========

// 评论数兜底：inc 失败（历史数据缺 commentCount 字段，云开发 inc 对不存在字段会报错）时，
// 按 square_comments 实际数量回写，保证列表/详情评论数不再停留在 0
async function syncCaseCommentCount(caseId) {
  try {
    var cntRes = await db.collection(COLLECTION_COMMENTS)
      .where({ caseId: caseId }).count();
    await db.collection(COLLECTION_CASES).doc(caseId).update({
      data: { commentCount: cntRes.total || 0 }
    });
  } catch (e) {}
}

// 评论内容安全检测（复用 checkContentSafety 文本检测）
// 返回 { safe: boolean, reason?: string }
async function checkCommentText(content, openid) {
  return checkContentSafety(content, null, openid);
}

// 从 users 集合取评论者身份（昵称/头像快照），未设置身份返回 null
async function getCommenterProfile(openid) {
  try {
    var res = await db.collection('users').where({ _openid: openid }).limit(1).get();
    if (res.data && res.data.length > 0 && res.data[0].nickName) {
      return { nickname: res.data[0].nickName, avatarUrl: res.data[0].avatarUrl || '' };
    }
  } catch (e) {
    console.warn('[square.getCommenterProfile] 查询用户资料异常:', e);
  }
  return null;
}

// 发布评论 / 回复
async function addComment(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未登录' };
  if (!event.caseId) return { code: 400, message: '缺少 caseId' };
  var content = (event.content || '').trim();
  if (!content) return { code: 400, message: '评论内容不能为空' };
  if (content.length > 200) return { code: 400, message: '评论内容不超过 200 字' };
  var parentId = event.parentId || '';

  // 校验案例存在
  var caseDoc;
  try {
    caseDoc = await db.collection(COLLECTION_CASES).doc(event.caseId).get();
  } catch (e) {
    return { code: 404, message: '案例不存在' };
  }
  var caseData = caseDoc.data;
  if (!caseData) return { code: 404, message: '案例不存在' };

  // 回复时校验父评论：存在、属于该案例、且为一级评论（不支持三层嵌套）
  if (parentId) {
    try {
      var parentRes = await db.collection(COLLECTION_COMMENTS).doc(parentId).get();
      var parentComment = parentRes.data;
      if (!parentComment || parentComment.caseId !== event.caseId) {
        return { code: 400, message: '被回复的评论不存在' };
      }
      if (parentComment.parentId) {
        return { code: 400, message: '仅支持对评论回复，不支持三层嵌套' };
      }
    } catch (e) {
      return { code: 400, message: '被回复的评论不存在' };
    }
  }

  // 内容安全检测（异常放行）
  var safeCheck = await checkCommentText(content, openid);
  if (!safeCheck.safe) {
    return { code: 400, message: safeCheck.reason || '内容含违规信息，请修改后重新发布' };
  }

  // 取评论者身份
  var profile = await getCommenterProfile(openid);
  if (!profile) {
    return { code: 400, message: '请先设置昵称和头像后再评论' };
  }

  await ensureCollection(COLLECTION_COMMENTS);

  var now = Date.now();
  var commentData = {
    caseId: event.caseId,
    _openid: openid,
    parentId: parentId,
    replyToNickname: event.replyToNickname || '',
    nickname: profile.nickname,
    avatarUrl: profile.avatarUrl,
    content: content,
    status: 'published',
    auditStatus: 'approved',
    likeCount: 0,
    createTime: now,
    updateTime: now
  };

  try {
    var addRes = await db.collection(COLLECTION_COMMENTS).add({ data: commentData });
    // 更新案例评论数（历史数据缺字段时 inc 失败 → 按实际统计兜底补齐）
    try {
      await db.collection(COLLECTION_CASES).doc(event.caseId).update({
        data: { commentCount: _.inc(1) }
      });
    } catch (e) {
      await syncCaseCommentCount(event.caseId);
    }
    commentData._id = addRes._id;
    delete commentData._openid;
    commentData.isOwner = caseData._openid === openid;
    commentData.isMine = true;
    return { code: 200, data: commentData };
  } catch (e) {
    console.error('[square.addComment] 写入失败:', e);
    return { code: 500, message: '评论失败: ' + e.message };
  }
}

// 评论列表（两级：一级评论 + 其回复），支持最新/最热排序
async function getCaseComments(event) {
  if (!event.caseId) return { code: 400, message: '缺少 caseId' };
  var pageNum = event.pageNum || 1;
  var pageSize = Math.min(event.pageSize || 10, 30);
  var skip = (pageNum - 1) * pageSize;
  var sort = event.sort === 'hot' ? 'hot' : 'latest';

  var collectionReady = await ensureCollection(COLLECTION_COMMENTS);
  if (!collectionReady) {
    return { code: 200, data: { list: [], total: 0, hasMore: false } };
  }

  // 取案例作者（用于判断"屋主"），不向客户端泄露 openid
  var caseOwnerOpenid = '';
  try {
    var caseDoc = await db.collection(COLLECTION_CASES).doc(event.caseId).get();
    if (caseDoc.data) caseOwnerOpenid = caseDoc.data._openid || '';
  } catch (e) {}

  // 当前用户（用于 isMine / _liked 判断），不向客户端泄露 openid
  var viewerOpenid = resolveOpenid(event);
  var likedIds = {};
  if (viewerOpenid) {
    try {
      await ensureCollection(COLLECTION_COMMENT_USEFUL);
      var likeRes = await db.collection(COLLECTION_COMMENT_USEFUL)
        .where({ _openid: viewerOpenid }).limit(100).get();
      (likeRes.data || []).forEach(function (l) { likedIds[l.commentId] = true; });
    } catch (e) {}
  }

  try {
    var countRes = await db.collection(COLLECTION_COMMENTS)
      .where({ caseId: event.caseId, parentId: '' }).count();
    var total = countRes.total;
    if (total === 0) {
      return { code: 200, data: { list: [], total: 0, hasMore: false } };
    }

    // 一级评论查询（分页）
    var query = db.collection(COLLECTION_COMMENTS)
      .where({ caseId: event.caseId, parentId: '' });
    if (sort === 'hot') {
      query = query.orderBy('likeCount', 'desc').orderBy('createTime', 'desc');
    } else {
      query = query.orderBy('createTime', 'desc');
    }
    var listRes = await query.skip(skip).limit(pageSize).get();
    var topComments = listRes.data || [];

    // 批量拉取一级评论的回复（按 createTime 升序）
    var topIds = topComments.map(function (c) { return c._id; });
    var repliesMap = {};
    if (topIds.length > 0) {
      var replyRes = await db.collection(COLLECTION_COMMENTS)
        .where({ caseId: event.caseId, parentId: _.in(topIds) })
        .orderBy('createTime', 'asc')
        .limit(200)
        .get();
      (replyRes.data || []).forEach(function (r) {
        if (!repliesMap[r.parentId]) repliesMap[r.parentId] = [];
        repliesMap[r.parentId].push(r);
      });
    }

    var list = topComments.map(function (c) {
      c.isOwner = !!caseOwnerOpenid && c._openid === caseOwnerOpenid;
      c.isMine = !!viewerOpenid && c._openid === viewerOpenid;
      c._liked = !!likedIds[c._id];
      c.replies = repliesMap[c._id] || [];
      c.replies.forEach(function (r) {
        r.isOwner = !!caseOwnerOpenid && r._openid === caseOwnerOpenid;
        r.isMine = !!viewerOpenid && r._openid === viewerOpenid;
        r._liked = !!likedIds[r._id];
        delete r._openid;
      });
      delete c._openid;
      return c;
    });

    return {
      code: 200,
      data: {
        list: list,
        total: total,
        pageNum: pageNum,
        pageSize: pageSize,
        hasMore: (skip + list.length) < total
      }
    };
  } catch (e) {
    console.error('[square.getCaseComments] 加载失败:', e);
    if (isCollectionNotExistError(e)) {
      return { code: 200, data: { list: [], total: 0, hasMore: false } };
    }
    return { code: 500, message: '加载失败: ' + e.message };
  }
}

// 删除评论（作者本人或管理员；删一级评论连带删除其回复）
async function deleteComment(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未登录' };
  if (!event.commentId) return { code: 400, message: '缺少 commentId' };

  try {
    var comRes = await db.collection(COLLECTION_COMMENTS).doc(event.commentId).get();
    var comment = comRes.data;
    if (!comment) return { code: 404, message: '评论不存在' };

    var isAdminUser = isAdmin(openid);
    if (comment._openid !== openid && !isAdminUser) {
      return { code: 403, message: '无权限删除他人评论' };
    }

    var removed = 1;
    // 一级评论：连带删除其全部回复
    if (!comment.parentId) {
      var delReplies = await db.collection(COLLECTION_COMMENTS)
        .where({ caseId: comment.caseId, parentId: comment._id })
        .remove();
      removed += (delReplies.stats && delReplies.stats.removed) || 0;
    }
    await db.collection(COLLECTION_COMMENTS).doc(event.commentId).remove();

    // 回写案例评论数（历史数据缺字段时 inc 失败 → 按实际统计兜底补齐）
    try {
      await db.collection(COLLECTION_CASES).doc(comment.caseId).update({
        data: { commentCount: _.inc(-removed) }
      });
    } catch (e) {
      await syncCaseCommentCount(comment.caseId);
    }

    return { code: 200, data: { removed: removed } };
  } catch (e) {
    console.error('[square.deleteComment] 失败:', e);
    if (isCollectionNotExistError(e)) return { code: 404, message: '评论不存在' };
    return { code: 500, message: '删除失败: ' + e.message };
  }
}

// 评论点赞 / 取消（幂等）
async function markCommentUseful(event) {
  var openid = resolveOpenid(event);
  if (!openid) return { code: 401, message: '未登录' };
  if (!event.commentId) return { code: 400, message: '缺少 commentId' };
  var action = event.usefulAction || 'useful'; // useful / unuseful

  await ensureCollection(COLLECTION_COMMENT_USEFUL);

  try {
    if (action === 'useful') {
      var existRes = await db.collection(COLLECTION_COMMENT_USEFUL)
        .where({ _openid: openid, commentId: event.commentId }).count();
      if (existRes.total > 0) {
        return { code: 200, data: { useful: true, message: '已点赞过' } };
      }
      await db.collection(COLLECTION_COMMENT_USEFUL).add({
        data: {
          _openid: openid,
          commentId: event.commentId,
          createTime: Date.now()
        }
      });
      try {
        await db.collection(COLLECTION_COMMENTS).doc(event.commentId).update({
          data: { likeCount: _.inc(1) }
        });
      } catch (e) {}
      return { code: 200, data: { useful: true } };
    } else {
      var delRes = await db.collection(COLLECTION_COMMENT_USEFUL)
        .where({ _openid: openid, commentId: event.commentId })
        .remove();
      if (delRes.stats.removed > 0) {
        try {
          await db.collection(COLLECTION_COMMENTS).doc(event.commentId).update({
            data: { likeCount: _.inc(-1) }
          });
        } catch (e) {}
      }
      return { code: 200, data: { useful: false, removed: delRes.stats.removed } };
    }
  } catch (e) {
    console.error('[square.markCommentUseful] 失败:', e);
    return { code: 500, message: '操作失败', error: e.message };
  }
}
