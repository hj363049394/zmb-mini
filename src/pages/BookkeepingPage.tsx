import { useState } from 'react'
import { Plus, TrendingUp } from 'lucide-react'

interface ExpenseRecord {
  id: string
  date: string
  category: string
  subcategory: string
  amount: number
  description: string
}

const expenses: ExpenseRecord[] = [
  {
    id: '1',
    date: '2024-06-04',
    category: '硬装',
    subcategory: '水电改造尾款',
    amount: 12000,
    description: '',
  },
  {
    id: '2',
    date: '2024-06-03',
    category: '软装',
    subcategory: '沙发定金',
    amount: 3000,
    description: '',
  },
  {
    id: '3',
    date: '2024-06-01',
    category: '硬装',
    subcategory: '瓷砖购买',
    amount: 8500,
    description: '',
  },
  {
    id: '4',
    date: '2024-05-28',
    category: '硬装',
    subcategory: '设计费',
    amount: 5000,
    description: '',
  },
  {
    id: '5',
    date: '2024-05-25',
    category: '其他',
    subcategory: '物业装修押金',
    amount: 2000,
    description: '',
  },
]

export default function BookkeepingPage() {
  const [showAddExpense, setShowAddExpense] = useState(false)

  // 计算总花费和分类统计
  const totalExpense = expenses.reduce((sum, e) => sum + e.amount, 0)
  const hardDecoration = expenses.filter((e) => e.category === '硬装').reduce((sum, e) => sum + e.amount, 0)
  const softDecoration = expenses.filter((e) => e.category === '软装').reduce((sum, e) => sum + e.amount, 0)
  const other = expenses.filter((e) => e.category === '其他').reduce((sum, e) => sum + e.amount, 0)

  const stats = [
    { name: '硬装支出', amount: hardDecoration, percentage: (hardDecoration / totalExpense) * 100, icon: '🏗️' },
    { name: '软装支出', amount: softDecoration, percentage: (softDecoration / totalExpense) * 100, icon: '🛋️' },
    { name: '其他支出', amount: other, percentage: (other / totalExpense) * 100, icon: '📦' },
  ]

  if (showAddExpense) {
    return <AddExpensePage onBack={() => setShowAddExpense(false)} />
  }

  return (
    <div className="min-h-screen bg-background pb-20">
      {/* 顶部标题 */}
      <header className="bg-gradient-primary text-white p-6 shadow-elegant">
        <h1 className="text-2xl font-bold mb-1">装修记账</h1>
        <p className="text-sm opacity-90">清晰记录每一笔花费</p>
      </header>

      {/* 花费汇总卡片 */}
      <div className="mx-4 mt-4 p-6 bg-card border rounded-lg shadow-soft">
        <div className="text-center mb-4">
          <p className="text-sm text-muted-foreground mb-1">💰 总花费</p>
          <p className="text-4xl font-bold text-primary">¥ {totalExpense.toLocaleString()}</p>
        </div>

        <div className="pt-4 border-t space-y-3">
          <p className="text-sm font-medium flex items-center gap-2">
            <TrendingUp className="w-4 h-4" />
            分类统计
          </p>
          {stats.map((stat) => (
            <div key={stat.name} className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-lg">{stat.icon}</span>
                <span className="text-sm">{stat.name}</span>
              </div>
              <div className="text-right">
                <p className="text-sm font-medium">¥ {stat.amount.toLocaleString()}</p>
                <p className="text-xs text-muted-foreground">{stat.percentage.toFixed(0)}%</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 最近记账记录 */}
      <div className="px-4 py-6">
        <h3 className="font-semibold text-base mb-3">最近记账</h3>
        <div className="space-y-2">
          {expenses.map((expense) => (
            <div key={expense.id} className="bg-card border rounded-lg p-4">
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <p className="text-sm text-muted-foreground mb-1">{expense.date}</p>
                  <p className="font-medium">
                    {expense.category === '硬装' && '🏗️'}
                    {expense.category === '软装' && '🛋️'}
                    {expense.category === '其他' && '📦'}
                    {' '}{expense.category} - {expense.subcategory}
                  </p>
                </div>
                <p className="text-lg font-bold text-primary">
                  ¥ {expense.amount.toLocaleString()}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 浮动操作按钮 */}
      <button
        onClick={() => setShowAddExpense(true)}
        className="fab"
      >
        <Plus className="w-6 h-6" />
      </button>
    </div>
  )
}

function AddExpensePage({ onBack }: { onBack: () => void }) {
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('硬装')
  const [subcategory, setSubcategory] = useState('')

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

      {/* 记一笔表单 */}
      <div className="p-4 space-y-4">
        <h2 className="text-xl font-bold">记一笔</h2>

        {/* 金额输入 */}
        <div className="bg-card border rounded-lg p-4">
          <label className="block text-sm font-medium mb-2">金额</label>
          <div className="flex items-center gap-2">
            <span className="text-2xl font-bold">¥</span>
            <input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="flex-1 text-3xl font-bold outline-none"
            />
          </div>
        </div>

        {/* 分类选择 */}
        <div className="bg-card border rounded-lg p-4">
          <label className="block text-sm font-medium mb-2">分类</label>
          <div className="grid grid-cols-3 gap-2">
            {['硬装', '软装', '其他'].map((cat) => (
              <button
                key={cat}
                onClick={() => setCategory(cat)}
                className={`py-2 px-3 rounded-lg border-2 text-sm font-medium transition-colors ${
                  category === cat
                    ? 'border-primary bg-primary-light text-primary'
                    : 'border-border hover:border-primary/50'
                }`}
              >
                {cat === '硬装' && '🏗️'}
                {cat === '软装' && '🛋️'}
                {cat === '其他' && '📦'}
                {' '}{cat}
              </button>
            ))}
          </div>
        </div>

        {/* 子类别 */}
        <div className="bg-card border rounded-lg p-4">
          <label className="block text-sm font-medium mb-2">子类别</label>
          <input
            type="text"
            value={subcategory}
            onChange={(e) => setSubcategory(e.target.value)}
            placeholder="例如：水电改造、瓷砖购买..."
            className="w-full px-3 py-2 border border-input rounded-md outline-none focus:border-primary"
          />
        </div>

        {/* 日期选择 */}
        <div className="bg-card border rounded-lg p-4">
          <label className="block text-sm font-medium mb-2">日期</label>
          <input
            type="date"
            defaultValue={new Date().toISOString().split('T')[0]}
            className="w-full px-3 py-2 border border-input rounded-md outline-none focus:border-primary"
          />
        </div>

        {/* 保存按钮 */}
        <button className="w-full py-3 bg-primary text-white rounded-lg font-medium shadow-elegant hover:bg-primary/90 transition-colors">
          保存
        </button>
      </div>
    </div>
  )
}
