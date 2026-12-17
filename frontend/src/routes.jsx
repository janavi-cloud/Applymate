import ProtectedRoute from './components/ProtectedRoute'
import PublicOnlyRoute from './components/PublicOnlyRoute'
import AppLayout from './layouts/AppLayout'
import ProfileLayout from './layouts/ProfileLayout'
import AuthConfirmPage from './pages/AuthConfirmPage'
import CheckEmailPage from './pages/CheckEmailPage'
import DashboardPage from './pages/DashboardPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import HomeRedirect from './pages/HomeRedirect'
import LoginPage from './pages/LoginPage'
import NotFoundPage from './pages/NotFoundPage'
import EducationPage from './pages/profile/EducationPage'
import ExperiencePage from './pages/profile/ExperiencePage'
import PreferencesPage from './pages/profile/PreferencesPage'
import ProfilePage from './pages/profile/ProfilePage'
import SkillsPage from './pages/profile/SkillsPage'
import RegisterPage from './pages/RegisterPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import SetupStatusPage from './pages/SetupStatusPage'

// The setup check is for development only; production builds leave it out.
const developmentRoutes = import.meta.env.DEV ? [{ path: '/setup', element: <SetupStatusPage /> }] : []

export const routes = [
  { path: '/', element: <HomeRedirect /> },
  {
    element: <PublicOnlyRoute />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
    ],
  },
  { path: '/check-email', element: <CheckEmailPage /> },
  { path: '/auth/confirm', element: <AuthConfirmPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { path: '/dashboard', element: <DashboardPage /> },
          {
            path: '/profile',
            element: <ProfileLayout />,
            children: [
              { index: true, element: <ProfilePage /> },
              { path: 'education', element: <EducationPage /> },
              { path: 'experience', element: <ExperiencePage /> },
              { path: 'skills', element: <SkillsPage /> },
              { path: 'preferences', element: <PreferencesPage /> },
            ],
          },
        ],
      },
    ],
  },
  ...developmentRoutes,
  { path: '*', element: <NotFoundPage /> },
]
