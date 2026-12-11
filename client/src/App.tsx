import { Navigate, Route, Routes } from 'react-router';
import LoginPage from './features/auth/LoginPage';
import RegisterPage from './features/auth/RegisterPage';
import { RequireAuth } from './features/auth/RequireAuth';
import DashboardPage from './features/dashboard/DashboardPage';
import HomePage from './features/home/HomePage';
import InterviewPage from './features/interview/InterviewPage';
import ResultsPage from './features/results/ResultsPage';

export default function App() {
  return (
    <Routes>
      {/* public */}
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      {/* login required */}
      <Route path="/dashboard" element={<RequireAuth><DashboardPage /></RequireAuth>} />
      <Route path="/interview/:questionId" element={<RequireAuth><InterviewPage /></RequireAuth>} />
      <Route path="/results/:sessionId" element={<RequireAuth><ResultsPage /></RequireAuth>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
