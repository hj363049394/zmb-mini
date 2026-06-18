App({
  onLaunch: function () {
    if (!wx.cloud) {
      console.error("请使用 2.2.3 或以上的基础库以使用云能力");
      this.globalData.openid = "local_dev_user";
      this.globalData.isNew = true;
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
      this.globalData.isNew = true;
      this.globalData.cloudAvailable = false;
      return;
    }

    this.login();
  },

  login: function () {
    var self = this;
    console.log("开始登录流程...");

    var loginTimeout = setTimeout(function () {
      if (!self.globalData.openid) {
        console.warn("云函数登录超时(8s)，使用本地模式");
        self.globalData.openid = "local_dev_user";
        self.globalData.isNew = true;
        self.globalData.cloudAvailable = false;
        if (typeof self.loginCallback === "function") {
          self.loginCallback({ openid: "local_dev_user", isNew: true });
        }
      }
    }, 8000);

    console.log("调用云函数 user...");
    wx.cloud.callFunction({
      name: "user",
      data: { type: "login" },
      success: function (res) {
        clearTimeout(loginTimeout);
        console.log("云函数登录结果:", JSON.stringify(res.result));
        if (res.result && res.result.openid) {
          self.globalData.openid = res.result.openid;
          self.globalData.isNew = res.result.isNew;
          console.log("登录成功，openid:", res.result.openid);
          // 登录成功后，从云端拉取数据同步到本地
          self.pullCloudData();
          if (typeof self.loginCallback === "function") {
            self.loginCallback(res.result);
          }
        } else {
          console.error("登录返回异常:", res.result);
          self.globalData.openid = "local_dev_user";
          self.globalData.isNew = true;
          self.globalData.cloudAvailable = false;
          if (typeof self.loginCallback === "function") {
            self.loginCallback({ openid: "local_dev_user", isNew: true });
          }
        }
      },
      fail: function (err) {
        clearTimeout(loginTimeout);
        console.error("云函数登录失败，使用本地模式", err);
        self.globalData.openid = "local_dev_user";
        self.globalData.isNew = true;
        self.globalData.cloudAvailable = false;
        if (typeof self.loginCallback === "function") {
          self.loginCallback({ openid: "local_dev_user", isNew: true });
        }
      },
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
