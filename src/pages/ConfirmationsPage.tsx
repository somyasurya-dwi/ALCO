import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, ShieldAlert, XCircle } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { formatMgL, mgLToBac100ml } from '@/lib/utils';
import type { ConfirmationCase } from '@/types/screening';

function getWaitingMinutes(createdAt: string, closedAt: string | null): number {
  const ref = closedAt ? new Date(closedAt.replace(' ', 'T') + '+05:30').getTime() : new Date('2026-12-03T14:00:00+05:30').getTime();
  const start = new Date(createdAt.replace(' ', 'T') + '+05:30').getTime();
  if (Number.isNaN(ref) || Number.isNaN(start)) return 0;
  return Math.max(0, Math.round((ref - start) / 60000));
}

export function ConfirmationsPage() {
  const { db, workerMap, isReadOnly, updateConfirmation } = useApp();
  const [selectedId, setSelectedId] = useState<string>(db.confirmations[0]?.confirmation_id || '');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ConfirmationCase['outcome']>('ALL');
  const [evidentialInput, setEvidentialInput] = useState('0.062');
  const [retestInput, setRetestInput] = useState('0.000');
  const [clearReason, setClearReason] = useState('Mouthwash / Cough Syrup');
  const [notes, setNotes] = useState('');
  const [timerSeconds, setTimerSeconds] = useState<number>(0);

  const filtered = useMemo(() => {
    return db.confirmations.filter((c) => (statusFilter === 'ALL' ? true : c.outcome === statusFilter));
  }, [db.confirmations, statusFilter]);

  const activeCase = useMemo(
    () => db.confirmations.find((c) => c.confirmation_id === selectedId) || filtered[0] || null,
    [db.confirmations, filtered, selectedId]
  );

  const activeWorker = activeCase ? workerMap.get(activeCase.worker_id) : undefined;
  const activeEvent = activeCase ? db.entry_events.find((e) => e.event_id === activeCase.event_id) : undefined;

  useEffect(() => {
    if (!activeCase) return;
    setEvidentialInput(activeCase.evidential_result !== null ? String(activeCase.evidential_result) : String(activeCase.screening_value));
    setRetestInput(activeCase.retest_result !== null ? String(activeCase.retest_result) : '0.000');
    setNotes(activeCase.notes || '');
    if (activeCase.outcome === 'WAITING_RETEST') {
      setTimerSeconds(15 * 60);
    } else {
      setTimerSeconds(0);
    }
  }, [activeCase?.confirmation_id]);

  useEffect(() => {
    if (timerSeconds <= 0) return;
    const id = window.setInterval(() => setTimerSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(id);
  }, [timerSeconds]);

  const stepNum = !activeCase
    ? 1
    : activeCase.outcome === 'CONFIRMED_POSITIVE' || activeCase.outcome === 'CLEARED'
      ? 5
      : activeCase.retest_result !== null
        ? 4
        : activeCase.outcome === 'WAITING_RETEST'
          ? 3
          : activeCase.evidential_result !== null
            ? 2
            : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Holds &amp; Evidential Confirmations</h1>
          <p className="text-xs text-slate-500">
            5-step evidential confirmation workflow at CONF-01 &amp; CONF-02. Cases waiting &gt; {db.settings.amber_wait_minutes} min turn amber.
          </p>
        </div>
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ConfirmationCase['outcome'])}
          className="w-48"
        >
          <option value="ALL">All Cases ({db.confirmations.length})</option>
          <option value="OPEN">Open</option>
          <option value="WAITING_RETEST">Waiting 15-min Retest</option>
          <option value="CONFIRMED_POSITIVE">Confirmed Positive</option>
          <option value="CLEARED">Cleared</option>
        </Select>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Case List Table (7 cols) */}
        <Card className="lg:col-span-7">
          <CardHeader className="border-b border-slate-100 pb-3">
            <CardTitle>Confirmation Case Queue</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="max-h-[560px] overflow-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 font-mono text-[11px] uppercase text-slate-500">
                  <tr className="border-b border-slate-200">
                    <th className="px-3 py-2">Case</th>
                    <th className="px-3 py-2">Worker</th>
                    <th className="px-3 py-2">Firm</th>
                    <th className="px-3 py-2">Screening</th>
                    <th className="px-3 py-2">Wait</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Officer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((c) => {
                    const w = workerMap.get(c.worker_id);
                    const waitMin = getWaitingMinutes(c.created_at, c.closed_at);
                    const isAmberWait = (c.outcome === 'OPEN' || c.outcome === 'WAITING_RETEST') && waitMin > db.settings.amber_wait_minutes;
                    const isSelected = activeCase?.confirmation_id === c.confirmation_id;

                    return (
                      <tr
                        key={c.confirmation_id}
                        onClick={() => setSelectedId(c.confirmation_id)}
                        className={`cursor-pointer ${
                          isSelected
                            ? 'bg-blue-50/80'
                            : isAmberWait
                              ? 'bg-amber-50 hover:bg-amber-100/70'
                              : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-3 py-2.5 font-mono font-semibold text-[#0b2a4a]">
                          {c.confirmation_id}
                          <div className="text-[10px] text-slate-400">{c.confirmation_lane}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-900">{w?.name || c.worker_id}</div>
                          <div className="font-mono text-[10px] text-slate-500">{c.worker_id}</div>
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">{w?.contractor_firm || '—'}</td>
                        <td className="px-3 py-2.5 font-mono">
                          <div className="font-semibold text-slate-900">{formatMgL(c.screening_value)}</div>
                          <div className="text-[10px] text-slate-500">{mgLToBac100ml(c.screening_value)}</div>
                        </td>
                        <td className="px-3 py-2.5 font-mono">
                          <span className={isAmberWait ? 'font-bold text-amber-700' : 'text-slate-600'}>
                            {waitMin}m {isAmberWait ? '⚠' : ''}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge
                            variant={
                              c.outcome === 'CONFIRMED_POSITIVE'
                                ? 'destructive'
                                : c.outcome === 'CLEARED'
                                  ? 'success'
                                  : c.outcome === 'WAITING_RETEST'
                                    ? 'warning'
                                    : 'info'
                            }
                          >
                            {c.outcome}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">{c.officer}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Step-by-Step Case Detail (5 cols) */}
        <Card className="lg:col-span-5">
          {!activeCase ? (
            <CardContent className="p-6 text-center text-xs text-slate-500">Select a case to view details.</CardContent>
          ) : (
            <>
              <CardHeader className="border-b border-slate-100 pb-3">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>{activeCase.confirmation_id} — Step-by-Step Workflow</CardTitle>
                    <p className="text-xs text-slate-500">
                      {activeWorker?.name} ({activeCase.worker_id}) · {activeWorker?.department}
                    </p>
                  </div>
                  <Badge variant={activeCase.outcome === 'CONFIRMED_POSITIVE' ? 'destructive' : activeCase.outcome === 'CLEARED' ? 'success' : 'warning'}>
                    {activeCase.outcome}
                  </Badge>
                </div>

                {/* Small Flow Diagram */}
                <div className="mt-3 flex flex-wrap items-center gap-1 rounded-md border border-slate-200 bg-slate-50 p-2 text-[10px] font-semibold">
                  {[
                    '1. Screen',
                    '2. Evidential',
                    '3. 15m Retest',
                    '4. Outcome',
                    '5. CLMS / Flag'
                  ].map((label, idx) => {
                    const active = stepNum >= idx + 1;
                    return (
                      <React.Fragment key={label}>
                        <span
                          className={`rounded px-1.5 py-0.5 ${
                            active ? 'bg-[#0b2a4a] text-white' : 'bg-white text-slate-400 border border-slate-200'
                          }`}
                        >
                          {label}
                        </span>
                        {idx < 4 && <ArrowRight className="h-3 w-3 text-slate-400" />}
                      </React.Fragment>
                    );
                  })}
                </div>
              </CardHeader>

              <CardContent className="space-y-4 pt-4 text-xs">
                {/* Step 1: Screening Event */}
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
                  <div className="mb-1.5 font-bold text-[#0b2a4a]">Step 1: Screening Event ({activeCase.event_id})</div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-700">
                    <div>Lane: <strong className="font-mono">{activeEvent?.lane_id || 'GATE1'}</strong></div>
                    <div>Face Match Score: <strong className="font-mono">{activeEvent?.face_match_score ?? '0.94'}</strong></div>
                    <div>Blow Duration: <strong className="font-mono">{activeEvent?.blow_duration_s ?? '1.1'} s</strong></div>
                    <div>Device Threshold: <strong className="font-mono">{formatMgL(activeEvent?.device_threshold_mg_per_L ?? 0.05)}</strong></div>
                    <div>Screening Value: <strong className="font-mono text-red-700">{formatMgL(activeCase.screening_value)}</strong></div>
                    <div>BAC Equiv: <strong className="font-mono">{mgLToBac100ml(activeCase.screening_value)}</strong></div>
                  </div>
                </div>

                {/* Step 2: Evidential Result */}
                <div className="rounded-md border border-slate-200 p-3">
                  <div className="mb-2 font-bold text-[#0b2a4a]">Step 2: Evidential Breathalyser ({activeCase.confirmation_lane})</div>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <label className="mb-1 block text-[11px] text-slate-500">Evidential Reading (mg/L)</label>
                      <Input
                        type="number"
                        step="0.001"
                        min="0"
                        value={evidentialInput}
                        onChange={(e) => setEvidentialInput(e.target.value)}
                        disabled={isReadOnly}
                      />
                    </div>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={isReadOnly}
                      onClick={() => {
                        updateConfirmation(activeCase.confirmation_id, {
                          evidential_result: Number(evidentialInput || 0),
                          outcome: 'WAITING_RETEST',
                          retest_started_at: new Date().toISOString()
                        });
                        setTimerSeconds(15 * 60);
                      }}
                    >
                      Save &amp; Start 15m Timer
                    </Button>
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-slate-500">
                    Equivalent: {mgLToBac100ml(Number(evidentialInput || 0))}
                  </div>
                </div>

                {/* Step 3: 15-Minute Retest Timer & Result */}
                <div className="rounded-md border border-slate-200 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-bold text-[#0b2a4a]">Step 3: 15-Minute Retest Timer</span>
                    <Badge variant={timerSeconds > 0 ? 'warning' : 'default'}>
                      <Clock className="mr-1 h-3 w-3" />
                      {Math.floor(timerSeconds / 60)}:{String(timerSeconds % 60).padStart(2, '0')}
                    </Badge>
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <label className="mb-1 block text-[11px] text-slate-500">Retest Reading (mg/L)</label>
                      <Input
                        type="number"
                        step="0.001"
                        min="0"
                        value={retestInput}
                        onChange={(e) => setRetestInput(e.target.value)}
                        disabled={isReadOnly}
                      />
                    </div>
                    {timerSeconds > 0 && !isReadOnly && (
                      <Button size="sm" variant="outline" onClick={() => setTimerSeconds(0)}>
                        Fast-Forward Timer (Demo)
                      </Button>
                    )}
                  </div>
                </div>

                {/* Step 4 & 5: Outcome, CLMS Case, Risk Flag & Shift Block */}
                <div className="rounded-md border border-slate-200 p-3">
                  <div className="mb-2 font-bold text-[#0b2a4a]">Step 4 &amp; 5: Final Outcome &amp; Action</div>
                  <div className="space-y-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-500">Clear Reason (if clearing)</label>
                      <Select value={clearReason} onChange={(e) => setClearReason(e.target.value)} disabled={isReadOnly}>
                        <option value="Mouthwash / Cough Syrup">Mouthwash / Cough Syrup</option>
                        <option value="Medication Residue">Medication Residue</option>
                        <option value="Ambient Solvent Interference">Ambient Solvent Interference</option>
                        <option value="Retest Below Threshold">Retest Below Policy Threshold</option>
                      </Select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-500">Officer Notes</label>
                      <Textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Record evidential & retest observations…"
                        disabled={isReadOnly}
                      />
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                        disabled={isReadOnly}
                        onClick={() =>
                          updateConfirmation(activeCase.confirmation_id, {
                            evidential_result: Number(evidentialInput || 0),
                            retest_result: Number(retestInput || 0),
                            outcome: 'CLEARED',
                            clear_reason: clearReason,
                            notes: notes || `Cleared: ${clearReason}`
                          })
                        }
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Mark Cleared
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={isReadOnly}
                        onClick={() =>
                          updateConfirmation(activeCase.confirmation_id, {
                            evidential_result: Number(evidentialInput || 0),
                            retest_result: Number(retestInput || 0),
                            outcome: 'CONFIRMED_POSITIVE',
                            notes: notes || 'Confirmed positive; CLMS case & risk flag created; worker blocked for shift.',
                            blockWorker: true,
                            createFlag: true
                          })
                        }
                      >
                        <XCircle className="h-3.5 w-3.5" /> Confirm Positive (+ CLMS + Flag + Block Shift)
                      </Button>
                    </div>

                    {activeCase.outcome === 'CONFIRMED_POSITIVE' && (
                      <div className="mt-2 rounded border border-red-200 bg-red-50 p-2 text-[11px] text-red-900">
                        <div className="flex items-center gap-1 font-bold">
                          <ShieldAlert className="h-3.5 w-3.5" /> Enforcement Applied:
                        </div>
                        <div>• CLMS Case ID: <strong className="font-mono">{activeCase.clms_case_id}</strong></div>
                        <div>• Risk Flag added for {activeCase.worker_id}</div>
                        <div>• Worker blocked for remainder of Shift {activeWorker?.blocked_for_shift || 'active'}</div>
                      </div>
                    )}
                  </div>
                </div>
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
