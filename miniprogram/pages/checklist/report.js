Page({
  data: {
    trade: '',
    reportDate: '',
    checkMode: '',
    checkModeText: '',
    summary: { passed: 0, problem: 0, uncertain: 0, total: 0, passRate: 0 },
    problemItems: [],
    hasProblem: false,
    allPassed: false,
    aiAnalysis: null,
    aiAvailable: false,
    posterGenerating: false,
    showPosterModal: false,
    posterTempPath: '',
    qrCodePath: '',
    loading: false
  },

  onLoad: function(options) {
    var that = this;
    var trade = options.trade || '';

    // 场景1：从验收清单跳转，使用本地最新报告数据
    var reportData = wx.getStorageSync('latest_report');
    if (reportData) {
      that._renderReport(reportData);
      // 持久化到工种专属缓存（不清除 latest_report，供后续回看）
      if (reportData.trade) {
        wx.setStorageSync('checklist_report_' + reportData.trade, reportData);
      }
      that._loadQRCode();
      return;
    }

    // 场景2：查看历史报告，通过 trade 参数加载
    if (trade) {
      // 先查本地工种专属缓存
      var cachedReport = wx.getStorageSync('checklist_report_' + trade);
      if (cachedReport) {
        that._renderReport(cachedReport);
        that._loadQRCode();
        return;
      }
      // 本地无缓存，从云端加载
      that._loadReportFromCloud(trade);
      return;
    }

    // 场景3：无数据
    wx.showToast({ title: '无验收报告数据', icon: 'none' });
    setTimeout(function() {
      wx.switchTab({ url: '/pages/progress/index' });
    }, 1500);
  },

  // 从云端加载历史报告
  _loadReportFromCloud: function(trade) {
    var that = this;
    that.setData({ loading: true });
    wx.showLoading({ title: '加载报告中...' });

    var app = getApp();
    app.callCloudFunction('checklist', {
      type: 'getReport',
      trade: trade
    }).then(function(res) {
      wx.hideLoading();
      that.setData({ loading: false });

      if (res && res.code === 0 && res.data) {
        var cloudData = res.data;
        // 将云端数据转换为报告页所需的格式
        var reportData = {
          trade: cloudData.trade,
          check_mode: cloudData.check_mode,
          report_date: cloudData.report_date,
          summary: cloudData.summary || {},
          items: [],
          results: {},
          problemPhotos: {},
          problemRemarks: {},
          ai_analysis: cloudData.ai_analysis || null
        };

        // 从 problem_items 还原数据
        var problemItems = cloudData.problem_items || [];
        for (var i = 0; i < problemItems.length; i++) {
          var pi = problemItems[i];
          reportData.items.push({ id: pi.item_id, name: pi.name });
          reportData.results[pi.item_id] = 'problem';
          if (pi.note) reportData.problemRemarks[pi.item_id] = pi.note;
          if (pi.photos) reportData.problemPhotos[pi.item_id] = pi.photos;
        }

        // 缓存到本地
        wx.setStorageSync('checklist_report_' + trade, reportData);
        that._renderReport(reportData);
        that._loadQRCode();
      } else {
        wx.showToast({ title: '暂无验收报告', icon: 'none' });
        setTimeout(function() {
          wx.navigateBack();
        }, 1500);
      }
    }).catch(function(err) {
      wx.hideLoading();
      that.setData({ loading: false });
      console.log('云端加载报告失败', err);
      wx.showToast({ title: '加载失败', icon: 'none' });
      setTimeout(function() {
        wx.navigateBack();
      }, 1500);
    });
  },

  // 渲染报告数据到页面
  _renderReport: function(reportData) {
    var modeText = reportData.check_mode === 'quick' ? '快速验收' : '详细验收';
    var total = reportData.summary.passed + reportData.summary.problem + reportData.summary.uncertain;
    var passRate = total > 0 ? Math.round((reportData.summary.passed / total) * 1000) / 10 : 0;

    // 构建问题项列表
    var problemItems = [];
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
      hasProblem: problemItems.length > 0,
      allPassed: problemItems.length === 0 && reportData.summary.problem === 0,
      aiAnalysis: reportData.ai_analysis || null,
      aiAvailable: !!reportData.ai_analysis
    });
  },

  // 加载小程序码
  _loadQRCode: function(retryCount) {
    var that = this;
    var app = getApp();
    retryCount = retryCount || 0;

    // 清理旧的临时路径缓存（重启后会失效）
    var oldCache = wx.getStorageSync('wxacode_path');
    if (oldCache) {
      wx.removeStorageSync('wxacode_path');
    }

    // 优先用缓存的 https URL（2小时内有效，不会失效）
    var cachedQR = wx.getStorageSync('wxacode_url');
    if (cachedQR && cachedQR.indexOf('http') === 0) {
      that.setData({ qrCodePath: cachedQR });
      return;
    }

    // 调用云函数生成小程序码
    app.callCloudFunction('getWXACode', {}).then(function(res) {
      if (res && res.code === 0 && res.fileID) {
        // 优先用 getTempFileURL 拿 https URL（image 元素可直接显示）
        wx.cloud.getTempFileURL({
          fileList: [res.fileID],
          success: function(urlRes) {
            if (urlRes.fileList && urlRes.fileList.length > 0) {
              var url = urlRes.fileList[0].tempFileURL;
              wx.setStorageSync('wxacode_url', url);
              that.setData({ qrCodePath: url });
            }
          },
          fail: function(err) {
            console.error('getTempFileURL 失败，降级 downloadFile', err);
            // 降级：downloadFile 到本地临时路径
            wx.cloud.downloadFile({
              fileID: res.fileID,
              success: function(downloadRes) {
                that.setData({ qrCodePath: downloadRes.tempFilePath });
              },
              fail: function(err2) {
                console.error('downloadFile 也失败', err2);
              }
            });
          }
        });
      } else {
        console.error('getWXACode 返回异常', res);
        if (retryCount < 2) {
          setTimeout(function() { that._loadQRCode(retryCount + 1); }, 1000);
        }
      }
    }).catch(function(err) {
      console.error('getWXACode 调用失败', err);
      if (retryCount < 2) {
        setTimeout(function() { that._loadQRCode(retryCount + 1); }, 1000);
      }
    });
  },

  _formatDate: function(date) {
    var y = date.getFullYear();
    var m = date.getMonth() + 1;
    var d = date.getDate();
    return y + '-' + (m < 10 ? '0' + m : m) + '-' + (d < 10 ? '0' + d : d);
  },

  // 展开/收起问题项详情
  toggleProblemItem: function(e) {
    var id = e.currentTarget.dataset.id;
    var problemItems = this.data.problemItems;
    for (var i = 0; i < problemItems.length; i++) {
      if (problemItems[i].id === id) {
        problemItems[i].expanded = !problemItems[i].expanded;
        break;
      }
    }
    this.setData({ problemItems: problemItems });
  },

  // 预览问题照片
  previewProblemPhoto: function(e) {
    var src = e.currentTarget.dataset.src;
    var urls = e.currentTarget.dataset.urls;
    wx.previewImage({
      current: src,
      urls: urls
    });
  },

  // 分享验收报告（打开海报弹窗）
  shareReport: function() {
    var that = this;
    if (that.data.showPosterModal) return;
    that.setData({ showPosterModal: true });
  },

  // 关闭海报弹窗
  closePosterModal: function() {
    this.setData({ showPosterModal: false });
  },

  // 长按小程序码可预览大图
  previewPosterImage: function() {
    var that = this;
    if (!that.data.qrCodePath) return;
    wx.previewImage({ urls: [that.data.qrCodePath] });
  },

  // 保存海报到相册（小程序码图片）
  savePosterToAlbum: function() {
    var that = this;
    var imgPath = that.data.qrCodePath;
    if (!imgPath) {
      wx.showToast({ title: '小程序码加载中', icon: 'none' });
      return;
    }

    // 先申请相册权限
    wx.authorize({
      scope: 'scope.writePhotosAlbum',
      success: function() {
        // 如果是 https URL，先下载到本地临时路径（saveImage 不支持网络图）
        if (imgPath.indexOf('http') === 0) {
          wx.showLoading({ title: '下载中...' });
          wx.downloadFile({
            url: imgPath,
            success: function(res) {
              wx.hideLoading();
              that._doSaveImage(res.tempFilePath);
            },
            fail: function() {
              wx.hideLoading();
              wx.showToast({ title: '下载失败', icon: 'none' });
            }
          });
        } else {
          that._doSaveImage(imgPath);
        }
      },
      fail: function() {
        wx.showModal({
          title: '需要您的授权',
          content: '保存图片到相册需要您授权"保存到相册"权限',
          confirmText: '去设置',
          success: function(res) {
            if (res.confirm) {
              wx.openSetting();
            }
          }
        });
      }
    });
  },

  // 实际执行保存
  _doSaveImage: function(filePath) {
    wx.showLoading({ title: '保存中...' });
    wx.saveImageToPhotosAlbum({
      filePath: filePath,
      success: function() {
        wx.hideLoading();
        wx.showToast({ title: '已保存到相册', icon: 'success' });
      },
      fail: function(err) {
        wx.hideLoading();
        console.error('saveImageToPhotosAlbum fail:', err);
        wx.showToast({ title: '保存失败', icon: 'none' });
      }
    });
  },

  // 分享海报给好友（预览图片让用户长按分享）
  sharePosterToFriend: function() {
    var that = this;
    var imgPath = that.data.qrCodePath;
    if (!imgPath) {
      wx.showToast({ title: '小程序码加载中', icon: 'none' });
      return;
    }
    wx.previewImage({ urls: [imgPath] });
  },

  onShareAppMessage: function() {
    var s = this.data.summary;
    return {
      title: this.data.trade + '验收报告 - 通过' + s.passed + '项/共' + s.total + '项',
      path: '/pages/checklist/checklist'
    };
  },

  // 返回进度页
  backToProgress: function() {
    wx.switchTab({ url: '/pages/progress/index' });
  }
});
