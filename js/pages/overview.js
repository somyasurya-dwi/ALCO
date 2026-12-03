(function () {
  'use strict';

  const { api, toast, escapeHtml, connectWS } = window.ALCO;

  async function loadOverview() {
    try {
      const [kpis, workersRes] = await Promise.all([api('/api/kpis'), api('/api/workers')]);
      renderKpis(kpis);
      renderEvents(kpis.recentEvents);
      renderConfirmations(kpis.openConfirmations);
      renderMiniLanes(kpis.lanes);
      populateSimulatorControls(workersRes.workers, kpis.lanes);

      const peakPill = document.getElementById('topbar-peak-pill');
      if (peakPill) {
        peakPill.textContent = `MODE: ${kpis.peakMode}`;
        peakPill.className = kpis.peakMode === 'ACTIVE' ? 'top-pill tag-amber' : 'top-pill';
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function renderKpis(k) {
    const grid = document.getElementById('overview-kpis');
    if (!grid) return;
    const cards = [
      ['Enrolled Workers', k.totalWorkers, 'Active in SQLite'],
      ['Total Screening Tests', k.totalTests, `${k.totalEvents} total gate events`],
      ['Positive Detections', k.positiveDetections, `${k.pendingConfirmations} awaiting confirmation`],
      ['Negative Detections', k.negativeDetections, 'Sober passes (< 0.020 mg/L)'],
      ['Active Lanes', `${k.activeLanes} / ${k.totalLanes}`, `${k.offlineLanes} offline`],
      ['Device Mode', 'SIMULATOR', 'Labelled demo terminals'],
      ['Peak Mode Status', k.peakMode, k.activePeak ? `Ends ${new Date(k.activePeak.end).toLocaleTimeString()}` : 'All lanes testing'],
      ['Sync & Latency', '< 2 s', 'WebSocket live stream']
    ];
    grid.innerHTML = cards
      .map(
        ([label, val, sub]) => `
        <div class="kpi-card">
          <span class="kpi-label">${escapeHtml(label)}</span>
          <strong class="kpi-big">${escapeHtml(val)}</strong>
          <span class="kpi-sub">${escapeHtml(sub)}</span>
        </div>`
      )
      .join('');
  }

  function renderEvents(events) {
    const table = document.getElementById('overview-events-table');
    const badge = document.getElementById('overview-events-count');
    if (badge) badge.textContent = `${events.length} Latest`;
    if (!table) return;
    table.innerHTML = `
      <thead>
        <tr>
          <th>Worker</th>
          <th>Lane</th>
          <th>Face / Live</th>
          <th>Alcohol</th>
          <th>Decision</th>
          <th>Time</th>
        </tr>
      </thead>
      <tbody>
        ${events
          .map((e) => {
            const decCls = e.device_decision === 'PASS' ? 'tag-green' : 'tag-red';
            const alc = e.alcohol_tested
              ? `${Number(e.alcohol_value || 0).toFixed(3)} mg/L`
              : e.risk_reason === 'redirect_to_test_lane'
                ? 'Redirected -> Test'
                : 'Face-Only';
            const t = new Date(e.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            return `
              <tr>
                <td>
                  <strong>${escapeHtml(e.worker_name)}</strong>
                  <div class="muted"><code>${escapeHtml(e.person_id)}</code> ${e.is_simulated ? '<span class="sim-badge">SIM</span>' : ''}</div>
                </td>
                <td>${escapeHtml(e.lane_id)}<div class="muted">${escapeHtml(e.vendor)}</div></td>
                <td>${e.face_match ? 'Match' : 'No Match'} / ${e.liveness_ok ? 'Live' : 'Spoof'}</td>
                <td>${escapeHtml(alc)}</td>
                <td><span class="tag ${decCls}">${escapeHtml(e.device_decision)}</span></td>
                <td><code>${escapeHtml(t)}</code></td>
              </tr>`;
          })
          .join('')}
      </tbody>`;
  }

  function renderConfirmations(list) {
    const el = document.getElementById('overview-confirmations-list');
    const badge = document.getElementById('overview-pending-count');
    const pending = list.filter((c) => c.status === 'PENDING').length;
    if (badge) {
      badge.textContent = `${pending} Pending`;
      badge.className = pending > 0 ? 'tag tag-red' : 'tag tag-green';
    }
    if (!el) return;
    if (list.length === 0) {
      el.innerHTML = '<div class="muted">No screening positives recorded yet.</div>';
      return;
    }
    el.innerHTML = list
      .slice(0, 4)
      .map((c) => {
        const isPending = c.status === 'PENDING';
        return `
          <div class="positives-card ${isPending ? '' : 'resolved'}">
            <div class="toolbar-row" style="margin-bottom:0.35rem;">
              <strong>${escapeHtml(c.worker_name)} (<code>${escapeHtml(c.worker_id)}</code>)</strong>
              <span class="tag ${isPending ? 'tag-red' : 'tag-green'}">${escapeHtml(c.status)}</span>
            </div>
            <div class="muted" style="margin-bottom:0.55rem;">
              Lane ${escapeHtml(c.lane_id)} · Screen: <strong>${Number(c.screening_value).toFixed(3)} mg/L</strong>
              ${c.clms_case_id ? ` · Case: <code>${escapeHtml(c.clms_case_id)}</code>` : ''}
            </div>
            ${
              isPending
                ? `<div class="toolbar-actions">
                    <button type="button" class="btn btn-danger btn-sm" data-conf-id="${c.id}" data-outcome="CONFIRMED_POSITIVE">Confirm Positive + Open CLMS</button>
                    <button type="button" class="btn btn-success btn-sm" data-conf-id="${c.id}" data-outcome="CLEARED">Clear (0.000)</button>
                  </div>`
                : ''
            }
          </div>`;
      })
      .join('');
  }

  function renderMiniLanes(lanes) {
    const el = document.getElementById('overview-lanes-mini');
    if (!el) return;
    el.innerHTML = lanes
      .map(
        (l) => `
        <div class="lane-tile ${l.role === 'face_only' ? 'lane-face' : 'lane-test'}">
          <span class="lane-id">${escapeHtml(l.id)} · ${escapeHtml(l.vendor)}</span>
          <span class="lane-role">${l.online ? (l.role === 'face_only' ? 'FACE-ONLY' : 'TEST LANE') : 'OFFLINE'}</span>
          <span class="muted">${l.blow_count.toLocaleString()} blows · ${l.is_simulated ? 'SIM' : 'LIVE'}</span>
        </div>`
      )
      .join('');
  }

  function populateSimulatorControls(workers, lanes) {
    const wSel = document.getElementById('sim-worker');
    const lSel = document.getElementById('sim-lane');
    if (wSel) {
      const prev = wSel.value;
      wSel.innerHTML =
        workers
          .filter((w) => w.active)
          .map(
            (w) =>
              `<option value="${escapeHtml(w.id)}">${escapeHtml(w.name)} (${escapeHtml(w.id)})${w.high_risk_role ? ' [High-Risk]' : ''}${w.active_flag_id ? ' [FLAGGED]' : ''}</option>`
          )
          .join('') + '<option value="UNKNOWN">Unenrolled Visitor (UNKNOWN)</option>';
      if (prev) wSel.value = prev;
    }
    if (lSel) {
      const prevL = lSel.value;
      lSel.innerHTML = lanes
        .map(
          (l) =>
            `<option value="${escapeHtml(l.id)}">${escapeHtml(l.id)} · ${escapeHtml(l.model)} [${l.role.toUpperCase()}]${l.online ? '' : ' [OFFLINE]'}</option>`
        )
        .join('');
      if (prevL) lSel.value = prevL;
    }
  }

  function updateScannerVisual(evt, redirectLane) {
    const stage = document.getElementById('scanner-stage');
    const pill = document.getElementById('scanner-status-pill');
    const sub = document.getElementById('scanner-status-sub');
    const tag = document.getElementById('scanner-decision-tag');
    if (!stage) return;
    const isHold = evt.device_decision === 'HOLD';
    stage.dataset.state = isHold ? 'hold' : 'pass';
    if (tag) {
      tag.textContent = evt.device_decision;
      tag.className = `tag ${isHold ? 'tag-red' : 'tag-green'}`;
    }
    if (pill) {
      pill.textContent = isHold
        ? `HOLD · ${evt.risk_reason.toUpperCase()}`
        : `PASS · ${evt.alcohol_tested ? `${Number(evt.alcohol_value).toFixed(3)} mg/L` : 'FACE-ONLY'}`;
    }
    if (sub) {
      sub.textContent = redirectLane
        ? `Flagged/High-Risk worker blocked on face_only lane -> Redirect to ${redirectLane}`
        : `Event #${evt.device_event_id} persisted in SQLite & broadcast live`;
    }
  }

  function bindEvents() {
    document.getElementById('refresh-overview-btn')?.addEventListener('click', loadOverview);

    document.getElementById('preset-sober-btn')?.addEventListener('click', () => {
      document.getElementById('sim-alcohol').value = '0.000';
      document.getElementById('sim-face').checked = true;
      document.getElementById('sim-liveness').checked = true;
    });

    document.getElementById('preset-positive-btn')?.addEventListener('click', () => {
      document.getElementById('sim-alcohol').value = '0.125';
      document.getElementById('sim-face').checked = true;
      document.getElementById('sim-liveness').checked = true;
    });

    document.getElementById('screen-sim-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('run-screen-btn');
      const fb = document.getElementById('screen-sim-feedback');
      btn.disabled = true;
      try {
        const res = await api('/api/screen', {
          method: 'POST',
          body: {
            person_id: document.getElementById('sim-worker').value,
            lane_id: document.getElementById('sim-lane').value,
            face_match: document.getElementById('sim-face').checked,
            liveness_ok: document.getElementById('sim-liveness').checked,
            alcohol_value: Number(document.getElementById('sim-alcohol').value || 0),
            is_simulated: true
          }
        });
        updateScannerVisual(res.event, res.redirectLane);
        if (fb) fb.textContent = res.message;
        toast(res.message, res.event.device_decision === 'PASS' ? 'success' : 'warn');
        await loadOverview();
      } catch (err) {
        toast(err.message, 'error');
        if (fb) fb.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById('overview-confirmations-list')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-conf-id]');
      if (!btn) return;
      const cid = btn.dataset.confId;
      const outcome = btn.dataset.outcome;
      try {
        await api(`/api/confirmations/${cid}/resolve`, {
          method: 'POST',
          body: { status: outcome, officer: 'safety_officer' }
        });
        toast(`Confirmation #${cid} marked ${outcome}.`, outcome === 'CLEARED' ? 'success' : 'warn');
        await loadOverview();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  bindEvents();
  loadOverview();
  connectWS(() => {
    loadOverview();
  });
})();
