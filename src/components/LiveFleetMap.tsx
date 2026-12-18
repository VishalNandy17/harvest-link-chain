import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { TrackedLot, interpolateLatLng } from '@/lib/trackingStore';

interface LiveFleetMapProps {
  lots: TrackedLot[];
  selectedLotId: string;
  onSelectLot: (lotId: string) => void;
}

export function LiveFleetMap({ lots, selectedLotId, onSelectLot }: LiveFleetMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [23.02, 88.50],
      zoom: 10,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Re-render routes and live truck markers whenever lots or selection changes
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    lots.forEach((lot) => {
      const isSelected = lot.lotId === selectedLotId;
      const isAlert = lot.hybridDecision === 'REVIEW' || lot.sealStatus === 'TAMPER_ALERT';
      const color = isAlert ? '#dc2626' : lot.stage === 'Distributed' ? '#059669' : '#2563eb';
      const currentPos = interpolateLatLng(lot.routeWaypoints, lot.routeProgress);

      // Draw full planned route (dashed)
      L.polyline(lot.routeWaypoints, {
        color,
        weight: isSelected ? 4 : 2,
        opacity: isSelected ? 0.45 : 0.25,
        dashArray: '6, 6',
      }).addTo(group);

      // Draw traveled segment up to current truck position (solid)
      if (lot.routeProgress > 0 && lot.routeWaypoints.length > 1) {
        const totalSegs = lot.routeWaypoints.length - 1;
        const scaled = lot.routeProgress * totalSegs;
        const idx = Math.min(Math.floor(scaled), totalSegs - 1);
        const traveledPoints: [number, number][] = [
          ...lot.routeWaypoints.slice(0, idx + 1),
          currentPos,
        ];
        L.polyline(traveledPoints, {
          color,
          weight: isSelected ? 5 : 3,
          opacity: isSelected ? 0.95 : 0.6,
        }).addTo(group);
      }

      // Origin & Destination pins for selected lot
      if (isSelected && lot.routeWaypoints.length >= 2) {
        const startPt = lot.routeWaypoints[0];
        const endPt = lot.routeWaypoints[lot.routeWaypoints.length - 1];

        L.circleMarker(startPt, {
          radius: 7,
          color: '#065f46',
          fillColor: '#10b981',
          fillOpacity: 1,
          weight: 2,
        })
          .bindTooltip(`Origin: ${lot.originName}`, { direction: 'top' })
          .addTo(group);

        L.circleMarker(endPt, {
          radius: 7,
          color: '#1e3a8a',
          fillColor: '#3b82f6',
          fillOpacity: 1,
          weight: 2,
        })
          .bindTooltip(`Destination: ${lot.fpsName}`, { direction: 'top' })
          .addTo(group);
      }

      // Live vehicle / status marker
      const badgeBg = isAlert ? '#dc2626' : lot.stage === 'Distributed' ? '#059669' : '#0f766e';
      const ring = isSelected ? 'box-shadow: 0 0 0 4px rgba(16,185,129,0.35);' : '';
      const iconHtml = `
        <div style="
          display:flex;align-items:center;gap:4px;
          background:${badgeBg};color:#fff;
          padding:3px 7px;border-radius:9999px;
          font-size:11px;font-weight:700;white-space:nowrap;
          border:2px solid #fff;${ring}
        ">
          <span>${lot.stage === 'Distributed' ? '✓' : '🚚'}</span>
          <span>${lot.vehicleId}</span>
        </div>
      `;

      const truckIcon = L.divIcon({
        html: iconHtml,
        className: '',
        iconSize: [96, 26],
        iconAnchor: [48, 13],
      });

      const marker = L.marker(currentPos, { icon: truckIcon }).addTo(group);
      marker.bindPopup(`
        <div style="font-family:sans-serif;min-width:190px;font-size:12px;">
          <div style="font-weight:700;color:#0f172a;margin-bottom:3px;">${lot.lotId} — ${lot.commodity}</div>
          <div><b>Stage:</b> ${lot.stage} (${Math.round(lot.routeProgress * 100)}%)</div>
          <div><b>Vehicle:</b> ${lot.vehicleId} (${lot.speedKmh} km/h)</div>
          <div><b>ETA:</b> ${lot.etaMinutes} min &bull; <b>Seal:</b> ${lot.sealStatus}</div>
          <div><b>Moisture:</b> ${lot.moisturePct}% &bull; <b>GAT Score:</b> ${lot.gatRiskScore.toFixed(2)}</div>
        </div>
      `);
      marker.on('click', () => onSelectLot(lot.lotId));
    });
  }, [lots, selectedLotId, onSelectLot]);

  // Smoothly pan to selected lot when selection changes
  useEffect(() => {
    const map = mapRef.current;
    const lot = lots.find((l) => l.lotId === selectedLotId);
    if (!map || !lot) return;
    const pos = interpolateLatLng(lot.routeWaypoints, lot.routeProgress);
    map.panTo(pos, { animate: true });
  }, [selectedLotId]);

  return (
    <div
      ref={containerRef}
      className="w-full h-[380px] rounded-xl border border-slate-200 overflow-hidden z-0 bg-slate-100"
    />
  );
}
