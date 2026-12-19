import type { RouteObject } from 'react-router';
import { Layout } from './Layout';
import { localized, withLocale } from '../i18n/reactive';
import { ErrorPage, LoadingFallback, NotFoundPage } from './RouteStates';

// Every screen is a lazy route: its code loads only when the walker opens it.
// Each module exports `Component`; feature tasks replace the placeholders.
export const appRoutes: RouteObject[] = [
  {
    element: <Layout />,
    errorElement: <ErrorPage />,
    HydrateFallback: LoadingFallback,
    children: [
      { index: true, lazy: localized(() => import('../map/HomePage')) },
      { path: 'search', lazy: localized(() => import('../search/SearchPage')) },
      { path: 'plan', lazy: localized(() => import('../routing/PlanPage')) },
      { path: 'go', lazy: localized(() => import('../guidance/NavigatePage')) },
      { path: 'report/new', lazy: localized(() => import('../reports/NewReportPage')) },
      { path: 'report/pin/:id', lazy: localized(() => import('../reports/PinPage')) },
      { path: 'report/:id', lazy: localized(() => import('../reports/ReportPage')) },
      { path: 'me/reports', lazy: localized(() => import('../reports/MyReportsPage')) },
      { path: 'moderation', lazy: localized(() => import('../reports/ModerationPage')) },
      { path: 'place/:id', lazy: localized(() => import('../places/PlacePage')) },
      { path: 'station/:id', lazy: localized(() => import('../places/StationPage')) },
      { path: 'hatid/new', lazy: localized(() => import('../hatid/NewHatidPage')) },
      { path: 'h/:id', lazy: localized(() => import('../hatid/HatidViewerPage')) },
      { path: 'offline', lazy: localized(() => import('../offline/OfflinePage')) },
      { path: 'offline/new', lazy: localized(() => import('../offline/DownloadPage')) },
      { path: 'profiles', lazy: localized(() => import('../profiles/ProfilesPage')) },
      { path: 'settings', lazy: localized(() => import('../profiles/SettingsPage')) },
      { path: 'signin', lazy: localized(() => import('../account/SignInPage')) },
      { path: 'signin/recovery', lazy: localized(() => import('../account/RecoveryPage')) },
      { path: 'account', lazy: localized(() => import('../account/AccountPage')) },
      { path: 'account/backup', lazy: localized(() => import('../account/BackupPage')) },
      { path: 'community', lazy: localized(() => import('../community/CommunityPage')) },
      { path: 'community/new', lazy: localized(() => import('../community/NewMapathonPage')) },
      { path: 'community/review', lazy: localized(() => import('../community/ReviewPage')) },
      { path: 'mapathon/:id', lazy: localized(() => import('../community/MapathonPage')) },
      { path: 'audit/:taskId', lazy: localized(() => import('../community/AuditPage')) },
      { path: 'console/*', lazy: localized(() => import('../console/ConsolePage')) },
      { path: 'about/coverage', lazy: localized(() => import('../trust/CoveragePage')) },
      { path: 'about/data', lazy: localized(() => import('../trust/DataPage')) },
      { path: 'privacy', lazy: localized(() => import('../trust/PrivacyPage')) },
      { path: 'safety', lazy: localized(() => import('../trust/SafetyPage')) },
      { path: '*', Component: withLocale(NotFoundPage) },
    ],
  },
];
