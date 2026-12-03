const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'data', 'alco_screening.db');
const MVP_JSON_PATH = path.join(__dirname, '..', 'data', 'mvp1_dataset.json');
const SAMPLE_JSON_PATH = path.join(__dirname, '..', 'data', 'sample_lane_events.json');

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS workers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      employee_code TEXT NOT NULL UNIQUE,
      contractor_firm TEXT NOT NULL,
      role TEXT NOT NULL,
      high_risk_role INTEGER NOT NULL DEFAULT 0,
      consent_given INTEGER NOT NULL DEFAULT 1,
      active INTEGER NOT NULL DEFAULT 1,
      face_enrolled INTEGER NOT NULL DEFAULT 1,
      face_quality REAL NOT NULL DEFAULT 0.94,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lanes (
      id TEXT PRIMARY KEY,
      gate TEXT NOT NULL,
      vendor TEXT NOT NULL,
      model TEXT NOT NULL,
      device_ip TEXT NOT NULL,
      integration_mode TEXT NOT NULL DEFAULT 'SIMULATOR',
      role TEXT NOT NULL DEFAULT 'test',
      online INTEGER NOT NULL DEFAULT 1,
      is_simulated INTEGER NOT NULL DEFAULT 1,
      relay_state TEXT NOT NULL DEFAULT 'AUTO',
      sensor_status TEXT NOT NULL DEFAULT 'READY',
      last_calibration TEXT NOT NULL,
      blow_count INTEGER NOT NULL DEFAULT 0,
      calibration_interval INTEGER,
      last_checked_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS device_sync (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      worker_id TEXT NOT NULL,
      lane_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'synced',
      last_error TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE(worker_id, lane_id)
    );

    CREATE TABLE IF NOT EXISTS risk_flags (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      worker_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      set_by TEXT NOT NULL,
      valid_until TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS shift_samples (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      shift_date TEXT NOT NULL,
      shift TEXT NOT NULL,
      worker_id TEXT NOT NULL,
      UNIQUE(shift_date, shift, worker_id)
    );

    CREATE TABLE IF NOT EXISTS entry_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lane_id TEXT NOT NULL,
      vendor TEXT NOT NULL,
      device_event_id TEXT NOT NULL,
      time TEXT NOT NULL,
      person_id TEXT NOT NULL,
      worker_name TEXT NOT NULL,
      face_match INTEGER NOT NULL,
      liveness_ok INTEGER NOT NULL DEFAULT 1,
      alcohol_tested INTEGER NOT NULL,
      alcohol_value REAL,
      alcohol_unit TEXT DEFAULT 'mg/L',
      device_decision TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'test',
      risk_reason TEXT NOT NULL DEFAULT 'none',
      is_simulated INTEGER NOT NULL DEFAULT 1,
      snapshot_ref TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(lane_id, device_event_id)
    );

    CREATE TABLE IF NOT EXISTS confirmations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      device_event_id TEXT NOT NULL,
      worker_id TEXT NOT NULL,
      worker_name TEXT NOT NULL,
      lane_id TEXT NOT NULL,
      screening_value REAL NOT NULL,
      evidential_result TEXT,
      evidential_value REAL,
      officer TEXT,
      notes TEXT,
      clms_case_id TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING',
      closed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS peak_windows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      requested_by TEXT NOT NULL,
      approved_by TEXT,
      test_lanes INTEGER NOT NULL DEFAULT 4,
      face_only_lanes INTEGER NOT NULL DEFAULT 4,
      duration_minutes INTEGER NOT NULL DEFAULT 30,
      sample_pct INTEGER NOT NULL DEFAULT 25,
      start TEXT NOT NULL,
      end TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL'
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      before_val TEXT,
      after_val TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS build_plan_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      day_num INTEGER NOT NULL,
      day_label TEXT NOT NULL,
      track TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      notes TEXT DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS test_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      test_id TEXT NOT NULL,
      test_name TEXT NOT NULL,
      status TEXT NOT NULL,
      result_detail TEXT NOT NULL,
      is_simulated INTEGER NOT NULL DEFAULT 1,
      executed_at TEXT NOT NULL
    );
  `);
}

function seedIfEmpty() {
  const now = new Date().toISOString();
  const sampleData = JSON.parse(fs.readFileSync(SAMPLE_JSON_PATH, 'utf8'));
  const mvpData = JSON.parse(fs.readFileSync(MVP_JSON_PATH, 'utf8'));

  const laneCount = db.prepare('SELECT COUNT(*) AS c FROM lanes').get().c;
  if (laneCount === 0) {
    const insertLane = db.prepare(`
      INSERT INTO lanes (id, gate, vendor, model, device_ip, integration_mode, role, online, is_simulated, relay_state, sensor_status, last_calibration, blow_count, calibration_interval, last_checked_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const l of sampleData.lanes) {
      insertLane.run(
        l.id,
        l.gate,
        l.vendor,
        l.model,
        l.device_ip,
        l.vendor === 'hikvision' ? 'ISAPI_SIMULATOR' : 'SDK_SIMULATOR',
        l.role || 'test',
        1,
        1,
        'AUTO',
        'READY',
        l.last_calibration,
        l.blow_count || 0,
        l.calibration_limit || null,
        now
      );
    }
  }

  const workerCount = db.prepare('SELECT COUNT(*) AS c FROM workers').get().c;
  if (workerCount === 0) {
    const extraWorkers = [
      ...sampleData.workers,
      {
        id: 'E-20905',
        name: 'Anil Pradhan',
        employee_code: 'EMP-20905',
        contractor_firm: 'Plant Operations',
        role: 'Control Room Operator',
        high_risk_role: false,
        consent_given: true,
        active: true
      },
      {
        id: 'C-11042',
        name: 'Manoj Behera',
        employee_code: 'CON-11042',
        contractor_firm: 'Utkal Heavy Rigging',
        role: 'Hot Metal Crane Driver',
        high_risk_role: true,
        consent_given: true,
        active: true
      }
    ];

    const insertWorker = db.prepare(`
      INSERT INTO workers (id, name, employee_code, contractor_firm, role, high_risk_role, consent_given, active, face_enrolled, face_quality, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 0.95, ?)
    `);
    const insertSync = db.prepare(`
      INSERT OR IGNORE INTO device_sync (worker_id, lane_id, status, last_error, updated_at)
      VALUES (?, ?, 'synced', NULL, ?)
    `);
    const lanes = db.prepare('SELECT id FROM lanes').all();

    for (const w of extraWorkers) {
      insertWorker.run(
        w.id,
        w.name,
        w.employee_code,
        w.contractor_firm,
        w.role,
        w.high_risk_role ? 1 : 0,
        w.consent_given ? 1 : 0,
        w.active ? 1 : 0,
        now
      );
      for (const l of lanes) {
        insertSync.run(w.id, l.id, now);
      }
    }

    // Seed one active risk flag matching the demo script ("flagged workers")
    db.prepare(`
      INSERT INTO risk_flags (worker_id, reason, set_by, valid_until, active, created_at)
      VALUES ('C-109881', 'baseline positive', 'safety_officer', '2026-12-31T23:59:59Z', 1, ?)
    `).run(now);
  }

  const eventCount = db.prepare('SELECT COUNT(*) AS c FROM entry_events').get().c;
  if (eventCount === 0) {
    const insertEvt = db.prepare(`
      INSERT INTO entry_events (lane_id, vendor, device_event_id, time, person_id, worker_name, face_match, liveness_ok, alcohol_tested, alcohol_value, alcohol_unit, device_decision, mode, risk_reason, is_simulated, snapshot_ref, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);
    const insertConf = db.prepare(`
      INSERT INTO confirmations (event_id, device_event_id, worker_id, worker_name, lane_id, screening_value, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?)
    `);

    for (const e of sampleData.entry_events) {
      const w = db.prepare('SELECT name FROM workers WHERE id = ?').get(e.person_id);
      const wName = w ? w.name : 'Unknown Worker';
      const info = insertEvt.run(
        e.lane_id,
        e.vendor,
        e.device_event_id,
        e.time,
        e.person_id,
        wName,
        e.face_match ? 1 : 0,
        e.alcohol_tested ? 1 : 0,
        e.alcohol_value,
        e.alcohol_unit || 'mg/L',
        e.device_decision,
        e.mode || 'test',
        e.risk_reason || 'none',
        e.snapshot_ref,
        now
      );
      if (e.device_decision === 'HOLD') {
        insertConf.run(
          Number(info.lastInsertRowid),
          e.device_event_id,
          e.person_id,
          wName,
          e.lane_id,
          e.alcohol_value || 0,
          now
        );
      }
    }
  }

  const taskCount = db.prepare('SELECT COUNT(*) AS c FROM build_plan_tasks').get().c;
  if (taskCount === 0) {
    // Expand the 10-day guide schedule into explicit Day 0..10 items per track
    const dayBlocks = [
      { day_num: 0, day_label: 'Day 0 (Now)', rowIdx: 0 },
      { day_num: 1, day_label: 'Day 1', rowIdx: 1 },
      { day_num: 2, day_label: 'Day 2', rowIdx: 1 },
      { day_num: 3, day_label: 'Day 3', rowIdx: 2 },
      { day_num: 4, day_label: 'Day 4', rowIdx: 2 },
      { day_num: 5, day_label: 'Day 5', rowIdx: 3 },
      { day_num: 6, day_label: 'Day 6', rowIdx: 3 },
      { day_num: 7, day_label: 'Day 7', rowIdx: 4 },
      { day_num: 8, day_label: 'Day 8', rowIdx: 5 },
      { day_num: 9, day_label: 'Day 9', rowIdx: 6 },
      { day_num: 10, day_label: 'Day 10', rowIdx: 7 }
    ];
    const insertTask = db.prepare(`
      INSERT INTO build_plan_tasks (day_num, day_label, track, title, status, notes, updated_at)
      VALUES (?, ?, ?, ?, ?, '', ?)
    `);

    for (const d of dayBlocks) {
      const row = mvpData.build_plan[d.rowIdx];
      const tracks = [
        ['Vendor', row.vendor_and_purchasing],
        ['Dev A', row.dev_a],
        ['Dev B', row.dev_b],
        ['Dev C', row.dev_c]
      ];
      for (const [track, title] of tracks) {
        if (!title || title === '—') continue;
        const initStatus = d.day_num === 0 ? 'completed' : d.day_num <= 2 ? 'in_progress' : 'pending';
        insertTask.run(d.day_num, d.day_label, track, title, initStatus, now);
      }
    }
  }

  const auditCount = db.prepare('SELECT COUNT(*) AS c FROM audit_log').get().c;
  if (auditCount === 0) {
    db.prepare(`
      INSERT INTO audit_log (actor, action, before_val, after_val, created_at)
      VALUES ('system', 'DATABASE_INITIALIZED', NULL, 'Seeded simulator lanes, workers, events & 10-day plan', ?)
    `).run(now);
  }
}

initSchema();
seedIfEmpty();

module.exports = { db, DB_PATH };
