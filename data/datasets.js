window.__ALCO_DATASETS__ = {
  mvp1: {
  "metadata": {
    "title": "MVP 1 â€“ Alcohol Screening Lane: Developer Build Guide (Mantra & Hikvision)",
    "date": "2026-12-03",
    "author": "@DWI",
    "organization": "Dreamwave",
    "domain": "Industrial Plant Gate Safety & Access Screening",
    "compliance": "India DPDP Act 2023 (consent, restricted snapshot access, retention policy)"
  },
  "overview": {
    "summary": "Buy proven face-recognition terminals with built-in contactless alcohol sensing from vendors, and build the software platform that turns them into a plant-wide screening system.",
    "vendor_supplies": [
      "Terminals",
      "Alcohol sensors",
      "Turnstile wiring guidance",
      "Firmware",
      "Calibration",
      "On-site hardware support"
    ],
    "dreamwave_builds": [
      "Device integration service (syncing people/faces, receiving every face & alcohol result, controlling lane settings)",
      "Screening platform (risk engine, Peak Mode, confirmation workflow, audit log, mock HR/CLMS link)",
      "Dashboard and security console (live lanes, positives queue, KPIs, Peak Mode approval)"
    ]
  },
  "mvp_targets": [
    {
      "id": "demo_lanes",
      "measure": "Lanes in the demo",
      "target": "2 (one Mantra, one Hikvision)",
      "numeric_value": 2,
      "unit": "lanes"
    },
    {
      "id": "enrolled_people",
      "measure": "People enrolled on the devices",
      "target": "150â€“200 (our staff, volunteers and test identities)",
      "numeric_value": 200,
      "unit": "people"
    },
    {
      "id": "simulated_scale",
      "measure": "Simulated scale for the platform",
      "target": "2,000 workers a shift, three shifts",
      "numeric_value": 2000,
      "unit": "workers/shift"
    },
    {
      "id": "lane_time",
      "measure": "Time per tested person at the lane",
      "target": "6 s or less",
      "numeric_value": 6,
      "unit": "seconds"
    },
    {
      "id": "dashboard_latency",
      "measure": "Results reaching our dashboard",
      "target": "Within 2 s of the terminal decision",
      "numeric_value": 2,
      "unit": "seconds"
    },
    {
      "id": "peak_mode_rule",
      "measure": "Peak Mode",
      "target": "Flagged and high-risk workers always tested",
      "numeric_value": 100,
      "unit": "% high-risk tested"
    }
  ],
  "hardware_options": [
    {
      "id": "mantra_ipas_ai",
      "option_label": "Option 1",
      "model": "Mantra IPAS-AI",
      "maker": "Mantra (India)",
      "alcohol_sensor": "Fuel cell, built into the terminal",
      "mouthpiece": "Not required",
      "breath_result_time": "Result under 3 s for a sober person; under 10 s at 0.10% BAC",
      "face_recognition": "About 300 ms; 20,000 or 50,000 faces; liveness",
      "outputs": "2 relays, Wiegand in/out, RS232, RS485, Ethernet",
      "environment": "IP65",
      "calibration": "Not published: ask",
      "software_integration": "Not published: ask for the SDK, API or event push",
      "source_name": "Mantra IPAS-AI",
      "source_url": "https://mantratec.com/Face-Recognition-Breath-Analyzer-IPAS",
      "adapter_priority": [
        "Vendor SDK, REST API or event push (preferred): gives faces, results and alcohol value",
        "Vendor management software: read its database or scheduled export if no live API exists",
        "Minimum fallback: wire terminal relay or Wiegand output into an ESP32 for pass/hold (no alcohol value; demo continuity only)"
      ]
    },
    {
      "id": "hikvision_minmoe",
      "option_label": "Option 2",
      "model": "Hikvision DS-K1T673 + DS-KAB673-A",
      "maker": "Hikvision",
      "alcohol_sensor": "Electrochemical module, USB-C plug-in to the terminal",
      "mouthpiece": "Not required (non-contact)",
      "breath_result_time": "0.5â€“1.5 s blow; response 4 s or less",
      "face_recognition": "MinMoe face terminal with liveness",
      "outputs": "Terminal relay and Wiegand outputs, Ethernet",
      "environment": "Module rated -10 to 50 Â°C, indoor: needs a canopy or kiosk at an outdoor gate",
      "calibration": "Every year or 20,000 blows",
      "software_integration": "Device HTTP API (ISAPI) and HikCentral Access Control; confirm the alcohol value is in the events",
      "source_name": "DS-KAB673-A datasheet",
      "source_url": "https://assets.hikvision.com/prd/normal/all/doc/m000167767/DS-KAB673-A_Datasheet_20251110.pdf",
      "adapter_priority": [
        "Device HTTP API (ISAPI, digest auth) for users, faces, live event push, outage catch-up, remote relay",
        "Confirm alcohol value field in ISAPI events or fallback to HikCentral Access Control OpenAPI"
      ]
    }
  ],
  "responsibilities": [
    {
      "item": "Terminals, alcohol sensors, mounting kit",
      "vendor": "Supplies",
      "dreamwave": "Orders 1 lane of each"
    },
    {
      "item": "Firmware, device configuration, calibration",
      "vendor": "Supplies and supports",
      "dreamwave": "Follows the vendor's settings"
    },
    {
      "item": "SDK / API documentation and a test account",
      "vendor": "Supplies",
      "dreamwave": "Builds the device adapters"
    },
    {
      "item": "Turnstile or barrier wiring",
      "vendor": "Guides; installs on site in the pilot",
      "dreamwave": "Bench wiring for the demo"
    },
    {
      "item": "Enrolment, risk engine, Peak Mode, dashboard, audit, HR / CLMS link",
      "vendor": "â€”",
      "dreamwave": "Builds"
    }
  ],
  "architecture": {
    "principle": "Vendor terminals decide at the lane and drive their own turnstile relay, so a lane keeps working if software is offline. Events flow up to the platform; faces, permissions and lane modes flow down.",
    "integration_stack": [
      "FastAPI integration service (one worker per lane)",
      "Event queue: Redis Streams (MVP) or Kafka (pilot)",
      "Idempotent storage keyed by device_event_id (zero duplicates on outage resend)",
      "Background sync job pushing enrolments and permissions with retry",
      "30 s health polling raising offline alerts"
    ],
    "adapter_contract": [
      {
        "method": "sync_person(person, face_images)",
        "description": "Create or update a person and their face on the terminal"
      },
      {
        "method": "remove_person(person_id)",
        "description": "Delete the person and face from the terminal"
      },
      {
        "method": "set_permissions(person_id, lanes)",
        "description": "Allow the person on these lanes only (used by Peak Mode)"
      },
      {
        "method": "set_lane_mode(lane_id, mode)",
        "description": "Switch a lane between \"test\" (face + alcohol) and \"face_only\""
      },
      {
        "method": "open(lane_id) / hold(lane_id)",
        "description": "Remote control of the lane's relay, for guard overrides"
      },
      {
        "method": "health(lane_id)",
        "description": "Online status, firmware, sensor or calibration warnings"
      },
      {
        "method": "events()",
        "description": "Stream of results in the common event format"
      }
    ],
    "common_event_example": {
      "lane_id": "GATE1-L03",
      "vendor": "hikvision",
      "device_event_id": "81234",
      "time": "2026-12-10T05:58:41+05:30",
      "person_id": "C-104233",
      "face_match": true,
      "alcohol_tested": true,
      "alcohol_value": 0.0,
      "alcohol_unit": "mg/L",
      "device_decision": "PASS",
      "snapshot_ref": "s3://lanes/GATE1-L03/81234.jpg"
    },
    "hikvision_isapi": [
      {
        "need": "Add or update a person, validity and door rights",
        "call": "POST /ISAPI/AccessControl/UserInfo/Record?format=json (PUT /ISAPI/AccessControl/UserInfo/Modify to change)"
      },
      {
        "need": "Add a face",
        "call": "POST /ISAPI/Intelligent/FDLib/FaceDataRecord?format=json (multipart with the image)"
      },
      {
        "need": "Receive events live",
        "call": "Register our listener in /ISAPI/Event/notification/httpHosts"
      },
      {
        "need": "Catch up after an outage",
        "call": "POST /ISAPI/AccessControl/AcsEvent?format=json (search by time range)"
      },
      {
        "need": "Remote open or hold",
        "call": "PUT /ISAPI/AccessControl/RemoteControl/door/1"
      },
      {
        "need": "Turn alcohol detection on or off for a lane",
        "call": "Ask the vendor: device setting by ISAPI or through HikCentral Access Control"
      }
    ]
  },
  "peak_mode": {
    "mechanism": "Terminals cannot skip alcohol tests per person on the fly, so Peak Mode toggles chosen lanes to face_only and restricts flagged, high-risk, and sampled workers' door permissions to test lanes only.",
    "governance": "Supervisor requests Peak Mode with a duration; a second user approves. Platform updates lane modes and permissions, writes to audit log, and auto-reverts when window expires.",
    "comparison": [
      {
        "dimension": "Lane roles",
        "normal_mode": "All lanes are test lanes",
        "peak_mode": "Some lanes switch to face-only (for example 4 of 8)"
      },
      {
        "dimension": "Flagged and high-risk workers",
        "normal_mode": "Any lane",
        "peak_mode": "Test lanes only: removed from face-only lanes' permissions, so face-only lane refuses and directs them to a test lane"
      },
      {
        "dimension": "Random sample (e.g. 25% of others, redrawn each shift)",
        "normal_mode": "Any lane",
        "peak_mode": "Test lanes only, same permission method"
      },
      {
        "dimension": "Everyone else",
        "normal_mode": "Any lane",
        "peak_mode": "Any lane"
      }
    ]
  },
  "data_model": [
    {
      "table": "workers",
      "key_fields": ["id", "name", "employee / contractor code", "contractor firm", "role", "high_risk_role", "consent_given", "active"]
    },
    {
      "table": "face_images",
      "key_fields": ["worker_id", "image_ref", "quality_score", "created_at"]
    },
    {
      "table": "lanes",
      "key_fields": ["id", "gate", "vendor", "device_ip", "role (test / face_only)", "online", "last_calibration", "blow_count"]
    },
    {
      "table": "device_sync",
      "key_fields": ["worker_id", "lane_id", "status (pending / synced / failed)", "last_error"]
    },
    {
      "table": "risk_flags",
      "key_fields": ["worker_id", "reason (baseline positive / incident / manual)", "set_by", "valid_until"]
    },
    {
      "table": "shift_samples",
      "key_fields": ["shift_date", "shift", "worker_id"]
    },
    {
      "table": "entry_events",
      "key_fields": ["common event fields", "mode", "risk_reason"]
    },
    {
      "table": "confirmations",
      "key_fields": ["event_id", "evidential_result", "officer", "notes", "closed_at"]
    },
    {
      "table": "peak_windows",
      "key_fields": ["requested_by", "approved_by", "lanes", "start", "end", "status"]
    },
    {
      "table": "audit_log",
      "key_fields": ["actor", "action", "before", "after", "created_at"]
    }
  ],
  "platform_apis": [
    {
      "method_path": "POST /workers, POST /workers/{id}/faces",
      "purpose": "Enrol a worker; the sync job pushes them to every lane"
    },
    {
      "method_path": "POST /workers/import",
      "purpose": "Bulk import from a CSV (HR / CLMS export)"
    },
    {
      "method_path": "POST /flags, DELETE /flags/{id}",
      "purpose": "Set or clear a risk flag"
    },
    {
      "method_path": "POST /peak-windows, POST /peak-windows/{id}/approve",
      "purpose": "Request and approve Peak Mode"
    },
    {
      "method_path": "GET /events, GET /events/stream (WebSocket)",
      "purpose": "History and live feed"
    },
    {
      "method_path": "POST /confirmations",
      "purpose": "Record the evidential test result"
    },
    {
      "method_path": "GET /lanes, POST /lanes/{id}/open",
      "purpose": "Lane health and guard override"
    },
    {
      "method_path": "GET /kpis",
      "purpose": "Entries, positives, tested share, average time, blows per lane"
    },
    {
      "method_path": "POST /mock/clms/incident",
      "purpose": "Simulates opening the HR / CLMS case"
    }
  ],
  "scaling": {
    "assumptions": {
      "workers_per_shift": 2000,
      "arrival_window_minutes": 30,
      "shifts_per_day": 3,
      "tested_person_seconds": 6,
      "face_only_seconds": 2,
      "flagged_or_high_risk_share_pct": 15,
      "peak_random_sample_pct": 25,
      "confirmation_lane_ratio": "1 certified evidential breathalyser per 4 entry lanes",
      "daily_tests_normal_mode": 6000,
      "tests_per_lane_per_day_8_lanes": 750,
      "calibration_warning_threshold_pct": 90
    },
    "modes": [
      {
        "mode": "Normal (everyone tested)",
        "share_tested": "100%",
        "avg_time_per_person": "6 s",
        "people_per_lane_per_min": 10,
        "lanes_needed_for_2000_in_30_min": "7 (8 with a spare)",
        "clear_time_8_lanes_minutes": 25
      },
      {
        "mode": "Peak Mode",
        "share_tested": "About 36%",
        "avg_time_per_person": "About 3.4 s",
        "people_per_lane_per_min": 17,
        "lanes_needed_for_2000_in_30_min": "4",
        "clear_time_8_lanes_minutes": 14
      }
    ],
    "pass_criteria": [
      "No lost or duplicated events",
      "Live feed under 2 s behind terminal decision",
      "Enrolment of 2,000 people synced to 8 lanes in under 30 minutes",
      "Peak Mode applied to all lanes in under 60 s"
    ]
  },
  "build_plan": [
    {
      "days": "0 (now)",
      "vendor_and_purchasing": "Quote and order 1 lane each; ask for SDK / API docs, a sample event, calibration terms, delivery date",
      "dev_a": "Device simulator emitting common-format events",
      "dev_b": "Repo, FastAPI, PostgreSQL, workers / lanes / events schema",
      "dev_c": "Dashboard shell, login"
    },
    {
      "days": "1â€“2",
      "vendor_and_purchasing": "Vendor sends docs; delivery tracked",
      "dev_a": "Adapter contract; Hikvision ISAPI client (users, faces, event listener) against the docs",
      "dev_b": "Enrolment APIs, CSV import, sync job",
      "dev_c": "Enrolment screen with face capture and quality check"
    },
    {
      "days": "3â€“4",
      "vendor_and_purchasing": "Terminals arrive; vendor helps with first setup",
      "dev_a": "Live Hikvision terminal: sync faces, receive events, confirm the alcohol field",
      "dev_b": "Event store with de-duplication, risk flags, shift sampling",
      "dev_c": "Live lane feed with snapshots"
    },
    {
      "days": "5â€“6",
      "vendor_and_purchasing": "Vendor answers Mantra integration questions",
      "dev_a": "Mantra adapter on the best available path (API, database, or relay fallback)",
      "dev_b": "Peak Mode: lane roles, permissions, approval, auto-revert, audit",
      "dev_c": "Positives queue, confirmations, Peak Mode request / approve"
    },
    {
      "days": "7",
      "vendor_and_purchasing": "Bench turnstile or LED wiring guidance",
      "dev_a": "set_lane_mode, open / hold, health checks for both",
      "dev_b": "KPIs, blow counter and calibration warnings, mock CLMS",
      "dev_c": "KPI tiles, lane health, audit view"
    },
    {
      "days": "8",
      "vendor_and_purchasing": "â€”",
      "dev_a": "Enrol 150â€“200 people on both terminals",
      "dev_b": "Load test: 2,000 simulated workers, 8 lanes, 3 shifts",
      "dev_c": "Large-screen demo mode"
    },
    {
      "days": "9",
      "vendor_and_purchasing": "Vendor confirms demo settings and calibration",
      "dev_a": "Fix integration issues found in tests",
      "dev_b": "Fix load-test issues",
      "dev_c": "Polish, error states"
    },
    {
      "days": "10",
      "vendor_and_purchasing": "â€”",
      "dev_a": "Full dry run on both lanes",
      "dev_b": "Dry run, backup laptop",
      "dev_c": "Dry run, fallback video"
    }
  ],
  "demo_script": {
    "duration": "About 10 minutes (both lanes side by side)",
    "safety_note": "Use a controlled alcohol stimulus, never anyone drinking: a volunteer who has just rinsed with alcohol-based mouthwash, or a sanitiser swab held near the sensor if the vendor confirms it is safe.",
    "steps": [
      "Dashboard: 200 enrolled workers, two flagged, a few in high-risk roles; both lanes online with blow counts.",
      "Sober worker walks through each lane: face match, breath, green, entry on live feed within 2 s.",
      "Mouthwash volunteer: red on terminal, positives queue alert with snapshot; record confirmation and show mock CLMS case.",
      "Unenrolled visitor: refused at terminal and logged.",
      "Request and approve Peak Mode: one lane switches to face-only. Normal worker passes quickly; flagged worker is refused there and sent to test lane. Show audit entry and countdown.",
      "Load-test results: 2,000 simulated workers across 8 lanes, time to clear, no lost events.",
      "Close on KPIs and sizing table for the plant's real headcount."
    ]
  },
  "test_cases": [
    {
      "id": "TC-01",
      "title": "Enrolled worker, sober",
      "criteria": "Pass at both lanes in 6 s or less"
    },
    {
      "id": "TC-02",
      "title": "Alcohol stimulus",
      "criteria": "Hold at both lanes in 10 of 10 attempts"
    },
    {
      "id": "TC-03",
      "title": "Anti-spoofing liveness",
      "criteria": "Photo or phone screen of an enrolled face refused by liveness"
    },
    {
      "id": "TC-04",
      "title": "Unknown face",
      "criteria": "Refused and logged"
    },
    {
      "id": "TC-05",
      "title": "Latency & idempotency",
      "criteria": "Event reaches dashboard within 2 s; resent event after outage is not duplicated"
    },
    {
      "id": "TC-06",
      "title": "Offline resilience",
      "criteria": "Network cut for 10 minutes: lanes keep working; missed events recovered afterwards"
    },
    {
      "id": "TC-07",
      "title": "Peak Mode enforcement",
      "criteria": "Flagged, high-risk and sampled workers refused on face-only lanes; reverts on time"
    },
    {
      "id": "TC-08",
      "title": "Bulk enrolment sync",
      "criteria": "200 people synced to both lanes; failed sync is retried and reported"
    },
    {
      "id": "TC-09",
      "title": "Plant-scale load test",
      "criteria": "2,000 simulated workers, 8 lanes, three shifts, pass criteria met"
    },
    {
      "id": "TC-10",
      "title": "Calibration alert",
      "criteria": "Blow counter warns at 90% of the calibration interval"
    }
  ],
  "vendor_questions": [
    {
      "question": "SDK, REST API or event push with the alcohol value in each event?",
      "mantra": "Ask",
      "hikvision": "Confirm the field in ISAPI events"
    },
    {
      "question": "Can the alcohol test be switched on / off per terminal remotely?",
      "mantra": "Ask",
      "hikvision": "Ask (ISAPI or HikCentral)"
    },
    {
      "question": "Per-person lane permissions through the API?",
      "mantra": "Ask",
      "hikvision": "Door rights via ISAPI"
    },
    {
      "question": "Recovery time after a positive; tests per hour per lane",
      "mantra": "Ask",
      "hikvision": "Ask"
    },
    {
      "question": "Calibration interval, cost, who does it, spare-sensor swap",
      "mantra": "Ask",
      "hikvision": "1 year or 20,000 blows; ask cost and swap process"
    },
    {
      "question": "Outdoor use at a hot, dusty plant gate",
      "mantra": "IP65 listed; ask temperature range",
      "hikvision": "Module listed for indoor use, -10 to 50 Â°C; ask about a kiosk"
    },
    {
      "question": "Lead time, demo units, on-site support in Odisha",
      "mantra": "Ask",
      "hikvision": "Ask"
    }
  ],
  "limitations": [
    "The terminals screen; a positive is confirmed on a certified evidential breathalyser before any action.",
    "Mouthwash, some medicines and solvents can cause a screening positive; this is what confirmation is for.",
    "Face recognition needs a face free of masks and full visors at the terminal; plant PPE rules and lighting are checked in the site survey.",
    "Scale beyond the MVP is shown by load testing and sizing; real lane counts are set after measuring arrival patterns at the plant."
  ]
}
,
  samples: {
  "description": "Sample operational records matching the MVP 1 schema (illustrative demo records based on the guide's common event format and 2-lane demo setup).",
  "lanes": [
    {
      "id": "GATE1-L01",
      "gate": "Gate 1 (Main Plant)",
      "vendor": "mantra",
      "model": "Mantra IPAS-AI",
      "device_ip": "10.14.2.101",
      "role": "test",
      "online": true,
      "last_calibration": "2026-11-15",
      "blow_count": 4120,
      "calibration_limit": null
    },
    {
      "id": "GATE1-L03",
      "gate": "Gate 1 (Main Plant)",
      "vendor": "hikvision",
      "model": "Hikvision DS-K1T673 + DS-KAB673-A",
      "device_ip": "10.14.2.103",
      "role": "test",
      "online": true,
      "last_calibration": "2026-11-20",
      "blow_count": 18240,
      "calibration_limit": 20000
    }
  ],
  "workers": [
    {
      "id": "C-104233",
      "name": "Rajesh Nayak",
      "employee_code": "CON-4233",
      "contractor_firm": "Kalinga Erectors Pvt Ltd",
      "role": "Crane Rigger",
      "high_risk_role": true,
      "consent_given": true,
      "active": true
    },
    {
      "id": "E-20814",
      "name": "Suresh Mohanty",
      "employee_code": "EMP-20814",
      "contractor_firm": "Plant Operations",
      "role": "Shift Technician",
      "high_risk_role": false,
      "consent_given": true,
      "active": true
    },
    {
      "id": "C-109881",
      "name": "Bikram Das",
      "employee_code": "CON-9881",
      "contractor_firm": "Odisha Logistics Co",
      "role": "Forklift Operator",
      "high_risk_role": true,
      "consent_given": true,
      "active": true
    }
  ],
  "entry_events": [
    {
      "lane_id": "GATE1-L03",
      "vendor": "hikvision",
      "device_event_id": "81234",
      "time": "2026-12-10T05:58:41+05:30",
      "person_id": "C-104233",
      "face_match": true,
      "alcohol_tested": true,
      "alcohol_value": 0.0,
      "alcohol_unit": "mg/L",
      "device_decision": "PASS",
      "snapshot_ref": "s3://lanes/GATE1-L03/81234.jpg",
      "mode": "test",
      "risk_reason": "high_risk_role"
    },
    {
      "lane_id": "GATE1-L01",
      "vendor": "mantra",
      "device_event_id": "M-44019",
      "time": "2026-12-10T05:59:04+05:30",
      "person_id": "E-20814",
      "face_match": true,
      "alcohol_tested": false,
      "alcohol_value": null,
      "alcohol_unit": "mg/L",
      "device_decision": "PASS",
      "snapshot_ref": "s3://lanes/GATE1-L01/M-44019.jpg",
      "mode": "face_only",
      "risk_reason": "none"
    },
    {
      "lane_id": "GATE1-L03",
      "vendor": "hikvision",
      "device_event_id": "81235",
      "time": "2026-12-10T05:59:19+05:30",
      "person_id": "C-109881",
      "face_match": true,
      "alcohol_tested": true,
      "alcohol_value": 0.142,
      "alcohol_unit": "mg/L",
      "device_decision": "HOLD",
      "snapshot_ref": "s3://lanes/GATE1-L03/81235.jpg",
      "mode": "test",
      "risk_reason": "high_risk_role"
    }
  ]
}

};

