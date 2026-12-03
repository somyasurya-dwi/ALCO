(function () {
  'use strict';

  const ARCH_NODE_INFO = {
    mantra: {
      title: 'Lane 1: Mantra IPAS-AI Terminal',
      body: 'Built-in fuel cell alcohol sensor + ~300 ms face recognition with liveness (IP65). Decides locally at the lane and drives its own turnstile relay even if software is offline.'
    },
    hikvision: {
      title: 'Lane 2: Hikvision MinMoe (DS-K1T673 + DS-KAB673-A)',
      body: 'MinMoe face terminal with USB-C plug-in non-contact electrochemical alcohol module (0.5–1.5 s blow, <= 4 s response). Exposes ISAPI HTTP API and drives its own relay locally.'
    },
    integration: {
      title: 'Integration Service (FastAPI)',
      body: 'One adapter per vendor behind a single contract so the platform never knows which hardware it talks to. Queues events in Redis Streams (or Kafka in pilot), de-duplicates by device_event_id, syncs faces/permissions, and polls lane health every 30 s.'
    },
    clms: {
      title: 'HR / CLMS (mock)',
      body: 'Supports bulk worker import from CSV (POST /workers/import) and simulates opening an HR / contractor-system incident case (POST /mock/clms/incident) after positive confirmation.'
    },
    platform: {
      title: 'Screening Platform',
      body: 'Holds people, risk flags, shift samples, Peak Mode windows, confirmation workflow, KPIs, and full audit log. Calls set_lane_mode and set_permissions down to terminals.'
    },
    dashboard: {
      title: 'Dashboard & Security Console',
      body: 'Displays live lane feed within 2 s of terminal decision, positives queue with snapshots, lane health/blow counts, KPIs, and dual-user Peak Mode request/approval.'
    }
  };

  const state = {
    mvp1: null,
    archNode: 'mantra',
    mode: 'normal',
    buildRole: 'all',
    checkedTests: new Set()
  };

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async function loadDataset() {
    if (window.__ALCO_DATASETS__?.mvp1) {
      state.mvp1 = window.__ALCO_DATASETS__.mvp1;
    }
    try {
      const res = await fetch('data/mvp1_dataset.json');
      if (res.ok) state.mvp1 = await res.json();
    } catch (_) {
      // Fallback to embedded bundle
    }
  }

  function renderTable(tableEl, headers, rowsHtml) {
    if (!tableEl) return;
    tableEl.innerHTML = `
      <thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
      <tbody>${rowsHtml}</tbody>
    `;
  }

  function renderMvpTargets() {
    const grid = document.getElementById('mvp-targets-grid');
    if (!grid || !state.mvp1) return;
    grid.innerHTML = state.mvp1.mvp_targets
      .map(
        (t) => `
        <div class="kpi-card">
          <span class="kpi-label">${escapeHtml(t.measure)}</span>
          <strong class="kpi-value">${escapeHtml(t.target)}</strong>
        </div>`
      )
      .join('');
  }

  function renderHardwareCards() {
    const container = document.getElementById('hardware-cards');
    if (!container || !state.mvp1) return;

    container.innerHTML = state.mvp1.hardware_options
      .map((hw) => {
        const isHik = hw.id === 'hikvision_minmoe';
        const envTag = isHik ? 'Indoor · Needs Canopy' : 'IP65';
        const envClass = isHik ? 'tag-amber' : 'tag-green';

        const specPairs = [
          ['Maker', hw.maker],
          ['Alcohol sensor', hw.alcohol_sensor],
          ['Mouthpiece', hw.mouthpiece],
          ['Breath / result time', hw.breath_result_time],
          ['Face recognition', hw.face_recognition],
          ['Outputs', hw.outputs],
          ['Environment', hw.environment],
          ['Calibration', hw.calibration],
          ['Integration with our software', hw.software_integration]
        ];

        return `
          <article class="hw-card">
            <div class="hw-header">
              <div>
                <span class="hw-option"><span class="hw-pulse-dot ${isHik ? 'amber' : ''}"></span>${escapeHtml(hw.option_label)}</span>
                <h3>${escapeHtml(hw.model)}</h3>
              </div>
              <span class="tag ${envClass}">${envTag}</span>
            </div>

            <dl class="hw-specs">
              ${specPairs
                .map(
                  ([k, v]) => `
                  <div class="hw-spec-row">
                    <dt>${escapeHtml(k)}</dt>
                    <dd>${escapeHtml(v)}</dd>
                  </div>`
                )
                .join('')}
            </dl>

            ${
              hw.source_url
                ? `<div class="hw-footer">
                    <span class="muted">Source</span>
                    <a class="hw-source-link" href="${escapeHtml(hw.source_url)}" target="_blank" rel="noopener">
                      ${escapeHtml(hw.source_name)} ↗
                    </a>
                  </div>`
                : ''
            }
          </article>`;
      })
      .join('');
  }

  function renderResponsibilities() {
    const tbody = document.querySelector('#responsibility-table tbody');
    if (!tbody || !state.mvp1) return;
    tbody.innerHTML = state.mvp1.responsibilities
      .map(
        (r) => `
        <tr>
          <td><strong>${escapeHtml(r.item)}</strong></td>
          <td>${escapeHtml(r.vendor)}</td>
          <td>${escapeHtml(r.dreamwave)}</td>
        </tr>`
      )
      .join('');
  }

  function renderArchDetail() {
    const box = document.getElementById('arch-node-detail');
    const info = ARCH_NODE_INFO[state.archNode];
    if (!box || !info) return;
    box.innerHTML = `
      <h4>${escapeHtml(info.title)}</h4>
      <p>${escapeHtml(info.body)}</p>
    `;
  }

  function renderDeviceIntegration() {
    if (!state.mvp1) return;
    const arch = state.mvp1.architecture;

    renderTable(
      document.getElementById('adapter-table'),
      ['Method', 'What it does'],
      arch.adapter_contract
        .map(
          (m) => `
          <tr>
            <td><code>${escapeHtml(m.method)}</code></td>
            <td>${escapeHtml(m.description)}</td>
          </tr>`
        )
        .join('')
    );

    const eventCode = document.getElementById('common-event-code');
    if (eventCode) {
      eventCode.textContent = JSON.stringify(arch.common_event_example, null, 2);
    }

    renderTable(
      document.getElementById('isapi-table'),
      ['Need', 'ISAPI call'],
      arch.hikvision_isapi
        .map(
          (item) => `
          <tr>
            <td>${escapeHtml(item.need)}</td>
            <td><code>${escapeHtml(item.call)}</code></td>
          </tr>`
        )
        .join('')
    );

    const mantraList = document.getElementById('mantra-steps');
    const mantraHw = state.mvp1.hardware_options.find((h) => h.id === 'mantra_ipas_ai');
    if (mantraList && mantraHw) {
      mantraList.innerHTML = mantraHw.adapter_priority
        .map((step) => `<li>${escapeHtml(step)}</li>`)
        .join('');
    }

    const svcList = document.getElementById('integration-service-list');
    if (svcList) {
      svcList.innerHTML = arch.integration_stack
        .map((item) => `<li>${escapeHtml(item)}</li>`)
        .join('');
    }
  }

  function renderPeakMode() {
    if (!state.mvp1) return;
    const isPeak = state.mode === 'peak';
    const lanesEl = document.getElementById('lanes-visual');
    const compTable = document.getElementById('peak-comparison-table');

    if (lanesEl) {
      lanesEl.innerHTML = Array.from({ length: 8 }, (_, idx) => {
        const laneNum = idx + 1;
        const isFaceOnly = isPeak && laneNum > 4;
        return `
          <div class="lane-tile ${isFaceOnly ? 'lane-face' : 'lane-test'}">
            <span class="lane-id">LANE 0${laneNum}</span>
            <span class="lane-role">${isFaceOnly ? 'FACE-ONLY (2 s)' : 'TEST LANE (6 s)'}</span>
          </div>`;
      }).join('');
    }

    if (compTable) {
      renderTable(
        compTable,
        ['Rule', 'Normal mode', 'Peak Mode'],
        state.mvp1.peak_mode.comparison
          .map(
            (row) => `
            <tr>
              <td><strong>${escapeHtml(row.dimension)}</strong></td>
              <td style="${!isPeak ? 'color:#f1f5f9;font-weight:600;' : ''}">${escapeHtml(row.normal_mode)}</td>
              <td style="${isPeak ? 'color:#fcd34d;font-weight:600;' : ''}">${escapeHtml(row.peak_mode)}</td>
            </tr>`
          )
          .join('')
      );
    }
  }

  function renderPlatformSection() {
    if (!state.mvp1) return;

    const schemaGrid = document.getElementById('schema-grid');
    if (schemaGrid) {
      schemaGrid.innerHTML = state.mvp1.data_model
        .map(
          (t) => `
          <div class="schema-card">
            <strong>${escapeHtml(t.table)}</strong>
            <span>${escapeHtml(t.key_fields.join(', '))}</span>
          </div>`
        )
        .join('');
    }

    renderTable(
      document.getElementById('platform-api-table'),
      ['Method and path', 'Purpose'],
      state.mvp1.platform_apis
        .map(
          (api) => `
          <tr>
            <td><code>${escapeHtml(api.method_path)}</code></td>
            <td>${escapeHtml(api.purpose)}</td>
          </tr>`
        )
        .join('')
    );
  }

  function renderScalingTable() {
    if (!state.mvp1) return;
    renderTable(
      document.getElementById('scaling-table'),
      ['Mode', 'Share tested', 'Average time per person', 'People per lane per minute', 'Lanes needed for 2,000 in 30 min'],
      state.mvp1.scaling.modes
        .map(
          (m) => `
          <tr>
            <td><strong>${escapeHtml(m.mode)}</strong></td>
            <td>${escapeHtml(m.share_tested)}</td>
            <td>${escapeHtml(m.avg_time_per_person)}</td>
            <td>${escapeHtml(m.people_per_lane_per_min)}</td>
            <td>${escapeHtml(m.lanes_needed_for_2000_in_30_min)}</td>
          </tr>`
        )
        .join('')
    );
  }

  function renderBuildPlan() {
    const table = document.getElementById('build-plan-table');
    if (!table || !state.mvp1) return;

    const roleMeta = {
      vendor_and_purchasing: 'Vendor and purchasing',
      dev_a: 'Dev A: device adapters',
      dev_b: 'Dev B: platform',
      dev_c: 'Dev C: dashboard'
    };

    const activeRoles =
      state.buildRole === 'all'
        ? ['vendor_and_purchasing', 'dev_a', 'dev_b', 'dev_c']
        : [state.buildRole];

    const headers = ['Days', ...activeRoles.map((r) => roleMeta[r])];
    const rowsHtml = state.mvp1.build_plan
      .map(
        (row) => `
        <tr>
          <td><strong>${escapeHtml(row.days)}</strong></td>
          ${activeRoles.map((r) => `<td>${escapeHtml(row[r])}</td>`).join('')}
        </tr>`
      )
      .join('');

    renderTable(table, headers, rowsHtml);
  }

  function renderDemoAndVendor() {
    if (!state.mvp1) return;

    const demoEl = document.getElementById('demo-steps');
    if (demoEl) {
      demoEl.innerHTML = state.mvp1.demo_script.steps
        .map((step) => `<li>${escapeHtml(step)}</li>`)
        .join('');
    }

    const checklistEl = document.getElementById('test-checklist');
    const progressEl = document.getElementById('tc-progress');
    if (checklistEl) {
      checklistEl.innerHTML = state.mvp1.test_cases
        .map((tc) => {
          const isChecked = state.checkedTests.has(tc.id);
          return `
            <label class="check-item ${isChecked ? 'checked' : ''}">
              <input type="checkbox" data-tc="${escapeHtml(tc.id)}" ${isChecked ? 'checked' : ''} />
              <div>
                <div><span class="check-id">${escapeHtml(tc.id)}</span><strong>${escapeHtml(tc.title)}</strong></div>
                <div class="muted">${escapeHtml(tc.criteria)}</div>
              </div>
            </label>`;
        })
        .join('');
    }
    if (progressEl) {
      progressEl.textContent = `${state.checkedTests.size} / ${state.mvp1.test_cases.length} Checked`;
      progressEl.className =
        state.checkedTests.size === state.mvp1.test_cases.length ? 'tag tag-green' : 'tag tag-amber';
    }

    renderTable(
      document.getElementById('vendor-questions-table'),
      ['Question', 'Mantra', 'Hikvision'],
      state.mvp1.vendor_questions
        .map(
          (q) => `
          <tr>
            <td>${escapeHtml(q.question)}</td>
            <td>${escapeHtml(q.mantra)}</td>
            <td>${escapeHtml(q.hikvision)}</td>
          </tr>`
        )
        .join('')
    );

    const limitsEl = document.getElementById('limitations-list');
    if (limitsEl) {
      limitsEl.innerHTML = state.mvp1.limitations
        .map((lim) => `<div class="limit-card">${escapeHtml(lim)}</div>`)
        .join('');
    }
  }

  function bindEvents() {
    // Hero Alcohol Detection Animation toggle (Sober Pass vs Alcohol Hold)
    const scannerStage = document.getElementById('scanner-stage');
    const scannerPill = document.getElementById('scanner-status-pill');
    const scannerSub = document.getElementById('scanner-status-sub');
    document.querySelectorAll('.scan-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.scan-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const mode = btn.dataset.scan;
        if (scannerStage) scannerStage.dataset.state = mode;
        if (scannerPill && scannerSub) {
          if (mode === 'hold') {
            scannerPill.textContent = 'HOLD · POSITIVES QUEUE · CONFIRM ON EVIDENTIAL UNIT';
            scannerSub.textContent = 'Alcohol stimulus detected · Snapshot sent to dashboard < 2 s';
          } else {
            scannerPill.textContent = 'PASS · RELAY OPEN · SENT TO DASHBOARD < 2 s';
            scannerSub.textContent = 'No mouthpiece · Terminal drives turnstile locally';
          }
        }
      });
    });

    // Architecture interactive explainer nodes
    document.querySelectorAll('.arch-node').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.arch-node').forEach((n) => n.classList.remove('active'));
        btn.classList.add('active');
        state.archNode = btn.dataset.node;
        renderArchDetail();
      });
    });

    // Architecture view toggle (Interactive vs Original DOCX image)
    document.querySelectorAll('[data-arch-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-arch-view]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const showDoc = btn.dataset.archView === 'doc';
        document.getElementById('arch-interactive-view').style.display = showDoc ? 'none' : 'block';
        document.getElementById('arch-doc-view').style.display = showDoc ? 'block' : 'none';
      });
    });

    // Device integration tabs
    document.querySelectorAll('[data-int-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('[data-int-tab]').forEach((t) => t.classList.remove('active'));
        document.querySelectorAll('.int-panel').forEach((p) => p.classList.remove('active'));
        tab.classList.add('active');
        const panel = document.getElementById(`int-${tab.dataset.intTab}`);
        if (panel) panel.classList.add('active');
      });
    });

    // Peak Mode toggle
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.mode-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.mode = btn.dataset.mode;
        renderPeakMode();
      });
    });

    // Build plan role filters
    document.querySelectorAll('#role-filters .filter-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('#role-filters .filter-chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        state.buildRole = chip.dataset.role;
        renderBuildPlan();
      });
    });

    // Interactive Test Case checklist
    const checklistEl = document.getElementById('test-checklist');
    if (checklistEl) {
      checklistEl.addEventListener('change', (e) => {
        const input = e.target;
        if (input && input.dataset.tc) {
          if (input.checked) state.checkedTests.add(input.dataset.tc);
          else state.checkedTests.delete(input.dataset.tc);
          renderDemoAndVendor();
        }
      });
    }
  }

  function initScrollReveal() {
    const targets = document.querySelectorAll('.panel, .hw-card, .split-panel, .arch-explainer, .kpi-card');
    if (!('IntersectionObserver' in window)) {
      targets.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08 }
    );

    targets.forEach((el, idx) => {
      el.classList.add('reveal');
      el.style.transitionDelay = `${Math.min((idx % 4) * 65, 195)}ms`;
      observer.observe(el);
    });
  }

  async function init() {
    await loadDataset();
    renderMvpTargets();
    renderHardwareCards();
    renderResponsibilities();
    renderArchDetail();
    renderDeviceIntegration();
    renderPeakMode();
    renderPlatformSection();
    renderScalingTable();
    renderBuildPlan();
    renderDemoAndVendor();
    bindEvents();
    initScrollReveal();
  }

  init();
})();
