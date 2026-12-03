import type { GraphNode, RouteSegment, SegmentAttributes } from '../types/rastiq';
import { haversineMeters } from './accessibilityGraph';

export interface OsmNodeElement {
  type: 'node';
  id: number;
  lat: number;
  lon: number;
  tags?: Record<string, string>;
}

export interface OsmWayElement {
  type: 'way';
  id: number;
  nodes: number[];
  tags?: Record<string, string>;
}

export interface OsmOverpassResponse {
  elements: Array<OsmNodeElement | OsmWayElement>;
}

const PEDESTRIAN_HIGHWAY_VALUES = new Set([
  'footway',
  'pedestrian',
  'path',
  'steps',
  'living_street',
  'crossing',
]);

function isPedestrianWay(tags: Record<string, string> | undefined): boolean {
  if (!tags || !tags.highway) return false;
  if (PEDESTRIAN_HIGHWAY_VALUES.has(tags.highway)) return true;
  if (tags.highway === 'cycleway' && tags.foot === 'yes') return true;
  if (tags.sidewalk && tags.sidewalk !== 'no' && tags.sidewalk !== 'none') return true;
  return false;
}

function parseWidthCm(rawWidth: string | undefined): number | null {
  if (!rawWidth) return null;
  const trimmed = rawWidth.trim().toLowerCase();
  const cmMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*cm$/);
  if (cmMatch) {
    const val = Math.round(Number(cmMatch[1]));
    return val > 0 && val <= 2000 ? val : null;
  }
  const mMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*(?:m)?$/);
  if (mMatch) {
    const val = Math.round(Number(mMatch[1]) * 100);
    return val > 0 && val <= 2000 ? val : null;
  }
  return null;
}

function mapOsmTagsToAttributes(tags: Record<string, string>): SegmentAttributes {
  const surfaceRaw = (tags.surface || '').toLowerCase();
  let surfaceCondition: SegmentAttributes['surfaceCondition'] = 'unknown';
  if (['paved', 'asphalt', 'concrete', 'paving_stones'].includes(surfaceRaw)) {
    surfaceCondition = 'smooth';
  } else if (['cobblestone', 'sett', 'compacted', 'gravel', 'unpaved'].includes(surfaceRaw)) {
    surfaceCondition = 'uneven';
  }

  const hasStairs = tags.highway === 'steps' ? true : null;
  const hasRamp =
    tags.ramp === 'yes' || tags['ramp:wheelchair'] === 'yes'
      ? true
      : tags.ramp === 'no' || tags.kerb === 'raised'
        ? false
        : null;
  const hasTactilePaving =
    tags.tactile_paving === 'yes' ? true : tags.tactile_paving === 'no' ? false : null;
  const crossingAvailable =
    tags.highway === 'crossing' || Boolean(tags.crossing) ? true : null;

  return {
    surfaceCondition,
    hasRamp,
    clearPassageWidthCm: parseWidthCm(tags.width),
    hasStairs,
    hasObstruction: null,
    hasTactilePaving,
    crossingAvailable,
    temporaryOrPermanentCondition: 'unknown',
  };
}

/**
 * Validates and imports OpenStreetMap Overpass JSON into RastIQ GraphNodes and RouteSegments.
 * Strictly preserves ODbL source attribution and NEVER marks imported OSM ways as field-verified accessible.
 */
export function importOsmPedestrianNetwork(
  payload: OsmOverpassResponse,
  defaultLocality = 'Pune, Maharashtra'
): {
  nodes: GraphNode[];
  segments: RouteSegment[];
  skippedWays: number;
} {
  if (!payload || !Array.isArray(payload.elements)) {
    throw new Error('Invalid OpenStreetMap Overpass payload: elements array is required.');
  }

  const osmNodes = new Map<number, OsmNodeElement>();
  const ways: OsmWayElement[] = [];

  for (const el of payload.elements) {
    if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
      if (el.lat >= -90 && el.lat <= 90 && el.lon >= -180 && el.lon <= 180) {
        osmNodes.set(el.id, el);
      }
    } else if (el.type === 'way' && Array.isArray(el.nodes)) {
      ways.push(el);
    }
  }

  const graphNodesMap = new Map<string, GraphNode>();
  const segments: RouteSegment[] = [];
  let skippedWays = 0;
  const nowIso = new Date().toISOString();

  for (const way of ways) {
    if (!isPedestrianWay(way.tags) || way.nodes.length < 2) {
      skippedWays += 1;
      continue;
    }

    const tags = way.tags ?? {};
    const streetName = (tags.name || tags['addr:street'] || `OSM ${tags.highway} #${way.id}`).slice(
      0,
      160
    );
    const locality = (tags['addr:suburb'] || tags['addr:city'] || defaultLocality).slice(0, 160);
    const attrs = mapOsmTagsToAttributes(tags);

    for (let i = 0; i < way.nodes.length - 1; i++) {
      const startNode = osmNodes.get(way.nodes[i]);
      const endNode = osmNodes.get(way.nodes[i + 1]);
      if (!startNode || !endNode) {
        skippedWays += 1;
        continue;
      }

      const distanceMeters = Math.max(
        1,
        haversineMeters(startNode.lat, startNode.lon, endNode.lat, endNode.lon)
      );

      const startId = `osm_node_${startNode.id}`;
      const endId = `osm_node_${endNode.id}`;

      if (!graphNodesMap.has(startId)) {
        graphNodesMap.set(startId, {
          id: startId,
          name: startNode.tags?.name || `${streetName} Junction`,
          locality,
          latitude: startNode.lat,
          longitude: startNode.lon,
        });
      }
      if (!graphNodesMap.has(endId)) {
        graphNodesMap.set(endId, {
          id: endId,
          name: endNode.tags?.name || `${streetName} End`,
          locality,
          latitude: endNode.lat,
          longitude: endNode.lon,
        });
      }

      segments.push({
        id: `osm_way_${way.id}_${i}`,
        startNodeId: startId,
        endNodeId: endId,
        startLatitude: startNode.lat,
        startLongitude: startNode.lon,
        endLatitude: endNode.lat,
        endLongitude: endNode.lon,
        streetName,
        locality,
        distanceMeters,
        // Critical rule: unverified OSM data is NEVER assumed accessible
        accessibilityStatus: attrs.hasStairs ? 'not_suitable' : 'unknown',
        accessibilityAttributes: attrs,
        freshnessStatus: 'unknown',
        sourceAttribution: 'OpenStreetMap contributors (ODbL) — unverified map import',
        isSynthetic: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
  }

  return {
    nodes: Array.from(graphNodesMap.values()),
    segments,
    skippedWays,
  };
}
