App({
  onLaunch: function () {
    if (!wx.cloud) {
      console.error("请使用 2.2.3 或以上的基础库以使用云能力");
      this.globalData.openid = "local_dev_user";
      this.globalData.isNew = false;
      this.globalData.cloudAvailable = false;
      return;
    }

    try {
      wx.cloud.init({
        env: "cloud1-d0gc2bbth663a7319",
        traceUser: true,
      });
      console.log("云开发初始化成功");
    } catch (e) {
      console.error("云开发初始化失败", e);
      this.globalData.openid = "local_dev_user";
      this.globalData.isNew = false;
      this.globalData.cloudAvailable = false;
      return;
    }

    // 检查本地是否已有登录态
    var cachedOpenid = wx.getStorageSync("openid");
    var cachedProfile = wx.getStorageSync("userProfile");
    if (cachedOpenid && cachedProfile && cachedProfile.nickName) {
      // 已有登录态，后台静默续期 openid
      this.globalData.openid = cachedOpenid;
      this.globalData.isNew = false;
      this.silentLogin();
    } else {
      // 未登录，等用户点击登录按钮
      this.globalData.openid = null;
      this.globalData.isNew = false;
    }
  },

  // 静默登录（用于已登录用户启动时刷新云端数据，不弹任何界面）
  silentLogin: function () {
    var self = this;
    wx.cloud.callFunction({
      name: "user",
      data: { type: "login" },
      success: function (res) {
        if (res.result && res.result.openid) {
          self.globalData.openid = res.result.openid;
          self.globalData.isNew = res.result.isNew;
          self.pullCloudData();
          if (typeof self.loginCallback === "function") {
            self.loginCallback(res.result);
          }
        }
      },
      fail: function (err) {
        console.error("静默登录失败", err);
      },
    });
  },

  // 用户点击"登录"按钮后调用：完成微信授权登录
  doLogin: function (profile) {
    var self = this;
    return new Promise(function (resolve, reject) {
      // 第一步：调用 wx.login() 触发微信授权
      wx.login({
        success: function (loginRes) {
          if (!loginRes.code) {
            reject({ errMsg: "微信授权失败，请重试" });
            return;
          }

          // 第二步：用 code 调云函数，换取 openid + session_key
          self.callCloudFunction("user", {
            type: "login",
            code: loginRes.code
          }).then(function (res) {
            if (res && res.openid) {
              self.globalData.openid = res.openid;
              self.globalData.isNew = res.isNew;
              wx.setStorageSync("openid", res.openid);

              // 第三步：保存账户信息到云端
              if (profile) {
                return self.callCloudFunction("user", {
                  type: "updateProfile",
                  openid: res.openid,
                  nickName: profile.nickName || "",
                  avatarUrl: profile.avatarUrl || "",
                }).then(function () {
                  self.pullCloudData();
                  if (typeof self.loginCallback === "function") {
                    self.loginCallback(res);
                  }
                  resolve(res);
                }).catch(function (err) {
                  // 即使同步资料失败，登录本身已成功
                  console.warn("资料同步失败，但登录已成功", err);
                  self.pullCloudData();
                  resolve(res);
                });
              } else {
                self.pullCloudData();
                if (typeof self.loginCallback === "function") {
                  self.loginCallback(res);
                }
                resolve(res);
              }
            } else {
              reject({ errMsg: (res && res.msg) || "登录返回异常" });
            }
          }).catch(function (err) {
            reject({ errMsg: (err && err.errMsg) || "云函数调用失败" });
          });
        },
        fail: function (err) {
          reject({ errMsg: (err && err.errMsg) || "微信授权失败" });
        }
      });
    });
  },

  // 从云端拉取数据同步到本地（启动时调用）
  pullCloudData: function () {
    var self = this;
    var openid = self.globalData.openid;
    if (!openid || openid === "local_dev_user") return;

    self.callCloudFunction("progress", { action: "getAllData", openid: openid }).then(function (res) {
      if (res && res.code === 200 && res.data) {
        var cloudData = res.data;
        // 云端数据覆盖本地（仅当云端有值时）
        if (cloudData.decorationType !== undefined && cloudData.decorationType !== '') {
          wx.setStorageSync('decoration_type', cloudData.decorationType);
        }
        if (cloudData.currentStageIndex !== undefined) {
          wx.setStorageSync('currentStageIndex', cloudData.currentStageIndex);
        }
        if (cloudData.currentSubIndex !== undefined) {
          wx.setStorageSync('currentSubIndex', cloudData.currentSubIndex);
        }
        if (cloudData.progressStartDate) {
          wx.setStorageSync('progress_start_date', cloudData.progressStartDate);
        }
        if (cloudData.prepCompletedItems) {
          wx.setStorageSync('prep_completed_items', cloudData.prepCompletedItems);
        }
        if (cloudData.completedSubs) {
          var typePrefix = wx.getStorageSync('decoration_type') || 'rough';
          wx.setStorageSync(typePrefix + '_completedSubs', cloudData.completedSubs);
        }
        console.log("云端数据已同步到本地");
      }
    }).catch(function (err) {
      console.log("云端数据拉取失败，使用本地数据", err);
    });
  },

  // 同步进度数据到云端（各页面调用）
  syncProgressToCloud: function () {
    var self = this;
    var openid = self.globalData.openid;
    if (!openid || openid === "local_dev_user") return;

    var data = {
      decorationType: wx.getStorageSync('decoration_type') || '',
      currentStageIndex: wx.getStorageSync('currentStageIndex') || 0,
      currentSubIndex: wx.getStorageSync('currentSubIndex') || 0,
      progressStartDate: wx.getStorageSync('progress_start_date') || '',
      prepCompletedItems: wx.getStorageSync('prep_completed_items') || [],
      completedSubs: wx.getStorageSync((wx.getStorageSync('decoration_type') || 'rough') + '_completedSubs') || []
    };

    self.callCloudFunction("progress", {
      action: "syncAllData",
      openid: openid,
      data: data
    }).then(function (res) {
      console.log("进度数据已同步到云端", res);
    }).catch(function (err) {
      console.log("进度数据同步失败", err);
    });
  },

  callCloudFunction: function (name, data) {
    var self = this;
    return new Promise(function (resolve, reject) {
      if (!wx.cloud || self.globalData.cloudAvailable === false) {
        reject({ errMsg: "云开发不可用" });
        return;
      }
      wx.cloud.callFunction({
        name: name,
        data: data,
        success: function (res) {
          if (res.result) {
            resolve(res.result);
          } else {
            reject({ errMsg: "云函数返回为空" });
          }
        },
        fail: function (err) {
          console.error("云函数调用失败:", name, err);
          reject(err);
        },
      });
    });
  },

  globalData: {
    openid: null,
    isNew: false,
    userInfo: null,
    cloudAvailable: true,
  },
});
