App({
  onLaunch: function () {
    if (!wx.cloud) {
      console.error("请使用 2.2.3 或以上的基础库以使用云能力");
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
      this.globalData.cloudAvailable = false;
      return;
    }

    // 启动时不自动登录
    // 检查本地是否有已登录的账户信息（上次用户点登录后保存的）
    var accountInfo = wx.getStorageSync("accountInfo");
    if (accountInfo && accountInfo.openid && accountInfo.nickName) {
      // 已登录用户：自动恢复登录态，后台拉取云端数据
      this.globalData.openid = accountInfo.openid;
      this.globalData.isAuthed = true;
      this.restoreLogin(accountInfo.openid);
    }
    // 否则：未登录状态，等用户点击登录按钮
  },

  // 已登录用户启动时：用 openid 拉取云端最新数据
  restoreLogin: function (openid) {
    var self = this;
    // 调云函数确认 openid 有效，并拉取云端数据
    self.callCloudFunction("user", {
      type: "getProfile",
      openid: openid
    }).then(function (res) {
      if (res && res.code === 0 && res.data) {
        // 云端有用户数据，同步昵称头像到本地（可能用户在另一台设备改过）
        var cloudProfile = res.data;
        if (cloudProfile.nickName || cloudProfile.avatarUrl) {
          var accountInfo = wx.getStorageSync("accountInfo") || {};
          if (cloudProfile.nickName) accountInfo.nickName = cloudProfile.nickName;
          if (cloudProfile.avatarUrl) accountInfo.avatarUrl = cloudProfile.avatarUrl;
          wx.setStorageSync("accountInfo", accountInfo);
          wx.setStorageSync("userProfile", {
            nickName: accountInfo.nickName,
            avatarUrl: accountInfo.avatarUrl
          });
        }
      }
      self.pullCloudData();
      if (typeof self.loginCallback === "function") {
        self.loginCallback({ openid: openid });
      }
    }).catch(function (err) {
      console.error("恢复登录态失败", err);
      // 即使失败，本地仍有 accountInfo，用户可以继续使用
      self.pullCloudData();
    });
  },

  // 用户点击"登录"按钮后调用：获取微信信息，完成登录
  doLogin: function (profile) {
    var self = this;
    return new Promise(function (resolve, reject) {
      // 第一步：wx.login() 拿 code（换取 openid）
      wx.login({
        success: function (loginRes) {
          if (!loginRes.code) {
            reject({ errMsg: "微信登录失败，请重试" });
            return;
          }

          // 第二步：用 code 调云函数，换 openid
          self.callCloudFunction("user", {
            type: "login",
            code: loginRes.code
          }).then(function (res) {
            if (!res || !res.openid) {
              reject({ errMsg: (res && res.msg) || "登录返回异常" });
              return;
            }

            var openid = res.openid;
            self.globalData.openid = openid;
            self.globalData.isAuthed = true;

            // 第三步：把微信信息（昵称+头像+openid）保存到云端
            return self.callCloudFunction("user", {
              type: "updateProfile",
              openid: openid,
              nickName: profile.nickName || "",
              avatarUrl: profile.avatarUrl || "",
            }).then(function () {
              // 第四步：保存账户信息到本地（openid 作为唯一标识）
              var accountInfo = {
                openid: openid,
                nickName: profile.nickName,
                avatarUrl: profile.avatarUrl || "",
                authedAt: Date.now()
              };
              wx.setStorageSync("accountInfo", accountInfo);
              wx.setStorageSync("openid", openid);
              wx.setStorageSync("userProfile", {
                nickName: profile.nickName,
                avatarUrl: profile.avatarUrl || ""
              });

              // 拉取云端数据（多设备同步的关键）
              self.pullCloudData();

              if (typeof self.loginCallback === "function") {
                self.loginCallback({ openid: openid, isNew: res.isNew });
              }
              resolve({ openid: openid, isNew: res.isNew });
            });
          }).catch(function (err) {
            reject({ errMsg: (err && err.errMsg) || "云函数调用失败" });
          });
        },
        fail: function (err) {
          reject({ errMsg: (err && err.errMsg) || "微信登录失败" });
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
    isAuthed: false, // 是否已通过点击登录按钮完成微信授权
    cloudAvailable: true,
  },
});
