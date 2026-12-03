import React, { useMemo, useState } from 'react';
import { Flag, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import type { RiskFlag, ShiftCode } from '@/types/screening';

export function RiskFlagsSamplingPage() {
  const { db, workerMap, selectedShift, isReadOnly, addRiskFlag, removeRiskFlag, redrawShiftSample } = useApp();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'EXPIRED'>('ALL');
  const [addOpen, setAddOpen] = useState(false);
  const [newWorkerId, setNewWorkerId] = useState(db.workers[0]?.worker_id || 'E-10001');
  const [newReason, setNewReason] = useState<RiskFlag['reason']>('Manual');
  const [newValidUntil, setNewValidUntil] = useState('2026-12-31 23:59:59');

  const todayCutoff = '2026-12-03 00:00:00';

  const filteredFlags = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.risk_flags.filter((f) => {
      const isActive = f.valid_until >= todayCutoff;
      if (statusFilter === 'ACTIVE' && !isActive) return false;
      if (statusFilter === 'EXPIRED' && isActive) return false;
      if (q) {
        const w = workerMap.get(f.worker_id);
        const hay = `${f.flag_id} ${f.worker_id} ${w?.name || ''} ${f.reason}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [db.risk_flags, search, statusFilter, workerMap]);

  const activeShift: ShiftCode = selectedShift === 'All' ? 'A' : selectedShift;
  const currentSamples = useMemo(
    () => db.shift_samples.filter((s) => s.shift === activeShift),
    [activeShift, db.shift_samples]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Risk Flags &amp; Shift Random Sampling</h1>
          <p className="text-xs text-slate-500">
            Flagged workers, ~12.5% high-risk roles, and 25% random shift samples are always tested during Peak Mode.
          </p>
        </div>
        {!isReadOnly && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => redrawShiftSample(activeShift)}>
              <RefreshCw className="h-3.5 w-3.5" /> Redraw Shift {activeShift} 25% Sample
            </Button>
            <Button variant="primary" onClick={() => setAddOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Add Risk Flag
            </Button>
          </div>
        )}
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="p-3.5">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Total Risk Flags</div>
            <div className="mt-1 font-mono text-xl font-bold text-[#0b2a4a]">{db.risk_flags.length}</div>
            <div className="text-[11px] text-slate-500">
              {db.risk_flags.filter((f) => f.valid_until >= todayCutoff).length} active ·{' '}
              {db.risk_flags.filter((f) => f.valid_until < todayCutoff).length} expired
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <div className="text-[11px] font-semibold uppercase text-slate-500">High-Risk Roles</div>
            <div className="mt-1 font-mono text-xl font-bold text-amber-700">
              {db.workers.filter((w) => w.high_risk_role === 'Y').length}
            </div>
            <div className="text-[11px] text-slate-500">~12.5% of 6,000 plant workforce</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Shift {activeShift} Random Sample (25%)</div>
            <div className="mt-1 font-mono text-xl font-bold text-blue-700">{currentSamples.length}</div>
            <div className="text-[11px] text-slate-500">Drawn from non-flagged, non-high-risk pool</div>
          </CardContent>
        </Card>
      </div>

      {/* Flags Table */}
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <CardTitle className="flex items-center gap-1.5">
            <Flag className="h-4 w-4 text-amber-600" /> Risk Flags ({filteredFlags.length})
          </CardTitle>
          <div className="flex gap-2">
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search flag / worker…" className="w-48" />
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'EXPIRED')} className="w-32">
              <option value="ALL">All Flags</option>
              <option value="ACTIVE">Active Only</option>
              <option value="EXPIRED">Expired Only</option>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="max-h-[400px] overflow-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 font-mono text-[11px] uppercase text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="px-3 py-2">Flag ID</th>
                  <th className="px-3 py-2">Worker</th>
                  <th className="px-3 py-2">Reason</th>
                  <th className="px-3 py-2">Set By</th>
                  <th className="px-3 py-2">Valid Until</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredFlags.map((f) => {
                  const w = workerMap.get(f.worker_id);
                  const isActive = f.valid_until >= todayCutoff;
                  return (
                    <tr key={f.flag_id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-mono font-semibold text-[#0b2a4a]">{f.flag_id}</td>
                      <td className="px-3 py-2">
                        <div className="font-semibold">{w?.name || f.worker_id}</div>
                        <div className="font-mono text-[10px] text-slate-500">{f.worker_id} · {w?.department}</div>
                      </td>
                      <td className="px-3 py-2"><Badge variant="warning">{f.reason}</Badge></td>
                      <td className="px-3 py-2 text-slate-600">{f.set_by}</td>
                      <td className="px-3 py-2 font-mono text-[11px]">{f.valid_until}</td>
                      <td className="px-3 py-2">
                        <Badge variant={isActive ? 'destructive' : 'default'}>{isActive ? 'ACTIVE' : 'EXPIRED'}</Badge>
                      </td>
                      <td className="px-3 py-2">
                        {!isReadOnly && (
                          <Button size="sm" variant="outline" onClick={() => removeRiskFlag(f.flag_id)}>
                            <Trash2 className="h-3 w-3 text-red-600" /> Remove
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Add Risk Flag Dialog */}
      <Dialog open={addOpen} onClose={() => setAddOpen(false)} title="Add Risk Flag">
        <div className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-slate-700">Worker</label>
            <Select value={newWorkerId} onChange={(e) => setNewWorkerId(e.target.value)}>
              {db.workers.slice(0, 60).map((w) => (
                <option key={w.worker_id} value={w.worker_id}>
                  {w.name} ({w.worker_id}) — {w.department}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700">Reason</label>
            <Select value={newReason} onChange={(e) => setNewReason(e.target.value as RiskFlag['reason'])}>
              <option value="Baseline positive">Baseline positive</option>
              <option value="Incident">Incident</option>
              <option value="Manual">Manual</option>
            </Select>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-700">Valid Until (IST)</label>
            <Input value={newValidUntil} onChange={(e) => setNewValidUntil(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                addRiskFlag(newWorkerId, newReason, newValidUntil);
                setAddOpen(false);
              }}
            >
              Add Flag
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
