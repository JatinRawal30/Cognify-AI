import { Navigate, Route, Routes } from 'react-router';
import ForgotPasswordPage from './features/auth/ForgotPasswordPage';
import LoginPage from './features/auth/LoginPage';
import RegisterPage from './features/auth/RegisterPage';
import ResetPasswordPage from './features/auth/ResetPasswordPage';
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
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />

      {/* login required */}
      <Route path="/dashboard" element={<RequireAuth><DashboardPage /></RequireAuth>} />
      <Route path="/interview" element={<RequireAuth><InterviewPage /></RequireAuth>} />
      <Route path="/results/:interviewId" element={<RequireAuth><ResultsPage /></RequireAuth>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
