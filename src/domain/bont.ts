/**
 * Bont's 2026 inline speed size chart (Eclipse, Slipstream, Vaypor VII). Sizes go in
 * 5 mm steps and the size number is the longest foot length it fits (size 240 = feet
 * 236–240 mm). Sources are listed in engine/sources.ts.
 */

export interface SizeRow {
  size: number
  footMin: number
  footMax: number
  widthMin: number
  widthMax: number
}

/** Bont size chart, Eclipse / Vaypor VII / Slipstream, standard width. */
export const ECLIPSE_SIZES: SizeRow[] = [
  [170, 166, 170, 67, 71],
  [175, 171, 175, 70, 74], // printed as "174" on Bont's chart
  [180, 176, 180, 71, 75],
  [185, 181, 185, 72, 76],
  [190, 186, 190, 73, 77],
  [195, 191, 195, 76, 80],
  [200, 196, 200, 78, 87],
  [205, 201, 205, 79, 88],
  [210, 206, 210, 81, 90],
  [215, 211, 215, 82, 91],
  [220, 216, 220, 84, 93],
  [225, 221, 225, 86, 96],
  [230, 226, 230, 87, 97],
  [235, 231, 235, 89, 98],
  [240, 236, 240, 90, 100],
  [245, 241, 245, 91, 101],
  [250, 246, 250, 92, 103],
  [255, 251, 255, 94, 104],
  [260, 256, 260, 95, 105],
  [265, 261, 265, 97, 108],
  [270, 266, 270, 99, 110],
  [275, 271, 275, 100, 111],
  [280, 276, 280, 101, 112],
  [285, 281, 285, 102, 114],
  [290, 286, 290, 104, 115],
  [295, 291, 295, 106, 118],
  [300, 296, 300, 107, 119],
  [305, 301, 305, 109, 121],
].map(([size, footMin, footMax, widthMin, widthMax]) => ({ size, footMin, footMax, widthMin, widthMax }))

/** Bont's alignment rule for its speed boots. */
export const BONT_ALIGNMENT = 'Centre of the heel at the back, centre of the 2nd toe at the front'

export const SIZE_OPTIONS = ECLIPSE_SIZES.map((r) => r.size)

export function sizeRow(size: number | undefined): SizeRow | undefined {
  if (size === undefined) return undefined
  return ECLIPSE_SIZES.find((r) => r.size === size)
}

/** The Bont size whose foot-length range contains this foot. */
export function sizeForLength(lengthMm: number): SizeRow | undefined {
  const mm = Math.round(lengthMm)
  return ECLIPSE_SIZES.find((r) => mm >= r.footMin && mm <= r.footMax)
}
