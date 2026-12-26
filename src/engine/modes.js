// The train types a user can pick. One definition shared by the chips, map, lists and boards.
export const MODES = [
  { k: 'krl', t: 'KRL', long: 'KRL Commuter Line', c: '#E30A16' },
  { k: 'mrt', t: 'MRT', long: 'MRT Jakarta', c: '#CE0037' },
  { k: 'lrt', t: 'LRT', long: 'LRT Jakarta & Jabodebek', c: '#F16227' },
  { k: 'kjj', t: 'Jarak Jauh', long: 'Kereta Api Jarak Jauh (KAJJ)', c: '#6A2C91' },
  { k: 'lokal', t: 'Lokal', long: 'KA lokal & commuter daerah', c: '#3B7A8C' },
  { k: 'bandara', t: 'Bandara', long: 'KA Bandara & Skytrain', c: '#F2A900' },
  { k: 'whoosh', t: 'Whoosh', long: 'Whoosh & KA Feeder', c: '#8C0023' },
  { k: 'barang', t: 'Barang', long: 'KA barang (tanpa penumpang)', c: '#8B5A2B' },
];
export const MODE_KEYS = MODES.map((m) => m.k);

export function modeOf(line) {
  if (!line) return '';
  if (line.id === 'g-commuter-line-yogyakarta') return 'krl';
  if (line.sys === 'lrtj' || line.sys === 'jbdb') return 'lrt';
  if (line.sys === 'kai') return 'kjj';
  if (line.sys === 'regional') return 'lokal';
  return line.sys;
}

/** Empty selection = every passenger train. Freight only shows when picked. */
export const modeOn = (selected, k) => (selected.length ? selected.includes(k) : k !== 'barang');
