import type { RouteObject } from 'react-router';
import { Layout } from './Layout';
import { ErrorPage, LoadingFallback, NotFoundPage } from './RouteStates';

// Every screen is a lazy route: its code loads only when the walker opens it.
// Each module exports `Component`; feature tasks replace the placeholders.
export const appRoutes: RouteObject[] = [
  {
    element: <Layout />,
    errorElement: <ErrorPage />,
    HydrateFallback: LoadingFallback,
    children: [
      { index: true, lazy: () => import('../map/HomePage') },
      { path: 'search', lazy: () => import('../search/SearchPage') },
      { path: 'plan', lazy: () => import('../routing/PlanPage') },
      { path: 'go', lazy: () => import('../guidance/NavigatePage') },
      { path: 'report/new', lazy: () => import('../reports/NewReportPage') },
      { path: 'report/:id', lazy: () => import('../reports/ReportPage') },
      { path: 'me/reports', lazy: () => import('../reports/MyReportsPage') },
      { path: 'place/:id', lazy: () => import('../places/PlacePage') },
      { path: 'station/:id', lazy: () => import('../places/StationPage') },
      { path: 'hatid/new', lazy: () => import('../hatid/NewHatidPage') },
      { path: 'h/:id', lazy: () => import('../hatid/HatidViewerPage') },
      { path: 'offline', lazy: () => import('../offline/OfflinePage') },
      { path: 'offline/new', lazy: () => import('../offline/DownloadPage') },
      { path: 'profiles', lazy: () => import('../profiles/ProfilesPage') },
      { path: 'settings', lazy: () => import('../profiles/SettingsPage') },
      { path: 'signin', lazy: () => import('../account/SignInPage') },
      { path: 'signin/recovery', lazy: () => import('../account/RecoveryPage') },
      { path: 'account', lazy: () => import('../account/AccountPage') },
      { path: 'community', lazy: () => import('../community/CommunityPage') },
      { path: 'mapathon/:id', lazy: () => import('../community/MapathonPage') },
      { path: 'audit/:taskId', lazy: () => import('../community/AuditPage') },
      { path: 'console/*', lazy: () => import('../console/ConsolePage') },
      { path: 'about/coverage', lazy: () => import('../trust/CoveragePage') },
      { path: 'about/data', lazy: () => import('../trust/DataPage') },
      { path: 'privacy', lazy: () => import('../trust/PrivacyPage') },
      { path: 'safety', lazy: () => import('../trust/SafetyPage') },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
