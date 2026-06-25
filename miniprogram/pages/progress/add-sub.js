var stagesData = require('../../data/stages.js');

// 预设图标库
var presetIcons = [
  '🔥', '❄️', '🌬️', '🏠', '🚪', '🪟', '🧱', '🪵',
  '🎨', '🖌️', '💡', '🔌', '🚿', '🛁', '🚽', '🪨',
  '🛋️', '🪑', '🖼️', '🌿', '🔧', '🔨', '🛡️', '📋',
  '🔲', '🗄️', '🪚', '🧹', '✨', '📐', '📝', '🔍'
];

Page({
  data: {
    mode: 'add',          // add | edit
    editId: '',           // 编辑模式下的子阶段ID
    type: '',
    stages: [],           // 可选阶段列表
    selectedStageId: '',  // 选中的阶段ID
    name: '',             // 子阶段名称
    selectedIcon: '🔧',   // 选中的图标
    optional: true,       // 是否可选
    presetIcons: presetIcons,
    canSave: false
  },

  onLoad: function(options) {
    var type = wx.getStorageSync('decoration_type') || 'rough';
    // 获取阶段列表（不含自定义子阶段，只取阶段本身）
    var stages = stagesData.getStages(type).map(function(stage) {
      return { id: stage.id, name: stage.name, icon: stage.icon };
    });

    var data = {
      type: type,
      stages: stages,
      selectedStageId: options.stageId || (stages.length > 0 ? stages[0].id : '')
    };

    // 编辑模式：加载已有数据
    if (options.id) {
      var customSub = stagesData.getCustomSubStage(type, options.id);
      if (customSub) {
        data.mode = 'edit';
        data.editId = options.id;
        data.selectedStageId = customSub.parentId;
        data.name = customSub.name;
        data.selectedIcon = customSub.icon;
        data.optional = customSub.optional;
        data.canSave = true;
        wx.setNavigationBarTitle({ title: '编辑子阶段' });
      }
    }

    this.setData(data);
  },

  onUnload: function () {
    this._isUnloaded = true;
  },

  // 选择阶段
  onSelectStage: function(e) {
    this.setData({ selectedStageId: e.currentTarget.dataset.id });
    this._checkCanSave();
  },

  // 输入名称
  onNameInput: function(e) {
    this.setData({ name: e.detail.value });
    this._checkCanSave();
  },

  // 选择图标
  onSelectIcon: function(e) {
    this.setData({ selectedIcon: e.currentTarget.dataset.icon });
  },

  // 切换是否可选
  onToggleOptional: function() {
    this.setData({ optional: !this.data.optional });
  },

  _checkCanSave: function() {
    var canSave = this.data.name.trim().length > 0 && this.data.selectedStageId;
    this.setData({ canSave: canSave });
  },

  // 保存
  onSave: function() {
    if (!this.data.canSave) return;
    var name = this.data.name.trim();
    if (!name) {
      wx.showToast({ title: '请输入名称', icon: 'none' });
      return;
    }

    if (this.data.mode === 'edit') {
      stagesData.updateCustomSubStage(this.data.type, this.data.editId, {
        parentId: this.data.selectedStageId,
        name: name,
        icon: this.data.selectedIcon,
        optional: this.data.optional
      });
      wx.showToast({ title: '已保存', icon: 'success' });
    } else {
      stagesData.addCustomSubStage(
        this.data.type,
        this.data.selectedStageId,
        name,
        this.data.selectedIcon,
        this.data.optional
      );
      wx.showToast({ title: '已添加', icon: 'success' });
    }

    // 推送到云端
    if (typeof getApp().pushAllToCloud === 'function') {
      getApp().pushAllToCloud();
    }

    setTimeout(function() {
      wx.navigateBack();
    }, 800);
  },

  // 删除（仅编辑模式）
  onDelete: function() {
    var that = this;
    wx.showModal({
      title: '删除子阶段',
      content: '确定删除"' + that.data.name + '"？相关进度数据将一并清除。',
      confirmColor: '#EF4444',
      success: function(res) {
        if (res.confirm) {
          stagesData.deleteCustomSubStage(that.data.type, that.data.editId);
          if (typeof getApp().pushAllToCloud === 'function') {
            getApp().pushAllToCloud();
          }
          wx.showToast({ title: '已删除', icon: 'success' });
          setTimeout(function() {
            wx.navigateBack();
          }, 800);
        }
      }
    });
  }
});
