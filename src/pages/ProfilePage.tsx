import { useState } from 'react'
import { Settings, Info, HelpCircle, ChevronRight, User as UserIcon, Home } from 'lucide-react'

interface Worker {
  id: string
  name: string
  type: string
  phone: string
  rating: number
  reviewCount: number
  ratingDistribution: {
    5: number
    4: number
    3: number
    2: number
    1: number
  }
}

const workers: Worker[] = [
  {
    id: '1',
    name: '张师傅',
    type: '水电工',
    phone: '138****1234',
    rating: 4.8,
    reviewCount: 23,
    ratingDistribution: { 5: 18, 4: 4, 3: 1, 2: 0, 1: 0 },
  },
  {
    id: '2',
    name: '李师傅',
    type: '泥瓦工',
    phone: '139****5678',
    rating: 4.6,
    reviewCount: 15,
    ratingDistribution: { 5: 11, 4: 3, 3: 1, 2: 0, 1: 0 },
  },
]

export default function ProfilePage() {
  const [selectedWorker, setSelectedWorker] = useState<Worker | null>(null)
  const [showHouseTypeSelector, setShowHouseTypeSelector] = useState(false)
  const [houseType, setHouseType] = useState<'new' | 'old'>('new')

  if (showHouseTypeSelector) {
    return <HouseTypeSelector onBack={() => setShowHouseTypeSelector(false)} houseType={houseType} setHouseType={setHouseType} />
  }

  if (selectedWorker) {
    return <WorkerDetailPage worker={selectedWorker} onBack={() => setSelectedWorker(null)} />
  }

  return (
    <div className="min-h-screen bg-background pb-20">
      {/* 顶部标题 */}
      <header className="bg-gradient-primary text-white p-6 shadow-elegant">
        <h1 className="text-2xl font-bold mb-1">我的</h1>
        <p className="text-sm opacity-90">个人信息与设置</p>
      </header>

      {/* 用户信息卡片 */}
      <div className="mx-4 mt-4 p-6 bg-card border rounded-lg shadow-soft">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-primary-light flex items-center justify-center">
            <UserIcon className="w-8 h-8 text-primary" />
          </div>
          <div className="flex-1">
            <h3 className="font-semibold text-lg">装修业主</h3>
            <button
              onClick={() => setShowHouseTypeSelector(true)}
              className="text-sm text-muted-foreground mt-1 flex items-center gap-1 hover:text-primary transition-colors"
            >
              <Home className="w-3 h-3" />
              装修类型：{houseType === 'new' ? '毛坯房' : '二手房'}
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* 工人列表 */}
      <div className="px-4 py-6">
        <h3 className="font-semibold text-base mb-3">我的工人</h3>
        <div className="space-y-2">
          {workers.map((worker) => (
            <div
              key={worker.id}
              onClick={() => setSelectedWorker(worker)}
              className="bg-card border rounded-lg p-4 cursor-pointer hover:border-primary/50 transition-colors"
            >
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <p className="font-medium">{worker.name}</p>
                    <span className="text-xs px-2 py-0.5 bg-muted rounded">
                      {worker.type}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <RatingStars rating={worker.rating} />
                    <span className="text-xs text-muted-foreground">
                      {worker.rating}/5.0 ({worker.reviewCount}次评价)
                    </span>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-muted-foreground" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 功能列表 */}
      <div className="px-4 py-2 space-y-2">
        <button className="w-full bg-card border rounded-lg p-4 flex items-center justify-between hover:bg-muted transition-colors">
          <div className="flex items-center gap-3">
            <Settings className="w-5 h-5 text-muted-foreground" />
            <span>设置</span>
          </div>
          <ChevronRight className="w-5 h-5 text-muted-foreground" />
        </button>

        <button className="w-full bg-card border rounded-lg p-4 flex items-center justify-between hover:bg-muted transition-colors">
          <div className="flex items-center gap-3">
            <Info className="w-5 h-5 text-muted-foreground" />
            <span>关于装明白</span>
          </div>
          <ChevronRight className="w-5 h-5 text-muted-foreground" />
        </button>

        <button className="w-full bg-card border rounded-lg p-4 flex items-center justify-between hover:bg-muted transition-colors">
          <div className="flex items-center gap-3">
            <HelpCircle className="w-5 h-5 text-muted-foreground" />
            <span>帮助与反馈</span>
          </div>
          <ChevronRight className="w-5 h-5 text-muted-foreground" />
        </button>
      </div>

      {/* 版本信息 */}
      <div className="px-4 py-6 text-center">
        <p className="text-xs text-muted-foreground">装明白 V1.3</p>
        <p className="text-xs text-muted-foreground mt-1">让装修更透明、更放心</p>
      </div>
    </div>
  )
}

function RatingStars({ rating }: { rating: number }) {
  return (
    <div className="rating-stars">
      {[1, 2, 3, 4, 5].map((star) => (
        <span
          key={star}
          className={`rating-star ${star <= Math.round(rating) ? '' : 'empty'}`}
        >
          ★
        </span>
      ))}
    </div>
  )
}

function HouseTypeSelector({
  onBack,
  houseType,
  setHouseType,
}: {
  onBack: () => void
  houseType: 'new' | 'old'
  setHouseType: (type: 'new' | 'old') => void
}) {
  return (
    <div className="min-h-screen bg-background pb-20">
      {/* 顶部导航 */}
      <header className="sticky top-0 bg-white border-b border-border z-10">
        <button
          onClick={onBack}
          className="flex items-center gap-2 px-4 py-3 text-sm hover:bg-muted transition-colors"
        >
          ← 返回
        </button>
      </header>

      {/* 选择页面内容 */}
      <div className="p-4 space-y-4">
        <div className="text-center py-6">
          <Home className="w-16 h-16 mx-auto text-primary mb-4" />
          <h2 className="text-2xl font-bold mb-2">选择房屋类型</h2>
          <p className="text-sm text-muted-foreground">
            我们将根据您的房屋类型提供相应的验收方案
          </p>
        </div>

        {/* 毛坯房选项 */}
        <div
          onClick={() => setHouseType('new')}
          className={`mode-card ${houseType === 'new' ? 'active' : 'inactive'}`}
        >
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-lg bg-primary-light flex items-center justify-center">
                <span className="text-2xl">🏗️</span>
              </div>
              <div>
                <p className="font-semibold text-base">毛坯房</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  V1.3版本支持
                </p>
              </div>
            </div>
            {houseType === 'new' && (
              <span className="text-xs px-2 py-1 bg-primary text-white rounded-full">
                已选择
              </span>
            )}
          </div>
          <div className="mt-3 pt-3 border-t text-xs text-muted-foreground">
            <p>✓ 从0开始的完整装修流程</p>
            <p>✓ 包含设计、水电、泥木等全部阶段</p>
            <p>✓ 65项验收标准全覆盖</p>
          </div>
        </div>

        {/* 二手房选项（V1.3暂不支持） */}
        <div
          onClick={() => {}}
          className="mode-card inactive opacity-60 cursor-not-allowed"
        >
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-lg bg-muted flex items-center justify-center">
                <span className="text-2xl">🏠</span>
              </div>
              <div>
                <p className="font-semibold text-base">二手房 / 旧房改造</p>
                <p className="text-xs text-warning mt-0.5">
                  V2.0版本推出
                </p>
              </div>
            </div>
            <span className="text-xs px-2 py-1 bg-muted text-muted-foreground rounded-full">
              敬请期待
            </span>
          </div>
          <div className="mt-3 pt-3 border-t text-xs text-muted-foreground">
            <p>• 拆除与保护验收</p>
            <p>• 老旧设施评估</p>
            <p>• 局部改造专项验收</p>
          </div>
        </div>

        {/* V1.3说明 */}
        <div className="bg-primary-light border border-primary/20 rounded-lg p-4 mt-6">
          <p className="text-xs text-primary">
            💡 <strong>V1.3版本说明：</strong>当前版本专注于毛坯房装修验收，确保核心功能稳定。二手房/旧房改造功能将在V2.0版本推出，敬请期待！
          </p>
        </div>
      </div>
    </div>
  )
}

function WorkerDetailPage({ worker, onBack }: { worker: Worker; onBack: () => void }) {
  return (
    <div className="min-h-screen bg-background pb-20">
      {/* 顶部导航 */}
      <header className="sticky top-0 bg-white border-b border-border z-10">
        <button
          onClick={onBack}
          className="flex items-center gap-2 px-4 py-3 text-sm hover:bg-muted transition-colors"
        >
          ← 返回
        </button>
      </header>

      {/* 工人基本信息 */}
      <div className="p-4 space-y-4">
        <div className="bg-card border rounded-lg p-6">
          <div className="flex items-center gap-4 mb-4">
            <div className="w-16 h-16 rounded-full bg-primary-light flex items-center justify-center">
              <UserIcon className="w-8 h-8 text-primary" />
            </div>
            <div>
              <h3 className="text-xl font-bold">{worker.name}</h3>
              <p className="text-sm text-muted-foreground">{worker.type}</p>
            </div>
          </div>

          <a
            href={`tel:${worker.phone}`}
            className="block w-full py-3 bg-primary text-white rounded-lg font-medium text-center shadow-elegant hover:bg-primary/90 transition-colors"
          >
            📞 拨打电话
          </a>
        </div>

        {/* 评价区域（V1.3简化版 - 仅评分，无文字评价） */}
        <div className="bg-card border rounded-lg p-6">
          <div className="text-center mb-6">
            <p className="text-sm text-muted-foreground mb-1">⭐ 综合评分</p>
            <p className="text-4xl font-bold text-primary">{worker.rating}</p>
            <p className="text-sm text-muted-foreground mt-1">/ 5.0</p>
            <p className="text-xs text-muted-foreground mt-2">
              基于 {worker.reviewCount} 次验收评价
            </p>
          </div>

          <div className="pt-4 border-t">
            <p className="text-sm font-medium mb-3 flex items-center gap-2">
              📊 评分分布
            </p>
            <div className="space-y-2">
              {[5, 4, 3, 2, 1].map((stars) => {
                const count = worker.ratingDistribution[stars as keyof typeof worker.ratingDistribution]
                const percentage = (count / worker.reviewCount) * 100
                return (
                  <div key={stars} className="flex items-center gap-2">
                    <div className="flex items-center gap-1 w-16">
                      <RatingStars rating={stars} />
                    </div>
                    <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                      <div
                        className="h-full bg-warning"
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                    <span className="text-xs text-muted-foreground w-12 text-right">
                      {count}次
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* V1.3说明 */}
        <div className="bg-muted rounded-lg p-4">
          <p className="text-xs text-muted-foreground">
            💡 V1.3版本说明：为简化操作流程，当前版本仅支持星级评分，暂不支持文字评价。
          </p>
        </div>
      </div>
    </div>
  )
}
