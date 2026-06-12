import { useState } from 'react'
import { Home, CheckSquare, Wallet, User } from 'lucide-react'
import ProgressPage from './pages/ProgressPage'
import InspectionPage from './pages/InspectionPage'
import BookkeepingPage from './pages/BookkeepingPage'
import ProfilePage from './pages/ProfilePage'

type TabType = 'progress' | 'inspection' | 'bookkeeping' | 'profile'

function App() {
  const [activeTab, setActiveTab] = useState<TabType>('progress')

  const renderPage = () => {
    switch (activeTab) {
      case 'progress':
        return <ProgressPage />
      case 'inspection':
        return <InspectionPage />
      case 'bookkeeping':
        return <BookkeepingPage />
      case 'profile':
        return <ProfilePage />
      default:
        return <ProgressPage />
    }
  }

  return (
    <div className="min-h-screen bg-background pb-16">
      {renderPage()}

      {/* 底部导航栏 */}
      <nav className="bottom-nav">
        <div className="flex items-center justify-around max-w-md mx-auto">
          <button
            onClick={() => setActiveTab('progress')}
            className={`nav-item flex-1 ${activeTab === 'progress' ? 'active' : 'inactive'}`}
          >
            <Home className="w-5 h-5 mb-1" />
            <span className="text-xs">进度</span>
          </button>

          <button
            onClick={() => setActiveTab('inspection')}
            className={`nav-item flex-1 ${activeTab === 'inspection' ? 'active' : 'inactive'}`}
          >
            <CheckSquare className="w-5 h-5 mb-1" />
            <span className="text-xs">验收</span>
          </button>

          <button
            onClick={() => setActiveTab('bookkeeping')}
            className={`nav-item flex-1 ${activeTab === 'bookkeeping' ? 'active' : 'inactive'}`}
          >
            <Wallet className="w-5 h-5 mb-1" />
            <span className="text-xs">记账</span>
          </button>

          <button
            onClick={() => setActiveTab('profile')}
            className={`nav-item flex-1 ${activeTab === 'profile' ? 'active' : 'inactive'}`}
          >
            <User className="w-5 h-5 mb-1" />
            <span className="text-xs">我的</span>
          </button>
        </div>
      </nav>
    </div>
  )
}

export default App
