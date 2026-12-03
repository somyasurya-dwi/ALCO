import { EXCEL_ENTRY_EVENTS } from '@/data/excelEntryEvents';
import type {
  AlertItem,
  AppSettings,
  AuditLogEntry,
  ConfirmationCase,
  Department,
  DeviceDecision,
  DeviceSyncRecord,
  EntryEvent,
  FaceImage,
  Lane,
  PeakWindow,
  RiskFlag,
  RosterEntry,
  ShiftCode,
  ShiftSample,
  Worker
} from '@/types/screening';

export const DEFAULT_DATE = '2026-12-03';
export const NEXT_DATE = '2026-12-04';

const FIRST_NAMES = [
  'Subrat', 'Biswajit', 'Santosh', 'Prakash', 'Bibhuti', 'Manoj', 'Sushanta', 'Chittaranjan',
  'Rakesh', 'Ashok', 'Deepak', 'Pritam', 'Bikash', 'Debasis', 'Gautam', 'Sanjay',
  'Ramesh', 'Suresh', 'Rajesh', 'Bikram', 'Anil', 'Tapan', 'Niharika', 'Swagatika',
  'Lopamudra', 'Sasmita', 'Priyanka', 'Dillip', 'Niranjan', 'Pradip', 'Hemanta', 'Sitakanta'
];

const LAST_NAMES = [
  'Mohanty', 'Nayak', 'Behera', 'Panda', 'Sahoo', 'Das', 'Rout', 'Swain',
  'Patra', 'Jena', 'Biswal', 'Parida', 'Tripathy', 'Mishra', 'Barik', 'Samal',
  'Pradhan', 'Mohapatra', 'Kar', 'Sahu', 'Mallick', 'Bhoi', 'Majhi', 'Sethi'
];

const DEPARTMENTS: Department[] = [
  'Blast Furnace',
  'Steel Melt Shop',
  'Hot Strip Mill',
  'Coke Oven',
  'Sinter Plant',
  'Raw Material Handling',
  'Central Maintenance',
  'Logistics & Rail',
  'Captive Power Plant',
  'Admin & HR'
];

const CONTRACTOR_FIRMS = [
  'Kalinga Industrial Erectors',
  'Utkal Heavy Logistics',
  'Mahanadi Refractory Works',
  'Konark Fabrication Pvt Ltd',
  'Paradip Rigging & Infra',
  'Dhauli Mechanical Services'
];

const STANDARD_ROLES = [
  'Shift Technician',
  'Mill Operator',
  'Fitter Grade-II',
  'Conveyor Attendant',
  'Material Handler',
  'Electrician',
  'Welder',
  'Safety Marshall',
  'Yard Clerk',
  'Store Assistant'
];

const HIGH_RISK_ROLES = [
  'Hot Metal Crane Operator',
  'Gas Safety Technician',
  'Loco Pilot',
  'Confined Space Rigger',
  'Ladle Car Operator',
  'High-Voltage Switchgear Tech'
];

function createPrng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatIst(dateStr: string, totalMinutesFromMidnight: number, sec: number): string {
  let dStr = dateStr;
  let mins = totalMinutesFromMidnight;
  if (mins >= 1440) {
    mins -= 1440;
    dStr = NEXT_DATE;
  }
  const hh = Math.floor(mins / 60);
  const mm = mins % 60;
  return `${dStr} ${pad2(hh)}:${pad2(mm)}:${pad2(sec)}`;
}

export interface SeedDatabase {
  workers: Worker[];
  lanes: Lane[];
  entry_events: EntryEvent[];
  risk_flags: RiskFlag[];
  shift_samples: ShiftSample[];
  confirmations: ConfirmationCase[];
  peak_windows: PeakWindow[];
  face_images: FaceImage[];
  device_sync: DeviceSyncRecord[];
  audit_log: AuditLogEntry[];
  roster: RosterEntry[];
  settings: AppSettings;
  alerts: AlertItem[];
}

export function generateSeedData(): SeedDatabase {
  const rand = createPrng(20261203);

  const settings: AppSettings = {
    policy_threshold_mg_per_L: 0.05,
    retest_wait_minutes: 15,
    amber_wait_minutes: 20,
    peak_sample_pct: 25,
    calibration_warn_pct: 90,
    dpdp_retention_days: 90
  };

  // 1. Lanes: 8 entry lanes (odd = Mantra, even = Hikvision) + 2 confirmation lanes
  const lanes: Lane[] = [];
  for (let i = 1; i <= 8; i++) {
    const isOdd = i % 2 === 1;
    const id = `GATE1-L0${i}`;
    // Demo Scenario 1: GATE1-L07 configured at 0.080 mg/L instead of 0.050
    // Demo Scenario 7: GATE1-L03 at 91% calibration interval (~18,200 / 20,000 after today's blows)
    const blowsBeforeToday =
      id === 'GATE1-L03' ? 17520 : Math.floor(2200 + rand() * 8800);
    lanes.push({
      lane_id: id,
      vendor: isOdd ? 'Mantra IPAS-AI' : 'Hikvision DS-K1T673 + DS-KAB673-A',
      model: isOdd ? 'IPAS-AI' : 'MinMoe DS-K1T673 + DS-KAB673-A',
      lane_type: 'entry',
      device_ip: `10.14.1.${100 + i}`,
      role_normal: 'test',
      role_peak: i <= 4 ? 'test' : 'face_only',
      current_role: 'test',
      last_calibration: id === 'GATE1-L03' ? '2026-10-08' : '2026-11-18',
      blows_before_today: blowsBeforeToday,
      calibration_interval: 20000,
      device_threshold_mg_per_L: id === 'GATE1-L07' ? 0.08 : 0.05,
      online: true,
      sensor_ready: true,
      manual_override_state: 'AUTO'
    });
  }

  for (let c = 1; c <= 2; c++) {
    lanes.push({
      lane_id: `CONF-0${c}`,
      vendor: 'Dräger Evidential 7510',
      model: 'Evidential Breathalyser 7510',
      lane_type: 'confirmation',
      device_ip: `10.14.1.${200 + c}`,
      role_normal: 'confirmation',
      role_peak: 'confirmation',
      current_role: 'confirmation',
      last_calibration: '2026-11-25',
      blows_before_today: 180 + c * 40,
      calibration_interval: 5000,
      device_threshold_mg_per_L: 0.05,
      online: true,
      sensor_ready: true,
      manual_override_state: 'AUTO'
    });
  }

  // 2. Workers: 6,000 (2,000 per shift A, B, C; 60% contractors)
  const workers: Worker[] = [];
  const shifts: ShiftCode[] = ['A', 'B', 'C'];
  let empCounter = 10001;
  let conCounter = 100001;

  for (const shift of shifts) {
    for (let i = 0; i < 2000; i++) {
      const isContractor = i < 1200; // 60% contractors
      const worker_type = isContractor ? 'Contractor' : 'Employee';
      const worker_id = isContractor ? `C-${conCounter}` : `E-${empCounter}`;
      const code = isContractor ? `CON-${conCounter}` : `EMP-${empCounter}`;
      if (isContractor) conCounter++;
      else empCounter++;

      const fn = FIRST_NAMES[Math.floor(rand() * FIRST_NAMES.length)];
      const ln = LAST_NAMES[Math.floor(rand() * LAST_NAMES.length)];
      const dept = DEPARTMENTS[Math.floor(rand() * DEPARTMENTS.length)];
      const isHighRisk = rand() < 0.125;
      const role = isHighRisk
        ? HIGH_RISK_ROLES[Math.floor(rand() * HIGH_RISK_ROLES.length)]
        : STANDARD_ROLES[Math.floor(rand() * STANDARD_ROLES.length)];
      const contractor_firm = isContractor
        ? CONTRACTOR_FIRMS[Math.floor(rand() * CONTRACTOR_FIRMS.length)]
        : 'Steel Plant Direct';

      // ~3% incomplete enrolment/consent for "Enrolment incomplete" quick filter
      const incompleteRoll = rand();
      const consent_given = incompleteRoll > 0.015;
      const enrolled_on_devices = incompleteRoll > 0.03;

      workers.push({
        worker_id,
        name: `${fn} ${ln}`,
        worker_type,
        employee_or_contractor_code: code,
        contractor_firm,
        department: dept,
        role,
        high_risk_role: isHighRisk ? 'Y' : 'N',
        shift,
        consent_given,
        enrolled_on_devices,
        active: true,
        blocked_for_shift: null
      });
    }
  }

  // 3. Risk Flags (~135 flags)
  const flagReasons: Array<'Baseline positive' | 'Incident' | 'Manual'> = [
    'Baseline positive',
    'Incident',
    'Manual'
  ];
  const risk_flags: RiskFlag[] = [];
  const flaggedWorkerSet = new Set<string>();
  for (let i = 0; i < 135; i++) {
    const idx = Math.floor(rand() * workers.length);
    const w = workers[idx];
    if (flaggedWorkerSet.has(w.worker_id)) continue;
    flaggedWorkerSet.add(w.worker_id);
    const expired = i >= 120; // 120 active, 15 historical expired
    risk_flags.push({
      flag_id: `RF-${String(risk_flags.length + 1).padStart(4, '0')}`,
      worker_id: w.worker_id,
      reason: flagReasons[i % 3],
      set_by: i % 2 === 0 ? 'Safety Officer (R. Kulkarni)' : 'Gate Supervisor (P. Das)',
      set_at: '2026-11-28 08:15:00',
      valid_until: expired ? '2026-12-01 23:59:59' : '2026-12-31 23:59:59'
    });
  }
  const activeFlaggedIds = new Set(
    risk_flags.filter((f) => f.valid_until >= '2026-12-03 00:00:00').map((f) => f.worker_id)
  );

  // 4. Shift Samples (25% random sample of non-flagged, non-high-risk workers per shift)
  const shift_samples: ShiftSample[] = [];
  const sampledByShift: Record<ShiftCode, Set<string>> = {
    A: new Set(),
    B: new Set(),
    C: new Set()
  };
  for (const w of workers) {
    if (w.high_risk_role === 'Y' || activeFlaggedIds.has(w.worker_id)) continue;
    if (rand() < 0.25) {
      sampledByShift[w.shift].add(w.worker_id);
      shift_samples.push({
        sample_id: `SMP-${w.shift}-${shift_samples.length + 1}`,
        shift_date: DEFAULT_DATE,
        shift: w.shift,
        worker_id: w.worker_id
      });
    }
  }

  // 5. Face Images & Device Sync records (for incomplete workers + sample synced records)
  const face_images: FaceImage[] = [];
  const device_sync: DeviceSyncRecord[] = [];
  for (let i = 0; i < workers.length; i++) {
    const w = workers[i];
    if (i < 320 || !w.enrolled_on_devices) {
      face_images.push({
        image_id: `IMG-${w.worker_id}`,
        worker_id: w.worker_id,
        image_ref: `s3://faces/${w.worker_id}.jpg`,
        quality_score: w.enrolled_on_devices ? Number((0.86 + rand() * 0.13).toFixed(2)) : Number((0.52 + rand() * 0.2).toFixed(2)),
        captured_at: '2026-11-20 10:15:00'
      });
    }
    if (!w.enrolled_on_devices) {
      const failLane = `GATE1-L0${1 + Math.floor(rand() * 8)}`;
      device_sync.push({
        sync_id: `SYNC-${w.worker_id}-${failLane}`,
        worker_id: w.worker_id,
        lane_id: failLane,
        status: rand() < 0.6 ? 'failed' : 'pending',
        last_error: rand() < 0.6 ? 'Face quality score below 0.75 threshold' : 'Queued for terminal push',
        updated_at: '2026-12-03 05:10:00'
      });
    }
  }

  // 6. Peak Windows: Shift A completed 05:45-06:05 (L05-L08 face_only); Shift B rejected
  const peak_windows: PeakWindow[] = [
    {
      peak_id: 'PEAK-A-01',
      requested_by: 'Gate Supervisor (P. Das)',
      requested_at: '2026-12-03 05:41:00',
      approved_by: 'Security Head (Col. S. Mishra)',
      decided_at: '2026-12-03 05:43:12',
      lanes: ['GATE1-L05', 'GATE1-L06', 'GATE1-L07', 'GATE1-L08'],
      start: '2026-12-03 05:45:00',
      end: '2026-12-03 06:05:00',
      duration_min: 20,
      reason: 'Heavy 05:45 shift-change arrival bunching at Gate 1',
      status: 'COMPLETED',
      refusals_redirected: 50
    },
    {
      peak_id: 'PEAK-B-01',
      requested_by: 'Gate Supervisor (N. Rout)',
      requested_at: '2026-12-03 13:34:00',
      approved_by: 'Security Head (Col. S. Mishra)',
      decided_at: '2026-12-03 13:36:05',
      lanes: ['GATE1-L05', 'GATE1-L06', 'GATE1-L07', 'GATE1-L08'],
      start: '2026-12-03 13:38:00',
      end: '2026-12-03 13:58:00',
      duration_min: 20,
      reason: 'Requested during GATE1-L05 reboot recovery; rejected to keep full testing',
      status: 'REJECTED',
      refusals_redirected: 0
    }
  ];

  // 7. Entry Events (~1,900 per shift across A, B, C)
  const entry_events: EntryEvent[] = [];
  const confirmations: ConfirmationCase[] = [];
  let evtSeq = 10001;
  let devEvtSeq = 80001;
  let confSeq = 1;

  const shiftStartMinutes: Record<ShiftCode, number> = {
    A: 360,  // 06:00
    B: 840,  // 14:00
    C: 1320  // 22:00
  };

  function makeEvent(params: Partial<EntryEvent> & { lane_id: string; shift: ShiftCode; time: string; person_id: string }): EntryEvent {
    const lane = lanes.find((l) => l.lane_id === params.lane_id)!;
    const isMantra = lane.vendor.startsWith('Mantra');
    const alcoholVal = params.alcohol_value !== undefined ? params.alcohol_value : null;
    const rawVal =
      alcoholVal !== null
        ? isMantra
          ? Number((alcoholVal * 0.21).toFixed(4))
          : Number(alcoholVal.toFixed(3))
        : null;
    const eid = `EVT-${evtSeq++}`;
    const deid = `${isMantra ? 'M' : 'H'}-${devEvtSeq++}`;

    return {
      event_id: eid,
      lane_id: lane.lane_id,
      vendor: lane.vendor,
      device_event_id: deid,
      time: params.time,
      shift_date: DEFAULT_DATE,
      shift: params.shift,
      person_id: params.person_id,
      face_match: params.face_match ?? true,
      alcohol_tested: params.alcohol_tested ?? true,
      alcohol_value: alcoholVal,
      alcohol_unit: 'mg/L',
      device_decision: params.device_decision ?? 'PASS',
      mode: params.mode ?? 'normal',
      lane_role: params.lane_role ?? 'test',
      risk_reason: params.risk_reason ?? 'none',
      processing_s: params.processing_s ?? Number((4.5 + rand() * 2.7).toFixed(1)),
      latency_to_dashboard_s: params.latency_to_dashboard_s ?? Number((0.3 + rand() * 1.6).toFixed(2)),
      snapshot_ref: `s3://lanes/${lane.lane_id}/${deid}.jpg`,
      face_match_score: params.face_match_score ?? Number((0.88 + rand() * 0.11).toFixed(3)),
      liveness_passed: params.liveness_passed ?? true,
      blow_detected: params.blow_detected ?? (params.alcohol_tested ?? true),
      blow_duration_s: params.blow_duration_s ?? ((params.alcohol_tested ?? true) ? Number((0.8 + rand() * 0.7).toFixed(2)) : 0),
      sample_status: params.sample_status ?? ((params.alcohol_tested ?? true) ? 'VALID' : 'NOT_TESTED'),
      raw_value: rawVal,
      raw_unit: alcoholVal !== null ? (isMantra ? '%BAC' : 'mg/L') : 'N/A',
      device_threshold_mg_per_L: lane.device_threshold_mg_per_L,
      sensor_ready: params.sensor_ready ?? true,
      sensor_temp_c: Number((31.5 + rand() * 4.5).toFixed(1)),
      ambient_temp_c: Number((26.0 + rand() * 6.0).toFixed(1)),
      retest_of_event_id: params.retest_of_event_id ?? null
    };
  }

  for (const shift of shifts) {
    const shiftWorkers = workers.filter((w) => w.shift === shift && w.enrolled_on_devices).slice(0, 1875);
    const baseMin = shiftStartMinutes[shift];

    let peakRefusalsAdded = 0;
    let weakBlowAdded = 0;

    for (let i = 0; i < shiftWorkers.length; i++) {
      const w = shiftWorkers[i];
      // Bunch arrival in 30-min window before shift start (-30 to +8 min)
      const offsetMin = Math.floor((rand() * 0.75 + rand() * 0.25) * 38) - 30;
      const absMin = baseMin + offsetMin;
      const sec = Math.floor(rand() * 60);
      const timeStr = formatIst(DEFAULT_DATE, absMin, sec);

      const isFlagged = activeFlaggedIds.has(w.worker_id);
      const isHighRisk = w.high_risk_role === 'Y';
      const isSampled = sampledByShift[shift].has(w.worker_id);
      const riskReason: EntryEvent['risk_reason'] = isFlagged
        ? 'flagged'
        : isHighRisk
          ? 'high_risk_role'
          : isSampled
            ? 'random_sample'
            : 'none';

      // Check Shift A Peak Window (05:45 = 345 to 06:05 = 365)
      const inShiftAPeak = shift === 'A' && absMin >= 345 && absMin <= 365;
      const laneIdx = 1 + Math.floor(rand() * 8);
      let laneId = `GATE1-L0${laneIdx}`;

      if (inShiftAPeak && laneIdx >= 5 && (isFlagged || isHighRisk || isSampled) && peakRefusalsAdded < 50) {
        // Demo Scenario 5: ~50 REFUSED_SEND_TO_TEST_LANE events on L05-L08 during Shift A Peak Mode
        peakRefusalsAdded++;
        const refuseEvt = makeEvent({
          lane_id: laneId,
          shift,
          time: timeStr,
          person_id: w.worker_id,
          alcohol_tested: false,
          alcohol_value: null,
          device_decision: 'REFUSED_SEND_TO_TEST_LANE',
          mode: 'peak',
          lane_role: 'face_only',
          risk_reason: riskReason,
          processing_s: Number((1.4 + rand() * 1.1).toFixed(1)),
          blow_detected: false,
          sample_status: 'NOT_TESTED'
        });
        entry_events.push(refuseEvt);

        // Redirected to a test lane (L01-L04) ~45s later
        laneId = `GATE1-L0${1 + Math.floor(rand() * 4)}`;
      }

      const isFaceOnlyPass = inShiftAPeak && Number(laneId.slice(-1)) >= 5 && riskReason === 'none';

      // Weak-blow retry (~1.5% of tested events)
      if (!isFaceOnlyPass && rand() < 0.015 && weakBlowAdded < 30) {
        weakBlowAdded++;
        const weakEvt = makeEvent({
          lane_id: laneId,
          shift,
          time: timeStr,
          person_id: w.worker_id,
          alcohol_tested: true,
          alcohol_value: null,
          device_decision: 'RETRY_WEAK_BLOW',
          mode: inShiftAPeak ? 'peak' : 'normal',
          lane_role: 'test',
          risk_reason: riskReason,
          blow_detected: false,
          blow_duration_s: 0.3,
          sample_status: 'WEAK_BLOW'
        });
        entry_events.push(weakEvt);

        const followTime = formatIst(DEFAULT_DATE, absMin, Math.min(59, sec + 9));
        const followEvt = makeEvent({
          lane_id: laneId,
          shift,
          time: followTime,
          person_id: w.worker_id,
          alcohol_tested: true,
          alcohol_value: 0.0,
          device_decision: 'PASS',
          mode: inShiftAPeak ? 'peak' : 'normal',
          lane_role: 'test',
          risk_reason: riskReason,
          retest_of_event_id: weakEvt.event_id
        });
        entry_events.push(followEvt);
        continue;
      }

      // Demo Scenario 6: ~0.4% HOLDs (~3% for flagged workers)
      const holdProb = isFlagged ? 0.03 : 0.004;
      const isHold = !isFaceOnlyPass && rand() < holdProb;
      const alcVal = isFaceOnlyPass
        ? null
        : isHold
          ? Number((0.058 + rand() * 0.095).toFixed(3))
          : Number((rand() * 0.008).toFixed(3));

      const evt = makeEvent({
        lane_id: laneId,
        shift,
        time: timeStr,
        person_id: w.worker_id,
        alcohol_tested: !isFaceOnlyPass,
        alcohol_value: alcVal,
        device_decision: isHold ? 'HOLD' : 'PASS',
        mode: inShiftAPeak ? 'peak' : 'normal',
        lane_role: isFaceOnlyPass ? 'face_only' : 'test',
        risk_reason: riskReason,
        processing_s: isFaceOnlyPass
          ? Number((1.4 + rand() * 1.2).toFixed(1))
          : Number((4.5 + rand() * 2.7).toFixed(1))
      });
      entry_events.push(evt);

      if (isHold && alcVal !== null) {
        const confRoll = rand();
        const isConfirmed = confRoll < 0.6;
        const isOpenOrWaiting = shift === 'B' && confirmations.length % 4 === 0;
        const outcome: ConfirmationCase['outcome'] = isOpenOrWaiting
          ? 'OPEN'
          : isConfirmed
            ? 'CONFIRMED_POSITIVE'
            : 'CLEARED';
        const confId = `CONF-${String(confSeq++).padStart(4, '0')}`;
        const evidential = Number((alcVal * (isConfirmed ? 1.02 : 0.15)).toFixed(3));
        const retest = isConfirmed ? Number((alcVal * 0.96).toFixed(3)) : 0.0;

        if (isConfirmed && shift === 'B') {
          w.blocked_for_shift = shift;
        }

        confirmations.push({
          confirmation_id: confId,
          event_id: evt.event_id,
          worker_id: w.worker_id,
          confirmation_lane: confSeq % 2 === 0 ? 'CONF-01' : 'CONF-02',
          screening_value: alcVal,
          evidential_result: outcome === 'OPEN' ? null : evidential,
          retest_result: outcome === 'OPEN' ? null : retest,
          outcome,
          officer: confSeq % 2 === 0 ? 'Safety Officer (R. Kulkarni)' : 'Safety Officer (M. Naik)',
          notes:
            outcome === 'CONFIRMED_POSITIVE'
              ? 'Evidential & 15-min retest positive; worker barred for shift.'
              : outcome === 'CLEARED'
                ? 'Cleared on 15-min retest (mouthwash / cough syrup residue).'
                : 'Awaiting evidential breathalyser check at Confirmation Lane.',
          clms_case_id: outcome === 'CONFIRMED_POSITIVE' ? `CLMS-2026-${100 + confSeq}` : null,
          closed_at: outcome === 'OPEN' ? null : formatIst(DEFAULT_DATE, absMin + 22, 10),
          created_at: timeStr,
          retest_started_at: outcome === 'OPEN' ? null : formatIst(DEFAULT_DATE, absMin + 5, 0),
          clear_reason: outcome === 'CLEARED' ? 'Mouthwash / Cough Syrup' : undefined
        });
      }
    }

    // Add 3 Shift C midnight-crossing events (e.g. 00:15, 02:00 on NEXT_DATE belonging to Shift C of DEFAULT_DATE)
    if (shift === 'C') {
      const midnightWorkers = shiftWorkers.slice(0, 3);
      ['00:15:12', '02:00:08', '04:12:45'].forEach((t, idx) => {
        entry_events.push(
          makeEvent({
            lane_id: `GATE1-L0${idx + 1}`,
            shift: 'C',
            time: `${NEXT_DATE} ${t}`,
            person_id: midnightWorkers[idx].worker_id,
            alcohol_tested: true,
            alcohol_value: 0.0,
            device_decision: 'PASS'
          })
        );
      });
    }
  }

  // Inject Demo Scenario 1: Two policy-breach PASS events (0.062 & 0.071) on GATE1-L07 (threshold 0.080)
  const breachWorkers = workers.filter((w) => w.shift === 'A' && w.enrolled_on_devices).slice(10, 12);
  [0.062, 0.071].forEach((val, idx) => {
    entry_events.push(
      makeEvent({
        lane_id: 'GATE1-L07',
        shift: 'A',
        time: `${DEFAULT_DATE} 05:5${idx + 2}:14`,
        person_id: breachWorkers[idx].worker_id,
        alcohol_tested: true,
        alcohol_value: val,
        device_decision: 'PASS',
        risk_reason: 'none'
      })
    );
  });

  // Inject Demo Scenario 2: GATE1-L05 reboot at 13:30 (5 RETRY_SENSOR_NOT_READY events over ~6 min)
  const l05RebootWorkers = workers.filter((w) => w.shift === 'B' && w.enrolled_on_devices).slice(0, 5);
  ['13:30:10', '13:31:24', '13:32:50', '13:34:15', '13:35:48'].forEach((t, idx) => {
    entry_events.push(
      makeEvent({
        lane_id: 'GATE1-L05',
        shift: 'B',
        time: `${DEFAULT_DATE} ${t}`,
        person_id: l05RebootWorkers[idx].worker_id,
        alcohol_tested: false,
        alcohol_value: null,
        device_decision: 'RETRY_SENSOR_NOT_READY',
        sensor_ready: false,
        blow_detected: false,
        sample_status: 'NOT_TESTED'
      })
    );
  });

  // Inject Demo Scenario 3: Three photo-spoof attempts (face matched, liveness failed, entry refused)
  const spoofWorkers = workers.filter((w) => w.shift === 'B' && w.enrolled_on_devices).slice(20, 23);
  ['13:41:05', '13:46:19', '13:52:40'].forEach((t, idx) => {
    entry_events.push(
      makeEvent({
        lane_id: `GATE1-L0${idx + 2}`,
        shift: 'B',
        time: `${DEFAULT_DATE} ${t}`,
        person_id: spoofWorkers[idx].worker_id,
        face_match: true,
        liveness_passed: false,
        alcohol_tested: false,
        alcohol_value: null,
        device_decision: 'REFUSED_LIVENESS',
        blow_detected: false,
        sample_status: 'NOT_TESTED'
      })
    );
  });

  // Add a few REFUSED_UNKNOWN_FACE events for alert visibility
  ['05:49:11', '13:44:29'].forEach((t, idx) => {
    entry_events.push(
      makeEvent({
        lane_id: `GATE1-L0${idx + 1}`,
        shift: idx === 0 ? 'A' : 'B',
        time: `${DEFAULT_DATE} ${t}`,
        person_id: 'UNKNOWN',
        face_match: false,
        liveness_passed: true,
        face_match_score: 0.34,
        alcohol_tested: false,
        alcohol_value: null,
        device_decision: 'REFUSED_UNKNOWN_FACE',
        blow_detected: false,
        sample_status: 'NOT_TESTED'
      })
    );
  });

  // Include sample Entry_Events from the Excel sheet (10-Dec-2026, Shift A)
  entry_events.push(...EXCEL_ENTRY_EVENTS);

  // Sort events newest first for fast UI rendering
  entry_events.sort((a, b) => b.time.localeCompare(a.time));

  // Ensure at least one Confirmation case is > 20 min waiting (amber indicator)
  if (confirmations.length > 0) {
    confirmations[0].outcome = 'OPEN';
    confirmations[0].evidential_result = null;
    confirmations[0].retest_result = null;
    confirmations[0].closed_at = null;
    confirmations[0].created_at = `${DEFAULT_DATE} 13:32:00`; // > 20m relative to 14:00
    confirmations[0].notes = 'Waiting > 20 min at CONF-01 — Escalated (Amber SLA)';
  }

  // Roster
  const roster: RosterEntry[] = [
    { shift_date: DEFAULT_DATE, shift: 'A', gate_id: 'Gate 1', rostered_count: 2000 },
    { shift_date: DEFAULT_DATE, shift: 'B', gate_id: 'Gate 1', rostered_count: 2000 },
    { shift_date: DEFAULT_DATE, shift: 'C', gate_id: 'Gate 1', rostered_count: 2000 },
    { shift_date: '2026-12-10', shift: 'A', gate_id: 'Gate 1', rostered_count: 2000 }
  ];

  // Audit Log
  const audit_log: AuditLogEntry[] = [
    {
      audit_id: 'AUD-001',
      time: '2026-12-03 05:43:12',
      actor: 'Security Head (Col. S. Mishra)',
      action: 'PEAK_MODE_APPROVED',
      object: 'PEAK-A-01',
      before: 'PENDING',
      after: 'ACTIVE (L05-L08 face_only)',
      reason: 'Heavy 05:45 shift-change arrival bunching'
    },
    {
      audit_id: 'AUD-002',
      time: '2026-12-03 06:05:00',
      actor: 'System Scheduler',
      action: 'PEAK_MODE_AUTO_REVERTED',
      object: 'PEAK-A-01',
      before: 'ACTIVE',
      after: 'COMPLETED (All lanes test)',
      reason: '20-min Peak window expired'
    },
    {
      audit_id: 'AUD-003',
      time: '2026-12-03 13:30:10',
      actor: 'GATE1-L05',
      action: 'DEVICE_REBOOT_DETECTED',
      object: 'GATE1-L05',
      before: 'READY',
      after: 'WARMING_UP (5 RETRY_SENSOR_NOT_READY)',
      reason: 'Controller rebooted at 13:30; recovered by 13:36'
    },
    {
      audit_id: 'AUD-004',
      time: '2026-12-03 13:36:05',
      actor: 'Security Head (Col. S. Mishra)',
      action: 'PEAK_MODE_REJECTED',
      object: 'PEAK-B-01',
      before: 'PENDING',
      after: 'REJECTED',
      reason: 'Keep full testing during GATE1-L05 recovery'
    }
  ];

  // Calculated Alerts
  const alerts: AlertItem[] = [
    {
      id: 'ALT-THRESH-L07',
      severity: 'critical',
      type: 'THRESHOLD_MISMATCH',
      title: 'Policy Breach: GATE1-L07 Threshold Mismatch (0.080 vs 0.050 mg/L)',
      detail: 'Two readings (0.062 and 0.071 mg/L) passed on GATE1-L07 because device threshold is 0.080 mg/L.',
      lane_id: 'GATE1-L07',
      time: '2026-12-03 05:53:14',
      acknowledged: false
    },
    {
      id: 'ALT-CAL-L03',
      severity: 'warning',
      type: 'CALIBRATION_WARNING',
      title: 'Calibration Warning: GATE1-L03 at 91% Interval',
      detail: 'Mantra IPAS-AI on GATE1-L03 has reached ~18,200 / 20,000 blows. Schedule sensor swap.',
      lane_id: 'GATE1-L03',
      time: '2026-12-03 13:55:00',
      acknowledged: false
    },
    {
      id: 'ALT-REBOOT-L05',
      severity: 'warning',
      type: 'RETRY_SENSOR_NOT_READY',
      title: 'GATE1-L05 Rebooted at 13:30 (5 Sensor-Not-Ready Retries)',
      detail: 'Produced 5 RETRY_SENSOR_NOT_READY events between 13:30 and 13:36, then recovered.',
      lane_id: 'GATE1-L05',
      time: '2026-12-03 13:35:48',
      acknowledged: false
    },
    {
      id: 'ALT-SPOOF-3',
      severity: 'critical',
      type: 'REFUSED_LIVENESS',
      title: '3 Photo-Spoof Attempts Blocked (Liveness Failed)',
      detail: 'Face matched enrolled identity but liveness check failed; all 3 entries refused.',
      lane_id: 'GATE1-L02',
      time: '2026-12-03 13:52:40',
      acknowledged: false
    }
  ];

  for (const c of confirmations.filter((x) => x.outcome === 'OPEN').slice(0, 4)) {
    alerts.push({
      id: `ALT-HOLD-${c.confirmation_id}`,
      severity: 'critical',
      type: 'HOLD',
      title: `Open Screening HOLD: ${c.worker_id} (${c.screening_value.toFixed(3)} mg/L)`,
      detail: `Confirmation case ${c.confirmation_id} pending at ${c.confirmation_lane}.`,
      lane_id: c.confirmation_lane,
      event_id: c.event_id,
      time: c.created_at,
      acknowledged: false
    });
  }

  return {
    workers,
    lanes,
    entry_events,
    risk_flags,
    shift_samples,
    confirmations,
    peak_windows,
    face_images,
    device_sync,
    audit_log,
    roster,
    settings,
    alerts
  };
}
