(function () {
  'use strict';

  const NAV_ITEMS = [
    {
      key: 'overview',
      label: 'Overview',
      subtitle: 'Live KPIs & Screening',
      href: 'index.html',
      icon: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'
    },
    {
      key: 'workers',
      label: 'Workers',
      subtitle: 'Enrol, CSV & Risk Flags',
      href: 'workers.html',
      icon: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'
    },
    {
      key: 'hardware',
      label: 'Hardware',
      subtitle: 'Mantra & Hikvision',
      href: 'hardware.html',
      icon: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 9h6v6H9z"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M1 9h3M1 15h3M20 9h3M20 15h3"/>'
    },
    {
      key: 'architecture',
      label: 'Architecture',
      subtitle: 'Adapters & Platform',
      href: 'architecture.html',
      icon: '<circle cx="5" cy="12" r="2.5"/><circle cx="19" cy="6" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M7.5 11.2L16.5 6.8M7.5 12.8L16.5 17.2"/>'
    },
    {
      key: 'peak-mode',
      label: 'Peak Mode',
      subtitle: 'Approval & Lane Roles',
      href: 'peak-mode.html',
      icon: '<path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>'
    },
    {
      key: 'scaling',
      label: 'Scaling',
      subtitle: 'Dynamic Capacity Calc',
      href: 'scaling.html',
      icon: '<path d="M3 3v18h18"/><path d="M7 14l4-4 4 3 5-6"/>'
    },
    {
      key: 'build-plan',
      label: 'Build Plan',
      subtitle: '10-Day Interactive Sprint',
      href: 'build-plan.html',
      icon: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>'
    },
    {
      key: 'demo-tests',
      label: 'Demo & Tests',
      subtitle: 'Automated Test Console',
      href: 'demo-tests.html',
      icon: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>'
    }
  ];

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(message, type = 'info') {
    const stack = document.getElementById('toast-stack');
    if (!stack) return;
    const item = document.createElement('div');
    item.className = `toast-item toast-${type}`;
    item.textContent = message;
    stack.appendChild(item);
    setTimeout(() => {
      item.classList.add('fade-out');
      setTimeout(() => item.remove(), 260);
    }, 3400);
  }

  function confirmAction(title, message, confirmLabel = 'Confirm Delete') {
    return new Promise((resolve) => {
      const modal = document.getElementById('alco-modal');
      if (!modal) return resolve(false);
      modal.innerHTML = `
        <div class="modal-backdrop" data-close="1"></div>
        <div class="modal-box" role="dialog" aria-modal="true">
          <div class="modal-head">
            <h3>${escapeHtml(title)}</h3>
            <button type="button" class="modal-close" data-close="1">&times;</button>
          </div>
          <p class="modal-msg">${escapeHtml(message)}</p>
          <div class="modal-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-close="1">Cancel</button>
            <button type="button" class="btn btn-danger btn-sm" id="modal-confirm-yes">${escapeHtml(confirmLabel)}</button>
          </div>
        </div>`;
      modal.classList.add('open');

      const cleanup = (ans) => {
        modal.classList.remove('open');
        modal.innerHTML = '';
        resolve(ans);
      };
      modal.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', () => cleanup(false)));
      modal.querySelector('#modal-confirm-yes').addEventListener('click', () => cleanup(true));
    });
  }

  function openModal(title, bodyHtml) {
    const modal = document.getElementById('alco-modal');
    if (!modal) return;
    modal.innerHTML = `
      <div class="modal-backdrop" data-close="1"></div>
      <div class="modal-box modal-box-lg" role="dialog" aria-modal="true">
        <div class="modal-head">
          <h3>${escapeHtml(title)}</h3>
          <button type="button" class="modal-close" data-close="1">&times;</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
      </div>`;
    modal.classList.add('open');
    modal.querySelectorAll('[data-close]').forEach((el) =>
      el.addEventListener('click', () => {
        modal.classList.remove('open');
        modal.innerHTML = '';
      })
    );
  }

  function closeModal() {
    const modal = document.getElementById('alco-modal');
    if (!modal) return;
    modal.classList.remove('open');
    modal.innerHTML = '';
  }

  async function api(url, options = {}) {
    const cfg = {
      method: options.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
    };
    if (options.body !== undefined) {
      cfg.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
    }
    const res = await fetch(url, cfg);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  function connectWS(onMessage) {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${location.host}/ws`;
    const pill = document.getElementById('ws-status-pill');
    let socket;

    const connect = () => {
      try {
        socket = new WebSocket(wsUrl);
        socket.onopen = () => {
          if (pill) {
            pill.textContent = 'LIVE WS';
            pill.className = 'top-pill tag-green';
          }
        };
        socket.onmessage = (evt) => {
          try {
            const parsed = JSON.parse(evt.data);
            if (onMessage) onMessage(parsed);
          } catch (_) {}
        };
        socket.onclose = () => {
          if (pill) {
            pill.textContent = 'WS RECONNECTING';
            pill.className = 'top-pill';
          }
          setTimeout(connect, 2500);
        };
      } catch (_) {}
    };

    connect();
  }

  window.ALCO = { escapeHtml, toast, confirm: confirmAction, openModal, closeModal, api, connectWS };

  window.renderIndustrialChrome = function (activeKey) {
    const activeItem = NAV_ITEMS.find((i) => i.key === activeKey) || NAV_ITEMS[0];

    const navHtml = NAV_ITEMS.map(
      (item) => `
      <a href="${item.href}" class="side-link ${item.key === activeKey ? 'active' : ''}">
        <span class="side-icon" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${item.icon}</svg>
        </span>
        <span class="side-meta">
          <strong>${item.label}</strong>
          <small>${item.subtitle}</small>
        </span>
      </a>`
    ).join('');

    const html = `
      <div class="industrial-bg" aria-hidden="true"></div>

      <div class="dash-backdrop" id="dash-backdrop"></div>

      <aside class="dash-sidebar" id="dash-sidebar" aria-label="Dashboard Sidebar">
        <div class="hazard-bar" aria-hidden="true"></div>
        <div class="sidebar-brand">
          <span class="brand-mark" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <path d="M12 2L3 7v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V7l-9-5z"/>
              <path d="M9 12l2 2 4-4"/>
            </svg>
          </span>
          <span class="brand-text">
            <strong>MVP 1 · GATE CONSOLE</strong>
            <small>DREAMWAVE · SQLITE LIVE</small>
          </span>
        </div>

        <div class="sidebar-section-label">CONTROL MODULES</div>
        <nav class="sidebar-nav">
          ${navHtml}
        </nav>

        <div class="sidebar-foot">
          <div class="sidebar-status">
            <span class="status-dot"></span>
            <span>SQLite Persistent DB</span>
          </div>
          <small>Simulator Clearly Labelled</small>
        </div>
      </aside>

      <header class="dash-topbar">
        <div class="topbar-left">
          <button type="button" class="menu-toggle-btn" id="sidebar-toggle" aria-label="Toggle Sidebar">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
            </svg>
          </button>
          <div class="topbar-crumb">
            <span class="crumb-root">MVP 1 · ALCOHOL SCREENING LANE</span>
            <span class="crumb-sep">/</span>
            <strong class="crumb-page">${activeItem.label}</strong>
          </div>
        </div>

        <div class="topbar-right">
          <span class="top-pill" id="ws-status-pill">CONNECTING WS…</span>
          <span class="top-pill" id="topbar-peak-pill">MODE: NORMAL</span>
          <span class="top-clock" id="dash-clock">--:--:--</span>
        </div>
      </header>

      <div id="toast-stack" class="toast-stack" aria-live="polite"></div>
      <div id="alco-modal" class="alco-modal"></div>
    `;

    document.body.insertAdjacentHTML('afterbegin', html);

    const toggleBtn = document.getElementById('sidebar-toggle');
    const sidebar = document.getElementById('dash-sidebar');
    const backdrop = document.getElementById('dash-backdrop');
    if (toggleBtn && sidebar && backdrop) {
      const closeMenu = () => {
        sidebar.classList.remove('open');
        backdrop.classList.remove('open');
      };
      toggleBtn.addEventListener('click', () => {
        sidebar.classList.toggle('open');
        backdrop.classList.toggle('open');
      });
      backdrop.addEventListener('click', closeMenu);
    }

    const clockEl = document.getElementById('dash-clock');
    if (clockEl) {
      const tick = () => {
        clockEl.textContent = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        });
      };
      tick();
      setInterval(tick, 1000);
    }
  };

  window.renderIndustrialFooter = function (activeKey) {
    const idx = NAV_ITEMS.findIndex((i) => i.key === activeKey);
    const prev = idx > 0 ? NAV_ITEMS[idx - 1] : null;
    const next = idx >= 0 && idx < NAV_ITEMS.length - 1 ? NAV_ITEMS[idx + 1] : null;

    const footerHtml = `
      <div class="dash-content-wrap">
        <div class="page-pager">
          <div>
            ${prev ? `<a class="pager-btn" href="${prev.href}">← Previous: ${prev.label}</a>` : '<span></span>'}
          </div>
          <div>
            ${next ? `<a class="pager-btn pager-btn-next" href="${next.href}">Next: ${next.label} →</a>` : ''}
          </div>
        </div>
        <footer class="site-footer">
          <div class="footer-inner">
            <div>
              <strong>MVP 1 – Alcohol Screening Lane</strong> · FastAPI/Node Integration Pattern · Persistent SQLite + WebSocket Console
            </div>
            <div class="footer-links">
              <a href="index.html">Overview</a> ·
              <a href="workers.html">Workers</a> ·
              <a href="hardware.html">Hardware</a> ·
              <a href="peak-mode.html">Peak Mode</a> ·
              <a href="demo-tests.html">Demo &amp; Tests</a>
            </div>
          </div>
        </footer>
      </div>
    `;

    document.body.insertAdjacentHTML('beforeend', footerHtml);
  };
})();
