import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Cpu, RefreshCw, Wrench } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatMgL } from '@/lib/utils';

export function LanesDevicesPage() {
  const { db, isReadOnly, updateLane, pushToast } = useApp();

  const blowsTodayByLane = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of db.entry_events) {
      if (e.alcohol_tested) {
        map.set(e.lane_id, (map.get(e.lane_id) || 0) + 1);
      }
    }
    return map;
  }, [db.entry_events]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Lanes &amp; Devices Health</h1>
          <p className="text-xs text-slate-500">
            8 entry lanes (Mantra IPAS-AI odd, Hikvision MinMoe even) + 2 evidential confirmation lanes. Policy threshold: {formatMgL(db.settings.policy_threshold_mg_per_L)}.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader className="border-b border-slate-100 pb-3">
          <CardTitle className="flex items-center gap-1.5">
            <Cpu className="h-4 w-4 text-[#0b2a4a]" /> Gate 1 Device Matrix
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-50 font-mono text-[11px] uppercase text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="px-3 py-2">Lane ID</th>
                  <th className="px-3 py-2">Vendor &amp; Model</th>
                  <th className="px-3 py-2">IP / Role</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Threshold vs Policy</th>
                  <th className="px-3 py-2">Calibration &amp; Blows</th>
                  <th className="px-3 py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.lanes.map((l) => {
                  const blowsToday = blowsTodayByLane.get(l.lane_id) || 0;
                  const totalBlows = l.blows_before_today + blowsToday;
                  const calPct = Math.round((totalBlows / l.calibration_interval) * 100);
                  const calWarn = calPct >= db.settings.calibration_warn_pct;
                  const mismatch = l.lane_type === 'entry' && l.device_threshold_mg_per_L !== db.settings.policy_threshold_mg_per_L;

                  return (
                    <tr
                      key={l.lane_id}
                      className={mismatch ? 'bg-red-50/70' : calWarn ? 'bg-amber-50/60' : 'hover:bg-slate-50'}
                    >
                      <td className="px-3 py-2.5 font-mono font-bold text-[#0b2a4a]">
                        {l.lane_id}
                        <div className="text-[10px] font-normal text-slate-500">{l.lane_type}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-900">{l.vendor}</div>
                        <div className="text-[11px] text-slate-500">{l.model}</div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px]">
                        <div>{l.device_ip}</div>
                        <Badge variant={l.current_role === 'face_only' ? 'info' : 'navy'}>
                          {l.current_role}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-col gap-1">
                          <Badge variant={l.online ? 'success' : 'destructive'}>
                            {l.online ? 'ONLINE' : 'OFFLINE'}
                          </Badge>
                          <Badge variant={l.sensor_ready ? 'default' : 'warning'}>
                            {l.sensor_ready ? 'Sensor Ready' : 'Not Ready'}
                          </Badge>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        {mismatch ? (
                          <div className="space-y-1">
                            <Badge variant="destructive">
                              <AlertTriangle className="mr-1 h-3 w-3" />
                              BREACH: {l.device_threshold_mg_per_L.toFixed(3)} != {db.settings.policy_threshold_mg_per_L.toFixed(3)}
                            </Badge>
                            {!isReadOnly && (
                              <div>
                                <Button
                                  size="sm"
                                  variant="primary"
                                  onClick={() => updateLane(l.lane_id, { device_threshold_mg_per_L: db.settings.policy_threshold_mg_per_L })}
                                >
                                  <Wrench className="h-3 w-3" /> Sync to {db.settings.policy_threshold_mg_per_L.toFixed(3)}
                                </Button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <Badge variant="success">
                            <CheckCircle2 className="mr-1 h-3 w-3" /> {l.device_threshold_mg_per_L.toFixed(3)} mg/L OK
                          </Badge>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px]">
                        <div>
                          {totalBlows.toLocaleString()} / {l.calibration_interval.toLocaleString()} ({calPct}%)
                        </div>
                        <div className="mt-1 h-1.5 w-32 overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full ${calWarn ? 'bg-amber-600' : 'bg-emerald-600'}`}
                            style={{ width: `${Math.min(100, calPct)}%` }}
                          />
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-500">Last cal: {l.last_calibration}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        {!isReadOnly && (
                          <div className="flex flex-wrap gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => updateLane(l.lane_id, { online: !l.online })}
                            >
                              {l.online ? 'Set Offline' : 'Set Online'}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => pushToast(`Polled ${l.lane_id} health: ${l.online ? 'OK' : 'OFFLINE'}`, 'info')}
                            >
                              <RefreshCw className="h-3 w-3" />
                            </Button>
                          </div>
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
    </div>
  );
}
