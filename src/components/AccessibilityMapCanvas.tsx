import React, { useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import L from 'leaflet';
import { Layers } from 'lucide-react';
import { PUNE_CENTER } from '../domain/seedData';
import {
  SEGMENT_STATUS_META,
  type AccessibilityReport,
  type CandidateRoute,
  type RouteSegment,
} from '../types/rastiq';

export interface AccessibilityMapCanvasProps {
  segments: RouteSegment[];
  reports: AccessibilityReport[];
  selectedReportId?: string | null;
  selectedSegmentId?: string | null;
  onSelectReport?: (report: AccessibilityReport) => void;
  onSelectSegment?: (segment: RouteSegment) => void;
  highlightedRoutes?: CandidateRoute[];
  activeRouteId?: string | null;
  center?: { lat: number; lng: number };
  zoom?: number;
  pickMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onPickCoords?: (coords: { lat: number; lng: number }) => void;
  heightClass?: string;
}

const REPORT_MARKER_COLOR = (report: AccessibilityReport): string => {
  if (report.reportStatus === 'resolved') return '#32B89A';
  if (report.verificationStatus === 'under_verification' || report.verificationStatus === 'unverified') {
    return '#4778E8';
  }
  if (report.temporaryOrPermanent === 'temporary') return '#E8A43B';
  return '#DC5B61';
};

// --- Google Maps Polylines Sub-Component ---
const GooglePolylinesLayer: React.FC<{
  segments: RouteSegment[];
  selectedSegmentId?: string | null;
  onSelectSegment?: (segment: RouteSegment) => void;
  highlightedRoutes?: CandidateRoute[];
  activeRouteId?: string | null;
}> = ({
  segments,
  selectedSegmentId,
  onSelectSegment,
  highlightedRoutes,
  activeRouteId,
}) => {
  const map = useMap();

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;

    const overlays: google.maps.Polyline[] = [];

    // Draw Living Accessibility Graph segments
    for (const seg of segments) {
      const meta = SEGMENT_STATUS_META[seg.accessibilityStatus];
      const isSelected = seg.id === selectedSegmentId;
      const isDashed =
        seg.accessibilityStatus === 'unknown' ||
        seg.accessibilityStatus === 'under_verification';

      const poly = new google.maps.Polyline({
        path: [
          { lat: seg.startLatitude, lng: seg.startLongitude },
          { lat: seg.endLatitude, lng: seg.endLongitude },
        ],
        geodesic: true,
        strokeColor: meta.colorHex,
        strokeOpacity: isDashed ? 0 : isSelected ? 1 : 0.82,
        strokeWeight: isSelected ? 7 : 5,
        icons: isDashed
          ? [
              {
                icon: {
                  path: 'M 0,-1 0,1',
                  strokeOpacity: 0.9,
                  scale: isSelected ? 4 : 3,
                  strokeColor: meta.colorHex,
                },
                offset: '0',
                repeat: '14px',
              },
            ]
          : undefined,
        map,
        zIndex: isSelected ? 20 : 10,
      });

      if (onSelectSegment) {
        poly.addListener('click', () => onSelectSegment(seg));
      }
      overlays.push(poly);
    }

    // Draw Candidate Comparison Routes if provided
    if (highlightedRoutes && highlightedRoutes.length > 0) {
      for (const route of highlightedRoutes) {
        const isActive = route.id === activeRouteId;
        const poly = new google.maps.Polyline({
          path: route.pathCoordinates,
          geodesic: true,
          strokeColor: isActive ? '#252C67' : '#4778E8',
          strokeOpacity: isActive ? 0.95 : 0.45,
          strokeWeight: isActive ? 8 : 5,
          map,
          zIndex: isActive ? 35 : 25,
        });
        overlays.push(poly);
      }
    }

    return () => {
      overlays.forEach((p) => p.setMap(null));
    };
  }, [map, segments, selectedSegmentId, onSelectSegment, highlightedRoutes, activeRouteId]);

  return null;
};

// --- Leaflet + OpenStreetMap Provider-Independent Fallback ---
const LeafletMapView: React.FC<AccessibilityMapCanvasProps> = ({
  segments,
  reports,
  selectedReportId,
  selectedSegmentId,
  onSelectReport,
  onSelectSegment,
  highlightedRoutes,
  activeRouteId,
  center = PUNE_CENTER,
  zoom = 15,
  pickMode = false,
  pickedCoords,
  onPickCoords,
  heightClass = 'h-[540px]',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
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

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleClick = (e: L.LeafletMouseEvent) => {
      if (pickMode && onPickCoords) {
        onPickCoords({
          lat: Number(e.latlng.lat.toFixed(5)),
          lng: Number(e.latlng.lng.toFixed(5)),
        });
      }
    };
    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [pickMode, onPickCoords]);

  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    // Segments
    for (const seg of segments) {
      const meta = SEGMENT_STATUS_META[seg.accessibilityStatus];
      const isSelected = seg.id === selectedSegmentId;
      const isDashed =
        seg.accessibilityStatus === 'unknown' ||
        seg.accessibilityStatus === 'under_verification';

      const line = L.polyline(
        [
          [seg.startLatitude, seg.startLongitude],
          [seg.endLatitude, seg.endLongitude],
        ],
        {
          color: meta.colorHex,
          weight: isSelected ? 7 : 5,
          opacity: isSelected ? 1 : 0.85,
          dashArray: isDashed ? '8, 8' : undefined,
        }
      );

      line.bindTooltip(`${seg.streetName} — ${meta.shortLabel}`, { sticky: true });
      if (onSelectSegment) {
        line.on('click', () => onSelectSegment(seg));
      }
      line.addTo(group);
    }

    // Highlighted candidate routes
    if (highlightedRoutes) {
      for (const route of highlightedRoutes) {
        const isActive = route.id === activeRouteId;
        const routeLine = L.polyline(
          route.pathCoordinates.map((c) => [c.lat, c.lng] as [number, number]),
          {
            color: isActive ? '#252C67' : '#4778E8',
            weight: isActive ? 8 : 4,
            opacity: isActive ? 0.95 : 0.45,
          }
        );
        routeLine.bindTooltip(route.label, { sticky: true });
        routeLine.addTo(group);
      }
    }

    // Report markers
    for (const rep of reports) {
      const color = REPORT_MARKER_COLOR(rep);
      const isSelected = rep.id === selectedReportId;
      const marker = L.circleMarker([rep.latitude, rep.longitude], {
        radius: isSelected ? 10 : 8,
        fillColor: color,
        color: '#FFFFFF',
        weight: 2.5,
        fillOpacity: 1,
      });
      marker.bindTooltip(`${rep.locality} (${rep.verificationStatus.replace('_', ' ')})`);
      if (onSelectReport) {
        marker.on('click', () => onSelectReport(rep));
      }
      marker.addTo(group);
    }

    // Picked coordinate marker
    if (pickedCoords) {
      L.circleMarker([pickedCoords.lat, pickedCoords.lng], {
        radius: 9,
        fillColor: '#252C67',
        color: '#FFFFFF',
        weight: 3,
        fillOpacity: 1,
      })
        .bindTooltip('Selected report location')
        .addTo(group);
    }
  }, [
    segments,
    reports,
    selectedReportId,
    selectedSegmentId,
    onSelectReport,
    onSelectSegment,
    highlightedRoutes,
    activeRouteId,
    pickedCoords,
  ]);

  return (
    <div
      ref={containerRef}
      data-testid="rastiq-leaflet-map"
      aria-label="Interactive Pune accessibility map (OpenStreetMap)"
      className={`w-full ${heightClass} rounded-lg overflow-hidden border border-[#E2E6F0]`}
    />
  );
};

export const AccessibilityMapCanvas: React.FC<AccessibilityMapCanvasProps> = (props) => {
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const hasGoogleKey = Boolean(mapsApiKey && mapsApiKey.trim().length > 10);

  const [quotaFallback, setQuotaFallback] = useState(false);
  const [provider, setProvider] = useState<'google' | 'osm'>(
    hasGoogleKey ? 'google' : 'osm'
  );

  useEffect(() => {
    const onQuota = () => {
      setQuotaFallback(true);
      setProvider('osm');
    };
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const activeProvider = hasGoogleKey && !quotaFallback ? provider : 'osm';
  const heightClass = props.heightClass ?? 'h-[540px]';

  return (
    <div className="relative w-full">
      {/* Provider Switcher Toolbar */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-1 bg-white/95 backdrop-blur-sm border border-[#D6DCEB] rounded-lg p-1 shadow-sm">
        <Layers className="w-3.5 h-3.5 text-[#5A627A] ml-1.5 mr-1" aria-hidden="true" />
        {hasGoogleKey && !quotaFallback && (
          <button
            type="button"
            onClick={() => setProvider('google')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeProvider === 'google'
                ? 'bg-[#252C67] text-white'
                : 'text-[#5A627A] hover:text-[#171B2D]'
            }`}
          >
            Google Maps
          </button>
        )}
        <button
          type="button"
          onClick={() => setProvider('osm')}
          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            activeProvider === 'osm'
              ? 'bg-[#252C67] text-white'
              : 'text-[#5A627A] hover:text-[#171B2D]'
          }`}
        >
          OpenStreetMap
        </button>
      </div>

      {activeProvider === 'google' && mapsApiKey ? (
        <div
          data-testid="rastiq-google-map"
          className={`w-full ${heightClass} rounded-lg overflow-hidden border border-[#E2E6F0]`}
        >
          <APIProvider
            apiKey={mapsApiKey}
            language="en"
            region="IN"
            libraries={['marker']}
          >
            <GoogleMap
              mapId="DEMO_MAP_ID"
              defaultCenter={props.center ?? PUNE_CENTER}
              defaultZoom={props.zoom ?? 15}
              gestureHandling="greedy"
              streetViewControl={false}
              mapTypeControl={false}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              style={{ width: '100%', height: '100%' }}
              onClick={(e) => {
                if (props.pickMode && props.onPickCoords && e.detail.latLng) {
                  props.onPickCoords({
                    lat: Number(e.detail.latLng.lat.toFixed(5)),
                    lng: Number(e.detail.latLng.lng.toFixed(5)),
                  });
                }
              }}
            >
              <GooglePolylinesLayer
                segments={props.segments}
                selectedSegmentId={props.selectedSegmentId}
                onSelectSegment={props.onSelectSegment}
                highlightedRoutes={props.highlightedRoutes}
                activeRouteId={props.activeRouteId}
              />

              {props.reports.map((report) => {
                const color = REPORT_MARKER_COLOR(report);
                const isSelected = report.id === props.selectedReportId;
                return (
                  <AdvancedMarker
                    key={report.id}
                    position={{ lat: report.latitude, lng: report.longitude }}
                    title={`${report.locality} — ${report.category.replace(/_/g, ' ')}`}
                    onClick={() => props.onSelectReport?.(report)}
                    zIndex={isSelected ? 50 : 30}
                  >
                    <Pin
                      background={color}
                      borderColor="#FFFFFF"
                      glyphColor="#FFFFFF"
                      scale={isSelected ? 1.25 : 1.0}
                    />
                  </AdvancedMarker>
                );
              })}

              {props.pickedCoords && (
                <AdvancedMarker
                  position={props.pickedCoords}
                  title="Selected report location"
                  zIndex={60}
                >
                  <Pin background="#252C67" borderColor="#FFFFFF" glyphColor="#32B89A" scale={1.2} />
                </AdvancedMarker>
              )}
            </GoogleMap>
          </APIProvider>
        </div>
      ) : (
        <LeafletMapView {...props} />
      )}
    </div>
  );
};
