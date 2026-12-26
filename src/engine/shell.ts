// Static markup driven by src/engine/main.js (derived from sepur-live, MIT).
export const SHELL = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<symbol id="i-search" viewBox="0 0 24 24"><path d="M10.5 3a7.5 7.5 0 0 1 5.96 12.06l4.24 4.24-1.4 1.4-4.24-4.24A7.5 7.5 0 1 1 10.5 3zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z"/></symbol>
<symbol id="i-x" viewBox="0 0 24 24"><path d="M6.4 5l5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z"/></symbol>
<symbol id="i-xc" viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm3.3 5.3L12 10.6 8.7 7.3 7.3 8.7l3.3 3.3-3.3 3.3 1.4 1.4 3.3-3.3 3.3 3.3 1.4-1.4-3.3-3.3 3.3-3.3z"/></symbol>
<symbol id="i-back" viewBox="0 0 24 24"><path d="M15.4 4.6L8 12l7.4 7.4L14 20.8 5.2 12 14 3.2z"/></symbol>
<symbol id="i-chev" viewBox="0 0 24 24"><path d="M9.4 4.6L16.8 12l-7.4 7.4L8 18l6-6-6-6z"/></symbol>
<symbol id="i-plus" viewBox="0 0 24 24"><path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/></symbol>
<symbol id="i-minus" viewBox="0 0 24 24"><path d="M5 11h14v2H5z"/></symbol>
<symbol id="i-locate" viewBox="0 0 24 24"><path d="M11 2h2v2.07A8 8 0 0 1 19.93 11H22v2h-2.07A8 8 0 0 1 13 19.93V22h-2v-2.07A8 8 0 0 1 4.07 13H2v-2h2.07A8 8 0 0 1 11 4.07zm1 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm0 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6z"/></symbol>
<symbol id="i-compass" viewBox="0 0 24 24"><path d="M12 2L4.5 20.3l.7.7L12 18l6.8 3 .7-.7L12 2z"/></symbol>
<symbol id="i-north" viewBox="0 0 24 24"><path d="M12 2l3.8 10H8.2L12 2z" fill="#E33B2B"/><path d="M12 22l-3.8-10h7.6L12 22z" fill="currentColor" opacity=".45"/></symbol>
<symbol id="i-jpl" viewBox="0 0 24 24"><path d="M4.6 3.2L12 9.2l7.4-6 1.4 1.7L13.7 10.6 20.8 16.4l-1.4 1.7L12 12l-7.4 6.1-1.4-1.7 7.1-5.8L3.2 4.9z"/><rect x="11" y="13.5" width="2" height="8.5" rx="1"/></symbol>
<symbol id="i-cam" viewBox="0 0 24 24"><path d="M9 3h6l1.8 2H20a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h3.2zm3 5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zm0 2a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z"/></symbol>
<symbol id="i-layers" viewBox="0 0 24 24"><path d="M12 2l10 5.5-10 5.5L2 7.5zm0 2.3L6.2 7.5 12 10.7l5.8-3.2zM4.1 11.3L12 15.6l7.9-4.3 2.1 1.2L12 18 2 12.5zm0 4.9L12 20.5l7.9-4.3 2.1 1.2L12 22.9 2 17.4z"/></symbol>
<symbol id="i-ug" viewBox="0 0 24 24"><path d="M2 6h20v2H2zm2 4h16a2 2 0 0 1 2 2v8h-2v-8H4v8H2v-8a2 2 0 0 1 2-2zm4 3h8a2 2 0 0 1 2 2v3H6v-3a2 2 0 0 1 2-2zm0 2v1h3v-1zm5 0v1h3v-1z"/></symbol>
<symbol id="i-share" viewBox="0 0 24 24"><path d="M12 2l5 5-1.4 1.4L13 5.8V15h-2V5.8L8.4 8.4 7 7zM4 12h2v7h12v-7h2v9H4z"/></symbol>
<symbol id="i-star" viewBox="0 0 24 24"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z"/></symbol>
<symbol id="i-follow" viewBox="0 0 24 24"><path d="M12 2l8 19-8-4-8 4z"/></symbol>
<symbol id="i-warn" viewBox="0 0 24 24"><path d="M12 2l11 19H1zm-1 7v6h2V9zm0 8v2h2v-2z"/></symbol>
<symbol id="i-train" viewBox="0 0 24 24"><path d="M7 2h10a4 4 0 0 1 4 4v9a3 3 0 0 1-2.4 2.94L20 21h-2.2l-1.3-3H7.5l-1.3 3H4l1.4-3.06A3 3 0 0 1 3 15V6a4 4 0 0 1 4-4zm-2 5v4h14V7zm2.5 6.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm9 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/></symbol>
<symbol id="i-pin" viewBox="0 0 24 24"><path d="M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7zm0 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/></symbol>
<symbol id="i-route" viewBox="0 0 24 24"><path d="M6 2a3 3 0 0 1 1 5.83V13a3 3 0 0 0 3 3h4a5 5 0 0 1 4.9 4H17a3 3 0 0 0-3-2h-4a5 5 0 0 1-5-5V7.83A3 3 0 0 1 6 2zm0 2a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm12 0a3 3 0 0 1 3 3c0 2.2-3 5.5-3 5.5S15 9.2 15 7a3 3 0 0 1 3-3zm0 2a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/></symbol>
<symbol id="i-swap" viewBox="0 0 24 24"><path d="M7 3l4 4-1.4 1.4L8 6.8V17H6V6.8L4.4 8.4 3 7zm10 18l-4-4 1.4-1.4 1.6 1.6V7h2v10.2l1.6-1.6L21 17z"/></symbol>
<symbol id="i-clock" viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm1 3v4.6l3.2 3.2-1.4 1.4-3.8-3.8V7z"/></symbol>
<symbol id="i-play" viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></symbol>
<symbol id="i-walk" viewBox="0 0 24 24"><path d="M13.5 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM10 7.5l3-.5 2.2 3.3 3 1.2-.8 1.8-3.6-1.4-1-1.5-.8 3.6 2.5 2.5V22h-2v-4.5l-2.6-2.4L9 22H7l2.4-11-1.7.8V15h-2v-4.4z"/></symbol>
<symbol id="i-station" viewBox="0 0 24 24"><path d="M4 21V8l8-5 8 5v13h-6v-6h-4v6z"/></symbol>
<symbol id="i-live" viewBox="0 0 24 24"><path d="M12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM7.05 7.05l1.42 1.42a5 5 0 0 0 0 7.06l-1.42 1.42a7 7 0 0 1 0-9.9zm9.9 0a7 7 0 0 1 0 9.9l-1.42-1.42a5 5 0 0 0 0-7.06zM4.22 4.22l1.42 1.42a9 9 0 0 0 0 12.72l-1.42 1.42a11 11 0 0 1 0-15.56zm15.56 0a11 11 0 0 1 0 15.56l-1.42-1.42a9 9 0 0 0 0-12.72z"/></symbol>
<symbol id="i-moon" viewBox="0 0 24 24"><path d="M12.3 2a10 10 0 1 0 9.7 12.6A8 8 0 0 1 12.3 2z"/></symbol>
<symbol id="i-sun" viewBox="0 0 24 24"><path d="M12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm-1-6h2v4h-2zm0 18h2v4h-2zM1 11h4v2H1zm18 0h4v2h-4zM4.2 5.6l1.4-1.4 2.8 2.8L7 8.4zM15.6 17l1.4-1.4 2.8 2.8-1.4 1.4zM4.2 18.4L7 15.6 8.4 17l-2.8 2.8zM15.6 7l2.8-2.8 1.4 1.4L17 8.4z"/></symbol>
<symbol id="i-panel" viewBox="0 0 24 24"><path d="M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm6 2v10h10V7H10z"/></symbol>
<symbol id="i-gh" viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.15-1.11-1.46-1.11-1.46-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.95 0-1.09.39-1.99 1.03-2.69-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.03a9.56 9.56 0 0 1 5 0c1.91-1.3 2.75-1.03 2.75-1.03.55 1.38.2 2.4.1 2.65.64.7 1.03 1.6 1.03 2.69 0 3.85-2.34 4.7-4.57 4.95.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2z"/></symbol>
</defs></svg>
<div class="app" id="app" data-screen="peta" data-loading="">
  <div class="map" id="map" role="region" aria-label="Peta kereta"></div>

  <div class="mob-bar" id="mob-bar">
    <button type="button" class="mob-search" data-act="mob-search" aria-label="Cari stasiun, kereta, atau nomor KA"><svg class="i"><use href="#i-search"/></svg><span>Cari stasiun, KA, rute…</span></button>
    <button type="button" class="mob-pill" data-act="mob-home" aria-label="Ringkasan kereta berjalan"><i class="live-dot"></i><b id="mob-count">--</b></button>
    <button type="button" class="mob-icon themebtn" data-act="theme" aria-label="Ganti tema terang atau gelap"><svg class="i moon"><use href="#i-moon"/></svg><svg class="i sun"><use href="#i-sun"/></svg></button>
  </div>

  <button type="button" class="pane-toggle" id="b-pane" aria-label="Tampilkan atau sembunyikan panel samping" title="Sembunyikan / tampilkan panel"><svg class="i"><use href="#i-back"/></svg></button>

  <div class="ctrls" id="ctrls">
    <div class="ccard">
      <button type="button" class="c3d" id="b-3d" aria-pressed="false" aria-label="Tampilan 3D" title="Tampilan 3D">3D</button>
      <button type="button" class="m-hide" id="b-ug" aria-pressed="false" aria-label="Tampilan bawah tanah" title="Bawah tanah"><svg class="i"><use href="#i-ug"/></svg></button>
      <button type="button" class="m-hide" id="b-jpl" aria-pressed="false" aria-label="Tampilkan atau sembunyikan perlintasan sebidang (JPL)" title="Perlintasan sebidang (JPL)"><svg class="i"><use href="#i-jpl"/></svg></button>
      <button type="button" id="b-layers" aria-pressed="false" aria-label="Pilih yang tampil di peta" title="Pengaturan lapisan peta"><svg class="i"><use href="#i-layers"/></svg></button>
    </div>
    <div class="ccard czoom">
      <button type="button" id="b-zin" aria-label="Perbesar peta" title="Perbesar"><svg class="i"><use href="#i-plus"/></svg></button>
      <button type="button" id="b-zout" aria-label="Perkecil peta" title="Perkecil"><svg class="i"><use href="#i-minus"/></svg></button>
    </div>
    <button type="button" class="compass-fab" id="b-compass" hidden aria-label="Arahkan peta ke utara" title="Kembali ke utara"><svg class="i" id="compass-needle"><use href="#i-north"/></svg></button>
  </div>

  <button type="button" class="gps-fab" id="b-locate" data-gps="off" aria-pressed="false" aria-label="Lokasi saya (GPS)" title="Lokasi saya · klik lagi untuk mode kompas">
    <svg class="i gps-ic-loc"><use href="#i-locate"/></svg>
    <svg class="i gps-ic-nav"><use href="#i-compass"/></svg>
  </button>

  <button type="button" class="live-pill" id="live-pill" data-act="live-pill" data-active="0" aria-live="polite" aria-label="Status live GPS kereta">
    <span class="lp-dot"></span>
    <span class="lp-txt"><b id="live-pill-count">0 Live GPS</b><small id="live-pill-sub">Bantu lapor</small></span>
  </button>

  <div class="followbar" id="followbar" hidden role="status"></div>
  <div class="simbar" id="simbar" hidden role="status"><svg class="i"><use href="#i-clock"/></svg><b id="sim-t"></b><span class="sp"><button type="button" data-speed="1">1×</button><button type="button" data-speed="10">10×</button><button type="button" data-speed="60">60×</button><button type="button" data-speed="300">300×</button></span><button type="button" class="now" data-act="sim-stop">Sekarang</button></div>
  <div class="jlegf" id="jlegf" aria-label="Legenda perlintasan sebidang"></div>
  <div class="layers" id="layers" hidden role="dialog" aria-label="Tampilan peta"></div>

  <div class="modes" id="modes" role="group" aria-label="Pilih jenis kereta yang ditampilkan"></div>

  <div class="sharebar" id="sharebar" role="status" hidden></div>

  <nav class="tabs" role="tablist" aria-label="Menu utama">
      <button type="button" role="tab" data-tab="peta" aria-selected="true"><svg class="i" aria-hidden="true"><use href="#i-pin"/></svg><span>Peta</span></button>
      <button type="button" role="tab" data-tab="jalur" aria-selected="false"><svg class="i" aria-hidden="true"><use href="#i-train"/></svg><span>Kereta</span></button>
      <button type="button" role="tab" data-tab="stasiun" aria-selected="false"><svg class="i" aria-hidden="true"><use href="#i-station"/></svg><span>Stasiun</span></button>
      <button type="button" role="tab" data-tab="rute" aria-selected="false"><svg class="i" aria-hidden="true"><use href="#i-route"/></svg><span>Rute</span></button>
      <button type="button" role="tab" data-tab="lapor" aria-selected="false"><svg class="i" aria-hidden="true"><use href="#i-warn"/></svg><span>Info</span></button>
  </nav>

  <aside class="pane" id="pane" aria-label="Pantau Kereta">
    <header class="phead">
      <button type="button" class="back" data-act="back" aria-label="Kembali"><svg class="i"><use href="#i-back"/></svg></button>
      <span class="brand" aria-hidden="true"><svg class="i"><use href="#i-train"/></svg></span>
      <div class="ptitle"><h1 id="ptitle">Pantau Kereta</h1><span id="live-badge">0 Live GPS · jadwal resmi</span></div>
      <button type="button" class="mob-mapbtn" data-act="show-map" aria-label="Lihat peta">Peta</button>
      <button type="button" class="themebtn" id="b-theme" data-act="theme" aria-label="Ganti tema terang atau gelap"><svg class="i moon"><use href="#i-moon"/></svg><svg class="i sun"><use href="#i-sun"/></svg></button>
      <button type="button" class="hclock" data-act="about" aria-label="Jam WIB, buka info tentang Pantau Kereta"><b id="hclock">--.--</b><small>WIB</small></button>
    </header>
    <div class="pbody" id="pbody">
      <form class="search" id="search" role="search" autocomplete="off">
        <svg class="i" aria-hidden="true"><use href="#i-search"/></svg>
        <input id="q" type="search" placeholder="Cari stasiun, kereta, atau tempat" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" aria-label="Cari stasiun, kereta, atau tempat">
        <button type="button" class="qx" id="qx" aria-label="Hapus pencarian" hidden><svg class="i"><use href="#i-xc"/></svg></button>
      </form>
      <div class="banner" id="banner" role="status" hidden>
        <svg class="i" aria-hidden="true"><use href="#i-warn"/></svg>
        <div><b id="banner-t">Kamu sedang offline</b><span id="banner-s">Jadwal tetap jalan dari data yang sudah dimuat.</span></div>
      </div>
      <div class="views" id="view"></div>
    </div>
    <footer class="pfoot">
      <div class="pfoot-row">
        <button type="button" class="credit" data-act="about">Jadwal &amp; live GPS · Open Source (MIT)</button>
        <a class="pfoot-gh" href="https://github.com/sansaks-jpg/pantau-kereta" target="_blank" rel="noopener" aria-label="Kontribusi di GitHub"><svg class="i"><use href="#i-gh"/></svg><span>Kontribusi</span></a>
      </div>
    </footer>
  </aside>

  <div class="loading" id="loading" role="status">
    <div class="lcard">
      <div class="ltrain" aria-hidden="true"><i></i><i></i><i></i></div>
      <p class="lbrand">Pantau Kereta</p>
      <p class="lt" id="load-t">Memuat jadwal</p>
      <p class="ls" id="load-s">KRL, MRT, LRT, KA Bandara, Whoosh, dan KA jarak jauh di Jawa</p>
      <div class="ltrack"><i id="load-bar"></i></div>
      <button type="button" class="btn primary" id="load-retry" hidden>Coba lagi</button>
    </div>
  </div>

  <div class="sheet" id="about" hidden role="dialog" aria-modal="true" aria-label="Tentang Pantau Kereta"></div>
  <div class="toast" id="toast" role="status" aria-live="polite" hidden></div>
</div>
`;
