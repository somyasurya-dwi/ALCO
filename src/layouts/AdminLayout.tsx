import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Check,
  Cpu,
  FileText,
  Flag,
  Menu,
  Scale,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
  Zap
} from 'lucide-react';
import { ALL_ROLES, useApp } from '@/context/AppContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import type { PageId, ShiftFilter, UserRole } from '@/types/screening';

interface NavGroup {
  group: string;
  items: Array<{ id: PageId; label: string; icon: React.ComponentType<{ className?: string }> }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    group: 'During the shift',
    items: [
      { id: 'live-gate', label: 'Live Gate Monitor', icon: Activity },
      { id: 'confirmations', label: 'Holds & Confirmations', icon: ShieldAlert },
      { id: 'peak-mode', label: 'Peak Mode', icon: Zap }
    ]
  },
  {
    group: 'People',
    items: [
      { id: 'workers', label: 'Workers & Enrolment', icon: Users },
      { id: 'risk-sampling', label: 'Risk Flags & Sampling', icon: Flag }
    ]
  },
  {
    group: 'Hardware & Compliance',
    items: [
      { id: 'lanes-devices', label: 'Lanes & Devices', icon: Cpu },
      { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
      { id: 'audit-log', label: 'Audit Log', icon: FileText },
      { id: 'settings', label: 'Settings', icon: Settings }
    ]
  }
];

export function AdminLayout({ children }: { children: React.ReactNode }) {
  const {
    selectedDate,
    setSelectedDate,
    selectedShift,
    setSelectedShift,
    selectedGate,
    setSelectedGate,
    currentRole,
    setCurrentRole,
    activePage,
    setActivePage,
    allowedPages,
    isReadOnly,
    unacknowledgedAlerts,
    acknowledgeAlert,
    toasts
  } = useApp();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [istClock, setIstClock] = useState('');

  useEffect(() => {
    const tick = () => {
      setIstClock(
        new Date().toLocaleTimeString('en-GB', { hour12: false, timeZone: 'Asia/Kolkata' }) + ' IST'
      );
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Fixed Steel Navy Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-[#082039] bg-[#0b2a4a] text-slate-100 transition-transform lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-1 w-full bg-gradient-to-r from-blue-500 via-sky-400 to-amber-500" />
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-blue-400/30 bg-blue-500/20 text-sky-300">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-bold tracking-wide text-white">Alcohol Screening Admin</div>
              <div className="font-mono text-[10px] text-blue-200">STEEL PLANT · GATE 1</div>
            </div>
          </div>
          <button
            type="button"
            className="rounded p-1 text-blue-200 hover:bg-white/10 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {NAV_GROUPS.map((grp) => {
            const visibleItems = grp.items.filter((it) => allowedPages.includes(it.id));
            if (visibleItems.length === 0) return null;
            return (
              <div key={grp.group}>
                <div className="mb-1.5 px-2.5 font-mono text-[10px] font-bold uppercase tracking-wider text-blue-300/80">
                  {grp.group}
                </div>
                <div className="space-y-1">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const active = activePage === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActivePage(item.id);
                          setSidebarOpen(false);
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                          active
                            ? 'border-l-2 border-sky-400 bg-blue-600/35 text-white font-semibold'
                            : 'text-slate-300 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-sky-300' : 'text-slate-400'}`} />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-white/10 bg-black/20 px-4 py-3 text-[11px] text-slate-300">
          <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
            <Scale className="h-3.5 w-3.5" />
            <span>Terminals Decide Locally</span>
          </div>
          <p className="mt-0.5 text-[10px] text-slate-400">
            Seeded prototype · Unit: mg/L (×210 mg/100 mL)
          </p>
        </div>
      </aside>

      {/* Global Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white lg:pl-64">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-md border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                <span className="text-[11px] font-semibold text-slate-500">Date</span>
                <Input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="h-7 w-32 text-[11px]"
                />
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[11px] font-semibold text-slate-500">Shift</span>
                <div className="inline-flex rounded-md border border-slate-300 bg-slate-50 p-0.5">
                  {(['A', 'B', 'C', 'All'] as ShiftFilter[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSelectedShift(s)}
                      className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
                        selectedShift === s
                          ? 'bg-[#0b2a4a] text-white'
                          : 'text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[11px] font-semibold text-slate-500">Gate</span>
                <Select
                  value={selectedGate}
                  onChange={(e) => setSelectedGate(e.target.value)}
                  className="h-7 w-24 text-[11px]"
                >
                  <option value="Gate 1">Gate 1</option>
                </Select>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isReadOnly && <Badge variant="warning">AUDITOR · READ-ONLY</Badge>}

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500">Role (Demo):</span>
              <Select
                value={currentRole}
                onChange={(e) => setCurrentRole(e.target.value as UserRole)}
                className="h-7 w-40 text-[11px] font-semibold text-[#0b2a4a]"
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </Select>
            </div>

            {/* Alert Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setBellOpen((o) => !o)}
                className="relative flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                aria-label="Alerts"
              >
                <Bell className="h-4 w-4" />
                {unacknowledgedAlerts.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold text-white">
                    {unacknowledgedAlerts.length}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-lg border border-slate-200 bg-white p-3 shadow-xl">
                  <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-1.5">
                    <span className="text-xs font-bold text-slate-900">
                      Active Alerts ({unacknowledgedAlerts.length})
                    </span>
                    <button
                      type="button"
                      className="text-[11px] text-slate-500 hover:text-slate-800"
                      onClick={() => setBellOpen(false)}
                    >
                      Close
                    </button>
                  </div>
                  <div className="max-h-72 space-y-2 overflow-y-auto">
                    {unacknowledgedAlerts.length === 0 ? (
                      <div className="py-4 text-center text-xs text-slate-500">All alerts acknowledged.</div>
                    ) : (
                      unacknowledgedAlerts.map((a) => (
                        <div
                          key={a.id}
                          className={`rounded-md border p-2 text-xs ${
                            a.severity === 'critical'
                              ? 'border-red-200 bg-red-50'
                              : 'border-amber-200 bg-amber-50'
                          }`}
                        >
                          <div className="font-semibold text-slate-900">{a.title}</div>
                          <div className="mt-0.5 text-[11px] text-slate-600">{a.detail}</div>
                          <div className="mt-1.5 flex items-center justify-between">
                            <span className="font-mono text-[10px] text-slate-500">{a.time.slice(11, 19)} IST</span>
                            {!isReadOnly && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => acknowledgeAlert(a.id)}
                                className="h-6 px-2 text-[10px]"
                              >
                                <Check className="h-3 w-3" /> Acknowledge
                              </Button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-700">
              {istClock}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="lg:pl-64">
        <div className="mx-auto max-w-[1440px] p-4 md:p-6">{children}</div>
      </main>

      {/* Toast Notifications */}
      <div className="fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-lg border bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 shadow-lg ${
              t.kind === 'error'
                ? 'border-l-4 border-slate-200 border-l-red-600'
                : t.kind === 'warning'
                  ? 'border-l-4 border-slate-200 border-l-amber-500'
                  : t.kind === 'success'
                    ? 'border-l-4 border-slate-200 border-l-emerald-600'
                    : 'border-l-4 border-slate-200 border-l-blue-600'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
