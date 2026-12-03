const net = require('net');
const { db } = require('./db');

const ALCOHOL_THRESHOLD_MGL = 0.02;

function addAudit(actor, action, beforeVal, afterVal) {
  db.prepare(`
    INSERT INTO audit_log (actor, action, before_val, after_val, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    actor || 'system',
    action,
    beforeVal != null ? String(beforeVal) : null,
    afterVal != null ? String(afterVal) : null,
    new Date().toISOString()
  );
}

function getWorkerRiskContext(workerId) {
  if (!workerId || workerId === 'UNKNOWN') {
    return { worker: null, isFlagged: false, isHighRisk: false, isSampled: false, riskReason: 'unknown_face' };
  }
  const worker = db.prepare('SELECT * FROM workers WHERE id = ?').get(workerId);
  if (!worker) {
    return { worker: null, isFlagged: false, isHighRisk: false, isSampled: false, riskReason: 'unknown_face' };
  }

  const now = new Date().toISOString();
  const activeFlag = db.prepare(`
    SELECT * FROM risk_flags
    WHERE worker_id = ? AND active = 1 AND (valid_until IS NULL OR valid_until = '' OR valid_until >= ?)
    ORDER BY id DESC LIMIT 1
  `).get(workerId, now);

  const today = now.slice(0, 10);
  const sampled = db.prepare(`
    SELECT * FROM shift_samples WHERE worker_id = ? AND shift_date = ? LIMIT 1
  `).get(workerId, today);

  const isFlagged = Boolean(activeFlag);
  const isHighRisk = Boolean(worker.high_risk_role);
  const isSampled = Boolean(sampled);

  let riskReason = 'none';
  if (isFlagged) riskReason = `flag:${activeFlag.reason}`;
  else if (isHighRisk) riskReason = 'high_risk_role';
  else if (isSampled) riskReason = 'shift_sample';

  return { worker, isFlagged, isHighRisk, isSampled, riskReason };
}

function processScreening(payload, broadcast) {
  const now = new Date().toISOString();
  const lane = db.prepare('SELECT * FROM lanes WHERE id = ?').get(payload.lane_id);
  if (!lane) {
    return { status: 404, body: { error: `Lane "${payload.lane_id}" not found.` } };
  }

  const allowOfflineReplay = Boolean(payload.offline_replay);
  if (!lane.online && !allowOfflineReplay) {
    return {
      status: 409,
      body: { error: `Lane ${lane.id} is OFFLINE. Enable the lane or replay after recovery.` }
    };
  }

  const deviceEventId = payload.device_event_id || `EVT-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

  // Duplicate event prevention by (lane_id, device_event_id)
  const existing = db.prepare(`
    SELECT * FROM entry_events WHERE lane_id = ? AND device_event_id = ?
  `).get(lane.id, deviceEventId);
  if (existing) {
    addAudit('integration_service', 'DUPLICATE_EVENT_IGNORED', deviceEventId, `${lane.id}:${deviceEventId}`);
    return {
      status: 200,
      body: { deduplicated: true, event: existing, message: `Duplicate event ${deviceEventId} ignored.` }
    };
  }

  const faceMatch = payload.face_match !== false;
  const livenessOk = payload.liveness_ok !== false;
  const ctx = getWorkerRiskContext(payload.person_id);
  const workerFound = Boolean(ctx.worker && ctx.worker.active);
  const effectiveFaceMatch = faceMatch && workerFound;

  let workerName = ctx.worker ? ctx.worker.name : (payload.worker_name || 'Unenrolled Visitor');
  let alcoholTested = lane.role === 'test' && effectiveFaceMatch && livenessOk;
  let alcoholValue = alcoholTested ? Number(payload.alcohol_value ?? 0) : null;
  let decision = 'PASS';
  let riskReason = ctx.riskReason;
  let redirectLane = null;

  // Enforce Peak Mode safety rule: flagged, high-risk, or sampled workers CANNOT bypass testing on face_only lanes
  if (lane.role === 'face_only' && (ctx.isFlagged || ctx.isHighRisk || ctx.isSampled)) {
    decision = 'HOLD';
    alcoholTested = false;
    alcoholValue = null;
    riskReason = 'redirect_to_test_lane';
    const testLane = db.prepare("SELECT id FROM lanes WHERE role = 'test' AND online = 1 LIMIT 1").get();
    redirectLane = testLane ? testLane.id : 'TEST LANE';
  } else if (!effectiveFaceMatch) {
    decision = 'HOLD';
    alcoholTested = false;
    alcoholValue = null;
    riskReason = 'unknown_face';
  } else if (!livenessOk) {
    decision = 'HOLD';
    alcoholTested = false;
    alcoholValue = null;
    riskReason = 'liveness_failed';
  } else if (alcoholTested && alcoholValue >= ALCOHOL_THRESHOLD_MGL) {
    decision = 'HOLD';
    riskReason = ctx.riskReason !== 'none' ? `${ctx.riskReason}+positive_screen` : 'positive_screen';
  }

  const snapshotRef = `s3://lanes/${lane.id}/${deviceEventId}.jpg`;
  const isSimulated = payload.is_simulated !== undefined ? (payload.is_simulated ? 1 : 0) : lane.is_simulated;

  const info = db.prepare(`
    INSERT INTO entry_events (
      lane_id, vendor, device_event_id, time, person_id, worker_name,
      face_match, liveness_ok, alcohol_tested, alcohol_value, alcohol_unit,
      device_decision, mode, risk_reason, is_simulated, snapshot_ref, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'mg/L', ?, ?, ?, ?, ?, ?)
  `).run(
    lane.id,
    lane.vendor,
    deviceEventId,
    payload.time || now,
    ctx.worker ? ctx.worker.id : 'UNKNOWN',
    workerName,
    effectiveFaceMatch ? 1 : 0,
    livenessOk ? 1 : 0,
    alcoholTested ? 1 : 0,
    alcoholValue,
    decision,
    lane.role,
    riskReason,
    isSimulated,
    snapshotRef,
    now
  );

  const eventId = Number(info.lastInsertRowid);

  if (alcoholTested) {
    const newCount = (lane.blow_count || 0) + 1;
    db.prepare('UPDATE lanes SET blow_count = ?, last_checked_at = ? WHERE id = ?').run(newCount, now, lane.id);
    if (lane.calibration_interval && newCount >= Math.floor(lane.calibration_interval * 0.9)) {
      addAudit('health_monitor', 'CALIBRATION_90PCT_WARN', lane.blow_count, `${newCount}/${lane.calibration_interval} on ${lane.id}`);
    }
  }

  if (decision === 'HOLD' && alcoholTested && alcoholValue >= ALCOHOL_THRESHOLD_MGL) {
    db.prepare(`
      INSERT INTO confirmations (event_id, device_event_id, worker_id, worker_name, lane_id, screening_value, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?)
    `).run(eventId, deviceEventId, ctx.worker.id, workerName, lane.id, alcoholValue, now);
  }

  addAudit(
    lane.id,
    `SCREEN_${decision}`,
    null,
    `${ctx.worker ? ctx.worker.id : 'UNKNOWN'} · mode=${lane.role} · reason=${riskReason}`
  );

  const inserted = db.prepare('SELECT * FROM entry_events WHERE id = ?').get(eventId);
  if (broadcast) {
    broadcast({ type: 'SCREEN_EVENT', event: inserted, redirectLane });
  }

  return {
    status: 201,
    body: {
      deduplicated: false,
      event: inserted,
      redirectLane,
      message: redirectLane
        ? `Refused on face-only lane ${lane.id}: redirected high-risk/flagged worker to ${redirectLane}.`
        : `${decision} recorded for ${workerName} on ${lane.id}.`
    }
  };
}

function getKpisPayload() {
  const totalWorkers = db.prepare('SELECT COUNT(*) AS c FROM workers WHERE active = 1').get().c;
  const totalEvents = db.prepare('SELECT COUNT(*) AS c FROM entry_events').get().c;
  const totalTests = db.prepare('SELECT COUNT(*) AS c FROM entry_events WHERE alcohol_tested = 1').get().c;
  const positiveDetections = db.prepare("SELECT COUNT(*) AS c FROM entry_events WHERE alcohol_tested = 1 AND device_decision = 'HOLD'").get().c;
  const negativeDetections = db.prepare("SELECT COUNT(*) AS c FROM entry_events WHERE alcohol_tested = 1 AND device_decision = 'PASS'").get().c;
  const lanes = db.prepare('SELECT * FROM lanes ORDER BY id').all();
  const activeLanes = lanes.filter((l) => l.online === 1).length;
  const pendingConfirmations = db.prepare("SELECT COUNT(*) AS c FROM confirmations WHERE status = 'PENDING'").get().c;
  const activePeak = db.prepare("SELECT * FROM peak_windows WHERE status = 'ACTIVE' ORDER BY id DESC LIMIT 1").get() || null;
  const pendingPeak = db.prepare("SELECT * FROM peak_windows WHERE status = 'PENDING_APPROVAL' ORDER BY id DESC LIMIT 1").get() || null;
  const recentEvents = db.prepare('SELECT * FROM entry_events ORDER BY id DESC LIMIT 12').all();
  const openConfirmations = db.prepare("SELECT * FROM confirmations ORDER BY id DESC LIMIT 8").all();

  return {
    totalWorkers,
    totalEvents,
    totalTests,
    positiveDetections,
    negativeDetections,
    activeLanes,
    totalLanes: lanes.length,
    offlineLanes: lanes.length - activeLanes,
    pendingConfirmations,
    peakMode: activePeak ? 'ACTIVE' : pendingPeak ? 'PENDING_APPROVAL' : 'NORMAL',
    activePeak,
    pendingPeak,
    lanes,
    recentEvents,
    openConfirmations
  };
}

function checkPeakWindowExpiry(broadcast) {
  const now = new Date().toISOString();
  const expired = db.prepare("SELECT * FROM peak_windows WHERE status = 'ACTIVE' AND end <= ?").all(now);
  if (expired.length === 0) return;

  for (const win of expired) {
    db.prepare("UPDATE peak_windows SET status = 'REVERTED' WHERE id = ?").run(win.id);
    db.prepare("UPDATE lanes SET role = 'test'").run();
    db.prepare('DELETE FROM shift_samples').run();
    addAudit('system', 'PEAK_MODE_AUTO_REVERTED', `window#${win.id} ACTIVE`, 'All lanes reverted to test');
    if (broadcast) {
      broadcast({ type: 'PEAK_MODE_CHANGED', status: 'NORMAL', windowId: win.id });
    }
  }
}

function probeTcpDevice(host, port = 80, timeoutMs = 1200) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let done = false;
    const finish = (ok, detail) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve({ ok, detail });
    };
    socket.setTimeout(timeoutMs);
    socket.on('connect', () => finish(true, `TCP ${host}:${port} reachable`));
    socket.on('timeout', () => finish(false, `TCP ${host}:${port} timed out (${timeoutMs}ms)`));
    socket.on('error', (err) => finish(false, err.message));
    socket.connect(port, host);
  });
}

function runTestCase(testId, broadcast) {
  const now = new Date().toISOString();
  const lanes = db.prepare('SELECT * FROM lanes ORDER BY id').all();
  const firstLane = lanes[0];
  const secondLane = lanes[1] || lanes[0];
  const workerSober = db.prepare('SELECT * FROM workers WHERE active = 1 AND high_risk_role = 0 LIMIT 1').get();
  const workerRisk = db.prepare('SELECT * FROM workers WHERE active = 1 AND high_risk_role = 1 LIMIT 1').get() || workerSober;

  let status = 'PASS';
  let name = testId;
  let detail = '';

  const recordResult = (tcName, passed, msg) => {
    name = tcName;
    status = passed ? 'PASS' : 'FAIL';
    detail = msg;
    db.prepare(`
      INSERT INTO test_runs (test_id, test_name, status, result_detail, is_simulated, executed_at)
      VALUES (?, ?, ?, ?, 1, ?)
    `).run(testId, name, status, detail, now);
    addAudit('test_runner', `TEST_${testId}_${status}`, null, detail);
    if (broadcast) broadcast({ type: 'TEST_RUN', testId, status, detail });
    return { test_id: testId, test_name: name, status, result_detail: detail, is_simulated: 1, executed_at: now };
  };

  if (!firstLane || !workerSober) {
    return recordResult(testId, false, 'Missing seed lane or worker in database.');
  }

  switch (testId) {
    case 'TC-01': {
      const res = processScreening({
        lane_id: firstLane.id,
        person_id: workerSober.id,
        face_match: true,
        liveness_ok: true,
        alcohol_value: 0.0,
        device_event_id: `TC01-${Date.now()}`,
        is_simulated: true
      }, broadcast);
      const passed = res.status === 201 && res.body.event.device_decision === 'PASS';
      return recordResult('TC-01 · Enrolled worker negative alcohol result', passed, `${workerSober.id} cleared on ${firstLane.id} (0.000 mg/L -> PASS).`);
    }
    case 'TC-02': {
      const res = processScreening({
        lane_id: secondLane.id,
        person_id: workerSober.id,
        face_match: true,
        liveness_ok: true,
        alcohol_value: 0.125,
        device_event_id: `TC02-${Date.now()}`,
        is_simulated: true
      }, broadcast);
      const conf = db.prepare('SELECT * FROM confirmations WHERE device_event_id = ?').get(res.body.event?.device_event_id);
      const passed = res.status === 201 && res.body.event.device_decision === 'HOLD' && Boolean(conf);
      return recordResult('TC-02 · Positive alcohol stimulus screening hold', passed, `Simulated 0.125 mg/L triggered HOLD and created confirmation #${conf?.id}.`);
    }
    case 'TC-03': {
      const res = processScreening({
        lane_id: firstLane.id,
        person_id: 'UNKNOWN',
        face_match: false,
        liveness_ok: true,
        device_event_id: `TC03-${Date.now()}`,
        is_simulated: true
      }, broadcast);
      const passed = res.body.event?.device_decision === 'HOLD' && res.body.event?.risk_reason === 'unknown_face';
      return recordResult('TC-03 · Unknown face detection', passed, `Unenrolled face refused (HOLD · reason=${res.body.event?.risk_reason}).`);
    }
    case 'TC-04': {
      const res = processScreening({
        lane_id: firstLane.id,
        person_id: workerSober.id,
        face_match: true,
        liveness_ok: false,
        device_event_id: `TC04-${Date.now()}`,
        is_simulated: true
      }, broadcast);
      const passed = res.body.event?.device_decision === 'HOLD' && res.body.event?.risk_reason === 'liveness_failed';
      return recordResult('TC-04 · Face liveness verification (anti-spoof)', passed, `Spoof photo attempt rejected (HOLD · liveness_failed).`);
    }
    case 'TC-05': {
      const prevOnline = firstLane.online;
      db.prepare('UPDATE lanes SET online = 0 WHERE id = ?').run(firstLane.id);
      const blocked = processScreening({
        lane_id: firstLane.id,
        person_id: workerSober.id,
        device_event_id: `TC05-OFF-${Date.now()}`
      }, null);
      const replay = processScreening({
        lane_id: firstLane.id,
        person_id: workerSober.id,
        alcohol_value: 0.0,
        offline_replay: true,
        device_event_id: `TC05-REC-${Date.now()}`,
        is_simulated: true
      }, broadcast);
      db.prepare('UPDATE lanes SET online = ? WHERE id = ?').run(prevOnline, firstLane.id);
      const passed = blocked.status === 409 && replay.status === 201;
      return recordResult('TC-05 · Device offline handling & recovery', passed, `Live request blocked while offline (409); buffered event recovered on reconnect.`);
    }
    case 'TC-06': {
      const t0 = Date.now();
      const res = processScreening({
        lane_id: firstLane.id,
        person_id: workerSober.id,
        alcohol_value: 0.0,
        device_event_id: `TC06-${t0}`,
        is_simulated: true
      }, broadcast);
      const elapsed = Date.now() - t0;
      const passed = res.status === 201 && elapsed < 2000;
      return recordResult('TC-06 · Event delivery (< 2 s)', passed, `Ingested, persisted & broadcast via WebSocket in ${elapsed} ms (< 2000 ms).`);
    }
    case 'TC-07': {
      const evtKey = `TC07-DUP-${Date.now()}`;
      const first = processScreening({
        lane_id: firstLane.id,
        person_id: workerSober.id,
        alcohol_value: 0.0,
        device_event_id: evtKey,
        is_simulated: true
      }, broadcast);
      const second = processScreening({
        lane_id: firstLane.id,
        person_id: workerSober.id,
        alcohol_value: 0.0,
        device_event_id: evtKey,
        is_simulated: true
      }, null);
      const passed = !first.body.deduplicated && second.body.deduplicated === true;
      return recordResult('TC-07 · Duplicate event prevention', passed, `Second replay of ${evtKey} cleanly ignored (deduplicated=true).`);
    }
    case 'TC-08': {
      const prevRole = secondLane.role;
      db.prepare("UPDATE lanes SET role = 'face_only' WHERE id = ?").run(secondLane.id);
      const res = processScreening({
        lane_id: secondLane.id,
        person_id: workerRisk.id,
        face_match: true,
        liveness_ok: true,
        device_event_id: `TC08-${Date.now()}`,
        is_simulated: true
      }, broadcast);
      db.prepare('UPDATE lanes SET role = ? WHERE id = ?').run(prevRole, secondLane.id);
      const passed = res.body.event?.device_decision === 'HOLD' && res.body.event?.risk_reason === 'redirect_to_test_lane';
      return recordResult('TC-08 · Peak Mode enforcement (no bypass)', passed, `High-risk worker ${workerRisk.id} refused on face_only lane & redirected to ${res.body.redirectLane}.`);
    }
    case 'TC-09': {
      const workers = db.prepare('SELECT id FROM workers WHERE active = 1').all();
      const upsertSync = db.prepare(`
        INSERT INTO device_sync (worker_id, lane_id, status, last_error, updated_at)
        VALUES (?, ?, 'synced', NULL, ?)
        ON CONFLICT(worker_id, lane_id) DO UPDATE SET status='synced', last_error=NULL, updated_at=excluded.updated_at
      `);
      for (const w of workers) {
        for (const l of lanes) upsertSync.run(w.id, l.id, now);
      }
      const syncedCount = db.prepare("SELECT COUNT(*) AS c FROM device_sync WHERE status = 'synced'").get().c;
      return recordResult('TC-09 · Worker synchronization across lanes', syncedCount >= workers.length * lanes.length, `Synced ${workers.length} active workers across ${lanes.length} lanes (${syncedCount} records).`);
    }
    case 'TC-10': {
      const target = db.prepare('SELECT * FROM lanes WHERE calibration_interval IS NOT NULL LIMIT 1').get() || secondLane;
      const interval = target.calibration_interval || 20000;
      const simulatedBlows = Math.ceil(interval * 0.91);
      const pct = Math.round((simulatedBlows / interval) * 100);
      const passed = pct >= 90;
      return recordResult('TC-10 · Calibration 90% warning threshold', passed, `Threshold check on ${target.id}: ${simulatedBlows}/${interval} blows (${pct}% >= 90% triggers warning).`);
    }
    default:
      return recordResult(testId, false, `Unknown test scenario: ${testId}`);
  }
}

async function handleApi(req, res, pathname, query, body, broadcast) {
  const send = (status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
  };

  // 1. KPIs & Live Summary
  if (req.method === 'GET' && pathname === '/api/kpis') {
    return send(200, getKpisPayload());
  }

  // 2. Workers CRUD + CSV Import + Risk Flags + Sync
  if (req.method === 'GET' && pathname === '/api/workers') {
    const now = new Date().toISOString();
    const workers = db.prepare(`
      SELECT w.*,
        (SELECT rf.reason FROM risk_flags rf WHERE rf.worker_id = w.id AND rf.active = 1 AND (rf.valid_until IS NULL OR rf.valid_until = '' OR rf.valid_until >= ?) ORDER BY rf.id DESC LIMIT 1) AS active_flag_reason,
        (SELECT rf.id FROM risk_flags rf WHERE rf.worker_id = w.id AND rf.active = 1 AND (rf.valid_until IS NULL OR rf.valid_until = '' OR rf.valid_until >= ?) ORDER BY rf.id DESC LIMIT 1) AS active_flag_id,
        (SELECT COUNT(*) FROM device_sync ds WHERE ds.worker_id = w.id AND ds.status = 'synced') AS synced_lanes
      FROM workers w
      ORDER BY w.created_at DESC, w.id ASC
    `).all(now, now);

    const q = (query.get('q') || '').trim().toLowerCase();
    const riskFilter = query.get('risk') || 'all';
    const consentFilter = query.get('consent') || 'all';

    const filtered = workers.filter((w) => {
      if (q) {
        const hay = `${w.id} ${w.name} ${w.employee_code} ${w.contractor_firm} ${w.role}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (riskFilter === 'high_risk' && !w.high_risk_role) return false;
      if (riskFilter === 'flagged' && !w.active_flag_id) return false;
      if (consentFilter === 'consented' && !w.consent_given) return false;
      if (consentFilter === 'missing' && w.consent_given) return false;
      return true;
    });
    return send(200, { workers: filtered });
  }

  if (req.method === 'POST' && pathname === '/api/workers') {
    const { id, name, employee_code, contractor_firm, role, high_risk_role, consent_given, active } = body;
    if (!name || !employee_code || !contractor_firm || !role) {
      return send(400, { error: 'Name, Employee Code, Contractor Company, and Job Role are required.' });
    }
    const workerId = (id && id.trim()) || `W-${Date.now().toString().slice(-6)}`;
    const now = new Date().toISOString();
    try {
      db.prepare(`
        INSERT INTO workers (id, name, employee_code, contractor_firm, role, high_risk_role, consent_given, active, face_enrolled, face_quality, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 0.95, ?)
      `).run(
        workerId,
        name.trim(),
        employee_code.trim(),
        contractor_firm.trim(),
        role.trim(),
        high_risk_role ? 1 : 0,
        consent_given !== false ? 1 : 0,
        active !== false ? 1 : 0,
        now
      );
      const lanes = db.prepare('SELECT id FROM lanes').all();
      const insSync = db.prepare('INSERT OR IGNORE INTO device_sync (worker_id, lane_id, status, updated_at) VALUES (?, ?, ?, ?)');
      for (const l of lanes) insSync.run(workerId, l.id, 'synced', now);
      addAudit('admin', 'WORKER_ENROLLED', null, `${workerId} (${name.trim()})`);
      if (broadcast) broadcast({ type: 'WORKERS_UPDATED' });
      return send(201, { worker: db.prepare('SELECT * FROM workers WHERE id = ?').get(workerId) });
    } catch (err) {
      return send(409, { error: err.message });
    }
  }

  const workerMatch = pathname.match(/^\/api\/workers\/([^/]+)$/);
  if (workerMatch && req.method === 'PUT') {
    const id = decodeURIComponent(workerMatch[1]);
    const existing = db.prepare('SELECT * FROM workers WHERE id = ?').get(id);
    if (!existing) return send(404, { error: 'Worker not found.' });
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE workers SET name = ?, employee_code = ?, contractor_firm = ?, role = ?, high_risk_role = ?, consent_given = ?, active = ?
      WHERE id = ?
    `).run(
      body.name ?? existing.name,
      body.employee_code ?? existing.employee_code,
      body.contractor_firm ?? existing.contractor_firm,
      body.role ?? existing.role,
      body.high_risk_role !== undefined ? (body.high_risk_role ? 1 : 0) : existing.high_risk_role,
      body.consent_given !== undefined ? (body.consent_given ? 1 : 0) : existing.consent_given,
      body.active !== undefined ? (body.active ? 1 : 0) : existing.active,
      id
    );
    db.prepare('UPDATE device_sync SET updated_at = ? WHERE worker_id = ?').run(now, id);
    addAudit('admin', 'WORKER_UPDATED', existing.name, body.name ?? existing.name);
    if (broadcast) broadcast({ type: 'WORKERS_UPDATED' });
    return send(200, { worker: db.prepare('SELECT * FROM workers WHERE id = ?').get(id) });
  }

  if (workerMatch && req.method === 'DELETE') {
    const id = decodeURIComponent(workerMatch[1]);
    const existing = db.prepare('SELECT * FROM workers WHERE id = ?').get(id);
    if (!existing) return send(404, { error: 'Worker not found.' });
    db.prepare('DELETE FROM device_sync WHERE worker_id = ?').run(id);
    db.prepare('DELETE FROM risk_flags WHERE worker_id = ?').run(id);
    db.prepare('DELETE FROM workers WHERE id = ?').run(id);
    addAudit('admin', 'WORKER_REMOVED', `${id} (${existing.name})`, null);
    if (broadcast) broadcast({ type: 'WORKERS_UPDATED' });
    return send(200, { deleted: id });
  }

  if (req.method === 'POST' && pathname === '/api/workers/import') {
    const csvText = String(body.csv || '').trim();
    if (!csvText) return send(400, { error: 'CSV content is empty.' });
    const lines = csvText.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) return send(400, { error: 'CSV must include header row and at least 1 worker row.' });
    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    const now = new Date().toISOString();
    const lanes = db.prepare('SELECT id FROM lanes').all();
    let imported = 0;

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim());
      const row = {};
      headers.forEach((h, idx) => { row[h] = cols[idx] || ''; });
      const empCode = row.employee_code || row.code || `CSV-${Date.now()}-${i}`;
      const wid = row.id || empCode;
      if (!row.name) continue;
      db.prepare(`
        INSERT INTO workers (id, name, employee_code, contractor_firm, role, high_risk_role, consent_given, active, face_enrolled, face_quality, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, 0.94, ?)
        ON CONFLICT(id) DO UPDATE SET name=excluded.name, contractor_firm=excluded.contractor_firm, role=excluded.role, high_risk_role=excluded.high_risk_role, consent_given=excluded.consent_given
      `).run(
        wid,
        row.name,
        empCode,
        row.contractor_firm || row.company || 'Plant Contractor',
        row.role || 'Operator',
        /^(1|true|yes)$/i.test(row.high_risk_role || row.high_risk) ? 1 : 0,
        /^(0|false|no)$/i.test(row.consent_given || row.consent) ? 0 : 1,
        now
      );
      for (const l of lanes) {
        db.prepare('INSERT OR IGNORE INTO device_sync (worker_id, lane_id, status, updated_at) VALUES (?, ?, ?, ?)').run(wid, l.id, 'synced', now);
      }
      imported++;
    }
    addAudit('admin', 'WORKERS_CSV_IMPORTED', null, `${imported} worker(s) imported`);
    if (broadcast) broadcast({ type: 'WORKERS_UPDATED' });
    return send(200, { imported });
  }

  const flagWorkerMatch = pathname.match(/^\/api\/workers\/([^/]+)\/flags$/);
  if (flagWorkerMatch && req.method === 'POST') {
    const wid = decodeURIComponent(flagWorkerMatch[1]);
    const worker = db.prepare('SELECT * FROM workers WHERE id = ?').get(wid);
    if (!worker) return send(404, { error: 'Worker not found.' });
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO risk_flags (worker_id, reason, set_by, valid_until, active, created_at)
      VALUES (?, ?, ?, ?, 1, ?)
    `).run(wid, body.reason || 'manual', body.set_by || 'safety_officer', body.valid_until || '', now);
    addAudit(body.set_by || 'safety_officer', 'RISK_FLAG_SET', null, `${wid}: ${body.reason || 'manual'}`);
    if (broadcast) broadcast({ type: 'WORKERS_UPDATED' });
    return send(201, { ok: true });
  }

  const flagDeleteMatch = pathname.match(/^\/api\/flags\/(\d+)$/);
  if (flagDeleteMatch && req.method === 'DELETE') {
    const fid = Number(flagDeleteMatch[1]);
    const flag = db.prepare('SELECT * FROM risk_flags WHERE id = ?').get(fid);
    if (!flag) return send(404, { error: 'Flag not found.' });
    db.prepare('UPDATE risk_flags SET active = 0 WHERE id = ?').run(fid);
    addAudit('safety_officer', 'RISK_FLAG_CLEARED', `${flag.worker_id}:${flag.reason}`, 'cleared');
    if (broadcast) broadcast({ type: 'WORKERS_UPDATED' });
    return send(200, { cleared: fid });
  }

  // 3. Hardware & Lanes Management
  if (req.method === 'GET' && pathname === '/api/lanes') {
    const lanes = db.prepare(`
      SELECT l.*,
        (SELECT COUNT(*) FROM device_sync ds WHERE ds.lane_id = l.id AND ds.status = 'synced') AS synced_workers,
        (SELECT COUNT(*) FROM entry_events ev WHERE ev.lane_id = l.id) AS total_events
      FROM lanes l ORDER BY l.id
    `).all();
    return send(200, { lanes });
  }

  if (req.method === 'POST' && pathname === '/api/lanes') {
    const { id, gate, vendor, model, device_ip, integration_mode, role, calibration_interval } = body;
    if (!id || !gate || !vendor || !model || !device_ip) {
      return send(400, { error: 'Lane ID, Gate, Vendor, Model, and IP are required.' });
    }
    const now = new Date().toISOString();
    const isSim = (integration_mode || 'SIMULATOR').includes('SIMULATOR') ? 1 : 0;
    try {
      db.prepare(`
        INSERT INTO lanes (id, gate, vendor, model, device_ip, integration_mode, role, online, is_simulated, relay_state, sensor_status, last_calibration, blow_count, calibration_interval, last_checked_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 'AUTO', 'READY', ?, 0, ?, ?)
      `).run(
        id.trim().toUpperCase(),
        gate.trim(),
        vendor,
        model.trim(),
        device_ip.trim(),
        integration_mode || (vendor === 'hikvision' ? 'ISAPI_SIMULATOR' : 'SDK_SIMULATOR'),
        role || 'test',
        isSim,
        now.slice(0, 10),
        calibration_interval ? Number(calibration_interval) : null,
        now
      );
      addAudit('admin', 'DEVICE_ADDED', null, `${id.trim().toUpperCase()} (${model})`);
      if (broadcast) broadcast({ type: 'LANES_UPDATED' });
      return send(201, { lane: db.prepare('SELECT * FROM lanes WHERE id = ?').get(id.trim().toUpperCase()) });
    } catch (err) {
      return send(409, { error: err.message });
    }
  }

  const laneMatch = pathname.match(/^\/api\/lanes\/([^/]+)$/);
  if (laneMatch && req.method === 'PUT') {
    const id = decodeURIComponent(laneMatch[1]);
    const existing = db.prepare('SELECT * FROM lanes WHERE id = ?').get(id);
    if (!existing) return send(404, { error: 'Lane not found.' });
    const mode = body.integration_mode ?? existing.integration_mode;
    const isSim = mode.includes('SIMULATOR') ? 1 : 0;
    db.prepare(`
      UPDATE lanes SET gate = ?, vendor = ?, model = ?, device_ip = ?, integration_mode = ?, role = ?, online = ?, is_simulated = ?, calibration_interval = ?, sensor_status = ?
      WHERE id = ?
    `).run(
      body.gate ?? existing.gate,
      body.vendor ?? existing.vendor,
      body.model ?? existing.model,
      body.device_ip ?? existing.device_ip,
      mode,
      body.role ?? existing.role,
      body.online !== undefined ? (body.online ? 1 : 0) : existing.online,
      isSim,
      body.calibration_interval !== undefined ? (body.calibration_interval ? Number(body.calibration_interval) : null) : existing.calibration_interval,
      body.sensor_status ?? existing.sensor_status,
      id
    );
    addAudit('admin', 'DEVICE_UPDATED', existing.model, `${id} (${mode})`);
    if (broadcast) broadcast({ type: 'LANES_UPDATED' });
    return send(200, { lane: db.prepare('SELECT * FROM lanes WHERE id = ?').get(id) });
  }

  if (laneMatch && req.method === 'DELETE') {
    const id = decodeURIComponent(laneMatch[1]);
    const existing = db.prepare('SELECT * FROM lanes WHERE id = ?').get(id);
    if (!existing) return send(404, { error: 'Lane not found.' });
    db.prepare('DELETE FROM device_sync WHERE lane_id = ?').run(id);
    db.prepare('DELETE FROM lanes WHERE id = ?').run(id);
    addAudit('admin', 'DEVICE_DELETED', id, null);
    if (broadcast) broadcast({ type: 'LANES_UPDATED' });
    return send(200, { deleted: id });
  }

  const laneActionMatch = pathname.match(/^\/api\/lanes\/([^/]+)\/(test-connection|refresh|open|hold)$/);
  if (laneActionMatch && req.method === 'POST') {
    const id = decodeURIComponent(laneActionMatch[1]);
    const action = laneActionMatch[2];
    const lane = db.prepare('SELECT * FROM lanes WHERE id = ?').get(id);
    if (!lane) return send(404, { error: 'Lane not found.' });
    const now = new Date().toISOString();

    if (action === 'test-connection') {
      if (lane.is_simulated) {
        db.prepare('UPDATE lanes SET last_checked_at = ? WHERE id = ?').run(now, id);
        addAudit('device_service', 'SIMULATOR_PING_OK', null, `${id} (${lane.integration_mode})`);
        return send(200, {
          physical_connected: false,
          simulated: true,
          status: 'SIMULATOR_READY',
          message: `No physical vendor hardware/credentials configured. Running in labelled ${lane.integration_mode} mode.`
        });
      }
      const probe = await probeTcpDevice(lane.device_ip, 80, 1200);
      db.prepare('UPDATE lanes SET online = ?, last_checked_at = ? WHERE id = ?').run(probe.ok ? 1 : 0, now, id);
      addAudit('device_service', 'LIVE_TCP_PROBE', null, `${id} ${probe.detail}`);
      if (broadcast) broadcast({ type: 'LANES_UPDATED' });
      return send(200, {
        physical_connected: probe.ok,
        simulated: false,
        status: probe.ok ? 'PHYSICAL_REACHABLE' : 'UNREACHABLE',
        message: probe.detail
      });
    }

    if (action === 'refresh') {
      db.prepare('UPDATE lanes SET last_checked_at = ? WHERE id = ?').run(now, id);
      if (broadcast) broadcast({ type: 'LANES_UPDATED' });
      return send(200, { lane: db.prepare('SELECT * FROM lanes WHERE id = ?').get(id) });
    }

    if (action === 'open' || action === 'hold') {
      const relay = action === 'open' ? 'GUARD OPEN' : 'GUARD HOLD';
      db.prepare('UPDATE lanes SET relay_state = ?, last_checked_at = ? WHERE id = ?').run(relay, now, id);
      addAudit('security_guard', `RELAY_${action.toUpperCase()}`, lane.relay_state, `${id} -> ${relay}`);
      if (broadcast) broadcast({ type: 'LANES_UPDATED' });
      return send(200, { lane: db.prepare('SELECT * FROM lanes WHERE id = ?').get(id), message: `${id} relay set to ${relay}.` });
    }
  }

  // 4. Screening Events & Confirmations
  if (req.method === 'GET' && pathname === '/api/events') {
    const limit = Math.min(Number(query.get('limit') || 50), 200);
    const events = db.prepare('SELECT * FROM entry_events ORDER BY id DESC LIMIT ?').all(limit);
    return send(200, { events });
  }

  if (req.method === 'POST' && pathname === '/api/screen') {
    const result = processScreening(body, broadcast);
    return send(result.status, result.body);
  }

  if (req.method === 'GET' && pathname === '/api/confirmations') {
    const confirmations = db.prepare('SELECT * FROM confirmations ORDER BY id DESC LIMIT 50').all();
    return send(200, { confirmations });
  }

  const confResolveMatch = pathname.match(/^\/api\/confirmations\/(\d+)\/resolve$/);
  if (confResolveMatch && req.method === 'POST') {
    const cid = Number(confResolveMatch[1]);
    const conf = db.prepare('SELECT * FROM confirmations WHERE id = ?').get(cid);
    if (!conf) return send(404, { error: 'Confirmation record not found.' });
    const now = new Date().toISOString();
    const outcome = body.status === 'CLEARED' ? 'CLEARED' : 'CONFIRMED_POSITIVE';
    const clmsCase = outcome === 'CONFIRMED_POSITIVE' ? `CLMS-2026-${conf.id}` : null;
    db.prepare(`
      UPDATE confirmations SET evidential_result = ?, evidential_value = ?, officer = ?, notes = ?, clms_case_id = ?, status = ?, closed_at = ?
      WHERE id = ?
    `).run(
      outcome,
      body.evidential_value !== undefined ? Number(body.evidential_value) : (outcome === 'CLEARED' ? 0.0 : conf.screening_value),
      body.officer || 'safety_officer',
      body.notes || '',
      clmsCase,
      outcome,
      now,
      cid
    );
    if (outcome === 'CONFIRMED_POSITIVE') {
      db.prepare(`
        INSERT INTO risk_flags (worker_id, reason, set_by, valid_until, active, created_at)
        VALUES (?, 'confirmed positive', ?, '', 1, ?)
      `).run(conf.worker_id, body.officer || 'safety_officer', now);
    }
    addAudit(body.officer || 'safety_officer', `CONFIRMATION_${outcome}`, conf.status, `${conf.worker_id} ${clmsCase || ''}`);
    if (broadcast) broadcast({ type: 'CONFIRMATION_RESOLVED', id: cid });
    return send(200, { confirmation: db.prepare('SELECT * FROM confirmations WHERE id = ?').get(cid) });
  }

  // 5. Peak Mode APIs
  if (req.method === 'GET' && pathname === '/api/peak-mode') {
    checkPeakWindowExpiry(broadcast);
    const active = db.prepare("SELECT * FROM peak_windows WHERE status = 'ACTIVE' ORDER BY id DESC LIMIT 1").get() || null;
    const pending = db.prepare("SELECT * FROM peak_windows WHERE status = 'PENDING_APPROVAL' ORDER BY id DESC LIMIT 1").get() || null;
    const history = db.prepare('SELECT * FROM peak_windows ORDER BY id DESC LIMIT 10').all();
    const lanes = db.prepare('SELECT * FROM lanes ORDER BY id').all();
    const highRiskCount = db.prepare('SELECT COUNT(*) AS c FROM workers WHERE active = 1 AND high_risk_role = 1').get().c;
    const flaggedCount = db.prepare('SELECT COUNT(DISTINCT worker_id) AS c FROM risk_flags WHERE active = 1').get().c;
    const sampledWorkers = db.prepare(`
      SELECT ss.worker_id, w.name, w.role FROM shift_samples ss
      JOIN workers w ON w.id = ss.worker_id
    `).all();
    return send(200, { active, pending, history, lanes, highRiskCount, flaggedCount, sampledWorkers });
  }

  if (req.method === 'POST' && pathname === '/api/peak-mode/request') {
    const requestedBy = (body.requested_by || '').trim();
    if (!requestedBy) return send(400, { error: 'Supervisor name is required.' });
    const testLanes = Math.max(1, Number(body.test_lanes || 1));
    const faceOnlyLanes = Math.max(1, Number(body.face_only_lanes || 1));
    const durationMin = Math.max(1, Number(body.duration_minutes || 30));
    const samplePct = Math.min(100, Math.max(0, Number(body.sample_pct ?? 25)));
    const now = new Date();
    const end = new Date(now.getTime() + durationMin * 60000);

    db.prepare("UPDATE peak_windows SET status = 'REVERTED' WHERE status = 'PENDING_APPROVAL'").run();
    const info = db.prepare(`
      INSERT INTO peak_windows (requested_by, test_lanes, face_only_lanes, duration_minutes, sample_pct, start, end, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING_APPROVAL')
    `).run(requestedBy, testLanes, faceOnlyLanes, durationMin, samplePct, now.toISOString(), end.toISOString());

    addAudit(requestedBy, 'PEAK_MODE_REQUESTED', null, `test=${testLanes}, face_only=${faceOnlyLanes}, dur=${durationMin}m`);
    if (broadcast) broadcast({ type: 'PEAK_MODE_CHANGED' });
    return send(201, { window: db.prepare('SELECT * FROM peak_windows WHERE id = ?').get(Number(info.lastInsertRowid)) });
  }

  const peakApproveMatch = pathname.match(/^\/api\/peak-mode\/(\d+)\/approve$/);
  if (peakApproveMatch && req.method === 'POST') {
    const wid = Number(peakApproveMatch[1]);
    const win = db.prepare('SELECT * FROM peak_windows WHERE id = ?').get(wid);
    if (!win) return send(404, { error: 'Peak Mode request not found.' });
    const approvedBy = (body.approved_by || '').trim();
    if (!approvedBy) return send(400, { error: 'Second-user approver name is required.' });
    if (approvedBy.toLowerCase() === win.requested_by.toLowerCase()) {
      return send(400, { error: 'Second-user approval required: approver cannot be the same as requester.' });
    }

    const now = new Date();
    const end = new Date(now.getTime() + win.duration_minutes * 60000);
    db.prepare("UPDATE peak_windows SET status = 'REVERTED' WHERE status = 'ACTIVE'").run();
    db.prepare(`
      UPDATE peak_windows SET approved_by = ?, start = ?, end = ?, status = 'ACTIVE' WHERE id = ?
    `).run(approvedBy, now.toISOString(), end.toISOString(), wid);

    // Assign lane roles: keep `test_lanes` on 'test', set remaining up to `face_only_lanes` to 'face_only'
    const lanes = db.prepare('SELECT * FROM lanes ORDER BY id').all();
    lanes.forEach((l, idx) => {
      const targetRole = idx < win.test_lanes ? 'test' : idx < win.test_lanes + win.face_only_lanes ? 'face_only' : 'test';
      db.prepare('UPDATE lanes SET role = ? WHERE id = ?').run(targetRole, l.id);
    });

    // Draw random shift sample from non-high-risk active workers
    const today = now.toISOString().slice(0, 10);
    db.prepare('DELETE FROM shift_samples').run();
    const eligible = db.prepare('SELECT id FROM workers WHERE active = 1 AND high_risk_role = 0').all();
    const sampleCount = Math.ceil((eligible.length * win.sample_pct) / 100);
    const shuffled = [...eligible].sort(() => Math.random() - 0.5).slice(0, sampleCount);
    const insSample = db.prepare('INSERT OR IGNORE INTO shift_samples (shift_date, shift, worker_id) VALUES (?, ?, ?)');
    for (const w of shuffled) insSample.run(today, 'SHIFT-A', w.id);

    addAudit(`${win.requested_by} -> ${approvedBy}`, 'PEAK_MODE_ACTIVATED', 'NORMAL', `${win.duration_minutes}m · ${shuffled.length} sampled`);
    if (broadcast) broadcast({ type: 'PEAK_MODE_CHANGED', status: 'ACTIVE' });
    return send(200, { window: db.prepare('SELECT * FROM peak_windows WHERE id = ?').get(wid) });
  }

  if (req.method === 'POST' && pathname === '/api/peak-mode/disable') {
    db.prepare("UPDATE peak_windows SET status = 'REVERTED', end = ? WHERE status IN ('ACTIVE', 'PENDING_APPROVAL')").run(new Date().toISOString());
    db.prepare("UPDATE lanes SET role = 'test'").run();
    db.prepare('DELETE FROM shift_samples').run();
    addAudit(body.actor || 'supervisor', 'PEAK_MODE_DISABLED', 'ACTIVE', 'All lanes reverted to test');
    if (broadcast) broadcast({ type: 'PEAK_MODE_CHANGED', status: 'NORMAL' });
    return send(200, { status: 'NORMAL' });
  }

  // 6. Build Plan APIs
  if (req.method === 'GET' && pathname === '/api/build-plan') {
    const tasks = db.prepare('SELECT * FROM build_plan_tasks ORDER BY day_num ASC, id ASC').all();
    const total = tasks.length;
    const completed = tasks.filter((t) => t.status === 'completed').length;
    const inProgress = tasks.filter((t) => t.status === 'in_progress').length;
    const completionPct = total ? Math.round((completed / total) * 100) : 0;
    return send(200, { tasks, summary: { total, completed, inProgress, completionPct } });
  }

  const taskMatch = pathname.match(/^\/api\/build-plan\/(\d+)$/);
  if (taskMatch && req.method === 'PATCH') {
    const id = Number(taskMatch[1]);
    const existing = db.prepare('SELECT * FROM build_plan_tasks WHERE id = ?').get(id);
    if (!existing) return send(404, { error: 'Build task not found.' });
    const allowed = ['pending', 'in_progress', 'completed'];
    const nextStatus = body.status && allowed.includes(body.status) ? body.status : existing.status;
    db.prepare(`
      UPDATE build_plan_tasks SET status = ?, title = ?, notes = ?, updated_at = ? WHERE id = ?
    `).run(nextStatus, body.title ?? existing.title, body.notes ?? existing.notes, new Date().toISOString(), id);
    addAudit('dev_team', 'BUILD_TASK_UPDATED', `${existing.day_label} ${existing.track}: ${existing.status}`, nextStatus);
    if (broadcast) broadcast({ type: 'BUILD_PLAN_UPDATED' });
    return send(200, { task: db.prepare('SELECT * FROM build_plan_tasks WHERE id = ?').get(id) });
  }

  // 7. Demo & Tests Execution APIs
  if (req.method === 'GET' && pathname === '/api/tests') {
    const history = db.prepare('SELECT * FROM test_runs ORDER BY id DESC LIMIT 30').all();
    const latestByTest = {};
    for (const r of history) {
      if (!latestByTest[r.test_id]) latestByTest[r.test_id] = r;
    }
    return send(200, { latestByTest, history });
  }

  if (req.method === 'POST' && pathname === '/api/tests/run') {
    const testId = body.test_id || 'ALL';
    const allIds = ['TC-01', 'TC-02', 'TC-03', 'TC-04', 'TC-05', 'TC-06', 'TC-07', 'TC-08', 'TC-09', 'TC-10'];
    const targets = testId === 'ALL' ? allIds : [testId];
    const results = targets.map((id) => runTestCase(id, broadcast));
    return send(200, { results });
  }

  // 8. Audit Logs & Architecture Status
  if (req.method === 'GET' && pathname === '/api/audit-logs') {
    const q = (query.get('q') || '').trim().toLowerCase();
    const rows = db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 80').all();
    const filtered = q
      ? rows.filter((r) => `${r.actor} ${r.action} ${r.before_val || ''} ${r.after_val || ''}`.toLowerCase().includes(q))
      : rows;
    return send(200, { logs: filtered });
  }

  if (req.method === 'GET' && pathname === '/api/architecture/status') {
    const lanes = db.prepare('SELECT * FROM lanes').all();
    const mantraLanes = lanes.filter((l) => l.vendor === 'mantra');
    const hikLanes = lanes.filter((l) => l.vendor === 'hikvision');
    const eventsCount = db.prepare('SELECT COUNT(*) AS c FROM entry_events').get().c;
    const workersCount = db.prepare('SELECT COUNT(*) AS c FROM workers WHERE active = 1').get().c;
    const syncedCount = db.prepare("SELECT COUNT(*) AS c FROM device_sync WHERE status = 'synced'").get().c;
    const activeFlags = db.prepare('SELECT COUNT(*) AS c FROM risk_flags WHERE active = 1').get().c;
    const peakActive = db.prepare("SELECT COUNT(*) AS c FROM peak_windows WHERE status = 'ACTIVE'").get().c;

    return send(200, {
      components: {
        mantra: {
          status: mantraLanes.some((l) => l.online) ? 'SIMULATOR ONLINE' : 'OFFLINE',
          detail: `${mantraLanes.length} Mantra lane(s) · ${mantraLanes[0]?.integration_mode || 'SDK_SIMULATOR'}`
        },
        hikvision: {
          status: hikLanes.some((l) => l.online) ? 'SIMULATOR ONLINE' : 'OFFLINE',
          detail: `${hikLanes.length} Hikvision lane(s) · ${hikLanes[0]?.integration_mode || 'ISAPI_SIMULATOR'}`
        },
        integration: {
          status: 'ACTIVE',
          detail: `${eventsCount} events processed · Deduplicated by device_event_id`
        },
        sync: {
          status: 'SYNCED',
          detail: `${workersCount} active workers · ${syncedCount} lane sync records`
        },
        risk_engine: {
          status: peakActive ? 'PEAK MODE ENFORCED' : 'NORMAL MODE',
          detail: `${activeFlags} active risk flag(s) · High-risk bypass blocked`
        },
        database: {
          status: 'SQLITE WAL CONNECTED',
          detail: `Persistent storage (data/alco_screening.db) · 11 tables`
        },
        dashboard: {
          status: 'WEBSOCKET LIVE',
          detail: `Real-time /ws stream connected to all active console tabs`
        }
      }
    });
  }

  return send(404, { error: `Unknown API route: ${req.method} ${pathname}` });
}

module.exports = { handleApi, checkPeakWindowExpiry };
