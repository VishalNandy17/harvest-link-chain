import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  Gauge,
  MapPin,
  Navigation,
  Package,
  Pause,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Thermometer,
  Truck,
  Droplets,
  ArrowRight,
  Lock,
  Unlock,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import { LiveFleetMap } from '@/components/LiveFleetMap';
import { OfflineQueueManager } from '@/lib/offlineQueue';
import {
  DEFAULT_TRACKED_LOTS,
  LOT_STAGE_ORDER,
  TrackedLot,
  interpolateLatLng,
  loadTrackedLots,
  saveTrackedLots,
} from '@/lib/trackingStore';
import { downloadVerificationCertificate } from '@/lib/certificate';

const HANDOVER_12_FIELDS = [
  'Sender Identity',
  'Receiver Identity',
  'Shipment ID',
  'Vehicle / Carrier',
  'Seal / Label ID',
  'Dispatch Quantity (kg)',
  'Receipt Quantity (kg)',
  'Weighment Record',
  'Inspection Result',
  'Capture Time',
  'Document Hash',
  'Receiver Signature',
];

export default function LiveTracking() {
  const [lots, setLots] = useState<TrackedLot[]>(() => loadTrackedLots());
  const [selectedLotId, setSelectedLotId] = useState<string>(() => loadTrackedLots()[0]?.lotId || '');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'IN_TRANSIT' | 'DELIVERED' | 'ALERT'>('ALL');
  const [liveGpsActive, setLiveGpsActive] = useState(true);

  const selectedLot = useMemo(
    () => lots.find((l) => l.lotId === selectedLotId) || lots[0],
    [lots, selectedLotId]
  );

  // Real-time GPS simulation tick every 1.5 seconds for InTransit vehicles
  useEffect(() => {
    if (!liveGpsActive) return;

    const timer = setInterval(() => {
      setLots((prev) => {
        const updated = prev.map((lot) => {
          if (lot.stage !== 'InTransit' || lot.routeProgress >= 1) return lot;
          const step = lot.hybridDecision === 'REVIEW' ? 0.004 : 0.014;
          const nextProg = Math.min(1, Number((lot.routeProgress + step).toFixed(3)));
          const remainingKm = lot.distanceTotalKm * (1 - nextProg);
          const speed = lot.hybridDecision === 'REVIEW' ? 16 : Math.max(32, Math.min(58, lot.speedKmh + (Math.random() * 4 - 2)));
          const eta = nextProg >= 1 ? 0 : Math.max(1, Math.round((remainingKm / Math.max(speed, 15)) * 60));

          return {
            ...lot,
            routeProgress: nextProg,
            speedKmh: Math.round(speed),
            etaMinutes: eta,
          };
        });
        saveTrackedLots(updated);
        return updated;
      });
    }, 1500);

    return () => clearInterval(timer);
  }, [liveGpsActive]);

  const filteredLots = useMemo(() => {
    return lots.filter((l) => {
      const q = search.trim().toLowerCase();
      const matchesQuery =
        !q ||
        l.lotId.toLowerCase().includes(q) ||
        l.commodity.toLowerCase().includes(q) ||
        l.vehicleId.toLowerCase().includes(q) ||
        l.fpsName.toLowerCase().includes(q);
      if (!matchesQuery) return false;

      if (filter === 'IN_TRANSIT') return l.stage === 'InTransit';
      if (filter === 'DELIVERED') return l.stage === 'Distributed';
      if (filter === 'ALERT') return l.hybridDecision === 'REVIEW' || l.sealStatus === 'TAMPER_ALERT';
      return true;
    });
  }, [lots, search, filter]);

  const handleAdvanceStage = (lotId: string) => {
    setLots((prev) => {
      const next = prev.map((lot) => {
        if (lot.lotId !== lotId) return lot;
        const currIdx = LOT_STAGE_ORDER.indexOf(lot.stage);
        if (currIdx >= LOT_STAGE_ORDER.length - 1) return lot;

        const nextStage = LOT_STAGE_ORDER[currIdx + 1];
        const nextProgress =
          nextStage === 'Registered' || nextStage === 'Split'
            ? 0.1
            : nextStage === 'InTransit'
            ? Math.max(0.35, lot.routeProgress)
            : 1.0;

        const [lat, lng] = interpolateLatLng(lot.routeWaypoints, nextProgress);
        const locationMap: Record<string, string> = {
          Split: lot.depotName,
          InTransit: `En route to ${lot.fpsName}`,
          Received: lot.depotName,
          Allocated: lot.fpsName,
          EntitlementIssued: lot.fpsName,
          Distributed: lot.fpsName,
        };

        const newCheckpoint = {
          stage: nextStage,
          timestamp: new Date().toLocaleString('en-IN', { hour12: false }) + ' IST',
          locationName: locationMap[nextStage] || lot.fpsName,
          custodian: `${nextStage} Operator`,
          walletAddress: '0x7b21...91e04',
          lat,
          lng,
          weightKg: lot.quantityRecKg,
          txHash: `0x${Math.random().toString(16).slice(2, 10)}...${Math.random().toString(16).slice(2, 7)}`,
          note: `Transitioned to ${nextStage} with verified commitment & receipt check.`,
          verified: true,
        };

        toast({
          title: `${lot.lotId} → ${nextStage}`,
          description: `Checkpoint recorded at ${newCheckpoint.locationName} and queued to PDS G2 hash-chain.`,
        });

        void OfflineQueueManager.enqueueTrackingSyncEvent(
          lot.vehicleId || 'TRACKER-NODE',
          {
            source: 'LIVE_TRACKING',
            eventType: 'STAGE_ADVANCE',
            lotId: lot.lotId,
            commodity: lot.commodity,
            stage: nextStage,
            location: newCheckpoint.locationName,
            weightKg: lot.quantityRecKg,
            lat,
            lng,
          },
          'VALIDATED'
        );

        return {
          ...lot,
          stage: nextStage,
          routeProgress: nextProgress,
          speedKmh: nextStage === 'InTransit' ? 46 : 0,
          etaMinutes: nextStage === 'InTransit' ? 18 : 0,
          checkpoints: [...lot.checkpoints, newCheckpoint],
        };
      });
      saveTrackedLots(next);
      return next;
    });
  };

  const handleSimulateAlert = (lotId: string) => {
    setLots((prev) => {
      const next = prev.map((lot) => {
        if (lot.lotId !== lotId) return lot;
        const nextRec = Number((lot.quantityDispKg * 0.9918).toFixed(2));
        return {
          ...lot,
          quantityRecKg: nextRec,
          moisturePct: 15.1,
          sealStatus: 'TAMPER_ALERT' as const,
          evidenceCompletenessCe: 0.67,
          gatRiskScore: 0.91,
          hybridDecision: 'REVIEW' as const,
          alertReason:
            'Simulated A5/A7 anomaly: Electronic seal mismatch + 0.82% sub-tolerance gap (rule_flag=0) flagged by Edge-Aware GAT (p_ij=0.91).',
        };
      });
      saveTrackedLots(next);
      return next;
    });
    void OfflineQueueManager.enqueueTrackingSyncEvent(
      'EDGE-GAT-SENTINEL',
      {
        source: 'LIVE_TRACKING',
        eventType: 'ANOMALY_ALERT',
        lotId,
        attackFamily: 'A5_SealMismatch / A7_SubToleranceSkim',
        gatScore: 0.91,
        decision: 'REVIEW',
      },
      'QUARANTINED',
      'Flagged from /tracking: Electronic seal mismatch + 0.82% sub-tolerance gap (p_ij=0.91).'
    );
    toast({
      title: 'Anomaly Flagged for Human Review',
      description: `${lotId} triggered Edge-Aware GAT alert (p_ij = 0.91 >= 0.55) & quarantined in PDS G2.`,
      variant: 'destructive',
    });
  };

  const handleResetDemo = () => {
    localStorage.removeItem('hl_live_tracking_lots_v1');
    setLots(DEFAULT_TRACKED_LOTS);
    setSelectedLotId(DEFAULT_TRACKED_LOTS[0].lotId);
    toast({ title: 'Demo Telemetry Reset', description: 'Restored default PDS fleet & lot routes.' });
  };

  const handleExportAuditTrail = () => {
    if (!selectedLot) return;
    const blob = new Blob([JSON.stringify(selectedLot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedLot.lotId}_audit_trail.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const inTransitCount = lots.filter((l) => l.stage === 'InTransit').length;
  const alertCount = lots.filter((l) => l.hybridDecision === 'REVIEW' || l.sealStatus === 'TAMPER_ALERT').length;
  const avgCe = lots.length
    ? (lots.reduce((acc, l) => acc + l.evidenceCompletenessCe, 0) / lots.length).toFixed(2)
    : '1.00';

  const currentGps = selectedLot
    ? interpolateLatLng(selectedLot.routeWaypoints, selectedLot.routeProgress)
    : [22.9751, 88.4345];

  const validFieldCount = selectedLot ? Math.round(selectedLot.evidenceCompletenessCe * 12) : 12;

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Navigation className="text-emerald-700" size={24} />
            Live Parcel-Style Lot Tracking &amp; Fleet GPS Map
          </h1>
          <p className="text-sm text-slate-600">
            Real-time custody status, live vehicle coordinates, moisture/seal telemetry, and Edge-Aware GAT risk scoring.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={liveGpsActive ? 'default' : 'outline'}
            size="sm"
            onClick={() => setLiveGpsActive((v) => !v)}
            className={liveGpsActive ? 'bg-emerald-700 hover:bg-emerald-800' : ''}
          >
            {liveGpsActive ? <Pause size={14} className="mr-1.5" /> : <Play size={14} className="mr-1.5" />}
            {liveGpsActive ? 'Live GPS: ON' : 'Live GPS: PAUSED'}
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportAuditTrail}>
            <Download size={14} className="mr-1.5" />
            Export Audit JSON
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (!selectedLot) return;
              downloadVerificationCertificate({
                lotId: selectedLot.lotId,
                productName: `${selectedLot.commodity} (${selectedLot.variety})`,
                quantity: `${selectedLot.quantityRecKg} kg`,
                source: `${selectedLot.originName} -> ${selectedLot.depotName} -> ${selectedLot.fpsName}`,
                purchaseDate: selectedLot.checkpoints[selectedLot.checkpoints.length - 1]?.timestamp || new Date().toLocaleDateString(),
                commitmentHash: selectedLot.commitmentHash,
                farmTx: selectedLot.checkpoints[0]?.txHash,
                distributorTx: selectedLot.checkpoints[1]?.txHash,
                retailTx: selectedLot.checkpoints[2]?.txHash,
              });
              toast({
                title: 'Certificate Downloaded',
                description: `Verification certificate saved for ${selectedLot.lotId}.`,
              });
            }}
          >
            <FileCheck2 size={14} className="mr-1.5" />
            Download Certificate
          </Button>
          <Button variant="outline" size="sm" onClick={handleResetDemo}>
            <RotateCcw size={14} className="mr-1.5" />
            Reset Demo
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500 font-medium">Tracked PDS Lots</div>
              <div className="text-2xl font-bold text-slate-900">{lots.length}</div>
            </div>
            <Package className="text-emerald-700" size={26} />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500 font-medium">Vehicles In Transit</div>
              <div className="text-2xl font-bold text-blue-700">{inTransitCount}</div>
            </div>
            <Truck className="text-blue-600" size={26} />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500 font-medium">Mean Evidence (Ce)</div>
              <div className="text-2xl font-bold text-emerald-700">{avgCe}</div>
            </div>
            <FileCheck2 className="text-emerald-600" size={26} />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500 font-medium">GAT Review Alerts</div>
              <div className="text-2xl font-bold text-red-600">{alertCount}</div>
            </div>
            <ShieldAlert className="text-red-600" size={26} />
          </CardContent>
        </Card>
      </div>

      {/* Main Split: Lot Queue (Left) + Live Map & Parcel Timeline (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Searchable Lot List */}
        <Card className="lg:col-span-4 flex flex-col">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Active Supply-Chain Lots</CardTitle>
            <div className="relative mt-2">
              <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search lot ID, commodity, truck..."
                className="pl-8 h-8 text-xs"
              />
            </div>
            <div className="flex flex-wrap gap-1 pt-2">
              {(['ALL', 'IN_TRANSIT', 'DELIVERED', 'ALERT'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                    filter === tab
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab.replace('_', ' ')}
                </button>
              ))}
            </div>
          </CardHeader>

          <CardContent className="space-y-2.5 overflow-y-auto max-h-[680px]">
            {filteredLots.map((lot) => {
              const isSelected = selectedLot?.lotId === lot.lotId;
              const isAlert = lot.hybridDecision === 'REVIEW' || lot.sealStatus === 'TAMPER_ALERT';
              return (
                <div
                  key={lot.lotId}
                  onClick={() => setSelectedLotId(lot.lotId)}
                  className={`cursor-pointer rounded-xl border p-3 transition-all ${
                    isSelected
                      ? 'border-emerald-600 bg-emerald-50/70 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-slate-900">{lot.lotId}</span>
                    <Badge
                      variant={isAlert ? 'destructive' : 'secondary'}
                      className={
                        !isAlert && lot.stage === 'Distributed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : !isAlert
                          ? 'bg-blue-100 text-blue-800'
                          : ''
                      }
                    >
                      {lot.stage}
                    </Badge>
                  </div>

                  <div className="text-xs font-medium text-slate-700 mt-1">
                    {lot.commodity} &bull; {lot.quantityDispKg} kg
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                    {lot.originName} &rarr; {lot.fpsName}
                  </div>

                  {/* Mini Progress Bar */}
                  <div className="mt-2.5">
                    <div className="flex justify-between text-[10px] text-slate-500 mb-1">
                      <span>🚚 {lot.vehicleId}</span>
                      <span>
                        {lot.stage === 'Distributed'
                          ? 'Delivered'
                          : `ETA ${lot.etaMinutes} min (${Math.round(lot.routeProgress * 100)}%)`}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-500 ${
                          isAlert ? 'bg-red-500' : lot.stage === 'Distributed' ? 'bg-emerald-600' : 'bg-blue-600'
                        }`}
                        style={{ width: `${Math.round(lot.routeProgress * 100)}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-between text-[10px]">
                    <span className={isAlert ? 'text-red-700 font-semibold' : 'text-emerald-700 font-semibold'}>
                      GAT: {lot.hybridDecision} (p={lot.gatRiskScore.toFixed(2)})
                    </span>
                    <span className="text-slate-500">Ce: {lot.evidenceCompletenessCe.toFixed(2)}</span>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Right: Live Map, Telemetry, Parcel Stepper, & Checkpoints */}
        {selectedLot && (
          <div className="lg:col-span-8 space-y-4">
            {/* Alert Banner if flagged */}
            {(selectedLot.hybridDecision === 'REVIEW' || selectedLot.sealStatus === 'TAMPER_ALERT') && (
              <div className="rounded-xl border border-red-300 bg-red-50 p-3.5 flex items-start gap-3">
                <AlertTriangle className="text-red-600 shrink-0 mt-0.5" size={20} />
                <div className="text-xs text-red-900">
                  <div className="font-bold text-sm">Hybrid Control Loop: Flagged for Human Review (REVIEW)</div>
                  <p className="mt-0.5">{selectedLot.alertReason}</p>
                </div>
              </div>
            )}

            {/* Map Card */}
            <Card>
              <CardHeader className="pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <MapPin size={17} className="text-emerald-700" />
                    Live GPS Route: {selectedLot.lotId} ({selectedLot.vehicleId})
                  </CardTitle>
                  <CardDescription className="text-xs">
                    GPS: {currentGps[0].toFixed(4)}° N, {currentGps[1].toFixed(4)}° E &bull; Driver:{' '}
                    {selectedLot.driverName} ({selectedLot.driverPhoneMasked})
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleAdvanceStage(selectedLot.lotId)}
                    disabled={selectedLot.stage === 'Distributed'}
                  >
                    Advance Stage <ArrowRight size={14} className="ml-1" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-amber-300 text-amber-800 hover:bg-amber-50"
                    onClick={() => handleSimulateAlert(selectedLot.lotId)}
                  >
                    <ShieldAlert size={14} className="mr-1" />
                    Simulate Skim/Seal Alert
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-3">
                <LiveFleetMap
                  lots={lots}
                  selectedLotId={selectedLot.lotId}
                  onSelectLot={setSelectedLotId}
                />

                {/* Live Telemetry Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 pt-1">
                  <div className="rounded-lg bg-slate-50 border p-2.5">
                    <div className="text-[10px] text-slate-500 flex items-center gap-1">
                      <Gauge size={12} /> Speed
                    </div>
                    <div className="text-sm font-bold text-slate-900">{selectedLot.speedKmh} km/h</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 border p-2.5">
                    <div className="text-[10px] text-slate-500 flex items-center gap-1">
                      <Clock size={12} /> ETA
                    </div>
                    <div className="text-sm font-bold text-slate-900">
                      {selectedLot.stage === 'Distributed' ? 'Arrived' : `${selectedLot.etaMinutes} min`}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 border p-2.5">
                    <div className="text-[10px] text-slate-500 flex items-center gap-1">
                      <Droplets size={12} /> Moisture
                    </div>
                    <div
                      className={`text-sm font-bold ${
                        selectedLot.moisturePct > 14 ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {selectedLot.moisturePct}%
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 border p-2.5">
                    <div className="text-[10px] text-slate-500 flex items-center gap-1">
                      <Thermometer size={12} /> Temp
                    </div>
                    <div className="text-sm font-bold text-slate-900">{selectedLot.tempCelsius}°C</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 border p-2.5">
                    <div className="text-[10px] text-slate-500 flex items-center gap-1">
                      {selectedLot.sealStatus === 'INTACT' ? <Lock size={12} /> : <Unlock size={12} />} Seal
                    </div>
                    <div
                      className={`text-xs font-bold mt-0.5 ${
                        selectedLot.sealStatus === 'INTACT' ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {selectedLot.sealStatus}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 border p-2.5">
                    <div className="text-[10px] text-slate-500 flex items-center gap-1">
                      <ShieldCheck size={12} /> GAT Risk
                    </div>
                    <div
                      className={`text-sm font-bold ${
                        selectedLot.gatRiskScore >= 0.55 ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {selectedLot.gatRiskScore.toFixed(2)} ({selectedLot.hybridDecision})
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Parcel-Style 7-Stage Lifecycle Bar */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Parcel Custody Lifecycle (Smart-Contract State Machine)</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
                  {LOT_STAGE_ORDER.map((st, idx) => {
                    const currIdx = LOT_STAGE_ORDER.indexOf(selectedLot.stage);
                    const done = idx <= currIdx;
                    const current = idx === currIdx;
                    return (
                      <div
                        key={st}
                        className={`rounded-lg border p-2 text-center transition ${
                          current
                            ? 'bg-emerald-700 text-white border-emerald-800 shadow-sm'
                            : done
                            ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                            : 'bg-slate-50 text-slate-400 border-slate-200'
                        }`}
                      >
                        <div className="text-[10px] font-bold">Stage {idx + 1}</div>
                        <div className="text-[11px] font-semibold mt-0.5 truncate">{st}</div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            {/* Bottom Grid: Checkpoint Timeline + 12-Field Handover Checklist */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Vertical Parcel Checkpoint History */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Custody Checkpoints &amp; On-Chain Proofs</CardTitle>
                  <CardDescription className="text-xs">
                    Commitment: <span className="font-mono">{selectedLot.commitmentHash.slice(0, 18)}...</span>
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {[...selectedLot.checkpoints].reverse().map((cp, idx) => (
                    <div key={idx} className="relative pl-5 border-l-2 border-emerald-500 pb-2 last:pb-0">
                      <span
                        className={`absolute -left-[7px] top-1 w-3 h-3 rounded-full border-2 border-white ${
                          cp.verified ? 'bg-emerald-600' : 'bg-amber-500'
                        }`}
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">{cp.stage}</span>
                        <span className="text-[10px] text-slate-500">{cp.timestamp}</span>
                      </div>
                      <div className="text-xs font-medium text-slate-700">{cp.locationName}</div>
                      <div className="text-[11px] text-slate-500">
                        {cp.custodian} &bull; {cp.weightKg} kg
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5">{cp.note}</div>
                      <div className="text-[10px] font-mono text-emerald-700 mt-0.5">
                        TX: {cp.txHash} {cp.verified ? '✓ Confirmed' : '⏳ Offline Hash-Chain'}
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>

              {/* 12-Field Handover Evidence Completeness */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center justify-between">
                    <span>12-Field Handover Evidence (G3)</span>
                    <Badge
                      variant={selectedLot.evidenceCompletenessCe >= 0.85 ? 'secondary' : 'destructive'}
                      className={
                        selectedLot.evidenceCompletenessCe >= 0.85 ? 'bg-emerald-100 text-emerald-800' : ''
                      }
                    >
                      Ce = {selectedLot.evidenceCompletenessCe.toFixed(2)} ({validFieldCount}/12)
                    </Badge>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Screening threshold: Ce &lt; 0.85 triggers pre-GAT inspection review.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 gap-1.5">
                    {HANDOVER_12_FIELDS.map((field, idx) => {
                      const ok = idx < validFieldCount;
                      return (
                        <div
                          key={field}
                          className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-[11px] ${
                            ok
                              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                              : 'bg-red-50 border-red-200 text-red-800'
                          }`}
                        >
                          {ok ? (
                            <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                          ) : (
                            <AlertTriangle size={13} className="text-red-600 shrink-0" />
                          )}
                          <span className="truncate">{field}</span>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
