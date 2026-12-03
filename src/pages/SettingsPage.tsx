import React, { useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { mgLToBac100ml } from '@/lib/utils';

export function SettingsPage() {
  const { db, isReadOnly, updateSettings, resetPrototypeData } = useApp();
  const [threshold, setThreshold] = useState(String(db.settings.policy_threshold_mg_per_L));
  const [retestMin, setRetestMin] = useState(String(db.settings.retest_wait_minutes));
  const [amberMin, setAmberMin] = useState(String(db.settings.amber_wait_minutes));
  const [samplePct, setSamplePct] = useState(String(db.settings.peak_sample_pct));
  const [calWarnPct, setCalWarnPct] = useState(String(db.settings.calibration_warn_pct));
  const [retentionDays, setRetentionDays] = useState(String(db.settings.dpdp_retention_days));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Plant Screening Policy &amp; Settings</h1>
          <p className="text-xs text-slate-500">
            Configure breath-alcohol threshold (mg/L), confirmation SLAs, Peak Mode sampling, and India DPDP Act 2023 retention.
          </p>
        </div>
        {!isReadOnly && (
          <Button variant="outline" onClick={resetPrototypeData}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset Seeded Demo Data
          </Button>
        )}
      </div>

      <Card className="max-w-2xl">
        <CardHeader className="border-b border-slate-100 pb-3">
          <CardTitle>Policy &amp; Compliance Parameters</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 pt-4 text-xs">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Policy Threshold (mg/L)</label>
              <Input type="number" step="0.005" value={threshold} onChange={(e) => setThreshold(e.target.value)} disabled={isReadOnly} />
              <div className="mt-1 font-mono text-[10px] text-slate-500">
                BAC equivalent: {mgLToBac100ml(Number(threshold || 0))}
              </div>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Confirmation Retest Timer (min)</label>
              <Input type="number" value={retestMin} onChange={(e) => setRetestMin(e.target.value)} disabled={isReadOnly} />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Amber SLA Wait Warning (min)</label>
              <Input type="number" value={amberMin} onChange={(e) => setAmberMin(e.target.value)} disabled={isReadOnly} />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Peak Mode Random Sample (%)</label>
              <Input type="number" value={samplePct} onChange={(e) => setSamplePct(e.target.value)} disabled={isReadOnly} />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">Calibration Warning Threshold (%)</label>
              <Input type="number" value={calWarnPct} onChange={(e) => setCalWarnPct(e.target.value)} disabled={isReadOnly} />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700">DPDP Act 2023 Snapshot Retention (days)</label>
              <Input type="number" value={retentionDays} onChange={(e) => setRetentionDays(e.target.value)} disabled={isReadOnly} />
            </div>
          </div>

          {!isReadOnly && (
            <Button
              variant="primary"
              onClick={() =>
                updateSettings({
                  policy_threshold_mg_per_L: Number(threshold || 0.05),
                  retest_wait_minutes: Number(retestMin || 15),
                  amber_wait_minutes: Number(amberMin || 20),
                  peak_sample_pct: Number(samplePct || 25),
                  calibration_warn_pct: Number(calWarnPct || 90),
                  dpdp_retention_days: Number(retentionDays || 90)
                })
              }
            >
              <Save className="h-3.5 w-3.5" /> Save Settings
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
