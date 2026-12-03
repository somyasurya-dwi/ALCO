import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Clock,
  FileSpreadsheet,
  Play,
  Plus,
  Send,
  ShieldAlert,
  Square,
  UserCheck,
  Wrench
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { EXCEL_ENTRY_ROWS } from '@/data/excelEntryEvents';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select, Textarea } from '@/components/ui/input';
import { formatIstTime, formatMgL, mgLToBac100ml } from '@/lib/utils';
import type { DeviceDecision, EntryEvent, ShiftCode } from '@/types/screening';

function decisionBadge(decision: DeviceDecision) {
  switch (decision) {
    case 'PASS':
      return <Badge variant="success">PASS</Badge>;
    case 'HOLD':
      return <Badge variant="destructive">HOLD</Badge>;
    case 'REFUSED_LIVENESS':
      return <Badge variant="destructive">SPOOF REFUSED</Badge>;
    case 'REFUSED_UNKNOWN_FACE':
      return <Badge variant="destructive">UNKNOWN FACE</Badge>;
    case 'REFUSED_SEND_TO_TEST_LANE':
      return <Badge variant="warning">SEND TO TEST LANE</Badge>;
    case 'RETRY_WEAK_BLOW':
      return <Badge variant="warning">WEAK BLOW</Badge>;
    case 'RETRY_SENSOR_NOT_READY':
      return <Badge variant="warning">SENSOR NOT READY</Badge>;
  }
}

export function LiveGateMonitorPage() {
  const {
    db,
    workerMap,
    selectedDate,
    setSelectedDate,
    selectedShift,
    setSelectedShift,
    selectedGate,
    visibleEvents,
    unacknowledgedAlerts,
    isReadOnly,
    isReplaying,
    replayProgress,
    startShiftAReplay,
    stopReplay,
    addEntryEvent,
    acknowledgeAlert,
    manualOverrideLane,
    sendToConfirmation
  } = useApp();

  const [overrideLaneId, setOverrideLaneId] = useState<string | null>(null);
  const [overrideAction, setOverrideAction] = useState<'OPEN' | 'HOLD' | 'AUTO'>('OPEN');
  const [overrideReason, setOverrideReason] = useState('');
  const [feedFilter, setFeedFilter] = useState<'ALL' | 'ALERTS' | 'PASS'>('ALL');
  const [feedSearch, setFeedSearch] = useState('');
  const [addEventOpen, setAddEventOpen] = useState(false);
  const [newLaneId, setNewLaneId] = useState('GATE1-L01');
  const [newPersonId, setNewPersonId] = useState('C-105653');
  const [newAlcoholTested, setNewAlcoholTested] = useState<'Y' | 'N'>('Y');
  const [newAlcoholVal, setNewAlcoholVal] = useState('0.000');
  const [newDecision, setNewDecision] = useState<DeviceDecision>('PASS');
  const [newRiskReason, setNewRiskReason] = useState<EntryEvent['risk_reason']>('none');
  const [newProcessingS, setNewProcessingS] = useState('5.8');

  const activePeak = db.peak_windows.find((p) => p.status === 'ACTIVE');

  // Arrival stats
  const rosteredCount = useMemo(() => {
    if (selectedShift === 'All') return 6000;
    return db.roster.find((r) => r.shift === selectedShift && r.shift_date === selectedDate)?.rostered_count ?? 2000;
  }, [db.roster, selectedDate, selectedShift]);

  const uniqueEntered = useMemo(() => {
    const s = new Set<string>();
    for (const e of visibleEvents) {
      if (e.device_decision === 'PASS' || e.device_decision === 'HOLD') s.add(e.person_id);
    }
    return s.size;
  }, [visibleEvents]);

  const entriesPerMin = isReplaying
    ? Math.max(12, Math.round(visibleEvents.length / Math.max(1, (replayProgress.current / 180) * 6)))
    : activePeak
      ? 112
      : 78;
  const remainingWorkers = Math.max(0, rosteredCount - uniqueEntered);
  const estClearMin = entriesPerMin > 0 ? Math.ceil(remainingWorkers / entriesPerMin) : 0;

  // Per-lane shift counts
  const laneStats = useMemo(() => {
    const map = new Map<string, { entries: number; tests: number; lastTime: string; hasFault: boolean; faultLabel: string }>();
    for (const l of db.lanes) {
      let hasFault = !l.online || !l.sensor_ready;
      let faultLabel = !l.online ? 'OFFLINE' : !l.sensor_ready ? 'SENSOR NOT READY' : '';
      if (l.lane_type === 'entry' && l.device_threshold_mg_per_L !== db.settings.policy_threshold_mg_per_L) {
        hasFault = true;
        faultLabel = `THRESHOLD ${l.device_threshold_mg_per_L.toFixed(3)} != ${db.settings.policy_threshold_mg_per_L.toFixed(3)}`;
      }
      map.set(l.lane_id, { entries: 0, tests: 0, lastTime: '—', hasFault, faultLabel });
    }
    for (const e of visibleEvents) {
      const s = map.get(e.lane_id);
      if (!s) continue;
      s.entries += 1;
      if (e.alcohol_tested) s.tests += 1;
      if (s.lastTime === '—' || e.time > s.lastTime) s.lastTime = formatIstTime(e.time);
    }
    return map;
  }, [db.lanes, db.settings.policy_threshold_mg_per_L, visibleEvents]);

  const filteredFeed = useMemo(() => {
    const q = feedSearch.trim().toLowerCase();
    return visibleEvents
      .filter((e) => {
        if (feedFilter === 'ALERTS' && e.device_decision === 'PASS') return false;
        if (feedFilter === 'PASS' && e.device_decision !== 'PASS') return false;
        if (q) {
          const w = workerMap.get(e.person_id);
          const hay = `${e.person_id} ${w?.name || ''} ${e.lane_id} ${e.device_decision}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .slice(0, 45);
  }, [feedFilter, feedSearch, visibleEvents, workerMap]);

  const excelFeedEvents = useMemo(() => {
    const excelIds = new Set(EXCEL_ENTRY_ROWS.map((r) => r.event_id));
    return db.entry_events.filter((e) => excelIds.has(e.event_id) || e.event_id.startsWith('EV-NEW-'));
  }, [db.entry_events]);

  const isViewingExcelWindow = selectedDate === '2026-12-10' && selectedShift === 'A';

  const handleAddEntryEvent = () => {
    const lane = db.lanes.find((l) => l.lane_id === newLaneId);
    const isMantra = lane ? lane.vendor.startsWith('Mantra') : true;
    const tested = newAlcoholTested === 'Y';
    const parsedAlc = tested ? Number(newAlcoholVal || 0) : null;
    const validAlc = parsedAlc !== null && !Number.isNaN(parsedAlc) ? parsedAlc : null;
    const procS = Number(newProcessingS || 5.8);
    const shiftVal: ShiftCode = selectedShift === 'All' ? 'A' : selectedShift;
    const nowTime = new Date().toLocaleTimeString('en-GB', { hour12: false, timeZone: 'Asia/Kolkata' });
    const eventId = `EV-NEW-${String(Math.floor(100 + Math.random() * 900))}`;
    const devEventId = String(Math.floor(40000 + Math.random() * 50000));

    const evt: EntryEvent = {
      event_id: eventId,
      lane_id: newLaneId,
      vendor: lane?.vendor || 'Mantra IPAS-AI',
      device_event_id: devEventId,
      time: `${selectedDate} ${nowTime}`,
      shift_date: selectedDate,
      shift: shiftVal,
      person_id: newPersonId.trim() || 'C-105653',
      face_match: newDecision !== 'REFUSED_UNKNOWN_FACE',
      alcohol_tested: tested,
      alcohol_value: validAlc,
      alcohol_unit: 'mg/L',
      device_decision: newDecision,
      mode: activePeak ? 'peak' : 'normal',
      lane_role: lane?.current_role === 'face_only' ? 'face_only' : 'test',
      risk_reason: newRiskReason,
      processing_s: Number.isNaN(procS) ? 5.8 : procS,
      latency_to_dashboard_s: 0.7,
      snapshot_ref: `s3://lanes/${newLaneId}/${devEventId}.jpg`,
      face_match_score: newDecision === 'REFUSED_UNKNOWN_FACE' ? 0.34 : 0.94,
      liveness_passed: newDecision !== 'REFUSED_LIVENESS',
      blow_detected: tested,
      blow_duration_s: tested ? 1.1 : 0,
      sample_status: newDecision === 'RETRY_WEAK_BLOW' ? 'WEAK_BLOW' : tested ? 'VALID' : 'NOT_TESTED',
      raw_value:
        validAlc !== null
          ? isMantra
            ? Number((validAlc * 0.21).toFixed(4))
            : Number(validAlc.toFixed(3))
          : null,
      raw_unit: validAlc !== null ? (isMantra ? '%BAC' : 'mg/L') : 'N/A',
      device_threshold_mg_per_L: lane?.device_threshold_mg_per_L ?? 0.05,
      sensor_ready: newDecision !== 'RETRY_SENSOR_NOT_READY',
      sensor_temp_c: 33.0,
      ambient_temp_c: 28.0,
      retest_of_event_id: null
    };

    addEntryEvent(evt);
    setAddEventOpen(false);
  };

  const shiftWindowText =
    selectedShift === 'A'
      ? 'Shift A (06:00–14:00 IST · Arrival 05:30)'
      : selectedShift === 'B'
        ? 'Shift B (14:00–22:00 IST · Arrival 13:30)'
        : selectedShift === 'C'
          ? 'Shift C (22:00–06:00 IST · Arrival 21:30)'
          : 'All 3 Shifts (00:00–24:00 IST)';

  return (
    <div className="space-y-4">
      {/* Header Strip */}
      <Card className="border-t-4 border-t-[#0b2a4a]">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-bold text-slate-900">{selectedGate} — Live Gate Monitor</h1>
              <Badge variant={activePeak ? 'warning' : 'success'}>
                {activePeak ? 'PEAK MODE ACTIVE' : 'NORMAL MODE (ALL TEST)'}
              </Badge>
              {isReplaying && (
                <Badge variant="info">
                  REPLAYING SHIFT A 10× · {replayProgress.simTime} IST ({replayProgress.current}/{replayProgress.total})
                </Badge>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-slate-400" /> {shiftWindowText}
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                Policy Threshold: {db.settings.policy_threshold_mg_per_L.toFixed(3)} mg/L ({mgLToBac100ml(db.settings.policy_threshold_mg_per_L)})
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isReplaying ? (
              <Button variant="primary" onClick={startShiftAReplay}>
                <Play className="h-3.5 w-3.5" /> Replay shift A arrival window (10×)
              </Button>
            ) : (
              <Button variant="destructive" onClick={stopReplay}>
                <Square className="h-3.5 w-3.5" /> Stop Replay
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Arrival Counter Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-3.5">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Entered vs Rostered</div>
            <div className="mt-1 font-mono text-xl font-bold text-[#0b2a4a]">
              {uniqueEntered.toLocaleString()} / {rosteredCount.toLocaleString()}
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full bg-emerald-600 transition-all"
                style={{ width: `${Math.min(100, Math.round((uniqueEntered / rosteredCount) * 100))}%` }}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3.5">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Entries / Minute</div>
            <div className="mt-1 font-mono text-xl font-bold text-slate-900">{entriesPerMin} / min</div>
            <div className="text-[11px] text-slate-500">8 entry lanes + 2 confirmation</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3.5">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Est. Clear Time Remaining</div>
            <div className="mt-1 font-mono text-xl font-bold text-slate-900">
              {remainingWorkers === 0 ? 'Cleared' : `~${estClearMin} min`}
            </div>
            <div className="text-[11px] text-slate-500">{remainingWorkers.toLocaleString()} remaining in roster</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3.5">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Open Alerts / Holds</div>
            <div className="mt-1 font-mono text-xl font-bold text-red-700">{unacknowledgedAlerts.length}</div>
            <div className="text-[11px] text-slate-500">
              {visibleEvents.filter((e) => e.device_decision === 'HOLD').length} HOLDs in active view
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 8 Entry + 2 Confirmation Lane Tiles */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Gate 1 Lanes (8 Entry Terminals + 2 Confirmation Units)
          </h2>
          <span className="text-[11px] text-slate-500">Odd: Mantra IPAS-AI · Even: Hikvision DS-K1T673 + DS-KAB673-A</span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {db.lanes.map((lane) => {
            const st = laneStats.get(lane.lane_id)!;
            const totalBlows = lane.blows_before_today + st.tests;
            const calPct = Math.round((totalBlows / lane.calibration_interval) * 100);
            const calWarn = calPct >= db.settings.calibration_warn_pct;
            const isFault = st.hasFault || calWarn;

            return (
              <Card
                key={lane.lane_id}
                className={`transition-all ${
                  st.hasFault
                    ? 'border-2 border-red-500 bg-red-50/30'
                    : calWarn
                      ? 'border-2 border-amber-400 bg-amber-50/20'
                      : ''
                }`}
              >
                <CardContent className="p-3">
                  <div className="flex items-start justify-between gap-1">
                    <div>
                      <div className="font-mono text-xs font-bold text-[#0b2a4a]">{lane.lane_id}</div>
                      <div className="truncate text-[10px] text-slate-500" title={lane.vendor}>
                        {lane.vendor.startsWith('Mantra')
                          ? 'Mantra IPAS-AI'
                          : lane.vendor.startsWith('Hikvision')
                            ? 'Hikvision MinMoe'
                            : 'Dräger Evidential'}
                      </div>
                    </div>
                    <Badge variant={lane.online ? 'success' : 'destructive'}>
                      {lane.online ? 'ONLINE' : 'OFFLINE'}
                    </Badge>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-1">
                    <Badge
                      variant={
                        lane.current_role === 'face_only'
                          ? 'info'
                          : lane.current_role === 'confirmation'
                            ? 'default'
                            : 'navy'
                      }
                    >
                      {lane.current_role.toUpperCase()}
                    </Badge>
                    {lane.manual_override_state && lane.manual_override_state !== 'AUTO' && (
                      <Badge variant="warning">OVR: {lane.manual_override_state}</Badge>
                    )}
                    {calWarn && <Badge variant="warning">CAL {calPct}%</Badge>}
                  </div>

                  {st.hasFault && (
                    <div className="mt-1.5 rounded bg-red-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-red-800">
                      {st.faultLabel}
                    </div>
                  )}

                  <div className="mt-2 grid grid-cols-2 gap-1 border-t border-slate-100 pt-2 text-[11px] text-slate-600">
                    <div>
                      Entries: <strong className="font-mono text-slate-900">{st.entries}</strong>
                    </div>
                    <div>
                      Tests: <strong className="font-mono text-slate-900">{st.tests}</strong>
                    </div>
                    <div className="col-span-2 truncate text-[10px] text-slate-500">
                      Last event: <span className="font-mono">{st.lastTime}</span> ·{' '}
                      {lane.sensor_ready ? 'Sensor Ready' : 'Not Ready'}
                    </div>
                  </div>

                  {!isReadOnly && lane.lane_type === 'entry' && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-2 w-full"
                      onClick={() => {
                        setOverrideLaneId(lane.lane_id);
                        setOverrideAction('OPEN');
                        setOverrideReason('');
                      }}
                    >
                      <Wrench className="h-3 w-3" /> Manual Override
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Live Event Feed & Alert Panel */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Live Event Feed (2 cols) */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <CardTitle>Live Event Feed (Newest First)</CardTitle>
              <p className="text-xs text-slate-500">
                Showing {filteredFeed.length} of {visibleEvents.length.toLocaleString()} shift events
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={feedSearch}
                onChange={(e) => setFeedSearch(e.target.value)}
                placeholder="Search worker / lane…"
                className="w-40"
              />
              <Select
                value={feedFilter}
                onChange={(e) => setFeedFilter(e.target.value as 'ALL' | 'ALERTS' | 'PASS')}
                className="w-32"
              >
                <option value="ALL">All Decisions</option>
                <option value="ALERTS">Holds / Refusals</option>
                <option value="PASS">Passes Only</option>
              </Select>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="max-h-[430px] overflow-y-auto divide-y divide-slate-100">
              {filteredFeed.map((evt) => {
                const w = workerMap.get(evt.person_id);
                const initials = w
                  ? w.name
                      .split(' ')
                      .map((p) => p[0])
                      .join('')
                      .slice(0, 2)
                  : '??';
                const isBreach =
                  evt.device_decision === 'PASS' &&
                  evt.alcohol_value !== null &&
                  evt.alcohol_value >= db.settings.policy_threshold_mg_per_L;

                return (
                  <div
                    key={evt.event_id}
                    className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs ${
                      isBreach ? 'bg-red-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 font-mono text-[11px] font-bold text-[#0b2a4a]">
                        {initials}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">
                            {w ? w.name : evt.face_match ? `Worker ${evt.person_id}` : 'Unenrolled Visitor'}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">
                            ({evt.person_id} · {evt.event_id})
                          </span>
                          {evt.risk_reason !== 'none' && (
                            <Badge variant="warning">{evt.risk_reason}</Badge>
                          )}
                          {isBreach && <Badge variant="destructive">POLICY BREACH (&gt;0.050)</Badge>}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          <span className="font-mono">{formatIstTime(evt.time)} IST</span> · {evt.lane_id} ·{' '}
                          {evt.processing_s}s · latency {evt.latency_to_dashboard_s}s
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="text-right">
                        <div className="font-mono font-semibold text-slate-900">
                          {evt.alcohol_tested ? formatMgL(evt.alcohol_value) : 'Face-only'}
                        </div>
                        {evt.alcohol_tested && evt.alcohol_value !== null && (
                          <div className="font-mono text-[10px] text-slate-500">
                            {mgLToBac100ml(evt.alcohol_value)}
                          </div>
                        )}
                      </div>
                      {decisionBadge(evt.device_decision)}
                      {evt.device_decision === 'HOLD' && !isReadOnly && (
                        <Button
                          size="sm"
                          variant="amber"
                          onClick={() => sendToConfirmation(evt.event_id)}
                        >
                          <Send className="h-3 w-3" /> Send to confirmation
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Alert Panel (1 col) */}
        <Card>
          <CardHeader className="border-b border-slate-100 pb-3">
            <CardTitle className="flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 text-red-600" />
              Operational Alert Panel
            </CardTitle>
            <p className="text-xs text-slate-500">
              Threshold mismatches, reboots, spoofs, calibration &amp; open HOLDs
            </p>
          </CardHeader>
          <CardContent className="max-h-[430px] space-y-2.5 overflow-y-auto pt-3">
            {db.alerts.map((a) => (
              <div
                key={a.id}
                className={`rounded-md border p-2.5 text-xs ${
                  a.acknowledged
                    ? 'border-slate-200 bg-slate-50 opacity-65'
                    : a.severity === 'critical'
                      ? 'border-red-200 bg-red-50'
                      : 'border-amber-200 bg-amber-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-slate-900">{a.title}</span>
                  <Badge variant={a.acknowledged ? 'default' : a.severity === 'critical' ? 'destructive' : 'warning'}>
                    {a.acknowledged ? 'ACK' : a.severity.toUpperCase()}
                  </Badge>
                </div>
                <p className="mt-1 text-[11px] text-slate-600">{a.detail}</p>
                <div className="mt-2 flex items-center justify-between">
                  <span className="font-mono text-[10px] text-slate-500">
                    {a.lane_id} · {formatIstTime(a.time)} IST
                  </span>
                  {!a.acknowledged && !isReadOnly && (
                    <Button size="sm" variant="outline" onClick={() => acknowledgeAlert(a.id)}>
                      <Check className="h-3 w-3" /> Acknowledge
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Excel Entry_Events Sample (Few Selected Rows) */}
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <CardTitle className="flex items-center gap-1.5">
              <FileSpreadsheet className="h-4 w-4 text-[#0b2a4a]" />
              Entry_Events from Excel Sheet ({excelFeedEvents.length} rows)
            </CardTitle>
            <p className="text-xs text-slate-500">
              Selected sample rows from the Excel Entry_Events sheet (10-Dec-2026 · Shift A)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={isViewingExcelWindow ? 'amber' : 'outline'}
              onClick={() => {
                if (isViewingExcelWindow) {
                  setSelectedDate('2026-12-03');
                  setSelectedShift('A');
                } else {
                  setSelectedDate('2026-12-10');
                  setSelectedShift('A');
                }
              }}
            >
              <Calendar className="h-3.5 w-3.5" />
              {isViewingExcelWindow ? 'Back to 03-Dec Shift A' : 'Show in Live Feed (10-Dec Shift A)'}
            </Button>
            {!isReadOnly && (
              <Button size="sm" variant="primary" onClick={() => setAddEventOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> Add Entry Event
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-50 font-mono text-[11px] uppercase text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="px-3 py-2">event_id</th>
                  <th className="px-3 py-2">lane_id</th>
                  <th className="px-3 py-2">vendor</th>
                  <th className="px-3 py-2">device_event_id</th>
                  <th className="px-3 py-2">time</th>
                  <th className="px-3 py-2">shift</th>
                  <th className="px-3 py-2">person_id</th>
                  <th className="px-3 py-2">face_match</th>
                  <th className="px-3 py-2">alcohol_tested</th>
                  <th className="px-3 py-2">alcohol_value</th>
                  <th className="px-3 py-2">device_decision</th>
                  <th className="px-3 py-2">mode / role</th>
                  <th className="px-3 py-2">risk_reason</th>
                  <th className="px-3 py-2">processing_s</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {excelFeedEvents.map((evt) => {
                  const vendorShort = evt.vendor.toLowerCase().startsWith('mantra') ? 'mantra' : 'hikvision';
                  return (
                    <tr key={evt.event_id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-mono font-semibold text-[#0b2a4a]">{evt.event_id}</td>
                      <td className="px-3 py-2 font-mono">{evt.lane_id}</td>
                      <td className="px-3 py-2">{vendorShort}</td>
                      <td className="px-3 py-2 font-mono text-slate-600">{evt.device_event_id}</td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-600">{evt.time}</td>
                      <td className="px-3 py-2 font-mono font-semibold">{evt.shift}</td>
                      <td className="px-3 py-2 font-mono font-semibold">{evt.person_id}</td>
                      <td className="px-3 py-2 font-mono">{evt.face_match ? 'Y' : 'N'}</td>
                      <td className="px-3 py-2 font-mono">{evt.alcohol_tested ? 'Y' : 'N'}</td>
                      <td className="px-3 py-2 font-mono">
                        {evt.alcohol_value !== null ? `${evt.alcohol_value.toFixed(3)} ${evt.alcohol_unit}` : '—'}
                      </td>
                      <td className="px-3 py-2">{decisionBadge(evt.device_decision)}</td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                        {evt.mode} / {evt.lane_role}
                      </td>
                      <td className="px-3 py-2">
                        {evt.risk_reason !== 'none' ? (
                          <Badge variant="warning">{evt.risk_reason}</Badge>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono">{evt.processing_s.toFixed(1)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Add Entry Event Modal */}
      <Dialog
        open={addEventOpen}
        onClose={() => setAddEventOpen(false)}
        title="Add Entry Event"
        subtitle={`Adds an entry event to ${selectedDate} · Shift ${selectedShift === 'All' ? 'A' : selectedShift}`}
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Lane</label>
              <Select value={newLaneId} onChange={(e) => setNewLaneId(e.target.value)}>
                {db.lanes
                  .filter((l) => l.lane_type === 'entry')
                  .map((l) => (
                    <option key={l.lane_id} value={l.lane_id}>
                      {l.lane_id} ({l.vendor.startsWith('Mantra') ? 'mantra' : 'hikvision'})
                    </option>
                  ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Person ID</label>
              <Input
                value={newPersonId}
                onChange={(e) => setNewPersonId(e.target.value)}
                placeholder="e.g., C-105653"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Alcohol Tested</label>
              <Select value={newAlcoholTested} onChange={(e) => setNewAlcoholTested(e.target.value as 'Y' | 'N')}>
                <option value="Y">Y</option>
                <option value="N">N</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Alcohol Value (mg/L)</label>
              <Input
                type="number"
                step="0.001"
                value={newAlcoholVal}
                onChange={(e) => setNewAlcoholVal(e.target.value)}
                disabled={newAlcoholTested === 'N'}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Processing (s)</label>
              <Input
                type="number"
                step="0.1"
                value={newProcessingS}
                onChange={(e) => setNewProcessingS(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Device Decision</label>
              <Select value={newDecision} onChange={(e) => setNewDecision(e.target.value as DeviceDecision)}>
                <option value="PASS">PASS</option>
                <option value="HOLD">HOLD</option>
                <option value="RETRY_WEAK_BLOW">RETRY_WEAK_BLOW</option>
                <option value="REFUSED_LIVENESS">REFUSED_LIVENESS</option>
                <option value="REFUSED_UNKNOWN_FACE">REFUSED_UNKNOWN_FACE</option>
                <option value="REFUSED_SEND_TO_TEST_LANE">REFUSED_SEND_TO_TEST_LANE</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Risk Reason</label>
              <Select
                value={newRiskReason}
                onChange={(e) => setNewRiskReason(e.target.value as EntryEvent['risk_reason'])}
              >
                <option value="none">none</option>
                <option value="random_sample">random_sample</option>
                <option value="high_risk_role">high_risk_role</option>
                <option value="flagged">flagged</option>
              </Select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setAddEventOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleAddEntryEvent}>
              Add Event
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Manual Override Modal */}
      <Dialog
        open={Boolean(overrideLaneId)}
        onClose={() => setOverrideLaneId(null)}
        title={`Manual Lane Override — ${overrideLaneId || ''}`}
        subtitle="Guard override requires an explicit reason recorded in the audit log."
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Relay Action</label>
            <Select
              value={overrideAction}
              onChange={(e) => setOverrideAction(e.target.value as 'OPEN' | 'HOLD' | 'AUTO')}
            >
              <option value="OPEN">OPEN Turnstile Relay (Single Entry)</option>
              <option value="HOLD">HOLD Turnstile Closed</option>
              <option value="AUTO">Restore AUTO Terminal Decision</option>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Required Reason *</label>
            <Textarea
              rows={3}
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="e.g., Medical escort / Maintenance trolley / Guard visual inspection"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setOverrideLaneId(null)}>
              Cancel
            </Button>
            <Button
              variant="amber"
              onClick={() => {
                if (!overrideLaneId) return;
                if (!overrideReason.trim()) return;
                manualOverrideLane(overrideLaneId, overrideAction, overrideReason);
                setOverrideLaneId(null);
              }}
              disabled={!overrideReason.trim()}
            >
              Apply Override
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
