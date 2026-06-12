var checklistData = require('../../data/checklist.js');

Page({
  data: {
    item: {}
  },

  onLoad: function(options) {
    var id = options.id;
    var trade = options.trade;
    if (id && trade && checklistData[trade]) {
      var items = checklistData[trade].items;
      for (var i = 0; i < items.length; i++) {
        if (items[i].id === id) {
          this.setData({
            item: {
              id: items[i].id,
              title: items[i].name,
              priority: items[i].priority,
              common_problem: items[i].common_problem,
              inspect_method: items[i].inspect_method,
              why_core: items[i].why_core
            }
          });
          break;
        }
      }
    }
  }
});
