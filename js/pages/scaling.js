(function () {
  'use strict';

  const { escapeHtml } = window.ALCO;
  const FACE_ONLY_SEC = 2;
  const ARRIVAL_WINDOW_MIN = 30;

  function calculate() {
    const workers = Math.max(1, Number(document.getElementById('sc-workers').value || 2000));
    const shifts = Math.max(1, Number(document.getElementById('sc-shifts').value || 3));
    const lanes = Math.max(1, Number(document.getElementById('sc-lanes').value || 8));
    const screenSec = Math.max(1, Number(document.getElementById('sc-time').value || 6));
    const riskPct = Math.min(100, Math.max(0, Number(document.getElementById('sc-risk').value || 15))) / 100;
    const samplePct = Math.min(100, Math.max(0, Number(document.getElementById('sc-sample').value || 25))) / 100;

    // Normal mode: 100% breath tested
    const normalPerLaneMin = 60 / screenSec;
    const normalTotalPerMin = normalPerLaneMin * lanes;
    const normalClearMin = workers / normalTotalPerMin;
    const normalLanesNeeded = Math.ceil(workers / (normalPerLaneMin * ARRIVAL_WINDOW_MIN));

    // Peak mode: flagged/high-risk + sampled fraction of remaining
    const peakTestedShare = riskPct + (1 - riskPct) * samplePct;
    const peakAvgSec = peakTestedShare * screenSec + (1 - peakTestedShare) * FACE_ONLY_SEC;
    const peakPerLaneMin = 60 / peakAvgSec;
    const peakTotalPerMin = peakPerLaneMin * lanes;
    const peakClearMin = workers / peakTotalPerMin;
    const peakLanesNeeded = Math.ceil(workers / (peakPerLaneMin * ARRIVAL_WINDOW_MIN));

    const confirmLanes = Math.max(1, Math.ceil(lanes / 4));
    const dailyTestsNormal = workers * shifts;
    const blowsPerLaneDay = Math.round(dailyTestsNormal / lanes);
    const daysTo20kWarn = blowsPerLaneDay > 0 ? Math.round((20000 * 0.9) / blowsPerLaneDay) : 0;

    renderKpis({
      normalClearMin,
      peakClearMin,
      normalTotalPerMin,
      peakTotalPerMin,
      normalLanesNeeded,
      peakLanesNeeded,
      lanes,
      peakTestedShare
    });

    renderTable({
      normalPerLaneMin,
      peakPerLaneMin,
      screenSec,
      peakAvgSec,
      peakTestedShare,
      normalLanesNeeded,
      peakLanesNeeded,
      normalTotalPerMin,
      peakTotalPerMin,
      normalClearMin,
      peakClearMin
    });

    renderBars(normalClearMin, peakClearMin);

    document.getElementById('sc-confirm-title').textContent = `${confirmLanes} Evidential Breathalyser(s)`;
    document.getElementById('sc-cal-title').textContent = `${dailyTestsNormal.toLocaleString()} Tests/Day · 90% Alert`;
    document.getElementById('sc-cal-desc').textContent = `~${blowsPerLaneDay.toLocaleString()} blows/lane/day in Normal Mode. At Hikvision's 20,000-blow interval, 90% warning triggers every ~${daysTo20kWarn} days.`;
    document.getElementById('sc-gallery-title').textContent = `${workers.toLocaleString()} Faces Fit on Every Lane`;
  }

  function renderKpis(r) {
    const el = document.getElementById('scaling-kpis');
    const cards = [
      ['Normal Clear Time', `${r.normalClearMin.toFixed(1)} min`, `${r.lanes} lanes · 100% tested`],
      ['Peak Mode Clear Time', `${r.peakClearMin.toFixed(1)} min`, `${Math.round(r.peakTestedShare * 100)}% tested`],
      ['Throughput (Normal / Peak)', `${Math.round(r.normalTotalPerMin)} / ${Math.round(r.peakTotalPerMin)} /min`, `Across ${r.lanes} active lanes`],
      ['Required Lanes (30-min)', `${r.normalLanesNeeded} Norm / ${r.peakLanesNeeded} Peak`, `(+1 spare recommended in Normal)`]
    ];
    el.innerHTML = cards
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

  function renderTable(r) {
    document.getElementById('scaling-calc-table').innerHTML = `
      <thead>
        <tr>
          <th>Mode</th>
          <th>Share Tested</th>
          <th>Avg Time / Person</th>
          <th>People / Lane / Min</th>
          <th>Total Plant Capacity / Min</th>
          <th>Lanes Needed (30 min)</th>
          <th>Clear Time</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Normal (everyone tested)</strong></td>
          <td>100%</td>
          <td>${r.screenSec.toFixed(1)} s</td>
          <td>${r.normalPerLaneMin.toFixed(1)}</td>
          <td>${r.normalTotalPerMin.toFixed(0)} / min</td>
          <td>${r.normalLanesNeeded} (${r.normalLanesNeeded + 1} with spare)</td>
          <td><strong>~${Math.round(r.normalClearMin)} min</strong></td>
        </tr>
        <tr>
          <td><strong>Peak Mode</strong></td>
          <td>~${Math.round(r.peakTestedShare * 100)}%</td>
          <td>~${r.peakAvgSec.toFixed(1)} s</td>
          <td>~${r.peakPerLaneMin.toFixed(1)}</td>
          <td>~${r.peakTotalPerMin.toFixed(0)} / min</td>
          <td>${r.peakLanesNeeded}</td>
          <td><strong>~${Math.round(r.peakClearMin)} min</strong></td>
        </tr>
      </tbody>`;
  }

  function renderBars(normalMin, peakMin) {
    const maxMin = Math.max(30, normalMin, peakMin);
    const nW = Math.min(100, Math.round((normalMin / maxMin) * 100));
    const pW = Math.min(100, Math.round((peakMin / maxMin) * 100));
    document.getElementById('scaling-bars').innerHTML = `
      <div class="scale-bar-row">
        <span>Normal Mode (100% tested)</span>
        <div class="scale-track"><div class="scale-fill scale-fill-amber" style="width: ${nW}%"></div></div>
        <strong>~${Math.round(normalMin)} min</strong>
      </div>
      <div class="scale-bar-row">
        <span>Peak Mode (High-risk + Sampled)</span>
        <div class="scale-track"><div class="scale-fill scale-fill-green" style="width: ${pW}%"></div></div>
        <strong>~${Math.round(peakMin)} min</strong>
      </div>`;
  }

  function bindEvents() {
    ['sc-workers', 'sc-shifts', 'sc-lanes', 'sc-time', 'sc-risk', 'sc-sample'].forEach((id) => {
      document.getElementById(id)?.addEventListener('input', calculate);
    });
    document.getElementById('reset-scaling-btn')?.addEventListener('click', () => {
      document.getElementById('sc-workers').value = 2000;
      document.getElementById('sc-shifts').value = 3;
      document.getElementById('sc-lanes').value = 8;
      document.getElementById('sc-time').value = 6;
      document.getElementById('sc-risk').value = 15;
      document.getElementById('sc-sample').value = 25;
      calculate();
    });
  }

  bindEvents();
  calculate();
})();
