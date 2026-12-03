import React from 'react';
import { AppProvider, useApp } from '@/context/AppContext';
import { AdminLayout } from '@/layouts/AdminLayout';
import { LiveGateMonitorPage } from '@/pages/LiveGateMonitorPage';
import { ConfirmationsPage } from '@/pages/ConfirmationsPage';
import { PeakModePage } from '@/pages/PeakModePage';
import { WorkersPage } from '@/pages/WorkersPage';
import { RiskFlagsSamplingPage } from '@/pages/RiskFlagsSamplingPage';
import { LanesDevicesPage } from '@/pages/LanesDevicesPage';
import { AnalyticsReportsPage } from '@/pages/AnalyticsReportsPage';
import { AuditLogPage } from '@/pages/AuditLogPage';
import { SettingsPage } from '@/pages/SettingsPage';

function PageRouter() {
  const { activePage } = useApp();

  switch (activePage) {
    case 'live-gate':
      return <LiveGateMonitorPage />;
    case 'confirmations':
      return <ConfirmationsPage />;
    case 'peak-mode':
      return <PeakModePage />;
    case 'workers':
      return <WorkersPage />;
    case 'risk-sampling':
      return <RiskFlagsSamplingPage />;
    case 'lanes-devices':
      return <LanesDevicesPage />;
    case 'analytics':
      return <AnalyticsReportsPage />;
    case 'audit-log':
      return <AuditLogPage />;
    case 'settings':
      return <SettingsPage />;
    default:
      return <LiveGateMonitorPage />;
  }
}

export default function App() {
  return (
    <AppProvider>
      <AdminLayout>
        <PageRouter />
      </AdminLayout>
    </AppProvider>
  );
}
