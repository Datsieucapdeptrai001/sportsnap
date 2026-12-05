export type ScanMode = 'camera' | 'gallery'

/**
 * Picks the initial Scan tab mode from input capability:
 * - Touch / coarse-pointer devices (phones, tablets) open live Camera first (SPEC.md §6).
 * - Fine-pointer desktop browsers open Gallery first so sample photos & drag-drop are ready immediately.
 */
export function resolveDefaultScanMode(isCoarsePointer: boolean): ScanMode {
  return isCoarsePointer ? 'camera' : 'gallery'
}

export function detectDefaultScanMode(): ScanMode {
  if (typeof window === 'undefined') return 'gallery'
  const coarse = typeof window.matchMedia === 'function'
    && window.matchMedia('(pointer: coarse)').matches
  return resolveDefaultScanMode(coarse)
}
