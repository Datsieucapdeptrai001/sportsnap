import { sportNameVi } from '../lib/sport-names'

// Display Vietnamese sport name while preserving clean English tooltip.
export function SportLabel({ label }: { label: string }) {
  const displayRaw = label === 'canoe slamon' ? 'canoe slalom' : label
  return <span title={displayRaw}>{sportNameVi(label)}</span>
}
