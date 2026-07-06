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

  // 打开海报预览弹窗
  shareReport: function() {
    this.setData({ showPosterModal: true });
  },

  closePosterModal: function() {
    this.setData({ showPosterModal: false });
  },

  // 分享给好友：关闭弹窗，引导用户通过右上角菜单转发
  sharePosterToFriend: function() {
    this.setData({ showPosterModal: false });
    wx.showToast({ title: '请点击右上角 ··· 转发', icon: 'none' });
  },

  // 在 canvas 上绘制海报（固定 500px 高度，问题/不确定项最多展示 8 项）
  _drawPoster: function(callback) {
    var that = this;
    var ctx = wx.createCanvasContext('posterCanvas', that);
    var width = 280;
    var height = 500;
    var problemItems = that.data.problemItems || [];
    var uncertainItems = that.data.uncertainItems || [];
    var maxShow = 8;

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

    // 问题项详情（最多展示 maxShow 项，超出截断）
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
      var showProblemCount = Math.min(problemItems.length, maxShow);
      for (var i = 0; i < showProblemCount; i++) {
        var item = problemItems[i];
        ctx.setFillStyle('#D63031');
        ctx.beginPath();
        ctx.arc(26, y - 3, 6, 0, 2 * Math.PI);
        ctx.fill();
        ctx.setFillStyle('#ffffff');
        ctx.setFontSize(9);
        ctx.setTextAlign('center');
        ctx.fillText(String(i + 1), 26, y - 1);

        var name = item.name || '';
        ctx.setFillStyle('#1a1a1a');
        ctx.setFontSize(11);
        ctx.setTextAlign('left');
        if (name.length > 16) name = name.substring(0, 15) + '\u2026';
        ctx.fillText(name, 38, y);
        y += 18;
      }
      if (problemItems.length > maxShow) {
        ctx.setFillStyle('#999');
        ctx.setFontSize(10);
        ctx.setTextAlign('center');
        ctx.fillText('还有 ' + (problemItems.length - maxShow) + ' 项未显示', width / 2, y);
        y += 16;
      }
    }

    // 不确定项详情（最多展示 maxShow 项，超出截断）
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
      var showUncertainCount = Math.min(uncertainItems.length, maxShow);
      for (var k = 0; k < showUncertainCount; k++) {
        var itemU = uncertainItems[k];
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
      if (uncertainItems.length > maxShow) {
        ctx.setFillStyle('#999');
        ctx.setFontSize(10);
        ctx.setTextAlign('center');
        ctx.fillText('还有 ' + (uncertainItems.length - maxShow) + ' 项未显示', width / 2, y);
        y += 16;
      }
    }

    // 底部分隔线
    y += 24;
    ctx.setStrokeStyle('#f0f0f0');
    ctx.setLineWidth(1);
    ctx.beginPath();
    ctx.moveTo(18, y);
    ctx.lineTo(width - 18, y);
    ctx.stroke();

    y += 16;
    var qrSize = 50;
    var qrX = (width - qrSize) / 2;

    // 使用 wx.getImageInfo 加载小程序码图片，再 drawImage
    wx.getImageInfo({
      src: '/images/zmb.png',
      success: function(res) {
        ctx.drawImage(res.path, qrX, y, qrSize, qrSize);
        that._finishPoster(ctx, width, height, y, qrSize, callback);
      },
      fail: function(err) {
        console.error('getImageInfo fail:', err);
        that._finishPoster(ctx, width, height, y, qrSize, callback);
      }
    });
  },

  // 完成海报绘制并截图
  _finishPoster: function(ctx, width, height, y, qrSize, callback) {
    var that = this;
    ctx.setFillStyle('#666666');
    ctx.setFontSize(10);
    ctx.setTextAlign('center');
    ctx.fillText('扫码查看完整验收详情及问题照片', width / 2, y + qrSize + 14);

    var brandY = height - 18;
    ctx.setFillStyle('#cccccc');
    ctx.setFontSize(10);
    ctx.fillText('装明白 \u2014\u2014 你的装修陪伴者', width / 2, brandY);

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

  // 保存到相册（生成海报 → 保存相册）
  savePosterToAlbum: function() {
    var that = this;
    if (that.data.posterSaving) return;
    that.setData({ posterSaving: true });
    wx.showLoading({ title: '生成中...' });

    that._drawPoster(function(err, tempPath) {
      if (that._isUnloaded) return;
      wx.hideLoading();
      that.setData({ posterSaving: false });
      if (err || !tempPath) {
        wx.showToast({ title: '生成失败，请重试', icon: 'none' });
        return;
      }
      that.setData({ posterTempPath: tempPath });
      wx.saveImageToPhotosAlbum({
        filePath: tempPath,
        success: function() {
          wx.showToast({ title: '已保存到相册', icon: 'success' });
        },
        fail: function(err) {
          console.error('saveImageToPhotosAlbum:', err);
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
    });
  },

  onShareAppMessage: function() {
    var s = this.data.summary;
    return {
      title: this.data.trade + '验收报告 - 通过' + s.passed + '项/共' + s.total + '项',
      path: '/pages/checklist/checklist'
    };
  },

  backToProgress: function() {
    wx.switchTab({ url: '/pages/progress/index' });
  },

  goProgress: function() {
    wx.switchTab({ url: '/pages/progress/index' });
  },

  // 分享到朋友圈
  onShareTimeline: function() {
    var s = this.data.summary;
    return {
      title: this.data.trade + '验收报告 - 通过' + s.passed + '项/共' + s.total + '项',
      query: ''
    };
  }
});
