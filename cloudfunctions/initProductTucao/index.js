// 云函数：initProductTucao
// 初始化产品吐槽所需的云数据库集合

const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()

// 需要创建的集合列表
const COLLECTIONS = ['product_tucao', 'announcements', 'config']

exports.main = async (event, context) => {
  const results = []

  for (const colName of COLLECTIONS) {
    try {
      // 尝试查询集合，如果不存在会抛错
      await db.collection(colName).limit(1).get()
      results.push({ collection: colName, status: 'exists' })
    } catch (err) {
      if (err.errCode === -502005) {
        // 集合不存在，创建它
        try {
          await db.createCollection(colName)
          results.push({ collection: colName, status: 'created' })
        } catch (createErr) {
          results.push({ collection: colName, status: 'create_failed', error: createErr.message })
        }
      } else {
        results.push({ collection: colName, status: 'error', error: err.message })
      }
    }
  }

  // 初始化管理员配置记录（如果config集合刚创建）
  try {
    const configRes = await db.collection('config').doc('admin_config').get()
    results.push({ item: 'admin_config', status: 'exists' })
  } catch (err) {
    if (err.errCode === -502005 || err.errCode === -1) {
      // 记录不存在，创建初始管理员配置
      try {
        await db.collection('config').add({
          data: {
            _id: 'admin_config',
            adminOpenids: [],
            updatedAt: Date.now()
          }
        })
        results.push({ item: 'admin_config', status: 'created' })
      } catch (addErr) {
        results.push({ item: 'admin_config', status: 'create_failed', error: addErr.message })
      }
    } else {
      results.push({ item: 'admin_config', status: 'error', error: err.message })
    }
  }

  return {
    code: 0,
    msg: '初始化完成',
    results: results
  }
}
