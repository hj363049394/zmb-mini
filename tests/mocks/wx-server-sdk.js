// wx-server-sdk mock（仅用于单元测试）
var mockCloud = {
  init: function () {},
  DYNAMIC_CURRENT_ENV: 'dynamic-current-env',
  getWXContext: function () { return { OPENID: 'test_openid' }; },
  database: function () {
    return {
      collection: function () {
        return {
          where: function () { return this; },
          orderBy: function () { return this; },
          limit: function () { return this; },
          get: function () { return Promise.resolve({ data: [] }); },
          add: function () { return Promise.resolve({ _id: 'mock_id' }); }
        };
      }
    };
  }
};
module.exports = mockCloud;
module.exports.default = mockCloud;
