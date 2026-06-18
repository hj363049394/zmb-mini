App({
  onLaunch: function () {
    if (!wx.cloud) {
      console.error("请使用 2.2.3 或以上的基础库以使用云能力");
      this.globalData.openid = "local_dev_user";
      this.globalData.cloudAvailable = false;
      this.globalData.isAuthed = false; // 是否已微信授权（拿到昵称头像）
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
      this.globalData.cloudAvailable = false;
      this.globalData.isAuthed = false;
      return;
    }

    // 启动时静默登录：调用 wx.login 拿 code，云函数换 openid
    // 注意：wx.login 不需要用户同意（不弹窗）
    this.silentLogin();
  },

  // 静默登录：启动时自动调用，不弹任何界面
  silentLogin: function () {
    var self = this;

    wx.login({
      success: function (loginRes) {
        if (!loginRes.code) {
          console.error("wx.login 失败，没有 code");
          return;
        }
        // 用 code 调云函数，换 openid
        self.callCloudFunction("user", {
          type: "login",
          code: loginRes.code
        }).then(function (res) {
          if (res && res.openid) {
            self.globalData.openid = res.openid;
            self.globalData.isNew = res.isNew;
            // 保存到本地（仅作占位，用户点登录后会被真实微信信息覆盖）
            wx.setStorageSync("openid", res.openid);

            // 如果本地已有微信授权信息，自动同步到云端
            var accountInfo = wx.getStorageSync("accountInfo");
            if (accountInfo && accountInfo.nickName) {
              self.globalData.isAuthed = true;
              // 把已存在的微信信息同步到云端
              self.callCloudFunction("user", {
                type: "updateProfile",
                openid: res.openid,
                nickName: accountInfo.nickName || "",
                avatarUrl: accountInfo.avatarUrl || "",
              }).catch(function () {});
            }

            self.pullCloudData();
            if (typeof self.loginCallback === "function") {
              self.loginCallback(res);
            }
          }
        }).catch(function (err) {
          console.error("静默登录失败", err);
        });
      },
      fail: function (err) {
        console.error("wx.login 失败", err);
      }
    });
  },

  // 用户点击"登录"按钮后调用：完成微信授权登录
  // 必须在用户已选好头像、昵称后才能调用
  doLogin: function (profile) {
    var self = this;
    return new Promise(function (resolve, reject) {
      // 第一步：调用 wx.login() 拿 code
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
            if (res && res.openid) {
              var openid = res.openid;
              self.globalData.openid = openid;
              self.globalData.isNew = res.isNew;
              self.globalData.isAuthed = true;
              wx.setStorageSync("openid", openid);

              // 第三步：把用户授权的微信信息（昵称+头像）保存到云端
              if (profile && profile.nickName) {
                return self.callCloudFunction("user", {
                  type: "updateProfile",
                  openid: openid,
                  nickName: profile.nickName,
                  avatarUrl: profile.avatarUrl || "",
                }).then(function () {
                  // 第四步：用微信真实信息覆盖本地（替换静默登录的占位数据）
                  var accountInfo = {
                    openid: openid,
                    nickName: profile.nickName,
                    avatarUrl: profile.avatarUrl || "",
                    authedAt: Date.now()
                  };
                  wx.setStorageSync("accountInfo", accountInfo);
                  wx.setStorageSync("userProfile", {
                    nickName: profile.nickName,
                    avatarUrl: profile.avatarUrl || ""
                  });

                  self.pullCloudData();
                  if (typeof self.loginCallback === "function") {
                    self.loginCallback(res);
                  }
                  resolve({ openid: openid, isNew: res.isNew });
                });
              } else {
                // 没有提供 profile，只更新 openid
                wx.setStorageSync("openid", openid);
                self.pullCloudData();
                if (typeof self.loginCallback === "function") {
                  self.loginCallback(res);
                }
                resolve({ openid: openid, isNew: res.isNew });
              }
            } else {
              reject({ errMsg: (res && res.msg) || "登录返回异常" });
            }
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
    isNew: false,
    isAuthed: false, // 是否已通过点击登录按钮完成微信授权（拿到昵称头像）
    userInfo: null,
    cloudAvailable: true,
  },
});
