export interface LabelCandidate {
  id: string;
  x: number;
  y: number;
  text: string;
  priority: number;
  fontSize?: number;
}
/** View-only collision suppression. Saved placements and export scope are untouched. */
export function layoutLabels(
  candidates: LabelCandidate[],
  mode: 'all' | 'reduced' | 'none',
  width: number,
  height: number,
): Set<string> {
  if (mode === 'none') return new Set();
  if (mode === 'all') return new Set(candidates.map((label) => label.id));
  const result = new Set<string>(),
    occupied = new Set<string>(),
    cell = 16;
  for (const label of [...candidates].sort((a, b) => b.priority - a.priority)) {
    const font = label.fontSize ?? 11;
    const left = label.x - 2,
      right = label.x + Math.min(label.text.length * font * 0.6, 16000) + 2,
      top = label.y - font - 2,
      bottom = label.y + 3;
    if (right < 0 || left > width || bottom < 0 || top > height) continue;
    const keys: string[] = [];
    for (
      let x = Math.floor(Math.max(-cell, left) / cell);
      x <= Math.floor(Math.min(width + cell, right) / cell);
      x++
    )
      for (
        let y = Math.floor(Math.max(-cell, top) / cell);
        y <= Math.floor(Math.min(height + cell, bottom) / cell);
        y++
      )
        keys.push(`${x}:${y}`);
    if (label.priority < 3 && keys.some((key) => occupied.has(key))) continue;
    result.add(label.id);
    keys.forEach((key) => occupied.add(key));
  }
  return result;
}
