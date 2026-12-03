import React, { useMemo, useState } from 'react';
import { FileText } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

export function AuditLogPage() {
  const { db } = useApp();
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.audit_log.filter((a) => {
      if (!q) return true;
      return `${a.actor} ${a.action} ${a.object} ${a.before} ${a.after} ${a.reason}`.toLowerCase().includes(q);
    });
  }, [db.audit_log, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Immutable Audit Log</h1>
          <p className="text-xs text-slate-500">
            Tracks Peak Mode approvals/reverts, manual overrides, confirmations, risk flags, and settings changes.
          </p>
        </div>
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search actor, action, object…"
          className="w-64"
        />
      </div>

      <Card>
        <CardHeader className="border-b border-slate-100 pb-3">
          <CardTitle className="flex items-center gap-1.5">
            <FileText className="h-4 w-4 text-[#0b2a4a]" /> Audit Trail ({filtered.length} entries)
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-50 font-mono text-[11px] uppercase text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="px-3 py-2">Time (IST)</th>
                  <th className="px-3 py-2">Actor</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Object</th>
                  <th className="px-3 py-2">Before &rarr; After</th>
                  <th className="px-3 py-2">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((a) => (
                  <tr key={a.audit_id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600">{a.time}</td>
                    <td className="px-3 py-2 font-semibold text-slate-900">{a.actor}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-[#0b2a4a]">{a.action}</td>
                    <td className="px-3 py-2 font-mono">{a.object}</td>
                    <td className="px-3 py-2 text-slate-700">
                      <span className="text-slate-400">{a.before}</span> &rarr; <strong>{a.after}</strong>
                    </td>
                    <td className="px-3 py-2 text-slate-600">{a.reason}</td>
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
