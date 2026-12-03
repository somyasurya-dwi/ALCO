import React, { useEffect, useMemo, useState } from 'react';
import { Check, Clock, ShieldCheck, X, Zap } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { formatIstTime } from '@/lib/utils';

export function PeakModePage() {
  const {
    db,
    selectedShift,
    currentRole,
    isReadOnly,
    pushToast,
    requestPeakMode,
    approvePeakMode,
    rejectPeakMode,
    endPeakModeNow
  } = useApp();

  const entryLanes = useMemo(() => db.lanes.filter((l) => l.lane_type === 'entry'), [db.lanes]);
  const [selectedFaceOnlyLanes, setSelectedFaceOnlyLanes] = useState<string[]>([
    'GATE1-L05',
    'GATE1-L06',
    'GATE1-L07',
    'GATE1-L08'
  ]);
  const [durationMin, setDurationMin] = useState<number>(20);
  const [reason, setReason] = useState('Rush arrival wave before shift change');
  const [approverName, setApproverName] = useState('Security Head (Col. S. Mishra)');
  const [countdownStr, setCountdownStr] = useState('');

  const activeWindow = db.peak_windows.find((p) => p.status === 'ACTIVE');
  const pendingWindows = db.peak_windows.filter((p) => p.status === 'PENDING');

  // Preview calculations for must-test count & expected clear time
  const activeShift = selectedShift === 'All' ? 'A' : selectedShift;
  const shiftWorkers = useMemo(() => db.workers.filter((w) => w.shift === activeShift && w.active), [activeShift, db.workers]);
  const activeFlaggedIds = useMemo(
    () => new Set(db.risk_flags.filter((f) => f.valid_until >= '2026-12-03 00:00:00').map((f) => f.worker_id)),
    [db.risk_flags]
  );
  const sampledIds = useMemo(
    () => new Set(db.shift_samples.filter((s) => s.shift === activeShift).map((s) => s.worker_id)),
    [activeShift, db.shift_samples]
  );

  const mustTestCount = useMemo(() => {
    let count = 0;
    for (const w of shiftWorkers) {
      if (w.high_risk_role === 'Y' || activeFlaggedIds.has(w.worker_id) || sampledIds.has(w.worker_id)) {
        count++;
      }
    }
    return count;
  }, [activeFlaggedIds, sampledIds, shiftWorkers]);

  const testedSharePct = shiftWorkers.length > 0 ? Math.round((mustTestCount / shiftWorkers.length) * 100) : 36;
  const avgSec = (testedSharePct / 100) * 6 + (1 - testedSharePct / 100) * 2;
  const expectedClearMin = Math.round(shiftWorkers.length / ((60 / avgSec) * 8));

  useEffect(() => {
    if (!activeWindow) {
      setCountdownStr('');
      return;
    }
    const tick = () => {
      const endMs = new Date(activeWindow.end.replace(' ', 'T') + '+05:30').getTime();
      const diff = Math.max(0, Math.floor((endMs - Date.now()) / 1000));
      const m = Math.floor(diff / 60);
      const s = diff % 60;
      setCountdownStr(`${m}:${String(s).padStart(2, '0')}`);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [activeWindow]);

  const toggleLane = (laneId: string) => {
    setSelectedFaceOnlyLanes((prev) => {
      if (prev.includes(laneId)) return prev.filter((id) => id !== laneId);
      if (prev.length >= 4) {
        pushToast('At least half (4 of 8) entry lanes must remain test lanes.', 'warning');
        return prev;
      }
      return [...prev, laneId];
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Peak Mode Control</h1>
          <p className="text-xs text-slate-500">
            Requested by Gate Supervisor, approved by Security Head (dual-user separation). Flagged, high-risk, and 25% sampled workers are always routed to test lanes.
          </p>
        </div>
        <Badge variant={activeWindow ? 'warning' : 'success'}>
          {activeWindow ? `ACTIVE · ${countdownStr} LEFT` : 'NORMAL MODE (8/8 TEST LANES)'}
        </Badge>
      </div>

      {/* Active Window Panel (shown when active) */}
      {activeWindow && (
        <Card className="border-2 border-amber-400 bg-amber-50/40">
          <CardHeader className="flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-amber-900">
                <Zap className="h-4 w-4 text-amber-600" />
                Active Peak Window: {activeWindow.peak_id}
              </CardTitle>
              <p className="text-xs text-amber-800">
                Approved by {activeWindow.approved_by} · Face-only lanes: {activeWindow.lanes.join(', ')}
              </p>
            </div>
            {!isReadOnly && (
              <Button variant="destructive" onClick={() => endPeakModeNow(activeWindow.peak_id)}>
                End now
              </Button>
            )}
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-md border border-amber-200 bg-white p-3">
              <div className="text-[11px] font-semibold uppercase text-slate-500">Countdown to Auto-Revert</div>
              <div className="mt-1 flex items-center gap-1.5 font-mono text-xl font-bold text-amber-700">
                <Clock className="h-4 w-4" /> {countdownStr}
              </div>
            </div>
            <div className="rounded-md border border-amber-200 bg-white p-3">
              <div className="text-[11px] font-semibold uppercase text-slate-500">Refusals Sent to Test Lanes</div>
              <div className="mt-1 font-mono text-xl font-bold text-slate-900">
                {activeWindow.refusals_redirected}
              </div>
            </div>
            <div className="rounded-md border border-amber-200 bg-white p-3">
              <div className="text-[11px] font-semibold uppercase text-slate-500">Tested-Share Gauge</div>
              <div className="mt-1 font-mono text-xl font-bold text-[#0b2a4a]">{testedSharePct}%</div>
              <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div className="h-full bg-[#0b2a4a]" style={{ width: `${testedSharePct}%` }} />
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Request Form */}
        <Card>
          <CardHeader className="border-b border-slate-100 pb-3">
            <CardTitle>Request Peak Mode</CardTitle>
            <p className="text-xs text-slate-500">Select up to 4 lanes to switch to face_only (min 4 must remain test).</p>
          </CardHeader>
          <CardContent className="space-y-3 pt-4 text-xs">
            <div>
              <label className="mb-1.5 block font-semibold text-slate-700">
                Face-Only Lanes ({selectedFaceOnlyLanes.length} / 4 max)
              </label>
              <div className="grid grid-cols-4 gap-2">
                {entryLanes.map((l) => {
                  const chosen = selectedFaceOnlyLanes.includes(l.lane_id);
                  return (
                    <button
                      key={l.lane_id}
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => toggleLane(l.lane_id)}
                      className={`rounded-md border px-2 py-2 text-center font-mono text-[11px] font-semibold transition-colors ${
                        chosen
                          ? 'border-blue-600 bg-blue-50 text-blue-900'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {l.lane_id.replace('GATE1-', '')}
                      <div className="text-[9px] font-normal">{chosen ? 'FACE-ONLY' : 'TEST'}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Duration</label>
                <Select
                  value={String(durationMin)}
                  onChange={(e) => setDurationMin(Number(e.target.value))}
                  disabled={isReadOnly}
                >
                  <option value="10">10 minutes</option>
                  <option value="15">15 minutes</option>
                  <option value="20">20 minutes</option>
                  <option value="30">30 minutes</option>
                </Select>
              </div>
              <div className="rounded-md border border-slate-200 bg-slate-50 p-2">
                <div className="text-[10px] font-semibold uppercase text-slate-500">Shift {activeShift} Preview</div>
                <div className="font-mono text-xs font-bold text-[#0b2a4a]">
                  {mustTestCount} must-test ({testedSharePct}%)
                </div>
                <div className="text-[10px] text-slate-500">Est. clear time: ~{expectedClearMin} min</div>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">Operational Reason *</label>
              <Textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={isReadOnly}
              />
            </div>

            <Button
              variant="primary"
              disabled={isReadOnly || selectedFaceOnlyLanes.length === 0}
              onClick={() => requestPeakMode(selectedFaceOnlyLanes, durationMin, reason)}
            >
              <Zap className="h-3.5 w-3.5" /> Submit Peak Mode Request
            </Button>
          </CardContent>
        </Card>

        {/* Approval Queue */}
        <Card>
          <CardHeader className="border-b border-slate-100 pb-3">
            <CardTitle className="flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-[#0b2a4a]" />
              Security Head Approval Queue
            </CardTitle>
            <p className="text-xs text-slate-500">
              Current role: <strong>{currentRole}</strong>. A different person from the requester must approve.
            </p>
          </CardHeader>
          <CardContent className="space-y-3 pt-4 text-xs">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Approving Officer Name</label>
              <Input
                value={approverName}
                onChange={(e) => setApproverName(e.target.value)}
                disabled={isReadOnly}
              />
            </div>

            {pendingWindows.length === 0 ? (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-center text-slate-500">
                No pending Peak Mode requests. Submit a request on the left to test dual-user approval.
              </div>
            ) : (
              pendingWindows.map((pw) => (
                <div key={pw.peak_id} className="rounded-md border border-blue-200 bg-blue-50/50 p-3">
                  <div className="flex items-center justify-between">
                    <strong className="font-mono text-[#0b2a4a]">{pw.peak_id}</strong>
                    <Badge variant="info">PENDING APPROVAL</Badge>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-700">
                    Requested by <strong>{pw.requested_by}</strong> · {pw.duration_min} min · Lanes: {pw.lanes.join(', ')}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">Reason: {pw.reason}</div>
                  {!isReadOnly && (
                    <div className="mt-2.5 flex gap-2">
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          const res = approvePeakMode(pw.peak_id, approverName);
                          if (!res.ok && res.error) pushToast(res.error, 'error');
                        }}
                      >
                        <Check className="h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => rejectPeakMode(pw.peak_id, approverName, 'Rejected in approval queue')}
                      >
                        <X className="h-3.5 w-3.5" /> Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Peak Windows History Table */}
      <Card>
        <CardHeader className="border-b border-slate-100 pb-3">
          <CardTitle>Peak Mode History</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-50 font-mono text-[11px] uppercase text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="px-3 py-2">Peak ID</th>
                  <th className="px-3 py-2">Requested By</th>
                  <th className="px-3 py-2">Approved By</th>
                  <th className="px-3 py-2">Face-Only Lanes</th>
                  <th className="px-3 py-2">Window (IST)</th>
                  <th className="px-3 py-2">Redirected</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.peak_windows.map((pw) => (
                  <tr key={pw.peak_id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono font-bold text-[#0b2a4a]">{pw.peak_id}</td>
                    <td className="px-3 py-2.5">{pw.requested_by}</td>
                    <td className="px-3 py-2.5">{pw.approved_by || '—'}</td>
                    <td className="px-3 py-2.5 font-mono text-[11px]">{pw.lanes.join(', ')}</td>
                    <td className="px-3 py-2.5 font-mono text-[11px]">
                      {formatIstTime(pw.start)}–{formatIstTime(pw.end)} ({pw.duration_min}m)
                    </td>
                    <td className="px-3 py-2.5 font-mono">{pw.refusals_redirected}</td>
                    <td className="px-3 py-2.5">
                      <Badge
                        variant={
                          pw.status === 'ACTIVE'
                            ? 'warning'
                            : pw.status === 'COMPLETED'
                              ? 'success'
                              : pw.status === 'REJECTED'
                                ? 'destructive'
                                : 'info'
                        }
                      >
                        {pw.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
