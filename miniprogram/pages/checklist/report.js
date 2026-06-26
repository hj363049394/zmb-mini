Page({
  data: {
    trade: '',
    reportDate: '',
    checkMode: '',
    checkModeText: '',
    summary: { passed: 0, problem: 0, uncertain: 0, total: 0, passRate: 0 },
    problemItems: [],
    uncertainItems: [],
    hasProblem: false,
    hasUncertain: false,
    allPassed: false,
    nextStep: null,
    posterGenerating: false,
    showPosterModal: false,
    posterTempPath: '',
    qrCodePath: '',
    canvasHeight: 500,
    loading: false,
    posterSaving: false
  },

  onLoad: function(options) {
    var that = this;
    var trade = options.trade || '';

    // 按装修类型隔离读取报告
    var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
    typePrefix = typePrefix + '_';

    // 场景1：从验收清单跳转，使用本地最新报告数据
    var reportData = wx.getStorageSync(typePrefix + 'latest_report');
    if (reportData) {
      that._renderReport(reportData);
      if (reportData.trade) {
        wx.setStorageSync(typePrefix + 'checklist_report_' + reportData.trade, reportData);
      }
      return;
    }

    // 场景2：查看历史报告，通过 trade 参数加载
    if (trade) {
      var cachedReport = wx.getStorageSync(typePrefix + 'checklist_report_' + trade);
      if (cachedReport) {
        that._renderReport(cachedReport);
        return;
      }
      that._loadReportFromCloud(trade, typePrefix);
      return;
    }

    // 场景3：无数据
    wx.showToast({ title: '无验收报告数据', icon: 'none' });
    setTimeout(function() {
      wx.switchTab({ url: '/pages/progress/index' });
    }, 1500);
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  // 从云端加载历史报告
  _loadReportFromCloud: function(trade, typePrefix) {
    var that = this;
    that.setData({ loading: true });
    wx.showLoading({ title: '加载报告中...' });

    var app = getApp();
    app.callCloudFunction('checklist', {
      type: 'getReport',
      trade: trade
    }).then(function(res) {
      if (that._isUnloaded) return;
      wx.hideLoading();
      that.setData({ loading: false });

      if (res && res.code === 0 && res.data) {
        var cloudData = res.data;
        var reportData = {
          trade: cloudData.trade,
          check_mode: cloudData.check_mode,
          report_date: cloudData.report_date,
          summary: cloudData.summary || {},
          items: [],
          results: {},
          problemPhotos: {},
          problemRemarks: {}
        };

        var problemItems = cloudData.problem_items || [];
        for (var i = 0; i < problemItems.length; i++) {
          var pi = problemItems[i];
          reportData.items.push({ id: pi.item_id, name: pi.name });
          reportData.results[pi.item_id] = 'problem';
          if (pi.note) reportData.problemRemarks[pi.item_id] = pi.note;
          if (pi.photos) reportData.problemPhotos[pi.item_id] = pi.photos;
        }

        // 还原不确定项（云端历史报告兼容：uncertain_items 可能不存在）
        var uncertainItems = cloudData.uncertain_items || [];
        for (var j = 0; j < uncertainItems.length; j++) {
          var ui = uncertainItems[j];
          reportData.items.push({ id: ui.item_id, name: ui.name });
          reportData.results[ui.item_id] = 'uncertain';
          if (ui.note) reportData.problemRemarks[ui.item_id] = ui.note;
          if (ui.photos) reportData.problemPhotos[ui.item_id] = ui.photos;
        }

        wx.setStorageSync(typePrefix + 'checklist_report_' + trade, reportData);
        that._renderReport(reportData);
      } else {
        wx.showToast({ title: '暂无验收报告', icon: 'none' });
        setTimeout(function() { wx.navigateBack(); }, 1500);
      }
    }).catch(function(err) {
      if (that._isUnloaded) return;
      wx.hideLoading();
      that.setData({ loading: false });
      wx.showToast({ title: '加载失败', icon: 'none' });
      setTimeout(function() { wx.navigateBack(); }, 1500);
    });
  },

  // 渲染报告数据到页面
  _renderReport: function(reportData) {
    var modeText = reportData.check_mode === 'quick' ? '快速验收' : '详细验收';
    var total = reportData.summary.passed + reportData.summary.problem + reportData.summary.uncertain;
    var passRate = total > 0 ? Math.round((reportData.summary.passed / total) * 1000) / 10 : 0;

    var problemItems = [];
    var uncertainItems = [];
    var items = reportData.items || [];
    var results = reportData.results || {};
    var problemPhotos = reportData.problemPhotos || {};
    var problemRemarks = reportData.problemRemarks || {};

    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var status = results[item.id];
      if (status === 'problem') {
        problemItems.push({
          id: item.id,
          name: item.name,
          note: problemRemarks[item.id] || '',
          photos: problemPhotos[item.id] || []
        });
      } else if (status === 'uncertain') {
        uncertainItems.push({
          id: item.id,
          name: item.name,
          note: problemRemarks[item.id] || '',
          photos: problemPhotos[item.id] || []
        });
      }
    }

    this.setData({
      trade: reportData.trade,
      reportDate: reportData.report_date || this._formatDate(new Date()),
      checkMode: reportData.check_mode,
      checkModeText: modeText,
      summary: {
        passed: reportData.summary.passed,
        problem: reportData.summary.problem,
        uncertain: reportData.summary.uncertain,
        total: total,
        passRate: passRate
      },
      problemItems: problemItems,
      uncertainItems: uncertainItems,
      hasProblem: problemItems.length > 0,
      hasUncertain: uncertainItems.length > 0,
      allPassed: problemItems.length === 0 && uncertainItems.length === 0 && reportData.summary.problem === 0,
      nextStep: this._buildNextStep(problemItems, uncertainItems)
    });
  },

  // 构建下一步提示：全部通过给跳转入口；有问题/不确定给整改建议，不给跳转
  _buildNextStep: function(problemItems, uncertainItems) {
    var hasProblem = problemItems.length > 0;
    var hasUncertain = uncertainItems.length > 0;
    if (!hasProblem && !hasUncertain) {
      return {
        type: 'pass',
        icon: '✅',
        title: '验收通过，可开始下一阶段',
        desc: '本工种验收已全部通过。返回进度页后，点击下一阶段的子节点，即可开始施工并记录工期。',
        actionText: '返回进度页',
        showAction: true
      };
    }
    // 有问题或不确定：建议先处理，不提供跳转
    if (hasProblem && hasUncertain) {
      return {
        type: 'warn',
        icon: '⚠️',
        title: '请先处理后推进',
        desc: '本次验收有 ' + problemItems.length + ' 个问题项需整改、' + uncertainItems.length + ' 个不确定项需复验。建议全部确认无误后，再进入下一工种。',
        actionText: '',
        showAction: false
      };
    }
    if (hasProblem) {
      return {
        type: 'warn',
        icon: '⚠️',
        title: '请先整改问题项',
        desc: '本次验收有 ' + problemItems.length + ' 个问题项未通过。建议联系施工方整改后，重新验收确认无误，再进入下一工种。',
        actionText: '',
        showAction: false
      };
    }
    // 仅不确定项
    return {
      type: 'warn',
      icon: '⚠️',
      title: '请先复验不确定项',
      desc: '本次验收有 ' + uncertainItems.length + ' 个不确定项需要复核。建议现场复查或请专业人士确认后，再进入下一工种。',
      actionText: '',
      showAction: false
    };
  },

  _formatDate: function(date) {
    var y = date.getFullYear();
    var m = date.getMonth() + 1;
    var d = date.getDate();
    return y + '-' + (m < 10 ? '0' + m : m) + '-' + (d < 10 ? '0' + d : d);
  },

  toggleProblemItem: function(e) {
    var id = e.currentTarget.dataset.id;
    var problemItems = this.data.problemItems;
    var uncertainItems = this.data.uncertainItems;
    var found = false;
    for (var i = 0; i < problemItems.length; i++) {
      if (problemItems[i].id === id) {
        problemItems[i].expanded = !problemItems[i].expanded;
        found = true;
        break;
      }
    }
    if (!found) {
      for (var j = 0; j < uncertainItems.length; j++) {
        if (uncertainItems[j].id === id) {
          uncertainItems[j].expanded = !uncertainItems[j].expanded;
          break;
        }
      }
    }
    this.setData({ problemItems: problemItems, uncertainItems: uncertainItems });
  },

  previewProblemPhoto: function(e) {
    var src = e.currentTarget.dataset.src;
    var urls = e.currentTarget.dataset.urls;
    wx.previewImage({ current: src, urls: urls });
  },

  // 分享验收报告（生成海报 → 打开弹窗预览）
  shareReport: function() {
    var that = this;
    if (that.data.showPosterModal || that.data.posterGenerating) return;
    that.setData({ posterGenerating: true });
    wx.showLoading({ title: '生成报告中...' });

    that._drawPoster(function(err, tempPath) {
      if (that._isUnloaded) return;
      wx.hideLoading();
      that.setData({ posterGenerating: false });
      if (err || !tempPath) {
        wx.showToast({ title: '生成失败，请重试', icon: 'none' });
        return;
      }
      that.setData({
        posterTempPath: tempPath,
        showPosterModal: true
      });
    });
  },

  closePosterModal: function() {
    this.setData({ showPosterModal: false });
  },

  // 在 canvas 上绘制完整海报（标题+统计+问题项+不确定项+小程序码+品牌）
  // 动态高度：根据问题项/不确定项数量自动计算，全量展示所有项
  _drawPoster: function(callback) {
    var that = this;
    var width = 280;
    var problemItems = that.data.problemItems || [];
    var uncertainItems = that.data.uncertainItems || [];

    // 动态计算海报高度：基础区(180) + 统计(80) + 通过率(50) + 问题区(40+问题数×18) + 不确定区(40+不确定数×18) + 底部(120)
    var problemAreaHeight = problemItems.length > 0 ? (40 + problemItems.length * 18) : 0;
    var uncertainAreaHeight = uncertainItems.length > 0 ? (40 + uncertainItems.length * 18) : 0;
    var height = 180 + 80 + 50 + problemAreaHeight + uncertainAreaHeight + 120;
    if (height < 500) height = 500; // 最小高度

    // 先更新 canvas 元素高度，等 DOM 渲染后再绘制（否则 canvas 尺寸不匹配会导致 canvasToTempFilePath 失败卡住）
    that.setData({ canvasHeight: height }, function() {
      setTimeout(function() {
        that._doDrawPoster(width, height, callback);
      }, 100);
    });
  },

  // 实际绘制逻辑（_drawPoster 设置好 canvas 尺寸后调用）
  _doDrawPoster: function(width, height, callback) {
    var that = this;
    var ctx = wx.createCanvasContext('posterCanvas', that);
    var problemItems = that.data.problemItems || [];
    var uncertainItems = that.data.uncertainItems || [];

    // 白色背景
    ctx.setFillStyle('#FFFFFF');
    ctx.fillRect(0, 0, width, height);

    // 顶部橙色条
    ctx.setFillStyle('#FF6B35');
    ctx.fillRect(0, 0, width, 5);

    // 标题
    ctx.setFillStyle('#1a1a1a');
    ctx.setFontSize(17);
    ctx.setTextAlign('center');
    ctx.fillText(that.data.trade + '验收报告', width / 2, 30);

    // 日期和模式
    ctx.setFillStyle('#999999');
    ctx.setFontSize(11);
    ctx.fillText(that.data.reportDate + ' · ' + that.data.checkModeText, width / 2, 48);

    // 分隔线
    ctx.setStrokeStyle('#f0f0f0');
    ctx.setLineWidth(1);
    ctx.beginPath();
    ctx.moveTo(18, 60);
    ctx.lineTo(width - 18, 60);
    ctx.stroke();

    // 验收结果
    var s = that.data.summary;
    var y = 78;

    ctx.setFillStyle('#1a1a1a');
    ctx.setFontSize(13);
    ctx.setTextAlign('left');
    ctx.fillText('验收结果', 18, y);

    y += 22;
    ctx.setFontSize(12);
    ctx.setFillStyle('#00B894');
    ctx.fillText('通过 ' + s.passed + ' 项', 18, y);
    ctx.setFillStyle('#D63031');
    ctx.fillText('有问题 ' + s.problem + ' 项', 105, y);
    ctx.setFillStyle('#F39C12');
    ctx.fillText('不确定 ' + s.uncertain + ' 项', 195, y);

    // 通过率
    y += 26;
    ctx.setFillStyle('#1a1a1a');
    ctx.setFontSize(12);
    ctx.fillText('通过率 ' + s.passRate + '%', 18, y);

    // 进度条
    y += 12;
    var barWidth = width - 36;
    ctx.setFillStyle('#f0f0f0');
    ctx.fillRect(18, y, barWidth, 6);
    ctx.setFillStyle('#00B894');
    ctx.fillRect(18, y, barWidth * s.passRate / 100, 6);

    // 问题项详情（全量展示，不再截断）
    if (problemItems.length > 0) {
      y += 24;
      ctx.setFillStyle('#1a1a1a');
      ctx.setFontSize(13);
      ctx.setTextAlign('left');
      ctx.fillText('问题项详情', 18, y);

      ctx.setFillStyle('#D63031');
      ctx.setFontSize(10);
      ctx.setTextAlign('right');
      ctx.fillText(problemItems.length + '项', width - 18, y);

      y += 4;
      ctx.setStrokeStyle('#f5f5f5');
      ctx.setLineWidth(1);
      ctx.beginPath();
      ctx.moveTo(18, y);
      ctx.lineTo(width - 18, y);
      ctx.stroke();

      y += 16;
      for (var i = 0; i < problemItems.length; i++) {
        var item = problemItems[i];
        // 红色序号圆点
        ctx.setFillStyle('#D63031');
        ctx.beginPath();
        ctx.arc(26, y - 3, 6, 0, 2 * Math.PI);
        ctx.fill();
        ctx.setFillStyle('#ffffff');
        ctx.setFontSize(9);
        ctx.setTextAlign('center');
        ctx.fillText(String(i + 1), 26, y - 1);

        // 名称（超长截断）
        var name = item.name || '';
        ctx.setFillStyle('#1a1a1a');
        ctx.setFontSize(11);
        ctx.setTextAlign('left');
        if (name.length > 16) name = name.substring(0, 15) + '\u2026';
        ctx.fillText(name, 38, y);
        y += 18;
      }
    }

    // 不确定项详情（全量展示）
    if (uncertainItems.length > 0) {
      y += 24;
      ctx.setFillStyle('#1a1a1a');
      ctx.setFontSize(13);
      ctx.setTextAlign('left');
      ctx.fillText('不确定项详情', 18, y);

      ctx.setFillStyle('#D97706');
      ctx.setFontSize(10);
      ctx.setTextAlign('right');
      ctx.fillText(uncertainItems.length + '项', width - 18, y);

      y += 4;
      ctx.setStrokeStyle('#f5f5f5');
      ctx.setLineWidth(1);
      ctx.beginPath();
      ctx.moveTo(18, y);
      ctx.lineTo(width - 18, y);
      ctx.stroke();

      y += 16;
      for (var k = 0; k < uncertainItems.length; k++) {
        var itemU = uncertainItems[k];
        // 橙色序号圆点
        ctx.setFillStyle('#D97706');
        ctx.beginPath();
        ctx.arc(26, y - 3, 6, 0, 2 * Math.PI);
        ctx.fill();
        ctx.setFillStyle('#ffffff');
        ctx.setFontSize(9);
        ctx.setTextAlign('center');
        ctx.fillText(String(k + 1), 26, y - 1);

        var nameU = itemU.name || '';
        ctx.setFillStyle('#1a1a1a');
        ctx.setFontSize(11);
        ctx.setTextAlign('left');
        if (nameU.length > 16) nameU = nameU.substring(0, 15) + '\u2026';
        ctx.fillText(nameU, 38, y);
        y += 18;
      }
    }

    // 底部区域（复用记账分享的成熟模式：drawImage 直接用本地路径）
    y += 24;
    // 分隔线
    ctx.setStrokeStyle('#f0f0f0');
    ctx.setLineWidth(1);
    ctx.beginPath();
    ctx.moveTo(18, y);
    ctx.lineTo(width - 18, y);
    ctx.stroke();

    y += 16;
    // 小程序码（直接 drawImage 本地路径，不经过 getImageInfo）
    var qrSize = 50;
    var qrX = (width - qrSize) / 2;
    ctx.drawImage('/images/zmb.png', qrX, y, qrSize, qrSize);

    // 扫码提示
    ctx.setFillStyle('#666666');
    ctx.setFontSize(10);
    ctx.setTextAlign('center');
    ctx.fillText('扫码查看完整验收详情及问题照片', width / 2, y + qrSize + 14);

    // 底部品牌固定在海报最底部
    var brandY = height - 18;
    ctx.setFillStyle('#cccccc');
    ctx.setFontSize(10);
    ctx.fillText('装明白 \u2014\u2014 你的装修陪伴者', width / 2, brandY);

    // 绘制完成，截图生成临时文件（使用动态高度）
    ctx.draw(false, function() {
      setTimeout(function() {
        wx.canvasToTempFilePath({
          canvasId: 'posterCanvas',
          x: 0, y: 0,
          width: width, height: height,
          destWidth: width * 2, destHeight: height * 2,
          success: function(res) {
            if (that._isUnloaded) return;
            callback(null, res.tempFilePath);
          },
          fail: function(err) {
            console.error('canvasToTempFilePath fail:', err);
            callback(err);
          }
        }, that);
      }, 300);
    });
  },

  // 保存到相册（每次重新生成海报，临时文件先 saveFile 为本地文件再保存相册，避免 wxfile:// 临时路径失效）
  savePosterToAlbum: function() {
    var that = this;
    if (that.data.posterSaving) return;
    that.setData({ posterSaving: true });
    wx.showLoading({ title: '生成中...' });

    that._drawPoster(function(err, tempPath) {
      if (err || !tempPath) {
        wx.hideLoading();
        that.setData({ posterSaving: false });
        wx.showToast({ title: '生成失败，请重试', icon: 'none' });
        return;
      }
      // 同步更新预览图（若有弹窗）
      that.setData({ posterTempPath: tempPath });

      // 先把临时文件保存为本地持久文件，避免 wxfile:// 临时路径在保存相册时失效
      var fs = wx.getFileSystemManager();
      var savedPath = wx.env.USER_DATA_PATH + '/report_' + Date.now() + '.png';
      fs.saveFile({
        tempFilePath: tempPath,
        filePath: savedPath,
        success: function() {
          wx.hideLoading();
          wx.saveImageToPhotosAlbum({
            filePath: savedPath,
            success: function() {
              that.setData({ posterSaving: false });
              wx.showToast({ title: '已保存到相册', icon: 'success' });
              // 清理本地文件
              fs.unlink({ filePath: savedPath, fail: function() {} });
            },
            fail: function(err) {
              that.setData({ posterSaving: false });
              console.error('saveImageToPhotosAlbum:', err);
              fs.unlink({ filePath: savedPath, fail: function() {} });
              if (err.errMsg && (err.errMsg.indexOf('auth') !== -1 || err.errMsg.indexOf('deny') !== -1)) {
                wx.showModal({
                  title: '需要授权',
                  content: '保存到相册需要"保存到相册"权限',
                  confirmText: '去设置',
                  success: function(r) {
                    if (r.confirm) wx.openSetting();
                  }
                });
              } else {
                wx.showToast({ title: '保存失败', icon: 'none' });
              }
            }
          });
        },
        fail: function(err) {
          console.error('saveFile fail:', err);
          // saveFile 失败则降级用临时文件直接保存
          wx.hideLoading();
          wx.saveImageToPhotosAlbum({
            filePath: tempPath,
            success: function() {
              that.setData({ posterSaving: false });
              wx.showToast({ title: '已保存到相册', icon: 'success' });
            },
            fail: function(err) {
              that.setData({ posterSaving: false });
              console.error('saveImageToPhotosAlbum(fallback):', err);
              wx.showToast({ title: '保存失败', icon: 'none' });
            }
          });
        }
      });
    });
  },

  onShareAppMessage: function() {
    var s = this.data.summary;
    var shareData = {
      title: this.data.trade + '验收报告 - 通过' + s.passed + '项/共' + s.total + '项',
      path: '/pages/checklist/checklist'
    };
    // 若已生成海报图，分享时带上
    if (this.data.posterTempPath) {
      shareData.imageUrl = this.data.posterTempPath;
    }
    return shareData;
  },

  backToProgress: function() {
    wx.switchTab({ url: '/pages/progress/index' });
  },

  goProgress: function() {
    wx.switchTab({ url: '/pages/progress/index' });
  }
});
