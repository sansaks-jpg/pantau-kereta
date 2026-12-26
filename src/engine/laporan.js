// Passenger reports (stored in Postgres through /api/laporan).
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';
const IS_STATIC = process.env.NEXT_PUBLIC_STATIC_EXPORT === '1';

export const KIND = { lancar: '😌 Lancar', padat: '🥵 Padat', telat: '🐢 Telat', gangguan: '🚧 Gangguan' };

const R = { list: [], state: IS_STATIC ? 'static' : 'wait', draft: {}, onChange: () => {} };

const ago = (iso) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 1 ? 'baru saja' : m < 60 ? `${m} mnt lalu` : `${Math.floor(m / 60)} jam lalu`;
};

export async function loadReports() {
  if (IS_STATIC) {
    R.state = 'static';
    R.onChange();
    return;
  }
  try {
    const r = await fetch(`${BASE}/api/laporan`, { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    R.list = (await r.json()).reports;
    R.state = 'ok';
  } catch {
    R.state = 'fail';
  }
  R.onChange();
}

export function initReports(onChange) {
  R.onChange = onChange;
  if (IS_STATIC) {
    R.state = 'static';
    R.onChange();
    return;
  }
  loadReports();
  setInterval(() => { if (!document.hidden) loadReports(); }, 60000);

  document.addEventListener('input', (e) => {
    const f = e.target.closest?.('form[data-report]');
    if (!f) return;
    const d = (R.draft[f.dataset.report] ||= {});
    if (e.target.name === 'kind') { d.kind = e.target.value; d.msg = ''; d.ok = false; }
    if (e.target.name === 'note') d.note = e.target.value;
  });
  document.addEventListener('submit', async (e) => {
    const f = e.target.closest?.('form[data-report]');
    if (!f) return;
    e.preventDefault();
    const key = f.dataset.report;
    const d = (R.draft[key] ||= {});
    const data = new FormData(f);
    const msg = f.querySelector('.rmsg');
    if (!data.get('kind')) { msg.textContent = 'Pilih kondisinya dulu.'; return; }
    const btn = f.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      const [targetType] = key.split(':');
      const res = await fetch(`${BASE}/api/laporan`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ targetType, targetId: key.slice(targetType.length + 1), targetName: f.dataset.name, kind: data.get('kind'), note: data.get('note') }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || 'Laporan gagal dikirim.');
      R.list = [j.report, ...R.list];
      R.draft[key] = { ok: true, msg: 'Laporan terkirim. Terima kasih.' };
      document.activeElement?.blur();
      R.onChange();
    } catch (err) {
      d.msg = err.message; d.ok = false; msg.classList.remove('ok');
      msg.textContent = err.message;
      btn.disabled = false;
    }
  });
}

const item = (r, link) => {
  const head = `<span class="rk k-${esc(r.kind)}">${esc(KIND[r.kind] || r.kind)}</span><span class="main">${link ? `<b>${esc(r.targetName)}</b>` : ''}${r.note ? `<span class="rnote">${esc(r.note)}</span>` : ''}</span><span class="rago">${ago(r.createdAt)}</span>`;
  return link ? `<button type="button" class="row report" data-open="${esc(r.targetType)}:${esc(r.targetId)}">${head}</button>` : `<div class="row report">${head}</div>`;
};

/** Form and recent reports for one station or train. */
export function reportSection(type, id, name) {
  if (IS_STATIC) {
    return `<div class="sech"><h2>Kondisi dari penumpang</h2><span>Mode statis</span></div>
    <p class="hint">Laporan penumpang memerlukan backend server dan database PostgreSQL sehingga tidak aktif di GitHub Pages.</p>`;
  }
  const key = `${type}:${id}`;
  const d = R.draft[key] || {};
  const mine = R.list.filter((r) => r.targetType === type && r.targetId === id).slice(0, 6);
  return `<div class="sech"><h2>Kondisi dari penumpang</h2><span>6 jam terakhir</span></div>
  ${mine.length ? `<div class="list">${mine.map((r) => item(r, false)).join('')}</div>` : `<p class="hint">${R.state === 'fail' ? 'Laporan belum bisa dimuat.' : 'Belum ada laporan. Kalau kamu sedang di sini, kabari yang lain.'}</p>`}
  <form class="rform" data-report="${esc(key)}" data-name="${esc(name)}">
    <fieldset><legend>Kondisi sekarang</legend>${Object.entries(KIND).map(([k, t]) => `<label><input type="radio" name="kind" value="${k}" ${d.kind === k ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>
    <div class="rsend"><input name="note" maxlength="140" placeholder="Catatan singkat (opsional)" aria-label="Catatan singkat" value="${esc(d.note || '')}"><button type="submit">Kirim</button></div>
    <p class="rmsg${d.ok ? ' ok' : ''}" role="status">${esc(d.msg || '')}</p>
  </form>`;
}

export function reportsView() {
  let h = `<div class="sech"><h2>Laporan penumpang</h2><span>6 jam terakhir</span></div>
  <p class="hint">Operator tidak membuka data keterlambatan. Kondisi lapangan di sini dikirim oleh sesama penumpang dan belum diverifikasi.</p>`;
  if (IS_STATIC) return h + '<p class="hint">Fitur laporan penumpang memerlukan server & database PostgreSQL, sehingga tidak aktif di versi statis GitHub Pages.</p>';
  if (R.state === 'fail') return h + '<p class="hint">Laporan belum bisa dimuat. Coba lagi sebentar.</p>';
  if (!R.list.length) return h + `<p class="hint empty-r"><b>Belum ada laporan.</b> Buka sebuah stasiun atau kereta, lalu pilih kondisinya.</p><button type="button" class="btn wide" data-tab="stasiun">Pilih stasiun</button>`;
  return h + `<div class="list">${R.list.slice(0, 60).map((r) => item(r, true)).join('')}</div>`;
}

export const latestReports = (n) => (IS_STATIC ? '' : R.list.slice(0, n).map((r) => item(r, true)).join(''));
