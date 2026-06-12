import { useState } from 'react'
import { ChevronRight, Info, Zap } from 'lucide-react'

type CheckMode = 'quick' | 'detailed'
type PriorityFilter = 'all' | 'core' | 'important' | 'optional'

interface InspectionItem {
  id: string
  category: string
  name: string
  priority: 'core' | 'important' | 'optional'
  standard: string
  whyImportant: string
}

const inspectionItems: InspectionItem[] = [
  // 水管验收
  {
    id: 'water_01',
    category: '水管验收',
    name: '打压测试0.8MPa持压30分钟',
    priority: 'core',
    standard: '压力降≤0.05MPa为合格',
    whyImportant: '不做打压测试，入住后漏水损失巨大',
  },
  {
    id: 'water_02',
    category: '水管验收',
    name: '冷热水管间距≥15cm',
    priority: 'core',
    standard: '使用卷尺测量，间距不得小于15cm',
    whyImportant: '间距过小会影响水温，浪费水资源',
  },
  {
    id: 'water_03',
    category: '水管验收',
    name: '水管走顶布局',
    priority: 'important',
    standard: '水管应从天花板走线，便于检修',
    whyImportant: '走顶便于发现漏水和后期维修',
  },
  {
    id: 'water_04',
    category: '水管验收',
    name: '热水管保温处理',
    priority: 'optional',
    standard: '热水管应包裹保温棉',
    whyImportant: '保温处理可减少热量损失，节约能源',
  },
  // 电线验收
  {
    id: 'elec_01',
    category: '电线验收',
    name: '电线品牌与合同一致',
    priority: 'core',
    standard: '核对电线品牌、规格是否与合同约定一致',
    whyImportant: '劣质电线易引发火灾',
  },
  {
    id: 'elec_02',
    category: '电线验收',
    name: '强弱电间距≥30cm',
    priority: 'core',
    standard: '强电与弱电线管间距不得小于30cm',
    whyImportant: '间距过小会产生电磁干扰',
  },
  {
    id: 'elec_03',
    category: '电线验收',
    name: '线管内电线无接头',
    priority: 'important',
    standard: '所有接头应在接线盒内',
    whyImportant: '线管内接头易短路，难以检修',
  },
  {
    id: 'elec_04',
    category: '电线验收',
    name: '线管固定间距≤80cm',
    priority: 'optional',
    standard: '使用管卡固定，间距不超过80cm',
    whyImportant: '固定不牢会导致线管松动脱落',
  },
  // 防水验收
  {
    id: 'waterproof_01',
    category: '防水验收',
    name: '闭水试验48小时',
    priority: 'core',
    standard: '蓄水深度≥2cm，48小时后楼下无渗漏',
    whyImportant: '防水做不好会殃及楼下邻居，赔偿巨大',
  },
  {
    id: 'waterproof_02',
    category: '防水验收',
    name: '墙面防水高度≥1.8m',
    priority: 'core',
    standard: '淋浴区墙面防水高度不低于1.8米',
    whyImportant: '高度不够会导致墙体受潮发霉',
  },
  {
    id: 'waterproof_03',
    category: '防水验收',
    name: '地漏周围加强防水',
    priority: 'important',
    standard: '地漏周围应做附加防水层和密封处理',
    whyImportant: '地漏是漏水高发区域',
  },
]

const categories = ['水管验收', '电线验收', '防水验收']

export default function InspectionPage() {
  const [checkMode, setCheckMode] = useState<CheckMode>('quick')
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('core')
  const [showInspectionDetail, setShowInspectionDetail] = useState(false)

  // 根据模式和筛选条件过滤验收项
  const filteredItems = inspectionItems.filter((item) => {
    // 快速验收模式只显示核心项
    if (checkMode === 'quick' && item.priority !== 'core') {
      return false
    }
    // 详细验收模式下根据筛选条件过滤
    if (checkMode === 'detailed' && priorityFilter !== 'all') {
      return item.priority === priorityFilter
    }
    return true
  })

  // 统计各优先级数量
  const coreCount = inspectionItems.filter((i) => i.priority === 'core').length
  const importantCount = inspectionItems.filter((i) => i.priority === 'important').length
  const optionalCount = inspectionItems.filter((i) => i.priority === 'optional').length

  if (showInspectionDetail) {
    return (
      <InspectionExecutionPage
        checkMode={checkMode}
        items={filteredItems}
        onBack={() => setShowInspectionDetail(false)}
      />
    )
  }

  return (
    <div className="min-h-screen bg-background pb-20">
      {/* 顶部标题 */}
      <header className="bg-gradient-primary text-white p-6 shadow-elegant">
        <h1 className="text-2xl font-bold mb-1">装修验收</h1>
        <p className="text-sm opacity-90">专业验收，避免被坑</p>
      </header>

      {/* 验收模式选择器 */}
      <div className="px-4 py-4 space-y-3">
        <div
          onClick={() => setCheckMode('quick')}
          className={`mode-card ${checkMode === 'quick' ? 'active' : 'inactive'}`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Zap className="w-6 h-6" />
              <div>
                <p className="font-semibold">快速验收</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  仅查核心项 · 约5分钟
                </p>
              </div>
            </div>
            {checkMode === 'quick' && (
              <span className="text-xs px-2 py-1 bg-primary text-white rounded-full">
                当前模式
              </span>
            )}
          </div>
        </div>

        <div
          onClick={() => setCheckMode('detailed')}
          className={`mode-card ${checkMode === 'detailed' ? 'active' : 'inactive'}`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Info className="w-6 h-6" />
              <div>
                <p className="font-semibold">详细验收</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  查全部{inspectionItems.length}项 · 约15-20分钟
                </p>
              </div>
            </div>
            {checkMode === 'detailed' && (
              <span className="text-xs px-2 py-1 bg-primary text-white rounded-full">
                当前模式
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 当前模式提示 */}
      <div className="mx-4 p-3 bg-primary-light border border-primary/20 rounded-lg">
        <p className="text-sm text-primary font-medium">
          当前模式：{checkMode === 'quick' ? '快速验收' : '详细验收'}
        </p>
        {checkMode === 'quick' && (
          <p className="text-xs text-muted-foreground mt-1">
            快速验收仅检查核心必检项（{coreCount}项），预计5分钟完成
          </p>
        )}
      </div>

      {/* 筛选Tab（仅详细验收模式显示） */}
      {checkMode === 'detailed' && (
        <div className="px-4 py-3 flex gap-2 overflow-x-auto">
          <button
            onClick={() => setPriorityFilter('all')}
            className={`filter-tab ${priorityFilter === 'all' ? 'active' : 'inactive'}`}
          >
            全部({inspectionItems.length})
          </button>
          <button
            onClick={() => setPriorityFilter('core')}
            className={`filter-tab ${priorityFilter === 'core' ? 'active' : 'inactive'}`}
          >
            🔴 核心必检({coreCount})
          </button>
          <button
            onClick={() => setPriorityFilter('important')}
            className={`filter-tab ${priorityFilter === 'important' ? 'active' : 'inactive'}`}
          >
            🟡 重要检查({importantCount})
          </button>
          <button
            onClick={() => setPriorityFilter('optional')}
            className={`filter-tab ${priorityFilter === 'optional' ? 'active' : 'inactive'}`}
          >
            ⚪ 可选检查({optionalCount})
          </button>
        </div>
      )}

      {/* 验收项列表 */}
      <div className="px-4 py-2 space-y-4">
        {categories.map((category) => {
          const categoryItems = filteredItems.filter((i) => i.category === category)
          if (categoryItems.length === 0) return null

          return (
            <div key={category}>
              <h3 className="font-semibold text-base mb-2 flex items-center gap-2">
                {category === '水管验收' && '🚰'}
                {category === '电线验收' && '⚡'}
                {category === '防水验收' && '💧'}
                {category}
              </h3>

              <div className="space-y-2">
                {categoryItems.map((item) => (
                  <div
                    key={item.id}
                    className={`inspection-item ${item.priority}`}
                  >
                    <div className="flex items-start justify-between mb-2">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <PriorityBadge priority={item.priority} />
                          <span className="font-medium">{item.name}</span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          标准：{item.standard}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 mt-2 pt-2 border-t">
                      <button className="flex-1 px-3 py-1.5 text-xs rounded border border-success text-success hover:bg-success hover:text-white transition-colors">
                        ✓ 通过
                      </button>
                      <button className="flex-1 px-3 py-1.5 text-xs rounded border border-destructive text-destructive hover:bg-destructive hover:text-white transition-colors">
                        ✗ 不合格
                      </button>
                    </div>

                    <div className="mt-2 pt-2 border-t">
                      <p className="text-xs text-muted-foreground">
                        💡 为什么重要：{item.whyImportant}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>

      {/* 底部按钮 */}
      <div className="fixed bottom-16 left-0 right-0 p-4 bg-white border-t border-border">
        <button
          onClick={() => setShowInspectionDetail(true)}
          className="w-full py-3 bg-primary text-white rounded-lg font-medium shadow-elegant hover:bg-primary/90 transition-colors"
        >
          {checkMode === 'quick'
            ? `开始快速验收（${filteredItems.length}项）`
            : `开始详细验收（${filteredItems.length}项）`}
        </button>
      </div>
    </div>
  )
}

function PriorityBadge({ priority }: { priority: 'core' | 'important' | 'optional' }) {
  if (priority === 'core') {
    return <span className="priority-core">🔴 核心</span>
  }
  if (priority === 'important') {
    return <span className="priority-important">🟡 重要</span>
  }
  return <span className="priority-optional">⚪ 可选</span>
}

function InspectionExecutionPage({
  checkMode,
  items,
  onBack,
}: {
  checkMode: CheckMode
  items: InspectionItem[]
  onBack: () => void
}) {
  const [currentIndex, setCurrentIndex] = useState(0)
  const currentItem = items[currentIndex]
  const progress = ((currentIndex + 1) / items.length) * 100

  return (
    <div className="min-h-screen bg-background pb-20">
      {/* 顶部进度条 */}
      <header className="sticky top-0 bg-white border-b border-border z-10">
        <div className="px-4 py-3">
          <div className="flex items-center justify-between mb-2">
            <button onClick={onBack} className="text-sm text-muted-foreground">
              ← 返回
            </button>
            <span className="text-sm font-medium">
              第 {currentIndex + 1}/{items.length} 项
            </span>
          </div>
          <div className="progress-bar">
            <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
          </div>
        </div>
      </header>

      {/* 验收项详情 */}
      <div className="p-4 space-y-4">
        {/* 项目标题 */}
        <div className="bg-card border rounded-lg p-4">
          <div className="flex items-center gap-2 mb-2">
            <PriorityBadge priority={currentItem.priority} />
            <span className="font-semibold text-lg">{currentItem.name}</span>
          </div>
          <p className="text-sm text-muted-foreground">分类：{currentItem.category}</p>
        </div>

        {/* 验收标准 */}
        <div className="bg-card border rounded-lg p-4">
          <h3 className="font-semibold mb-2 flex items-center gap-2">
            📋 验收标准
          </h3>
          <p className="text-sm">{currentItem.standard}</p>
        </div>

        {/* 为什么要做这项 */}
        <div className="bg-warning/10 border border-warning/30 rounded-lg p-4">
          <h3 className="font-semibold mb-2 flex items-center gap-2">
            ❓ 为什么要做这项
          </h3>
          <p className="text-sm">{currentItem.whyImportant}</p>
        </div>

        {/* 参考图对比 */}
        <div className="bg-card border rounded-lg p-4">
          <h3 className="font-semibold mb-3 flex items-center gap-2">
            🖼️ 参考图对比
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div className="aspect-square bg-muted rounded-lg flex items-center justify-center">
              <div className="text-center">
                <p className="text-xs text-muted-foreground mb-1">合格示例</p>
                <div className="w-16 h-16 bg-success/20 rounded mx-auto" />
              </div>
            </div>
            <div className="aspect-square bg-muted rounded-lg flex items-center justify-center">
              <div className="text-center">
                <p className="text-xs text-muted-foreground mb-1">不合格示例</p>
                <div className="w-16 h-16 bg-destructive/20 rounded mx-auto" />
              </div>
            </div>
          </div>
        </div>

        {/* 验收结果 */}
        <div className="bg-card border rounded-lg p-4">
          <h3 className="font-semibold mb-3">验收结果</h3>
          <div className="flex gap-2">
            <button className="flex-1 py-3 rounded-lg border-2 border-success text-success font-medium hover:bg-success hover:text-white transition-colors">
              ✓ 通过
            </button>
            <button className="flex-1 py-3 rounded-lg border-2 border-destructive text-destructive font-medium hover:bg-destructive hover:text-white transition-colors">
              ✗ 不合格
            </button>
            <button className="flex-1 py-3 rounded-lg border-2 border-border text-muted-foreground font-medium hover:bg-muted transition-colors">
              跳过
            </button>
          </div>
        </div>
      </div>

      {/* 底部导航按钮 */}
      <div className="fixed bottom-16 left-0 right-0 p-4 bg-white border-t border-border flex gap-3">
        <button
          onClick={() => setCurrentIndex(Math.max(0, currentIndex - 1))}
          disabled={currentIndex === 0}
          className="flex-1 py-3 rounded-lg border border-border font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted transition-colors"
        >
          上一项
        </button>
        {currentIndex === items.length - 1 ? (
          <button
            onClick={onBack}
            className="flex-1 py-3 rounded-lg bg-primary text-white font-medium shadow-elegant hover:bg-primary/90 transition-colors"
          >
            完成验收
          </button>
        ) : (
          <button
            onClick={() => setCurrentIndex(currentIndex + 1)}
            className="flex-1 py-3 rounded-lg bg-primary text-white font-medium shadow-elegant hover:bg-primary/90 transition-colors"
          >
            下一项
          </button>
        )}
      </div>
    </div>
  )
}
