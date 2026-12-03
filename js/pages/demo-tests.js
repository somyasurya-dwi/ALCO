(function () {
  'use strict';

  const { api, toast, escapeHtml, connectWS } = window.ALCO;

  const TEST_SCENARIOS = [
    { id: 'TC-01', name: '1. Enrolled worker with negative alcohol result (<= 6 s)' },
    { id: 'TC-02', name: '2. Worker with positive screening result (HOLD + Confirmation)' },
    { id: 'TC-03', name: '3. Unknown face detection (Refused & logged)' },
    { id: 'TC-04', name: '4. Face liveness verification (Photo/spoof rejected)' },
    { id: 'TC-05', name: '5. Device offline handling & recovery' },
    { id: 'TC-06', name: '6. Event delivery (< 2 s to dashboard)' },
    { id: 'TC-07', name: '7. Duplicate event prevention (device_event_id)' },
    { id: 'TC-08', name: '8. Peak Mode verification (High-risk cannot bypass)' },
    { id: 'TC-09', name: '9. Worker synchronization across lanes' },
    { id: 'TC-10', name: '10. Calibration 90% warning threshold' }
  ];

  let latestByTest = {};
  let runningSet = new Set();

  async function loadTests() {
    try {
      const res = await api('/api/tests');
      latestByTest = res.latestByTest || {};
      renderTestsTable();
      renderHistoryTable(res.history || []);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function renderTestsTable() {
    const table = document.getElementById('tests-console-table');
    const badge = document.getElementById('tc-summary-badge');
    const passCount = TEST_SCENARIOS.filter((t) => latestByTest[t.id]?.status === 'PASS').length;
    if (badge) {
      badge.textContent = `${passCount} / ${TEST_SCENARIOS.length} Passed`;
      badge.className = passCount === TEST_SCENARIOS.length ? 'tag tag-green' : 'tag tag-amber';
    }
    if (!table) return;

    table.innerHTML = `
      <thead>
        <tr>
          <th>Test Scenario</th>
          <th>Status</th>
          <th>Result</th>
          <th>Timestamp</th>
          <th>Action</th>
        </tr>
      </thead>
      <tbody>
        ${TEST_SCENARIOS.map((t) => {
          const isRunning = runningSet.has(t.id);
          const rec = latestByTest[t.id];
          const statusText = isRunning ? 'RUNNING' : rec ? rec.status : 'NOT RUN';
          const cls = isRunning ? 'tag-blue' : rec?.status === 'PASS' ? 'tag-green' : rec?.status === 'FAIL' ? 'tag-red' : 'tag-slate';
          return `
            <tr>
              <td><strong>${escapeHtml(t.name)}</strong></td>
              <td><span class="tag ${cls}">${escapeHtml(statusText)}</span></td>
              <td class="muted">${escapeHtml(rec?.result_detail || 'Click Run to execute simulated verification')}</td>
              <td><code>${rec ? escapeHtml(new Date(rec.executed_at).toLocaleTimeString()) : '—'}</code></td>
              <td>
                <button type="button" class="btn btn-secondary btn-sm" data-run-test="${t.id}" ${isRunning ? 'disabled' : ''}>Run</button>
              </td>
            </tr>`;
        }).join('')}
      </tbody>`;
  }

  function renderHistoryTable(history) {
    const table = document.getElementById('test-history-table');
    if (!table) return;
    if (history.length === 0) {
      table.innerHTML = '<tbody><tr><td class="muted">No test executions recorded yet.</td></tr></tbody>';
      return;
    }
    table.innerHTML = `
      <thead><tr><th>Test</th><th>Status</th><th>Detail</th><th>Time</th></tr></thead>
      <tbody>
        ${history
          .map(
            (h) => `
          <tr>
            <td><code>${escapeHtml(h.test_id)}</code></td>
            <td><span class="tag ${h.status === 'PASS' ? 'tag-green' : 'tag-red'}">${escapeHtml(h.status)}</span></td>
            <td class="muted">${escapeHtml(h.result_detail)}</td>
            <td><code>${escapeHtml(new Date(h.executed_at).toLocaleTimeString())}</code></td>
          </tr>`
          )
          .join('')}
      </tbody>`;
  }

  async function executeTests(testId) {
    if (testId === 'ALL') TEST_SCENARIOS.forEach((t) => runningSet.add(t.id));
    else runningSet.add(testId);
    renderTestsTable();

    try {
      const res = await api('/api/tests/run', { method: 'POST', body: { test_id: testId } });
      const passed = res.results.filter((r) => r.status === 'PASS').length;
      toast(`Executed ${res.results.length} test(s): ${passed}/${res.results.length} PASSED.`, passed === res.results.length ? 'success' : 'warn');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      runningSet.clear();
      await loadTests();
    }
  }

  function renderGuideContent() {
    const mvp = window.__ALCO_DATASETS__?.mvp1;
    if (!mvp) return;
    document.getElementById('demo-steps').innerHTML = mvp.demo_script.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('');
    document.getElementById('vendor-questions-table').innerHTML = `
      <thead><tr><th>Question</th><th>Mantra</th><th>Hikvision</th></tr></thead>
      <tbody>${mvp.vendor_questions.map((q) => `<tr><td>${escapeHtml(q.question)}</td><td>${escapeHtml(q.mantra)}</td><td>${escapeHtml(q.hikvision)}</td></tr>`).join('')}</tbody>`;
    document.getElementById('limitations-list').innerHTML = mvp.limitations.map((l) => `<div class="limit-card">${escapeHtml(l)}</div>`).join('');
  }

  function bindEvents() {
    document.getElementById('run-all-tests-btn')?.addEventListener('click', () => executeTests('ALL'));
    document.getElementById('tests-console-table')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-run-test]');
      if (btn) executeTests(btn.dataset.runTest);
    });
  }

  renderGuideContent();
  bindEvents();
  loadTests();
  connectWS((msg) => {
    if (msg.type === 'TEST_RUN') loadTests();
  });
})();
