// The train types a user can pick. One definition shared by the chips, map, lists and boards.
export const MODES = [
  { k: 'tj', t: 'TransJakarta', long: 'TransJakarta BRT, non-BRT & Transjabodetabek', c: '#1E5AA8' },
  { k: 'jaklingko', t: 'JakLingko', long: 'Mikrotrans JakLingko', c: '#00A0C6' },
  { k: 'brt', t: 'BRT Kota', long: 'BRT kota lain (Trans Jogja, Trans Semarang, dll.)', c: '#0B7A75' },
  { k: 'angkot', t: 'Angkot', long: 'Angkot & angkutan kota', c: '#C2571A' },
  { k: 'bus', t: 'Bus', long: 'Bus kota & pengumpan lain', c: '#5B5F97' },
  { k: 'krl', t: 'KRL', long: 'KRL Commuter Line', c: '#D61F26' },
  { k: 'mrt', t: 'MRT', long: 'MRT Jakarta', c: '#C41230' },
  { k: 'lrt', t: 'LRT', long: 'LRT Jakarta, Jabodebek & Palembang', c: '#E05A1E' },
  { k: 'kjj', t: 'Jarak Jauh', long: 'Kereta Api Jarak Jauh (KAJJ)', c: '#1E4E8C' },
  { k: 'lokal', t: 'Lokal', long: 'KA lokal & commuter daerah', c: '#2A7B6F' },
  { k: 'bandara', t: 'Bandara', long: 'KA Bandara & Skytrain', c: '#C98A00' },
  { k: 'whoosh', t: 'Whoosh', long: 'Whoosh & KA Feeder', c: '#9E1B32' },
  { k: 'barang', t: 'Barang', long: 'KA barang (tanpa penumpang)', c: '#6E5034' },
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
