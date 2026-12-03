(function () {
  'use strict';

  const { api, toast, openModal, closeModal, escapeHtml, connectWS } = window.ALCO;
  let tasksCache = [];
  let trackFilter = 'all';

  async function loadPlan() {
    try {
      const res = await api('/api/build-plan');
      tasksCache = res.tasks;
      renderProgress(res.summary);
      renderTasks();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function renderProgress(s) {
    document.getElementById('bp-progress-title').textContent = `Overall Sprint Progress: ${s.completionPct}%`;
    document.getElementById('bp-progress-sub').textContent = `${s.completed} completed · ${s.inProgress} in progress · ${s.total} total tasks`;
    document.getElementById('bp-pct-pill').textContent = `${s.completionPct}%`;
    document.getElementById('bp-progress-bar').style.width = `${s.completionPct}%`;
  }

  function renderTasks() {
    const table = document.getElementById('build-plan-table');
    if (!table) return;
    const filtered = trackFilter === 'all' ? tasksCache : tasksCache.filter((t) => t.track === trackFilter);

    table.innerHTML = `
      <thead>
        <tr>
          <th>Day</th>
          <th>Track</th>
          <th>Task</th>
          <th>Status</th>
          <th>Notes</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${filtered
          .map((t) => {
            const cls = t.status === 'completed' ? 'tag-green' : t.status === 'in_progress' ? 'tag-amber' : 'tag-slate';
            return `
              <tr>
                <td><strong>${escapeHtml(t.day_label)}</strong></td>
                <td><span class="tag tag-blue">${escapeHtml(t.track)}</span></td>
                <td>${escapeHtml(t.title)}</td>
                <td>
                  <select class="select-dark" data-status-select="${t.id}" style="min-width: 135px;">
                    <option value="pending" ${t.status === 'pending' ? 'selected' : ''}>Pending</option>
                    <option value="in_progress" ${t.status === 'in_progress' ? 'selected' : ''}>In Progress</option>
                    <option value="completed" ${t.status === 'completed' ? 'selected' : ''}>Completed</option>
                  </select>
                </td>
                <td class="muted">${escapeHtml(t.notes || '—')}</td>
                <td>
                  <button type="button" class="btn btn-secondary btn-sm" data-edit-task="${t.id}">Edit</button>
                </td>
              </tr>`;
          })
          .join('')}
      </tbody>`;
  }

  function openEditModal(task) {
    openModal(
      `Edit ${task.day_label} · ${task.track}`,
      `<form id="task-edit-form">
        <div class="field-group" style="margin-bottom:0.75rem;">
          <label>Task Description</label>
          <input type="text" id="te-title" class="input-dark" value="${escapeHtml(task.title)}" required />
        </div>
        <div class="field-group" style="margin-bottom:0.75rem;">
          <label>Status</label>
          <select id="te-status" class="select-dark">
            <option value="pending" ${task.status === 'pending' ? 'selected' : ''}>Pending</option>
            <option value="in_progress" ${task.status === 'in_progress' ? 'selected' : ''}>In Progress</option>
            <option value="completed" ${task.status === 'completed' ? 'selected' : ''}>Completed</option>
          </select>
        </div>
        <div class="field-group">
          <label>Notes</label>
          <textarea id="te-notes" rows="3" class="textarea-dark">${escapeHtml(task.notes || '')}</textarea>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-close="1">Cancel</button>
          <button type="submit" class="btn btn-primary btn-sm">Save Task</button>
        </div>
      </form>`
    );

    document.getElementById('task-edit-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(`/api/build-plan/${task.id}`, {
          method: 'PATCH',
          body: {
            title: document.getElementById('te-title').value.trim(),
            status: document.getElementById('te-status').value,
            notes: document.getElementById('te-notes').value.trim()
          }
        });
        toast('Task saved to SQLite database.', 'success');
        closeModal();
        loadPlan();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  function bindEvents() {
    document.querySelectorAll('#role-filters .filter-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('#role-filters .filter-chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        trackFilter = chip.dataset.role;
        renderTasks();
      });
    });

    document.getElementById('build-plan-table')?.addEventListener('change', async (e) => {
      const sel = e.target.closest('[data-status-select]');
      if (!sel) return;
      try {
        await api(`/api/build-plan/${sel.dataset.statusSelect}`, {
          method: 'PATCH',
          body: { status: sel.value }
        });
        toast(`Task status updated to ${sel.value}.`, 'success');
        loadPlan();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    document.getElementById('build-plan-table')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-edit-task]');
      if (!btn) return;
      const t = tasksCache.find((x) => x.id === Number(btn.dataset.editTask));
      if (t) openEditModal(t);
    });
  }

  bindEvents();
  loadPlan();
  connectWS((msg) => {
    if (msg.type === 'BUILD_PLAN_UPDATED') loadPlan();
  });
})();
