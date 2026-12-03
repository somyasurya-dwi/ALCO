(function () {
  'use strict';

  const { api, escapeHtml, connectWS } = window.ALCO;

  const NODE_DOCS = {
    mantra: {
      title: 'Mantra IPAS-AI Adapter',
      responsibility: 'Connects via vendor SDK/REST API, management software DB/export, or ESP32 relay/Wiegand fallback. Normalizes face + fuel-cell breath readings into the common event format.'
    },
    hikvision: {
      title: 'Hikvision MinMoe ISAPI Adapter',
      responsibility: 'Uses Digest Auth HTTP ISAPI endpoints (/ISAPI/AccessControl/UserInfo/Record, /FaceDataRecord, /Event/notification/httpHosts, /AcsEvent, /RemoteControl/door/1) to sync workers and pull alcohol events.'
    },
    integration: {
      title: 'Device Integration Service (Event Processing)',
      responsibility: 'Runs one worker per lane, queues incoming events, enforces idempotency on device_event_id so outage replays create zero duplicates, and polls lane health.'
    },
    sync: {
      title: 'Worker & Permission Synchronization',
      responsibility: 'Pushes enrolled workers, face templates, and Peak Mode lane permissions down to Mantra and Hikvision terminals with retry tracking in device_sync.'
    },
    risk_engine: {
      title: 'Risk Engine & Peak Mode Controller',
      responsibility: 'Evaluates risk_flags, high_risk_role, and shift_samples in real time. Enforces that flagged and high-risk workers are refused on face_only lanes and routed to test lanes.'
    },
    database: {
      title: 'Persistent Screening Database (SQLite / PostgreSQL)',
      responsibility: 'Stores workers, lanes, device_sync, risk_flags, shift_samples, entry_events, confirmations, peak_windows, audit_log, build_plan_tasks, and test_runs.'
    },
    dashboard: {
      title: 'Dashboard & Security Console',
      responsibility: 'Receives live WebSocket broadcasts (< 2 s) for entry events, positives queue confirmations, guard overrides, and dual-approval Peak Mode.'
    }
  };

  let activeNode = 'mantra';
  let liveStatus = {};

  async function loadArchitectureStatus() {
    try {
      const res = await api('/api/architecture/status');
      liveStatus = res.components || {};
      for (const [key, info] of Object.entries(liveStatus)) {
        const el = document.getElementById(`arch-status-${key}`);
        if (el) el.textContent = `${info.status} · ${info.detail}`;
      }
      renderNodeDetail();
    } catch (_) {}
  }

  function renderNodeDetail() {
    const box = document.getElementById('arch-node-detail');
    const doc = NODE_DOCS[activeNode];
    const live = liveStatus[activeNode];
    if (!box || !doc) return;
    box.innerHTML = `
      <div class="toolbar-row" style="margin-bottom: 0.45rem;">
        <h4 style="margin:0;">${escapeHtml(doc.title)}</h4>
        <span class="tag tag-amber">${escapeHtml(live?.status || 'ACTIVE')}</span>
      </div>
      <p style="margin:0 0 0.45rem;">${escapeHtml(doc.responsibility)}</p>
      <div class="muted"><strong>Live Telemetry:</strong> ${escapeHtml(live?.detail || 'Querying backend…')}</div>
    `;
  }

  function renderGuideTabs() {
    const mvp = window.__ALCO_DATASETS__?.mvp1;
    if (!mvp) return;
    const arch = mvp.architecture;

    document.getElementById('adapter-table').innerHTML = `
      <thead><tr><th>Method</th><th>What it does</th></tr></thead>
      <tbody>${arch.adapter_contract.map((m) => `<tr><td><code>${escapeHtml(m.method)}</code></td><td>${escapeHtml(m.description)}</td></tr>`).join('')}</tbody>`;

    document.getElementById('common-event-code').textContent = JSON.stringify(arch.common_event_example, null, 2);

    document.getElementById('isapi-table').innerHTML = `
      <thead><tr><th>Need</th><th>ISAPI call</th></tr></thead>
      <tbody>${arch.hikvision_isapi.map((i) => `<tr><td>${escapeHtml(i.need)}</td><td><code>${escapeHtml(i.call)}</code></td></tr>`).join('')}</tbody>`;

    const mantra = mvp.hardware_options.find((h) => h.id === 'mantra_ipas_ai');
    document.getElementById('mantra-steps').innerHTML = (mantra?.adapter_priority || [])
      .map((s) => `<li>${escapeHtml(s)}</li>`)
      .join('');

    document.getElementById('integration-service-list').innerHTML = arch.integration_stack
      .map((s) => `<li>${escapeHtml(s)}</li>`)
      .join('');
  }

  function bindEvents() {
    document.querySelectorAll('.arch-node').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.arch-node').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        activeNode = btn.dataset.node;
        renderNodeDetail();
      });
    });

    document.querySelectorAll('[data-arch-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-arch-view]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const showDoc = btn.dataset.archView === 'doc';
        document.getElementById('arch-interactive-view').style.display = showDoc ? 'none' : 'block';
        document.getElementById('arch-doc-view').style.display = showDoc ? 'block' : 'none';
      });
    });

    document.querySelectorAll('[data-int-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('[data-int-tab]').forEach((t) => t.classList.remove('active'));
        document.querySelectorAll('.int-panel').forEach((p) => p.classList.remove('active'));
        tab.classList.add('active');
        document.getElementById(`int-${tab.dataset.intTab}`)?.classList.add('active');
      });
    });
  }

  renderGuideTabs();
  bindEvents();
  loadArchitectureStatus();
  connectWS(loadArchitectureStatus);
})();
