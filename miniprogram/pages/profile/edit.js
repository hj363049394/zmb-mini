Page({
  data: {
    cities: ["杭州", "上海", "北京", "深圳", "广州", "成都", "武汉", "南京", "苏州", "其他"],
    cityIndex: 0,
    area: "",
    houseAges: ["新房", "5年内", "10年内", "老房"],
    selectedHouseAge: "",
    tiers: ["简装", "精装", "豪装"],
    selectedTier: "",
  },

  onLoad: function () {
    this.loadLocalProfile();
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  loadLocalProfile: function () {
    var cached = wx.getStorageSync("userProfile");
    if (cached) {
      var cityIndex = this.data.cities.indexOf(cached.city || "杭州");
      this.setData({
        cityIndex: cityIndex >= 0 ? cityIndex : 0,
        area: cached.area || "",
        selectedHouseAge: cached.house_age || "",
        selectedTier: cached.tier || "",
      });
    }
  },

  onCityChange: function (e) {
    this.setData({ cityIndex: Number(e.detail.value) });
  },

  onAreaInput: function (e) {
    this.setData({ area: e.detail.value });
  },

  onHouseAgeTap: function (e) {
    this.setData({ selectedHouseAge: e.currentTarget.dataset.value });
  },

  onTierTap: function (e) {
    this.setData({ selectedTier: e.currentTarget.dataset.value });
  },

  onSave: function () {
    var that = this;
    var data = this.data;
    if (!data.area || Number(data.area) <= 0) {
      wx.showToast({ title: "请输入房屋面积", icon: "none" });
      return;
    }
    if (!data.selectedHouseAge) {
      wx.showToast({ title: "请选择房龄", icon: "none" });
      return;
    }
    if (!data.selectedTier) {
      wx.showToast({ title: "请选择装修档次", icon: "none" });
      return;
    }

    var profileData = {
      city: data.cities[data.cityIndex],
      area: Number(data.area),
      house_age: data.selectedHouseAge,
      tier: data.selectedTier,
    };
    wx.setStorageSync("userProfile", profileData);

    var app = getApp();
    var openid = app.globalData.openid;

    if (openid && app.globalData.cloudAvailable !== false) {
      app.callCloudFunction("user", {
        type: "updateProfile",
        openid: openid,
        city: profileData.city,
        area: profileData.area,
        house_age: profileData.house_age,
        tier: profileData.tier,
      }).then(function (res) {
        if (that._isUnloaded) return;
        if (res.code === 0) {
          wx.showToast({ title: "保存成功", icon: "success" });
          setTimeout(function () { wx.navigateBack(); }, 1500);
        }
      }).catch(function () {
        if (that._isUnloaded) return;
        wx.showToast({ title: "已保存到本地", icon: "none" });
        setTimeout(function () { wx.navigateBack(); }, 1500);
      });
    } else {
      wx.showToast({ title: "保存成功", icon: "success" });
      setTimeout(function () { wx.navigateBack(); }, 1500);
    }
  },
});
