(function () {
  'use strict';

  const { api, toast, escapeHtml, connectWS } = window.ALCO;
  let countdownHandle = null;

  async function loadPeakMode() {
    try {
      const [pm, logsRes] = await Promise.all([
        api('/api/peak-mode'),
        api(`/api/audit-logs?q=${encodeURIComponent(document.getElementById('audit-search')?.value || '')}`)
      ]);
      renderStatus(pm);
      renderApprovalBox(pm);
      renderLanes(pm.lanes);
      renderProtectedSummary(pm);
      renderAudit(logsRes.logs);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function renderStatus(pm) {
    const badge = document.getElementById('peak-status-badge');
    const timer = document.getElementById('peak-timer-badge');
    const topPill = document.getElementById('topbar-peak-pill');
    if (countdownHandle) clearInterval(countdownHandle);

    if (pm.active) {
      badge.textContent = 'STATUS: PEAK MODE ACTIVE';
      badge.className = 'tag tag-amber';
      if (topPill) { topPill.textContent = 'MODE: ACTIVE'; topPill.className = 'top-pill tag-amber'; }

      const updateClock = () => {
        const ms = new Date(pm.active.end).getTime() - Date.now();
        if (ms <= 0) {
          timer.textContent = 'Reverting…';
          clearInterval(countdownHandle);
          setTimeout(loadPeakMode, 1000);
          return;
        }
        const totalSec = Math.floor(ms / 1000);
        const m = Math.floor(totalSec / 60);
        const s = String(totalSec % 60).padStart(2, '0');
        timer.textContent = `Auto-reverts in ${m}:${s}`;
        timer.className = 'tag tag-blue';
      };
      updateClock();
      countdownHandle = setInterval(updateClock, 1000);
    } else if (pm.pending) {
      badge.textContent = 'STATUS: PENDING 2ND APPROVAL';
      badge.className = 'tag tag-blue';
      timer.textContent = 'Awaiting second user';
      timer.className = 'tag tag-slate';
    } else {
      badge.textContent = 'STATUS: NORMAL MODE';
      badge.className = 'tag tag-green';
      timer.textContent = 'All lanes testing';
      timer.className = 'tag tag-slate';
      if (topPill) { topPill.textContent = 'MODE: NORMAL'; topPill.className = 'top-pill'; }
    }
  }

  function renderApprovalBox(pm) {
    const box = document.getElementById('peak-approval-box');
    if (!box) return;

    if (pm.pending) {
      box.innerHTML = `
        <div class="callout-box">
          <strong>Pending Request #${pm.pending.id}</strong><br/>
          Requested by <code>${escapeHtml(pm.pending.requested_by)}</code> · Test Lanes: ${pm.pending.test_lanes} · Face-Only: ${pm.pending.face_only_lanes} · Duration: ${pm.pending.duration_minutes} min · Sample: ${pm.pending.sample_pct}%
        </div>
        <form id="peak-approve-form" style="margin-top: 0.75rem;">
          <div class="toolbar-actions">
            <input type="text" id="pk-approver" class="input-dark" value="safety_manager_b" placeholder="Second approver name" style="max-width: 240px;" required />
            <button type="submit" class="btn btn-success btn-sm">Approve &amp; Activate Peak Mode</button>
          </div>
        </form>`;

      document.getElementById('peak-approve-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await api(`/api/peak-mode/${pm.pending.id}/approve`, {
            method: 'POST',
            body: { approved_by: document.getElementById('pk-approver').value.trim() }
          });
          toast('Peak Mode approved and activated across lanes!', 'success');
          loadPeakMode();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    } else if (pm.active) {
      box.innerHTML = `
        <div class="callout-box">
          <strong>Active Window #${pm.active.id}</strong><br/>
          Requested by <code>${escapeHtml(pm.active.requested_by)}</code> &rarr; Approved by <code>${escapeHtml(pm.active.approved_by)}</code>.<br/>
          Flagged, high-risk, and ${pm.sampledWorkers.length} sampled worker(s) are locked out of <code>face_only</code> lanes.
        </div>`;
    } else {
      box.innerHTML = '<div class="muted">No pending Peak Mode request. Submit Step 1 on the left to test dual-user approval.</div>';
    }
  }

  function renderLanes(lanes) {
    const el = document.getElementById('peak-lanes-grid');
    if (!el) return;
    el.innerHTML = lanes
      .map(
        (l) => `
        <div class="lane-tile ${l.role === 'face_only' ? 'lane-face' : 'lane-test'}">
          <span class="lane-id">${escapeHtml(l.id)} · ${escapeHtml(l.vendor)}</span>
          <span class="lane-role">${l.role === 'face_only' ? 'FACE-ONLY (High-Risk Blocked)' : 'TEST (Face + Breath)'}</span>
        </div>`
      )
      .join('');
  }

  function renderProtectedSummary(pm) {
    const el = document.getElementById('peak-protected-summary');
    if (!el) return;
    const sampledHtml = pm.sampledWorkers.length
      ? pm.sampledWorkers.map((w) => `<span class="tag tag-amber">${escapeHtml(w.name)} (${escapeHtml(w.worker_id)})</span>`).join(' ')
      : '<span class="muted">No random shift sample active (Normal Mode).</span>';
    el.innerHTML = `
      <div class="kpi-strip-4" style="grid-template-columns: repeat(3, minmax(0, 1fr)); margin-bottom: 0.75rem;">
        <div class="kpi-card"><span class="kpi-label">High-Risk Roles</span><strong class="kpi-big">${pm.highRiskCount}</strong></div>
        <div class="kpi-card"><span class="kpi-label">Active Risk Flags</span><strong class="kpi-big">${pm.flaggedCount}</strong></div>
        <div class="kpi-card"><span class="kpi-label">Shift Sampled</span><strong class="kpi-big">${pm.sampledWorkers.length}</strong></div>
      </div>
      <div><strong style="font-size:0.84rem;">Randomly Sampled Workers:</strong><div class="toolbar-actions" style="margin-top:0.45rem;">${sampledHtml}</div></div>`;
  }

  function renderAudit(logs) {
    const table = document.getElementById('peak-audit-table');
    if (!table) return;
    table.innerHTML = `
      <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Detail</th></tr></thead>
      <tbody>
        ${logs
          .slice(0, 20)
          .map(
            (r) => `
          <tr>
            <td><code>${escapeHtml(new Date(r.created_at).toLocaleTimeString())}</code></td>
            <td><strong>${escapeHtml(r.actor)}</strong></td>
            <td><code>${escapeHtml(r.action)}</code></td>
            <td class="muted">${escapeHtml(r.after_val || r.before_val || '—')}</td>
          </tr>`
          )
          .join('')}
      </tbody>`;
  }

  function renderReferenceSchema() {
    const mvp = window.__ALCO_DATASETS__?.mvp1;
    if (!mvp) return;
    document.getElementById('schema-grid').innerHTML = mvp.data_model
      .map((t) => `<div class="schema-card"><strong>${escapeHtml(t.table)}</strong><span>${escapeHtml(t.key_fields.join(', '))}</span></div>`)
      .join('');
    document.getElementById('platform-api-table').innerHTML = `
      <thead><tr><th>Method and path</th><th>Purpose</th></tr></thead>
      <tbody>${mvp.platform_apis.map((a) => `<tr><td><code>${escapeHtml(a.method_path)}</code></td><td>${escapeHtml(a.purpose)}</td></tr>`).join('')}</tbody>`;
  }

  function bindEvents() {
    document.getElementById('peak-request-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/peak-mode/request', {
          method: 'POST',
          body: {
            requested_by: document.getElementById('pk-requester').value.trim(),
            test_lanes: Number(document.getElementById('pk-test-lanes').value),
            face_only_lanes: Number(document.getElementById('pk-face-lanes').value),
            duration_minutes: Number(document.getElementById('pk-duration').value),
            sample_pct: Number(document.getElementById('pk-sample').value)
          }
        });
        toast('Peak Mode request created. Approve with a different user.', 'info');
        loadPeakMode();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    document.getElementById('disable-peak-btn')?.addEventListener('click', async () => {
      try {
        await api('/api/peak-mode/disable', { method: 'POST', body: { actor: 'supervisor' } });
        toast('Reverted all lanes to Normal Mode.', 'success');
        loadPeakMode();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    document.getElementById('audit-search')?.addEventListener('input', loadPeakMode);
  }

  renderReferenceSchema();
  bindEvents();
  loadPeakMode();
  connectWS((msg) => {
    if (msg.type === 'PEAK_MODE_CHANGED' || msg.type === 'SCREEN_EVENT') loadPeakMode();
  });
})();
