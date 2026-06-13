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
  _loadQRCode: function() {
    var that = this;
    var app = getApp();

    // 先检查本地缓存
    var cachedQR = wx.getStorageSync('wxacode_path');
    if (cachedQR) {
      that.setData({ qrCodePath: cachedQR });
      return;
    }

    // 调用云函数生成小程序码
    app.callCloudFunction('getWXACode', {}).then(function(res) {
      if (res && res.code === 0 && res.fileID) {
        // 云存储 fileID 需要先下载到本地临时路径（wx.getImageInfo 不支持 cloud 协议）
        wx.cloud.downloadFile({
          fileID: res.fileID,
          success: function(downloadRes) {
            var localPath = downloadRes.tempFilePath;
            wx.setStorageSync('wxacode_path', localPath);
            that.setData({ qrCodePath: localPath });
          },
          fail: function(err) {
            console.log('小程序码下载失败', err);
          }
        });
      }
    }).catch(function(err) {
      console.log('小程序码加载失败', err);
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

  // 分享验收报告（生成海报）
  shareReport: function() {
    var that = this;
    if (that.data.posterGenerating) return;
    that.setData({ posterGenerating: true, showPosterModal: true, posterTempPath: '' });

    // 弹框 wx:if 挂载完成后再绘制 canvas（等下一帧）
    setTimeout(function() {
      var width = 280;
      var height = 500;
      var ctx = wx.createCanvasContext('posterCanvas', that);

      // 背景
      ctx.setFillStyle('#FFFFFF');
      ctx.fillRect(0, 0, width, height);

      // 顶部色条
      ctx.setFillStyle('#FF6B35');
      ctx.fillRect(0, 0, width, 5);

      // 标题
      ctx.setFillStyle('#1a1a1a');
      ctx.setFontSize(16);
      ctx.setTextAlign('center');
      ctx.fillText(that.data.trade + '验收报告', width / 2, 32);

      // 日期和模式
      ctx.setFillStyle('#999999');
      ctx.setFontSize(11);
      ctx.fillText(that.data.reportDate + '  ·  ' + that.data.checkModeText, width / 2, 50);

      // 分隔线
      ctx.setStrokeStyle('#f0f0f0');
      ctx.setLineWidth(1);
      ctx.beginPath();
      ctx.moveTo(18, 64);
      ctx.lineTo(width - 18, 64);
      ctx.stroke();

      // 验收结果
      var s = that.data.summary;
      var y = 82;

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
      ctx.fillText('不确定 ' + s.uncertain + ' 项', 200, y);

      // 通过率
      y += 26;
      ctx.setFillStyle('#1a1a1a');
      ctx.setFontSize(12);
      ctx.fillText('通过率 ' + s.passRate + '%', 18, y);

      // 通过率进度条
      y += 12;
      var barWidth = width - 36;
      ctx.setFillStyle('#f0f0f0');
      ctx.fillRect(18, y, barWidth, 6);
      ctx.setFillStyle('#00B894');
      ctx.fillRect(18, y, barWidth * s.passRate / 100, 6);

      // 问题项详情
      var problemItems = that.data.problemItems || [];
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

        y += 5;
        ctx.setStrokeStyle('#f5f5f5');
        ctx.setLineWidth(1);
        ctx.beginPath();
        ctx.moveTo(18, y);
        ctx.lineTo(width - 18, y);
        ctx.stroke();

        // 列表（最多显示 5 个）
        var maxShow = 5;
        var showItems = problemItems.slice(0, maxShow);
        y += 16;
        ctx.setFontSize(11);
        for (var i = 0; i < showItems.length; i++) {
          var item = showItems[i];
          // 序号圆点
          ctx.setFillStyle('#D63031');
          ctx.beginPath();
          ctx.arc(26, y - 4, 6, 0, 2 * Math.PI);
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
          var maxNameWidth = width - 50;
          while (ctx.measureText(name).width > maxNameWidth && name.length > 1) {
            name = name.substring(0, name.length - 1);
          }
          if (name !== (item.name || '')) {
            name = name.substring(0, name.length - 1) + '…';
          }
          ctx.fillText(name, 38, y);

          y += 18;
        }
        // 超过限制提示
        if (problemItems.length > maxShow) {
          ctx.setFillStyle('#999999');
          ctx.setFontSize(10);
          ctx.setTextAlign('left');
          ctx.fillText('…等共 ' + problemItems.length + ' 项', 18, y);
          y += 14;
        }
      }

      // 小程序码区域
      y += 24;
      var qrSize = 55;
      var qrX = (width - qrSize) / 2;

      if (that.data.qrCodePath) {
        ctx.drawImage(that.data.qrCodePath, qrX, y, qrSize, qrSize);
      } else {
        ctx.setFillStyle('#f5f5f5');
        ctx.fillRect(qrX, y, qrSize, qrSize);
        ctx.setFillStyle('#cccccc');
        ctx.setFontSize(10);
        ctx.setTextAlign('center');
        ctx.fillText('小程序码', qrX + qrSize / 2, y + qrSize / 2 + 4);
      }

      // 扫码提示
      ctx.setFillStyle('#666666');
      ctx.setFontSize(10);
      ctx.fillText('扫码查看详细验收结果', width / 2, y + qrSize + 14);

      // 底部品牌
      ctx.setFillStyle('#cccccc');
      ctx.setFontSize(10);
      ctx.fillText('装明白 —— 你的装修陪伴者', width / 2, height - 18);

      // 绘制完成后截图
      ctx.draw(false, function() {
        setTimeout(function() {
          wx.canvasToTempFilePath({
            canvasId: 'posterCanvas',
            x: 0,
            y: 0,
            width: width,
            height: height,
            destWidth: width * 2,
            destHeight: height * 2,
            success: function(res) {
              that.setData({
                posterGenerating: false,
                posterTempPath: res.tempFilePath
              });
            },
            fail: function(err) {
              console.error('canvasToTempFilePath fail:', err);
              that.setData({ posterGenerating: false });
              wx.showToast({ title: '海报生成失败', icon: 'none' });
            }
          }, that);
        }, 300);
      });
    }, 100);
  },

  // 关闭海报弹窗
  closePosterModal: function() {
    this.setData({ showPosterModal: false });
  },

  // 保存海报到相册
  savePosterToAlbum: function() {
    var that = this;
    wx.showLoading({ title: '保存中...' });
    
    wx.saveImageToPhotosAlbum({
      filePath: that.data.posterTempPath,
      success: function() {
        wx.hideLoading();
        wx.showToast({ title: '已保存到相册', icon: 'success' });
        that.setData({ showPosterModal: false });
      },
      fail: function(err) {
        wx.hideLoading();
        if (err.errMsg.indexOf('auth deny') !== -1 || err.errMsg.indexOf('authorize') !== -1) {
          // 用户拒绝授权，引导开启
          wx.showModal({
            title: '提示',
            content: '需要您授权保存到相册的权限',
            confirmText: '去设置',
            success: function(res) {
              if (res.confirm) {
                wx.openSetting();
              }
            }
          });
        } else {
          wx.showToast({ title: '保存失败', icon: 'none' });
        }
      }
    });
  },

  // 分享海报给好友
  sharePosterToFriend: function() {
    var that = this;
    // 先上传到云存储获取临时链接
    wx.showLoading({ title: '准备分享...' });
    
    wx.cloud.uploadFile({
      cloudPath: 'posters/report_' + Date.now() + '.png',
      filePath: that.data.posterTempPath,
      success: function(res) {
        wx.hideLoading();
        // 获取临时链接
        wx.cloud.getTempFileURL({
          fileList: [res.fileID],
          success: function(urlRes) {
            if (urlRes.fileList && urlRes.fileList.length > 0) {
              var url = urlRes.fileList[0].tempFileURL;
              // 使用微信分享图片功能
              wx.showModal({
                title: '分享给好友',
                content: '海报已生成，您可以长按图片保存或分享给好友',
                showCancel: false,
                confirmText: '知道了'
              });
              // 预览图片，用户可以长按保存
              wx.previewImage({
                urls: [url]
              });
              that.setData({ showPosterModal: false });
            }
          },
          fail: function() {
            wx.hideLoading();
            // 降级：直接预览本地图片
            wx.previewImage({
              urls: [that.data.posterTempPath]
            });
            that.setData({ showPosterModal: false });
          }
        });
      },
      fail: function() {
        wx.hideLoading();
        // 降级：直接预览本地图片
        wx.previewImage({
          urls: [that.data.posterTempPath]
        });
        that.setData({ showPosterModal: false });
      }
    });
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
