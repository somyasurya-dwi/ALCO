(function () {
  'use strict';

  const { api, toast, confirm, openModal, closeModal, escapeHtml, connectWS } = window.ALCO;
  let lanesCache = [];

  async function loadLanes() {
    try {
      const res = await api('/api/lanes');
      lanesCache = res.lanes;
      renderManagedLanes(lanesCache);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function renderManagedLanes(lanes) {
    const grid = document.getElementById('managed-lanes-grid');
    if (!grid) return;

    if (lanes.length === 0) {
      grid.innerHTML = '<div class="panel muted">No screening devices configured. Click "+ Add Device" to add a lane.</div>';
      return;
    }

    grid.innerHTML = lanes
      .map((l) => {
        const calPct = l.calibration_interval
          ? Math.min(100, Math.round((l.blow_count / l.calibration_interval) * 100))
          : null;
        const calWarn = calPct !== null && calPct >= 90;

        return `
          <article class="panel">
            <div class="hw-header">
              <div>
                <span class="hw-option">${escapeHtml(l.id)} · ${escapeHtml(l.gate)}</span>
                <h3>${escapeHtml(l.model)}</h3>
              </div>
              <div class="toolbar-actions">
                <span class="sim-badge">${l.is_simulated ? 'SIMULATOR' : 'LIVE DEVICE'}</span>
                <span class="tag ${l.online ? 'tag-green' : 'tag-red'}">${l.online ? 'ONLINE' : 'OFFLINE'}</span>
              </div>
            </div>

            <dl class="hw-specs">
              <div class="hw-spec-row"><dt>Vendor / IP</dt><dd>${escapeHtml(l.vendor.toUpperCase())} · <code>${escapeHtml(l.device_ip)}</code></dd></div>
              <div class="hw-spec-row"><dt>Integration</dt><dd><code>${escapeHtml(l.integration_mode)}</code></dd></div>
              <div class="hw-spec-row"><dt>Lane Mode &amp; Relay</dt><dd><strong>${escapeHtml(l.role.toUpperCase())}</strong> · Relay: <code>${escapeHtml(l.relay_state)}</code></dd></div>
              <div class="hw-spec-row"><dt>Sensor Status</dt><dd><span class="tag tag-green">${escapeHtml(l.sensor_status)}</span> · ${l.synced_workers || 0} synced workers</dd></div>
              <div class="hw-spec-row"><dt>Calibration</dt><dd>${l.blow_count.toLocaleString()} blows ${calPct !== null ? `/ ${l.calibration_interval.toLocaleString()} (${calPct}%) ${calWarn ? '⚠ 90% WARN' : ''}` : '(Ask vendor)'} · Last: ${escapeHtml(l.last_calibration)}</dd></div>
            </dl>

            <div class="toolbar-actions" style="margin-top: 0.9rem;">
              <button type="button" class="btn btn-primary btn-sm" data-test-conn="${escapeHtml(l.id)}">Test Connection</button>
              <button type="button" class="btn btn-secondary btn-sm" data-refresh-lane="${escapeHtml(l.id)}">Refresh</button>
              <button type="button" class="btn btn-secondary btn-sm" data-view-lane="${escapeHtml(l.id)}">Details</button>
              <button type="button" class="btn btn-success btn-sm" data-relay="open" data-lane="${escapeHtml(l.id)}">Open</button>
              <button type="button" class="btn btn-danger btn-sm" data-relay="hold" data-lane="${escapeHtml(l.id)}">Hold</button>
              <button type="button" class="btn btn-secondary btn-sm" data-edit-lane="${escapeHtml(l.id)}">Edit</button>
              <button type="button" class="btn btn-danger btn-sm" data-del-lane="${escapeHtml(l.id)}">Delete</button>
            </div>
          </article>`;
      })
      .join('');
  }

  function renderReferenceGuide() {
    const mvp = window.__ALCO_DATASETS__?.mvp1;
    if (!mvp) return;

    const cardsEl = document.getElementById('hardware-cards');
    if (cardsEl) {
      cardsEl.innerHTML = mvp.hardware_options
        .map((hw) => {
          const isHik = hw.id === 'hikvision_minmoe';
          const specs = [
            ['Maker', hw.maker],
            ['Alcohol sensor', hw.alcohol_sensor],
            ['Mouthpiece', hw.mouthpiece],
            ['Breath / result time', hw.breath_result_time],
            ['Face recognition', hw.face_recognition],
            ['Outputs', hw.outputs],
            ['Environment', hw.environment],
            ['Calibration', hw.calibration],
            ['Integration', hw.software_integration]
          ];
          return `
            <article class="hw-card">
              <div class="hw-header">
                <div><span class="hw-option">${escapeHtml(hw.option_label)}</span><h3>${escapeHtml(hw.model)}</h3></div>
                <span class="tag ${isHik ? 'tag-amber' : 'tag-green'}">${isHik ? 'Indoor · Needs Canopy' : 'IP65'}</span>
              </div>
              <dl class="hw-specs">
                ${specs.map(([k, v]) => `<div class="hw-spec-row"><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}
              </dl>
              ${
                hw.source_url
                  ? `<div class="hw-footer"><span class="muted">Source</span><a class="hw-source-link" href="${escapeHtml(hw.source_url)}" target="_blank" rel="noopener">${escapeHtml(hw.source_name)} ↗</a></div>`
                  : ''
              }
            </article>`;
        })
        .join('');
    }

    const respTable = document.getElementById('responsibility-table');
    if (respTable) {
      respTable.innerHTML = `
        <thead><tr><th>Item</th><th>Vendor</th><th>Dreamwave</th></tr></thead>
        <tbody>${mvp.responsibilities
          .map((r) => `<tr><td><strong>${escapeHtml(r.item)}</strong></td><td>${escapeHtml(r.vendor)}</td><td>${escapeHtml(r.dreamwave)}</td></tr>`)
          .join('')}</tbody>`;
    }
  }

  function openDeviceModal(existing = null) {
    const isEdit = Boolean(existing);
    openModal(
      isEdit ? `Edit Device: ${existing.id}` : 'Add Screening Terminal',
      `<form id="device-form">
        <div class="form-grid">
          <div class="field-group">
            <label>Lane ID *</label>
            <input type="text" id="df-id" class="input-dark" required value="${escapeHtml(existing?.id || '')}" ${isEdit ? 'disabled' : 'placeholder="e.g. GATE2-L01"'} />
          </div>
          <div class="field-group">
            <label>Gate Location *</label>
            <input type="text" id="df-gate" class="input-dark" required value="${escapeHtml(existing?.gate || 'Gate 1 (Main Plant)')}" />
          </div>
          <div class="field-group">
            <label>Vendor *</label>
            <select id="df-vendor" class="select-dark">
              <option value="mantra" ${existing?.vendor === 'mantra' ? 'selected' : ''}>Mantra</option>
              <option value="hikvision" ${existing?.vendor === 'hikvision' ? 'selected' : ''}>Hikvision</option>
            </select>
          </div>
          <div class="field-group">
            <label>Model *</label>
            <input type="text" id="df-model" class="input-dark" required value="${escapeHtml(existing?.model || 'Mantra IPAS-AI')}" />
          </div>
          <div class="field-group">
            <label>Device IP *</label>
            <input type="text" id="df-ip" class="input-dark" required value="${escapeHtml(existing?.device_ip || '10.14.2.105')}" />
          </div>
          <div class="field-group">
            <label>Integration Mode</label>
            <select id="df-mode" class="select-dark">
              <option value="SDK_SIMULATOR" ${existing?.integration_mode === 'SDK_SIMULATOR' ? 'selected' : ''}>Mantra SDK Simulator</option>
              <option value="ISAPI_SIMULATOR" ${existing?.integration_mode === 'ISAPI_SIMULATOR' ? 'selected' : ''}>Hikvision ISAPI Simulator</option>
              <option value="HIKVISION_ISAPI_LIVE" ${existing?.integration_mode === 'HIKVISION_ISAPI_LIVE' ? 'selected' : ''}>Hikvision ISAPI (Live LAN)</option>
              <option value="MANTRA_SDK_LIVE" ${existing?.integration_mode === 'MANTRA_SDK_LIVE' ? 'selected' : ''}>Mantra SDK (Live LAN)</option>
            </select>
          </div>
          <div class="field-group">
            <label>Lane Role</label>
            <select id="df-role" class="select-dark">
              <option value="test" ${existing?.role === 'test' ? 'selected' : ''}>test (Face + Alcohol)</option>
              <option value="face_only" ${existing?.role === 'face_only' ? 'selected' : ''}>face_only</option>
            </select>
          </div>
          <div class="field-group">
            <label>Calibration Interval (blows)</label>
            <input type="number" id="df-cal" class="input-dark" value="${escapeHtml(existing?.calibration_interval || '')}" placeholder="e.g. 20000" />
          </div>
        </div>
        ${
          isEdit
            ? `<div style="margin-top:0.85rem;"><label class="checkbox-row"><input type="checkbox" id="df-online" ${existing.online ? 'checked' : ''} /> Device Online</label></div>`
            : ''
        }
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-close="1">Cancel</button>
          <button type="submit" class="btn btn-primary btn-sm">${isEdit ? 'Save Device' : 'Add Device'}</button>
        </div>
      </form>`
    );

    document.getElementById('device-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        id: document.getElementById('df-id').value.trim(),
        gate: document.getElementById('df-gate').value.trim(),
        vendor: document.getElementById('df-vendor').value,
        model: document.getElementById('df-model').value.trim(),
        device_ip: document.getElementById('df-ip').value.trim(),
        integration_mode: document.getElementById('df-mode').value,
        role: document.getElementById('df-role').value,
        calibration_interval: document.getElementById('df-cal').value || null,
        online: isEdit ? document.getElementById('df-online').checked : true
      };
      try {
        if (isEdit) {
          await api(`/api/lanes/${encodeURIComponent(existing.id)}`, { method: 'PUT', body: payload });
          toast(`Updated ${existing.id}.`, 'success');
        } else {
          await api('/api/lanes', { method: 'POST', body: payload });
          toast(`Added device ${payload.id}.`, 'success');
        }
        closeModal();
        loadLanes();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  function showDetailsModal(lane) {
    const isHik = lane.vendor === 'hikvision';
    openModal(
      `Device Diagnostics: ${lane.id}`,
      `<dl class="hw-specs">
        <div class="hw-spec-row"><dt>Model</dt><dd>${escapeHtml(lane.model)}</dd></div>
        <div class="hw-spec-row"><dt>Connection Type</dt><dd>${lane.is_simulated ? 'Hardware Simulator (No live vendor terminal on LAN)' : 'Live LAN Endpoint'}</dd></div>
        <div class="hw-spec-row"><dt>Integration Protocol</dt><dd>${isHik ? 'ISAPI Digest Auth (/ISAPI/AccessControl/... & /ISAPI/Event/notification/httpHosts)' : 'Vendor SDK / DB / ESP32 Relay Fallback'}</dd></div>
        <div class="hw-spec-row"><dt>Total Events</dt><dd>${lane.total_events || 0}</dd></div>
        <div class="hw-spec-row"><dt>Blow Counter</dt><dd>${lane.blow_count} ${lane.calibration_interval ? `/ ${lane.calibration_interval}` : ''}</dd></div>
        <div class="hw-spec-row"><dt>Last Health Check</dt><dd><code>${escapeHtml(lane.last_checked_at)}</code></dd></div>
      </dl>`
    );
  }

  function bindEvents() {
    document.getElementById('add-device-btn')?.addEventListener('click', () => openDeviceModal(null));
    document.getElementById('refresh-all-devices-btn')?.addEventListener('click', async () => {
      await loadLanes();
      toast('Device statuses refreshed from backend.', 'info');
    });

    document.getElementById('managed-lanes-grid')?.addEventListener('click', async (e) => {
      const testBtn = e.target.closest('[data-test-conn]');
      if (testBtn) {
        testBtn.disabled = true;
        try {
          const res = await api(`/api/lanes/${encodeURIComponent(testBtn.dataset.testConn)}/test-connection`, { method: 'POST' });
          toast(res.message, res.physical_connected ? 'success' : 'info');
          loadLanes();
        } catch (err) {
          toast(err.message, 'error');
        } finally {
          testBtn.disabled = false;
        }
        return;
      }

      const refBtn = e.target.closest('[data-refresh-lane]');
      if (refBtn) {
        await api(`/api/lanes/${encodeURIComponent(refBtn.dataset.refreshLane)}/refresh`, { method: 'POST' });
        toast(`Refreshed ${refBtn.dataset.refreshLane}.`, 'success');
        loadLanes();
        return;
      }

      const relayBtn = e.target.closest('[data-relay]');
      if (relayBtn) {
        const cmd = relayBtn.dataset.relay;
        const res = await api(`/api/lanes/${encodeURIComponent(relayBtn.dataset.lane)}/${cmd}`, { method: 'POST' });
        toast(res.message, cmd === 'open' ? 'success' : 'warn');
        loadLanes();
        return;
      }

      const viewBtn = e.target.closest('[data-view-lane]');
      if (viewBtn) {
        const lane = lanesCache.find((l) => l.id === viewBtn.dataset.viewLane);
        if (lane) showDetailsModal(lane);
        return;
      }

      const editBtn = e.target.closest('[data-edit-lane]');
      if (editBtn) {
        const lane = lanesCache.find((l) => l.id === editBtn.dataset.editLane);
        if (lane) openDeviceModal(lane);
        return;
      }

      const delBtn = e.target.closest('[data-del-lane]');
      if (delBtn) {
        const ok = await confirm('Delete Device', `Remove lane ${delBtn.dataset.delLane} from the platform?`);
        if (!ok) return;
        try {
          await api(`/api/lanes/${encodeURIComponent(delBtn.dataset.delLane)}`, { method: 'DELETE' });
          toast(`Deleted device ${delBtn.dataset.delLane}.`, 'success');
          loadLanes();
        } catch (err) {
          toast(err.message, 'error');
        }
      }
    });
  }

  renderReferenceGuide();
  bindEvents();
  loadLanes();
  connectWS((msg) => {
    if (msg.type === 'LANES_UPDATED' || msg.type === 'SCREEN_EVENT' || msg.type === 'PEAK_MODE_CHANGED') {
      loadLanes();
    }
  });
})();
