import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { Download } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const COLORS = ['#0b2a4a', '#2563eb', '#15803d', '#d97706', '#b91c1c', '#64748b'];

export function AnalyticsReportsPage() {
  const { db, visibleEvents, workerMap, pushToast } = useApp();

  // 1. Screening by Shift
  const shiftData = useMemo(() => {
    const counts: Record<string, { shift: string; passed: number; holds: number; refused: number }> = {
      A: { shift: 'Shift A', passed: 0, holds: 0, refused: 0 },
      B: { shift: 'Shift B', passed: 0, holds: 0, refused: 0 },
      C: { shift: 'Shift C', passed: 0, holds: 0, refused: 0 }
    };
    for (const e of db.entry_events) {
      const c = counts[e.shift];
      if (!c) continue;
      if (e.device_decision === 'PASS') c.passed++;
      else if (e.device_decision === 'HOLD') c.holds++;
      else c.refused++;
    }
    return Object.values(counts);
  }, [db.entry_events]);

  // 2. Screening Outcomes Pie
  const outcomeData = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of visibleEvents) {
      map.set(e.device_decision, (map.get(e.device_decision) || 0) + 1);
    }
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [visibleEvents]);

  // 3. Employee vs Contractor
  const workerTypeData = useMemo(() => {
    let emp = 0;
    let con = 0;
    for (const e of visibleEvents) {
      const w = workerMap.get(e.person_id);
      if (w?.worker_type === 'Employee') emp++;
      else if (w?.worker_type === 'Contractor') con++;
    }
    return [
      { name: 'Employee', value: emp },
      { name: 'Contractor', value: con }
    ];
  }, [visibleEvents, workerMap]);

  // 4. Department-wise Screening
  const deptData = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of visibleEvents) {
      const w = workerMap.get(e.person_id);
      const dept = w?.department || 'Unknown';
      map.set(dept, (map.get(dept) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([department, count]) => ({ department, count }))
      .sort((a, b) => b.count - a.count);
  }, [visibleEvents, workerMap]);

  // 5. Lane-wise Activity
  const laneData = useMemo(() => {
    const map = new Map<string, { lane: string; total: number; tested: number }>();
    for (const l of db.lanes.filter((x) => x.lane_type === 'entry')) {
      map.set(l.lane_id, { lane: l.lane_id.replace('GATE1-', ''), total: 0, tested: 0 });
    }
    for (const e of visibleEvents) {
      const item = map.get(e.lane_id);
      if (!item) continue;
      item.total++;
      if (e.alcohol_tested) item.tested++;
    }
    return Array.from(map.values());
  }, [db.lanes, visibleEvents]);

  // 6. Arrival Wave over Hours
  const hourlyData = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of visibleEvents) {
      const hh = e.time.slice(11, 13);
      const key = `${hh}:00`;
      map.set(key, (map.get(key) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([hour, events]) => ({ hour, events }))
      .sort((a, b) => a.hour.localeCompare(b.hour));
  }, [visibleEvents]);

  const exportCsv = () => {
    const headers = ['event_id', 'time', 'shift', 'lane_id', 'person_id', 'alcohol_tested', 'alcohol_value_mg_L', 'device_decision', 'risk_reason'];
    const lines = [
      headers.join(','),
      ...visibleEvents.slice(0, 1000).map((e) =>
        [
          e.event_id,
          e.time,
          e.shift,
          e.lane_id,
          e.person_id,
          e.alcohol_tested,
          e.alcohol_value ?? '',
          e.device_decision,
          e.risk_reason
        ].join(',')
      )
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `alcohol_screening_events_${visibleEvents.length}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    pushToast('Exported screening events CSV.', 'success');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Analytics &amp; Compliance Reports</h1>
          <p className="text-xs text-slate-500">
            Visualizing {visibleEvents.length.toLocaleString()} screening events in active shift filter.
          </p>
        </div>
        <Button variant="primary" onClick={exportCsv}>
          <Download className="h-3.5 w-3.5" /> Export Filtered CSV
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Hourly Screening Activity (IST)</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={hourlyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="hour" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area type="monotone" dataKey="events" stroke="#0b2a4a" fill="#93c5fd" />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Screening Distribution by Shift (All Day)</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={shiftData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="shift" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="passed" fill="#15803d" name="PASS" />
                <Bar dataKey="refused" fill="#d97706" name="Refused/Retry" />
                <Bar dataKey="holds" fill="#b91c1c" name="HOLD" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Department-Wise Screening</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deptData} layout="vertical" margin={{ left: 30 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis dataKey="department" type="category" width={130} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#0b2a4a" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Lane-Wise Activity (Odd: Mantra · Even: Hikvision)</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={laneData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="lane" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="total" fill="#0b2a4a" name="Total Entries" />
                <Bar dataKey="tested" fill="#2563eb" name="Alcohol Tested" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Employee vs Contractor Screening</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={workerTypeData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={80} label>
                  {workerTypeData.map((_, idx) => (
                    <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Screening Outcomes Breakdown</CardTitle></CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={outcomeData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={80}>
                  {outcomeData.map((_, idx) => (
                    <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 10 }} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
