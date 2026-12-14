import { createBrowserRouter } from 'react-router'
import NotFoundPage from './pages/NotFoundPage'
import SetupStatusPage from './pages/SetupStatusPage'

// The setup check is the home page until the landing page and dashboard
// are built; it then moves under Settings.
export const router = createBrowserRouter([
  { path: '/', element: <SetupStatusPage /> },
  { path: '*', element: <NotFoundPage /> },
])
