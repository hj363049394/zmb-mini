import { useState } from 'react'
import { Lock, ChevronRight, FileText, Calculator, CheckSquare } from 'lucide-react'

interface Stage {
  id: string
  name: string
  icon: string
  status: 'current' | 'completed' | 'locked'
  tasks: string[]
}

const stages: Stage[] = [
  {
    id: 'design',
    name: '设计阶段',
    icon: '📐',
    status: 'current',
    tasks: ['设计审核', '预算报价', '合同签订'],
  },
  {
    id: 'hydro',
    name: '水电阶段',
    icon: '🔧',
    status: 'locked',
    tasks: ['水管验收', '电线验收', '开关定位'],
  },
  {
    id: 'masonry',
    name: '泥木阶段',
    icon: '🧱',
    status: 'locked',
    tasks: ['防水验收', '瓷砖铺贴', '木工制作'],
  },
  {
    id: 'paint',
    name: '油漆阶段',
    icon: '🎨',
    status: 'locked',
    tasks: ['墙面处理', '乳胶漆施工', '色彩验收'],
  },
  {
    id: 'install',
    name: '安装阶段',
    icon: '🔩',
    status: 'locked',
    tasks: ['灯具安装', '卫浴安装', '最终验收'],
  },
]

export default function ProgressPage() {
  const [selectedStage, setSelectedStage] = useState<string | null>(null)

  if (selectedStage === 'design') {
    return <StageDetailPage onBack={() => setSelectedStage(null)} />
  }

  return (
    <div className="min-h-screen bg-background">
      {/* 顶部标题区域 */}
      <header className="bg-gradient-primary text-white p-6 shadow-elegant">
        <h1 className="text-2xl font-bold mb-2">装明白</h1>
        <p className="text-sm opacity-90">让您的装修过程更透明、更放心</p>
      </header>

      {/* 当前阶段提示 */}
      <div className="mx-4 mt-4 p-4 bg-primary-light border border-primary/20 rounded-lg">
        <div className="flex items-center gap-2">
          <span className="text-xl">📐</span>
          <div>
            <p className="font-semibold text-primary">当前阶段：设计阶段</p>
            <p className="text-sm text-muted-foreground">正在进行设计审核和预算确认</p>
          </div>
        </div>
      </div>

      {/* 阶段列表 */}
      <div className="px-4 py-6 space-y-3">
        {stages.map((stage) => (
          <div
            key={stage.id}
            onClick={() => stage.status !== 'locked' && setSelectedStage(stage.id)}
            className={`stage-card ${stage.status === 'current' ? 'current' : ''} ${stage.status === 'locked' ? 'locked' : ''}`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="text-3xl">{stage.icon}</span>
                <div>
                  <h3 className="font-semibold text-lg">{stage.name}</h3>
                  <div className="flex items-center gap-2 mt-1">
                    {stage.status === 'current' && (
                      <span className="text-xs px-2 py-0.5 bg-primary text-white rounded">
                        进行中
                      </span>
                    )}
                    {stage.status === 'completed' && (
                      <span className="text-xs px-2 py-0.5 bg-success text-white rounded">
                        已完成
                      </span>
                    )}
                    {stage.status === 'locked' && (
                      <Lock className="w-3 h-3 text-muted-foreground" />
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">包含内容</p>
                  <p className="text-sm">{stage.tasks.join('、')}</p>
                </div>
                {stage.status !== 'locked' && (
                  <ChevronRight className="w-5 h-5 text-muted-foreground" />
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* 底部提示 */}
      <div className="mx-4 mb-20 p-4 bg-muted rounded-lg">
        <p className="text-sm text-muted-foreground text-center">
          💡 完成当前阶段后，下一阶段将自动解锁
        </p>
      </div>
    </div>
  )
}

function StageDetailPage({ onBack }: { onBack: () => void }) {
  return (
    <div className="min-h-screen bg-background">
      {/* 顶部导航 */}
      <header className="sticky top-0 bg-white border-b border-border z-10">
        <button
          onClick={onBack}
          className="flex items-center gap-2 px-4 py-3 text-sm hover:bg-muted transition-colors"
        >
          <ChevronRight className="w-4 h-4 rotate-180" />
          <span>返回</span>
        </button>
      </header>

      {/* 阶段信息 */}
      <div className="p-6">
        <div className="flex items-center gap-3 mb-6">
          <span className="text-4xl">📐</span>
          <div>
            <h2 className="text-2xl font-bold">设计阶段</h2>
            <p className="text-sm text-muted-foreground mt-1">状态：进行中</p>
          </div>
        </div>

        {/* 该做什么 */}
        <section className="mb-6">
          <h3 className="font-semibold text-lg mb-3 flex items-center gap-2">
            <FileText className="w-5 h-5 text-primary" />
            该做什么
          </h3>
          <div className="bg-card border rounded-lg p-4 space-y-2">
            <div className="flex items-start gap-2">
              <span className="text-primary">•</span>
              <p>确认设计方案，包括平面布局、风格选择</p>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-primary">•</span>
              <p>审核预算报价，核对各项费用明细</p>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-primary">•</span>
              <p>签订装修合同，明确工期和付款方式</p>
            </div>
          </div>
        </section>

        {/* 怎么验收 */}
        <section className="mb-6">
          <h3 className="font-semibold text-lg mb-3 flex items-center gap-2">
            <CheckSquare className="w-5 h-5 text-success" />
            怎么验收
          </h3>
          <div className="bg-card border rounded-lg p-4 space-y-2">
            <div className="flex items-start gap-2">
              <span className="text-success">✓</span>
              <p>检查设计图纸完整性（平面图、立面图、水电图）</p>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-success">✓</span>
              <p>核对报价单明细，确认无漏项、无重复收费</p>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-success">✓</span>
              <p>确认材料品牌、型号、规格是否明确标注</p>
            </div>
          </div>
        </section>

        {/* 下一步准备 */}
        <section className="mb-6">
          <h3 className="font-semibold text-lg mb-3 flex items-center gap-2">
            <Calculator className="w-5 h-5 text-warning" />
            下一步准备
          </h3>
          <div className="bg-warning/10 border border-warning/30 rounded-lg p-4">
            <p className="text-sm mb-2 font-medium">即将进入水电阶段，需要准备：</p>
            <ul className="space-y-2 text-sm">
              <li className="flex items-start gap-2">
                <span className="text-warning">•</span>
                <span>确定开关插座位置（建议提前规划家具布局）</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-warning">•</span>
                <span>预约水电师傅，确认进场时间</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-warning">•</span>
                <span>购买前置过滤器、地漏等材料</span>
              </li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  )
}
