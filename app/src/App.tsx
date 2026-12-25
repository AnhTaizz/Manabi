import { useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import Home from './routes/Home'
import Library from './routes/Library'
import EditSet from './routes/EditSet'
import SetDetail from './routes/SetDetail'
import SharedSet from './routes/SharedSet'
import Flashcards from './routes/modes/Flashcards'
import Learn from './routes/modes/Learn'
import Write from './routes/modes/Write'
import Spell from './routes/modes/Spell'
import Test from './routes/modes/Test'
import Match from './routes/modes/Match'
import Gravity from './routes/modes/Gravity'
import Stats from './routes/Stats'
import Review from './routes/Review'
import SettingsPage from './routes/Settings'
import NotFound from './routes/NotFound'
import ImportBank from './routes/ImportBank'
import BankDetail from './routes/BankDetail'
import Practice from './routes/exam/Practice'
import MockExam from './routes/exam/MockExam'
import ExamResult from './routes/exam/ExamResult'
import { DatabaseProblem } from './components/DatabaseProblem'
import { applyTheme, useSettings } from './store/useSettings'

export default function App() {
  const { load, settings, loaded, problem } = useSettings()

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (settings.theme !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyTheme('system')
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [settings.theme])

  if (!loaded && problem) return <DatabaseProblem kind={problem} />
  if (!loaded) return <div className="h-full" />

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Home />} />
        {/* Where home used to live; bookmarks and installed shortcuts still open it. */}
        <Route path="home" element={<Navigate to="/" replace />} />
        <Route path="library" element={<Library />} />
        <Route path="stats" element={<Stats />} />
        <Route path="review" element={<Review />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="create" element={<EditSet />} />
        <Route path="shared" element={<SharedSet />} />
        <Route path="set/:id" element={<SetDetail />} />
        <Route path="set/:id/edit" element={<EditSet />} />
        <Route path="set/:id/flashcards" element={<Flashcards />} />
        <Route path="set/:id/learn" element={<Learn />} />
        <Route path="set/:id/write" element={<Write />} />
        <Route path="set/:id/spell" element={<Spell />} />
        <Route path="set/:id/test" element={<Test />} />
        <Route path="set/:id/match" element={<Match />} />
        <Route path="set/:id/gravity" element={<Gravity />} />
        <Route path="banks/import" element={<ImportBank />} />
        <Route path="bank/:id" element={<BankDetail />} />
        <Route path="bank/:id/practice" element={<Practice />} />
        <Route path="bank/:id/exam" element={<MockExam />} />
        <Route path="bank/:id/result/:attemptId" element={<ExamResult />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
