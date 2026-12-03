import type { DeviceDecision, EntryEvent, ShiftCode } from '@/types/screening';

export interface ExcelEntryRow {
  event_id: string;
  lane_id: string;
  vendor: 'mantra' | 'hikvision';
  device_event_id: string;
  excel_time: string;
  iso_time: string;
  shift_date: string;
  shift: ShiftCode;
  person_id: string;
  face_match: boolean;
  alcohol_tested: boolean;
  alcohol_value: number | null;
  alcohol_unit: 'mg/L' | '';
  device_decision: DeviceDecision;
  mode: 'normal' | 'peak';
  lane_role: 'test' | 'face_only';
  risk_reason: 'flagged' | 'high_risk_role' | 'random_sample' | 'none';
  processing_s: number;
}

/**
 * Sample subset (8 rows) of Entry_Events from the uploaded Excel workbook.
 */
export const EXCEL_ENTRY_ROWS: ExcelEntryRow[] = [
  {
    event_id: 'EV-000543',
    lane_id: 'GATE1-L07',
    vendor: 'mantra',
    device_event_id: '80459',
    excel_time: '10-Dec-2026 05:30:43',
    iso_time: '2026-12-10 05:30:43',
    shift_date: '2026-12-10',
    shift: 'A',
    person_id: 'C-105653',
    face_match: true,
    alcohol_tested: true,
    alcohol_value: 0.0,
    alcohol_unit: 'mg/L',
    device_decision: 'PASS',
    mode: 'normal',
    lane_role: 'test',
    risk_reason: 'none',
    processing_s: 6.8
  },
  {
    event_id: 'EV-001403',
    lane_id: 'GATE1-L02',
    vendor: 'hikvision',
    device_event_id: '57977',
    excel_time: '10-Dec-2026 05:31:08',
    iso_time: '2026-12-10 05:31:08',
    shift_date: '2026-12-10',
    shift: 'A',
    person_id: 'C-108242',
    face_match: true,
    alcohol_tested: true,
    alcohol_value: 0.0,
    alcohol_unit: 'mg/L',
    device_decision: 'PASS',
    mode: 'normal',
    lane_role: 'test',
    risk_reason: 'none',
    processing_s: 6.1
  },
  {
    event_id: 'EV-001178',
    lane_id: 'GATE1-L02',
    vendor: 'hikvision',
    device_event_id: '57951',
    excel_time: '10-Dec-2026 05:31:31',
    iso_time: '2026-12-10 05:31:31',
    shift_date: '2026-12-10',
    shift: 'A',
    person_id: 'C-107582',
    face_match: true,
    alcohol_tested: true,
    alcohol_value: 0.0,
    alcohol_unit: 'mg/L',
    device_decision: 'PASS',
    mode: 'normal',
    lane_role: 'test',
    risk_reason: 'random_sample',
    processing_s: 7.2
  },
  {
    event_id: 'EV-000140',
    lane_id: 'GATE1-L01',
    vendor: 'mantra',
    device_event_id: '58582',
    excel_time: '10-Dec-2026 05:31:54',
    iso_time: '2026-12-10 05:31:54',
    shift_date: '2026-12-10',
    shift: 'A',
    person_id: 'E-20426',
    face_match: true,
    alcohol_tested: false,
    alcohol_value: null,
    alcohol_unit: '',
    device_decision: 'RETRY_WEAK_BLOW',
    mode: 'normal',
    lane_role: 'test',
    risk_reason: 'none',
    processing_s: 3.5
  },
  {
    event_id: 'EV-000012',
    lane_id: 'GATE1-L02',
    vendor: 'hikvision',
    device_event_id: '57827',
    excel_time: '10-Dec-2026 05:31:56',
    iso_time: '2026-12-10 05:31:56',
    shift_date: '2026-12-10',
    shift: 'A',
    person_id: 'C-104033',
    face_match: true,
    alcohol_tested: true,
    alcohol_value: 0.0,
    alcohol_unit: 'mg/L',
    device_decision: 'PASS',
    mode: 'normal',
    lane_role: 'test',
    risk_reason: 'high_risk_role',
    processing_s: 6.2
  },
  {
    event_id: 'EV-000738',
    lane_id: 'GATE1-L01',
    vendor: 'mantra',
    device_event_id: '58669',
    excel_time: '10-Dec-2026 05:31:57',
    iso_time: '2026-12-10 05:31:57',
    shift_date: '2026-12-10',
    shift: 'A',
    person_id: 'C-106256',
    face_match: true,
    alcohol_tested: true,
    alcohol_value: 0.01,
    alcohol_unit: 'mg/L',
    device_decision: 'PASS',
    mode: 'normal',
    lane_role: 'test',
    risk_reason: 'none',
    processing_s: 6.5
  },
  {
    event_id: 'EV-000188',
    lane_id: 'GATE1-L04',
    vendor: 'hikvision',
    device_event_id: '43418',
    excel_time: '10-Dec-2026 05:32:59',
    iso_time: '2026-12-10 05:32:59',
    shift_date: '2026-12-10',
    shift: 'A',
    person_id: 'E-20570',
    face_match: true,
    alcohol_tested: true,
    alcohol_value: 0.0,
    alcohol_unit: 'mg/L',
    device_decision: 'PASS',
    mode: 'normal',
    lane_role: 'test',
    risk_reason: 'flagged',
    processing_s: 6.4
  },
  {
    event_id: 'EV-005806',
    lane_id: 'GATE1-L04',
    vendor: 'hikvision',
    device_event_id: '44108',
    excel_time: '10-Dec-2026 05:33:18',
    iso_time: '2026-12-10 05:33:18',
    shift_date: '2026-12-10',
    shift: 'A',
    person_id: 'C-108308',
    face_match: true,
    alcohol_tested: false,
    alcohol_value: null,
    alcohol_unit: '',
    device_decision: 'REFUSED_LIVENESS',
    mode: 'normal',
    lane_role: 'test',
    risk_reason: 'none',
    processing_s: 2.5
  }
];

export function excelRowToEntryEvent(row: ExcelEntryRow): EntryEvent {
  const isMantra = row.vendor === 'mantra';
  return {
    event_id: row.event_id,
    lane_id: row.lane_id,
    vendor: isMantra ? 'Mantra IPAS-AI' : 'Hikvision DS-K1T673 + DS-KAB673-A',
    device_event_id: row.device_event_id,
    time: row.iso_time,
    shift_date: row.shift_date,
    shift: row.shift,
    person_id: row.person_id,
    face_match: row.face_match,
    alcohol_tested: row.alcohol_tested,
    alcohol_value: row.alcohol_value,
    alcohol_unit: 'mg/L',
    device_decision: row.device_decision,
    mode: row.mode,
    lane_role: row.lane_role,
    risk_reason: row.risk_reason,
    processing_s: row.processing_s,
    latency_to_dashboard_s: 0.8,
    snapshot_ref: `s3://lanes/${row.lane_id}/${row.device_event_id}.jpg`,
    face_match_score: 0.94,
    liveness_passed: row.device_decision !== 'REFUSED_LIVENESS',
    blow_detected: row.alcohol_tested,
    blow_duration_s: row.alcohol_tested ? 1.1 : row.device_decision === 'RETRY_WEAK_BLOW' ? 0.3 : 0,
    sample_status:
      row.device_decision === 'RETRY_WEAK_BLOW'
        ? 'WEAK_BLOW'
        : row.alcohol_tested
          ? 'VALID'
          : 'NOT_TESTED',
    raw_value:
      row.alcohol_value !== null
        ? isMantra
          ? Number((row.alcohol_value * 0.21).toFixed(4))
          : Number(row.alcohol_value.toFixed(3))
        : null,
    raw_unit: row.alcohol_value !== null ? (isMantra ? '%BAC' : 'mg/L') : 'N/A',
    device_threshold_mg_per_L: row.lane_id === 'GATE1-L07' ? 0.08 : 0.05,
    sensor_ready: true,
    sensor_temp_c: 33.2,
    ambient_temp_c: 28.4,
    retest_of_event_id: null
  };
}

export const EXCEL_ENTRY_EVENTS: EntryEvent[] = EXCEL_ENTRY_ROWS.map(excelRowToEntryEvent);
