import test from 'node:test';
import assert from 'node:assert/strict';
import { importOsmPedestrianNetwork, type OsmOverpassResponse } from './osmImporter';

test('importOsmPedestrianNetwork imports pedestrian ways with ODbL attribution and never marks them verified accessible', () => {
  const sampleOverpass: OsmOverpassResponse = {
    elements: [
      { type: 'node', id: 1001, lat: 18.5229, lon: 73.8414 },
      { type: 'node', id: 1002, lat: 18.521, lon: 73.8416 },
      { type: 'node', id: 1003, lat: 18.52, lon: 73.843 },
      {
        type: 'way',
        id: 5001,
        nodes: [1001, 1002],
        tags: {
          highway: 'footway',
          name: 'FC Road Footpath Sample',
          surface: 'paving_stones',
          tactile_paving: 'yes',
          width: '1.8 m',
        },
      },
      {
        type: 'way',
        id: 5002,
        nodes: [1002, 1003],
        tags: {
          highway: 'steps',
          name: 'Overpass Steps',
        },
      },
      {
        type: 'way',
        id: 5003,
        nodes: [1001, 1003],
        tags: {
          highway: 'motorway',
          name: 'Ignored Motorway',
        },
      },
    ],
  };

  const imported = importOsmPedestrianNetwork(sampleOverpass, 'Shivajinagar, Pune');
  assert.equal(imported.nodes.length, 3);
  assert.equal(imported.segments.length, 2);
  assert.equal(imported.skippedWays, 1);

  const footpath = imported.segments.find((s) => s.id === 'osm_way_5001_0')!;
  assert.equal(footpath.accessibilityStatus, 'unknown');
  assert.equal(footpath.freshnessStatus, 'unknown');
  assert.equal(footpath.accessibilityAttributes.surfaceCondition, 'smooth');
  assert.equal(footpath.accessibilityAttributes.hasTactilePaving, true);
  assert.equal(footpath.accessibilityAttributes.clearPassageWidthCm, 180);
  assert.match(footpath.sourceAttribution || '', /OpenStreetMap/);

  const steps = imported.segments.find((s) => s.id === 'osm_way_5002_0')!;
  assert.equal(steps.accessibilityStatus, 'not_suitable');
  assert.equal(steps.accessibilityAttributes.hasStairs, true);
});
