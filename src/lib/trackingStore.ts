export type LotStage =
  | 'Registered'
  | 'Split'
  | 'InTransit'
  | 'Received'
  | 'Allocated'
  | 'EntitlementIssued'
  | 'Distributed';

export const LOT_STAGE_ORDER: LotStage[] = [
  'Registered',
  'Split',
  'InTransit',
  'Received',
  'Allocated',
  'EntitlementIssued',
  'Distributed',
];

export interface TrackingCheckpoint {
  stage: LotStage;
  timestamp: string;
  locationName: string;
  custodian: string;
  walletAddress: string;
  lat: number;
  lng: number;
  weightKg: number;
  txHash: string;
  note: string;
  verified: boolean;
}

export interface TrackedLot {
  lotId: string;
  commodity: string;
  variety: string;
  quantityDispKg: number;
  quantityRecKg: number;
  stage: LotStage;
  originName: string;
  depotName: string;
  fpsName: string;
  vehicleId: string;
  driverName: string;
  driverPhoneMasked: string;
  routeWaypoints: [number, number][];
  routeProgress: number; // 0.0 to 1.0 along routeWaypoints
  speedKmh: number;
  etaMinutes: number;
  distanceTotalKm: number;
  moisturePct: number;
  tempCelsius: number;
  sealStatus: 'INTACT' | 'TAMPER_ALERT';
  sealId: string;
  evidenceCompletenessCe: number; // 0.0 - 1.0 (out of 12 fields)
  gatRiskScore: number; // p_ij in [0, 1]
  hybridDecision: 'ACCEPT' | 'REVIEW' | 'REJECT';
  alertReason?: string;
  offlineQueued: boolean;
  commitmentHash: string;
  checkpoints: TrackingCheckpoint[];
}

const STORAGE_KEY = 'hl_live_tracking_lots_v1';

export const DEFAULT_TRACKED_LOTS: TrackedLot[] = [
  {
    lotId: 'LOT-2026-01001',
    commodity: 'Organic Wheat',
    variety: 'HD-2967 Grade A',
    quantityDispKg: 90,
    quantityRecKg: 90,
    stage: 'InTransit',
    originName: 'Naihati Mandi Procurement Centre',
    depotName: 'Kalyani Central FCI Warehouse',
    fpsName: 'Chakdaha Fair Price Shop #14',
    vehicleId: 'WB-23-T-4412',
    driverName: 'Subrata Mondal',
    driverPhoneMasked: '+91-98XXX-XX412',
    routeWaypoints: [
      [22.8895, 88.4220], // Naihati Mandi
      [22.9310, 88.4360], // Kanchrapara
      [22.9751, 88.4345], // Kalyani Depot
      [23.0280, 88.4780], // Simurali
      [23.0802, 88.5180], // Chakdaha FPS
    ],
    routeProgress: 0.42,
    speedKmh: 46,
    etaMinutes: 24,
    distanceTotalKm: 28.4,
    moisturePct: 11.4,
    tempCelsius: 26.8,
    sealStatus: 'INTACT',
    sealId: 'SEAL-WB-88412',
    evidenceCompletenessCe: 1.0,
    gatRiskScore: 0.08,
    hybridDecision: 'ACCEPT',
    offlineQueued: false,
    commitmentHash: '0x901bfbd0a34c91f2e7781c045a98b112349531a9',
    checkpoints: [
      {
        stage: 'Registered',
        timestamp: '2026-12-18 09:15 IST',
        locationName: 'Naihati Mandi Procurement Centre',
        custodian: 'Naihati Farmer Co-op (FARMER)',
        walletAddress: '0x01a3...3614f',
        lat: 22.8895,
        lng: 88.4220,
        weightKg: 90,
        txHash: '0x901bfbd0...531a9',
        note: 'Lot registered on Ethereum Sepolia (85,000 gas). Weighbridge slip signed.',
        verified: true,
      },
      {
        stage: 'Split',
        timestamp: '2026-12-18 11:05 IST',
        locationName: 'Kalyani Central FCI Warehouse',
        custodian: 'Kalyani Depot (WAREHOUSE)',
        walletAddress: '0x7b21...91e04',
        lat: 22.9751,
        lng: 88.4345,
        weightKg: 90,
        txHash: '0x44ab19c2...881d0',
        note: 'Moisture verified at 11.4%. Sealed with electronic lock SEAL-WB-88412.',
        verified: true,
      },
      {
        stage: 'InTransit',
        timestamp: '2026-12-18 18:20 IST',
        locationName: 'NH-12 Near Kalyani Expressway',
        custodian: 'Nadia State Transport (DISTRIBUTOR)',
        walletAddress: '0x99f0...12c88',
        lat: 22.9751,
        lng: 88.4345,
        weightKg: 90,
        txHash: '0x71de03a9...19f32',
        note: 'GPS telemetry active. En route to Chakdaha Fair Price Shop #14.',
        verified: true,
      },
    ],
  },
  {
    lotId: 'LOT-2026-01002',
    commodity: 'Parboiled Rice',
    variety: 'Swarna Masuri',
    quantityDispKg: 1200,
    quantityRecKg: 1196,
    stage: 'InTransit',
    originName: 'Krishnanagar Procurement Hub',
    depotName: 'Ranaghat District Depot',
    fpsName: 'Haringhata FPS Outlet #08',
    vehicleId: 'WB-51-A-8821',
    driverName: 'Ramesh Biswas',
    driverPhoneMasked: '+91-94XXX-XX821',
    routeWaypoints: [
      [23.4010, 88.5015], // Krishnanagar
      [23.2900, 88.5320], // Shantipur
      [23.1756, 88.5661], // Ranaghat
      [23.0650, 88.5550], // Chakdaha Bypass
      [22.9605, 88.5678], // Haringhata FPS
    ],
    routeProgress: 0.68,
    speedKmh: 52,
    etaMinutes: 16,
    distanceTotalKm: 54.2,
    moisturePct: 12.1,
    tempCelsius: 27.4,
    sealStatus: 'INTACT',
    sealId: 'SEAL-WB-51882',
    evidenceCompletenessCe: 0.92,
    gatRiskScore: 0.14,
    hybridDecision: 'ACCEPT',
    offlineQueued: false,
    commitmentHash: '0x3c91a82e54f0192b1a8e43120ff912b4a008c11e',
    checkpoints: [
      {
        stage: 'Registered',
        timestamp: '2026-12-18 07:40 IST',
        locationName: 'Krishnanagar Procurement Hub',
        custodian: 'Nadia Mandi Board (PROCUREMENT)',
        walletAddress: '0x42c1...89a11',
        lat: 23.4010,
        lng: 88.5015,
        weightKg: 1200,
        txHash: '0x3c91a82e...8c11e',
        note: '1,200 kg Parboiled Rice lot registered & verified.',
        verified: true,
      },
      {
        stage: 'InTransit',
        timestamp: '2026-12-18 17:45 IST',
        locationName: 'Ranaghat-Chakdaha Corridor',
        custodian: 'Bengal Agro Logistics (DISTRIBUTOR)',
        walletAddress: '0x88e2...31d77',
        lat: 23.1756,
        lng: 88.5661,
        weightKg: 1196,
        txHash: '0x89bc114a...22e19',
        note: 'Within tolerance (4 kg / 0.33% < 1.0% threshold).',
        verified: true,
      },
    ],
  },
  {
    lotId: 'LOT-2026-01003',
    commodity: 'Finger Millet (Ragi)',
    variety: 'GPU-28',
    quantityDispKg: 1000,
    quantityRecKg: 991.5,
    stage: 'InTransit',
    originName: 'Barrackpore Grain Terminal',
    depotName: 'Kanchrapara Sub-Depot',
    fpsName: 'Bongaon FPS Outlet #21',
    vehicleId: 'WB-25-C-1904',
    driverName: 'Tapas Das',
    driverPhoneMasked: '+91-97XXX-XX904',
    routeWaypoints: [
      [22.7674, 88.3883], // Barrackpore
      [22.8510, 88.4590], // Habra Rd
      [22.9450, 88.5620], // Habra
      [23.0410, 88.8310], // Bongaon FPS
    ],
    routeProgress: 0.55,
    speedKmh: 18,
    etaMinutes: 58,
    distanceTotalKm: 61.0,
    moisturePct: 14.8,
    tempCelsius: 31.2,
    sealStatus: 'TAMPER_ALERT',
    sealId: 'SEAL-WB-25190',
    evidenceCompletenessCe: 0.67,
    gatRiskScore: 0.87,
    hybridDecision: 'REVIEW',
    alertReason:
      'Edge-Aware GAT flagged sub-tolerance skimming pattern (0.85% gap, rule_flag=0) + unexpected 34-min halt & low Ce=0.67.',
    offlineQueued: true,
    commitmentHash: '0xaa74f901bc331209e4120088a12cc99012f3418b',
    checkpoints: [
      {
        stage: 'Registered',
        timestamp: '2026-12-18 08:10 IST',
        locationName: 'Barrackpore Grain Terminal',
        custodian: 'Barrackpore Procurement (PROCUREMENT)',
        walletAddress: '0x19d4...71b02',
        lat: 22.7674,
        lng: 88.3883,
        weightKg: 1000,
        txHash: '0xaa74f901...3418b',
        note: 'Initial dispatch 1,000 kg.',
        verified: true,
      },
      {
        stage: 'InTransit',
        timestamp: '2026-12-18 18:05 IST',
        locationName: 'NH-112 Near Habra (Unscheduled Stop)',
        custodian: 'Eastern Carrier #19 (DISTRIBUTOR)',
        walletAddress: '0x55a8...04e19',
        lat: 22.9450,
        lng: 88.5620,
        weightKg: 991.5,
        txHash: 'OFFLINE-HASH-CHAIN-#42',
        note: 'Seal check mismatch & moisture 14.8%. Queued offline; GAT score p_ij = 0.87 (>= 0.55).',
        verified: false,
      },
    ],
  },
  {
    lotId: 'LOT-2026-01004',
    commodity: 'Jowar (Sorghum)',
    variety: 'M35-1',
    quantityDispKg: 800,
    quantityRecKg: 799,
    stage: 'Distributed',
    originName: 'Kalyani Mandi',
    depotName: 'Kalyani Central FCI Warehouse',
    fpsName: 'Kalyani Ward-7 FPS #02',
    vehicleId: 'WB-23-T-1108',
    driverName: 'Arjun Roy',
    driverPhoneMasked: '+91-91XXX-XX108',
    routeWaypoints: [
      [22.9820, 88.4580],
      [22.9751, 88.4345],
      [22.9705, 88.4495],
    ],
    routeProgress: 1.0,
    speedKmh: 0,
    etaMinutes: 0,
    distanceTotalKm: 6.8,
    moisturePct: 10.9,
    tempCelsius: 25.5,
    sealStatus: 'INTACT',
    sealId: 'SEAL-WB-23110',
    evidenceCompletenessCe: 1.0,
    gatRiskScore: 0.04,
    hybridDecision: 'ACCEPT',
    offlineQueued: false,
    commitmentHash: '0x71bc8200ef912345610ab239011def44109823aa',
    checkpoints: [
      {
        stage: 'Registered',
        timestamp: '2026-12-17 10:00 IST',
        locationName: 'Kalyani Mandi',
        custodian: 'Kalyani Farmers Guild',
        walletAddress: '0x01a3...3614f',
        lat: 22.9820,
        lng: 88.4580,
        weightKg: 800,
        txHash: '0x71bc8200...9823aa',
        note: 'Lot registered on-chain.',
        verified: true,
      },
      {
        stage: 'Received',
        timestamp: '2026-12-17 13:20 IST',
        locationName: 'Kalyani Central FCI Warehouse',
        custodian: 'Kalyani Depot',
        walletAddress: '0x7b21...91e04',
        lat: 22.9751,
        lng: 88.4345,
        weightKg: 799,
        txHash: '0x99de1022...11ab04',
        note: 'Received 799 kg (0.12% benign scale variance).',
        verified: true,
      },
      {
        stage: 'Distributed',
        timestamp: '2026-12-18 11:45 IST',
        locationName: 'Kalyani Ward-7 FPS #02',
        custodian: 'FPS-002 Officer',
        walletAddress: '0x33f9...81c22',
        lat: 22.9705,
        lng: 88.4495,
        weightKg: 799,
        txHash: '0x51ac7721...99f102',
        note: 'Single-use entitlement hashes redeemed. Zero PII on-chain.',
        verified: true,
      },
    ],
  },
];

export function interpolateLatLng(waypoints: [number, number][], progress: number): [number, number] {
  if (!waypoints.length) return [22.9751, 88.4345];
  if (waypoints.length === 1 || progress <= 0) return waypoints[0];
  if (progress >= 1) return waypoints[waypoints.length - 1];

  const totalSegs = waypoints.length - 1;
  const scaled = progress * totalSegs;
  const idx = Math.min(Math.floor(scaled), totalSegs - 1);
  const localT = scaled - idx;
  const [lat1, lng1] = waypoints[idx];
  const [lat2, lng2] = waypoints[idx + 1];
  return [lat1 + (lat2 - lat1) * localT, lng1 + (lng2 - lng1) * localT];
}

export function loadTrackedLots(): TrackedLot[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const baseLots: TrackedLot[] = raw ? JSON.parse(raw) : DEFAULT_TRACKED_LOTS;

    // Also merge any new lots registered in FarmerDashboard local fallback
    const localCropsRaw = localStorage.getItem('hl_local_db_crops');
    if (localCropsRaw) {
      const crops = JSON.parse(localCropsRaw) as any[];
      const existingIds = new Set(baseLots.map((l) => l.lotId));
      const extras: TrackedLot[] = crops
        .filter((c) => !existingIds.has(`LOT-${String(c.id).slice(0, 8).toUpperCase()}`))
        .slice(0, 5)
        .map((c, idx) => {
          const id = `LOT-${String(c.id).slice(0, 8).toUpperCase()}`;
          const qty = Number(c.quantity) || 100;
          return {
            lotId: id,
            commodity: c.name || 'Registered Produce',
            variety: c.description || 'Standard PDS Lot',
            quantityDispKg: qty,
            quantityRecKg: qty,
            stage: c.status === 'in_transit' ? 'InTransit' : 'Registered',
            originName: c.location || 'Naihati Mandi',
            depotName: 'Kalyani Central FCI Warehouse',
            fpsName: 'Kalyani FPS #05',
            vehicleId: `WB-23-L-${1020 + idx}`,
            driverName: 'Registered Carrier',
            driverPhoneMasked: '+91-98XXX-XX020',
            routeWaypoints: [
              [22.891, 88.425],
              [22.9751, 88.4345],
              [23.012, 88.491],
            ],
            routeProgress: c.status === 'in_transit' ? 0.45 : 0.0,
            speedKmh: c.status === 'in_transit' ? 42 : 0,
            etaMinutes: c.status === 'in_transit' ? 22 : 45,
            distanceTotalKm: 18.5,
            moisturePct: 11.5,
            tempCelsius: 26.2,
            sealStatus: 'INTACT',
            sealId: `SEAL-HL-${100 + idx}`,
            evidenceCompletenessCe: 1.0,
            gatRiskScore: 0.05,
            hybridDecision: 'ACCEPT',
            offlineQueued: false,
            commitmentHash: `0x${String(c.id).replace(/-/g, '').slice(0, 32)}`,
            checkpoints: [
              {
                stage: 'Registered',
                timestamp: new Date(c.created_at || Date.now()).toLocaleString(),
                locationName: c.location || 'Naihati Mandi',
                custodian: 'Farmer / Mandi (FARMER)',
                walletAddress: '0x01a3...3614f',
                lat: 22.891,
                lng: 88.425,
                weightKg: qty,
                txHash: '0x901bfbd0...531a9',
                note: 'Registered via Farmer Dashboard & synced to Live Tracker.',
                verified: true,
              },
            ],
          };
        });
      return [...extras, ...baseLots];
    }

    return baseLots;
  } catch {
    return DEFAULT_TRACKED_LOTS;
  }
}

export function saveTrackedLots(lots: TrackedLot[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lots));
  } catch {
    // ignore
  }
}
