import { linkRoad, linkWidth, orchard } from './connection';
import type { Mode, Point, Pose, VehiclePose } from '../sim/types';

export interface Road {
  id: string;
  points: readonly Point[];
  width: number;
  limit: number;
  oneWay?: boolean;
  lanesPerDirection?: 2;
}

export interface Junction extends Point {
  id: string;
  radius: number;
  kind: 'roundabout' | 'signal' | 'unsigned' | 'priority';
}

export interface Crossing extends Point {
  id: string;
  width: number;
  length: number;
  heading: number;
}

export interface Control extends Pose {
  kind: 'yield' | 'stop' | 'signal';
  line: Point;
  laneWidth: number;
}

export interface Obstacle extends Pose {
  width: number;
  length: number;
  kind: 'building' | 'island' | 'barrier';
}

export interface Spawn extends Omit<Pose, 'id'> {
  telAviv?: boolean;
  speed?: number;
}

const point = (x: number, z: number): Point => ({ x, z });

function road(id: string, x: number, z: number, endX: number, endZ: number, width = 8, limit = 40): Road {
  return { id, points: [point(x, z), point(endX, endZ)], width, limit };
}

export function roadEndExtension(road: Road, endpoint: Point): number {
  if (road.id.startsWith('cypress-')) return .78;
  if (road.id.startsWith('green-arc-')) return .48;
  return Math.hypot(endpoint.x, endpoint.z) < 16 ? 0 : road.width / 2;
}

export const ROUNDABOUT_LANE_RADIUS = 12.5;

export function ringPoint(angle: number, radius = ROUNDABOUT_LANE_RADIUS): Point {
  return point(Math.cos(angle) * radius, Math.sin(angle) * radius);
}

const ringSamples = Array.from({ length: 65 }, (_, index) => ringPoint(-index * 2 * Math.PI / 64));

export const CITY_RADIUS = 440;

export const greenLoop = Array.from({ length: 24 }, (_, i): [number, number] => [
  -296 + Math.round(4400 * Math.cos(i * Math.PI / 12)) / 100,
  230 + Math.round(4400 * Math.sin(i * Math.PI / 12)) / 100,
]);

// Shared centre lines keep NPC paths, road geometry and junctions together.
export const marinaLoop: [number, number][] = [
  [228,151], [331,151], [350,170], [350,224], [350,260],
  [332,278], [322,278], [244,278], [226,260], [226,224],
];
export const cypressDrive: [number, number][] = Array.from({length: 17}, (_,i) => [
  -145 + 3*i/16 + Math.round(540 * Math.sin(i*Math.PI/16)**2)/10,
  -394 + i*183/16,
]);

function segments(name: string, points: [number,number][], width: number): Road[] {
  return points.slice(1).map(([x,z],i) => road(name+'-'+i, ...points[i], x, z, width, 30));
}

const roads: Road[] = [
  road('lookout-west', -88, 0, -15, 0),
  road('lookout-east', 15, 0, 104, 0, 8, 50),
  road('olive-north', 0, -112, 0, -15, 8, 40),
  road('olive-south', 0, 15, 0, 112, 8, 40),
  road('school-north', -88, -112, -88, 0, 10, 30),
  road('school-south', -88, 0, -88, 112, 8, 30),
  road('market-north', 104, -112, 104, 0, 8, 40),
  road('market-south', 104, 0, 104, 112, 8, 40),
  road('cedar-north-west', -88, -112, 0, -112, 8, 40),
  road('cedar-north-east', 0, -112, 104, -112, 8, 40),
  road('garden-south-west', -88, 112, 0, 112, 8, 40),
  road('garden-south-east', 0, 112, 104, 112, 8, 40),
  road('old-town-gate', -193, 0, -145, 0, 7, 30),
  road('old-town-shops', -145, 0, -88, 0, 7, 30),
  road('old-town-lane', -145, 0, -145, 150, 7, 30),
  road('old-town-square', -193, 150, -145, 150, 7, 30),
  road('school-gardens', -145, 150, -88, 112, 8),
  road('west-terrace', -193, -150, -193, 0, 8),
  road('west-gardens', -193, 0, -193, 75),
  road('west-steps', -193, 75, -193, 150),
  road('northwest-bend', -193, -150, -142, -211, 9),
  road('ridge-west', -142, -211, 0, -211, 9, 50),
  road('ridge-center', 0, -211, 104, -211, 9, 50),
  road('ridge-east', 104, -211, 173, -211, 9, 50),
  road('ridge-bend', 173, -211, 228, -151, 9),
  road('promenade-north', 228, -151, 228, -112, 9),
  road('promenade-central', 228, -112, 228, 79, 9),
  road('promenade-south', 228, 79, 228, 151, 9),
  road('promenade-bend', 228, 151, 165, 211, 9),
  road('community-east', 165, 211, 104, 211, 8),
  road('community-central', 104, 211, 0, 211, 8),
  road('community-west', 0, 211, -88, 211, 8),
  road('gardens-edge', -88, 211, -144, 211, 8),
  road('gardens-bend', -144, 211, -193, 150, 8),
  road('school-extension', -88, 112, -88, 211, 8, 30),
  road('park-extension', 0, 112, 0, 211, 8, 30),
  road('community-extension', 104, 112, 104, 211, 8, 30),
  road('market-promenade', 104, 112, 176, 112, 8),
  road('promenade-link', 176, 112, 228, 79, 8),
  road('cedar-promenade', 104, -112, 228, -112, 8),
  road('market-ridge', 104, -112, 104, -211, 8),
  road('olive-ridge', 0, -112, 0, -211, 8),
  // Perimeter loop, including slower campus and village blocks.
  road('grove-west', -390, -234, -288, -334, 8, 50),
  road('grove-rise', -288, -334, -145, -394, 8, 50),
  road('grove-north', -145, -394, 0, -394, 8, 50),
  road('campus-walk', 0, -394, 104, -394, 7, 30),
  road('campus-east', 104, -394, 173, -394, 8, 50),
  road('campus-heights', 173, -394, 267, -394, 8, 50),
  road('skyline-bend', 267, -394, 402, -259, 10, 60),
  road('skyline-north', 402, -259, 402, -112, 10, 60),
  road('skyline-plaza', 402, -112, 402, 79, 10, 50),
  road('skyline-south', 402, 79, 402, 224, 10, 60),
  road('lagoon-bend', 402, 224, 322, 344, 9, 50),
  road('lagoon-view', 322, 344, 177, 394, 9, 50),
  road('lagoon-shore', 177, 394, 0, 394, 9, 50),
  road('village-square', 0, 394, -88, 394, 7, 30),
  road('village-west', -88, 394, -276, 394, 7, 30),
  road('village-bend', -276, 394, -390, 280, 8, 50),
  road('orchard-south', -390, 280, -390, 230, 8, 50),
  road('orchard-green', -390, 230, -390, 150, 8, 50),
  road('orchard-west', -390, 150, -390, 75, 8, 50),
  road('orchard-entry', -390, 75, -390, 0, 8, 50),
  road('orchard-north', -390, 0, -390, -234, 8, 50),
  road('orchard-lane', -193, 0, -252, 0, 7, 30),
  road('orchard-row', -252, 0, -340, 0, 7, 30),
  road(linkRoad, orchard.x, orchard.z, -390, 0, linkWidth, 30),
  road('orchard-end', -340, 0, -390, 0, 7, 30),
  road('campus-gate', 0, -211, 0, -394, 8, 30),
  road('campus-drive', 104, -211, 104, -394, 8),
  { ...road('skyline-link', 228, -112, 402, -112, 14, 50), lanesPerDirection: 2 },
  { ...road('skyline-avenue', 228, 79, 402, 79, 14), lanesPerDirection: 2 },
  road('village-lane', -88, 211, -88, 394, 7, 30),
  road('lagoon-road', 0, 211, 0, 394, 8),
  // Short blocks around the artisans' quarter. Directed links run start to end.
  road('kiln-west', -390, 75, -340, 75, 7, 30),
  { ...road('kiln-row', -340, 75, -252, 75, 4.8, 30), oneWay: true },
  road('kiln-east', -252, 75, -193, 75, 7, 30),
  road('pottery-west', -390, 150, -340, 150, 7, 30),
  { ...road('pottery-row', -252, 150, -296, 150, 4.8, 30), oneWay: true },
  { ...road('pottery-court', -296, 150, -340, 150, 4.8, 30), oneWay: true },
  road('pottery-east', -252, 150, -193, 150, 7, 30),
  road('loom-north', -340, 0, -340, 75, 6.6, 30),
  road('loom-south', -340, 75, -340, 150, 6.6, 30),
  road('glass-north', -252, 0, -252, 75, 6.6, 30),
  road('glass-south', -252, 75, -252, 150, 6.6, 30),
  road('green-gate', -296, 150, -296, 186, 7, 30),
  road('green-link', -390, 230, -340, 230, 7, 30),
  road('green-rise', -252, 230, -144, 211, 7, 30),
  ...greenLoop.map(([x,z], i) => road('green-arc-' + i, x, z, ...greenLoop[(i+1) % greenLoop.length], 7, 30)),
  road('studio-north', 173, -394, 173, -300, 7, 30),
  road('studio-south', 173, -300, 173, -211, 7, 30),
  { ...road('studio-mews', 173, -300, 267, -300, 5, 30), oneWay: true },
  road('gallery-north', 267, -394, 267, -300),
  road('gallery-south', 267, -300, 267, -211),
  road('gallery-walk', 267, -211, 173, -211, 7, 30),
  road('gallery-link', 267, -211, 228, -151),
  road('gallery-terrace', 267, -211, 402, -259),
  ...segments('marina', [...marinaLoop, marinaLoop[0]], 8),
  road('port-west', 165,211,226,224,7,30),
  road('port-east', 350,224,402,224,8,40),
  road('port-south', 322,278,322,344,7,30),
  ...segments('cypress', cypressDrive, 7),
  road('vineyard-west', -288,-334,-214,-302.5,7,30),
  road('vineyard-east', -214,-302.5,...cypressDrive[8],7,30),
  road('vineyard-south', -214,-302.5,-142,-211,7,30),
  road('vineyard-north', -214,-302.5,-145,-394,7,30),
  { id: 'olive-circle', points: ringSamples, width: 6, limit: 30 },
];

// Groups of cars in short parking strips, with gaps for access to buildings.
const residentialParking = [
  ['marina-0', 250, 145.82, -Math.PI/2], ['marina-0', 257, 145.82, -Math.PI/2],
  ['marina-0', 305, 145.82, -Math.PI/2], ['marina-0', 312, 145.82, -Math.PI/2],
  ['marina-6', 262, 283.18, Math.PI/2], ['marina-6', 269, 283.18, Math.PI/2],
  ['skyline-link', 286, -103.82, Math.PI/2], ['skyline-link', 293, -103.82, Math.PI/2],
  ['skyline-link', 353, -120.18, -Math.PI/2], ['skyline-link', 360, -120.18, -Math.PI/2],
  ['olive-south', 5.18, 60, 0], ['olive-south', 5.18, 67, 0],
  ['olive-south', -5.18, 83, Math.PI],
  ['olive-north', -5.18, -78, Math.PI], ['olive-north', -5.18, -85, Math.PI],
  ['olive-north', 5.18, -70, 0],
  ['school-south', -93.18, 48, Math.PI], ['school-south', -93.18, 55, Math.PI],
  ['school-south', -82.82, 84, 0],
  ['market-south', 109.18, 50, 0], ['market-south', 109.18, 57, 0],
  ['market-south', 98.82, 33, Math.PI],
  ['cedar-north-east', 50, -106.82, Math.PI / 2], ['cedar-north-east', 57, -106.82, Math.PI / 2],
  ['cedar-north-east', 73, -117.18, -Math.PI / 2],
  ['cedar-north-west', -65, -117.18, -Math.PI / 2],
  ['garden-south-west', -68, 106.82, -Math.PI / 2],
  ['garden-south-west', -30, 117.18, Math.PI / 2], ['garden-south-west', -23, 117.18, Math.PI / 2],
  ['lookout-west', -46, -5.18, -Math.PI / 2], ['lookout-west', -53, -5.18, -Math.PI / 2],
  ['lookout-west', -32, 5.18, Math.PI / 2],
] as const
const finishes = ['#d9dbd6', '#57636d', '#b3b4b1', '#e1dcd1', '#355066', '#974c48', '#393d40']
const models = ['crossover', 'hatch', 'saloon', 'van', 'hatch']

export const PARKING_BAYS = [
  ...residentialParking.map(([road, x, z, heading], i) => ({
    id: `${road}-resident-${models[i % models.length]}-${i}`, road, x, z, heading, color: finishes[i % finishes.length],
  })),
  { id: 'promenade-hatch', road: 'promenade-central', x: 222.32, z: 61, heading: Math.PI, color: '#708c96' },
  { id: 'promenade-ev-parked', road: 'promenade-central', x: 233.68, z: 23, heading: 0, color: '#d8d7d1' },
  { id: 'community-parked-estate', road: 'community-east', x: 125, z: 205.82, heading: -Math.PI / 2, color: '#4d6563' },
  { id: 'community-parked-crossover', road: 'community-east', x: 153, z: 216.18, heading: Math.PI / 2, color: '#b99d82' },
  { id: 'gardens-parked-hatch', road: 'west-gardens', x: -187.82, z: 108, heading: 0, color: '#838883' },
  { id: 'gardens-parked-saloon', road: 'west-gardens', x: -198.18, z: 128, heading: Math.PI, color: '#5c677a' },
  { id: 'market-parked-crossover', road: 'market-north', x: 109.18, z: -72, heading: 0, color: '#925c53' },
  { id: 'market-parked-van', road: 'market-north', x: 98.82, z: -91, heading: Math.PI, color: '#cbc4af' },
// Align the openings with the one-metre kerbstones on these axis-aligned streets.
].map(bay => ({ ...bay, length: 7, width: 2.36,
  x: bay.x + .5 * Math.sin(bay.heading), z: bay.z - .5 * Math.cos(bay.heading) }));

const parked: VehiclePose[] = [
  { id: 'parking-rear', x: -84.1, z: -71.0, heading: 0, color: '#405763', speed: 0, brake: 0 },
  { id: 'parking-front', x: -84.1, z: -83.2, heading: 0, color: '#d5d1c2', speed: 0, brake: 0 },
  { id: 'school-staff-hatch', x: -91.94, z: -96, heading: Math.PI + .035, color: '#873f37', speed: 0, brake: 0 },
  { id: 'school-staff-saloon', x: -91.88, z: -89.9, heading: Math.PI, color: '#d5d7d3', speed: 0, brake: 0 },
  { id: 'school-staff-crossover', x: -84.03, z: -98, heading: -.02, color: '#45596e', speed: 0, brake: 0 },
  { id: 'school-van', x: -91.8, z: -13, heading: Math.PI, color: '#d4d3ce', speed: 0, brake: 0 },
  { id: 'rain-parked', x: 80, z: -3.0, heading: -Math.PI / 2, color: '#716452', speed: 0, brake: 0 },
  ...PARKING_BAYS.map(({ id, x, z, heading, color }, i) => {
    const along = Math.sin(i * 13.7) * .62
    const across = Math.cos(i * 4.1) * .11
    return { id, color, speed: 0, brake: 0, heading: heading + .032 * Math.sin(i * 5),
      x: x + along * Math.sin(heading) + across * Math.cos(heading),
      z: z - along * Math.cos(heading) + across * Math.sin(heading) }
  }),
];

export const BOARDWALK_TABLES = [249,264,281,308,322];

const obstacles: Obstacle[] = [
  ...BOARDWALK_TABLES.map((x): Obstacle => ({
    id: 'boardwalk-' + x, x, z: 160.8, heading: 0, width: 2.66, length: 1.56, kind: 'barrier',
  })),
  { id: 'marina-basin', x: 288, z: 214.5, heading: 0, width: 99, length: 101, kind: 'barrier' },
  { id: 'school-corner', x: -78, z: 12.1, heading: 0, width: 8, length: 12, kind: 'building' },
  { id: 'school-opposite', x: -98, z: -12.1, heading: 0, width: 8, length: 12, kind: 'building' },
  { id: 'olive-island', x: 0, z: 0, heading: 0, width: 19, length: 19, kind: 'island' },
  { id: 'market-square-wall', x: 110.6, z: 0, heading: 0, width: 0.65, length: 13, kind: 'barrier' },
  ...[-1, 1].map(side => ({
    id: 'west-perimeter-wall-' + side, x: orchard.x, z: side * (CITY_RADIUS + linkWidth / 2) / 2,
    heading: 0, width: 0.9, length: CITY_RADIUS - linkWidth / 2, kind: 'barrier' as const,
  })),
  { id: 'east-perimeter-wall', x: CITY_RADIUS, z: 0, heading: 0, width: 0.9, length: CITY_RADIUS * 2, kind: 'barrier' },
  { id: 'north-perimeter-wall', x: 0, z: -CITY_RADIUS, heading: 0, width: CITY_RADIUS * 2, length: 0.9, kind: 'barrier' },
  { id: 'south-perimeter-wall', x: 0, z: CITY_RADIUS, heading: 0, width: CITY_RADIUS * 2, length: 0.9, kind: 'barrier' },
];

const expansionJunctions: Junction[] = [
  [228,151], [165,211], [226,224], [350,224], [402,224], [322,278], [322,344],
  [-288,-334], [-145,-394], [-142,-211], [-214,-302.5], cypressDrive[8],
  [-390, 75], [-390, 150], [-390, 230], [-193, 75], [-340, 0], [-252, 0],
  [-340, 75], [-252, 75], [-340, 150], [-296, 150], [-252, 150],
  [-296, 186], [-340, 230], [-252, 230], [-144, 211],
  [173, -394], [267, -394], [173, -300], [267, -300], [173, -211], [267, -211], [228, -151], [402, -259],
  [-390, 0], [0, -394], [104, -394], [402, -112], [402, 79], [-88, 394], [0, 394],
  [-193, 0], [-145, 0], [-193, 150], [-145, 150],
  [0, -211], [104, -211], [228, -112], [228, 79],
  [104, 211], [0, 211], [-88, 211], [-88, 112], [0, 112],
  [104, 112], [104, -112], [0, -112], [-88, -112],
].map(([x, z]) => ({ id: `junction-${x}-${z}`, x, z, radius: (x === 228 || x === 402) && (z === -112 || z === 79) ? 7.2 : 5.8, kind: 'unsigned' }));

export const NEIGHBORHOOD = {
  id: 'olive-quarter',
  version: 5,
  roads,
  junctions: [
    { id: 'olive-circle', x: 0, z: 0, radius: 12.5, kind: 'roundabout' },
    { id: 'school-junction', x: -88, z: 0, radius: 7, kind: 'unsigned' },
    { id: 'market-junction', x: 104, z: 0, radius: 7, kind: 'signal' },
    ...expansionJunctions,
  ] satisfies Junction[],
  crossings: [
    { id: 'olive-south-crossing', x: 0, z: 22, width: 8, length: 3.2, heading: 0 },
    { id: 'market-west-crossing', x: 93, z: 0, width: 8, length: 3.2, heading: Math.PI / 2 },
    { id: 'school-north-crossing', x: -88, z: -8.5, width: 9, length: 3.0, heading: 0 },
    { id: 'old-town-crossing', x: -160, z: 0, width: 7, length: 2.9, heading: Math.PI / 2 },
    { id: 'community-crossing', x: 104, z: 150, width: 8, length: 3.2, heading: 0 },
    { id: 'promenade-crossing', x: 228, z: 109, width: 9, length: 3.2, heading: 0 },
    { id: 'olive-north-crossing', x: 0, z: -48, width: 8, length: 3.2, heading: 0 },
    { id: 'cedar-crossing', x: 24, z: -112, width: 8, length: 3.2, heading: Math.PI / 2 },
    { id: 'library-crossing', x: -46, z: -112, width: 8, length: 3.2, heading: Math.PI / 2 },
    { id: 'market-south-crossing', x: 104, z: 71, width: 8, length: 3.2, heading: 0 },
    { id: 'gardens-crossing', x: 46, z: 112, width: 8, length: 3.2, heading: Math.PI / 2 },
    { id: 'park-crossing', x: 0, z: 148, width: 8, length: 3.2, heading: 0 },
    { id: 'terrace-crossing', x: -193, z: -94, width: 8, length: 3.2, heading: 0 },
    { id: 'ridge-crossing', x: 64, z: -211, width: 9, length: 3.2, heading: Math.PI / 2 },
    { id: 'souk-crossing', x: -145, z: 70, width: 7, length: 3.2, heading: 0 },
    { id: 'orchard-crossing', x: -306, z: 0, width: 7, length: 3.2, heading: Math.PI / 2 },
    { id: 'grove-crossing', x: -390, z: -125, width: 8, length: 3.2, heading: 0 },
    { id: 'campus-crossing', x: 0, z: -308, width: 8, length: 3.2, heading: 0 },
    { id: 'quad-crossing', x: 57, z: -394, width: 7, length: 3.2, heading: Math.PI / 2 },
    { id: 'east-gate-crossing', x: 104, z: -344, width: 8, length: 3.2, heading: 0 },
    { id: 'plaza-crossing', x: 402, z: -35, width: 10, length: 3.6, heading: 0 },
    { id: 'avenue-crossing', x: 311, z: 79, width: 14, length: 3.2, heading: Math.PI / 2 },
    { id: 'shore-crossing', x: 102, z: 394, width: 9, length: 3.2, heading: Math.PI / 2 },
    { id: 'lagoon-crossing', x: 0, z: 325, width: 8, length: 3.2, heading: 0 },
    { id: 'village-crossing', x: -88, z: 280, width: 7, length: 3.2, heading: 0 },
    { id: 'bakery-crossing', x: -159, z: 394, width: 7, length: 3.2, heading: Math.PI / 2 },
    { id: 'marina-crossing', x: 277, z: 151, width: 8, length: 3.4, heading: Math.PI / 2 },
    { id: 'pier-crossing', x: 295, z: 278, width: 8, length: 3.4, heading: Math.PI / 2 },
  ] satisfies Crossing[],
  controls: [
    { id: 'olive-south-yield', x: 4.8, z: 16.8, line: point(1.8, 16.8), heading: 0, kind: 'yield', laneWidth: 4 },
    { id: 'olive-east-yield', x: 16.8, z: -4.8, line: point(16.8, -1.8), heading: -Math.PI / 2, kind: 'yield', laneWidth: 4 },
    { id: 'olive-north-yield', x: -4.8, z: -16.8, line: point(-1.8, -16.8), heading: Math.PI, kind: 'yield', laneWidth: 4 },
    { id: 'olive-west-yield', x: -16.8, z: 4.8, line: point(-16.8, 1.8), heading: Math.PI / 2, kind: 'yield', laneWidth: 4 },
    { id: 'market-west-signal', x: 91, z: 4.9, line: point(91, 1.8), heading: Math.PI / 2, kind: 'signal', laneWidth: 4 },
    { id: 'market-north-signal', x: 99.1, z: -8.8, line: point(102.2, -8.8), heading: Math.PI, kind: 'signal', laneWidth: 4 },
    { id: 'market-south-signal', x: 108.9, z: 8.8, line: point(105.8, 8.8), heading: 0, kind: 'signal', laneWidth: 4 },
    { id: 'cedar-stop', x: 4.9, z: -105.8, line: point(1.8, -105.8), heading: 0, kind: 'stop', laneWidth: 4 },
    { id: 'old-town-stop', x: -140.8, z: 5.9, line: point(-143.25, 5.9), heading: 0, kind: 'stop', laneWidth: 3.5 },
    { id: 'ridge-stop', x: 4.8, z: -204.8, line: point(2, -204.8), heading: 0, kind: 'stop', laneWidth: 4 },
    { id: 'community-stop', x: 99.2, z: 204.8, line: point(102, 204.8), heading: Math.PI, kind: 'stop', laneWidth: 4 },
    { id: 'campus-stop', x: 4.8, z: -387, line: point(1.8, -387), heading: 0, kind: 'stop', laneWidth: 4 },
    { id: 'village-stop', x: -92.4, z: 387, line: point(-89.8, 387), heading: Math.PI, kind: 'stop', laneWidth: 3.5 },
    { id: 'skyline-stop', x: 394, z: 86.8, line: point(394, 82.5), heading: Math.PI / 2, kind: 'stop', laneWidth: 7 },
    { id: 'port-east-stop', x: 357, z: 219.2, line: point(357, 222), heading: -Math.PI / 2, kind: 'stop', laneWidth: 4 },
    { id: 'port-south-stop', x: 326.3, z: 285, line: point(323.75, 285), heading: 0, kind: 'stop', laneWidth: 3.5 },
  ] satisfies Control[],
  parked,
  obstacles,
  destinations: [
    { id: 'harbor', x: 276, z: 152.8, road: 'marina-0' },
    { id: 'pier', x: 289, z: 276.2, road: 'marina-6' },
    { id: 'vineyard', x: -175, z: -300.75, road: 'vineyard-east' },
    { id: 'kilns', x: -295, z: 75, road: 'kiln-row' },
    { id: 'green', x: -294.25, z: 170, road: 'green-gate' },
    { id: 'studios', x: 222, z: -300, road: 'studio-mews' },
    { id: 'orchard', x: -388.2, z: -97, road: 'orchard-north' },
    { id: 'campus', x: 1.8, z: -332, road: 'campus-gate' },
    { id: 'skyline', x: 403.8, z: -12, road: 'skyline-plaza' },
    { id: 'lagoon', x: 74, z: 392.2, road: 'lagoon-shore' },
    { id: 'village', x: -86.2, z: 336, road: 'village-lane' },
    { id: 'school', x: -86.2, z: -62, road: 'school-north' },
    { id: 'market', x: 102.2, z: 36, road: 'market-south' },
    { id: 'park', x: 1.8, z: 65, road: 'olive-south' },
    { id: 'home', x: 48, z: -110.2, road: 'cedar-north-east' },
    { id: 'old-town', x: -171, z: -1.75, road: 'old-town-gate' },
    { id: 'community', x: 105.8, z: 166, road: 'community-extension' },
    { id: 'promenade', x: 229.8, z: 124, road: 'promenade-south' },
  ],
} as const;

export const SCENARIO_SPAWNS: Record<Exclude<Mode, 'free'>, Spawn> = {
  parking: { x: -86.4, z: -83.7, heading: 0 },
  roundabout: { x: 1.8, z: 33, heading: 0 },
  intersection: { x: -86.2, z: 30, heading: 0 },
  rain: { x: 56, z: 1.8, heading: Math.PI / 2 },
};

export const DISTRICT_STARTS = {
  orchard: { x: -365, z: -1.6, heading: -Math.PI/2 },
  harbor: { x: 241, z: 152.8, heading: Math.PI/2 },
  vineyard: { x: -136, z: -227, heading: .42 },
  kilns: { x: -356, z: 76.6, heading: Math.PI/2 },
  skyline: { x: 244, z: -106.75, heading: Math.PI/2 },
  green: { x: -370, z: 231.7, heading: Math.PI/2 },
  studios: { x: 190, z: -300, heading: Math.PI/2 },
} satisfies Record<string, Spawn>;

export const FREE_SPAWNS: readonly Spawn[] = [
  SCENARIO_SPAWNS.roundabout,
  { x: 104 + 1.8, z: 78, heading: 0 },
  { x: -48, z: 110.2, heading: -Math.PI / 2 },
  { x: 34, z: -110.2, heading: Math.PI / 2 },
];
