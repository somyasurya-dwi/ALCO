(function () {
  'use strict';

  const { api, toast, confirm, openModal, closeModal, escapeHtml, connectWS } = window.ALCO;
  let workersCache = [];

  async function loadWorkers() {
    try {
      const q = document.getElementById('worker-search')?.value || '';
      const risk = document.getElementById('worker-risk-filter')?.value || 'all';
      const consent = document.getElementById('worker-consent-filter')?.value || 'all';
      const params = new URLSearchParams({ q, risk, consent });
      const data = await api(`/api/workers?${params.toString()}`);
      workersCache = data.workers;
      renderStats(workersCache);
      renderTable(workersCache);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function renderStats(list) {
    const strip = document.getElementById('worker-stats-strip');
    if (!strip) return;
    const total = list.length;
    const highRisk = list.filter((w) => w.high_risk_role).length;
    const flagged = list.filter((w) => w.active_flag_id).length;
    const consented = list.filter((w) => w.consent_given).length;
    strip.innerHTML = [
      ['Matching Workers', total, 'Enrolled in DB'],
      ['High-Risk Roles', highRisk, 'Mandatory test in Peak Mode'],
      ['Active Risk Flags', flagged, 'Mandatory test + audit tracked'],
      ['DPDP 2023 Consent', `${consented} / ${total}`, 'Recorded per worker']
    ]
      .map(
        ([l, v, s]) => `
        <div class="kpi-card">
          <span class="kpi-label">${escapeHtml(l)}</span>
          <strong class="kpi-big">${escapeHtml(v)}</strong>
          <span class="kpi-sub">${escapeHtml(s)}</span>
        </div>`
      )
      .join('');
  }

  function renderTable(list) {
    const table = document.getElementById('workers-table');
    const badge = document.getElementById('worker-count-badge');
    if (badge) badge.textContent = `${list.length} Worker(s)`;
    if (!table) return;

    if (list.length === 0) {
      table.innerHTML = '<tbody><tr><td class="muted">No workers match current filters.</td></tr></tbody>';
      return;
    }

    table.innerHTML = `
      <thead>
        <tr>
          <th>ID / Code</th>
          <th>Worker Name</th>
          <th>Contractor Company</th>
          <th>Job Role</th>
          <th>Risk Status</th>
          <th>Consent</th>
          <th>Sync</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${list
          .map(
            (w) => `
          <tr>
            <td><code>${escapeHtml(w.id)}</code><div class="muted">${escapeHtml(w.employee_code)}</div></td>
            <td><strong>${escapeHtml(w.name)}</strong></td>
            <td>${escapeHtml(w.contractor_firm)}</td>
            <td>${escapeHtml(w.role)}</td>
            <td>
              ${w.high_risk_role ? '<span class="tag tag-amber">HIGH-RISK</span>' : '<span class="tag tag-slate">STANDARD</span>'}
              ${w.active_flag_id ? `<div style="margin-top:4px;"><span class="tag tag-red">FLAG: ${escapeHtml(w.active_flag_reason)}</span></div>` : ''}
            </td>
            <td><span class="tag ${w.consent_given ? 'tag-green' : 'tag-red'}">${w.consent_given ? 'GIVEN' : 'MISSING'}</span></td>
            <td><span class="tag tag-blue">${w.synced_lanes || 0} lanes</span></td>
            <td>
              <div class="toolbar-actions">
                <button type="button" class="btn btn-secondary btn-sm" data-edit-worker="${escapeHtml(w.id)}">Edit</button>
                ${
                  w.active_flag_id
                    ? `<button type="button" class="btn btn-success btn-sm" data-clear-flag="${w.active_flag_id}">Clear Flag</button>`
                    : `<button type="button" class="btn btn-secondary btn-sm" data-add-flag="${escapeHtml(w.id)}">Flag</button>`
                }
                <button type="button" class="btn btn-danger btn-sm" data-del-worker="${escapeHtml(w.id)}" data-del-name="${escapeHtml(w.name)}">Delete</button>
              </div>
            </td>
          </tr>`
          )
          .join('')}
      </tbody>`;
  }

  function openWorkerForm(existing = null) {
    const isEdit = Boolean(existing);
    openModal(
      isEdit ? `Edit Worker: ${existing.name}` : 'Enrol New Worker',
      `<form id="worker-modal-form">
        <div class="form-grid">
          <div class="field-group">
            <label>Worker ID ${isEdit ? '(Locked)' : '(Optional auto)'}</label>
            <input type="text" id="wf-id" class="input-dark" value="${escapeHtml(existing?.id || '')}" ${isEdit ? 'disabled' : 'placeholder="e.g. C-11200"'} />
          </div>
          <div class="field-group">
            <label>Employee / Contractor Code *</label>
            <input type="text" id="wf-code" class="input-dark" required value="${escapeHtml(existing?.employee_code || '')}" placeholder="e.g. CON-11200" />
          </div>
          <div class="field-group">
            <label>Worker Name *</label>
            <input type="text" id="wf-name" class="input-dark" required value="${escapeHtml(existing?.name || '')}" placeholder="Full name" />
          </div>
          <div class="field-group">
            <label>Contractor Company *</label>
            <input type="text" id="wf-company" class="input-dark" required value="${escapeHtml(existing?.contractor_firm || '')}" placeholder="Company or Plant Operations" />
          </div>
          <div class="field-group">
            <label>Job Role *</label>
            <input type="text" id="wf-role" class="input-dark" required value="${escapeHtml(existing?.role || '')}" placeholder="e.g. Crane Rigger" />
          </div>
        </div>
        <div class="toolbar-actions" style="margin-top: 0.9rem;">
          <label class="checkbox-row"><input type="checkbox" id="wf-high-risk" ${existing?.high_risk_role ? 'checked' : ''} /> High-Risk Role (Always Tested)</label>
          <label class="checkbox-row"><input type="checkbox" id="wf-consent" ${existing ? (existing.consent_given ? 'checked' : '') : 'checked'} /> DPDP Act 2023 Consent Given</label>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-close="1">Cancel</button>
          <button type="submit" class="btn btn-primary btn-sm">${isEdit ? 'Save Changes' : 'Enrol &amp; Sync to Lanes'}</button>
        </div>
      </form>`
    );

    document.getElementById('worker-modal-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        id: document.getElementById('wf-id').value.trim(),
        employee_code: document.getElementById('wf-code').value.trim(),
        name: document.getElementById('wf-name').value.trim(),
        contractor_firm: document.getElementById('wf-company').value.trim(),
        role: document.getElementById('wf-role').value.trim(),
        high_risk_role: document.getElementById('wf-high-risk').checked,
        consent_given: document.getElementById('wf-consent').checked
      };
      try {
        if (isEdit) {
          await api(`/api/workers/${encodeURIComponent(existing.id)}`, { method: 'PUT', body: payload });
          toast(`Updated worker ${payload.name}.`, 'success');
        } else {
          await api('/api/workers', { method: 'POST', body: payload });
          toast(`Enrolled & synced ${payload.name} to all lanes.`, 'success');
        }
        closeModal();
        loadWorkers();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  function openCsvModal() {
    const sampleCsv = `id,employee_code,name,contractor_firm,role,high_risk_role,consent_given\nC-11501,CON-11501,Ramesh Panda,Kalinga Erectors,Welder,true,true\nE-21044,EMP-21044,Deepak Sahoo,Plant Operations,Shift Electrician,false,true`;
    openModal(
      'Bulk Import Workers from CSV (HR / CLMS Export)',
      `<form id="csv-import-form">
        <div class="field-group" style="margin-bottom: 0.75rem;">
          <label>Upload CSV File or Edit CSV Text Below</label>
          <input type="file" id="csv-file-input" accept=".csv,text/csv" class="input-dark" />
        </div>
        <div class="field-group">
          <label>CSV Content</label>
          <textarea id="csv-text" rows="7" class="textarea-dark">${sampleCsv}</textarea>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-close="1">Cancel</button>
          <button type="submit" class="btn btn-primary btn-sm">Import &amp; Sync Workers</button>
        </div>
      </form>`
    );

    document.getElementById('csv-file-input')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      document.getElementById('csv-text').value = await file.text();
    });

    document.getElementById('csv-import-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/workers/import', {
          method: 'POST',
          body: { csv: document.getElementById('csv-text').value }
        });
        toast(`Imported ${res.imported} worker(s) and synced to lanes.`, 'success');
        closeModal();
        loadWorkers();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  function openFlagModal(workerId) {
    openModal(
      `Set Risk Flag on ${workerId}`,
      `<form id="flag-form">
        <div class="field-group" style="margin-bottom: 0.75rem;">
          <label>Reason</label>
          <select id="flag-reason" class="select-dark">
            <option value="baseline positive">Baseline Positive</option>
            <option value="incident">Safety Incident</option>
            <option value="manual">Manual Supervisor Watch</option>
          </select>
        </div>
        <div class="field-group">
          <label>Valid Until (optional ISO date, blank = ongoing)</label>
          <input type="date" id="flag-until" class="input-dark" />
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-close="1">Cancel</button>
          <button type="submit" class="btn btn-primary btn-sm">Apply Risk Flag</button>
        </div>
      </form>`
    );

    document.getElementById('flag-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(`/api/workers/${encodeURIComponent(workerId)}/flags`, {
          method: 'POST',
          body: {
            reason: document.getElementById('flag-reason').value,
            valid_until: document.getElementById('flag-until').value,
            set_by: 'safety_officer'
          }
        });
        toast(`Risk flag applied to ${workerId}.`, 'warn');
        closeModal();
        loadWorkers();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  function bindEvents() {
    document.getElementById('open-add-worker-btn')?.addEventListener('click', () => openWorkerForm(null));
    document.getElementById('open-csv-modal-btn')?.addEventListener('click', openCsvModal);
    document.getElementById('worker-search')?.addEventListener('input', loadWorkers);
    document.getElementById('worker-risk-filter')?.addEventListener('change', loadWorkers);
    document.getElementById('worker-consent-filter')?.addEventListener('change', loadWorkers);

    document.getElementById('workers-table')?.addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-edit-worker]');
      if (editBtn) {
        const w = workersCache.find((x) => x.id === editBtn.dataset.editWorker);
        if (w) openWorkerForm(w);
        return;
      }

      const flagBtn = e.target.closest('[data-add-flag]');
      if (flagBtn) {
        openFlagModal(flagBtn.dataset.addFlag);
        return;
      }

      const clearBtn = e.target.closest('[data-clear-flag]');
      if (clearBtn) {
        try {
          await api(`/api/flags/${clearBtn.dataset.clearFlag}`, { method: 'DELETE' });
          toast('Risk flag cleared.', 'success');
          loadWorkers();
        } catch (err) {
          toast(err.message, 'error');
        }
        return;
      }

      const delBtn = e.target.closest('[data-del-worker]');
      if (delBtn) {
        const ok = await confirm(
          'Delete Worker',
          `Remove ${delBtn.dataset.delName} (${delBtn.dataset.delWorker}) from the screening database and terminal sync?`
        );
        if (!ok) return;
        try {
          await api(`/api/workers/${encodeURIComponent(delBtn.dataset.delWorker)}`, { method: 'DELETE' });
          toast(`Deleted worker ${delBtn.dataset.delWorker}.`, 'success');
          loadWorkers();
        } catch (err) {
          toast(err.message, 'error');
        }
      }
    });
  }

  bindEvents();
  loadWorkers();
  connectWS((msg) => {
    if (msg.type === 'WORKERS_UPDATED') loadWorkers();
  });
})();
