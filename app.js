/* app.js — Alpha-Glanz · Angebote & Rechnungen (PWA, offline) */
(function () {
'use strict';

// ============================================================ Zustand
var KEY = 'alpha-glanz-angebote-v1';

function frisch() {
  return {
    eingerichtet: false,
    firma: {
      name: 'Alpha-Glanz Gebäudereinigung',
      strasse: 'Marktstr. 10', plz: '85084', ort: 'Reichertshofen',
      tel: '+49 174 185 54 75', email: 'info@alpha-glanz.de',
      steuernummer: '', ustid: '', iban: '',
      logo: null, logoW: 0, logoH: 0,
      kleinunternehmer: false
    },
    satz: { verrechnungssatz: '', lohn: '', neben: '' },
    faktoren: { unterhalt: 0.30, grund: 1.00, glas: 0.60, treppe: 0.40 },
    zustand: { leicht: 0.8, normal: 1.0, stark: 1.3 },
    zahlungsziel: 14,
    gueltig: 30,
    rabattVorschlaege: '5, 10, 15',
    agb: { text: '', an: false },
    logos: {},
    objekte: [], angebote: [], rechnungen: [],
    zaehler: { angebot: {}, rechnung: {}, storno: {} },
    letzteSicherung: null,
    rev: 0
  };
}

var WOCHEN = 52 / 12;
var ZUSTAND = { leicht: 'leicht verschmutzt', normal: 'normal', stark: 'stark verschmutzt' };

var DIENSTE = {
  unterhalt: { name: 'Unterhaltsreinigung' },
  grund:     { name: 'Grundreinigung' },
  glas:      { name: 'Glasreinigung' },
  treppe:    { name: 'Treppenhausreinigung' }
};

var FREQ = {
  w1: { text: '1× pro Woche', wochen: 1 },
  w2: { text: '2× pro Woche', wochen: 2 },
  w3: { text: '3× pro Woche', wochen: 3 },
  w5: { text: '5× pro Woche', wochen: 5 },
  e1: { text: 'einmalig', wochen: 0 }
};

var S, LADEFEHLER = null;
var VERWORFEN = 0, LADEWARNUNG = '';
var schmutzig = false;   // wurde in ein Formular getippt? -> nicht automatisch neu laden
(function () {
  var roh = null;
  try { roh = localStorage.getItem(KEY); }
  catch (e) { LADEFEHLER = 'Speicher nicht verfuegbar (' + (e && e.message || e) + ')'; S = frisch(); return; }
  if (!roh) { S = frisch(); return; }
  try {
    var p = JSON.parse(roh);
    if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('Daten sind kein Objekt.');
    S = datenPruefen(p);
    if (VERWORFEN > 0) {
      try { localStorage.setItem(KEY + '-defekt-' + Date.now(), roh); } catch (e2) {}
      LADEWARNUNG = VERWORFEN + ' Belege waren beschaedigt und wurden nicht geladen. Der alte Stand liegt als Kopie in den Einstellungen.';
    }
  } catch (e) {
    try { localStorage.setItem(KEY + '-defekt-' + Date.now(), roh); } catch (e2) {}
    LADEFEHLER = String(e && e.message || e);
    S = frisch();
  }
})();
(function mischen() {
  try {
  var d = frisch();
  for (var k in d) if (S[k] === undefined) S[k] = d[k];
  for (k in d.firma) if (S.firma[k] === undefined) S.firma[k] = d.firma[k];
  for (k in d.satz) if (S.satz[k] === undefined) S.satz[k] = d.satz[k];
  for (k in d.faktoren) if (S.faktoren[k] === undefined) S.faktoren[k] = d.faktoren[k];
  for (k in d.zustand) if (S.zustand[k] === undefined) S.zustand[k] = d.zustand[k];
  if (!S.agb) S.agb = { text: '', an: false };
  if (S.agb.an === undefined) S.agb.an = false;
  if (!S.logos || typeof S.logos !== 'object') S.logos = {};
  logoUmzug();
  } catch (e) {
    try { localStorage.setItem(KEY + '-defekt-' + Date.now(), localStorage.getItem(KEY) || ''); } catch (e2) {}
    LADEFEHLER = String(e && e.message || e);
    S = frisch();
  }
})();

function speichern() {
  if (LADEFEHLER) {
    alert('Es wird noch nichts gespeichert: Die gespeicherten Daten waren beschaedigt. ' +
      'Bitte auf der Startseite „Neu anfangen“ waehlen.');
    return false;
  }
  try {
    // Hat ein anderer Tab inzwischen gespeichert? Dann nicht blind ueberschreiben.
    var roh = localStorage.getItem(KEY);
    if (roh) {
      var alt = null;
      try { alt = JSON.parse(roh); } catch (e) {}
      if (!alt || typeof alt !== 'object') {
        try { localStorage.setItem(KEY + '-defekt-' + Date.now(), roh); } catch (e2) {}
      } else {
        var altRev = (typeof alt.rev === 'number') ? alt.rev : 0;
        if (altRev !== (S.rev || 0)) {
          alert('Die Daten wurden in einem anderen Tab geaendert. Bitte die Seite neu laden – nicht gespeicherte Eingaben vorher notieren.');
          return false;
        }
      }
    }
    var altRevJ = S.rev || 0;
    S.rev = altRevJ + 1;
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) { S.rev = altRevJ; throw e; }
    return true;
  } catch (e) { alert('Speichern fehlgeschlagen (Speicher voll?): ' + e); return false; }
}

// ============================================================ Helfer
function E(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function bildOk(u) {
  return typeof u === 'string' && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+\/=]+$/.test(u);
}
// Logo: einmal in S.logos ablegen, Belege tragen nur die Kennung (spart Speicher)
function logoIdOk(v) {
  if (v == null || v === '' || typeof v !== 'string') return null;
  if (v.indexOf('data:') === 0) return bildOk(v) ? v : null;          // Altbestand: Daten-URL
  return /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : null;                  // Kennung
}
function logoBild(id) {
  if (!id) return null;
  if (String(id).indexOf('data:') === 0) return bildOk(id) ? id : null;
  return (S.logos && bildOk(S.logos[id])) ? S.logos[id] : null;
}
function logosAufraeumen() {
  if (!S.logos) return;
  var braucht = {};
  if (S.firma.logo) braucht[S.firma.logo] = 1;
  (S.angebote || []).forEach(function (a) { if (a.firma && a.firma.logo) braucht[a.firma.logo] = 1; });
  (S.rechnungen || []).forEach(function (r) { if (r.firma && r.firma.logo) braucht[r.firma.logo] = 1; });
  Object.keys(S.logos).forEach(function (k) { if (!braucht[k]) delete S.logos[k]; });
}
function neueLogoId() {
  var id;
  do { id = 'l' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); }
  while (S.logos && S.logos[id]);
  return id;
}
function logoUmzug() {
  if (!S.logos || typeof S.logos !== 'object') S.logos = {};
  function kennung(url) {
    for (var k in S.logos) if (S.logos[k] === url) return k;
    var id = neueLogoId();
    S.logos[id] = url;
    return id;
  }
  function wandle(f) {
    if (f && typeof f.logo === 'string' && f.logo.indexOf('data:') === 0) {
      if (!bildOk(f.logo)) { f.logo = null; return; }
      f.logo = kennung(f.logo);
    }
  }
  wandle(S.firma);
  (S.angebote || []).forEach(function (a) { if (a.firma) wandle(a.firma); });
  (S.rechnungen || []).forEach(function (r) { if (r.firma) wandle(r.firma); });
}
function ibanOk(iban) {
  var s = String(iban || '').replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  if (s.slice(0, 2) === 'DE' && s.length !== 22) return false;
  var r = s.slice(4) + s.slice(0, 4), n = '', i, c;
  for (i = 0; i < r.length; i++) {
    c = r.charCodeAt(i);
    n += (c >= 48 && c <= 57) ? r.charAt(i) : String(c - 55);
  }
  var rest = 0;
  for (i = 0; i < n.length; i++) rest = (rest * 10 + (n.charCodeAt(i) - 48)) % 97;
  return rest === 1;
}
function zahlSchlank(n) {
  return (Number(n) || 0).toLocaleString('de-DE', { maximumFractionDigits: 2 });
}
function kurz(t, max) {
  t = String(t == null ? '' : t);
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}
function euro(n) {
  if (n === '' || n == null || isNaN(n)) return '–';
  var v = Number(n); if (v === 0) v = 0;
  return v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
}
function euroZahl(n) {
  if (n == null || isNaN(n)) return '0,00';
  var v = Number(n); if (v === 0) v = 0;
  return v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function zahlDE(n, d) {
  if (n == null || isNaN(n)) return '0';
  var v = Number(n); if (v === 0) v = 0;
  return v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
}
function isoHeute() {
  var d = new Date();
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
function datumDE(iso) {
  if (!iso) return '';
  var t = String(iso).split('-');
  if (t.length !== 3 || !/^\d{4}$/.test(t[0]) || !/^\d{2}$/.test(t[1]) || !/^\d{2}$/.test(t[2])) return '';
  return t[2] + '.' + t[1] + '.' + t[0];
}
function datumAusDE(tt, mm, jj) {
  var d = Number(tt), m = Number(mm), j = Number(jj);
  if (!(j >= 1900 && j <= 2200) || !(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return '';
  var dt = new Date(j, m - 1, d);
  if (dt.getFullYear() !== j || dt.getMonth() !== m - 1 || dt.getDate() !== d) return '';
  return j + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2);
}
function plusTage(iso, tage) {
  var d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + Number(tage || 0));
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
function uid() { return 'i' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); }

// ============================================================ Rechnung
function stundenRechnen(dienst, flaeche, frequenz, zustand) {
  var f = Number(S.faktoren[dienst]) || 0;
  var z = Number(S.zustand[zustand || 'normal']) || 1;
  var fl = Math.max(0, Number(flaeche) || 0);
  var st = fl * f * z / 60;
  if (frequenz === 'e1') return st;
  var w = FREQ[frequenz] ? FREQ[frequenz].wochen : 0;
  return st * w * WOCHEN;
}

function satzZahl() { return Number(S.satz.verrechnungssatz) || 0; }

function positionText(p) {
  var d = DIENSTE[p.dienst] ? DIENSTE[p.dienst].name : p.dienst;
  var f = FREQ[p.frequenz] ? FREQ[p.frequenz].text : p.frequenz;
  var z = (p.zustand && p.zustand !== 'normal') ? ZUSTAND[p.zustand] : '';
  var t = d + ', ' + zahlSchlank(p.flaeche) + ' m², ' + f + (z ? ', ' + z : '');
  if (p.frequenz !== 'e1') t += ' (monatlich)';
  if (p.pers) t += ', ' + p.pers + (p.pers === 1 ? ' Person' : ' Personen');
  return t;
}

/** Minuten, die EINE Person pro Einsatz vor Ort ist. */
function einsatzMinuten(dienst, flaeche, frequenz, zustand, pers) {
  var gesamt = stundenRechnen(dienst, flaeche, frequenz, zustand);
  var proMonat = frequenz === 'e1' ? 1 : (FREQ[frequenz] ? FREQ[frequenz].wochen * WOCHEN : 1);
  var proEinsatz = gesamt / proMonat;
  return proEinsatz * 60 / Math.max(1, Number(pers) || 1);
}

function margeBerechnen(positionen, rabattProzent, kalk) {
  var h = 0, personal = 0;
  var lohnSatz = (kalk && kalk.lohn != null) ? Number(kalk.lohn) : (Number(S.satz.lohn) || 0);
  var nebenSatz = (kalk && kalk.neben != null) ? Number(kalk.neben) : (Number(S.satz.neben) || 0);
  (positionen || []).forEach(function (p) {
    h += Number(p.stunden) || 0;
    personal += (Number(p.stunden) || 0) * lohnSatz;
  });
  var su = summeRechnen(positionen, true, rabattProzent);
  var rabatt = su.rabatt;
  var netto = su.nachRabatt;
  var neben = personal * nebenSatz / 100;
  var kosten = personal + neben;
  var bleibt = netto - kosten;
  return {
    stunden: h, umsatz: netto, rabatt: rabatt, personal: personal, neben: neben,
    kosten: kosten, bleibt: bleibt,
    prozent: netto > 0 ? bleibt / netto * 100 : 0,
    anteilPersonal: netto > 0 ? personal / netto * 100 : 0,
    anteilNeben: netto > 0 ? neben / netto * 100 : 0,
    proStunde: h > 0 ? bleibt / h : 0
  };
}

function summeRechnen(positionen, klein, rabattProzent) {
  var netto = 0;
  (positionen || []).forEach(function (p) { netto += Math.round((Number(p.preis) || 0) * 100); });
  var rabatt = Math.round(netto * (Number(rabattProzent) || 0) / 100);
  var nachRabatt = netto - rabatt;
  var mwst = klein ? 0 : Math.round(nachRabatt * 0.19);
  return { netto: netto / 100, rabatt: rabatt / 100, nachRabatt: nachRabatt / 100,
           mwst: mwst / 100, brutto: (nachRabatt + mwst) / 100 };
}

function neueNummer(art) {
  var j = new Date().getFullYear();
  if (!S.zaehler[art]) S.zaehler[art] = {};
  var n = (S.zaehler[art][j] || 0) + 1;
  S.zaehler[art][j] = n;
  var drei = String(n).padStart(3, '0');
  if (art === 'angebot') return 'A-' + j + '-' + drei;
  if (art === 'storno') return 'S-' + j + '-' + drei;
  return j + '-' + drei;
}

function findeObjekt(id) {
  for (var i = 0; i < S.objekte.length; i++) if (S.objekte[i].id === id) return S.objekte[i];
  return null;
}
function findeAngebot(id) {
  for (var i = 0; i < S.angebote.length; i++) if (S.angebote[i].id === id) return S.angebote[i];
  return null;
}
function findeRechnung(id) {
  for (var i = 0; i < S.rechnungen.length; i++) if (S.rechnungen[i].id === id) return S.rechnungen[i];
  return null;
}

// Fotos: IndexedDB (grosse Daten gehoeren nicht in localStorage)
var FOTOS = (function () {
  var dbp = null;
  function auf() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      var r = indexedDB.open('ag-fotos', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('fotos', { keyPath: 'id' }); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return dbp;
  }
  function tu(art, fn) {
    return auf().then(function (db) {
      return new Promise(function (res, rej) {
        var t = db.transaction('fotos', art), s = t.objectStore('fotos');
        var q = fn(s);
        t.oncomplete = function () { res(q && q.result); };
        t.onerror = function () { rej(t.error); };
        t.onabort = function () { rej(t.error || new Error('Transaktion abgebrochen')); };
      });
    });
  }
  return {
    legen: function (f) { return tu('readwrite', function (s) { return s.put(f); }); },
    holen: function (id) { return tu('readonly', function (s) { return s.get(id); }); },
    loeschen: function (id) { return tu('readwrite', function (s) { return s.delete(id); }); },
    alle: function () { return tu('readonly', function (s) { return s.getAll(); }); }
  };
})();

// Bild verkleinern -> JPEG-Daten-URL
function bildKlein(datei, maxKante) {
  return new Promise(function (res, rej) {
    var fr = new FileReader();
    fr.onload = function () {
      var img = new Image();
      img.onload = function () {
        var b = img.width, h = img.height, k = Math.min(1, (maxKante || 1280) / Math.max(b, h));
        var c = document.createElement('canvas');
        c.width = Math.round(b * k); c.height = Math.round(h * k);
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        res({ url: c.toDataURL('image/jpeg', 0.78), w: c.width, h: c.height });
      };
      img.onerror = rej;
      img.src = fr.result;
    };
    fr.onerror = rej;
    fr.readAsDataURL(datei);
  });
}

function dataUrlBytes(url) {
  var b64 = String(url).split(',')[1] || '';
  var bin = atob(b64), out = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// ============================================================ Sicherung
// Eine Datei mit allem: Firmendaten, Objekte, Angebote, Rechnungen, Fotos.
// Zum Weitergeben (WhatsApp, Drive) und fuer den Geraetewechsel.
function vorherKopie(inhalt) {
  try { localStorage.setItem(KEY + '-vorher-' + Date.now(), inhalt); } catch (e) { throw e; }
  try {
    var ks = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf(KEY + '-vorher-') === 0) ks.push(k);
    }
    ks.sort();
    while (ks.length > 3) { localStorage.removeItem(ks.shift()); }
  } catch (e2) {}
}

function sicherungErstellen(ohneFotos) {
  function gebrauchteFotos() {
    var ids = {};
    S.objekte.forEach(function (o) { (o.fotos || []).forEach(function (f) { ids[f] = 1; }); });
    return FOTOS.alle().then(function (alle) {
      return (alle || []).filter(function (f) { return ids[f.id]; });
    });
  }
  return (ohneFotos ? Promise.resolve([]) : gebrauchteFotos()).then(function (fotos) {
    try {
      var roh = localStorage.getItem(KEY);
      if (roh) {
        var alt = JSON.parse(roh);
        if (alt && typeof alt.rev === 'number' && alt.rev !== (S.rev || 0)) {
          var ek = new Error('Die Daten wurden in einem anderen Tab geaendert. Bitte die Seite neu laden.');
          ek.konflikt = true;
          throw ek;
        }
      }
    } catch (e0) { if (e0 && e0.konflikt) throw e0; }
    var paket = { app: 'alpha-glanz-angebote', version: 1, datum: new Date().toISOString(),
                  daten: Object.assign({}, S, { letzteSicherung: isoHeute() }), fotos: fotos || [] };
    return JSON.stringify(paket);
  });
}

function fotosAufraeumen() {
  if (LADEFEHLER) return;                 // bei beschaedigten Daten nichts loeschen
  try {
    var roh = localStorage.getItem(KEY);
    if (!roh) return;
    var gebraucht = {};
    function sammle(x) {
      if (!x || typeof x !== 'object') return;
      (x.objekte || []).forEach(function (o) { (o.fotos || []).forEach(function (f) { gebraucht[f] = 1; }); });
    }
    try { sammle(JSON.parse(roh)); } catch (e1) { return; }   // unlesbar -> nichts loeschen
    try {
      for (var ki = 0; ki < localStorage.length; ki++) {
        var kk = localStorage.key(ki);
        if (kk && (kk.indexOf(KEY + '-vorher') === 0 || kk.indexOf(KEY + '-defekt-') === 0)) {
          try { sammle(JSON.parse(localStorage.getItem(kk) || 'null')); } catch (e2) {}
        }
      }
    } catch (e3) {}
    FOTOS.alle().then(function (alle) {
      var jetzt = Date.now();
      (alle || []).forEach(function (f) {
        // nur aeltere Waisen loeschen (juengere koennen zu einem anderen Tab gehoeren)
        if (!gebraucht[f.id] && (!f.t || jetzt - f.t > 86400000)) FOTOS.loeschen(f.id).catch(function () {});
      });
    }).catch(function () {});
  } catch (e) {}
}

function sicherungTeilen(text) {
  var name = 'alpha-glanz-sicherung-' + isoHeute() + '.json';
  var blob = new Blob([text], { type: 'application/json' });
  var datei = new File([blob], name, { type: 'application/json' });
  function herunterladen() {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    return true;
  }
  if (navigator.canShare && navigator.canShare({ files: [datei] })) {
    return navigator.share({ files: [datei], title: name })
      .then(function () { return true; })
      .catch(function (e) {
        if (e && e.name === 'AbortError') return false;
        return herunterladen();
      });
  }
  return Promise.resolve(herunterladen());
}

function zaehlerMergen(daten) {
  var alt = S.zaehler || {};
  if (!daten.zaehler) daten.zaehler = { angebot: {}, rechnung: {}, storno: {} };
  ['angebot', 'rechnung', 'storno'].forEach(function (art) {
    var q = alt[art] || {};
    if (!daten.zaehler[art]) daten.zaehler[art] = {};
    for (var j in q) {
      daten.zaehler[art][j] = Math.max(daten.zaehler[art][j] || 0, Number(q[j]) || 0);
    }
  });
  return daten;
}

function rabattVorschlaegeOk(s) {
  s = String(s || '').trim();
  if (!s) return false;
  var mitStrich = s.indexOf(';') >= 0;
  var teile = mitStrich ? s.split(';') : s.split(',');
  for (var i = 0; i < teile.length; i++) {
    var t = teile[i].trim();
    if (!t) continue;
    if (!(mitStrich ? /^\d+([.,]\d+)?$/ : /^\d+$/).test(t)) return false;
  }
  return true;
}

function datenPruefen(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('Sicherung ohne Daten.');
  function txt(v, max) {
    if (v == null) return '';
    var s = typeof v === 'string' ? v : String(v);
    return (max && s.length > max) ? s.slice(0, max) : s;
  }
  function zahl(v, def, min, max) {
    var n = Number(v);
    if (!isFinite(n)) return def;
    if (min != null && n < min) n = min;
    if (max != null && n > max) n = max;
    return n;
  }
  function isoDatum(v) { return (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) ? v : ''; }
  function kundePruefen(k) {
    k = (k && typeof k === 'object' && !Array.isArray(k)) ? k : {};
    return { name: txt(k.name, 200), strasse: txt(k.strasse, 200), plz: txt(k.plz, 20), ort: txt(k.ort, 200) };
  }
  function posPruefen(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
    if (!DIENSTE[x.dienst]) return null;                              // unbekannte Leistung verwerfen
    var prX = Number(x.preis) || 0, stX = Number(x.stunden) || 0, saX = Number(x.satz) || 0;
    if (Math.abs(prX - stX * saX) > Math.max(0.01, 0.005 * saX + 0.01)) return null;
    return {
      dienst: x.dienst, flaeche: zahl(x.flaeche, 0, 0, 1e8),
      frequenz: FREQ[x.frequenz] ? x.frequenz : 'e1',
      pers: Math.max(1, Math.round(zahl(x.pers, 1, 1, 999))),
      zustand: (x.zustand === 'leicht' || x.zustand === 'stark') ? x.zustand : 'normal',
      stunden: zahl(x.stunden, 0, 0, 1e8), satz: zahl(x.satz, 0, 0, 1e6), preis: zahl(x.preis, 0, 0, 1e9),
      text: txt(x.text, 500)
    };
  }
  function firmaPruefen(f) {
    f = (f && typeof f === 'object' && !Array.isArray(f)) ? f : {};
    var basis = frisch().firma, out = {};
    for (var k in basis) {
      if (k === 'logo') out.logo = logoIdOk(f.logo);
      else if (k === 'logoW' || k === 'logoH') out[k] = Math.round(zahl(f[k], 0, 0, 20000));
      else if (k === 'kleinunternehmer') out[k] = !!f[k];
      else out[k] = txt(f[k], 300);
    }
    return out;
  }
  function belegPruefen(x, art) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
    if (typeof x.id !== 'string' || !x.id) return null;
    var rohePos = Array.isArray(x.positionen) ? x.positionen : [];
    var pos = rohePos.map(posPruefen).filter(Boolean);
    if (!pos.length) return null;                                     // Beleg ohne Positionen
    if (rohePos.length && pos.length < rohePos.length) return null;   // kaputte Position -> ganzer Beleg weg
    var b = {
      id: x.id, nummer: txt(x.nummer, 60) || '-', datum: isoDatum(x.datum) || isoHeute(),
      kunde: kundePruefen(x.kunde),
      positionen: pos,
      rabatt: (x.rabatt && typeof x.rabatt === 'object') ?
        { prozent: zahl(x.rabatt.prozent, 0, 0, 100), text: txt(x.rabatt.text, 200) } : { prozent: 0, text: '' },
      firma: firmaPruefen(x.firma),
      zahlungsziel: Math.max(1, Math.round(zahl(x.zahlungsziel, 14, 1, 365))),
      agb: { an: !!(x.agb && x.agb.an), text: txt(x.agb && x.agb.text, 20000) },
      kalk: (x.kalk && typeof x.kalk === 'object' && x.kalk.lohn != null && x.kalk.neben != null &&
             isFinite(Number(x.kalk.lohn)) && isFinite(Number(x.kalk.neben))) ?
        { lohn: zahl(x.kalk.lohn, 0, 0, 1e6), neben: zahl(x.kalk.neben, 0, 0, 1000) } : null
    };
    if (art === 'angebot') {
      b.gueltigBis = isoDatum(x.gueltigBis);
      b.objektId = txt(x.objektId, 80);
    } else {
      b.leistungsdatum = isoDatum(x.leistungsdatum);
      b.faelligAm = isoDatum(x.faelligAm);
      b.angebotId = txt(x.angebotId, 80);
      if (isoDatum(x.storniert)) b.storniert = isoDatum(x.storniert);
      if (typeof x.stornoNummer === 'string' && /^S-\d{4}-\d{1,6}$/.test(x.stornoNummer)) b.stornoNummer = x.stornoNummer;
    }
    return b;
  }
  function objektPruefen(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
    if (typeof x.id !== 'string' || !x.id) return null;
    return {
      id: x.id, name: txt(x.name, 200), kunde: txt(x.kunde, 200), strasse: txt(x.strasse, 200),
      plz: txt(x.plz, 20), ort: txt(x.ort, 200), flaeche: txt(x.flaeche, 20),
      zustand: (x.zustand === 'leicht' || x.zustand === 'stark') ? x.zustand : 'normal',
      zugang: txt(x.zugang, 2000), notiz: txt(x.notiz, 2000),
      fotos: Array.isArray(x.fotos) ? x.fotos.filter(function (f) {
        return typeof f === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(f);
      }).slice(0, 200) : []
    };
  }

  VERWORFEN = 0;
  var out = frisch();
  out.firma = firmaPruefen(d.firma);
  var ds = (d.satz && typeof d.satz === 'object') ? d.satz : {};
  for (var k in out.satz) {
    var sv = Number(String(ds[k] == null ? '' : ds[k]).replace(',', '.'));
    out.satz[k] = (String(ds[k] == null ? '' : ds[k]).trim() !== '' && isFinite(sv)) ?
      String(Math.round(sv * 100) / 100) : '';
  }
  var dfa = (d.faktoren && typeof d.faktoren === 'object') ? d.faktoren : {};
  for (k in out.faktoren) { var vf = Number(dfa[k]); if (isFinite(vf) && vf > 0) out.faktoren[k] = vf; }
  var dzu = (d.zustand && typeof d.zustand === 'object') ? d.zustand : {};
  for (k in out.zustand) { var vz = Number(dzu[k]); if (isFinite(vz) && vz > 0) out.zustand[k] = vz; }
  out.zahlungsziel = Math.max(1, Math.round(zahl(d.zahlungsziel, 14, 1, 365)));
  out.gueltig = Math.max(1, Math.round(zahl(d.gueltig, 30, 1, 365)));
  out.rabattVorschlaege = rabattVorschlaegeOk(txt(d.rabattVorschlaege, 200)) ? txt(d.rabattVorschlaege, 200) : '5, 10, 15';
  out.agb = { an: !!(d.agb && d.agb.an), text: txt(d.agb && d.agb.text, 20000) };
  out.eingerichtet = !!d.eingerichtet && Number(out.satz.verrechnungssatz) > 0;
  out.letzteSicherung = isoDatum(d.letzteSicherung) || null;
  out.rev = Math.max(0, Math.round(zahl(d.rev, 0, 0, 1e9)));

  // Logo-Bibliothek: Bilder einmal, Belege tragen nur die Kennung
  out.logos = {};
  if (d.logos && typeof d.logos === 'object' && !Array.isArray(d.logos)) {
    for (var lk in d.logos) {
      if (/^[A-Za-z0-9_-]{1,40}$/.test(lk) && bildOk(d.logos[lk])) out.logos[lk] = d.logos[lk];
    }
  }

  function belege(arr, art) {
    if (!Array.isArray(arr)) return [];
    var raus = [];
    arr.forEach(function (x) { var b = belegPruefen(x, art); if (b) raus.push(b); else VERWORFEN++; });
    return raus;
  }
  out.objekte = Array.isArray(d.objekte) ? d.objekte.map(objektPruefen).filter(Boolean) : [];
  out.angebote = belege(d.angebote, 'angebot');
  out.rechnungen = belege(d.rechnungen, 'rechnung');

  // Zaehler nie kleiner als die hoechste Nummer, die wirklich in den Belegen steht
  out.zaehler = { angebot: {}, rechnung: {}, storno: {} };
  if (d.zaehler && typeof d.zaehler === 'object') {
    ['angebot', 'rechnung', 'storno'].forEach(function (art) {
      var q = d.zaehler[art] || {};
      for (var j in q) if (/^\d{4}$/.test(j)) {
        out.zaehler[art][j] = Math.max(out.zaehler[art][j] || 0, Math.round(zahl(q[j], 0, 0, 99999)));
      }
    });
  }
  out.angebote.forEach(function (a) {
    var m = /^A-(\d{4})-(\d{1,6})$/.exec(a.nummer || '');
    if (m) out.zaehler.angebot[m[1]] = Math.max(out.zaehler.angebot[m[1]] || 0, Math.min(Number(m[2]), 99999));
  });
  out.rechnungen.forEach(function (r) {
    var m = /^(\d{4})-(\d{1,6})$/.exec(r.nummer || '');
    if (m) out.zaehler.rechnung[m[1]] = Math.max(out.zaehler.rechnung[m[1]] || 0, Math.min(Number(m[2]), 99999));
    var st = /^S-(\d{4})-(\d{1,6})$/.exec(r.stornoNummer || '');
    if (st) out.zaehler.storno[st[1]] = Math.max(out.zaehler.storno[st[1]] || 0, Math.min(Number(st[2]), 99999));
  });
  return out;
}

function sicherungEinlesen(text) {
  if (typeof text !== 'string' || !text.length || text.length > 12 * 1024 * 1024) throw new Error('Sicherung ist leer oder zu gross.');
  var paket = JSON.parse(text);
  if (!paket || paket.app !== 'alpha-glanz-angebote' || !paket.daten) {
    throw new Error('Das ist keine Sicherung dieser App.');
  }
  if (Number(paket.version) > 1) throw new Error('Die Sicherung stammt aus einer neueren Version.');
  var daten = datenPruefen(paket.daten);
  if (VERWORFEN > 0 && !confirm(VERWORFEN + ' Belege in der Sicherung sind beschaedigt und wuerden verworfen. Trotzdem einlesen?')) {
    throw new Error('Abgebrochen – es wurde nichts geaendert.');
  }
  zaehlerMergen(daten);

  var fotos = Array.isArray(paket.fotos) ? paket.fotos.filter(function (f) {
    return f && typeof f.id === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(f.id) &&
      bildOk(f.url) && f.url.length < 1500000;
  }).slice(0, 500) : [];
  var ok = 0, fehl = 0, geschrieben = [], altMap = {};

  return FOTOS.alle().then(function (alt) {
    (alt || []).forEach(function (f) { altMap[f.id] = f; });
    return Promise.all(fotos.map(function (f) {
      if (altMap[f.id] && altMap[f.id].url === f.url) { ok++; return null; }   // schon da
      var bild = { id: f.id, url: f.url, w: Math.max(0, Number(f.w) || 0), h: Math.max(0, Number(f.h) || 0),
                   name: String(f.name || '').slice(0, 200), t: Date.now() };
      return FOTOS.legen(bild).then(function () { ok++; geschrieben.push(f.id); })
        .catch(function () { fehl++; });
    }));
  }).then(function () {
    if (fehl > 0) throw new Error(fehl + ' Fotos konnten nicht gespeichert werden – es wurde nichts geaendert.');
    var vorher = JSON.stringify(S);
    try { vorherKopie(vorher); }
    catch (e) { throw new Error('Kein Platz fuer die Sicherungskopie – es wurde nichts geaendert.'); }
    var altRev = S.rev || 0;
    S = daten;
    logosAufraeumen();
    S.rev = altRev;
    if (!speichern()) { S = JSON.parse(vorher); var fe = new Error('Speichern fehlgeschlagen.'); fe.still = true; throw fe; }
    return { ok: ok, fehl: 0 };
  }).catch(function (e) {
    // Fotos zurueckdrehen: ueberschriebene wiederherstellen, neue entfernen
    geschrieben.forEach(function (id) {
      if (altMap[id]) FOTOS.legen(altMap[id]).catch(function () {});
      else FOTOS.loeschen(id).catch(function () {});
    });
    throw e;
  });
}

// ============================================================ PDF
function kurzBreit(t, maxMm, groesse, fett) {
  t = String(t == null ? '' : t);
  if (pdfBreiteMm(t, groesse, fett) <= maxMm) return t;
  while (t.length > 1 && pdfBreiteMm(t + '…', groesse, fett) > maxMm) t = t.slice(0, -1);
  return t + '…';
}

function pdfFuss(doc, seite, gesamt, F) {
  F = F || S.firma;
  var grau = [0.45, 0.47, 0.49];
  doc.linie(20, 277, 190, 277, { dicke: 0.3, farbe: [0.8, 0.8, 0.8] });
  var z1 = kurz([F.name, F.strasse, (F.plz + ' ' + F.ort).trim()].filter(Boolean).join(' · '), 95);
  doc.text(20, 281, kurzBreit(z1, 130, 7.5, false), { size: 7.5, farbe: grau });
  var z2 = [];
  if (F.steuernummer) z2.push('Steuernummer: ' + F.steuernummer);
  if (F.ustid) z2.push('USt-ID: ' + F.ustid);
  var ibanZ = F.iban ? ('IBAN: ' + F.iban) : '';
  if (z2.length && ibanZ && (z2.join(' · ') + ' · ' + ibanZ).length > 95) {
    doc.text(20, 284.5, kurz(z2.join(' · '), 95), { size: 7.5, farbe: grau });
    doc.text(20, 288, kurz(ibanZ, 95), { size: 7.5, farbe: grau });
  } else {
    if (ibanZ) z2.push(ibanZ);
    if (z2.length) doc.text(20, 284.5, kurz(z2.join(' · '), 95), { size: 7.5, farbe: grau });
  }
  doc.text(190, 281, 'Seite ' + seite + ' von ' + gesamt, { size: 7.5, farbe: grau, align: 'right' });
}

function pdfTabellenkopf(doc, y) {
  var grau = [0.42, 0.44, 0.46];
  doc.text(20, y, 'Pos.', { size: 8, fett: true, farbe: grau });
  doc.text(28, y, 'Leistung', { size: 8, fett: true, farbe: grau });
  doc.text(124, y, 'Menge', { size: 8, fett: true, farbe: grau, align: 'right' });
  doc.text(126, y, 'Einheit', { size: 8, fett: true, farbe: grau });
  doc.text(162, y, 'Einzelpreis', { size: 8, fett: true, farbe: grau, align: 'right' });
  doc.text(190, y, 'Gesamt', { size: 8, fett: true, farbe: grau, align: 'right' });
  doc.linie(20, y + 2.5, 190, y + 2.5, { dicke: 0.4, farbe: [0.65, 0.65, 0.65] });
  return y + 8;
}

// ---------------------------------------------------------- QR zum Bezahlen (SEPA / GiroCode)
var EWR_LAND = { AT:1,BE:1,BG:1,HR:1,CY:1,CZ:1,DK:1,EE:1,FI:1,FR:1,GR:1,HU:1,IE:1,IT:1,LV:1,LT:1,LU:1,MT:1,
                NL:1,PL:1,PT:1,RO:1,SK:1,SI:1,ES:1,SE:1,IS:1,LI:1,NO:1 };

function epcQrText(d, betrag) {
  var F = d.firma || S.firma;
  var iban = String(F.iban || '').replace(/\s+/g, '').toUpperCase();
  if (!iban || !ibanOk(iban)) return '';
  if (!EWR_LAND[iban.slice(0, 2)]) return '';      // ohne BIC nur im EWR erlaubt
  var name = String(F.name || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 70);
  var zweck = ('Rechnung ' + (d.nummer || '')).replace(/[\r\n]+/g, ' ').trim().slice(0, 140);
  var summe = 'EUR' + (Math.round(Number(betrag) * 100) / 100).toFixed(2);
  // EPC069-12 v2: BCD, Version, Zeichensatz, SCT, BIC(leer), Name, IBAN, Betrag, Zweckcode(leer), Referenz(leer), Verwendungszweck
  return ['BCD', '002', '1', 'SCT', '', name, iban, summe, '', '', zweck].join('\n');
}

function qrMatrix(text) {
  try {
    qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
    var qr = qrcode(0, 'M');
    qr.addData(text, 'Byte');
    qr.make();
    var n = qr.getModuleCount(), m = [], r, c;
    for (r = 0; r < n; r++) { m[r] = []; for (c = 0; c < n; c++) m[r][c] = qr.isDark(r, c); }
    return { n: n, m: m };
  } catch (e) { return null; }
}

function qrZeichnen(doc, qm, x, y, groesse) {
  var n = qm.n, m = groesse / n, r, c;
  doc.balken(x - 4 * m, y - 4 * m, groesse + 8 * m, groesse + 8 * m, [1, 1, 1]);   // Ruhezone
  for (r = 0; r < n; r++) {
    for (c = 0; c < n; c++) {
      if (qm.m[r][c]) doc.balken(x + c * m, y + r * m, m + 0.02, m + 0.02, [0, 0, 0]);
    }
  }
}

function pdfBauen(art, d) {
  var doc = new PdfDoc();
  var F = d.firma || S.firma;
  var AGB = d.agb || S.agb || {};
  var grau = [0.42, 0.44, 0.46];
  var klein = !!F.kleinunternehmer;
  var angebot = art === 'angebot';
  var storno = art === 'storno';
  var sgn = storno ? -1 : 1;

  var lg = logoBild(F.logo);
  var lgB = lg ? dataUrlBytes(lg) : null;
  if (lgB && lgB.length > 4 && lgB[0] === 0xFF && lgB[1] === 0xD8) {     // nur echtes JPEG ins PDF
    try { doc.bildHinzufuegen('logo', lgB, F.logoW || 720, F.logoH || 393); } catch (e) { lgB = null; }
  } else { lgB = null; }

  doc.neueSeite();

  // --- Briefkopf links
  doc.text(20, 22, kurz(F.name, 60), { size: 11, fett: true });
  var kopf = [F.strasse, (F.plz + ' ' + F.ort).trim(), F.tel ? 'Tel. ' + F.tel : '', F.email].filter(Boolean);
  for (var i = 0; i < kopf.length; i++) doc.text(20, 27.5 + i * 4.4, kurz(kopf[i], 46), { size: 8.5, farbe: grau });

  // --- Logo rechts
  if (lgB) {
    var lh = 15, lw = lh * ((F.logoW || 720) / (F.logoH || 393));
    if (lw > 44) { lw = 44; lh = lw * ((F.logoH || 393) / (F.logoW || 720)); }
    doc.bild('logo', 190 - lw, 15, lw, lh);
  }

  // --- Titel rechts
  var y = lgB ? 46 : 30;
  doc.text(190, y, angebot ? 'ANGEBOT' : (storno ? 'STORNORECHNUNG' : 'RECHNUNG'),
    { size: storno ? 17 : 21, fett: true, align: 'right' });
  y += 8;
  doc.text(190, y, angebot ? ('Nr. ' + d.nummer) :
    (storno ? ('Stornonummer: ' + (d.stornoNummer || '-')) : ('Rechnungsnummer: ' + d.nummer)), { size: 9.5, align: 'right' });
  y += 4.4;
  if (angebot) {
    doc.text(190, y, 'Datum: ' + datumDE(d.datum), { size: 9.5, align: 'right' });
    y += 4.4;
    if (d.gueltigBis) doc.text(190, y, 'Gültig bis: ' + datumDE(d.gueltigBis), { size: 9.5, align: 'right' });
  } else if (storno) {
    doc.text(190, y, 'Datum: ' + datumDE(d.storniert || d.datum), { size: 9.5, align: 'right' });
    y += 4.4;
    doc.text(190, y, 'Storniert Rechnung ' + d.nummer + ' vom ' + datumDE(d.datum), { size: 9.5, align: 'right' });
  } else {
    doc.text(190, y, 'Rechnungsdatum: ' + datumDE(d.datum), { size: 9.5, align: 'right' });
    y += 4.4;
    if (d.leistungsdatum) doc.text(190, y, 'Leistungsdatum: ' + datumDE(d.leistungsdatum), { size: 9.5, align: 'right' });
    if (d.storniert) {
      y += 6;
      doc.text(190, y, 'STORNIERT am ' + datumDE(d.storniert), { size: 11, fett: true, farbe: [0.7, 0.1, 0.1], align: 'right' });
    }
  }

  // --- Empfänger
  var k = d.kunde || {};
  var y2 = 74;
  var kZeilen = pdfUmbruch(k.name || '', 60, 10.5, true).slice(0, 2);
  for (var kz = 0; kz < kZeilen.length; kz++) doc.text(20, y2 + kz * 5, kZeilen[kz], { size: 10.5, fett: true });
  y2 += kZeilen.length * 5;
  if (k.strasse) { doc.text(20, y2, kurz(k.strasse, 55), { size: 10.5 }); y2 += 5; }
  var ort = ((k.plz || '') + ' ' + (k.ort || '')).trim();
  if (ort) doc.text(20, y2, kurz(ort, 55), { size: 10.5 });

  // --- Anrede
  y = 98;
  doc.text(20, y, 'Sehr geehrte Damen und Herren,', { size: 10 });
  y += 6;
  doc.text(20, y, angebot ? 'wir bieten Ihnen folgende Leistungen an:' :
    'für die erbrachten Leistungen berechnen wir:', { size: 10 });
  y += 10;

  // --- Tabelle
  y = pdfTabellenkopf(doc, y);
  var pos = d.positionen || [];
  for (i = 0; i < pos.length; i++) {
    var p = pos[i];
    var text = p.text || positionText(p);
    var zeilen = pdfUmbruch(text, 76, 9, false);
    if (y + zeilen.length * 4.2 + 8 > 262) {
      doc.neueSeite();
      y = pdfTabellenkopf(doc, 25);
    }
    doc.text(20, y, String(i + 1), { size: 9 });
    for (var z = 0; z < zeilen.length; z++) doc.text(28, y + z * 4.2, zeilen[z], { size: 9 });
    doc.text(124, y, zahlDE(p.stunden, 2), { size: 9, align: 'right' });
    doc.text(126, y, 'Std.', { size: 9 });
    doc.text(162, y, euroZahl(sgn * (Number(p.satz) || 0)), { size: 9, align: 'right' });
    doc.text(190, y, euroZahl(sgn * (Number(p.preis) || 0)), { size: 9, align: 'right' });
    y += zeilen.length * 4.2 + 2.6;
  }

  // --- Summen
  var su = summeRechnen(pos, klein, d.rabatt && d.rabatt.prozent);
  if (y > 218) { doc.neueSeite(); y = 25; }
  y += 4;
  doc.linie(118, y, 190, y, { dicke: 0.4, farbe: [0.65, 0.65, 0.65] });
  y += 6;
  doc.text(118, y, 'Zwischensumme netto', { size: 9 });
  doc.text(190, y, euroZahl(sgn * su.netto), { size: 9, align: 'right' });
  y += 5;
  if (su.rabatt > 0) {
    var rtxt = kurz('Rabatt ' + zahlSchlank(d.rabatt.prozent) + ' %' + (d.rabatt.text ? ' (' + d.rabatt.text + ')' : ''), 46);
    doc.text(118, y, rtxt, { size: 9 });
    doc.text(190, y, (storno ? '+ ' : '- ') + euroZahl(su.rabatt), { size: 9, align: 'right' });
    y += 5;
  }
  if (!klein) {
    doc.text(118, y, 'Umsatzsteuer 19 %', { size: 9 });
    doc.text(190, y, euroZahl(sgn * su.mwst), { size: 9, align: 'right' });
    y += 5;
  }
  doc.text(118, y, 'Gesamtbetrag', { size: 10.5, fett: true });
  doc.text(190, y, euroZahl(sgn * su.brutto), { size: 10.5, fett: true, align: 'right' });
  y += 12;

  // --- Schlusstext (mit Seitenumbruch, sonst laeuft er unten aus der Seite)
  var ziel = d.zahlungsziel || S.zahlungsziel || 14;
  function platz(h) { if (y + h > 268) { doc.neueSeite(); y = 25; } }
  if (angebot) {
    if (d.gueltigBis) { platz(5); doc.text(20, y, 'Dieses Angebot ist gültig bis ' + datumDE(d.gueltigBis) + '.', { size: 9.5 }); y += 5; }
    platz(5); doc.text(20, y, 'Zahlungsziel: ' + ziel + ' Tage nach Rechnungsdatum.', { size: 9.5 }); y += 5;
    if (klein) { platz(5); doc.text(20, y, 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.', { size: 9.5 }); y += 5; }
  } else if (storno) {
    platz(5); doc.text(20, y, 'Hiermit stornieren wir die Rechnung Nr. ' + d.nummer + ' vom ' + datumDE(d.datum) + '.', { size: 9.5 }); y += 5;
    platz(5); doc.text(20, y, 'Der Betrag wird nicht zur Zahlung fällig.', { size: 9.5 }); y += 5;
    if (klein) { platz(5); doc.text(20, y, 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.', { size: 9.5 }); y += 5; }
  } else {
    if (d.storniert) {
      platz(5); doc.text(20, y, 'Diese Rechnung wurde am ' + datumDE(d.storniert) + ' storniert.', { size: 9.5 }); y += 5;
    } else {
      if (d.faelligAm) { platz(5); doc.text(20, y, 'Zahlbar bis ' + datumDE(d.faelligAm) + ' (' + ziel + ' Tage).', { size: 9.5 }); y += 5; }
      if (F.iban) { platz(5); doc.text(20, y, 'Bitte überweisen Sie den Betrag auf IBAN ' + F.iban + '.', { size: 9.5 }); y += 5; }
    }
    if (klein) { platz(5); doc.text(20, y, 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.', { size: 9.5 }); y += 5; }
  }
  platz(11);
  doc.text(20, y, 'Mit freundlichen Grüßen', { size: 9.5 }); y += 5;
  doc.text(20, y, kurz(F.name, 60), { size: 9.5 });
  y += 12;

  // --- QR-Code zum Bezahlen (nur Rechnung, nicht bei Storno)
  if (!angebot && !storno && !d.storniert && su.brutto > 0 && su.brutto < 1e9 && F.iban) {
    var qtext = epcQrText(d, su.brutto);
    var qm = qtext ? qrMatrix(qtext) : null;
    if (qm) {
      var qs = 34;
      if (y + qs + 14 > 268) { doc.neueSeite(); y = 25; }
      doc.text(20, y, 'Mit dem QR-Code bezahlen', { size: 9.5, fett: true });
      y += 4.6;
      doc.text(20, y, 'Banking-App öffnen, QR scannen – Betrag und Verwendungszweck stehen drin.', { size: 8, farbe: grau });
      y += 7;
      qrZeichnen(doc, qm, 20, y, qs);
      y += qs + 8;
    }
  }

  // --- AGB (nur wenn angehakt und Text da)
  if (angebot && AGB.an && AGB.text) {
    doc.neueSeite();
    var ay = 25;
    doc.text(20, ay, 'Allgemeine Geschäftsbedingungen', { size: 13, fett: true });
    ay += 10;
    var absaetze = String(AGB.text).split(/\r?\n/);
    for (var ia = 0; ia < absaetze.length; ia++) {
      var zz = pdfUmbruch(absaetze[ia], 170, 9, false);
      for (var iz = 0; iz < zz.length; iz++) {
        if (ay > 268) { doc.neueSeite(); ay = 25; }
        doc.text(20, ay, zz[iz], { size: 9 });
        ay += 4.2;
      }
      ay += 2;
    }
  }

  // --- Fusszeile auf jeder Seite
  for (var s = 0; s < doc.seiten.length; s++) {
    doc.seite = doc.seiten[s];
    pdfFuss(doc, s + 1, doc.seiten.length, F);
  }
  return doc.daten();
}

function pdfSonderzeichen(d) {
  var teile = [], k = d.kunde || {}, F = d.firma || S.firma;
  teile.push(k.name, k.strasse, k.ort, k.plz, F.name, F.strasse, F.ort, F.tel, F.email,
             F.steuernummer, F.ustid, F.iban, d.nummer);
  (d.positionen || []).forEach(function (p) { teile.push(p.text || ''); });
  if (d.rabatt && d.rabatt.text) teile.push(d.rabatt.text);
  var agb = d.agb || S.agb || {};
  if (agb.an && agb.text) teile.push(agb.text);
  var gesehen = {}, out = [];
  teile.join(' ').split('').forEach(function (ch) {
    var cc = ch.charCodeAt(0);
    if ((cc > 255 || (cc >= 127 && cc <= 159)) && !gesehen[ch]) { gesehen[ch] = 1; out.push(ch); }
  });
  return out;
}


// ============================================================ Ansichten
function kopfSetzen(titel, unter) {
  var F = S.firma;
  var lg = logoBild(F.logo);
  var bild = lg ? '<img src="' + E(lg) + '" alt="Logo">' :
    '<div style="width:34px;height:34px;border-radius:9px;background:var(--blau);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700">AG</div>';
  document.getElementById('kopf').innerHTML = bild +
    '<div><h1 class="t">' + E(titel) + '</h1><div class="z">' + E(unter || '') + '</div></div>';
}

function leisteSetzen(aktiv) {
  var p = [
    ['#/', '▤', 'Angebote', 'angebote'],
    ['#/rechnungen', '▦', 'Rechnungen', 'rechnungen'],
    ['#/objekte', '⌂', 'Objekte', 'objekte'],
    ['#/agb', '§', 'AGB', 'agb'],
    ['#/einstellungen', '⚙', 'Einstellungen', 'einstellungen']
  ];
  document.getElementById('leiste').innerHTML = p.map(function (x) {
    return '<a href="' + x[0] + '" class="' + (x[3] === aktiv ? 'on' : '') + '"><span class="i">' + x[1] + '</span>' + x[2] + '</a>';
  }).join('');
}

function warnungWennNichtEingerichtet() {
  if (S.eingerichtet) return '';
  return '<div class="warn"><b>Erst einrichten.</b> Firmendaten und Zahlen eintragen – ' +
    'vorher kann die App nicht rechnen.<br><br><a class="knopf" href="#/einstellungen">Jetzt einrichten</a></div>';
}

function warnungLadefehler() {
  var vh = LADEWARNUNG ? '<div class="warn">' + E(LADEWARNUNG) + '</div>' : '';
  if (!LADEFEHLER) return vh;
  return vh + '<div class="warn"><b>Die gespeicherten Daten waren beschädigt.</b> Der alte Stand wurde ' +
    'unter einem eigenen Schluessel gesichert. Es wird noch nichts ueberschrieben, bis du entscheidest.' +
    '<br><br><button class="knopf" id="ladefehler_neu">Neu anfangen</button></div>';
}

function warnungSicherung() {
  if (!(S.objekte.length || S.angebote.length || S.rechnungen.length)) return '';
  var tage = null;
  if (S.letzteSicherung) {
    var d0 = new Date(S.letzteSicherung + 'T12:00:00');
    if (!isNaN(d0)) tage = Math.floor((new Date() - d0) / 86400000);
  }
  if (tage !== null && tage >= 0 && tage < 14) return '';
  return '<div class="warn"><b>Sicherung faellig.</b> ' +
    (tage === null ? 'Noch keine Sicherung erstellt.' : ('Letzte Sicherung: ' + datumDE(S.letzteSicherung) + ' (' + tage + ' Tage her).')) +
    ' <a href="#/einstellungen">Jetzt sichern →</a></div>';
}

// ---------------------------------------------------------- Start (Angebote)
function viewStart() {
  leisteSetzen('angebote');
  kopfSetzen('Angebote', S.firma.name);
  var h = warnungLadefehler() + warnungSicherung() + warnungWennNichtEingerichtet();
  h += '<a class="knopf gruen" href="#/neu">＋ Neues Angebot</a>';
  if (!S.angebote.length) {
    h += '<p class="klein">Noch kein Angebot. „Neues Angebot“ anlegen: Objekt wählen, Leistungen ' +
      'ankreuzen, Preis erscheint – dann PDF.</p>';
  } else {
    h += S.angebote.map(function (a) {
      var su = summeRechnen(a.positionen, (a.firma || S.firma).kleinunternehmer, a.rabatt && a.rabatt.prozent);
      return '<a class="zeile" href="#/angebot/' + E(a.id) + '">' +
        '<div><div class="l">' + E(a.nummer) + '</div><div class="s">' + datumDE(a.datum) + ' · ' +
        E(a.kunde && a.kunde.name || '') + '</div></div>' +
        '<div class="r">' + euro(su.brutto) + '</div></a>';
    }).join('');
  }
  document.getElementById('app').innerHTML = h;
  var nb = document.getElementById('ladefehler_neu');
  if (nb) nb.onclick = function () {
    if (!confirm('Beschaedigte Daten verwerfen und leer neu anfangen? Die Kopie bleibt in localStorage.')) return;
    LADEFEHLER = null;
    if (!speichern()) return;
    location.reload();
  };
}

// ---------------------------------------------------------- Rechnungen
function viewRechnungen() {
  leisteSetzen('rechnungen');
  kopfSetzen('Rechnungen', S.firma.name);
  var h = '';
  if (!S.rechnungen.length) {
    h += '<p class="klein">Noch keine Rechnung. Eine Rechnung entsteht aus einem Angebot: ' +
      'Angebot öffnen → „Rechnung daraus machen“.</p>';
  } else {
    h += S.rechnungen.map(function (r) {
      var su = summeRechnen(r.positionen, (r.firma || S.firma).kleinunternehmer, r.rabatt && r.rabatt.prozent);
      return '<a class="zeile" href="#/rechnung/' + E(r.id) + '">' +
        '<div><div class="l">' + E(r.nummer) + '</div><div class="s">' + datumDE(r.datum) + ' · ' +
        E(r.kunde && r.kunde.name || '') + '</div></div>' +
        '<div class="r">' + euro(su.brutto) + '</div></a>';
    }).join('');
  }
  document.getElementById('app').innerHTML = h;
}

// ---------------------------------------------------------- Objekte
function viewObjekte() {
  leisteSetzen('objekte');
  kopfSetzen('Objekte', S.objekte.length + ' angelegt');
  var h = '<a class="knopf" href="#/objekt/neu">＋ Neues Objekt</a>';
  if (!S.objekte.length) {
    h += '<p class="klein">Ein Objekt ist die Adresse, an der gereinigt wird: Fläche, Zustand, Zugang, Fotos.</p>';
  }
  h += S.objekte.map(function (o) {
    return '<a class="zeile" href="#/objekt/' + E(o.id) + '">' +
      '<div><div class="l">' + E(o.name || 'Ohne Namen') + '</div><div class="s">' +
      E([o.strasse, o.plz + ' ' + o.ort].filter(Boolean).join(', ')) +
      (String(o.flaeche || '') !== '' ? ' · ' + zahlSchlank(o.flaeche) + ' m²' : '') + '</div></div>' +
      '<div class="r">›</div></a>';
  }).join('');
  document.getElementById('app').innerHTML = h;
}

// ---------------------------------------------------------- Objekt-Formular
function viewObjektForm(id) {
  leisteSetzen('objekte');
  var orig = id ? findeObjekt(id) : null;
  if (id && !orig) { location.hash = '#/objekte'; return; }
  var neu = !orig;
  var o = neu ? { id: uid(), name: '', kunde: '', strasse: '', plz: '', ort: '', flaeche: '', zustand: 'normal', zugang: '', notiz: '', fotos: [] }
              : JSON.parse(JSON.stringify(orig));
  var neueFotos = [];   // erst beim Speichern in die Datenbank

  kopfSetzen(neu ? 'Neues Objekt' : 'Objekt', o.name || '');

  var zust = ['leicht', 'normal', 'stark'].map(function (z) {
    return '<option value="' + z + '"' + (o.zustand === z ? ' selected' : '') + '>' + ZUSTAND[z] + '</option>';
  }).join('');

  var h = '<div class="karte">' +
    '<div class="feld"><label>Name des Objekts</label><input id="f_name" value="' + E(o.name) + '" placeholder="z. B. Bürogebäude Marktstraße"></div>' +
    '<div class="feld"><label>Auftraggeber (Kunde)</label><input id="f_kunde" value="' + E(o.kunde) + '" placeholder="Firma oder Person"></div>' +
    '<div class="feld"><label>Straße</label><input id="f_strasse" value="' + E(o.strasse) + '"></div>' +
    '<div class="reihe"><div class="feld"><label>PLZ</label><input id="f_plz" value="' + E(o.plz) + '" inputmode="numeric"></div>' +
    '<div class="feld"><label>Ort</label><input id="f_ort" value="' + E(o.ort) + '"></div></div>' +
    '<div class="feld"><label>Fläche in m²</label><input id="f_flaeche" type="number" inputmode="decimal" min="0" step="0.1" value="' + E(o.flaeche) + '"></div>' +
    '<div class="feld"><label>Zustand</label><select id="f_zustand">' + zust + '</select></div>' +
    '<div class="feld"><label>Zugang</label><textarea id="f_zugang" placeholder="Schlüssel, Zeiten, Ansprechpartner">' + E(o.zugang) + '</textarea></div>' +
    '<div class="feld"><label>Notiz</label><textarea id="f_notiz">' + E(o.notiz) + '</textarea></div>' +
    '</div>';

  h += '<div class="karte"><h3>Fotos</h3><div class="fotos" id="fotos"></div>' +
    '<input type="file" id="foto_dazu" accept="image/*" capture="environment" style="margin-top:10px">' +
    '<input type="file" id="foto_gal" accept="image/*" style="margin-top:8px">' +
    '<p class="klein" style="margin-top:6px">Kamera oder Galerie. Fotos hängen am Objekt.</p></div>';

  h += '<button class="knopf" id="speichern">Speichern</button>';
  if (!neu) {
    h += '<a class="knopf hell" href="#/leistungen/' + E(o.id) + '">Angebot daraus machen →</a>';
    h += '<button class="knopf rot" id="weg">Objekt löschen</button>';
  }
  document.getElementById('app').innerHTML = h;

  function fotosZeigen() {
    var box = document.getElementById('fotos');
    if (!o.fotos.length) { box.innerHTML = '<span class="klein">noch keine Fotos</span>'; return; }
    var neuMap = {};
    neueFotos.forEach(function (f) { neuMap[f.id] = f; });
    Promise.all(o.fotos.map(function (fid) {
      if (neuMap[fid]) return Promise.resolve({ id: fid, f: neuMap[fid] });
      return FOTOS.holen(fid).then(function (r) { return { id: fid, f: r || null }; },
                                   function () { return { id: fid, fehler: true }; });
    })).then(function (liste) {
      var behalten = [], fs = [];
      liste.forEach(function (x) {
        if (x.fehler) { behalten.push(x.id); return; }        // Lesefehler: Verweis behalten
        if (x.f && bildOk(x.f.url)) { behalten.push(x.id); fs.push(x.f); }
        else { behalten.push(x.id); fs.push({ id: x.id, fehlt: true }); }   // fehlendes Foto: Platzhalter
      });
      o.fotos = behalten;
      box.innerHTML = fs.map(function (f) {
        if (f.fehlt) return '<div class="f"><div style="width:96px;height:96px;border-radius:11px;border:1px dashed var(--line);display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--mute);text-align:center">Foto fehlt</div><button class="x" data-f="' + E(f.id) + '">×</button></div>';
        return '<div class="f"><img src="' + E(f.url) + '" alt=""><button class="x" data-f="' + E(f.id) + '">×</button></div>';
      }).join('');
      box.querySelectorAll('.x').forEach(function (b) {
        b.onclick = function () {
          var fid = b.getAttribute('data-f');
          o.fotos = o.fotos.filter(function (x) { return x !== fid; });
          var ni = -1;
          for (var q = 0; q < neueFotos.length; q++) if (neueFotos[q].id === fid) { ni = q; break; }
          if (ni >= 0) neueFotos.splice(ni, 1);
          schmutzig = true;
          fotosZeigen();
        };
      });
    });
  }
  fotosZeigen();

  function fotosDazu(ev) {
    var dateien = Array.prototype.slice.call(ev.target.files || []);
    dateien.forEach(function (datei) {
      bildKlein(datei, 1280).then(function (b) {
        var f = { id: uid(), url: b.url, w: b.w, h: b.h, name: datei.name, t: Date.now() };
        neueFotos.push(f);
        o.fotos.push(f.id);
        schmutzig = true;
        fotosZeigen();
      }).catch(function () { alert('Foto konnte nicht gespeichert werden: ' + datei.name); });
    });
    ev.target.value = '';
  }
  document.getElementById('foto_dazu').onchange = fotosDazu;
  document.getElementById('foto_gal').onchange = fotosDazu;

  document.getElementById('speichern').onclick = function () {
    var d = {
      name: document.getElementById('f_name').value.trim(),
      kunde: document.getElementById('f_kunde').value.trim(),
      strasse: document.getElementById('f_strasse').value.trim(),
      plz: document.getElementById('f_plz').value.trim(),
      ort: document.getElementById('f_ort').value.trim(),
      flaeche: document.getElementById('f_flaeche').value,
      zustand: document.getElementById('f_zustand').value,
      zugang: document.getElementById('f_zugang').value.trim(),
      notiz: document.getElementById('f_notiz').value.trim()
    };
    if (!d.name) { alert('Bitte einen Namen für das Objekt eingeben.'); return; }
    var flEl = document.getElementById('f_flaeche');
    if (flEl && flEl.validity && flEl.validity.badInput) { alert('Fläche ist keine gültige Zahl.'); return; }
    if (d.flaeche !== '' && !(Number(d.flaeche) >= 0)) { alert('Fläche muss eine Zahl sein (nicht negativ).'); return; }

    var origVorher = neu ? null : JSON.parse(JSON.stringify(orig));
    var fehlFotos = [];
    Promise.all(neueFotos.map(function (f) {
      return FOTOS.legen(f).catch(function () { fehlFotos.push(f.id); });
    })).then(function () {
      if (fehlFotos.length) {
        o.fotos = o.fotos.filter(function (id) { return fehlFotos.indexOf(id) < 0; });
        neueFotos = neueFotos.filter(function (f) { return fehlFotos.indexOf(f.id) < 0; });
        alert(fehlFotos.length + ' Foto(s) konnten nicht gespeichert werden und wurden weggelassen.');
      }
      if (neu) {
        Object.keys(d).forEach(function (k) { o[k] = d[k]; });
        S.objekte.unshift(o);
      } else {
        Object.keys(d).forEach(function (k) { orig[k] = d[k]; });
        orig.fotos = o.fotos.slice();
      }
      if (!speichern()) {
        if (neu) S.objekte = S.objekte.filter(function (x) { return x.id !== o.id; });
        else Object.keys(origVorher).forEach(function (k) { orig[k] = origVorher[k]; });
        return;
      }
      L = null;
      location.hash = neu ? ('#/objekt/' + o.id) : '#/objekte';
    });
  };

  var w = document.getElementById('weg');
  if (w) w.onclick = function () {
    if (!confirm('Objekt „' + (orig.name || '') + '“ wirklich löschen?')) return;
    var vorher = S.objekte;
    S.objekte = S.objekte.filter(function (x) { return x.id !== orig.id; });
    if (!speichern()) { S.objekte = vorher; return; }
    L = null;
    location.hash = '#/objekte';
  };
}

// ---------------------------------------------------------- Objekt wählen
function viewNeu() {
  leisteSetzen('angebote');
  kopfSetzen('Neues Angebot', 'Für welches Objekt?');
  var h = '';
  if (!S.eingerichtet) h += warnungWennNichtEingerichtet();
  h += '<a class="knopf" href="#/objekt/neu">＋ Neues Objekt anlegen</a>';
  if (!S.objekte.length) {
    h += '<p class="klein">Noch kein Objekt. Erst das Objekt anlegen (Fläche, Zustand, Zugang, Fotos) – dann die Leistungen.</p>';
  } else {
    h += S.objekte.map(function (o) {
      return '<a class="zeile" href="#/leistungen/' + E(o.id) + '">' +
        '<div><div class="l">' + E(o.name || 'Ohne Namen') + '</div><div class="s">' +
        E(o.strasse || '') + (String(o.flaeche || '') !== '' ? ' · ' + zahlSchlank(o.flaeche) + ' m²' : '') +
        '</div></div><div class="r">›</div></a>';
    }).join('');
  }
  document.getElementById('app').innerHTML = h;
}

// ---------------------------------------------------------- Leistungen
var L = null;

function viewLeistungen(objektId) {
  leisteSetzen('angebote');
  var o = findeObjekt(objektId);
  if (!o) { location.hash = '#/objekte'; return; }
  kopfSetzen('Leistungen', o.name || '');

  if (!L || L.objektId !== objektId) {
    L = { objektId: objektId, flaecheObj: o.flaeche || '', posten: {} };
    Object.keys(DIENSTE).forEach(function (k) {
      L.posten[k] = { an: k === 'unterhalt', flaeche: o.flaeche || '', freq: k === 'grund' ? 'e1' : 'w2', pers: 1 };
    });
  } else if (L.flaecheObj !== (o.flaeche || '')) {
    Object.keys(DIENSTE).forEach(function (k) {
      if (L.posten[k].flaeche === L.flaecheObj) L.posten[k].flaeche = o.flaeche || '';
    });
    L.flaecheObj = o.flaeche || '';
  }

  var h = '<div class="karte eng"><b>' + E(o.name || 'Objekt') + '</b><br>' +
    '<span class="klein">' + zahlSchlank(o.flaeche) + ' m² · ' +
    (ZUSTAND[o.zustand] || 'normal') + '</span></div>';

  h += Object.keys(DIENSTE).map(function (k) {
    var p = L.posten[k];
    // 16.12.: „einmalig" steht in JEDER Frequenz-Liste (Jura)
    var opt = Object.keys(FREQ)
      .map(function (x) { return '<option value="' + x + '"' + (p.freq === x ? ' selected' : '') + '>' + FREQ[x].text + '</option>'; }).join('');
    return '<div class="pos" data-k="' + k + '">' +
      '<label><input type="checkbox" class="an"' + (p.an ? ' checked' : '') + '> ' + DIENSTE[k].name + '</label>' +
      '<div class="reihe" style="margin-top:10px">' +
        '<div class="feld" style="margin:0"><label>Fläche m²</label><input class="fl" type="number" inputmode="decimal" min="0" step="0.1" value="' + E(p.flaeche) + '"></div>' +
        '<div class="feld" style="margin:0"><label>Frequenz</label><select class="fr">' + opt + '</select></div>' +
      '</div>' +
      '<div class="feld" style="margin:10px 0 0"><label>Personen (eingesetzt)</label><input class="pe" type="number" inputmode="numeric" min="1" value="' + (p.pers || 1) + '"></div>' +
      '<div class="s" id="z_' + k + '" style="margin-top:8px"></div>' +
    '</div>';
  }).join('');

  h += '<div class="karte"><div class="summe gross"><span>Summe netto</span><span id="netto">–</span></div>' +
    '<p class="klein" id="margezeile" style="margin-top:6px"></p></div>';
  h += '<button class="knopf gruen" id="weiter">Weiter → Angebot</button>';

  document.getElementById('app').innerHTML = h;

  function rechnen() {
    var netto = 0, std = 0, personal = 0, hatE1 = false, hatMon = false;
    Object.keys(DIENSTE).forEach(function (k) {
      var p = L.posten[k];
      var el = document.querySelector('.pos[data-k="' + k + '"]');
      var z = document.getElementById('z_' + k);
      if (!p.an) { z.textContent = 'nicht gewählt'; return; }
      if (p.freq === 'e1') hatE1 = true; else hatMon = true;
      var st = Math.round(stundenRechnen(k, p.flaeche, p.freq, o.zustand) * 100) / 100;
      var preis = Math.round(st * satzZahl() * 100) / 100;
      netto += preis; std += st; personal += st * (Number(S.satz.lohn) || 0);
      var min = einsatzMinuten(k, p.flaeche, p.freq, o.zustand, p.pers);
      z.innerHTML = zahlDE(st, 1) + ' Std. · <b>' + euro(preis) + '</b>' +
        (p.freq === 'e1' ? ' einmalig' : ' pro Monat') +
        '<br>' + (Number(p.pers) || 1) + ' ' + ((Number(p.pers) || 1) === 1 ? 'Person' : 'Personen') +
        ' · ' + Math.round(min) + ' Min. pro Einsatz';
    });
    netto = Math.round(netto * 100) / 100;
    document.getElementById('netto').textContent = euro(netto);
    var bleibt = netto - personal * (1 + (Number(S.satz.neben) || 0) / 100);
    var pz = netto > 0 ? Math.round(bleibt / netto * 100) : 0;
    document.getElementById('margezeile').textContent = std > 0
      ? ('Bleibt pro Stunde: ' + euro(std > 0 ? bleibt / std : 0) + ' (' + pz + ' %) · ' + zahlDE(std, 1) + ' Std.' +
         (hatE1 && hatMon ? ' · Achtung: einmalige und monatliche Posten gemischt' : ''))
      : 'Leistung anklicken, dann rechnet die App.';
  }

  document.querySelectorAll('.pos').forEach(function (box) {
    var k = box.getAttribute('data-k');
    var p = L.posten[k];
    box.querySelector('.an').onchange = function (e) { p.an = e.target.checked; rechnen(); };
    box.querySelector('.fl').oninput = function (e) { p.flaeche = e.target.value; rechnen(); };
    box.querySelector('.pe').oninput = function (e) { p.pers = Math.max(1, Math.floor(Number(e.target.value) || 1)); rechnen(); };
    var fr = box.querySelector('.fr');
    if (fr) fr.onchange = function (e) { p.freq = e.target.value; rechnen(); };
  });

  rechnen();

  document.getElementById('weiter').onclick = function () {
    if (!(satzZahl() > 0)) {
      alert('Bitte zuerst den Verrechnungssatz in den Einstellungen eintragen – er ist 0.');
      return;
    }
    var positionen = [], gewaehlt = 0, leer = 0;
    Object.keys(DIENSTE).forEach(function (k) {
      var p = L.posten[k];
      if (!p.an) return;
      gewaehlt++;
      var st = stundenRechnen(k, p.flaeche, p.freq, o.zustand);
      if (st <= 0) { leer++; return; }
      st = Math.round(st * 100) / 100;
      if (st <= 0) { leer++; return; }
      var pos = {
        dienst: k, flaeche: Number(p.flaeche) || 0, frequenz: p.freq, pers: Number(p.pers) || 1,
        zustand: o.zustand,
        stunden: st, satz: satzZahl(), preis: Math.round(st * satzZahl() * 100) / 100
      };
      pos.text = positionText(pos);
      positionen.push(pos);
    });
    if (!positionen.length) {
      alert(gewaehlt ? 'Fläche oder Faktor fehlt — bitte prüfen.' : 'Bitte mindestens eine Leistung wählen.');
      return;
    }
    if (leer > 0 && !confirm(leer + ' gewählte Position(en) haben keine Fläche oder keinen Faktor und werden nicht übernommen. Trotzdem weiter?')) return;
    var hatE1 = false, hatMon = false;
    Object.keys(DIENSTE).forEach(function (k) {
      var pp = L.posten[k]; if (!pp.an) return;
      if (pp.freq === 'e1') hatE1 = true; else hatMon = true;
    });
    if (hatE1 && hatMon && !confirm('Achtung: einmalige und monatliche Posten gemischt – die Summe enthält beides. Trotzdem weiter?')) return;
    if (!o.kunde && !confirm('Kein Auftraggeber (Kunde) am Objekt eingetragen – es wird der Objektname verwendet. Trotzdem weiter?')) return;
    var zVorher = JSON.stringify(S.zaehler);
    var a = {
      id: uid(), nummer: neueNummer('angebot'), datum: isoHeute(),
      gueltigBis: plusTage(isoHeute(), S.gueltig || 30),
      objektId: o.id,
      kunde: { name: o.kunde || o.name, strasse: o.strasse, plz: o.plz, ort: o.ort },
      positionen: positionen,
      rabatt: { prozent: 0, text: '' },
      kalk: { lohn: Number(S.satz.lohn) || 0, neben: Number(S.satz.neben) || 0 },
      firma: JSON.parse(JSON.stringify(S.firma)),
      zahlungsziel: S.zahlungsziel,
      agb: { an: !!(S.agb && S.agb.an), text: (S.agb && S.agb.text) || '' }
    };
    S.angebote.unshift(a);
    if (!speichern()) { S.angebote.shift(); S.zaehler = JSON.parse(zVorher); return; }
    L = null;
    location.hash = '#/angebot/' + a.id;
  };
}

// ---------------------------------------------------------- Angebot ansehen
function positionsHtml(pos) {
  return pos.map(function (p, i) {
    return '<div class="pos"><div class="k"><span class="n">' + (i + 1) + '. ' + E(p.text || positionText(p)) +
      '</span><span class="p">' + euro(p.preis) + '</span></div>' +
      '<div class="s">' + zahlDE(p.stunden, 2) + ' Std. × ' + euroZahl(p.satz) + ' €</div></div>';
  }).join('');
}

function margeHtml(pos, rabattProzent, kalk) {
  var m = margeBerechnen(pos, rabattProzent, kalk);
  var pz = function (v) { return '<span class="pz">(' + zahlDE(v, 0) + ' %)</span>'; };
  var kh = kalk ? '' : '<div class="z"><span>Hinweis: Lohn/Nebenkosten nicht im Beleg gespeichert – es gelten die aktuellen Einstellungen</span></div>';
  return '<details class="karte"><summary><b>Marge / Kalkulation anzeigen</b> <span class="klein">(intern)</span></summary>' +
    '<div class="marge"><div class="k">Bleibt pro Stunde</div>' +
    '<div class="v">' + euro(m.proStunde) + ' ' + pz(m.prozent) + '</div>' +
    '<div class="z"><span>Umsatz</span><b>' + euro(m.umsatz) + '</b></div>' +
    '<div class="z"><span>Personal</span><b>' + euro(m.personal) + ' ' + pz(m.anteilPersonal) + '</b></div>' +
    '<div class="z"><span>Material, Fahrt, Verwaltung</span><b>' + euro(m.neben) + ' ' + pz(m.anteilNeben) + '</b></div>' +
    '<div class="z"><span>Gewinn</span><b>' + euro(m.bleibt) + ' ' + pz(m.prozent) + '</b></div>' + kh + '</div></details>';
}

function summenHtml(pos, rabatt, klein) {
  var rp = Number(rabatt && rabatt.prozent) || 0;
  var k = klein === undefined ? !!S.firma.kleinunternehmer : !!klein;
  var su = summeRechnen(pos, k, rp);
  var h = '<div class="karte"><div class="summe"><span>Zwischensumme netto</span><span>' + euro(su.netto) + '</span></div>';
  if (rp > 0) h += '<div class="summe"><span>Rabatt ' + zahlSchlank(rp) + ' %' + (rabatt && rabatt.text ? ' · ' + E(rabatt.text) : '') + '</span><span>− ' + euro(su.rabatt) + '</span></div>';
  if (!k) h += '<div class="summe"><span>Umsatzsteuer 19 %</span><span>' + euro(su.mwst) + '</span></div>';
  h += '<div class="summe gross"><span>Gesamtbetrag</span><span>' + euro(su.brutto) + '</span></div></div>';
  return h;
}

function rabattHtml(a) {
  var r = a.rabatt || { prozent: 0, text: '' };
  var roh = String(S.rabattVorschlaege || '5, 10, 15');
  var mitStrich = roh.indexOf(';') >= 0;
  var vorschlaege = (mitStrich ? roh.split(';') : roh.split(','))
    .map(function (x) {
      var t = String(x).trim();
      if (!mitStrich && !/^\d+$/.test(t)) return NaN;
      return Number(t.replace(',', '.'));
    })
    .filter(function (x) { return x > 0 && x <= 100; });
  return '<div class="karte"><h3>Rabatt</h3>' +
    '<div class="reihe">' +
      '<div class="feld"><label>Rabatt %</label><input id="rb_proz" type="number" inputmode="decimal" min="0" max="100" value="' + (Number(r.prozent) || '') + '"></div>' +
      '<div class="feld"><label>Grund (steht auf dem Angebot)</label><input id="rb_text" value="' + E(r.text || '') + '" placeholder="z. B. Glückstag"></div>' +
    '</div>' +
    '<div class="reiter">' + vorschlaege.map(function (p) {
      return '<button type="button" class="rb_v" data-p="' + p + '">' + zahlSchlank(p) + ' %</button>';
    }).join('') + '</div>' +
    '<button type="button" class="knopf hell klein" id="rb_null">Kein Rabatt</button>' +
  '</div>';
}

function rabattBinden(a) {
  function neu(prozent, text) {
    var schon = S.rechnungen.filter(function (x) { return x.angebotId === a.id && !x.storniert; })[0];
    if (schon) { alert('Zu diesem Angebot gibt es die Rechnung ' + schon.nummer + ' – Rabatt ist gesperrt.'); return; }
    var pr = Number(prozent) || 0;
    if (pr < 0) pr = 0;
    if (pr > 100) pr = 100;
    var altR = a.rabatt;
    a.rabatt = { prozent: pr, text: text == null ? ((a.rabatt && a.rabatt.text) || '') : text };
    if (!speichern()) { a.rabatt = altR; if (p) p.value = altR.prozent || ''; if (t) t.value = altR.text || ''; return; }
    var sb = document.getElementById('summenbox');
    if (sb) sb.innerHTML = summenHtml(a.positionen, a.rabatt, (a.firma || S.firma).kleinunternehmer);
    var mb = document.getElementById('margebox');
    if (mb) mb.innerHTML = margeHtml(a.positionen, a.rabatt && a.rabatt.prozent, a.kalk);
    if (p) p.value = pr || '';
    if (t) t.value = a.rabatt.text || '';
  }
  var p = document.getElementById('rb_proz'), t = document.getElementById('rb_text');
  if (p) p.onchange = function () { neu(p.value); };
  if (t) t.onchange = function () { neu(p ? p.value : 0, t.value); };
  document.querySelectorAll('.rb_v').forEach(function (b) {
    b.onclick = function () { neu(b.getAttribute('data-p')); };
  });
  var n = document.getElementById('rb_null');
  if (n) n.onclick = function () { neu(0, ''); };
}

function pdfKnopf(bytes, name) {
  var blob = new Blob([bytes], { type: 'application/pdf' });
  var datei = new File([blob], name, { type: 'application/pdf' });
  function fallback() {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  if (navigator.canShare && navigator.canShare({ files: [datei] })) {
    navigator.share({ files: [datei], title: name }).catch(function (e) {
      if (e && e.name === 'AbortError') return;
      fallback();
    });
  } else {
    fallback();
  }
}

function firmaText(f) {
  f = f || {};
  return JSON.stringify([f.name, f.strasse, f.plz, f.ort, f.tel, f.email,
    f.steuernummer, f.ustid, f.iban, !!f.kleinunternehmer, f.logo || '']);
}
function firmaAktuellHtml(d) {
  if (!d.firma || firmaText(d.firma) === firmaText(S.firma)) return '';
  return '<div class="warn">Die Firmendaten auf diesem Beleg weichen von den Einstellungen ab.<br><br>' +
    '<button class="knopf hell klein" id="firma_neu">Aktuelle Firmendaten uebernehmen</button></div>';
}
function firmaAktuellBinden(d) {
  var b = document.getElementById('firma_neu');
  if (!b) return;
  b.onclick = function () {
    if (d.storniert) { alert('Storniert – Firmendaten lassen sich nicht mehr ändern.'); return; }
    if (findeRechnung(d.id) === d &&
        !confirm('Firmendaten einer Rechnung ändern? Das ändert den Steuerausweis eines ausgestellten Belegs. Trotzdem?')) return;
    var altF = d.firma;
    d.firma = JSON.parse(JSON.stringify(S.firma));
    if (!speichern()) { d.firma = altF; return; }
    schmutzig = false;
    route();
  };
}
function kundeBearbeitenHtml(d) {
  var k = d.kunde || {};
  return '<details class="karte"><summary><b>Kunde bearbeiten</b></summary>' +
    '<div class="feld" style="margin-top:10px"><label>Name</label><input id="kb_name" value="' + E(k.name || '') + '"></div>' +
    '<div class="feld"><label>Strasse</label><input id="kb_strasse" value="' + E(k.strasse || '') + '"></div>' +
    '<div class="reihe"><div class="feld"><label>PLZ</label><input id="kb_plz" value="' + E(k.plz || '') + '"></div>' +
    '<div class="feld"><label>Ort</label><input id="kb_ort" value="' + E(k.ort || '') + '"></div></div>' +
    '<button class="knopf hell klein" id="kb_save">Kunde speichern</button>' +
  '</details>';
}
function kundeBinden(d) {
  var b = document.getElementById('kb_save');
  if (!b) return;
  b.onclick = function () {
    if (d.storniert) { alert('Die Rechnung ist storniert – Kundendaten lassen sich nicht mehr ändern.'); return; }
    if (findeRechnung(d.id) === d &&
        !confirm('Kundendaten einer Rechnung ändern? Das ändert den Beleg nachträglich. Besser: stornieren und neu.')) return;
    var schon = S.rechnungen.filter(function (x) { return x.angebotId === d.id && !x.storniert; })[0];
    if (schon) { alert('Zu diesem Angebot gibt es die Rechnung ' + schon.nummer + ' – Kunde ist gesperrt.'); return; }
    var altK = d.kunde;
    d.kunde = {
      name: document.getElementById('kb_name').value.trim(),
      strasse: document.getElementById('kb_strasse').value.trim(),
      plz: document.getElementById('kb_plz').value.trim(),
      ort: document.getElementById('kb_ort').value.trim()
    };
    if (!speichern()) { d.kunde = altK; return; }
    schmutzig = false;
    alert('Kunde gespeichert.');
    route();
  };
}
function pdfBereit(d) {
  var sz = pdfSonderzeichen(d);
  if (sz.length && !confirm('Diese Zeichen kann das PDF nicht darstellen und ersetzt sie: ' +
      sz.join(' ') + '. Trotzdem PDF erzeugen?')) return false;
  return true;
}

function viewAngebot(id) {
  leisteSetzen('angebote');
  var a = findeAngebot(id);
  if (!a) { location.hash = '#/'; return; }
  kopfSetzen('Angebot ' + a.nummer, a.kunde && a.kunde.name || '');

  var hatRechnung = S.rechnungen.filter(function (x) { return x.angebotId === a.id && !x.storniert; })[0];
  var h = firmaAktuellHtml(a);
  h += '<div class="karte eng"><b>' + E(a.nummer) + '</b> · ' + datumDE(a.datum) +
    (a.gueltigBis ? '<br><span class="klein">' + E(a.kunde && a.kunde.name || '') + ' · gültig bis ' + datumDE(a.gueltigBis) + '</span>'
                  : '<br><span class="klein">' + E(a.kunde && a.kunde.name || '') + '</span>') + '</div>';
  h += positionsHtml(a.positionen);
  h += '<div id="summenbox">' + summenHtml(a.positionen, a.rabatt, (a.firma || S.firma).kleinunternehmer) + '</div>';
  h += '<div id="margebox">' + margeHtml(a.positionen, a.rabatt && a.rabatt.prozent, a.kalk) + '</div>';
  if (hatRechnung) {
    h += '<div class="warn">Zu diesem Angebot gibt es die Rechnung <b>' + E(hatRechnung.nummer) + '</b>' +
      (hatRechnung.storniert ? ' (storniert)' : '') +
      '. Rabatt und Kunde lassen sich hier nicht mehr ändern – sonst weichen Angebot und Rechnung voneinander ab.</div>';
  } else {
    var stor = S.rechnungen.filter(function (x) { return x.angebotId === a.id && x.storniert; })[0];
    if (stor) h += '<div class="warn">Zu diesem Angebot gibt es die stornierte Rechnung <b>' + E(stor.nummer) +
      '</b>. Rabatt und Kunde sind wieder änderbar – eine neue Rechnung ist möglich.</div>';
    h += rabattHtml(a);
    h += kundeBearbeitenHtml(a);
  }
  h += '<button class="knopf gruen" id="pdf">📤 PDF teilen (WhatsApp, E-Mail …)</button>';
  h += '<button class="knopf hell" id="pdf2">PDF speichern</button>';
  h += '<button class="knopf" id="rechnung">🧾 Rechnung daraus machen</button>';
  h += '<button class="knopf rot" id="weg">Angebot löschen</button>';
  document.getElementById('app').innerHTML = h;
  if (!hatRechnung) { rabattBinden(a); kundeBinden(a); }
  firmaAktuellBinden(a);

  document.getElementById('pdf').onclick = function () {
    if (!pdfBereit(a)) return;
    try { pdfKnopf(pdfBauen('angebot', a), 'Angebot-' + a.nummer + '.pdf'); }
    catch (e) { alert('PDF fehlgeschlagen: ' + (e && e.message || e)); }
  };
  document.getElementById('pdf2').onclick = function () {
    if (!pdfBereit(a)) return;
    var bytes;
    try { bytes = pdfBauen('angebot', a); }
    catch (e) { alert('PDF fehlgeschlagen: ' + (e && e.message || e)); return; }
    var blob = new Blob([bytes], { type: 'application/pdf' });
    var u = document.createElement('a');
    u.href = URL.createObjectURL(blob); u.download = 'Angebot-' + a.nummer + '.pdf';
    document.body.appendChild(u); u.click();
    setTimeout(function () { URL.revokeObjectURL(u.href); u.remove(); }, 1500);
  };
  document.getElementById('rechnung').onclick = function () {
    var schon = S.rechnungen.filter(function (x) { return x.angebotId === a.id && !x.storniert; })[0];
    if (schon) { alert('Zu diesem Angebot gibt es schon eine Rechnung (' + schon.nummer + ').'); return; }
    var ld = prompt('Leistungsdatum (TT.MM.JJJJ):', datumDE(isoHeute()));
    if (ld == null) return;
    var lt = String(ld).trim().split('.');
    var liso = lt.length === 3 ? datumAusDE(lt[0], lt[1], lt[2]) : '';
    if (!liso) { alert('Bitte ein gueltiges Datum als TT.MM.JJJJ eingeben.'); return; }
    if ((liso > plusTage(isoHeute(), 31) || liso < plusTage(isoHeute(), -365)) &&
        !confirm('Das Leistungsdatum ' + datumDE(liso) + ' sieht ungewöhnlich aus. Trotzdem?')) return;
    if (a.firma && firmaText(a.firma) !== firmaText(S.firma) &&
        !confirm('Achtung: Die Firmendaten haben sich seit dem Angebot geaendert (z. B. IBAN, Steuernummer, ' +
                 'Kleinunternehmer-Status). Die Rechnung nimmt die aktuellen Daten. Trotzdem?')) return;
    if (!confirm('Rechnung aus Angebot ' + a.nummer + ' machen?')) return;
    var zVorher = JSON.stringify(S.zaehler);
    var r = {
      id: uid(), nummer: neueNummer('rechnung'), datum: isoHeute(),
      leistungsdatum: liso,
      faelligAm: plusTage(isoHeute(), a.zahlungsziel || S.zahlungsziel || 14),
      angebotId: a.id,
      kunde: JSON.parse(JSON.stringify(a.kunde || {})),
      positionen: JSON.parse(JSON.stringify(a.positionen || [])),
      rabatt: a.rabatt ? { prozent: a.rabatt.prozent || 0, text: a.rabatt.text || '' } : { prozent: 0, text: '' },
      kalk: a.kalk ? { lohn: Number(a.kalk.lohn) || 0, neben: Number(a.kalk.neben) || 0 }
                   : { lohn: Number(S.satz.lohn) || 0, neben: Number(S.satz.neben) || 0 },
      firma: JSON.parse(JSON.stringify(S.firma)),
      zahlungsziel: a.zahlungsziel || S.zahlungsziel,
      agb: a.agb ? { an: !!a.agb.an, text: a.agb.text || '' }
                 : { an: !!(S.agb && S.agb.an), text: (S.agb && S.agb.text) || '' }
    };
    S.rechnungen.unshift(r);
    if (!speichern()) { S.rechnungen.shift(); S.zaehler = JSON.parse(zVorher); return; }
    location.hash = '#/rechnung/' + r.id;
  };
  document.getElementById('weg').onclick = function () {
    var hatR = S.rechnungen.filter(function (x) { return x.angebotId === a.id; })[0];
    if (hatR) { alert('Zu diesem Angebot gibt es die Rechnung ' + hatR.nummer + (hatR.storniert ? ' (storniert)' : '') + ' – es kann nicht gelöscht werden.'); return; }
    if (!confirm('Angebot ' + a.nummer + ' löschen?')) return;
    var vorher = S.angebote, altLogos = JSON.stringify(S.logos);
    S.angebote = S.angebote.filter(function (x) { return x.id !== a.id; });
    logosAufraeumen();
    if (!speichern()) { S.angebote = vorher; S.logos = JSON.parse(altLogos); return; }
    location.hash = '#/';
  };
}

function pflichtWarnung(d, F) {
  F = F || S.firma;
  var fehlt = [];
  if (!F.steuernummer && !F.ustid) fehlt.push('Steuernummer oder USt-ID');
  if (!F.iban) fehlt.push('IBAN');
  else if (!ibanOk(F.iban)) fehlt.push('IBAN (Prüfziffer stimmt nicht)');
  if (d) {
    if (!d.kunde || !d.kunde.name) fehlt.push('Kundenname');
    if (!d.kunde || !(d.kunde.strasse || d.kunde.ort)) fehlt.push('Kundenadresse');
  }
  if (!fehlt.length) return '';
  return '<div class="warn"><b>Für die Rechnung fehlt noch:</b> ' + fehlt.join(', ') +
    '. <a href="#/einstellungen">In den Einstellungen eintragen →</a></div>';
}

function viewRechnung(id) {
  leisteSetzen('rechnungen');
  var r = findeRechnung(id);
  if (!r) { location.hash = '#/rechnungen'; return; }
  kopfSetzen('Rechnung ' + r.nummer, r.kunde && r.kunde.name || '');

  var h = firmaAktuellHtml(r);
  if (!r.storniert) h += pflichtWarnung(r, r.firma || S.firma);
  if (r.storniert) h += '<div class="warn"><b>Storniert</b> am ' + datumDE(r.storniert) +
    (r.stornoNummer ? ' (Stornonummer ' + E(r.stornoNummer) + ')' : '') +
    '. Die Rechnung bleibt zur Aufbewahrung stehen.</div>';
  h += '<div class="karte eng"><b>' + E(r.nummer) + '</b> · ' + datumDE(r.datum) +
    '<br><span class="klein">' + E(r.kunde && r.kunde.name || '') + ' · zahlbar bis ' + datumDE(r.faelligAm) + '</span></div>';
  h += positionsHtml(r.positionen);
  h += '<div id="summenbox">' + summenHtml(r.positionen, r.rabatt, (r.firma || S.firma).kleinunternehmer) + '</div>';
  h += '<div id="margebox">' + margeHtml(r.positionen, r.rabatt && r.rabatt.prozent, r.kalk) + '</div>';
  if (!r.storniert) h += kundeBearbeitenHtml(r);
  h += '<button class="knopf gruen" id="pdf">📤 PDF teilen (WhatsApp, E-Mail …)</button>';
  h += '<button class="knopf hell" id="pdf2">PDF speichern</button>';
  if (r.storniert) h += '<button class="knopf hell" id="stornopdf">Stornobeleg (PDF)</button>';
  if (!r.storniert) h += '<button class="knopf rot" id="storno">Rechnung stornieren</button>';
  document.getElementById('app').innerHTML = h;
  firmaAktuellBinden(r);
  if (!r.storniert) kundeBinden(r);

  document.getElementById('pdf').onclick = function () {
    if (pflichtWarnung(r, r.firma || S.firma) && !confirm('Pflichtangaben fehlen (siehe oben). Trotzdem PDF erzeugen?')) return;
    if (!pdfBereit(r)) return;
    try { pdfKnopf(pdfBauen('rechnung', r), 'Rechnung-' + r.nummer + '.pdf'); }
    catch (e) { alert('PDF fehlgeschlagen: ' + (e && e.message || e)); }
  };
  document.getElementById('pdf2').onclick = function () {
    if (pflichtWarnung(r, r.firma || S.firma) && !confirm('Pflichtangaben fehlen (siehe oben). Trotzdem PDF erzeugen?')) return;
    if (!pdfBereit(r)) return;
    var bytes;
    try { bytes = pdfBauen('rechnung', r); }
    catch (e) { alert('PDF fehlgeschlagen: ' + (e && e.message || e)); return; }
    var blob = new Blob([bytes], { type: 'application/pdf' });
    var u = document.createElement('a');
    u.href = URL.createObjectURL(blob); u.download = 'Rechnung-' + r.nummer + '.pdf';
    document.body.appendChild(u); u.click();
    setTimeout(function () { URL.revokeObjectURL(u.href); u.remove(); }, 1500);
  };
  var stb = document.getElementById('stornopdf');
  if (stb) stb.onclick = function () {
    if (!pdfBereit(r)) return;
    try { pdfKnopf(pdfBauen('storno', r), 'Storno-' + (r.stornoNummer || r.nummer) + '.pdf'); }
    catch (e) { alert('PDF fehlgeschlagen: ' + (e && e.message || e)); }
  };
  var sb = document.getElementById('storno');
  if (sb) sb.onclick = function () {
    if (!confirm('Rechnung ' + r.nummer + ' stornieren? Sie bleibt erhalten und wird als storniert markiert.')) return;
    var altS = r.storniert, altN = r.stornoNummer, zVorher = JSON.stringify(S.zaehler);
    r.storniert = isoHeute();
    if (!r.stornoNummer) r.stornoNummer = neueNummer('storno');
    if (!speichern()) { r.storniert = altS; r.stornoNummer = altN; S.zaehler = JSON.parse(zVorher); return; }
    schmutzig = false;
    route();
  };
}

// ---------------------------------------------------------- Einstellungen
function kopienHtml() {
  var keys = [];
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && (k.indexOf(KEY + '-vorher') === 0 || k.indexOf(KEY + '-defekt-') === 0)) keys.push(k);
    }
  } catch (e) {}
  if (!keys.length) return '<p class="klein">Keine alten Kopien im Speicher.</p>';
  return '<p class="klein">Alte Kopien im Speicher (enthalten Kundendaten – können zurückgeholt oder gelöscht werden). Es werden nur die letzten 3 aufbewahrt.</p>' +
    keys.map(function (k) {
      var kb = 0;
      try { kb = Math.round((localStorage.getItem(k) || '').length / 1024); } catch (e) {}
      var zeit = k.replace(KEY, '').replace(/^-/, '');
      var ts = Number((zeit.match(/\d{10,}/) || [''])[0]);
      if (ts > 0) zeit = zeit.replace(String(ts), new Date(ts).toLocaleString('de-DE'));
      return '<div class="karte eng" style="margin-bottom:8px">' +
        '<div style="font-weight:700">' + E('Stand ' + zeit) + '</div>' +
        '<div class="klein">' + kb + ' KB</div>' +
        '<div class="reihe" style="margin-top:8px">' +
        '<button class="knopf hell klein" data-kop="' + E(k) + '" data-tu="hol">Zurückholen</button>' +
        '<button class="knopf rot klein" data-kop="' + E(k) + '" data-tu="weg">Löschen</button>' +
        '</div></div>';
    }).join('');
}

function viewEinstellungen() {
  leisteSetzen('einstellungen');
  kopfSetzen('Einstellungen', 'Firma, Zahlen, Faktoren');
  var F = S.firma;

  var h = '<div class="karte"><h3>Firma</h3>' +
    '<div class="feld"><label>Name</label><input id="e_name" value="' + E(F.name) + '"></div>' +
    '<div class="feld"><label>Straße</label><input id="e_strasse" value="' + E(F.strasse) + '"></div>' +
    '<div class="reihe"><div class="feld"><label>PLZ</label><input id="e_plz" value="' + E(F.plz) + '"></div>' +
    '<div class="feld"><label>Ort</label><input id="e_ort" value="' + E(F.ort) + '"></div></div>' +
    '<div class="feld"><label>Telefon</label><input id="e_tel" value="' + E(F.tel) + '"></div>' +
    '<div class="feld"><label>E-Mail</label><input id="e_email" value="' + E(F.email) + '"></div>' +
    '<div class="feld"><label>Steuernummer</label><input id="e_stnr" value="' + E(F.steuernummer) + '"></div>' +
    '<div class="feld"><label>USt-ID</label><input id="e_ustid" value="' + E(F.ustid) + '"></div>' +
    '<div class="feld"><label>IBAN</label><input id="e_iban" value="' + E(F.iban) + '"></div>' +
    '<div class="feld"><label>Logo</label><input type="file" id="e_logo" accept="image/*"></div>' +
    '<p class="klein" id="logozeile">' + (logoBild(F.logo) ? 'Logo gesetzt' : 'kein Logo') + '</p>' +
    '<div class="feld"><label><input type="checkbox" id="e_klein" ' + (F.kleinunternehmer ? 'checked' : '') + ' style="width:22px;height:22px;vertical-align:-4px"> Kleinunternehmer (§ 19 UStG)</label></div>' +
    '<p class="klein" style="margin-top:8px">Hinweis: Bei Leistungen an Unternehmer, die selbst Gebäudereinigung erbringen, kann § 13b UStG gelten (Steuerschuld des Leistungsempfängers). Bitte mit dem Steuerberater klären.</p>' +
    '</div>';

  h += '<div class="karte"><h3>Meine Zahlen</h3>' +
    '<p class="klein">Diese Zahlen trägt der Betrieb selbst ein. Nichts ist fest eingebaut.</p>' +
    '<div class="feld"><label>Verrechnungssatz pro Stunde (€)</label><input id="e_satz" type="number" inputmode="decimal" min="0" step="0.01" value="' + E(S.satz.verrechnungssatz) + '"></div>' +
    '<div class="feld"><label>Lohn pro Stunde (€)</label><input id="e_lohn" type="number" inputmode="decimal" min="0" step="0.01" value="' + E(S.satz.lohn) + '"></div>' +
    '<div class="feld"><label>Material, Fahrt, Verwaltung (% auf Lohn)</label><input id="e_neben" type="number" inputmode="decimal" min="0" step="0.01" value="' + E(S.satz.neben) + '"></div>' +
    '</div>';

  h += '<div class="karte"><h3>Faktoren (Minuten pro m²)</h3>' +
    '<p class="klein">Annahmen – im Betrieb änderbar.</p>' +
    Object.keys(DIENSTE).map(function (k) {
      return '<div class="feld"><label>' + DIENSTE[k].name + '</label><input class="e_fak" data-k="' + k + '" type="number" inputmode="decimal" step="0.01" value="' + E(S.faktoren[k]) + '"></div>';
    }).join('') +
    '</div>';

  h += '<div class="karte"><h3>Zustand (Faktor)</h3><div class="reihe">' +
    Object.keys(S.zustand).map(function (z) {
      return '<div class="feld"><label>' + E(ZUSTAND[z] || z) + '</label><input class="e_zust" data-z="' + E(z) + '" type="number" inputmode="decimal" step="0.05" min="0" value="' + E(S.zustand[z]) + '"></div>';
    }).join('') + '</div></div>';

  h += '<div class="karte"><h3>Angebot & Rechnung</h3><div class="reihe">' +
    '<div class="feld"><label>Zahlungsziel (Tage)</label><input id="e_zahl" type="number" inputmode="numeric" min="1" value="' + E(S.zahlungsziel) + '"></div>' +
    '<div class="feld"><label>Angebot gültig (Tage)</label><input id="e_gueltig" type="number" inputmode="numeric" min="1" value="' + E(S.gueltig) + '"></div>' +
    '</div></div>';

  h += '<div class="karte"><h3>Rabatte</h3>' +
    '<p class="klein">Vorschläge für die Rabatt-Knöpfe im Angebot. Ganze Zahlen mit Komma trennen (5, 10, 15). Sobald Dezimalzahlen vorkommen, immer Strichpunkt verwenden (z. B. 2.5; 5; 10).</p>' +
    '<div class="feld"><label>Rabatt-Vorschläge (%)</label><input id="e_rabatt" value="' + E(S.rabattVorschlaege) + '" placeholder="5, 10, 15"></div>' +
    '</div>';

  h += '<div class="karte"><h3>Sicherung</h3>' +
    '<p class="klein">Alles in einer Datei: Firmendaten, Objekte, Angebote, Rechnungen, Fotos. ' +
    'Zum Aufbewahren, Weitergeben oder für ein neues Handy.</p>' +
    '<p class="klein"><b>Hinweis:</b> Die Datei enthält auch Zugangsdaten (Schlüssel, Zeiten) und ' +
    'Kundenfotos im Klartext — nur an vertrauenswürdige Empfänger weitergeben.</p>' +
    '<div class="feld"><label style="text-transform:none;font-size:15px;color:var(--ink)"><input type="checkbox" id="e_ohnefotos" style="width:22px;height:22px;vertical-align:-4px"> ohne Fotos sichern</label></div>' +
    '<button class="knopf hell" id="e_sicherung">Sicherung erstellen</button>' +
    '<label class="knopf hell" for="e_einlesen">Sicherung einlesen</label>' +
    '<input type="file" id="e_einlesen" accept="application/json,.json" style="display:none">' +
    '</div>';

  h += '<div class="karte"><h3>Kopien &amp; Daten</h3>' + kopienHtml() +
    '<button class="knopf rot" id="e_allesweg">Alle Daten löschen</button>' +
    '</div>';

  h += '<button class="knopf gruen" id="e_speichern">Speichern</button>';
  h += '<p class="klein">Pflichtangaben und Kleinunternehmerregelung klärt der Betrieb mit seinem Steuerberater. Die App gibt keine Rechtsberatung.</p>';

  document.getElementById('app').innerHTML = h;

  document.querySelectorAll('[data-kop]').forEach(function (b) {
    b.onclick = function () {
      var k = b.getAttribute('data-kop');
      if (b.getAttribute('data-tu') === 'weg') {
        var nurKopie = 0;
        try {
          var kop = JSON.parse(localStorage.getItem(k) || 'null');
          var jetztF = {};
          (S.objekte || []).forEach(function (o) { (o.fotos || []).forEach(function (f) { jetztF[f] = 1; }); });
          var inKopie = {};
          ((kop && kop.objekte) || []).forEach(function (o) {
            (o.fotos || []).forEach(function (f) { if (!jetztF[f]) inKopie[f] = 1; });
          });
          nurKopie = Object.keys(inKopie).length;
        } catch (e) {}
        if (!confirm('Kopie wirklich löschen?' + (nurKopie ? ' Achtung: ' + nurKopie +
          ' Foto(s) hängen nur an dieser Kopie und werden später mit entfernt.' : ''))) return;
        try { localStorage.removeItem(k); } catch (e) {}
        route();
      } else {
        if (!confirm('Diese Kopie als aktuellen Stand zurückholen? Der jetzige Stand wird vorher gesichert. Nicht gespeicherte Eingaben gehen verloren.')) return;
        var daten;
        try { daten = datenPruefen(JSON.parse(localStorage.getItem(k) || 'null')); }
        catch (e1) { alert('Diese Kopie ist nicht lesbar: ' + (e1 && e1.message || e1)); return; }
        zaehlerMergen(daten);
        var altS0 = S; S = daten; logosAufraeumen(); S = altS0;
        var braucht = [];
        (daten.objekte || []).forEach(function (o) { (o.fotos || []).forEach(function (f) { braucht.push(f); }); });
        FOTOS.alle().then(function (alle) {
          var da = {};
          (alle || []).forEach(function (f) { da[f.id] = 1; });
          var fehl = braucht.filter(function (id) { return !da[id]; });
          if (fehl.length && !confirm('Achtung: ' + fehl.length + ' Foto(s) dieser Kopie fehlen inzwischen. Trotzdem zurückholen?')) return;
          var liveRev = 0;
          try { var lv = JSON.parse(localStorage.getItem(KEY) || '{}'); liveRev = Number(lv && lv.rev) || 0; } catch (e2) {}
          if (liveRev !== (S.rev || 0)) {
            alert('Die Daten wurden in einem anderen Tab geaendert. Bitte die Seite neu laden.');
            return;
          }
          daten.rev = Math.max(liveRev, S.rev || 0) + 1;
          try {
            vorherKopie(localStorage.getItem(KEY) || '');
            localStorage.setItem(KEY, JSON.stringify(daten));
          } catch (e) { alert('Zurückholen fehlgeschlagen: ' + (e && e.message || e)); return; }
          location.reload();
        }).catch(function () { alert('Fotos konnten nicht geprueft werden.'); });
      }
    };
  });

  document.getElementById('e_allesweg').onclick = function () {
    if (!confirm('Wirklich ALLE Daten löschen? Firmendaten, Objekte, Angebote, Rechnungen, Fotos und Kopien. Das lässt sich nicht rückgängig machen.')) return;
    if (!confirm('Letzte Warnung: wirklich alles löschen?')) return;
    try {
      var weg = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(KEY) === 0) weg.push(k);
      }
      weg.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
    FOTOS.alle().then(function (alle) {
      return Promise.all((alle || []).map(function (f) { return FOTOS.loeschen(f.id).catch(function () {}); }));
    }).catch(function () {}).then(function () { location.reload(); });
  };

  document.getElementById('e_sicherung').onclick = function () {
    var of = document.getElementById('e_ohnefotos');
    sicherungErstellen(!!(of && of.checked)).then(function (text) {
      return sicherungTeilen(text);
    }).then(function (ok) {
      if (!ok) return;
      var altS = S.letzteSicherung;
      S.letzteSicherung = isoHeute();
      if (!speichern()) { S.letzteSicherung = altS; return; }
      alert('Sicherung erstellt.');
    }).catch(function (e) {
      alert('Sicherung fehlgeschlagen: ' + (e && e.message || e));
    });
  };

  document.getElementById('e_einlesen').onchange = function (ev) {
    var f = ev.target.files && ev.target.files[0];
    if (!f) return;
    var fr = new FileReader();
    fr.onload = function () {
      try {
        if (!confirm('Sicherung einlesen? Die aktuellen Daten werden ersetzt.')) return;
        sicherungEinlesen(fr.result).then(function (r) {
          alert('Sicherung eingelesen (' + r.ok + ' Fotos). Die Seite wird neu geladen.');
          location.reload();
        }).catch(function (e) { if (!(e && e.still)) alert('Fehler: ' + (e && e.message || e)); });
      } catch (e) { alert('Fehler: ' + e.message); }
    };
    fr.readAsText(f);
    ev.target.value = '';
  };

  document.getElementById('e_logo').onchange = function (ev) {
    var d = ev.target.files && ev.target.files[0];
    if (!d) return;
    bildKlein(d, 800).then(function (b) {
      if (!S.logos) S.logos = {};
      var altLogo = S.firma.logo, altW = S.firma.logoW, altH = S.firma.logoH;
      var altLogos = JSON.stringify(S.logos);
      var lid = neueLogoId();
      S.logos[lid] = b.url;
      S.firma.logo = lid; S.firma.logoW = b.w; S.firma.logoH = b.h;
      logosAufraeumen();
      if (!speichern()) {
        S.firma.logo = altLogo; S.firma.logoW = altW; S.firma.logoH = altH;
        S.logos = JSON.parse(altLogos);
        return;
      }
      document.getElementById('logozeile').textContent = 'Logo gesetzt (' + b.w + '×' + b.h + ').';
    }).catch(function () { alert('Logo konnte nicht gelesen werden.'); });
  };

  document.getElementById('e_speichern').onclick = function () {
    var satzV = Number(document.getElementById('e_satz').value.replace(',', '.'));
    if (!(satzV > 0)) { alert('Verrechnungssatz muss größer als 0 sein.'); return; }
    var lohnV = Number(document.getElementById('e_lohn').value.replace(',', '.')) || 0;
    var nebenV = Number(document.getElementById('e_neben').value.replace(',', '.')) || 0;
    if (lohnV < 0 || nebenV < 0) { alert('Lohn und Nebenkosten dürfen nicht negativ sein.'); return; }
    var fakOk = true, zustOk = true;
    document.querySelectorAll('.e_fak').forEach(function (i) { if (!(Number(String(i.value).replace(',', '.')) > 0)) fakOk = false; });
    document.querySelectorAll('.e_zust').forEach(function (i) { if (!(Number(String(i.value).replace(',', '.')) > 0)) zustOk = false; });
    if (!fakOk) { alert('Faktoren (Minuten pro m²) müssen größer als 0 sein.'); return; }
    if (!zustOk) { alert('Zustands-Faktoren müssen größer als 0 sein.'); return; }

    // erst lesen und pruefen, dann alles auf einmal schreiben
    var neu = {
      name: document.getElementById('e_name').value.trim(),
      strasse: document.getElementById('e_strasse').value.trim(),
      plz: document.getElementById('e_plz').value.trim(),
      ort: document.getElementById('e_ort').value.trim(),
      tel: document.getElementById('e_tel').value.trim(),
      email: document.getElementById('e_email').value.trim(),
      steuernummer: document.getElementById('e_stnr').value.trim(),
      ustid: document.getElementById('e_ustid').value.trim(),
      iban: document.getElementById('e_iban').value.trim(),
      kleinunternehmer: document.getElementById('e_klein').checked
    };
    if (!neu.name) { alert('Bitte einen Firmennamen eingeben.'); return; }
    if (neu.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(neu.email)) { alert('Die E-Mail-Adresse sieht nicht richtig aus.'); return; }
    if (neu.plz && !/^\d{5}$/.test(neu.plz)) { alert('Die PLZ muss aus 5 Ziffern bestehen.'); return; }
    if (neu.iban && !ibanOk(neu.iban)) { alert('Die IBAN stimmt nicht (Prüfziffer). Bitte prüfen.'); return; }

    var fak = {}, zust = {};
    document.querySelectorAll('.e_fak').forEach(function (i) { fak[i.getAttribute('data-k')] = Number(String(i.value).replace(',', '.')); });
    document.querySelectorAll('.e_zust').forEach(function (i) { zust[i.getAttribute('data-z')] = Number(String(i.value).replace(',', '.')); });

    var vorher = JSON.stringify({ firma: S.firma, satz: S.satz, faktoren: S.faktoren, zustand: S.zustand,
      zahlungsziel: S.zahlungsziel, gueltig: S.gueltig, rabattVorschlaege: S.rabattVorschlaege,
      eingerichtet: S.eingerichtet });

    Object.keys(neu).forEach(function (k) { F[k] = neu[k]; });
    S.satz.verrechnungssatz = String(Math.round(satzV * 100) / 100);
    S.satz.lohn = String(Math.round(lohnV * 100) / 100);
    S.satz.neben = String(Math.round(nebenV * 100) / 100);
    Object.keys(fak).forEach(function (k) { S.faktoren[k] = fak[k]; });
    Object.keys(zust).forEach(function (k) { S.zustand[k] = zust[k]; });
    S.zahlungsziel = Math.max(1, Math.round(Number(String(document.getElementById('e_zahl').value).replace(',', '.')) || 14));
    S.gueltig = Math.max(1, Math.round(Number(String(document.getElementById('e_gueltig').value).replace(',', '.')) || 30));
    var rvRoh = document.getElementById('e_rabatt').value.trim();
    if (rvRoh) {
      var mitStrich = rvRoh.indexOf(';') >= 0;
      var rvTeile = mitStrich ? rvRoh.split(';') : rvRoh.split(',');
      for (var ri = 0; ri < rvTeile.length; ri++) {
        var rvT = rvTeile[ri].trim();
        if (!rvT) continue;
        var rvOk = mitStrich ? /^\d+([.,]\d+)?$/.test(rvT) : /^\d+$/.test(rvT);
        if (!rvOk) {
          alert('Rabatt-Vorschlaege: "' + rvT + '" passt nicht. Mit Komma sind nur ganze Zahlen moeglich, ' +
            'fuer Dezimalzahlen bitte Strichpunkt trennen (z. B. 5; 7.5; 10).');
          return;
        }
      }
    }
    S.rabattVorschlaege = rvRoh || '5, 10, 15';
    S.eingerichtet = !!(F.name && Number(S.satz.verrechnungssatz) > 0);

    if (!speichern()) {
      var v = JSON.parse(vorher);
      Object.keys(v.firma).forEach(function (k) { S.firma[k] = v.firma[k]; });
      S.satz = v.satz; S.faktoren = v.faktoren; S.zustand = v.zustand;
      S.zahlungsziel = v.zahlungsziel; S.gueltig = v.gueltig;
      S.rabattVorschlaege = v.rabattVorschlaege; S.eingerichtet = v.eingerichtet;
      return;
    }
    alert('Gespeichert.');
    location.hash = '#/';
  };
}

// ---------------------------------------------------------- AGB
function viewAgb() {
  leisteSetzen('agb');
  kopfSetzen('AGB', 'Allgemeine Geschäftsbedingungen');
  var A = S.agb;
  var h = '<div class="karte"><h3>Ihre AGB</h3>' +
    '<p class="klein">Hier den AGB-Text eintragen. Er wird dem Angebot als letzte Seite beigelegt – nur wenn das Häkchen gesetzt ist. Kein Muss.</p>' +
    '<div class="feld"><label>AGB-Text</label><textarea id="agb_text" rows="14" placeholder="§ 1 Geltungsbereich …">' + E(A.text || '') + '</textarea></div>' +
    '<div class="feld"><label style="text-transform:none;font-size:15px;color:var(--ink)"><input type="checkbox" id="agb_an" style="width:22px;height:22px;vertical-align:-4px"' + (A.an ? ' checked' : '') + '> AGB beim Angebot anhängen</label></div>' +
    '<button class="knopf gruen" id="agb_speichern">Speichern</button>' +
    '<p class="klein" id="agb_status">' + (A.an && A.text ? 'AGB werden angehängt.' : 'AGB werden nicht angehängt.') + '</p>' +
    '</div>';
  document.getElementById('app').innerHTML = h;

  document.getElementById('agb_speichern').onclick = function () {
    var altT = S.agb.text, altA = S.agb.an;
    S.agb.text = document.getElementById('agb_text').value;
    S.agb.an = document.getElementById('agb_an').checked;
    if (!speichern()) { S.agb.text = altT; S.agb.an = altA; return; }
    document.getElementById('agb_status').textContent = S.agb.an && S.agb.text ? 'AGB werden angehängt.' : 'AGB werden nicht angehängt.';
    alert('Gespeichert.');
  };
}

// ---------------------------------------------------------- Router
function route() {
  var h = (location.hash || '#/').replace(/^#/, '');
  var t = h.split('/').filter(Boolean);
  if (!t.length) return viewStart();
  if (t[0] === 'rechnungen') return viewRechnungen();
  if (t[0] === 'objekte') return viewObjekte();
  if (t[0] === 'objekt') return viewObjektForm(t[1] === 'neu' ? null : t[1]);
  if (t[0] === 'neu') return viewNeu();
  if (t[0] === 'leistungen') return viewLeistungen(t[1]);
  if (t[0] === 'angebot') return viewAngebot(t[1]);
  if (t[0] === 'rechnung') return viewRechnung(t[1]);
  if (t[0] === 'agb') return viewAgb();
  if (t[0] === 'einstellungen') return viewEinstellungen();
  viewStart();
}

document.addEventListener('input', function (e) {
  if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) schmutzig = true;
}, true);
document.addEventListener('change', function (e) {
  if (e.target && e.target.type === 'file') schmutzig = true;   // Foto-Upload
}, true);

window.addEventListener('storage', function (e) {
  if (e.key === KEY && !schmutzig) location.reload();
});
window.addEventListener('hashchange', function () { schmutzig = false; route(); });
window.addEventListener('load', function () {
  if (navigator.storage && navigator.storage.persist) { navigator.storage.persist().catch(function () {}); }
  route();
  fotosAufraeumen();
  if ('serviceWorker' in navigator) {
    // Update: neuer Service Worker uebernimmt -> Seite laedt sich selbst neu
    var hatteController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hatteController) { hatteController = true; return; }   // erste Installation
      var a = document.activeElement;
      if (schmutzig || (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName))) return;   // nicht mitten in einer Eingabe neu laden
      location.reload();
    });
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      if (reg.update) reg.update().catch(function () {});
    }).catch(function () {});
  }
});
})();
