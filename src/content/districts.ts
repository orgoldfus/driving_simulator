export const DISTRICT_NAMES = {
  harbor: ['המרינה', 'المارينا', 'Marina'],
  vineyard: ['דרך הברושים', 'طريق السرو', 'Cypress Drive'],
  orchard: ['מטע הזיתים', 'بستان الزيتون', 'Olive Orchard'],
  campus: ['הקמפוס', 'الحرم الجامعي', 'University Campus'],
  skyline: ['כיכר המגדלים', 'ساحة الأبراج', 'Tower Square'],
  lagoon: ['הלגונה', 'البحيرة', 'Lagoon Park'],
  village: ['הכפר', 'القرية', 'Stone Village'],
  ridge: ['שדרות הרכס', 'جادة التلة', 'Ridge Boulevard'],
  'old-town': ['הרובע הישן', 'الحي القديم', 'Old Quarter'],
  promenade: ['טיילת הזיתים', 'ممشى الزيتون', 'Olive Promenade'],
  community: ['המרכז הקהילתי', 'المركز المجتمعي', 'Community Center'],
} as const

export type DistrictName = keyof typeof DISTRICT_NAMES

export const DISTRICT_SIGNS = [
  { district: 'harbor', x: 298, z: 156, heading: Math.PI/2, arrow: 'up' },
  { district: 'vineyard', x: -192, z: -298, heading: Math.PI/2, arrow: 'up' },
  { district: 'orchard', x: -218, z: -4.55, heading: -Math.PI / 2, arrow: 'up' },
  { district: 'campus', x: 5, z: -244, heading: 0, arrow: 'up' },
  { district: 'skyline', x: 266, z: -104.1, heading: Math.PI / 2, arrow: 'up' },
  { district: 'lagoon', x: -5, z: 247, heading: Math.PI, arrow: 'up' },
  { district: 'village', x: -92.5, z: 252, heading: Math.PI, arrow: 'up' },
  { district: 'old-town', x: -121, z: -4.68, heading: -Math.PI / 2, arrow: 'up' },
  { district: 'ridge', x: 5.35, z: -144, heading: 0, arrow: 'up' },
  { district: 'ridge', x: 109.28, z: -145, heading: 0, arrow: 'up' },
  { district: 'promenade', x: 141, z: -107.2, heading: Math.PI / 2, arrow: 'up' },
  { district: 'promenade', x: 141, z: 117.2, heading: Math.PI / 2, arrow: 'up' },
  { district: 'community', x: 99.0, z: 133, heading: Math.PI, arrow: 'up' },
  { district: 'community', x: 139, z: 206.0, heading: -Math.PI / 2, arrow: 'right' },
] as const

export const DISTRICT_PARKS = [
  { id: 'harbor', x: 288, z: 214.5, width: 109, length: 111 },
  { id: 'green', x: -296, z: 230, width: 50, length: 50 },
  { id: 'orchard', x: -339, z: -104, width: 84, length: 132 },
  { id: 'campus', x: 52, z: -340, width: 80, length: 78 },
  { id: 'lagoon', x: 103, z: 340, width: 160, length: 92 },
  { id: 'skyline', x: 378, z: -15, width: 32, length: 62 },
  { id: 'promenade', x: 239, z: 8, width: 8, length: 112 },
  { id: 'community', x: 126, z: 158, width: 28, length: 48 },
  { id: 'old-town', x: -170, z: 126, width: 28, length: 28 },
  { id: 'ridge', x: -42, z: -185, width: 51, length: 27 },
] as const

export const BUS_STOPS = [
  { id: 'campus', x: 6.9, z: -330, heading: 0 },
  { id: 'skyline', x: 409.9, z: -12, heading: 0 },
  { id: 'village', x: -94.35, z: 336, heading: Math.PI },
  { id: 'ridge', x: 25, z: -204.05, heading: Math.PI / 2 },
  { id: 'community', x: 110.6, z: 169, heading: 0 },
  { id: 'promenade', x: 220.9, z: 44, heading: Math.PI },
] as const
