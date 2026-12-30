// A paste is a local design reference. The draft contains only editable
// colours and their rough positions, never pixels, file names or metadata.
export function palette(pixels: Uint8ClampedArray, side: number): string {
  if (side < 3 || side % 3 || pixels.length !== side * side * 4) throw Error('Invalid sample');
  type Bin = { count: number, red: number, green: number, blue: number };
  const bins = new Map<number, Bin>();
  const cells = Array.from({ length: 9 }, () => new Map<number, Bin>());
  const add = (map: Map<number, Bin>, r: number, g: number, b: number) => {
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const bin = map.get(key) ?? { count: 0, red: 0, green: 0, blue: 0 };
    bin.count++; bin.red += r; bin.green += g; bin.blue += b;
    map.set(key, bin);
  };
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const i = (y * side + x) * 4;
    if (pixels[i + 3] < 128) continue;
    const cell = cells[Math.floor(y * 3 / side) * 3 + Math.floor(x * 3 / side)];
    add(bins, pixels[i], pixels[i + 1], pixels[i + 2]);
    add(cell, pixels[i], pixels[i + 1], pixels[i + 2]);
  }
  if (!bins.size) throw Error('Empty image');
  const top = (map: Map<number, Bin>, count: number) => [...map.values()].sort((a, b) => b.count - a.count)
    .slice(0, count).map(v => '#' + [v.red, v.green, v.blue].map(n => Math.round(n / v.count).toString(16).padStart(2, '0')).join(''));
  const grid = cells.map(cell => top(cell, 1)[0] ?? 'clear');
  const rows = [0, 3, 6].map(i => grid.slice(i, i + 3).join(' '));
  return 'Reference palette (most common first) ' + top(bins, 6).join(' ') + '\nLayout colors (top to bottom) ' + rows.join(' / ');
}

export async function reference(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || !file.size || file.size > 8 * 1024 * 1024)
    throw Error('Unsupported reference');
  const side = 60;
  const bitmap = await createImageBitmap(file, { resizeWidth: side, resizeHeight: side });
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    const pen = canvas.getContext('2d');
    if (!pen) throw Error('No canvas');
    pen.drawImage(bitmap, 0, 0, side, side);
    return palette(pen.getImageData(0, 0, side, side).data, side);
  } finally { bitmap.close(); }
}
