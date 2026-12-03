import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_DATE, generateSeedData, type SeedDatabase } from '@/data/seedData';
import type {
  AlertItem,
  AppSettings,
  AuditLogEntry,
  ConfirmationCase,
  EntryEvent,
  Lane,
  PageId,
  PeakWindow,
  RiskFlag,
  ShiftCode,
  ShiftFilter,
  UserRole,
  Worker
} from '@/types/screening';

const ROLE_PAGES: Record<UserRole, PageId[]> = {
  'Gate Guard': ['live-gate', 'lanes-devices'],
  'Gate Supervisor': ['live-gate', 'confirmations', 'peak-mode', 'workers', 'risk-sampling', 'lanes-devices'],
  'Safety Officer': ['live-gate', 'confirmations', 'workers', 'risk-sampling', 'lanes-devices', 'analytics', 'audit-log'],
  'HR/Contractor Cell': ['workers', 'risk-sampling', 'confirmations', 'analytics'],
  'Security Head': ['live-gate', 'confirmations', 'peak-mode', 'workers', 'risk-sampling', 'lanes-devices', 'analytics', 'audit-log'],
  'System Admin': ['live-gate', 'confirmations', 'peak-mode', 'workers', 'risk-sampling', 'lanes-devices', 'analytics', 'audit-log', 'settings'],
  Auditor: ['live-gate', 'confirmations', 'peak-mode', 'workers', 'risk-sampling', 'lanes-devices', 'analytics', 'audit-log', 'settings']
};

export const ALL_ROLES: UserRole[] = [
  'Gate Guard',
  'Gate Supervisor',
  'Safety Officer',
  'HR/Contractor Cell',
  'Security Head',
  'System Admin',
  'Auditor'
];

export function getCurrentShiftIst(): ShiftCode {
  const istStr = new Date().toLocaleTimeString('en-GB', { hour12: false, timeZone: 'Asia/Kolkata' });
  const hh = Number(istStr.slice(0, 2));
  if (hh >= 6 && hh < 14) return 'A';
  if (hh >= 14 && hh < 22) return 'B';
  return 'C';
}

function nowIstStamp(): string {
  const d = new Date();
  const datePart = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const timePart = d.toLocaleTimeString('en-GB', { hour12: false, timeZone: 'Asia/Kolkata' });
  return `${datePart} ${timePart}`;
}

export interface ToastMessage {
  id: string;
  text: string;
  kind: 'success' | 'error' | 'warning' | 'info';
}

interface AppContextValue {
  db: SeedDatabase;
  workerMap: Map<string, Worker>;
  selectedDate: string;
  setSelectedDate: (d: string) => void;
  selectedShift: ShiftFilter;
  setSelectedShift: (s: ShiftFilter) => void;
  selectedGate: string;
  setSelectedGate: (g: string) => void;
  currentRole: UserRole;
  setCurrentRole: (r: UserRole) => void;
  activePage: PageId;
  setActivePage: (p: PageId) => void;
  allowedPages: PageId[];
  isReadOnly: boolean;
  toasts: ToastMessage[];
  pushToast: (text: string, kind?: ToastMessage['kind']) => void;
  // Filtered views
  visibleEvents: EntryEvent[];
  unacknowledgedAlerts: AlertItem[];
  // Replay state
  isReplaying: boolean;
  replayProgress: { current: number; total: number; simTime: string };
  startShiftAReplay: () => void;
  stopReplay: () => void;
  // Actions
  addEntryEvent: (evt: EntryEvent) => void;
  acknowledgeAlert: (alertId: string) => void;
  manualOverrideLane: (laneId: string, state: 'OPEN' | 'HOLD' | 'AUTO', reason: string) => void;
  sendToConfirmation: (eventId: string) => void;
  updateConfirmation: (
    confirmationId: string,
    patch: Partial<ConfirmationCase> & { blockWorker?: boolean; createFlag?: boolean }
  ) => void;
  requestPeakMode: (lanes: string[], durationMin: number, reason: string) => void;
  approvePeakMode: (peakId: string, approverName: string) => { ok: boolean; error?: string };
  rejectPeakMode: (peakId: string, approverName: string, reason: string) => void;
  endPeakModeNow: (peakId: string) => void;
  addRiskFlag: (workerId: string, reason: RiskFlag['reason'], validUntil: string) => void;
  removeRiskFlag: (flagId: string) => void;
  redrawShiftSample: (shift: ShiftCode) => void;
  deactivateWorker: (workerId: string, reason: string) => void;
  bulkImportWorkers: (rows: Array<Partial<Worker>>) => { added: number; errors: string[] };
  retryDeviceSync: (workerId: string, laneId: string) => void;
  updateLane: (laneId: string, patch: Partial<Lane>) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  resetPrototypeData: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<SeedDatabase>(() => generateSeedData());
  const [selectedDate, setSelectedDate] = useState<string>(DEFAULT_DATE);
  const [selectedShift, setSelectedShift] = useState<ShiftFilter>(() => getCurrentShiftIst());
  const [selectedGate, setSelectedGate] = useState<string>('Gate 1');
  const [currentRole, setCurrentRoleState] = useState<UserRole>('Security Head');
  const [activePage, setActivePage] = useState<PageId>('live-gate');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Shift A 10x Replay state
  const [isReplaying, setIsReplaying] = useState(false);
  const [replayEvents, setReplayEvents] = useState<EntryEvent[]>([]);
  const [replayProgress, setReplayProgress] = useState({ current: 0, total: 0, simTime: '' });
  const replayTimerRef = useRef<number | null>(null);

  const pushToast = useCallback((text: string, kind: ToastMessage['kind'] = 'info') => {
    const id = `T-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, text, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const isReadOnly = currentRole === 'Auditor';
  const allowedPages = useMemo(() => ROLE_PAGES[currentRole], [currentRole]);

  const setCurrentRole = useCallback(
    (role: UserRole) => {
      setCurrentRoleState(role);
      const allowed = ROLE_PAGES[role];
      if (!allowed.includes(activePage)) {
        setActivePage(allowed[0]);
      }
      pushToast(`Switched demo role to ${role}`, 'info');
    },
    [activePage, pushToast]
  );

  const workerMap = useMemo(() => {
    const map = new Map<string, Worker>();
    for (const w of db.workers) map.set(w.worker_id, w);
    return map;
  }, [db.workers]);

  const appendAudit = useCallback(
    (prevAudit: AuditLogEntry[], action: string, object: string, before: string, after: string, reason: string) => {
      const entry: AuditLogEntry = {
        audit_id: `AUD-${String(prevAudit.length + 1).padStart(3, '0')}`,
        time: nowIstStamp(),
        actor: `${currentRole} (Demo)`,
        action,
        object,
        before,
        after,
        reason
      };
      return [entry, ...prevAudit];
    },
    [currentRole]
  );

  // Visible events respect replay or global date/shift filter
  const visibleEvents = useMemo(() => {
    if (isReplaying) return replayEvents;
    return db.entry_events.filter((e) => {
      if (selectedDate && e.shift_date !== selectedDate) return false;
      if (selectedShift !== 'All' && e.shift !== selectedShift) return false;
      return true;
    });
  }, [db.entry_events, isReplaying, replayEvents, selectedDate, selectedShift]);

  const unacknowledgedAlerts = useMemo(
    () => db.alerts.filter((a) => !a.acknowledged),
    [db.alerts]
  );

  // Shift A 10x Replay
  const stopReplay = useCallback(() => {
    if (replayTimerRef.current) {
      window.clearInterval(replayTimerRef.current);
      replayTimerRef.current = null;
    }
    setIsReplaying(false);
    pushToast('Shift A replay stopped.', 'info');
  }, [pushToast]);

  const startShiftAReplay = useCallback(() => {
    if (replayTimerRef.current) window.clearInterval(replayTimerRef.current);
    const shiftASorted = db.entry_events
      .filter((e) => e.shift === 'A' && e.shift_date === DEFAULT_DATE)
      .slice()
      .sort((a, b) => a.time.localeCompare(b.time));

    setSelectedDate(DEFAULT_DATE);
    setSelectedShift('A');
    setIsReplaying(true);
    setReplayEvents([]);
    setReplayProgress({ current: 0, total: shiftASorted.length, simTime: shiftASorted[0]?.time.slice(11, 19) || '05:30:00' });

    let cursor = 0;
    const batchSize = 18; // ~10x visual stream (~100 batches over ~10s)
    replayTimerRef.current = window.setInterval(() => {
      const nextEnd = Math.min(shiftASorted.length, cursor + batchSize);
      const slice = shiftASorted.slice(cursor, nextEnd).reverse();
      setReplayEvents((prev) => [...slice, ...prev]);
      const last = shiftASorted[nextEnd - 1];
      setReplayProgress({
        current: nextEnd,
        total: shiftASorted.length,
        simTime: last ? last.time.slice(11, 19) : '06:08:00'
      });
      cursor = nextEnd;
      if (cursor >= shiftASorted.length) {
        if (replayTimerRef.current) window.clearInterval(replayTimerRef.current);
        replayTimerRef.current = null;
        setIsReplaying(false);
        pushToast('Shift A arrival window replay complete.', 'success');
      }
    }, 100);
  }, [db.entry_events, pushToast]);

  useEffect(() => {
    return () => {
      if (replayTimerRef.current) window.clearInterval(replayTimerRef.current);
    };
  }, []);

  // Peak mode auto-revert checker every 1s
  useEffect(() => {
    const id = window.setInterval(() => {
      const nowStr = nowIstStamp();
      setDb((prev) => {
        const active = prev.peak_windows.find((p) => p.status === 'ACTIVE');
        if (!active || active.end > nowStr) return prev;
        return {
          ...prev,
          peak_windows: prev.peak_windows.map((p) =>
            p.peak_id === active.peak_id ? { ...p, status: 'COMPLETED' } : p
          ),
          lanes: prev.lanes.map((l) =>
            l.lane_type === 'entry' ? { ...l, current_role: 'test' } : l
          ),
          audit_log: [
            {
              audit_id: `AUD-${String(prev.audit_log.length + 1).padStart(3, '0')}`,
              time: nowStr,
              actor: 'System Auto-Revert',
              action: 'PEAK_MODE_AUTO_REVERTED',
              object: active.peak_id,
              before: 'ACTIVE',
              after: 'COMPLETED (All entry lanes test)',
              reason: 'Peak window duration elapsed'
            },
            ...prev.audit_log
          ]
        };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const addEntryEvent = useCallback(
    (evt: EntryEvent) => {
      if (isReadOnly) return pushToast('Auditor role is read-only.', 'warning');
      setDb((prev) => ({
        ...prev,
        entry_events: [evt, ...prev.entry_events],
        audit_log: appendAudit(
          prev.audit_log,
          'ENTRY_EVENT_ADDED',
          evt.event_id,
          '-',
          `${evt.person_id} · ${evt.lane_id} · ${evt.device_decision}`,
          'Added entry event from Live Gate Monitor'
        )
      }));
      pushToast(`Added entry event ${evt.event_id} (${evt.person_id}).`, 'success');
    },
    [appendAudit, isReadOnly, pushToast]
  );

  const acknowledgeAlert = useCallback(
    (alertId: string) => {
      if (isReadOnly) return pushToast('Auditor role is read-only.', 'warning');
      setDb((prev) => ({
        ...prev,
        alerts: prev.alerts.map((a) => (a.id === alertId ? { ...a, acknowledged: true } : a)),
        audit_log: appendAudit(prev.audit_log, 'ALERT_ACKNOWLEDGED', alertId, 'OPEN', 'ACKNOWLEDGED', 'Operator reviewed alert')
      }));
      pushToast(`Alert ${alertId} acknowledged.`, 'success');
    },
    [appendAudit, isReadOnly, pushToast]
  );

  const manualOverrideLane = useCallback(
    (laneId: string, state: 'OPEN' | 'HOLD' | 'AUTO', reason: string) => {
      if (isReadOnly) return pushToast('Auditor role is read-only.', 'warning');
      if (!reason.trim()) return pushToast('Reason is required for manual override.', 'error');
      setDb((prev) => {
        const lane = prev.lanes.find((l) => l.lane_id === laneId);
        return {
          ...prev,
          lanes: prev.lanes.map((l) => (l.lane_id === laneId ? { ...l, manual_override_state: state } : l)),
          audit_log: appendAudit(
            prev.audit_log,
            `LANE_MANUAL_OVERRIDE_${state}`,
            laneId,
            lane?.manual_override_state || 'AUTO',
            state,
            reason
          )
        };
      });
      pushToast(`${laneId} override set to ${state}.`, 'warning');
    },
    [appendAudit, isReadOnly, pushToast]
  );

  const sendToConfirmation = useCallback(
    (eventId: string) => {
      if (isReadOnly) return pushToast('Auditor role is read-only.', 'warning');
      setDb((prev) => {
        const evt = prev.entry_events.find((e) => e.event_id === eventId);
        if (!evt) return prev;
        if (prev.confirmations.some((c) => c.event_id === eventId)) {
          pushToast('Confirmation case already exists for this event.', 'info');
          return prev;
        }
        const newConf: ConfirmationCase = {
          confirmation_id: `CONF-${String(prev.confirmations.length + 1).padStart(4, '0')}`,
          event_id: evt.event_id,
          worker_id: evt.person_id,
          confirmation_lane: prev.confirmations.length % 2 === 0 ? 'CONF-01' : 'CONF-02',
          screening_value: evt.alcohol_value ?? 0.055,
          evidential_result: null,
          retest_result: null,
          outcome: 'OPEN',
          officer: `${currentRole}`,
          notes: 'Sent to confirmation queue from Live Gate Monitor.',
          clms_case_id: null,
          closed_at: null,
          created_at: nowIstStamp(),
          retest_started_at: null
        };
        pushToast(`Created ${newConf.confirmation_id} for ${evt.person_id}.`, 'success');
        return {
          ...prev,
          confirmations: [newConf, ...prev.confirmations],
          audit_log: appendAudit(prev.audit_log, 'SENT_TO_CONFIRMATION', evt.event_id, 'HOLD', newConf.confirmation_id, 'Escalated for evidential check')
        };
      });
    },
    [appendAudit, currentRole, isReadOnly, pushToast]
  );

  const updateConfirmation = useCallback(
    (
      confirmationId: string,
      patch: Partial<ConfirmationCase> & { blockWorker?: boolean; createFlag?: boolean }
    ) => {
      if (isReadOnly) return pushToast('Auditor role is read-only.', 'warning');
      setDb((prev) => {
        const target = prev.confirmations.find((c) => c.confirmation_id === confirmationId);
        if (!target) return prev;
        const now = nowIstStamp();
        const isConfirmed = patch.outcome === 'CONFIRMED_POSITIVE';
        const clmsId = isConfirmed ? target.clms_case_id || `CLMS-2026-${Math.floor(1000 + Math.random() * 9000)}` : patch.clms_case_id ?? target.clms_case_id;

        const updatedConfs = prev.confirmations.map((c) =>
          c.confirmation_id === confirmationId
            ? {
                ...c,
                ...patch,
                clms_case_id: clmsId,
                closed_at: patch.outcome === 'CONFIRMED_POSITIVE' || patch.outcome === 'CLEARED' ? now : c.closed_at
              }
            : c
        );

        let updatedFlags = prev.risk_flags;
        let updatedWorkers = prev.workers;
        if (isConfirmed) {
          const newFlag: RiskFlag = {
            flag_id: `RF-${String(prev.risk_flags.length + 1).padStart(4, '0')}`,
            worker_id: target.worker_id,
            reason: 'Baseline positive',
            set_by: currentRole,
            set_at: now,
            valid_until: '2026-12-31 23:59:59'
          };
          updatedFlags = [newFlag, ...prev.risk_flags];
          const evt = prev.entry_events.find((e) => e.event_id === target.event_id);
          updatedWorkers = prev.workers.map((w) =>
            w.worker_id === target.worker_id ? { ...w, blocked_for_shift: evt?.shift || 'B' } : w
          );
        }

        return {
          ...prev,
          confirmations: updatedConfs,
          risk_flags: updatedFlags,
          workers: updatedWorkers,
          audit_log: appendAudit(
            prev.audit_log,
            `CONFIRMATION_${patch.outcome || 'UPDATED'}`,
            confirmationId,
            target.outcome,
            patch.outcome || target.outcome,
            patch.notes || target.notes
          )
        };
      });
      pushToast(`Updated confirmation case ${confirmationId}.`, 'success');
    },
    [appendAudit, currentRole, isReadOnly, pushToast]
  );

  const requestPeakMode = useCallback(
    (selectedLanes: string[], durationMin: number, reason: string) => {
      if (isReadOnly) return pushToast('Auditor role is read-only.', 'warning');
      if (selectedLanes.length > 4) {
        return pushToast('At least half of the 8 entry lanes must remain test lanes.', 'error');
      }
      if (!reason.trim()) return pushToast('Reason is required.', 'error');
      const now = nowIstStamp();
      const newWin: PeakWindow = {
        peak_id: `PEAK-${Date.now().toString().slice(-4)}`,
        requested_by: `${currentRole} (P. Das)`,
        requested_at: now,
        approved_by: null,
        decided_at: null,
        lanes: selectedLanes,
        start: now,
        end: now,
        duration_min: durationMin,
        reason,
        status: 'PENDING',
        refusals_redirected: 0
      };
      setDb((prev) => ({
        ...prev,
        peak_windows: [newWin, ...prev.peak_windows],
        audit_log: appendAudit(prev.audit_log, 'PEAK_MODE_REQUESTED', newWin.peak_id, 'NORMAL', 'PENDING', reason)
      }));
      pushToast(`Peak Mode ${newWin.peak_id} requested. Switch to Security Head to approve.`, 'info');
    },
    [appendAudit, currentRole, isReadOnly, pushToast]
  );

  const approvePeakMode = useCallback(
    (peakId: string, approverName: string): { ok: boolean; error?: string } => {
      if (isReadOnly) return { ok: false, error: 'Auditor role is read-only.' };
      if (currentRole !== 'Security Head' && currentRole !== 'System Admin') {
        return { ok: false, error: 'Only Security Head (or System Admin) can approve Peak Mode.' };
      }
      const win = db.peak_windows.find((p) => p.peak_id === peakId);
      if (!win) return { ok: false, error: 'Window not found.' };
      if (approverName.trim().toLowerCase() === win.requested_by.toLowerCase()) {
        return { ok: false, error: 'Approval blocked: Security Head cannot be the same person who requested Peak Mode.' };
      }

      const startMs = Date.now();
      const endMs = startMs + win.duration_min * 60000;
      const toIst = (ms: number) => {
        const d = new Date(ms);
        return `${d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })} ${d.toLocaleTimeString('en-GB', { hour12: false, timeZone: 'Asia/Kolkata' })}`;
      };
      const startStr = toIst(startMs);
      const endStr = toIst(endMs);

      setDb((prev) => ({
        ...prev,
        peak_windows: prev.peak_windows.map((p) =>
          p.peak_id === peakId
            ? { ...p, status: 'ACTIVE', approved_by: approverName, decided_at: startStr, start: startStr, end: endStr }
            : p.status === 'ACTIVE'
              ? { ...p, status: 'ENDED_EARLY' }
              : p
        ),
        lanes: prev.lanes.map((l) =>
          l.lane_type === 'entry'
            ? { ...l, current_role: win.lanes.includes(l.lane_id) ? 'face_only' : 'test' }
            : l
        ),
        audit_log: appendAudit(prev.audit_log, 'PEAK_MODE_APPROVED', peakId, 'PENDING', `ACTIVE (${win.duration_min}m)`, win.reason)
      }));
      pushToast(`Peak Mode ${peakId} ACTIVE for ${win.duration_min} min.`, 'success');
      return { ok: true };
    },
    [appendAudit, currentRole, db.peak_windows, isReadOnly, pushToast]
  );

  const rejectPeakMode = useCallback(
    (peakId: string, approverName: string, reason: string) => {
      if (isReadOnly) return pushToast('Auditor role is read-only.', 'warning');
      setDb((prev) => ({
        ...prev,
        peak_windows: prev.peak_windows.map((p) =>
          p.peak_id === peakId ? { ...p, status: 'REJECTED', approved_by: approverName, decided_at: nowIstStamp() } : p
        ),
        audit_log: appendAudit(prev.audit_log, 'PEAK_MODE_REJECTED', peakId, 'PENDING', 'REJECTED', reason || 'Rejected by Security Head')
      }));
      pushToast(`Peak Mode request ${peakId} rejected.`, 'warning');
    },
    [appendAudit, isReadOnly, pushToast]
  );

  const endPeakModeNow = useCallback(
    (peakId: string) => {
      if (isReadOnly) return pushToast('Auditor role is read-only.', 'warning');
      setDb((prev) => ({
        ...prev,
        peak_windows: prev.peak_windows.map((p) =>
          p.peak_id === peakId ? { ...p, status: 'ENDED_EARLY', end: nowIstStamp() } : p
        ),
        lanes: prev.lanes.map((l) => (l.lane_type === 'entry' ? { ...l, current_role: 'test' } : l)),
        audit_log: appendAudit(prev.audit_log, 'PEAK_MODE_ENDED_EARLY', peakId, 'ACTIVE', 'ENDED_EARLY', 'Ended manually by operator')
      }));
      pushToast('Peak Mode ended; all entry lanes reverted to test.', 'success');
    },
    [appendAudit, isReadOnly, pushToast]
  );

  const addRiskFlag = useCallback(
    (workerId: string, reason: RiskFlag['reason'], validUntil: string) => {
      if (isReadOnly) return pushToast('Auditor role is read-only.', 'warning');
      const newFlag: RiskFlag = {
        flag_id: `RF-${String(db.risk_flags.length + 1).padStart(4, '0')}`,
        worker_id: workerId,
        reason,
        set_by: currentRole,
        set_at: nowIstStamp(),
        valid_until: validUntil || '2026-12-31 23:59:59'
      };
      setDb((prev) => ({
        ...prev,
        risk_flags: [newFlag, ...prev.risk_flags],
        audit_log: appendAudit(prev.audit_log, 'RISK_FLAG_ADDED', workerId, 'NONE', `${newFlag.flag_id} (${reason})`, reason)
      }));
      pushToast(`Risk flag ${newFlag.flag_id} added for ${workerId}.`, 'warning');
    },
    [appendAudit, currentRole, db.risk_flags.length, isReadOnly, pushToast]
  );

  const removeRiskFlag = useCallback(
    (flagId: string) => {
      if (isReadOnly) return pushToast('Auditor role is read-only.', 'warning');
      setDb((prev) => ({
        ...prev,
        risk_flags: prev.risk_flags.filter((f) => f.flag_id !== flagId),
        audit_log: appendAudit(prev.audit_log, 'RISK_FLAG_REMOVED', flagId, 'ACTIVE', 'REMOVED', 'Flag cleared')
      }));
      pushToast(`Removed risk flag ${flagId}.`, 'success');
    },
    [appendAudit, isReadOnly, pushToast]
  );

  const redrawShiftSample = useCallback(
    (shift: ShiftCode) => {
      if (isReadOnly) return pushToast('Auditor role is read-only.', 'warning');
      setDb((prev) => {
        const activeFlagged = new Set(prev.risk_flags.filter((f) => f.valid_until >= DEFAULT_DATE).map((f) => f.worker_id));
        const eligible = prev.workers.filter((w) => w.shift === shift && w.active && w.high_risk_role === 'N' && !activeFlagged.has(w.worker_id));
        const targetCount = Math.round((eligible.length * prev.settings.peak_sample_pct) / 100);
        const shuffled = [...eligible].sort(() => Math.random() - 0.5).slice(0, targetCount);
        const newSamples = shuffled.map((w, i) => ({
          sample_id: `SMP-${shift}-${Date.now().toString().slice(-4)}-${i}`,
          shift_date: selectedDate,
          shift,
          worker_id: w.worker_id
        }));
        const keptOther = prev.shift_samples.filter((s) => !(s.shift === shift && s.shift_date === selectedDate));
        return {
          ...prev,
          shift_samples: [...newSamples, ...keptOther],
          audit_log: appendAudit(prev.audit_log, 'SHIFT_SAMPLE_REDRAWN', `Shift ${shift}`, '-', `${newSamples.length} workers (${prev.settings.peak_sample_pct}%)`, 'Manual shift sample redraw')
        };
      });
      pushToast(`Redrew 25% random sample for Shift ${shift}.`, 'success');
    },
    [appendAudit, isReadOnly, pushToast, selectedDate]
  );

  const deactivateWorker = useCallback(
    (workerId: string, reason: string) => {
      if (isReadOnly) return pushToast('Auditor role is read-only.', 'warning');
      setDb((prev) => ({
        ...prev,
        workers: prev.workers.map((w) => (w.worker_id === workerId ? { ...w, active: false } : w)),
        audit_log: appendAudit(prev.audit_log, 'WORKER_DEACTIVATED', workerId, 'ACTIVE', 'INACTIVE', reason)
      }));
      pushToast(`Worker ${workerId} deactivated.`, 'warning');
    },
    [appendAudit, isReadOnly, pushToast]
  );

  const bulkImportWorkers = useCallback(
    (rows: Array<Partial<Worker>>) => {
      if (isReadOnly) {
        pushToast('Auditor role is read-only.', 'warning');
        return { added: 0, errors: ['Read-only role'] };
      }
      const errors: string[] = [];
      const valid: Worker[] = [];
      rows.forEach((r, idx) => {
        if (!r.worker_id || !r.name || !r.department) {
          errors.push(`Row ${idx + 1}: Missing worker_id, name, or department`);
          return;
        }
        valid.push({
          worker_id: r.worker_id,
          name: r.name,
          worker_type: r.worker_type === 'Employee' ? 'Employee' : 'Contractor',
          employee_or_contractor_code: r.employee_or_contractor_code || r.worker_id,
          contractor_firm: r.contractor_firm || 'Steel Plant Direct',
          department: r.department,
          role: r.role || 'Operator',
          high_risk_role: r.high_risk_role === 'Y' ? 'Y' : 'N',
          shift: (r.shift as ShiftCode) || 'A',
          consent_given: r.consent_given !== false,
          enrolled_on_devices: true,
          active: true
        });
      });
      if (valid.length > 0) {
        setDb((prev) => ({
          ...prev,
          workers: [...valid, ...prev.workers],
          audit_log: appendAudit(prev.audit_log, 'WORKERS_CSV_IMPORT', 'Roster', '-', `${valid.length} workers added`, 'Bulk CSV import')
        }));
        pushToast(`Imported ${valid.length} worker(s).`, 'success');
      }
      return { added: valid.length, errors };
    },
    [appendAudit, isReadOnly, pushToast]
  );

  const retryDeviceSync = useCallback(
    (workerId: string, laneId: string) => {
      if (isReadOnly) return pushToast('Auditor role is read-only.', 'warning');
      setDb((prev) => ({
        ...prev,
        device_sync: prev.device_sync.map((s) =>
          s.worker_id === workerId && s.lane_id === laneId
            ? { ...s, status: 'synced', last_error: null, updated_at: nowIstStamp() }
            : s
        ),
        workers: prev.workers.map((w) =>
          w.worker_id === workerId ? { ...w, enrolled_on_devices: true } : w
        ),
        audit_log: appendAudit(prev.audit_log, 'DEVICE_SYNC_RETRIED', `${workerId} -> ${laneId}`, 'failed', 'synced', 'Manual retry succeeded')
      }));
      pushToast(`Synced ${workerId} to ${laneId}.`, 'success');
    },
    [appendAudit, isReadOnly, pushToast]
  );

  const updateLane = useCallback(
    (laneId: string, patch: Partial<Lane>) => {
      if (isReadOnly) return pushToast('Auditor role is read-only.', 'warning');
      setDb((prev) => ({
        ...prev,
        lanes: prev.lanes.map((l) => (l.lane_id === laneId ? { ...l, ...patch } : l)),
        audit_log: appendAudit(prev.audit_log, 'LANE_CONFIG_UPDATED', laneId, '-', JSON.stringify(patch), 'Lane updated in Console')
      }));
      pushToast(`Updated ${laneId}.`, 'success');
    },
    [appendAudit, isReadOnly, pushToast]
  );

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      if (isReadOnly) return pushToast('Auditor role is read-only.', 'warning');
      setDb((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
        audit_log: appendAudit(prev.audit_log, 'SETTINGS_UPDATED', 'Global Policy', String(prev.settings.policy_threshold_mg_per_L), String(patch.policy_threshold_mg_per_L ?? prev.settings.policy_threshold_mg_per_L), 'Policy settings updated')
      }));
      pushToast('Plant screening settings updated.', 'success');
    },
    [appendAudit, isReadOnly, pushToast]
  );

  const resetPrototypeData = useCallback(() => {
    setDb(generateSeedData());
    setIsReplaying(false);
    pushToast('Reset prototype state to seeded baseline.', 'info');
  }, [pushToast]);

  const value: AppContextValue = {
    db,
    workerMap,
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
    toasts,
    pushToast,
    visibleEvents,
    unacknowledgedAlerts,
    isReplaying,
    replayProgress,
    startShiftAReplay,
    stopReplay,
    addEntryEvent,
    acknowledgeAlert,
    manualOverrideLane,
    sendToConfirmation,
    updateConfirmation,
    requestPeakMode,
    approvePeakMode,
    rejectPeakMode,
    endPeakModeNow,
    addRiskFlag,
    removeRiskFlag,
    redrawShiftSample,
    deactivateWorker,
    bulkImportWorkers,
    retryDeviceSync,
    updateLane,
    updateSettings,
    resetPrototypeData
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
