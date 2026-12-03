export type ShiftCode = 'A' | 'B' | 'C';
export type ShiftFilter = ShiftCode | 'All';

export type UserRole =
  | 'Gate Guard'
  | 'Gate Supervisor'
  | 'Safety Officer'
  | 'HR/Contractor Cell'
  | 'Security Head'
  | 'System Admin'
  | 'Auditor';

export type Department =
  | 'Blast Furnace'
  | 'Steel Melt Shop'
  | 'Hot Strip Mill'
  | 'Coke Oven'
  | 'Sinter Plant'
  | 'Raw Material Handling'
  | 'Central Maintenance'
  | 'Logistics & Rail'
  | 'Captive Power Plant'
  | 'Admin & HR';

export type DeviceDecision =
  | 'PASS'
  | 'HOLD'
  | 'REFUSED_UNKNOWN_FACE'
  | 'REFUSED_LIVENESS'
  | 'REFUSED_SEND_TO_TEST_LANE'
  | 'RETRY_WEAK_BLOW'
  | 'RETRY_SENSOR_NOT_READY';

export type PageId =
  | 'live-gate'
  | 'confirmations'
  | 'peak-mode'
  | 'workers'
  | 'risk-sampling'
  | 'lanes-devices'
  | 'analytics'
  | 'audit-log'
  | 'settings';

export interface Worker {
  worker_id: string;
  name: string;
  worker_type: 'Employee' | 'Contractor';
  employee_or_contractor_code: string;
  contractor_firm: string;
  department: Department;
  role: string;
  high_risk_role: 'Y' | 'N';
  shift: ShiftCode;
  consent_given: boolean;
  enrolled_on_devices: boolean;
  active: boolean;
  blocked_for_shift?: ShiftCode | null;
}

export interface Lane {
  lane_id: string;
  vendor: 'Mantra IPAS-AI' | 'Hikvision DS-K1T673 + DS-KAB673-A' | 'Dräger Evidential 7510';
  model: string;
  lane_type: 'entry' | 'confirmation';
  device_ip: string;
  role_normal: 'test' | 'confirmation';
  role_peak: 'test' | 'face_only' | 'confirmation';
  current_role: 'test' | 'face_only' | 'confirmation';
  last_calibration: string;
  blows_before_today: number;
  calibration_interval: number;
  device_threshold_mg_per_L: number;
  online: boolean;
  sensor_ready: boolean;
  manual_override_state?: 'AUTO' | 'OPEN' | 'HOLD';
}

export interface EntryEvent {
  event_id: string;
  lane_id: string;
  vendor: string;
  device_event_id: string;
  time: string;
  shift_date: string;
  shift: ShiftCode;
  person_id: string;
  face_match: boolean;
  alcohol_tested: boolean;
  alcohol_value: number | null;
  alcohol_unit: 'mg/L';
  device_decision: DeviceDecision;
  mode: 'normal' | 'peak';
  lane_role: 'test' | 'face_only';
  risk_reason: 'flagged' | 'high_risk_role' | 'random_sample' | 'none';
  processing_s: number;
  latency_to_dashboard_s: number;
  snapshot_ref: string;
  face_match_score: number;
  liveness_passed: boolean;
  blow_detected: boolean;
  blow_duration_s: number;
  sample_status: 'VALID' | 'WEAK_BLOW' | 'NOT_TESTED';
  raw_value: number | null;
  raw_unit: '%BAC' | 'mg/L' | 'N/A';
  device_threshold_mg_per_L: number;
  sensor_ready: boolean;
  sensor_temp_c: number;
  ambient_temp_c: number;
  retest_of_event_id: string | null;
}

export interface RiskFlag {
  flag_id: string;
  worker_id: string;
  reason: 'Baseline positive' | 'Incident' | 'Manual';
  set_by: string;
  set_at: string;
  valid_until: string;
}

export interface ShiftSample {
  sample_id: string;
  shift_date: string;
  shift: ShiftCode;
  worker_id: string;
}

export type ConfirmationOutcome = 'OPEN' | 'WAITING_RETEST' | 'CONFIRMED_POSITIVE' | 'CLEARED';

export interface ConfirmationCase {
  confirmation_id: string;
  event_id: string;
  worker_id: string;
  confirmation_lane: 'CONF-01' | 'CONF-02';
  screening_value: number;
  evidential_result: number | null;
  retest_result: number | null;
  outcome: ConfirmationOutcome;
  officer: string;
  notes: string;
  clms_case_id: string | null;
  closed_at: string | null;
  created_at: string;
  retest_started_at: string | null;
  clear_reason?: string;
}

export interface PeakWindow {
  peak_id: string;
  requested_by: string;
  requested_at: string;
  approved_by: string | null;
  decided_at: string | null;
  lanes: string[];
  start: string;
  end: string;
  duration_min: number;
  reason: string;
  status: 'PENDING' | 'ACTIVE' | 'COMPLETED' | 'REJECTED' | 'ENDED_EARLY';
  refusals_redirected: number;
}

export interface FaceImage {
  image_id: string;
  worker_id: string;
  image_ref: string;
  quality_score: number;
  captured_at: string;
}

export interface DeviceSyncRecord {
  sync_id: string;
  worker_id: string;
  lane_id: string;
  status: 'synced' | 'failed' | 'pending';
  last_error: string | null;
  updated_at: string;
}

export interface AuditLogEntry {
  audit_id: string;
  time: string;
  actor: string;
  action: string;
  object: string;
  before: string;
  after: string;
  reason: string;
}

export interface RosterEntry {
  shift_date: string;
  shift: ShiftCode;
  gate_id: string;
  rostered_count: number;
}

export interface AppSettings {
  policy_threshold_mg_per_L: number;
  retest_wait_minutes: number;
  amber_wait_minutes: number;
  peak_sample_pct: number;
  calibration_warn_pct: number;
  dpdp_retention_days: number;
}

export interface AlertItem {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  type:
    | 'HOLD'
    | 'REFUSED_UNKNOWN_FACE'
    | 'REFUSED_LIVENESS'
    | 'RETRY_SENSOR_NOT_READY'
    | 'LANE_OFFLINE'
    | 'THRESHOLD_MISMATCH'
    | 'CALIBRATION_WARNING';
  title: string;
  detail: string;
  lane_id: string;
  event_id?: string;
  time: string;
  acknowledged: boolean;
}
