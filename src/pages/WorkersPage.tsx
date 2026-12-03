import React, { useMemo, useState } from 'react';
import { RefreshCw, Upload, UserMinus, UserCheck } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, Drawer } from '@/components/ui/dialog';
import { Input, Select, Textarea } from '@/components/ui/input';
import { formatIstDateTime, formatMgL } from '@/lib/utils';
import type { Department, Worker } from '@/types/screening';

const SAMPLE_CSV = `worker_id,name,worker_type,contractor_firm,department,role,high_risk_role,shift,consent_given
C-209901,Ramesh Panda,Contractor,Kalinga Industrial Erectors,Blast Furnace,Hot Metal Crane Operator,Y,A,true
E-19902,Smita Mohanty,Employee,Steel Plant Direct,Steel Melt Shop,Shift Engineer,N,B,true
,Missing ID Row,Contractor,Utkal Heavy Logistics,Hot Strip Mill,Fitter,N,A,true`;

export function WorkersPage() {
  const {
    db,
    isReadOnly,
    bulkImportWorkers,
    deactivateWorker,
    retryDeviceSync
  } = useApp();

  const [search, setSearch] = useState('');
  const [shiftFilter, setShiftFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [incompleteOnly, setIncompleteOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [drawerWorkerId, setDrawerWorkerId] = useState<string | null>(null);
  const [deactivateConfirmId, setDeactivateConfirmId] = useState<string | null>(null);
  const [deactivateReason, setDeactivateReason] = useState('Contractor gate pass expired');
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState(SAMPLE_CSV);

  const departments = useMemo(
    () => Array.from(new Set(db.workers.map((w) => w.department))).sort(),
    [db.workers]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.workers.filter((w) => {
      if (shiftFilter !== 'ALL' && w.shift !== shiftFilter) return false;
      if (deptFilter !== 'ALL' && w.department !== deptFilter) return false;
      if (incompleteOnly && w.consent_given && w.enrolled_on_devices) return false;
      if (q) {
        const hay = `${w.worker_id} ${w.name} ${w.contractor_firm} ${w.department} ${w.role}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [db.workers, deptFilter, incompleteOnly, search, shiftFilter]);

  const pageSize = 25;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = filtered.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const drawerWorker = useMemo(
    () => db.workers.find((w) => w.worker_id === drawerWorkerId) || null,
    [db.workers, drawerWorkerId]
  );

  const drawerFace = useMemo(
    () => db.face_images.find((f) => f.worker_id === drawerWorkerId) || null,
    [db.face_images, drawerWorkerId]
  );

  const drawerFlags = useMemo(
    () => db.risk_flags.filter((f) => f.worker_id === drawerWorkerId),
    [db.risk_flags, drawerWorkerId]
  );

  const drawerHistory = useMemo(
    () => db.entry_events.filter((e) => e.person_id === drawerWorkerId).slice(0, 20),
    [db.entry_events, drawerWorkerId]
  );

  const drawerSyncRows = useMemo(() => {
    if (!drawerWorker) return [];
    const entryLanes = db.lanes.filter((l) => l.lane_type === 'entry');
    return entryLanes.map((l) => {
      const rec = db.device_sync.find((s) => s.worker_id === drawerWorker.worker_id && s.lane_id === l.lane_id);
      return {
        lane_id: l.lane_id,
        vendor: l.vendor,
        status: rec ? rec.status : drawerWorker.enrolled_on_devices ? 'synced' : 'pending',
        last_error: rec?.last_error || null
      };
    });
  }, [db.device_sync, db.lanes, drawerWorker]);

  // CSV preview parser
  const csvPreview = useMemo(() => {
    const lines = csvText.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) return { rows: [], errors: ['Provide header row + at least 1 data row.'] };
    const headers = lines[0].split(',').map((h) => h.trim());
    const rows: Array<{ raw: Partial<Worker>; error: string | null }> = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim());
      const obj: Record<string, string> = {};
      headers.forEach((h, idx) => {
        obj[h] = cols[idx] || '';
      });
      const err = !obj.worker_id || !obj.name || !obj.department ? `Row ${i}: missing worker_id, name, or department` : null;
      rows.push({
        raw: {
          worker_id: obj.worker_id,
          name: obj.name,
          worker_type: obj.worker_type === 'Employee' ? 'Employee' : 'Contractor',
          contractor_firm: obj.contractor_firm || 'Steel Plant Direct',
          department: (obj.department || 'Blast Furnace') as Department,
          role: obj.role || 'Operator',
          high_risk_role: obj.high_risk_role === 'Y' ? 'Y' : 'N',
          shift: (obj.shift as Worker['shift']) || 'A',
          consent_given: obj.consent_given !== 'false'
        },
        error: err
      });
    }
    return { rows, errors: rows.filter((r) => r.error).map((r) => r.error!) };
  }, [csvText]);

  const incompleteCount = useMemo(
    () => db.workers.filter((w) => !w.consent_given || !w.enrolled_on_devices).length,
    [db.workers]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Workers &amp; Enrolment ({db.workers.length.toLocaleString()})</h1>
          <p className="text-xs text-slate-500">
            60% contractors · ~12.5% high-risk roles · Click any worker row to open profile &amp; per-lane device sync.
          </p>
        </div>
        {!isReadOnly && (
          <Button variant="primary" onClick={() => setCsvOpen(true)}>
            <Upload className="h-3.5 w-3.5" /> Bulk CSV Import
          </Button>
        )}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-2 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Search worker ID, name, firm, role…"
              className="w-60"
            />
            <Select
              value={shiftFilter}
              onChange={(e) => {
                setShiftFilter(e.target.value);
                setPage(0);
              }}
              className="w-28"
            >
              <option value="ALL">All Shifts</option>
              <option value="A">Shift A</option>
              <option value="B">Shift B</option>
              <option value="C">Shift C</option>
            </Select>
            <Select
              value={deptFilter}
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setPage(0);
              }}
              className="w-48"
            >
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              variant={incompleteOnly ? 'amber' : 'outline'}
              onClick={() => {
                setIncompleteOnly((v) => !v);
                setPage(0);
              }}
            >
              Enrolment incomplete ({incompleteCount})
            </Button>
          </div>
          <div className="font-mono text-xs text-slate-500">
            Showing {filtered.length.toLocaleString()} matching · Page {safePage + 1}/{totalPages}
          </div>
        </CardContent>
      </Card>

      {/* Workers Table */}
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-50 font-mono text-[11px] uppercase text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="px-3 py-2">Worker ID</th>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Type / Firm</th>
                  <th className="px-3 py-2">Department &amp; Role</th>
                  <th className="px-3 py-2">Shift</th>
                  <th className="px-3 py-2">High Risk</th>
                  <th className="px-3 py-2">Consent</th>
                  <th className="px-3 py-2">Devices</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRows.map((w) => (
                  <tr
                    key={w.worker_id}
                    onClick={() => setDrawerWorkerId(w.worker_id)}
                    className="cursor-pointer hover:bg-blue-50/50"
                  >
                    <td className="px-3 py-2 font-mono font-semibold text-[#0b2a4a]">{w.worker_id}</td>
                    <td className="px-3 py-2 font-semibold text-slate-900">{w.name}</td>
                    <td className="px-3 py-2">
                      <div>{w.worker_type}</div>
                      <div className="text-[11px] text-slate-500">{w.contractor_firm}</div>
                    </td>
                    <td className="px-3 py-2">
                      <div>{w.department}</div>
                      <div className="text-[11px] text-slate-500">{w.role}</div>
                    </td>
                    <td className="px-3 py-2 font-mono font-bold">{w.shift}</td>
                    <td className="px-3 py-2">
                      {w.high_risk_role === 'Y' ? (
                        <Badge variant="warning">HIGH RISK</Badge>
                      ) : (
                        <span className="text-slate-400">N</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <Badge variant={w.consent_given ? 'success' : 'destructive'}>
                        {w.consent_given ? 'Given' : 'Missing'}
                      </Badge>
                    </td>
                    <td className="px-3 py-2">
                      <Badge variant={w.enrolled_on_devices ? 'success' : 'warning'}>
                        {w.enrolled_on_devices ? 'Synced' : 'Incomplete'}
                      </Badge>
                    </td>
                    <td className="px-3 py-2">
                      <Badge variant={w.active ? 'default' : 'destructive'}>
                        {w.active ? 'Active' : 'Inactive'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-xs">
            <Button size="sm" variant="outline" disabled={safePage === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
              Previous
            </Button>
            <span className="font-mono text-slate-500">
              Page {safePage + 1} of {totalPages}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            >
              Next
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Worker Profile Drawer */}
      <Drawer
        open={Boolean(drawerWorker)}
        onClose={() => setDrawerWorkerId(null)}
        title={drawerWorker ? `${drawerWorker.name} (${drawerWorker.worker_id})` : ''}
        subtitle={drawerWorker ? `${drawerWorker.department} · ${drawerWorker.role} · Shift ${drawerWorker.shift}` : ''}
      >
        {drawerWorker && (
          <div className="space-y-4 text-xs">
            {/* Identity & Consent */}
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-bold text-[#0b2a4a]">Identity &amp; DPDP Consent</span>
                {drawerWorker.active && !isReadOnly && (
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => setDeactivateConfirmId(drawerWorker.worker_id)}
                  >
                    <UserMinus className="h-3 w-3" /> Deactivate Worker
                  </Button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                <div>Code: <strong className="font-mono">{drawerWorker.employee_or_contractor_code}</strong></div>
                <div>Type: <strong>{drawerWorker.worker_type}</strong></div>
                <div>Firm: <strong>{drawerWorker.contractor_firm}</strong></div>
                <div>High-Risk Role: <strong>{drawerWorker.high_risk_role}</strong></div>
                <div>Consent: <Badge variant={drawerWorker.consent_given ? 'success' : 'destructive'}>{drawerWorker.consent_given ? 'Given' : 'Missing'}</Badge></div>
                <div>Status: <Badge variant={drawerWorker.active ? 'success' : 'destructive'}>{drawerWorker.active ? 'Active' : 'Deactivated'}</Badge></div>
              </div>
            </div>

            {/* Face Image & Quality Score */}
            <div className="flex items-center gap-3 rounded-md border border-slate-200 p-3">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-500">
                <UserCheck className="h-7 w-7" />
              </div>
              <div>
                <div className="font-bold text-slate-900">Enrolled Face Template</div>
                <div className="font-mono text-[11px] text-slate-500">
                  {drawerFace?.image_ref || `s3://faces/${drawerWorker.worker_id}.jpg`}
                </div>
                <div className="mt-1">
                  Quality Score:{' '}
                  <Badge variant={(drawerFace?.quality_score ?? 0.9) >= 0.75 ? 'success' : 'warning'}>
                    {drawerFace?.quality_score ?? 0.92}
                  </Badge>
                </div>
              </div>
            </div>

            {/* Device Sync per Lane with Retry */}
            <div>
              <div className="mb-1.5 font-bold text-[#0b2a4a]">Device Sync per Lane (GATE1-L01..L08)</div>
              <div className="grid grid-cols-2 gap-2">
                {drawerSyncRows.map((s) => (
                  <div key={s.lane_id} className="flex items-center justify-between rounded border border-slate-200 p-2">
                    <div>
                      <div className="font-mono font-bold text-slate-800">{s.lane_id}</div>
                      {s.last_error && <div className="text-[10px] text-red-600">{s.last_error}</div>}
                    </div>
                    <div className="flex items-center gap-1">
                      <Badge variant={s.status === 'synced' ? 'success' : s.status === 'failed' ? 'destructive' : 'warning'}>
                        {s.status}
                      </Badge>
                      {s.status !== 'synced' && !isReadOnly && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-1.5"
                          onClick={() => retryDeviceSync(drawerWorker.worker_id, s.lane_id)}
                        >
                          <RefreshCw className="h-3 w-3" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Risk Flags */}
            <div>
              <div className="mb-1.5 font-bold text-[#0b2a4a]">Risk Flags ({drawerFlags.length})</div>
              {drawerFlags.length === 0 ? (
                <div className="text-slate-500">No risk flags on record.</div>
              ) : (
                <div className="space-y-1.5">
                  {drawerFlags.map((f) => (
                    <div key={f.flag_id} className="rounded border border-amber-200 bg-amber-50 p-2">
                      <strong>{f.flag_id} · {f.reason}</strong> — Set by {f.set_by} (valid until {f.valid_until})
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 30-Day Screening History */}
            <div>
              <div className="mb-1.5 font-bold text-[#0b2a4a]">Recent Screening History ({drawerHistory.length})</div>
              {drawerHistory.length === 0 ? (
                <div className="text-slate-500">No recent gate crossings.</div>
              ) : (
                <div className="space-y-1">
                  {drawerHistory.map((h) => (
                    <div key={h.event_id} className="flex items-center justify-between rounded border border-slate-100 bg-slate-50 px-2.5 py-1.5">
                      <span className="font-mono text-[11px]">
                        {formatIstDateTime(h.time)} · {h.lane_id}
                      </span>
                      <span className="flex items-center gap-2 font-mono">
                        {h.alcohol_tested ? formatMgL(h.alcohol_value) : 'Face-only'}
                        <Badge variant={h.device_decision === 'PASS' ? 'success' : 'destructive'}>
                          {h.device_decision}
                        </Badge>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Deactivate Worker Confirmation Dialog */}
      <Dialog
        open={Boolean(deactivateConfirmId)}
        onClose={() => setDeactivateConfirmId(null)}
        title={`Confirm Worker Deactivation — ${deactivateConfirmId || ''}`}
        subtitle="Deactivated workers are removed from gate access permissions and marked inactive."
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-slate-700">Reason</label>
            <Input value={deactivateReason} onChange={(e) => setDeactivateReason(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeactivateConfirmId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (deactivateConfirmId) {
                  deactivateWorker(deactivateConfirmId, deactivateReason);
                  setDeactivateConfirmId(null);
                }
              }}
            >
              Confirm Deactivate
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Bulk CSV Import Modal with Row Error Preview */}
      <Dialog
        open={csvOpen}
        onClose={() => setCsvOpen(false)}
        title="Bulk CSV Import (HR / CLMS Export)"
        subtitle="Preview validates required columns before inserting into roster."
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-3 text-xs">
          <Textarea rows={5} value={csvText} onChange={(e) => setCsvText(e.target.value)} className="font-mono text-[11px]" />

          <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
            <div className="mb-1.5 flex items-center justify-between font-bold">
              <span>CSV Preview ({csvPreview.rows.length} rows)</span>
              <Badge variant={csvPreview.errors.length > 0 ? 'warning' : 'success'}>
                {csvPreview.errors.length} row error(s)
              </Badge>
            </div>
            <div className="max-h-40 space-y-1 overflow-y-auto">
              {csvPreview.rows.map((r, i) => (
                <div
                  key={i}
                  className={`flex items-center justify-between rounded px-2 py-1 ${
                    r.error ? 'bg-red-100 text-red-900' : 'bg-white text-slate-700'
                  }`}
                >
                  <span className="font-mono">
                    {r.raw.worker_id || '—'} · {r.raw.name || '—'} · {r.raw.department || '—'}
                  </span>
                  <span className="text-[11px] font-semibold">{r.error || 'VALID'}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCsvOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                bulkImportWorkers(csvPreview.rows.filter((r) => !r.error).map((r) => r.raw));
                setCsvOpen(false);
              }}
            >
              Import Valid Rows ({csvPreview.rows.filter((r) => !r.error).length})
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
