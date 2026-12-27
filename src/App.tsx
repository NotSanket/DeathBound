import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/Shell'
import { Overview } from './pages/Overview'
import { BlacksiteProvider } from './context/BlacksiteContext'
import { ArenaDataBoundary, ArenaDataProvider } from './context/ArenaDataContext'
import { MatchDetailPage, MatchesPage } from './pages/Matches'
import { PlayerProfilePage, PlayersPage } from './pages/Players'
import { RankingsPage } from './pages/Rankings'
import { AnalyticsPage } from './pages/Analytics'
import { DatabaseLabPage } from './pages/DatabaseLab'

export default function App() {
  return (
    <ArenaDataProvider>
      <ArenaDataBoundary>
        <BlacksiteProvider>
          <AppShell>
            <Routes>
              <Route path="/" element={<Overview />} />
              <Route path="/matches" element={<MatchesPage />} />
              <Route path="/matches/:id" element={<MatchDetailPage />} />
              <Route path="/players" element={<PlayersPage />} />
              <Route path="/players/:id" element={<PlayerProfilePage />} />
              <Route path="/rankings" element={<RankingsPage />} />
              <Route path="/analytics" element={<AnalyticsPage />} />
              <Route path="/database" element={<DatabaseLabPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </AppShell>
        </BlacksiteProvider>
      </ArenaDataBoundary>
    </ArenaDataProvider>
  )
}
