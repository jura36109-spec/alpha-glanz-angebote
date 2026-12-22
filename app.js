/* app.js — Alpha-Glanz · Angebote & Rechnungen (PWA, offline) */
(function () {
'use strict';

// ============================================================ Zustand
var KEY = 'alpha-glanz-angebote-v1';
var SCHEMA = 10;  // Datenmodell-Stand (v10)

function frisch() {
  return {
    schemaVersion: 10,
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
    // v9 (E1): neue Tabellen – noch leer, werden in E2–E6 gefuellt
    kunden: [], zahlungen: [], mahnungen: [], serien: [],
    set: null, einheiten: [], katalog: [], zuschlaege: [], objektfelder: [], textbausteine: [], eArchiv: [],
    protokolle: [], vertraege: [], aufgaben: [],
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
    if (p.schemaVersion && p.schemaVersion !== SCHEMA) {
      try { localStorage.setItem(KEY + '-vorher-' + Date.now(), roh); } catch (e2) {}
    }
    S = datenPruefen(p);
    if (VERWORFEN > 0) {
      try { localStorage.setItem(KEY + '-defekt-' + Date.now(), roh); kopienBegrenzen(KEY + '-defekt-', 3); } catch (e2) {}
      LADEWARNUNG = VERWORFEN + ' Belege waren beschaedigt und wurden nicht geladen. Der alte Stand liegt als Kopie in den Einstellungen.';
    }
  } catch (e) {
    try { localStorage.setItem(KEY + '-defekt-' + Date.now(), roh); kopienBegrenzen(KEY + '-defekt-', 3); } catch (e2) {}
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
    if (Number(p.lohnanteil) > 0) personal += Number(p.lohnanteil) || 0;
    else personal += (Number(p.stunden) || 0) * lohnSatz;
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
  var netto = 0, abzug = 0;
  (positionen || []).forEach(function (p) {
    var v = Math.round((Number(p.preis) || 0) * 100);
    if (p.typ === 'abzug') abzug += v; else netto += v;
  });
  var rabatt = Math.round(netto * (Number(rabattProzent) || 0) / 100);
  var nachRabatt = netto - rabatt + abzug;
  var mwst = klein ? 0 : Math.round(nachRabatt * 0.19);
  return { netto: (netto + abzug) / 100, rabatt: rabatt / 100, nachRabatt: nachRabatt / 100,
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
function findeKunde(id) {
  for (var i = 0; i < S.kunden.length; i++) if (S.kunden[i].id === id) return S.kunden[i];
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
function kopienBegrenzen(prefix, max) {
  try {
    var ks = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf(prefix) === 0) ks.push(k);
    }
    ks.sort();
    while (ks.length > max) localStorage.removeItem(ks.shift());
  } catch (e) {}
}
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
    return { name: txt(k.name, 200), strasse: txt(k.strasse, 200), plz: txt(k.plz, 20), ort: txt(k.ort, 200),
             typ: k.typ === 'privat' ? 'privat' : 'gewerblich', ustid: txt(k.ustid, 60), leitweg: txt(k.leitweg, 60) };
  }
  function posPruefen(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
    var TYPEN = ['leistung', 'material', 'fahrt', 'pauschale', 'frei', 'text', 'zuschlag', 'abschlag', 'abzug'];
    if (x.typ && TYPEN.indexOf(x.typ) >= 0) {
      var typ = x.typ;
      if (typ === 'text') {
        return { id: txt(x.id, 60) || ('p' + uid()), typ: 'text', text: txt(x.text, 500),
                 menge: 0, einheit: '', einzelpreis: 0, preis: 0, lohnanteil: 0, kalkulation: '', katalogId: '' };
      }
      var menge = zahl(x.menge, 0, 0, 1e9), ep = zahl(x.einzelpreis, 0, -1e9, 1e9), pr = zahl(x.preis, 0, -1e9, 1e9);
      if (Math.abs(pr - menge * ep) > 0.02) {
        if (menge > 0) ep = Math.round((pr / menge) * 10000) / 10000;
        else if (pr !== 0) { menge = 1; ep = pr; }
        else ep = 0;
      }
      var o2 = {
        id: txt(x.id, 60) || ('p' + uid()), typ: typ, text: txt(x.text, 500),
        menge: menge, einheit: txt(x.einheit, 30), einzelpreis: ep, preis: pr,
        kalkulation: txt(x.kalkulation, 20), katalogId: txt(x.katalogId, 60),
        lohnanteil: zahl(x.lohnanteil, 0, 0, 1e9),
        optional: !!x.optional
      };
      if (x.dienst && DIENSTE[x.dienst]) {
        o2.dienst = x.dienst; o2.flaeche = zahl(x.flaeche, 0, 0, 1e8);
        o2.frequenz = FREQ[x.frequenz] ? x.frequenz : 'e1';
        o2.pers = Math.max(1, Math.round(zahl(x.pers, 1, 1, 999)));
        o2.zustand = (x.zustand === 'leicht' || x.zustand === 'stark') ? x.zustand : 'normal';
      }
      if (x.stunden != null) o2.stunden = zahl(x.stunden, 0, 0, 1e8);
      if (x.satz != null) o2.satz = zahl(x.satz, 0, 0, 1e6);
      return o2;
    }
    if (!DIENSTE[x.dienst]) return null;                              // Altform (v8)
    var prX = Number(x.preis) || 0, stX = Number(x.stunden) || 0, saX = Number(x.satz) || 0;
    if (Math.abs(prX - stX * saX) > Math.max(0.01, 0.005 * saX + 0.01)) {
      if (stX > 0) saX = Math.round((prX / stX) * 10000) / 10000;
      else { stX = 1; saX = prX; }
    }
    return {
      id: txt(x.id, 60) || ('p' + uid()),
      typ: 'leistung', kalkulation: 'leistungswert', katalogId: x.dienst,
      text: txt(x.text, 500), menge: stX, einheit: 'Std.', einzelpreis: saX, preis: prX, lohnanteil: 0,
      dienst: x.dienst, flaeche: zahl(x.flaeche, 0, 0, 1e8),
      frequenz: FREQ[x.frequenz] ? x.frequenz : 'e1',
      pers: Math.max(1, Math.round(zahl(x.pers, 1, 1, 999))),
      zustand: (x.zustand === 'leicht' || x.zustand === 'stark') ? x.zustand : 'normal',
      stunden: stX, satz: saX
    };
  }
  function zahlungPruefen(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
    if (typeof x.id !== 'string' || !x.id) return null;
    if (typeof x.rechnungId !== 'string' || !x.rechnungId) return null;
    var b = zahl(x.betrag, 0, 0, 1e9);
    if (!(b > 0)) return null;
    return { id: txt(x.id, 60), rechnungId: txt(x.rechnungId, 80), datum: isoDatum(x.datum) || isoHeute(),
             betrag: b, notiz: txt(x.notiz, 200) };
  }
  function mahnungPruefen(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
    if (typeof x.id !== 'string' || !x.id) return null;
    if (typeof x.rechnungId !== 'string' || !x.rechnungId) return null;
    var d = isoDatum(x.datum) || isoHeute();
    return { id: txt(x.id, 60), rechnungId: txt(x.rechnungId, 80), stufe: Math.max(1, Math.min(3, Math.round(zahl(x.stufe, 1, 1, 3)))),
             datum: d, frist: isoDatum(x.frist) || plusTage(d, 7), gebuehr: zahl(x.gebuehr, 0, 0, 1e6), text: txt(x.text, 4000) };
  }
  function seriePruefen(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
    if (typeof x.id !== 'string' || !x.id) return null;
    var pos = (Array.isArray(x.positionen) ? x.positionen : []).map(posPruefen).filter(Boolean);
    if (!pos.length) return null;
    return {
      id: txt(x.id, 60), name: txt(x.name, 200),
      kundeId: txt(x.kundeId, 80), objektId: txt(x.objektId, 80),
      positionen: pos,
      periode: (x.periode === 'quartalsweise' || x.periode === 'jaehrlich') ? x.periode : 'monatlich',
      start: isoDatum(x.start) || isoHeute(),
      ende: isoDatum(x.ende) || '',
      naechste: isoDatum(x.naechste) || isoDatum(x.start) || isoHeute(),
      aktiv: x.aktiv !== false,
      letzteRechnung: isoDatum(x.letzteRechnung) || '',
      rabatt: (x.rabatt && typeof x.rabatt === 'object') ? { prozent: zahl(x.rabatt.prozent, 0, 0, 100), text: txt(x.rabatt.text, 200) } : { prozent: 0, text: '' },
      reverse13b: !!x.reverse13b,
      vertragId: txt(x.vertragId, 60),
      notiz: txt(x.notiz, 1000)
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
  function unterschriftPruefen(u) {
    if (!u || typeof u !== 'object' || Array.isArray(u)) return null;
    var b = typeof u.bild === 'string' ? u.bild : '';
    if (b.indexOf('data:image/jpeg;base64,') !== 0 && b.indexOf('data:image/png;base64,') !== 0) return null;
    if (b.length > 400000) return null;
    return { bild: b, name: txt(u.name, 120), datum: isoDatum(u.datum) || isoHeute() };
  }
  function maengelPruefen(arr) {
    return (Array.isArray(arr) ? arr : []).slice(0, 200).map(function (m) {
      if (!m || typeof m !== 'object') return null;
      var t = txt(m.text, 500);
      if (!t) return null;
      return { text: t, status: m.status === 'erledigt' ? 'erledigt' : 'offen' };
    }).filter(Boolean);
  }
  function protokollPruefen(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
    if (typeof x.id !== 'string' || !x.id) return null;
    return {
      id: txt(x.id, 60), art: (x.art === 'abnahme' || x.art === 'reklamation') ? x.art : 'uebergabe',
      objektId: txt(x.objektId, 80), kundeId: txt(x.kundeId, 80),
      datum: isoDatum(x.datum) || isoHeute(), notiz: txt(x.notiz, 4000),
      maengel: maengelPruefen(x.maengel),
      fotos: Array.isArray(x.fotos) ? x.fotos.filter(function (f) { return typeof f === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(f); }).slice(0, 50) : [],
      unterschrift: unterschriftPruefen(x.unterschrift),
      hash: txt(x.hash, 80)
    };
  }
  function vertragPruefen(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
    if (typeof x.id !== 'string' || !x.id) return null;
    var pos = (Array.isArray(x.positionen) ? x.positionen : []).map(posPruefen).filter(Boolean);
    return {
      id: txt(x.id, 60), titel: txt(x.titel, 200), kundeId: txt(x.kundeId, 80), objektId: txt(x.objektId, 80),
      beginn: isoDatum(x.beginn) || isoHeute(),
      laufzeitMonate: Math.max(1, Math.round(zahl(x.laufzeitMonate, 12, 1, 600))),
      kuendigungsfristTage: Math.max(0, Math.round(zahl(x.kuendigungsfristTage, 30, 0, 3650))),
      pauschale: zahl(x.pauschale, 0, 0, 1e7),
      positionen: pos,
      status: (x.status === 'gekuendigt' || x.status === 'beendet') ? x.status : 'aktiv',
      gekuendigtAm: isoDatum(x.gekuendigtAm) || '',
      notiz: txt(x.notiz, 2000)
    };
  }
  function aufgabePruefen(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
    if (typeof x.id !== 'string' || !x.id) return null;
    var t = txt(x.titel, 200); if (!t) return null;
    return { id: txt(x.id, 60), titel: t, faellig: isoDatum(x.faellig) || isoHeute(), erledigt: !!x.erledigt,
             objektId: txt(x.objektId, 80), angebotId: txt(x.angebotId, 80), rechnungId: txt(x.rechnungId, 80),
             vertragId: txt(x.vertragId, 80), notiz: txt(x.notiz, 1000) };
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
      par35a: !!x.par35a,
      reverse13b: !!x.reverse13b,
      art: (x.art === 'abschlag' || x.art === 'schluss') ? x.art : 'normal',
      agb: { an: !!(x.agb && x.agb.an), text: txt(x.agb && x.agb.text, 20000) },
      kalk: (x.kalk && typeof x.kalk === 'object' && x.kalk.lohn != null && x.kalk.neben != null &&
             isFinite(Number(x.kalk.lohn)) && isFinite(Number(x.kalk.neben))) ?
        { lohn: zahl(x.kalk.lohn, 0, 0, 1e6), neben: zahl(x.kalk.neben, 0, 0, 1000) } : null
    };
    if (x.ist && typeof x.ist === 'object' && !Array.isArray(x.ist)) {
      b.ist = {
        stunden: String(x.ist.stunden == null ? '' : x.ist.stunden).trim().slice(0, 12),
        material: String(x.ist.material == null ? '' : x.ist.material).trim().slice(0, 12),
        notiz: txt(x.ist.notiz, 1000)
      };
    } else b.ist = { stunden: '', material: '', notiz: '' };
    var uu = unterschriftPruefen(x.unterschrift); if (uu) b.unterschrift = uu;
    if (typeof x.festgeschrieben === 'string' && x.festgeschrieben) b.festgeschrieben = txt(x.festgeschrieben, 80);
    if (art === 'angebot') {
      b.gueltigBis = isoDatum(x.gueltigBis);
      b.objektId = txt(x.objektId, 80);
      b.status = (x.status === 'angenommen' || x.status === 'abgelehnt') ? x.status : '';
      if (b.status) b.statusDatum = isoDatum(x.statusDatum) || '';
    } else {
      b.leistungsdatum = isoDatum(x.leistungsdatum);
      b.faelligAm = isoDatum(x.faelligAm);
      b.angebotId = txt(x.angebotId, 80);
      b.serieId = txt(x.serieId, 60);
      b.objektId = txt(x.objektId, 80);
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
      kundeId: txt(x.kundeId, 80),
      felder: felderPruefen(x.felder),
      fotos: Array.isArray(x.fotos) ? x.fotos.filter(function (f) {
        return typeof f === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(f);
      }).slice(0, 200) : []
    };
  }
  function felderPruefen(f) {
    var out2 = {};
    if (f && typeof f === 'object' && !Array.isArray(f)) {
      Object.keys(f).slice(0, 50).forEach(function (k) {
        var v = f[k];
        if (typeof v === 'string') out2[k] = v.slice(0, 500);
        else if (typeof v === 'number' || typeof v === 'boolean') out2[k] = v;
      });
    }
    return out2;
  }
  function kundenEintragPruefen(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
    var name = txt(x.name, 200).trim();
    if (!name) return null;
    var zz = String(x.zahlungsziel == null ? '' : x.zahlungsziel).trim();
    return {
      id: (typeof x.id === 'string' && x.id) ? txt(x.id, 80) : ('k' + uid()),
      name: name, typ: (x.typ === 'privat') ? 'privat' : 'gewerblich',
      ansprechpartner: txt(x.ansprechpartner, 200), strasse: txt(x.strasse, 200),
      plz: txt(x.plz, 20), ort: txt(x.ort, 200), email: txt(x.email, 200),
      tel: txt(x.tel, 60), ustid: txt(x.ustid, 60),
      zahlungsziel: zz === '' ? '' : String(Math.max(1, Math.round(zahl(zz, 14, 1, 365)))),
      leitweg: txt(x.leitweg, 60),
      notiz: txt(x.notiz, 2000)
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

  // ---- v9 E3: Kundenstamm (getrennt vom Objekt) ----
  out.kunden = (Array.isArray(d.kunden) ? d.kunden : []).map(kundenEintragPruefen).filter(Boolean);
  var kundeById = {};
  out.kunden.forEach(function (k) { kundeById[k.id] = k; });
  out.objekte.forEach(function (o) {
    if (o.kundeId && !kundeById[o.kundeId]) o.kundeId = '';
    if (!o.kundeId && o.kunde) {
      var sch = String(o.kunde).trim().toLowerCase();
      var kk = null;
      for (var i = 0; i < out.kunden.length; i++) {
        if (String(out.kunden[i].name).trim().toLowerCase() === sch) { kk = out.kunden[i]; break; }
      }
      if (!kk) {
        kk = kundenEintragPruefen({ id: 'k' + uid(), name: o.kunde, strasse: o.strasse, plz: o.plz, ort: o.ort });
        out.kunden.push(kk); kundeById[kk.id] = kk;
      }
      o.kundeId = kk.id;
    }
  });

  // ---- v9: Migration v8 -> v9 ----
  // Neue Tabellen kommen leer dazu; die alten Daten bleiben, wie sie sind.
  ['zahlungen', 'mahnungen', 'serien', 'einheiten', 'katalog', 'zuschlaege', 'objektfelder', 'textbausteine']
    .forEach(function (k) {
      out[k] = Array.isArray(d[k]) ? d[k].filter(function (x) { return x && typeof x === 'object' && !Array.isArray(x); }) : [];
    });
  out.set = (d.set && typeof d.set === 'object' && !Array.isArray(d.set)) ? d.set : null;
  out.schemaVersion = SCHEMA;
  // ---- v9 E5: Serien ----
  out.serien = (Array.isArray(d.serien) ? d.serien : []).map(seriePruefen).filter(Boolean);
  // ---- v9 E6: Zahlungen + Mahnungen ----
  out.zahlungen = (Array.isArray(d.zahlungen) ? d.zahlungen : []).map(zahlungPruefen).filter(Boolean);
  out.mahnungen = (Array.isArray(d.mahnungen) ? d.mahnungen : []).map(mahnungPruefen).filter(Boolean);
  // ---- v9 E9: E-Rechnungs-Archiv ----
  out.eArchiv = (Array.isArray(d.eArchiv) ? d.eArchiv : []).filter(function (x) {
    return x && typeof x === 'object' && typeof x.xml === 'string' && x.xml.length < 300000;
  }).map(function (x) {
    return { id: txt(x.id, 60) || ('e' + uid()), art: x.art === 'empfangen' ? 'empfangen' : 'erzeugt',
             rechnungId: txt(x.rechnungId, 80), nummer: txt(x.nummer, 60), datum: isoDatum(x.datum) || isoHeute(),
             name: txt(x.name, 120), xml: x.xml };
  }).slice(0, 300);
  // ---- v10: Protokolle, Vertraege, Aufgaben ----
  out.protokolle = (Array.isArray(d.protokolle) ? d.protokolle : []).map(protokollPruefen).filter(Boolean);
  out.vertraege = (Array.isArray(d.vertraege) ? d.vertraege : []).map(vertragPruefen).filter(Boolean);
  out.aufgaben = (Array.isArray(d.aufgaben) ? d.aufgaben : []).map(aufgabePruefen).filter(Boolean);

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

// ---- v9 (E1): Sicherung mit Vorschau ----
// Liest die Datei, prueft sie und liefert nur die Zahlen – geaendert wird noch nichts.
function sicherungVorschau(text) {
  if (typeof text !== 'string' || !text.length || text.length > 12 * 1024 * 1024) throw new Error('Sicherung ist leer oder zu gross.');
  var paket = JSON.parse(text);
  if (!paket || paket.app !== 'alpha-glanz-angebote' || !paket.daten) throw new Error('Das ist keine Sicherung dieser App.');
  if (Number(paket.version) > 1) throw new Error('Die Sicherung stammt aus einer neueren Version.');
  var d = datenPruefen(paket.daten);
  return {
    datum: paket.datum || '', schemaVersion: d.schemaVersion || 8,
    kunden: d.kunden.length, objekte: d.objekte.length, angebote: d.angebote.length,
    rechnungen: d.rechnungen.length, zahlungen: d.zahlungen.length, mahnungen: d.mahnungen.length,
    serien: d.serien.length, fotos: Array.isArray(paket.fotos) ? paket.fotos.length : 0,
    verworfen: VERWORFEN
  };
}

function vorschauZeigen(v, text) {
  var box = document.getElementById('e_vorschau');
  if (!box) return;
  function zeile(n, was) { return '<div class="summe"><span>' + E(was) + '</span><b>' + n + '</b></div>'; }
  var datum = v.datum ? new Date(v.datum).toLocaleString('de-DE') : 'unbekannt';
  box.innerHTML = '<div class="karte" style="margin-top:10px;border-color:var(--blau)">' +
    '<h3>Vorschau der Sicherung</h3>' +
    '<p class="klein">Stand: ' + E(datum) + ' · Schema ' + v.schemaVersion + '</p>' +
    zeile(v.kunden, 'Kunden') + zeile(v.objekte, 'Objekte') + zeile(v.angebote, 'Angebote') +
    zeile(v.rechnungen, 'Rechnungen') + zeile(v.zahlungen, 'Zahlungen') + zeile(v.mahnungen, 'Mahnungen') +
    zeile(v.serien, 'Serien') + zeile(v.fotos, 'Fotos') +
    (v.verworfen ? '<div class="warn">' + v.verworfen + ' Belege in der Sicherung sind beschaedigt und wuerden verworfen.</div>' : '') +
    '<p class="klein">Jetzt im Geraet: ' + S.objekte.length + ' Objekte, ' + S.angebote.length + ' Angebote, ' +
      S.rechnungen.length + ' Rechnungen. <b>Beim Einlesen werden die aktuellen Daten ersetzt</b> ' +
      '(der jetzige Stand wird vorher automatisch als Kopie gesichert).</p>' +
    '<button class="knopf rot" id="e_vorschau_ok">Sicherung einlesen – ersetzt alles</button>' +
    '<button class="knopf hell" id="e_vorschau_ab">Abbrechen</button></div>';
  document.getElementById('e_vorschau_ab').onclick = function () { box.innerHTML = ''; };
  document.getElementById('e_vorschau_ok').onclick = function () {
    sicherungEinlesen(text).then(function (r) {
      alert('Sicherung eingelesen (' + r.ok + ' Fotos). Die Seite wird neu geladen.');
      location.reload();
    }).catch(function (e) { if (!(e && e.still)) alert('Fehler: ' + (e && e.message || e)); });
  };
}

// ============================================================ Vorlagen-Set (v9 E2)
var SET_FORMAT = 'startklar-zweig';
var SET_KALK = ['festpreis', 'stunden', 'leistungswert', 'material'];
var SET_ZUSCHLAG_ART = ['prozent', 'betrag', 'betrag_pro_einheit'];
var SET_FELD_TYP = ['text', 'zahl', 'datum', 'auswahl', 'foto'];

function setTxt(v, max) { return (v == null) ? '' : String(v).slice(0, max || 200); }
function setIdOk(s) { return typeof s === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(s); }
function setIstObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }

function kalkWertFeld(k) {
  if (k.kalkulation === 'festpreis') return 'preis';
  if (k.kalkulation === 'leistungswert') return 'leistungswert';
  if (k.kalkulation === 'material') return 'aufschlagProzent';
  return null;
}

function zweigPruefen(roh) {
  var f = [];
  if (!setIstObj(roh)) return { ok: false, fehler: ['Die Datei enthält kein Set.'] };
  if (roh.format !== SET_FORMAT) f.push('format muss "' + SET_FORMAT + '" sein.');
  if (Number(roh.formatVersion) !== 1) f.push('formatVersion 1 wird erwartet.');
  if (!setIdOk(roh.id)) f.push('id fehlt oder hat ungültige Zeichen (a-z, 0-9, -).');
  if (!setTxt(roh.name).trim()) f.push('name fehlt.');
  if (!setTxt(roh.version).trim()) f.push('version fehlt.');

  var einheiten = Array.isArray(roh.einheiten) ? roh.einheiten : [];
  if (!einheiten.length) f.push('einheiten: mindestens eine Einheit nötig.');
  var eIds = {};
  einheiten.forEach(function (e, i) {
    if (!setIstObj(e) || !setIdOk(e.id)) f.push('einheiten[' + i + ']: id fehlt/ungültig.');
    else if (eIds[e.id]) f.push('einheiten: id "' + e.id + '" doppelt.');
    else eIds[e.id] = 1;
    if (!setIstObj(e) || !setTxt(e.label).trim()) f.push('einheiten[' + i + ']: label fehlt.');
  });

  var katalog = Array.isArray(roh.katalog) ? roh.katalog : [];
  if (!katalog.length) f.push('katalog: mindestens eine Leistung nötig.');
  var kIds = {};
  katalog.forEach(function (k, i) {
    var w = 'katalog[' + i + ']' + (k && k.name ? ' (' + setTxt(k.name, 40) + ')' : '');
    if (!setIstObj(k)) { f.push(w + ': ist kein Eintrag.'); return; }
    if (!setIdOk(k.id)) f.push(w + ': id fehlt/ungültig.');
    else if (kIds[k.id]) f.push(w + ': id "' + k.id + '" doppelt.');
    else kIds[k.id] = 1;
    if (!setTxt(k.name).trim()) f.push(w + ': name fehlt.');
    if (!eIds[k.einheit]) f.push(w + ': einheit "' + k.einheit + '" gibt es nicht in einheiten.');
    if (SET_KALK.indexOf(k.kalkulation) < 0) f.push(w + ': kalkulation "' + k.kalkulation + '" unbekannt.');
    else if (k.kalkulation === 'festpreis' && !(Number(k.preis) > 0)) f.push(w + ': festpreis braucht preis > 0.');
    else if (k.kalkulation === 'leistungswert' && !(Number(k.leistungswert) > 0)) f.push(w + ': leistungswert braucht leistungswert > 0 (m² pro Stunde).');
    else if (k.kalkulation === 'material' && !(Number(k.aufschlagProzent) >= 0)) f.push(w + ': material braucht aufschlagProzent.');
  });

  var zuschlaege = Array.isArray(roh.zuschlaege) ? roh.zuschlaege : [];
  zuschlaege.forEach(function (z, i) {
    if (!setIstObj(z) || !setIdOk(z.id)) f.push('zuschlaege[' + i + ']: id fehlt/ungültig.');
    if (setIstObj(z) && SET_ZUSCHLAG_ART.indexOf(z.art) < 0) f.push('zuschlaege[' + i + ']: art "' + z.art + '" unbekannt.');
    if (setIstObj(z) && !isFinite(Number(z.wert))) f.push('zuschlaege[' + i + ']: wert fehlt.');
  });

  var objektfelder = Array.isArray(roh.objektfelder) ? roh.objektfelder : [];
  objektfelder.forEach(function (o, i) {
    if (!setIstObj(o) || !setIdOk(o.id)) f.push('objektfelder[' + i + ']: id fehlt/ungültig.');
    if (setIstObj(o) && SET_FELD_TYP.indexOf(o.typ) < 0) f.push('objektfelder[' + i + ']: typ "' + o.typ + '" unbekannt.');
    if (setIstObj(o) && o.typ === 'auswahl' && !(Array.isArray(o.optionen) && o.optionen.length)) f.push('objektfelder[' + i + ']: auswahl braucht optionen.');
  });

  if (f.length) return { ok: false, fehler: f };

  var s = {
    format: SET_FORMAT, formatVersion: 1,
    id: roh.id, name: setTxt(roh.name, 120), version: setTxt(roh.version, 20),
    beispielwerte: !!roh.beispielwerte,
    rechtsstand: setTxt(roh.rechtsstand, 40) || 'ungeprueft',
    begriffe: setIstObj(roh.begriffe) ? { objekt: setTxt(roh.begriffe.objekt, 40) || 'Objekt', kunde: setTxt(roh.begriffe.kunde, 40) || 'Kunde' } : { objekt: 'Objekt', kunde: 'Kunde' },
    module: Array.isArray(roh.module) ? roh.module.filter(function (x) { return typeof x === 'string'; }).slice(0, 20) : [],
    standards: setIstObj(roh.standards) ? {
      zahlungsziel: Math.max(1, Math.round(Number(roh.standards.zahlungsziel) || 14)),
      gueltigkeitTage: Math.max(1, Math.round(Number(roh.standards.gueltigkeitTage) || 30))
    } : { zahlungsziel: 14, gueltigkeitTage: 30 },
    einheiten: einheiten.map(function (e) { return { id: e.id, label: setTxt(e.label, 20) }; }),
    zuschlaege: zuschlaege.map(function (z) {
      return { id: z.id, label: setTxt(z.label, 60), art: z.art, wert: Number(z.wert) || 0,
               basis: setTxt(z.basis, 20) || 'auftrag', einheit: setTxt(z.einheit, 20) || '', wenn: setTxt(z.wenn, 20) || 'manuell' };
    }),
    objektfelder: objektfelder.map(function (o) {
      return { id: o.id, label: setTxt(o.label, 60), typ: o.typ, einheit: setTxt(o.einheit, 20) || '',
               optionen: Array.isArray(o.optionen) ? o.optionen.slice(0, 20) : [],
               pflicht: !!o.pflicht, imPdf: o.imPdf !== false };
    }),
    katalog: katalog.map(function (k) {
      return { id: k.id, kategorie: setTxt(k.kategorie, 60), name: setTxt(k.name, 120), einheit: k.einheit,
               kalkulation: k.kalkulation,
               leistungswert: k.leistungswert != null ? Number(k.leistungswert) : null,
               preis: k.preis != null ? Number(k.preis) : null,
               aufschlagProzent: k.aufschlagProzent != null ? Number(k.aufschlagProzent) : null,
               intervall: setTxt(k.intervall, 30) || '' };
    }),
    textbausteine: (Array.isArray(roh.textbausteine) ? roh.textbausteine : []).map(function (t) {
      return { id: setTxt(t.id, 40) || uid(), typ: setTxt(t.typ, 30) || 'angebot', text: setTxt(t.text, 4000) };
    })
  };
  return { ok: true, set: s, fehler: [] };
}

function zweigKopf(s) {
  return { format: s.format, formatVersion: s.formatVersion, id: s.id, name: s.name, version: s.version,
           beispielwerte: s.beispielwerte, rechtsstand: s.rechtsstand, begriffe: s.begriffe,
           module: s.module, standards: s.standards };
}

function zweigAnwenden(s) {
  S.set = zweigKopf(s);
  S.einheiten = s.einheiten; S.zuschlaege = s.zuschlaege; S.objektfelder = s.objektfelder;
  S.katalog = s.katalog; S.textbausteine = s.textbausteine;
  return speichern();
}

function zweigAktuell() {
  if (!S.set) return null;
  return { format: S.set.format, formatVersion: S.set.formatVersion, id: S.set.id, name: S.set.name,
           version: S.set.version, beispielwerte: S.set.beispielwerte, rechtsstand: S.set.rechtsstand,
           begriffe: S.set.begriffe, module: S.set.module, standards: S.set.standards,
           einheiten: S.einheiten, zuschlaege: S.zuschlaege, objektfelder: S.objektfelder,
           katalog: S.katalog, textbausteine: S.textbausteine };
}

function zweigHolen(id) {
  return fetch('zweige/' + id + '.json').then(function (r) {
    if (!r.ok) throw new Error('Zweig-Datei nicht gefunden: ' + id);
    return r.json();
  });
}

function zweigVorschauHtml(s) {
  function zeile(n, was) { return '<div class="summe"><span>' + E(was) + '</span><b>' + n + '</b></div>'; }
  return '<div class="karte" style="border-color:var(--blau)">' +
    '<h3>' + E(s.name) + ' · v' + E(s.version) + '</h3>' +
    '<p class="klein">id: ' + E(s.id) + (s.beispielwerte ? ' · Beispielwerte' : '') + '</p>' +
    zeile(s.katalog.length, 'Leistungen') + zeile(s.einheiten.length, 'Einheiten') +
    zeile(s.zuschlaege.length, 'Zuschläge') + zeile(s.objektfelder.length, 'Objektfelder') +
    zeile(s.textbausteine.length, 'Texte') +
    '<button class="knopf" id="e_zweig_ok">Set übernehmen</button>' +
    '<button class="knopf hell" id="e_zweig_ab">Abbrechen</button></div>';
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
var EWR_LAND = { AT:1,BE:1,BG:1,HR:1,CY:1,CZ:1,DE:1,DK:1,EE:1,FI:1,FR:1,GR:1,HU:1,IE:1,IT:1,LV:1,LT:1,LU:1,MT:1,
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
  var dreizehnb = !!d.reverse13b;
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
  var pdfTitel = angebot ? 'ANGEBOT' : (storno ? 'STORNORECHNUNG' :
    (d.art === 'abschlag' ? 'ABSCHLAGSRECHNUNG' : (d.art === 'schluss' ? 'SCHLUSSRECHNUNG' : 'RECHNUNG')));
  doc.text(190, y, pdfTitel, { size: (storno || d.art === 'abschlag' || d.art === 'schluss') && !angebot ? 17 : 21, fett: true, align: 'right' });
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
    if (p.typ !== 'text') {
      var pMenge = (p.menge != null && p.menge !== 0) ? p.menge : (Number(p.stunden) || 0);
      var pEinheit = p.einheit || 'Std.';
      var pEP = (p.einzelpreis != null) ? p.einzelpreis : (Number(p.satz) || 0);
      doc.text(124, y, zahlDE(pMenge, 2), { size: 9, align: 'right' });
      doc.text(126, y, pEinheit, { size: 9 });
      doc.text(162, y, euroZahl(sgn * (Number(pEP) || 0)), { size: 9, align: 'right' });
      doc.text(190, y, euroZahl(sgn * (Number(p.preis) || 0)), { size: 9, align: 'right' });
    }
    y += zeilen.length * 4.2 + 2.6;
  }

  // --- Summen
  var su = summeRechnen(pos, klein || dreizehnb, d.rabatt && d.rabatt.prozent);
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
  if (!klein && !dreizehnb) {
    doc.text(118, y, 'Umsatzsteuer 19 %', { size: 9 });
    doc.text(190, y, euroZahl(sgn * su.mwst), { size: 9, align: 'right' });
    y += 5;
  }
  if (!klein && dreizehnb) {
    doc.text(118, y, 'Umsatzsteuer (§ 13b UStG)', { size: 9 });
    doc.text(190, y, '0,00', { size: 9, align: 'right' });
    y += 5;
  }
  doc.text(118, y, 'Gesamtbetrag', { size: 10.5, fett: true });
  doc.text(190, y, euroZahl(sgn * su.brutto), { size: 10.5, fett: true, align: 'right' });
  var lohn35 = 0;
  pos.forEach(function (p) { lohn35 += Number(p.lohnanteil) || 0; });
  if (d.par35a && lohn35 > 0) {
    y += 5;
    doc.text(118, y, 'davon Lohnanteil (§ 35a EStG)', { size: 8.5 });
    doc.text(190, y, euroZahl(sgn * lohn35), { size: 8.5, align: 'right' });
  }
  y += 12;

  // --- Schlusstext (mit Seitenumbruch, sonst laeuft er unten aus der Seite)
  var ziel = d.zahlungsziel || S.zahlungsziel || 14;
  function platz(h) { if (y + h > 268) { doc.neueSeite(); y = 25; } }
  if (angebot) {
    if (d.gueltigBis) { platz(5); doc.text(20, y, 'Dieses Angebot ist gültig bis ' + datumDE(d.gueltigBis) + '.', { size: 9.5 }); y += 5; }
    platz(5); doc.text(20, y, 'Zahlungsziel: ' + ziel + ' Tage nach Rechnungsdatum.', { size: 9.5 }); y += 5;
    if (klein) { platz(5); doc.text(20, y, 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.', { size: 9.5 }); y += 5; }
    else if (dreizehnb) { platz(5); doc.text(20, y, 'Steuerschuldnerschaft des Leistungsempfängers gemäß § 13b UStG.', { size: 9.5 }); y += 5; if (d.kunde && d.kunde.ustid) { platz(5); doc.text(20, y, 'USt-IdNr. des Leistungsempfängers: ' + d.kunde.ustid, { size: 9.5 }); y += 5; } }
  } else if (storno) {
    platz(5); doc.text(20, y, 'Hiermit stornieren wir die Rechnung Nr. ' + d.nummer + ' vom ' + datumDE(d.datum) + '.', { size: 9.5 }); y += 5;
    platz(5); doc.text(20, y, 'Der Betrag wird nicht zur Zahlung fällig.', { size: 9.5 }); y += 5;
    if (klein) { platz(5); doc.text(20, y, 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.', { size: 9.5 }); y += 5; }
    else if (dreizehnb) { platz(5); doc.text(20, y, 'Steuerschuldnerschaft des Leistungsempfängers gemäß § 13b UStG.', { size: 9.5 }); y += 5; if (d.kunde && d.kunde.ustid) { platz(5); doc.text(20, y, 'USt-IdNr. des Leistungsempfängers: ' + d.kunde.ustid, { size: 9.5 }); y += 5; } }
  } else {
    if (d.storniert) {
      platz(5); doc.text(20, y, 'Diese Rechnung wurde am ' + datumDE(d.storniert) + ' storniert.', { size: 9.5 }); y += 5;
    } else {
      if (d.faelligAm) { platz(5); doc.text(20, y, 'Zahlbar bis ' + datumDE(d.faelligAm) + ' (' + ziel + ' Tage).', { size: 9.5 }); y += 5; }
      if (F.iban) { platz(5); doc.text(20, y, 'Bitte überweisen Sie den Betrag auf IBAN ' + F.iban + '.', { size: 9.5 }); y += 5; }
    }
    if (klein) { platz(5); doc.text(20, y, 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.', { size: 9.5 }); y += 5; }
    else if (dreizehnb) { platz(5); doc.text(20, y, 'Steuerschuldnerschaft des Leistungsempfängers gemäß § 13b UStG.', { size: 9.5 }); y += 5; if (d.kunde && d.kunde.ustid) { platz(5); doc.text(20, y, 'USt-IdNr. des Leistungsempfängers: ' + d.kunde.ustid, { size: 9.5 }); y += 5; } }
  }
  platz(11);
  doc.text(20, y, 'Mit freundlichen Grüßen', { size: 9.5 }); y += 5;
  doc.text(20, y, kurz(F.name, 60), { size: 9.5 });
  y += 12;

  // --- QR-Code zum Bezahlen (nur Rechnung, nicht bei Storno)
  if (!angebot && !storno && !d.storniert && su.brutto > 0 && su.brutto < 1e9 && F.iban) {
    var offenQ = su.brutto;
    (S.zahlungen || []).forEach(function (z) { if (z.rechnungId === d.id) offenQ -= Number(z.betrag) || 0; });
    offenQ = Math.round(offenQ * 100) / 100;
    var qtext = offenQ > 0.01 ? epcQrText(d, offenQ) : null;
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

  // --- Unterschrift (v10 E2)
  if (d.unterschrift && d.unterschrift.bild) {
    if (y + 42 > 268) { doc.neueSeite(); y = 25; }
    var ub = dataUrlBytes(d.unterschrift.bild);
    if (ub && ub.length > 4 && ub[0] === 0xFF && ub[1] === 0xD8) {
      try { doc.bildHinzufuegen('unt', ub, 600, 180); doc.bild('unt', 20, y, 60, 18); y += 22; } catch (e) {}
    }
    doc.text(20, y, 'Unterschrift Auftraggeber: ' + kurz(d.unterschrift.name, 60) + ' · ' + datumDE(d.unterschrift.datum), { size: 9 });
    y += 5;
    doc.text(20, y, 'Digital erfasst am ' + datumDE(d.unterschrift.datum) + '.', { size: 8, farbe: grau });
    y += 6;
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
function begriff(art, standard) {
  var B = (S.set && S.set.begriffe) || {};
  return B[art] || standard;
}
function objektGroesseText(o) {
  if (!o) return '';
  var f = o.felder || {};
  if (String(f.flaeche || '') !== '') return zahlSchlank(f.flaeche) + ' m²';
  if (String(o.flaeche || '') !== '') return zahlSchlank(o.flaeche) + ' m²';
  for (var i = 0; i < (S.objektfelder || []).length; i++) {
    var fd = S.objektfelder[i];
    if (fd.typ === 'zahl' && f[fd.id] !== undefined && String(f[fd.id]) !== '') {
      return zahlSchlank(f[fd.id]) + (fd.einheit ? ' ' + einheitenLabel(fd.einheit) : '');
    }
  }
  return '';
}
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
    ['#/kunden', '👤', begriff('kunde', 'Kunden'), 'kunden'],
    ['#/objekte', '⌂', begriff('objekt', 'Objekte'), 'objekte'],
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
  var h = warnungSicherung() + warnungWennNichtEingerichtet();
  if (S.angebote.length || S.rechnungen.length || S.aufgaben.length) h += uebersichtHtml();
  h += '<a class="knopf gruen" href="#/neu">＋ Neues Angebot</a>';
  if (!S.angebote.length) {
    h += '<p class="klein">Noch kein Angebot. „Neues Angebot“ anlegen: Objekt wählen, Leistungen ' +
      'ankreuzen, Preis erscheint – dann PDF.</p>';
  } else {
    h += S.angebote.map(function (a) {
      var su = summeRechnen(a.positionen, (a.firma || S.firma).kleinunternehmer || a.reverse13b, a.rabatt && a.rabatt.prozent);
      return '<a class="zeile" href="#/angebot/' + E(a.id) + '">' +
        '<div><div class="l">' + E(a.nummer) + (a.status === 'angenommen' ? ' ✓ angenommen' : a.status === 'abgelehnt' ? ' · abgelehnt' : '') + '</div><div class="s">' + datumDE(a.datum) + ' · ' +
        E(a.kunde && a.kunde.name || '') + '</div></div>' +
        '<div class="r">' + euro(su.brutto) + '</div></a>';
    }).join('');
  }
  document.getElementById('app').innerHTML = h;
}

// ---------------------------------------------------------- Rechnungen
function viewRechnungNeu() {
  leisteSetzen('rechnungen');
  kopfSetzen('Neue Rechnung', 'Ohne Angebot · für welches Objekt?');
  var h = '';
  if (!S.eingerichtet) h += warnungWennNichtEingerichtet();
  h += '<p class="klein">Die Rechnung entsteht direkt – ohne Angebot. Kunde und Leistungen kommen aus dem Objekt.</p>';
  h += '<a class="knopf" href="#/objekt/neu">＋ Neues Objekt anlegen</a>';
  if (!S.objekte.length) {
    h += '<p class="klein">Noch kein Objekt. Erst das Objekt anlegen (Kunde, Fläche, Zustand) – dann die Leistungen.</p>';
  } else {
    h += S.objekte.map(function (o) {
      return '<a class="zeile" href="#/leistungen/' + E(o.id) + '/rechnung">' +
        '<div><div class="l">' + E(o.name || 'Ohne Namen') + '</div><div class="s">' +
        E(o.strasse || '') + (objektGroesseText(o) ? ' · ' + objektGroesseText(o) : '') +
        '</div></div><div class="r">›</div></a>';
    }).join('');
  }
  h += '<p class="klein" style="margin-top:12px"><a href="#/rechnungen">← Zurück zu den Rechnungen</a></p>';
  document.getElementById('app').innerHTML = h;
}

function viewRechnungen() {
  leisteSetzen('rechnungen');
  kopfSetzen('Rechnungen', S.firma.name);
  var h = '<a class="knopf" href="#/rechnung-neu">＋ Neue Rechnung (ohne Angebot)</a>' +
    '<a class="knopf hell" href="#/serien">🔁 Serienrechnungen (' + S.serien.length + ')</a>' +
    '<a class="knopf hell" href="#/earchiv">📄 E-Rechnungs-Archiv (' + S.eArchiv.length + ')</a>' +
    '<a class="knopf hell" href="#/steuer">📊 Steuerberater-Paket</a>' +
    '<a class="knopf hell" href="#/vertraege">📄 Wartungsverträge (' + S.vertraege.length + ')</a>';
  var op = offenePosten();
  if (op.length) {
    var ssum = 0, ueber = 0;
    op.forEach(function (rr) { var st0 = rechnungStatus(rr); ssum += st0.offen; if (st0.ueberfaellig) ueber++; });
    h += '<a class="zeile" href="#/offen" style="border-color:var(--blau)"><div><div class="l">Offene Posten</div>' +
      '<div class="s">' + op.length + ' Rechnungen' + (ueber ? ' · ' + ueber + ' überfällig' : '') + '</div></div>' +
      '<div class="r">' + euro(Math.round(ssum * 100) / 100) + '</div></a>';
  }
  if (!S.rechnungen.length) {
    h += '<p class="klein">Noch keine Rechnung. Oben „＋ Neue Rechnung“ antippen – oder ein Angebot öffnen und „Rechnung daraus machen“.</p>';
  } else {
    h += S.rechnungen.map(function (r) {
      var su = summeRechnen(r.positionen, (r.firma || S.firma).kleinunternehmer || r.reverse13b, r.rabatt && r.rabatt.prozent);
      var st1 = rechnungStatus(r);
      return '<a class="zeile" href="#/rechnung/' + E(r.id) + '">' +
        '<div><div class="l">' + E(r.nummer) + (r.art === 'abschlag' ? ' (Abschlag)' : r.art === 'schluss' ? ' (Schlussrechnung)' : '') + '</div><div class="s">' + datumDE(r.datum) + ' · ' +
        E(r.kunde && r.kunde.name || '') + (st1.text !== 'bezahlt' ? ' · ' + st1.text : '') + '</div></div>' +
        '<div class="r">' + euro(su.brutto) + '</div></a>';
    }).join('');
  }
  document.getElementById('app').innerHTML = h;
}

// ---------------------------------------------------------- Objekte
function viewObjekte() {
  leisteSetzen('objekte');
  kopfSetzen(begriff('objekt', 'Objekte'), S.objekte.length + ' angelegt');
  var h = '<a class="knopf" href="#/objekt/neu">＋ Neues ' + E(begriff('objekt', 'Objekt')) + '</a>' +
    '<a class="knopf hell" href="#/protokolle">📋 Protokolle (' + S.protokolle.length + ')</a>';
  if (!S.objekte.length) {
    h += '<p class="klein">Ein Objekt ist die Adresse, an der gereinigt wird: Fläche, Zustand, Zugang, Fotos.</p>';
  }
  h += S.objekte.map(function (o) {
    return '<a class="zeile" href="#/objekt/' + E(o.id) + '">' +
      '<div><div class="l">' + E(o.name || 'Ohne Namen') + '</div><div class="s">' +
      E([o.strasse, o.plz + ' ' + o.ort].filter(Boolean).join(', ')) +
      (objektGroesseText(o) ? ' · ' + objektGroesseText(o) : '') + '</div></div>' +
      '<div class="r">›</div></a>';
  }).join('');
  document.getElementById('app').innerHTML = h;
}

// ---------------------------------------------------------- Kunden
function viewKunden() {
  leisteSetzen('kunden');
  kopfSetzen(begriff('kunde', 'Kunden'), S.kunden.length + ' angelegt');
  var h = '<a class="knopf" href="#/kunde/neu">＋ Neuer Kunde</a>';
  if (!S.kunden.length) {
    h += '<p class="klein">Ein Kunde ist der Auftraggeber. Ein Kunde kann mehrere Objekte haben.</p>';
  }
  h += S.kunden.map(function (k) {
    var n = 0;
    S.objekte.forEach(function (o) { if (o.kundeId === k.id) n++; });
    return '<a class="zeile" href="#/kunde/' + E(k.id) + '">' +
      '<div><div class="l">' + E(k.name || 'Ohne Namen') + '</div><div class="s">' +
      E([k.strasse, ((k.plz || '') + ' ' + (k.ort || '')).trim()].filter(Boolean).join(', ')) +
      (n ? ' · ' + n + (n === 1 ? ' Objekt' : ' Objekte') : '') + '</div></div>' +
      '<div class="r">›</div></a>';
  }).join('');
  document.getElementById('app').innerHTML = h;
}

function viewKundeForm(id) {
  leisteSetzen('kunden');
  var orig = id ? findeKunde(id) : null;
  if (id && !orig) { location.hash = '#/kunden'; return; }
  var neu = !orig;
  var k = neu ? { id: uid(), name: '', typ: 'gewerblich', ansprechpartner: '', strasse: '', plz: '', ort: '',
                  email: '', tel: '', ustid: '', leitweg: '', zahlungsziel: '', notiz: '' }
              : JSON.parse(JSON.stringify(orig));
  kopfSetzen(neu ? 'Neuer Kunde' : 'Kunde', k.name || '');

  var h = '<div class="karte">' +
    '<div class="feld"><label>Name</label><input id="k_name" value="' + E(k.name) + '" placeholder="Firma oder Person"></div>' +
    '<div class="feld"><label>Typ</label><select id="k_typ">' +
      '<option value="gewerblich"' + (k.typ === 'gewerblich' ? ' selected' : '') + '>Gewerblich</option>' +
      '<option value="privat"' + (k.typ === 'privat' ? ' selected' : '') + '>Privat</option></select></div>' +
    '<div class="feld"><label>Ansprechpartner</label><input id="k_ansp" value="' + E(k.ansprechpartner) + '"></div>' +
    '<div class="feld"><label>Straße</label><input id="k_strasse" value="' + E(k.strasse) + '"></div>' +
    '<div class="reihe"><div class="feld"><label>PLZ</label><input id="k_plz" value="' + E(k.plz) + '" inputmode="numeric"></div>' +
    '<div class="feld"><label>Ort</label><input id="k_ort" value="' + E(k.ort) + '"></div></div>' +
    '<div class="feld"><label>E-Mail</label><input id="k_email" type="email" value="' + E(k.email) + '"></div>' +
    '<div class="feld"><label>Telefon</label><input id="k_tel" value="' + E(k.tel) + '"></div>' +
    '<div class="feld"><label>USt-ID</label><input id="k_ustid" value="' + E(k.ustid) + '"></div>' +
    '<div class="feld"><label>Leitweg-ID (öffentliche Auftraggeber)</label><input id="k_leitweg" value="' + E(k.leitweg || '') + '"></div>' +
    '<div class="feld"><label>Zahlungsziel (Tage, leer = Standard)</label><input id="k_zahl" type="number" inputmode="numeric" min="1" value="' + E(k.zahlungsziel) + '"></div>' +
    '<div class="feld"><label>Notiz</label><textarea id="k_notiz">' + E(k.notiz) + '</textarea></div>' +
    '</div>';

  if (!neu) {
    var obj = S.objekte.filter(function (o) { return o.kundeId === k.id; });
    h += '<div class="karte"><h3>Objekte</h3>' +
      (obj.length ? obj.map(function (o) {
        return '<a class="zeile" href="#/objekt/' + E(o.id) + '"><div><div class="l">' + E(o.name || 'Ohne Namen') + '</div>' +
          '<div class="s">' + E([o.strasse, ((o.plz || '') + ' ' + (o.ort || '')).trim()].filter(Boolean).join(', ')) + '</div></div><div class="r">›</div></a>';
      }).join('') : '<p class="klein">Noch kein Objekt für diesen Kunden.</p>') +
      '<a class="knopf hell" href="#/objekt/neu">＋ Neues Objekt</a></div>';
  }

  h += '<button class="knopf gruen" id="k_speichern">Speichern</button>';
  if (!neu) h += '<button class="knopf rot" id="k_weg">Kunde löschen</button>';

  document.getElementById('app').innerHTML = h;

  document.getElementById('k_speichern').onclick = function () {
    var d = {
      name: document.getElementById('k_name').value.trim(),
      typ: document.getElementById('k_typ').value,
      ansprechpartner: document.getElementById('k_ansp').value.trim(),
      strasse: document.getElementById('k_strasse').value.trim(),
      plz: document.getElementById('k_plz').value.trim(),
      ort: document.getElementById('k_ort').value.trim(),
      email: document.getElementById('k_email').value.trim(),
      tel: document.getElementById('k_tel').value.trim(),
      ustid: document.getElementById('k_ustid').value.trim(),
      leitweg: document.getElementById('k_leitweg').value.trim(),
      zahlungsziel: document.getElementById('k_zahl').value.trim(),
      notiz: document.getElementById('k_notiz').value.trim()
    };
    if (!d.name) { alert('Bitte einen Namen eingeben.'); return; }
    if (d.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) { alert('Die E-Mail-Adresse sieht nicht richtig aus.'); return; }
    if (d.plz && !/^\d{5}$/.test(d.plz)) { alert('Die PLZ muss aus 5 Ziffern bestehen.'); return; }
    if (d.zahlungsziel !== '' && !(Number(d.zahlungsziel) >= 1)) { alert('Zahlungsziel muss mindestens 1 Tag sein.'); return; }
    if (neu) { Object.keys(d).forEach(function (kk) { k[kk] = d[kk]; }); S.kunden.unshift(k); }
    else { Object.keys(d).forEach(function (kk) { orig[kk] = d[kk]; }); }
    if (!speichern()) { if (neu) S.kunden = S.kunden.filter(function (x) { return x.id !== k.id; }); return; }
    location.hash = '#/kunden';
  };

  var w = document.getElementById('k_weg');
  if (w) w.onclick = function () {
    if (!confirm('Kunde „' + (orig.name || '') + '“ wirklich löschen? Die Objekte bleiben, verlieren aber die Zuordnung.')) return;
    var vk = S.kunden, vo = JSON.stringify(S.objekte);
    S.kunden = S.kunden.filter(function (x) { return x.id !== orig.id; });
    S.objekte.forEach(function (o) { if (o.kundeId === orig.id) o.kundeId = ''; });
    if (!speichern()) { S.kunden = vk; S.objekte = JSON.parse(vo); return; }
    location.hash = '#/kunden';
  };
}

// ---------------------------------------------------------- Objekt-Formular
function viewObjektForm(id) {
  leisteSetzen('objekte');
  var orig = id ? findeObjekt(id) : null;
  if (id && !orig) { location.hash = '#/objekte'; return; }
  var neu = !orig;
  var o = neu ? { id: uid(), name: '', kunde: '', kundeId: '', strasse: '', plz: '', ort: '', flaeche: '', zustand: 'normal', zugang: '', notiz: '', felder: {}, fotos: [] }
              : JSON.parse(JSON.stringify(orig));
  if (!o.felder || typeof o.felder !== 'object') o.felder = {};
  var neueFotos = [];   // erst beim Speichern in die Datenbank

  kopfSetzen(neu ? 'Neues Objekt' : 'Objekt', o.name || '');

  var zust = ['leicht', 'normal', 'stark'].map(function (z) {
    return '<option value="' + z + '"' + (o.zustand === z ? ' selected' : '') + '>' + ZUSTAND[z] + '</option>';
  }).join('');

  var kundenOpt = '<option value="">— kein Kunde —</option>' + S.kunden.map(function (kk) {
    return '<option value="' + E(kk.id) + '"' + (kk.id === o.kundeId ? ' selected' : '') + '>' + E(kk.name) + '</option>';
  }).join('');

  var h = '<div class="karte">' +
    '<div class="feld"><label>Name des Objekts</label><input id="f_name" value="' + E(o.name) + '" placeholder="z. B. Bürogebäude Marktstraße"></div>' +
    '<div class="feld"><label>Kunde (Auftraggeber)</label><select id="f_kunde">' + kundenOpt + '</select>' +
      '<button type="button" class="knopf hell klein" id="f_kundeneu" style="margin-top:8px">＋ Neuer Kunde</button></div>' +
    '<div class="feld"><label>Straße</label><input id="f_strasse" value="' + E(o.strasse) + '"></div>' +
    '<div class="reihe"><div class="feld"><label>PLZ</label><input id="f_plz" value="' + E(o.plz) + '" inputmode="numeric"></div>' +
    '<div class="feld"><label>Ort</label><input id="f_ort" value="' + E(o.ort) + '"></div></div>' +
    '</div>';

  if (S.objektfelder && S.objektfelder.length) {
    h += '<div class="karte"><h3>Objektfelder</h3>';
    S.objektfelder.forEach(function (f) {
      var v = (o.felder[f.id] !== undefined && o.felder[f.id] !== null && o.felder[f.id] !== '') ? o.felder[f.id]
              : (f.id === 'flaeche' ? o.flaeche : f.id === 'zustand' ? o.zustand : f.id === 'zugang' ? o.zugang : '');
      h += '<div class="feld"><label>' + E(f.label) + (f.pflicht ? ' *' : '') + '</label>';
      if (f.typ === 'auswahl') {
        h += '<select data-of="' + E(f.id) + '"><option value=""></option>' +
          (f.optionen || []).map(function (op) {
            return '<option value="' + E(op) + '"' + (String(v) === String(op) ? ' selected' : '') + '>' + E(op) + '</option>';
          }).join('') + '</select>';
      } else if (f.typ === 'zahl') {
        h += '<input data-of="' + E(f.id) + '" type="number" inputmode="decimal" step="0.1" value="' + E(v) + '">';
      } else if (f.typ === 'datum') {
        h += '<input data-of="' + E(f.id) + '" type="date" value="' + E(v) + '">';
      } else {
        h += '<input data-of="' + E(f.id) + '" value="' + E(v) + '">';
      }
      h += '</div>';
    });
    h += '</div>';
  } else {
    h += '<div class="karte">' +
      '<div class="feld"><label>Fläche in m²</label><input id="f_flaeche" type="number" inputmode="decimal" min="0" step="0.1" value="' + E(o.flaeche) + '"></div>' +
      '<div class="feld"><label>Zustand</label><select id="f_zustand">' + zust + '</select></div>' +
      '<div class="feld"><label>Zugang</label><textarea id="f_zugang" placeholder="Schlüssel, Zeiten, Ansprechpartner">' + E(o.zugang) + '</textarea></div>' +
      '</div>';
  }
  h += '<div class="karte"><div class="feld"><label>Notiz</label><textarea id="f_notiz">' + E(o.notiz) + '</textarea></div></div>';

  h += '<div class="karte"><h3>Fotos</h3><div class="fotos" id="fotos"></div>' +
    '<input type="file" id="foto_dazu" accept="image/*" capture="environment" style="margin-top:10px">' +
    '<input type="file" id="foto_gal" accept="image/*" style="margin-top:8px">' +
    '<p class="klein" style="margin-top:6px">Kamera oder Galerie. Fotos hängen am Objekt.</p></div>';

  if (!neu) h += objektHistorieHtml(o);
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

  var fkn = document.getElementById('f_kundeneu');
  if (fkn) fkn.onclick = function () {
    var nm = prompt('Name des neuen Kunden:');
    if (!nm || !nm.trim()) return;
    var kk = { id: uid(), name: nm.trim(), typ: 'gewerblich', ansprechpartner: '', strasse: '', plz: '', ort: '',
               email: '', tel: '', ustid: '', zahlungsziel: '', notiz: '' };
    S.kunden.unshift(kk);
    if (!speichern()) { S.kunden = S.kunden.filter(function (x) { return x.id !== kk.id; }); return; }
    var sel = document.getElementById('f_kunde');
    var op = document.createElement('option'); op.value = kk.id; op.textContent = kk.name;
    sel.appendChild(op); sel.value = kk.id;
  };

  document.getElementById('speichern').onclick = function () {
    var d = {
      name: document.getElementById('f_name').value.trim(),
      kundeId: document.getElementById('f_kunde').value,
      strasse: document.getElementById('f_strasse').value.trim(),
      plz: document.getElementById('f_plz').value.trim(),
      ort: document.getElementById('f_ort').value.trim(),
      notiz: document.getElementById('f_notiz').value.trim()
    };
    if (!d.name) { alert('Bitte einen Namen für das Objekt eingeben.'); return; }
    var kd = d.kundeId ? findeKunde(d.kundeId) : null;
    d.kunde = kd ? kd.name : '';

    var ofEls = document.querySelectorAll('[data-of]');
    if (ofEls.length) {
      var felder = {};
      for (var qi = 0; qi < ofEls.length; qi++) felder[ofEls[qi].getAttribute('data-of')] = ofEls[qi].value;
      for (var pi = 0; pi < S.objektfelder.length; pi++) {
        var fdef = S.objektfelder[pi];
        if (fdef.pflicht && !String(felder[fdef.id] || '').trim()) { alert('Bitte „' + fdef.label + '“ ausfüllen.'); return; }
      }
      d.felder = felder;
      if (felder.flaeche !== undefined) d.flaeche = felder.flaeche;
      if (felder.zustand !== undefined) d.zustand = felder.zustand || 'normal';
      if (felder.zugang !== undefined) d.zugang = felder.zugang;
    } else {
      d.flaeche = document.getElementById('f_flaeche').value;
      d.zustand = document.getElementById('f_zustand').value;
      d.zugang = document.getElementById('f_zugang').value.trim();
      var flEl = document.getElementById('f_flaeche');
      if (flEl && flEl.validity && flEl.validity.badInput) { alert('Fläche ist keine gültige Zahl.'); return; }
      if (d.flaeche !== '' && !(Number(d.flaeche) >= 0)) { alert('Fläche muss eine Zahl sein (nicht negativ).'); return; }
    }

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
        E(o.strasse || '') + (objektGroesseText(o) ? ' · ' + objektGroesseText(o) : '') +
        '</div></div><div class="r">›</div></a>';
    }).join('');
  }
  document.getElementById('app').innerHTML = h;
}

// ---------------------------------------------------------- Leistungen
var L = null;

function einheitenLabel(id) {
  for (var i = 0; i < (S.einheiten || []).length; i++) if (S.einheiten[i].id === id) return S.einheiten[i].label;
  return id || '';
}

function zuschlagBetrag(z, basisNetto, basisLohn, menge) {
  if (z.art === 'prozent') {
    var b = (z.basis === 'lohn') ? basisLohn : basisNetto;
    return Math.round(b * (Number(z.wert) || 0)) / 100;
  }
  if (z.art === 'betrag') return Math.round((Number(z.wert) || 0) * 100) / 100;
  if (z.art === 'betrag_pro_einheit') return Math.round((Number(z.wert) || 0) * (Number(menge) || 0) * 100) / 100;
  return 0;
}

function katalogPosition(k, o, p) {
  if (!p || !p.an) return null;
  var satz = satzZahl();
  var zust = (o.felder && o.felder.zustand) || o.zustand || 'normal';
  var z = Number(S.zustand[zust]) || 1;
  var lohnSatz = Number(S.satz.lohn) || 0;
  if (k.kalkulation === 'leistungswert') {
    var fl = Number(p.menge) || 0;
    if (!(fl > 0) || !(Number(k.leistungswert) > 0)) return null;
    var st = fl / Number(k.leistungswert) * z;
    if (p.freq && p.freq !== 'e1') st = st * (FREQ[p.freq] ? FREQ[p.freq].wochen : 0) * WOCHEN;
    st = Math.round(st * 100) / 100;
    if (!(st > 0)) return null;
    return { typ: 'leistung', kalkulation: 'leistungswert', katalogId: k.id,
      text: k.name + ', ' + zahlSchlank(fl) + ' m², ' + (FREQ[p.freq] ? FREQ[p.freq].text : '') + (p.freq !== 'e1' ? ' (monatlich)' : ''),
      menge: st, einheit: 'Std.', einzelpreis: satz, preis: Math.round(st * satz * 100) / 100,
      lohnanteil: Math.round(st * lohnSatz * 100) / 100, stunden: st, satz: satz };
  }
  if (k.kalkulation === 'festpreis') {
    var m = Number(p.menge) || 0;
    if (!(m > 0) || !(Number(k.preis) > 0)) return null;
    var ep = Number(k.preis);
    return { typ: 'leistung', kalkulation: 'festpreis', katalogId: k.id, text: k.name + ', ' + zahlSchlank(m) + ' ' + einheitenLabel(k.einheit),
      menge: m, einheit: einheitenLabel(k.einheit), einzelpreis: ep, preis: Math.round(m * ep * 100) / 100, lohnanteil: 0 };
  }
  if (k.kalkulation === 'stunden') {
    var sh = Number(p.menge) || 0;
    if (!(sh > 0)) return null;
    return { typ: 'leistung', kalkulation: 'stunden', katalogId: k.id, text: k.name + ', ' + zahlSchlank(sh) + ' Std.',
      menge: sh, einheit: 'Std.', einzelpreis: satz, preis: Math.round(sh * satz * 100) / 100,
      lohnanteil: Math.round(sh * lohnSatz * 100) / 100, stunden: sh, satz: satz };
  }
  if (k.kalkulation === 'material') {
    var ek = Number(p.menge) || 0;
    if (!(ek > 0)) return null;
    var auf = Number(k.aufschlagProzent) || 0;
    var ep2 = Math.round(ek * (1 + auf / 100) * 100) / 100;
    return { typ: 'material', kalkulation: 'material', katalogId: k.id,
      text: k.name + ' (Einkauf ' + euroZahl(ek) + ' € + ' + zahlSchlank(auf) + ' %)',
      menge: 1, einheit: 'pauschal', einzelpreis: ep2, preis: ep2, lohnanteil: 0 };
  }
  return null;
}
function viewLeistungen(objektId, alsRechnung) {
  leisteSetzen(alsRechnung ? 'rechnungen' : 'angebote');
  var o = findeObjekt(objektId);
  if (!o) { location.hash = '#/objekte'; return; }
  kopfSetzen(alsRechnung ? 'Neue Rechnung' : 'Leistungen', o.name || '');

  if (!S.katalog || !S.katalog.length) {
    document.getElementById('app').innerHTML = '<div class="karte"><b>Noch keine Leistungen.</b> ' +
      'Für dieses Objekt ist noch nichts hinterlegt. Bitte kurz melden – dann wird es eingerichtet.</div>' +
      (istIntern() ? '<a class="knopf hell" href="#/assistent">Einrichtung starten (intern)</a>' : '');
    return;
  }

  var flaecheObj = (o.felder && o.felder.flaeche) || o.flaeche || '';
  if (!L || L.objektId !== objektId || !!L.rechnung !== !!alsRechnung) L = { objektId: objektId, rechnung: !!alsRechnung, posten: {}, zus: {} };
  S.katalog.forEach(function (k) {
    if (!L.posten[k.id]) L.posten[k.id] = { an: false, menge: (k.kalkulation === 'leistungswert' ? flaecheObj : ''), freq: 'e1' };
  });

  var infoTeile = [];
  if (objektGroesseText(o)) infoTeile.push(objektGroesseText(o));
  var zst0 = (o.felder && o.felder.zustand) || '';
  if (zst0) infoTeile.push(ZUSTAND[zst0] || zst0);
  var h = '<div class="karte eng"><b>' + E(o.name || begriff('objekt', 'Objekt')) + '</b><br><span class="klein">' +
    E(infoTeile.join(' · ')) + '</span></div>';

  S.katalog.forEach(function (k) {
    var p = L.posten[k.id];
    var eL = einheitenLabel(k.einheit);
    h += '<div class="pos" data-k="' + E(k.id) + '">' +
      '<label><input type="checkbox" class="an"' + (p.an ? ' checked' : '') + '> ' + E(k.name) +
      (k.kategorie ? ' <span class="klein">· ' + E(k.kategorie) + '</span>' : '') + '</label>';
    if (k.kalkulation === 'leistungswert') {
      h += '<div class="reihe" style="margin-top:10px">' +
        '<div class="feld" style="margin:0"><label>Fläche m²</label><input class="fl" type="number" inputmode="decimal" min="0" step="0.1" value="' + E(p.menge) + '"></div>' +
        '<div class="feld" style="margin:0"><label>Frequenz</label><select class="fr">' +
        Object.keys(FREQ).map(function (x) { return '<option value="' + x + '"' + (p.freq === x ? ' selected' : '') + '>' + FREQ[x].text + '</option>'; }).join('') +
        '</select></div></div>' +
        '<p class="klein" style="margin-top:6px">Leistungswert: ' + E(k.leistungswert) + ' m² pro Stunde</p>';
    } else if (k.kalkulation === 'festpreis') {
      h += '<div class="feld" style="margin:10px 0 0"><label>Menge (' + E(eL) + ')</label><input class="fl" type="number" inputmode="decimal" min="0" step="0.1" value="' + E(p.menge) + '"></div>' +
        '<p class="klein" style="margin-top:6px">' + euroZahl(k.preis) + ' € je ' + E(eL) + '</p>';
    } else if (k.kalkulation === 'stunden') {
      h += '<div class="feld" style="margin:10px 0 0"><label>Stunden</label><input class="fl" type="number" inputmode="decimal" min="0" step="0.1" value="' + E(p.menge) + '"></div>';
    } else if (k.kalkulation === 'material') {
      h += '<div class="feld" style="margin:10px 0 0"><label>Einkauf (€)</label><input class="fl" type="number" inputmode="decimal" min="0" step="0.01" value="' + E(p.menge) + '"></div>' +
        '<p class="klein" style="margin-top:6px">Aufschlag ' + E(k.aufschlagProzent) + ' %</p>';
    }
    h += '<div class="s" id="z_' + E(k.id) + '" style="margin-top:8px"></div></div>';
  });

  if (S.zuschlaege && S.zuschlaege.length) {
    h += '<div class="karte"><h3>Zuschläge</h3>';
    S.zuschlaege.forEach(function (z) {
      h += '<label style="display:flex;align-items:center;gap:8px;text-transform:none;font-size:15px;font-weight:600;color:var(--ink);letter-spacing:0;margin-bottom:8px">' +
        '<input type="checkbox" class="zu" data-z="' + E(z.id) + '" style="width:22px;height:22px"' + (L.zus[z.id] ? ' checked' : '') + '> ' +
        E(z.label) + ' <span class="klein">(' + (z.art === 'prozent' ? (zahlSchlank(z.wert) + ' % ' + (z.basis === 'lohn' ? 'auf Lohn' : 'auf Summe')) :
          z.art === 'betrag' ? euro(z.wert) : (euroZahl(z.wert) + ' € je ' + E(z.einheit || ''))) + ')</span></label>';
      if (z.art === 'betrag_pro_einheit') {
        h += '<div class="feld" style="margin:0 0 8px"><label>Menge (' + E(z.einheit || '') + ')</label>' +
          '<input class="zm" data-z="' + E(z.id) + '" type="number" inputmode="decimal" min="0" step="0.1" value="' + E((L.zus[z.id] && L.zus[z.id].menge) || '') + '"></div>';
      }
    });
    h += '</div>';
  }

  h += '<div class="karte"><div class="summe gross"><span>Summe netto</span><span id="netto">–</span></div>' +
    '<p class="klein" id="margezeile" style="margin-top:6px"></p></div>';
  h += '<button class="knopf gruen" id="weiter">' + (alsRechnung ? 'Weiter → Rechnung' : 'Weiter → Angebot') + '</button>';
  h += '<button class="knopf hell" id="freipos">＋ Freie Position</button>';
  h += '<button class="knopf hell" id="textpos">＋ Textzeile</button>';
  h += '<div id="freiposbox"></div>';

  document.getElementById('app').innerHTML = h;
  var FREI = [];

  function sammeln() {
    var pos = [], netto = 0, lohn = 0, hatE1 = false, hatMon = false;
    S.katalog.forEach(function (k) {
      var p = L.posten[k.id];
      if (!p.an) return;
      var x = katalogPosition(k, o, p);
      if (!x) return;
      if (k.kalkulation === 'leistungswert') { if (p.freq === 'e1') hatE1 = true; else hatMon = true; }
      pos.push(x); netto += x.preis; lohn += x.lohnanteil || 0;
    });
    var zpos = [];
    (S.zuschlaege || []).forEach(function (z) {
      var zs = L.zus[z.id];
      if (!zs) return;
      var b = zuschlagBetrag(z, netto, lohn, zs.menge);
      if (!(b > 0)) return;
      var zt = z.label + (z.art === 'prozent' ? (' ' + zahlSchlank(z.wert) + ' %') :
        (z.art === 'betrag_pro_einheit' ? (' ' + zahlSchlank(zs.menge) + ' ' + (z.einheit || '') + ' x ' + euroZahl(z.wert) + ' €') : ''));
      zpos.push({ typ: 'zuschlag', text: zt, menge: 1, einheit: 'pauschal', einzelpreis: b, preis: b, kalkulation: '', katalogId: '', lohnanteil: 0 });
    });
    return { pos: pos, zpos: zpos, netto: netto, lohn: lohn, hatE1: hatE1, hatMon: hatMon };
  }

  function rechnen() {
    var s = sammeln();
    var gesamt = s.netto;
    s.zpos.forEach(function (z) { gesamt += z.preis; });
    S.katalog.forEach(function (k) {
      var p = L.posten[k.id];
      var box = document.getElementById('z_' + k.id);
      if (!box) return;
      if (!p.an) { box.textContent = ''; return; }
      var x = katalogPosition(k, o, p);
      if (!x) { box.textContent = 'Bitte Menge/Fläche eingeben.'; return; }
      box.innerHTML = '<b>' + euro(x.preis) + '</b>' +
        (x.kalkulation === 'leistungswert' ? ' · ' + zahlDE(x.menge, 1) + ' Std.' + (p.freq !== 'e1' ? ' pro Monat' : '') : '') +
        (x.lohnanteil > 0 ? ' · Lohnanteil ' + euro(x.lohnanteil) : '');
    });
    document.getElementById('netto').textContent = euro(Math.round(gesamt * 100) / 100);
    document.getElementById('margezeile').textContent = gesamt > 0
      ? ('Lohnanteil gesamt: ' + euro(Math.round(s.lohn * 100) / 100)) : 'Leistung anklicken, dann rechnet die App.';
  }

  document.querySelectorAll('.pos[data-k]').forEach(function (box) {
    var k = box.getAttribute('data-k');
    var p = L.posten[k];
    box.querySelector('.an').onchange = function (e) { p.an = e.target.checked; rechnen(); };
    var fl = box.querySelector('.fl'); if (fl) fl.oninput = function (e) { p.menge = e.target.value; rechnen(); };
    var fr = box.querySelector('.fr'); if (fr) fr.onchange = function (e) { p.freq = e.target.value; rechnen(); };
  });
  document.querySelectorAll('.zu').forEach(function (c) {
    c.onchange = function () {
      var id = c.getAttribute('data-z');
      if (c.checked) { if (!L.zus[id]) L.zus[id] = { menge: '' }; } else delete L.zus[id];
      rechnen();
    };
  });
  document.querySelectorAll('.zm').forEach(function (i) {
    i.oninput = function () { var id = i.getAttribute('data-z'); if (L.zus[id]) L.zus[id].menge = i.value; rechnen(); };
  });

  rechnen();

  function freiZeigen() {
    var box = document.getElementById('freiposbox');
    if (!box) return;
    if (!L.frei || !L.frei.length) { box.innerHTML = ''; return; }
    box.innerHTML = L.frei.map(function (f, i) {
      if (f.typ === 'text') {
        return '<div class="karte"><div class="feld"><label>Textzeile (nur Text)</label><input data-fr_t="' + i + '" value="' + E(f.text || '') + '"></div>' +
          '<button class="knopf rot klein" data-fr="' + i + '">Löschen</button></div>';
      }
      return '<div class="karte"><div class="feld"><label>Bezeichnung</label><input data-fr_t="' + i + '" value="' + E(f.text || '') + '"></div>' +
        '<div class="reihe"><div class="feld"><label>Menge</label><input data-fr_m="' + i + '" type="number" inputmode="decimal" step="0.1" value="' + E(f.menge || '') + '"></div>' +
        '<div class="feld"><label>Einheit</label><input data-fr_e="' + i + '" value="' + E(f.einheit || '') + '"></div>' +
        '<div class="feld"><label>Einzelpreis €</label><input data-fr_p="' + i + '" type="number" inputmode="decimal" step="0.01" value="' + E(f.einzelpreis || '') + '"></div></div>' +
        '<button class="knopf rot klein" data-fr="' + i + '">Löschen</button></div>';
    }).join('');
    box.querySelectorAll('[data-fr_t]').forEach(function (el) { el.oninput = function () { L.frei[Number(el.getAttribute('data-fr_t'))].text = el.value; }; });
    box.querySelectorAll('[data-fr_m]').forEach(function (el) { el.oninput = function () { L.frei[Number(el.getAttribute('data-fr_m'))].menge = el.value; }; });
    box.querySelectorAll('[data-fr_e]').forEach(function (el) { el.oninput = function () { L.frei[Number(el.getAttribute('data-fr_e'))].einheit = el.value; }; });
    box.querySelectorAll('[data-fr_p]').forEach(function (el) { el.oninput = function () { L.frei[Number(el.getAttribute('data-fr_p'))].einzelpreis = el.value; }; });
    box.querySelectorAll('[data-fr]').forEach(function (b) { b.onclick = function () { L.frei.splice(Number(b.getAttribute('data-fr')), 1); freiZeigen(); }; });
  }
  if (!L.frei) L.frei = [];
  document.getElementById('freipos').onclick = function () { L.frei.push({ typ: 'frei', text: '', menge: '', einheit: 'Std.', einzelpreis: '' }); freiZeigen(); };
  document.getElementById('textpos').onclick = function () { L.frei.push({ typ: 'text', text: '' }); freiZeigen(); };
  freiZeigen();

  document.getElementById('weiter').onclick = function () {
    if (!(satzZahl() > 0)) { alert('Bitte zuerst den Verrechnungssatz in den Einstellungen eintragen – er ist 0.'); return; }
    var s = sammeln();
    var positionen = s.pos.concat(s.zpos);
    (L.frei || []).forEach(function (f) {
      if (f.typ === 'text') {
        if (String(f.text || '').trim()) positionen.push({ typ: 'text', text: String(f.text).trim(), menge: 0, einheit: '', einzelpreis: 0, preis: 0, lohnanteil: 0, kalkulation: '', katalogId: '' });
        return;
      }
      var m = Number(f.menge) || 0, ep = Number(String(f.einzelpreis || '').replace(',', '.')) || 0;
      if (!String(f.text || '').trim() && !(m > 0)) return;
      positionen.push({ typ: 'frei', text: String(f.text || '').trim() || 'Freie Position', menge: m,
        einheit: String(f.einheit || '').trim() || 'Stk.', einzelpreis: ep,
        preis: Math.round(m * ep * 100) / 100, lohnanteil: 0, kalkulation: '', katalogId: '' });
    });
    if (!positionen.length) { alert('Bitte mindestens eine Leistung wählen.'); return; }
    var summePos = 0;
    positionen.forEach(function (p) { if (p.typ !== 'text') summePos += Number(p.preis) || 0; });
    if (Math.abs(summePos) < 0.005 && !confirm((alsRechnung ? 'Die Rechnung' : 'Das Angebot') +
        ' hat 0,00 € (nur Text oder Preis 0). Trotzdem anlegen?')) return;
    if (s.hatE1 && s.hatMon && !confirm('Achtung: einmalige und monatliche Posten gemischt – die Summe enthält beides. Trotzdem weiter?')) return;
    var kd = o.kundeId ? findeKunde(o.kundeId) : null;
    if (!kd && !o.kunde && !confirm('Kein Auftraggeber (Kunde) am Objekt eingetragen – es wird der Objektname verwendet. Trotzdem weiter?')) return;
    positionen.forEach(function (p) { p.id = uid(); });
    var zVorher = JSON.stringify(S.zaehler);
    var kdDaten = kd ? { name: kd.name, strasse: kd.strasse, plz: kd.plz, ort: kd.ort, typ: kd.typ, ustid: kd.ustid || '', leitweg: kd.leitweg || '' }
                     : { name: o.kunde || o.name, strasse: o.strasse, plz: o.plz, ort: o.ort, typ: 'gewerblich', ustid: '', leitweg: '' };
    if (alsRechnung) {
      var r = {
        id: uid(), nummer: neueNummer('rechnung'), datum: isoHeute(), leistungsdatum: isoHeute(),
        faelligAm: plusTage(isoHeute(), S.zahlungsziel || 14),
        angebotId: '', objektId: o.id, art: 'normal',
        kunde: kdDaten,
        positionen: positionen,
        rabatt: { prozent: 0, text: '' },
        kalk: { lohn: Number(S.satz.lohn) || 0, neben: Number(S.satz.neben) || 0 },
        firma: JSON.parse(JSON.stringify(S.firma)),
        zahlungsziel: S.zahlungsziel,
        par35a: !!(kd && kd.typ === 'privat'),
        reverse13b: false,
        agb: { an: !!(S.agb && S.agb.an), text: (S.agb && S.agb.text) || '' }
      };
      S.rechnungen.unshift(r);
      if (!speichern()) { S.rechnungen.shift(); S.zaehler = JSON.parse(zVorher); return; }
      L = null;
      location.hash = '#/rechnung/' + r.id;
      return;
    }
    var a = {
      id: uid(), nummer: neueNummer('angebot'), datum: isoHeute(),
      gueltigBis: plusTage(isoHeute(), S.gueltig || 30),
      objektId: o.id,
      kunde: kdDaten,
      positionen: positionen,
      rabatt: { prozent: 0, text: '' },
      kalk: { lohn: Number(S.satz.lohn) || 0, neben: Number(S.satz.neben) || 0 },
      firma: JSON.parse(JSON.stringify(S.firma)),
      zahlungsziel: S.zahlungsziel,
      par35a: !!(kd && kd.typ === 'privat'),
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
    if (p.typ === 'text') {
      return '<div class="pos"><div class="k"><span class="n">' + (i + 1) + '. ' + E(p.text || '') + '</span></div></div>';
    }
    var menge = (p.menge != null && p.menge !== 0) ? p.menge : (Number(p.stunden) || 0);
    var ep = (p.einzelpreis != null) ? p.einzelpreis : (Number(p.satz) || 0);
    var einh = p.einheit || 'Std.';
    return '<div class="pos"><div class="k"><span class="n">' + (i + 1) + '. ' + (p.optional ? '<b>[Option]</b> ' : '') + E(p.text || positionText(p)) +
      '</span><span class="p">' + euro(p.preis) + '</span></div>' +
      '<div class="s">' + zahlDE(menge, 2) + ' ' + E(einh) + ' × ' + euroZahl(ep) + ' €</div></div>';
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

function summenHtml(pos, rabatt, klein, par35a, dreizehnb) {
  var rp = Number(rabatt && rabatt.prozent) || 0;
  var k = klein === undefined ? !!S.firma.kleinunternehmer : !!klein;
  var su = summeRechnen(pos, k || !!dreizehnb, rp);
  var h = '<div class="karte"><div class="summe"><span>Zwischensumme netto</span><span>' + euro(su.netto) + '</span></div>';
  if (rp > 0) h += '<div class="summe"><span>Rabatt ' + zahlSchlank(rp) + ' %' + (rabatt && rabatt.text ? ' · ' + E(rabatt.text) : '') + '</span><span>− ' + euro(su.rabatt) + '</span></div>';
  if (!k && !dreizehnb) h += '<div class="summe"><span>Umsatzsteuer 19 %</span><span>' + euro(su.mwst) + '</span></div>';
  if (dreizehnb) h += '<div class="summe"><span>Steuerschuld des Leistungsempfängers (§ 13b UStG)</span><span>0,00 €</span></div>';
  if (k && !dreizehnb) h += '<div class="summe"><span>Kleinunternehmer (§ 19 UStG) – keine Umsatzsteuer</span><span>0,00 €</span></div>';
  var hatOpt = (pos || []).some(function (p) { return p.optional; });
  h += '<div class="summe gross"><span>' + (hatOpt ? 'Mit Optionen' : 'Gesamtbetrag') + '</span><span>' + euro(su.brutto) + '</span></div>';
  if (hatOpt) {
    var suO = summeRechnen((pos || []).filter(function (p) { return !p.optional; }), k || !!dreizehnb, rp);
    h += '<div class="summe"><span>Ohne Optionen</span><span>' + euro(suO.brutto) + '</span></div>';
  }
  if (par35a) {
    var l35 = 0;
    (pos || []).forEach(function (p) { l35 += Number(p.lohnanteil) || 0; });
    if (l35 > 0) h += '<div class="summe"><span>davon Lohnanteil (§ 35a EStG)</span><span>' + euro(l35) + '</span></div>';
  }
  h += '</div>';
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
    if (sb) sb.innerHTML = summenHtml(a.positionen, a.rabatt, (a.firma || S.firma).kleinunternehmer, a.par35a, a.reverse13b);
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
    '<div class="feld"><label>USt-ID</label><input id="kb_ustid" value="' + E(k.ustid || '') + '"></div>' +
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
      ort: document.getElementById('kb_ort').value.trim(),
      typ: (d.kunde && d.kunde.typ) || 'gewerblich',
      ustid: (document.getElementById('kb_ustid') ? document.getElementById('kb_ustid').value.trim() : ((d.kunde && d.kunde.ustid) || ''))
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

  var hatRechnung = S.rechnungen.filter(function (x) { return x.angebotId === a.id && !x.storniert && x.art !== 'abschlag'; })[0];
  var abs = abschlaegeFuer(a.id);
  var abNetto = 0; abs.forEach(function (rr) { abNetto += rechnungNetto(rr); });
  var anNetto = angebotNetto(a);
  var restNetto = Math.round((anNetto - abNetto) * 100) / 100;
  var h = firmaAktuellHtml(a);
  h += '<div class="karte eng"><b>' + E(a.nummer) + '</b> · ' + datumDE(a.datum) +
    (a.gueltigBis ? '<br><span class="klein">' + E(a.kunde && a.kunde.name || '') + ' · gültig bis ' + datumDE(a.gueltigBis) + '</span>'
                  : '<br><span class="klein">' + E(a.kunde && a.kunde.name || '') + '</span>') + '</div>';
  h += positionsHtml(a.positionen);
  if (!a.festgeschrieben) h += '<label style="display:flex;align-items:center;gap:8px;font-size:14px;margin:0 0 10px"><input type="checkbox" id="p35" style="width:22px;height:22px"' + (a.par35a ? ' checked' : '') + '> § 35a Lohnanteil ausweisen</label>';
  if (!a.festgeschrieben) h += '<label style="display:flex;align-items:center;gap:8px;font-size:14px;margin:0 0 10px"><input type="checkbox" id="p13b" style="width:22px;height:22px"' + (a.reverse13b ? ' checked' : '') + '> § 13b – Steuerschuld des Leistungsempfängers</label>';
  h += '<div id="summenbox">' + summenHtml(a.positionen, a.rabatt, (a.firma || S.firma).kleinunternehmer, a.par35a, a.reverse13b) + '</div>';
  h += '<div id="margebox">' + margeHtml(a.positionen, a.rabatt && a.rabatt.prozent, a.kalk) + '</div>';
  if (a.unterschrift) {
    h += '<div class="karte"><h3>Unterschrift Auftraggeber</h3><img src="' + E(a.unterschrift.bild) + '" style="width:100%;background:#fff;border:1px solid #ddd;border-radius:6px"><p class="klein">' + E(a.unterschrift.name) + ' · ' + datumDE(a.unterschrift.datum) + '</p></div>';
  } else if (!a.festgeschrieben) {
    if (SIGOFFEN[a.id]) h += unterschriftHtml('sig', 'Unterschrift Auftraggeber (Annahme)');
    else h += '<button class="knopf hell" id="sig_auf">✍️ Kunde unterschreibt (Annahme)</button>' +
      '<button class="knopf hell" id="sig_ab">Angebot abgelehnt</button>';
  }
  if (hatRechnung) {
    h += '<div class="warn">Zu diesem Angebot gibt es die Rechnung <b>' + E(hatRechnung.nummer) + '</b>' +
      (hatRechnung.storniert ? ' (storniert)' : '') +
      '. Rabatt und Kunde lassen sich hier nicht mehr ändern – sonst weichen Angebot und Rechnung voneinander ab.</div>';
  } else if (a.festgeschrieben) {
    h += '<div class="warn"><b>Unterschrieben</b>' + (a.status === 'angenommen' ? ' – angenommen am ' + datumDE(a.statusDatum || '') : '') +
      '. Der Beleg ist gesperrt (Prüfsumme ' + E(a.festgeschrieben) + ').</div>';
  } else {
    var stor = S.rechnungen.filter(function (x) { return x.angebotId === a.id && x.storniert; })[0];
    if (stor) h += '<div class="warn">Zu diesem Angebot gibt es die stornierte Rechnung <b>' + E(stor.nummer) +
      '</b>. Rabatt und Kunde sind wieder änderbar – eine neue Rechnung ist möglich.</div>';
    h += rabattHtml(a);
    h += kundeBearbeitenHtml(a);
  }
  h += '<div class="karte"><h3>Abschläge</h3>';
  if (abs.length) {
    h += abs.map(function (rr) {
      return '<a class="zeile" href="#/rechnung/' + E(rr.id) + '"><div><div class="l">' + E(rr.nummer) + '</div><div class="s">' +
        datumDE(rr.datum) + '</div></div><div class="r">' + euro(rechnungNetto(rr)) + '</div></a>';
    }).join('');
    h += '<p class="klein">Angebot netto ' + euro(anNetto) + ' · Abschläge ' + euro(Math.round(abNetto * 100) / 100) + ' · Rest ' + euro(restNetto) + '</p>';
  } else {
    h += '<p class="klein">Noch kein Abschlag. Angebot netto ' + euro(anNetto) + '.</p>';
  }
  if (!hatRechnung) {
    h += '<div class="feld"><label>Abschlag netto €</label><input id="ab_betrag" type="number" inputmode="decimal" step="0.01" min="0" value="' +
      E(abs.length ? restNetto : Math.round(anNetto * 0.4 * 100) / 100) + '"></div>' +
      '<button class="knopf hell" id="ab_neu">＋ Abschlagsrechnung erstellen</button>';
  }
  h += '</div>';
  if (!a.festgeschrieben) {
    var hatPos = a.positionen.some(function (p) { return p.typ !== 'text'; });
    if (hatPos) {
      h += '<div class="karte"><h3>Optionale Positionen</h3><p class="klein">Angehakt = Option (zählt nur mit, wenn der Kunde sie wählt). Beim Rechnung-Erstellen werden Optionen nicht übernommen.</p>';
      a.positionen.forEach(function (p, i) {
        if (p.typ === 'text') return;
        h += '<label style="display:flex;gap:8px;align-items:center;font-size:15px;margin:4px 0"><input type="checkbox" data-opt="' + i + '" style="width:22px;height:22px"' + (p.optional ? ' checked' : '') + '> ' + E(String(p.text || '').slice(0, 60)) + '</label>';
      });
      h += '</div>';
    }
  }
  h += '<button class="knopf hell" id="kopie">📋 Angebot kopieren</button>';
  h += '<button class="knopf gruen" id="pdf">📤 PDF teilen (WhatsApp, E-Mail …)</button>';
  h += '<button class="knopf hell" id="pdf2">PDF speichern</button>';
  h += '<button class="knopf" id="rechnung">🧾 ' + (abs.length ? 'Schlussrechnung daraus machen' : 'Rechnung daraus machen') + '</button>';
  h += '<button class="knopf hell" id="alsSerie">🔁 Als Serie anlegen</button>';
  h += '<button class="knopf rot" id="weg">Angebot löschen</button>';
  document.getElementById('app').innerHTML = h;
  if (!hatRechnung) { rabattBinden(a); kundeBinden(a); }
  firmaAktuellBinden(a);
  document.querySelectorAll('[data-opt]').forEach(function (b) {
    b.onchange = function () {
      var i0 = Number(b.getAttribute('data-opt'));
      a.positionen[i0].optional = b.checked;
      if (!speichern()) { b.checked = !b.checked; return; }
      route();
    };
  });
  var kop = document.getElementById('kopie');
  if (kop) kop.onclick = function () {
    var zV = JSON.stringify(S.zaehler);
    var k0 = JSON.parse(JSON.stringify(a));
    k0.id = uid(); k0.nummer = neueNummer('angebot'); k0.datum = isoHeute();
    k0.gueltigBis = plusTage(isoHeute(), S.gueltig || 30);
    delete k0.unterschrift; delete k0.festgeschrieben; delete k0.status; delete k0.statusDatum;
    k0.positionen.forEach(function (p) { p.id = uid(); });
    S.angebote.unshift(k0);
    if (!speichern()) { S.angebote.shift(); S.zaehler = JSON.parse(zV); return; }
    location.hash = '#/angebot/' + k0.id;
  };
  var sauf = document.getElementById('sig_auf');
  if (sauf) sauf.onclick = function () { SIGOFFEN[a.id] = true; route(); };
  var sab = document.getElementById('sig_ab');
  if (sab) sab.onclick = function () {
    if (!confirm('Angebot als abgelehnt markieren?')) return;
    a.status = 'abgelehnt'; a.statusDatum = isoHeute();
    if (!speichern()) return;
    route();
  };
  if (SIGOFFEN[a.id] && !a.festgeschrieben) unterschriftBinden('sig', function (u) {
    a.unterschrift = u; a.status = 'angenommen'; a.statusDatum = isoHeute();
    a.festgeschrieben = belegHash(a);
    SIGOFFEN[a.id] = false;
    if (!speichern()) return;
    route();
  });
  var p35 = document.getElementById('p35');
  if (p35) p35.onchange = function () {
    var alt = a.par35a; a.par35a = p35.checked;
    if (!speichern()) { a.par35a = alt; p35.checked = !!alt; return; }
    route();
  };
  var p13b = document.getElementById('p13b');
  if (p13b) p13b.onchange = function () {
    var alt13 = a.reverse13b; a.reverse13b = p13b.checked;
    if (!speichern()) { a.reverse13b = alt13; p13b.checked = !!alt13; return; }
    route();
  };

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
  document.getElementById('alsSerie').onclick = function () { location.hash = '#/serie/neu/' + a.id; };
  var abn = document.getElementById('ab_neu');
  if (abn) abn.onclick = function () {
    var b0 = Number(String(document.getElementById('ab_betrag').value).replace(',', '.')) || 0;
    if (!(b0 > 0)) { alert('Bitte einen Betrag größer 0 eingeben.'); return; }
    if (b0 > restNetto + 0.01 && !confirm('Der Abschlag (' + euro(b0) + ') ist größer als der Rest (' + euro(restNetto) + '). Trotzdem?')) return;
    var zV = JSON.stringify(S.zaehler);
    var ra = abschlagRechnung(a, Math.round(b0 * 100) / 100);
    S.rechnungen.unshift(ra);
    if (!speichern()) { S.rechnungen.shift(); S.zaehler = JSON.parse(zV); return; }
    location.hash = '#/rechnung/' + ra.id;
  };
  document.getElementById('rechnung').onclick = function () {
    var absR = abschlaegeFuer(a.id);
    var istSchluss = absR.length > 0;
    var schon = S.rechnungen.filter(function (x) { return x.angebotId === a.id && !x.storniert && x.art !== 'abschlag'; })[0];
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
      art: istSchluss ? 'schluss' : 'normal',
      kunde: JSON.parse(JSON.stringify(a.kunde || {})),
      positionen: JSON.parse(JSON.stringify(a.positionen || [])).filter(function (p) { return !p.optional; }),
      rabatt: a.rabatt ? { prozent: a.rabatt.prozent || 0, text: a.rabatt.text || '' } : { prozent: 0, text: '' },
      kalk: a.kalk ? { lohn: Number(a.kalk.lohn) || 0, neben: Number(a.kalk.neben) || 0 }
                   : { lohn: Number(S.satz.lohn) || 0, neben: Number(S.satz.neben) || 0 },
      firma: JSON.parse(JSON.stringify(S.firma)),
      zahlungsziel: a.zahlungsziel || S.zahlungsziel,
      par35a: !!a.par35a,
      reverse13b: !!a.reverse13b,
      agb: a.agb ? { an: !!a.agb.an, text: a.agb.text || '' }
                 : { an: !!(S.agb && S.agb.an), text: (S.agb && S.agb.text) || '' }
    };
    if (istSchluss) {
      var abN = 0; absR.forEach(function (rr) { abN += rechnungNetto(rr); });
      abN = Math.round(abN * 100) / 100;
      var absTxt = absR.map(function (rr) { return rr.nummer + ' vom ' + datumDE(rr.datum); }).join('; ');
      if (abN > 0) r.positionen.push({ id: uid(), typ: 'abzug', text: 'Abzüglich Abschlagsrechnungen (' + absTxt + ')', menge: 1, einheit: 'pauschal', einzelpreis: -abN, preis: -abN, kalkulation: '', katalogId: '', lohnanteil: 0 });
    }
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
    if (d.reverse13b && !(d.kunde && d.kunde.ustid)) fehlt.push('USt-ID des Kunden (§ 13b)');
  }
  if (!fehlt.length) return '';
  return '<div class="warn"><b>Für die Rechnung fehlt noch:</b> ' + fehlt.join(', ') +
    '. <a href="#/einstellungen">In den Einstellungen eintragen →</a></div>';
}

function viewRechnung(id) {
  leisteSetzen('rechnungen');
  var r = findeRechnung(id);
  if (!r) { location.hash = '#/rechnungen'; return; }
  kopfSetzen((r.art === 'abschlag' ? 'Abschlag ' : r.art === 'schluss' ? 'Schlussrechnung ' : 'Rechnung ') + r.nummer, r.kunde && r.kunde.name || '');

  var h = firmaAktuellHtml(r);
  if (!r.storniert) h += pflichtWarnung(r, r.firma || S.firma);
  if (r.storniert) h += '<div class="warn"><b>Storniert</b> am ' + datumDE(r.storniert) +
    (r.stornoNummer ? ' (Stornonummer ' + E(r.stornoNummer) + ')' : '') +
    '. Die Rechnung bleibt zur Aufbewahrung stehen.</div>';
  h += '<div class="karte eng"><b>' + E(r.nummer) + '</b> · ' + datumDE(r.datum) +
    '<br><span class="klein">' + E(r.kunde && r.kunde.name || '') + ' · zahlbar bis ' + datumDE(r.faelligAm) + '</span></div>';
  h += positionsHtml(r.positionen);
  if (!r.storniert) h += '<label style="display:flex;align-items:center;gap:8px;font-size:14px;margin:0 0 10px"><input type="checkbox" id="r35" style="width:22px;height:22px"' + (r.par35a ? ' checked' : '') + '> § 35a Lohnanteil ausweisen</label>';
  if (!r.storniert) h += '<label style="display:flex;align-items:center;gap:8px;font-size:14px;margin:0 0 10px"><input type="checkbox" id="r13b" style="width:22px;height:22px"' + (r.reverse13b ? ' checked' : '') + '> § 13b – Steuerschuld des Leistungsempfängers</label>';
  h += '<div id="summenbox">' + summenHtml(r.positionen, r.rabatt, (r.firma || S.firma).kleinunternehmer, r.par35a, r.reverse13b) + '</div>';
  h += '<div id="margebox">' + margeHtml(r.positionen, r.rabatt && r.rabatt.prozent, r.kalk) + '</div>';
  if (!r.storniert) h += nachkalkHtml(r);
  if (!r.storniert) h += kundeBearbeitenHtml(r);
  if (!r.storniert) h += zahlungHtml(r);
  if (!r.storniert) h += mahnungHtml(r);
  h += '<button class="knopf gruen" id="pdf">📤 PDF teilen (WhatsApp, E-Mail …)</button>';
  h += '<button class="knopf hell" id="pdf2">PDF speichern</button>';
  if (!r.storniert) h += '<button class="knopf hell" id="xml">📄 E-Rechnung (XRechnung XML)</button>';
  if (r.storniert) h += '<button class="knopf hell" id="stornopdf">Stornobeleg (PDF)</button>';
  if (!r.storniert) h += '<button class="knopf rot" id="storno">Rechnung stornieren</button>';
  document.getElementById('app').innerHTML = h;
  firmaAktuellBinden(r);
  if (!r.storniert) kundeBinden(r);

  var r35 = document.getElementById('r35');
  if (r35) r35.onchange = function () {
    var alt35 = r.par35a; r.par35a = r35.checked;
    if (!speichern()) { r.par35a = alt35; r35.checked = !!alt35; return; }
    route();
  };
  var r13 = document.getElementById('r13b');
  if (r13) r13.onchange = function () {
    var alt13b = r.reverse13b; r.reverse13b = r13.checked;
    if (!speichern()) { r.reverse13b = alt13b; r13.checked = !!alt13b; return; }
    route();
  };
  var nks = document.getElementById('nk_save');
  if (nks) nks.onclick = function () {
    var a1 = document.getElementById('nk_std').value.trim();
    var a2 = document.getElementById('nk_mat').value.trim();
    if (a1 !== '' && !(Number(String(a1).replace(',', '.')) >= 0)) { alert('Ist-Stunden müssen eine Zahl sein.'); return; }
    if (a2 !== '' && !(Number(String(a2).replace(',', '.')) >= 0)) { alert('Ist-Material muss eine Zahl sein.'); return; }
    var altI = r.ist;
    r.ist = { stunden: a1, material: a2, notiz: (r.ist && r.ist.notiz) || '' };
    if (!speichern()) { r.ist = altI; return; }
    route();
  };
  var zadd = document.getElementById('z_add');
  if (zadd) zadd.onclick = function () {
    var b0 = Number(String(document.getElementById('z_betrag').value).replace(',', '.')) || 0;
    var d0 = document.getElementById('z_datum').value || isoHeute();
    if (!(b0 > 0)) { alert('Bitte einen Betrag größer 0 eingeben.'); return; }
    var z0 = { id: uid(), rechnungId: r.id, datum: d0, betrag: Math.round(b0 * 100) / 100, notiz: '' };
    S.zahlungen.push(z0);
    if (!speichern()) { S.zahlungen.pop(); return; }
    route();
  };
  document.querySelectorAll('[data-zw]').forEach(function (b2) {
    b2.onclick = function () {
      if (!confirm('Zahlung löschen?')) return;
      var alt = S.zahlungen;
      S.zahlungen = S.zahlungen.filter(function (x) { return x.id !== b2.getAttribute('data-zw'); });
      if (!speichern()) { S.zahlungen = alt; return; }
      route();
    };
  });
  var madd = document.getElementById('m_add');
  if (madd) madd.onclick = function () {
    var geb = Number(String(document.getElementById('m_geb').value).replace(',', '.')) || 0;
    var tage = Math.max(1, Math.round(Number(document.getElementById('m_tage').value) || 7));
    var ms0 = mahnungenFuer(r.id);
    var stufe0 = ms0.length ? Math.min(3, ms0[ms0.length - 1].stufe + 1) : 1;
    var m0 = { id: uid(), rechnungId: r.id, stufe: stufe0, datum: isoHeute(),
               frist: plusTage(isoHeute(), tage), gebuehr: Math.round(geb * 100) / 100, text: '' };
    S.mahnungen.push(m0);
    if (!speichern()) { S.mahnungen.pop(); return; }
    route();
  };
  document.querySelectorAll('[data-mpdf]').forEach(function (b3) {
    b3.onclick = function () {
      var mid = b3.getAttribute('data-mpdf');
      var mm = null;
      for (var i3 = 0; i3 < S.mahnungen.length; i3++) if (S.mahnungen[i3].id === mid) mm = S.mahnungen[i3];
      if (!mm) return;
      try { pdfKnopf(pdfMahnung(r, mm), 'Mahnung-' + r.nummer + '-Stufe' + mm.stufe + '.pdf'); }
      catch (e) { alert('PDF fehlgeschlagen: ' + (e && e.message || e)); }
    };
  });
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
  var xb = document.getElementById('xml');
  if (xb) xb.onclick = function () {
    try {
      var xml = xrechnungBauen(r);
      var xname = 'XRechnung-' + r.nummer + '.xml';
      archivAdd({ art: 'erzeugt', rechnungId: r.id, nummer: r.nummer, datum: r.datum, name: xname, xml: xml });
      xmlTeilen(xml, xname);
    } catch (e) { alert('E-Rechnung fehlgeschlagen: ' + (e && e.message || e)); }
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

// ============================================================ Intern (nur fuer uns)
// Die Karte "Zweig · Vorlagen-Set" sehen Kunden NICHT.
// Sichtbar nur, wenn ag-intern = 1: 5x schnell auf den Kopf (Logo/AG) tippen.
var INTERN_KEY = 'ag-intern';
function istIntern() { try { return localStorage.getItem(INTERN_KEY) === '1'; } catch (e) { return false; } }
function internSetzen(an) { try { localStorage.setItem(INTERN_KEY, an ? '1' : '0'); } catch (e) {} }
var _kopfTipp = { n: 0, t: 0 };
document.addEventListener('click', function (e) {
  var el = e.target;
  if (!el || !el.closest || !el.closest('#kopf')) return;
  var jetzt = Date.now();
  if (jetzt - _kopfTipp.t > 2500) _kopfTipp.n = 0;
  _kopfTipp.t = jetzt; _kopfTipp.n++;
  if (_kopfTipp.n < 5) return;
  _kopfTipp.n = 0;
  if (schmutzig) { alert('Erst speichern, dann umschalten.'); return; }
  internSetzen(!istIntern());
  route();
  alert(istIntern() ? 'Intern an: Vorlagen-Set ist sichtbar.' : 'Intern aus: Vorlagen-Set ist versteckt.');
}, true);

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

  if (istIntern()) h += '<div class="karte"><h3>Zweig · Vorlagen-Set <span class="klein">(intern)</span></h3>' +
    '<p class="klein">' + (S.set ? ('<b>' + E(S.set.name) + '</b> v' + E(S.set.version) + ' · ' + S.katalog.length + ' Leistungen, ' + S.einheiten.length + ' Einheiten, ' + S.zuschlaege.length + ' Zuschläge') : 'Noch kein Set geladen. Der Assistent richtet den Zweig ein.') + '</p>' +
    '<a class="knopf hell" href="#/assistent">Einrichtungs-Assistent</a>' +
    '<label class="knopf hell" for="e_zweig">Zweig-Datei einlesen</label>' +
    '<input type="file" id="e_zweig" accept="application/json,.json" style="display:none">' +
    (S.set ? '<button class="knopf hell" id="e_zweig_export">Zweig-Datei exportieren</button>' : '') +
    '<div id="e_zweig_vorschau"></div></div>';

  h += '<div class="karte"><h3>Sicherung</h3>' +
    '<p class="klein">Alles in einer Datei: Firmendaten, Objekte, Angebote, Rechnungen, Fotos. ' +
    'Zum Aufbewahren, Weitergeben oder für ein neues Handy.</p>' +
    '<p class="klein"><b>Hinweis:</b> Die Datei enthält auch Zugangsdaten (Schlüssel, Zeiten) und ' +
    'Kundenfotos im Klartext — nur an vertrauenswürdige Empfänger weitergeben.</p>' +
    '<div class="feld"><label style="text-transform:none;font-size:15px;color:var(--ink)"><input type="checkbox" id="e_ohnefotos" style="width:22px;height:22px;vertical-align:-4px"> ohne Fotos sichern</label></div>' +
    '<div class="feld"><label style="text-transform:none;font-size:15px;color:var(--ink)"><input type="checkbox" id="e_mitpw" style="width:22px;height:22px;vertical-align:-4px"> mit Passwort verschlüsseln</label></div>' +
    '<button class="knopf hell" id="e_sicherung">Sicherung erstellen</button>' +
    '<label class="knopf hell" for="e_einlesen">Sicherung einlesen</label>' +
    '<input type="file" id="e_einlesen" accept="application/json,.json" style="display:none">' +
    '<div id="e_vorschau"></div>' +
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
    var mp = document.getElementById('e_mitpw');
    sicherungErstellen(!!(of && of.checked)).then(function (text) {
      if (mp && mp.checked) {
        var pw = prompt('Passwort für die Sicherung (gut merken – ohne Passwort ist die Datei nicht mehr zu öffnen):');
        if (!pw) return false;
        if (pw.length < 6) { alert('Bitte mindestens 6 Zeichen.'); return false; }
        var pw2 = prompt('Passwort noch einmal:');
        if (pw2 !== pw) { alert('Die Passwörter stimmen nicht überein.'); return false; }
        return verschluesseln(text, pw).then(function (enc) { return sicherungTeilen(enc); });
      }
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
      var t = fr.result;
      if (istVerschluesselt(t)) {
        var pw = prompt('Passwort für die Sicherung:');
        if (!pw) return;
        entschluesseln(JSON.parse(t), pw).then(function (klar) {
          try { vorschauZeigen(sicherungVorschau(klar), klar); }
          catch (e) { alert('Fehler in der Sicherung: ' + (e && e.message || e)); }
        }, function () { alert('Passwort falsch oder Datei beschädigt.'); });
        return;
      }
      try { vorschauZeigen(sicherungVorschau(t), t); }
      catch (e) { alert('Fehler: ' + (e && e.message || e)); }
    };
    fr.readAsText(f);
    ev.target.value = '';
  };

  var ez = document.getElementById('e_zweig');
  if (ez) ez.onchange = function (ev) {
    var f = ev.target.files && ev.target.files[0]; if (!f) return;
    var fr = new FileReader();
    fr.onload = function () {
      var box = document.getElementById('e_zweig_vorschau');
      try {
        var p = zweigPruefen(JSON.parse(fr.result));
        if (!p.ok) { box.innerHTML = '<div class="fehler"><b>Die Zweig-Datei hat Fehler:</b><br>' + p.fehler.map(E).join('<br>') + '</div>'; return; }
        box.innerHTML = zweigVorschauHtml(p.set);
        document.getElementById('e_zweig_ok').onclick = function () {
          if (!confirm('Zweig "' + p.set.name + '" übernehmen? Das ersetzt das aktuelle Set.')) return;
          if (!zweigAnwenden(p.set)) { alert('Speichern fehlgeschlagen.'); return; }
          alert('Zweig übernommen.'); route();
        };
        document.getElementById('e_zweig_ab').onclick = function () { box.innerHTML = ''; };
      } catch (e) { box.innerHTML = '<div class="fehler">Die Datei ist kein gültiges JSON.</div>'; }
    };
    fr.readAsText(f); ev.target.value = '';
  };
  var ex = document.getElementById('e_zweig_export');
  if (ex) ex.onclick = function () {
    var s0 = zweigAktuell(); if (!s0) return;
    var blob = new Blob([JSON.stringify(s0, null, 2)], { type: 'application/json' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'zweig-' + s0.id + '-' + s0.version + '.json';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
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

// ============================================================ Einrichtungs-Assistent (v9 E2)
var AZ = { schritt: 1, s: null, fehler: [] };

function azFehlerHtml() {
  if (!AZ.fehler || !AZ.fehler.length) return '';
  return '<div class="fehler"><b>Bitte prüfen:</b><br>' + AZ.fehler.map(E).join('<br>') + '</div>';
}

function azOpts(list, sel) {
  return list.map(function (x) {
    var v = (typeof x === 'string') ? x : x.id, l = (typeof x === 'string') ? x : x.label;
    return '<option value="' + E(v) + '"' + (v === sel ? ' selected' : '') + '>' + E(l) + '</option>';
  }).join('');
}

function azLesen() {
  var root = document.getElementById('app');
  if (!root || !AZ.s) return;
  root.querySelectorAll('[data-az]').forEach(function (el) {
    var art = el.getAttribute('data-az'), i = Number(el.getAttribute('data-i')), f = el.getAttribute('data-f');
    var v = (el.type === 'checkbox') ? el.checked : el.value;
    if (art === 'kat' && AZ.s.katalog[i]) {
      if (f === 'wert') {
        var wf = kalkWertFeld(AZ.s.katalog[i]);
        if (wf) AZ.s.katalog[i][wf] = (v === '') ? null : Number(String(v).replace(',', '.'));
      } else AZ.s.katalog[i][f] = v;
    } else if (art === 'zus' && AZ.s.zuschlaege[i]) {
      if (f === 'wert') AZ.s.zuschlaege[i].wert = Number(String(v).replace(',', '.')) || 0;
      else AZ.s.zuschlaege[i][f] = v;
    } else if (art === 'fld' && AZ.s.objektfelder[i]) {
      if (f === 'optionen') AZ.s.objektfelder[i].optionen = String(v).split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      else if (f === 'pflicht') AZ.s.objektfelder[i].pflicht = !!v;
      else AZ.s.objektfelder[i][f] = v;
    } else if (art === 'txt' && AZ.s.textbausteine[i]) {
      AZ.s.textbausteine[i][f] = v;
    } else if (art === 'std') {
      AZ.s.standards[f] = Math.max(1, Math.round(Number(String(v).replace(',', '.')) || (f === 'zahlungsziel' ? 14 : 30)));
    } else if (art === 'beg') {
      AZ.s.begriffe[f] = v;
    }
  });
}

function viewAssistent() {
  leisteSetzen('');
  kopfSetzen('Assistent', 'Zweig einrichten · Schritt ' + AZ.schritt + ' von 6');
  var h = '';
  var app = document.getElementById('app');

  if (AZ.schritt === 1) {
    h += '<div class="karte"><h3>1 · Branche wählen</h3>' +
      '<p class="klein">Das Set legt fest: Einheiten, Leistungen (Katalog), Zuschläge, Objektfelder und Texte. Später jederzeit änderbar.</p>' +
      azFehlerHtml() +
      '<button class="knopf" data-zweig="reinigung">Gebäudereinigung</button>' +
      '<button class="knopf" data-zweig="maler">Maler &amp; Lackierer</button>' +
      '<button class="knopf" data-zweig="garten">Garten &amp; Landschaft</button>' +
      '<label class="knopf hell" for="az_datei">Eigene Zweig-Datei einlesen…</label>' +
      '<input type="file" id="az_datei" accept="application/json,.json" style="display:none">' +
      (S.set ? '<button class="knopf hell" id="az_aktuell">Mit dem jetzigen Set weiter (' + E(S.set.name) + ')</button>' : '') +
      '</div>';
  }

  if (AZ.schritt === 2) {
    h += '<div class="karte"><h3>2 · Katalog (Leistungen)</h3>' +
      '<p class="klein">Wert: bei leistungswert = m² pro Stunde · bei festpreis = € pro Einheit · bei material = Aufschlag in % · bei stunden keine Zahl nötig.</p>' +
      azFehlerHtml();
    AZ.s.katalog.forEach(function (k, i) {
      var wf = kalkWertFeld(k);
      h += '<div class="pos">' +
        '<div class="feld"><label>Name</label><input data-az="kat" data-i="' + i + '" data-f="name" value="' + E(k.name) + '"></div>' +
        '<div class="reihe">' +
          '<div class="feld"><label>Kategorie</label><input data-az="kat" data-i="' + i + '" data-f="kategorie" value="' + E(k.kategorie) + '"></div>' +
          '<div class="feld"><label>Einheit</label><select data-az="kat" data-i="' + i + '" data-f="einheit">' + azOpts(AZ.s.einheiten, k.einheit) + '</select></div>' +
        '</div>' +
        '<div class="reihe">' +
          '<div class="feld"><label>Rechenart</label><select data-az="kat" data-i="' + i + '" data-f="kalkulation">' + azOpts(SET_KALK, k.kalkulation) + '</select></div>' +
          (wf ? '<div class="feld"><label>' + (wf === 'leistungswert' ? 'm² pro Std.' : wf === 'preis' ? '€ pro Einheit' : 'Aufschlag %') + '</label>' +
            '<input data-az="kat" data-i="' + i + '" data-f="wert" type="number" inputmode="decimal" step="0.01" value="' + E(k[wf] == null ? '' : k[wf]) + '"></div>' : '') +
        '</div>' +
        '<button class="knopf rot klein" data-az="katweg" data-i="' + i + '">Leistung löschen</button></div>';
    });
    h += '<button class="knopf hell" id="az_katneu">＋ Leistung hinzufügen</button></div>';
  }

  if (AZ.schritt === 3) {
    h += '<div class="karte"><h3>3 · Standards, Begriffe, Objektfelder</h3>' + azFehlerHtml() +
      '<div class="reihe">' +
        '<div class="feld"><label>Zahlungsziel (Tage)</label><input data-az="std" data-f="zahlungsziel" type="number" value="' + E(AZ.s.standards.zahlungsziel) + '"></div>' +
        '<div class="feld"><label>Angebot gültig (Tage)</label><input data-az="std" data-f="gueltigkeitTage" type="number" value="' + E(AZ.s.standards.gueltigkeitTage) + '"></div>' +
      '</div>' +
      '<div class="reihe">' +
        '<div class="feld"><label>Wort für „Objekt“</label><input data-az="beg" data-f="objekt" value="' + E(AZ.s.begriffe.objekt) + '"></div>' +
        '<div class="feld"><label>Wort für „Kunde“</label><input data-az="beg" data-f="kunde" value="' + E(AZ.s.begriffe.kunde) + '"></div>' +
      '</div></div>' +
      '<div class="karte"><h3>Objektfelder</h3><p class="klein">Zusatzangaben am Objekt (z. B. Fläche, Zugang).</p>';
    AZ.s.objektfelder.forEach(function (o, i) {
      h += '<div class="pos"><div class="reihe">' +
        '<div class="feld"><label>Name</label><input data-az="fld" data-i="' + i + '" data-f="label" value="' + E(o.label) + '"></div>' +
        '<div class="feld"><label>Typ</label><select data-az="fld" data-i="' + i + '" data-f="typ">' + azOpts(SET_FELD_TYP, o.typ) + '</select></div>' +
        '</div>' +
        (o.typ === 'auswahl' ? '<div class="feld"><label>Optionen (mit Komma)</label><input data-az="fld" data-i="' + i + '" data-f="optionen" value="' + E((o.optionen || []).join(', ')) + '"></div>' : '') +
        '<button class="knopf rot klein" data-az="fldweg" data-i="' + i + '">Feld löschen</button></div>';
    });
    h += '<button class="knopf hell" id="az_fldneu">＋ Feld hinzufügen</button></div>';
  }

  if (AZ.schritt === 4) {
    h += '<div class="karte"><h3>4 · Zuschläge</h3>' + azFehlerHtml();
    AZ.s.zuschlaege.forEach(function (z, i) {
      h += '<div class="pos"><div class="feld"><label>Name</label><input data-az="zus" data-i="' + i + '" data-f="label" value="' + E(z.label) + '"></div>' +
        '<div class="reihe">' +
          '<div class="feld"><label>Art</label><select data-az="zus" data-i="' + i + '" data-f="art">' + azOpts(SET_ZUSCHLAG_ART, z.art) + '</select></div>' +
          '<div class="feld"><label>Wert</label><input data-az="zus" data-i="' + i + '" data-f="wert" type="number" inputmode="decimal" step="0.01" value="' + E(z.wert) + '"></div>' +
          '<div class="feld"><label>Basis</label><select data-az="zus" data-i="' + i + '" data-f="basis">' + azOpts(['lohn', 'position', 'auftrag'], z.basis) + '</select></div>' +
        '</div>' +
        '<button class="knopf rot klein" data-az="zusweg" data-i="' + i + '">Zuschlag löschen</button></div>';
    });
    h += '<button class="knopf hell" id="az_zusneu">＋ Zuschlag hinzufügen</button></div>';
  }

  if (AZ.schritt === 5) {
    h += '<div class="karte"><h3>5 · Texte</h3>' + azFehlerHtml();
    AZ.s.textbausteine.forEach(function (t, i) {
      h += '<div class="pos"><div class="feld"><label>Art</label><select data-az="txt" data-i="' + i + '" data-f="typ">' +
        azOpts(['angebot', 'rechnung', 'agb', 'mahnung'], t.typ) + '</select></div>' +
        '<div class="feld"><label>Text</label><textarea data-az="txt" data-i="' + i + '" data-f="text" rows="3">' + E(t.text) + '</textarea></div>' +
        '<button class="knopf rot klein" data-az="txtweg" data-i="' + i + '">Text löschen</button></div>';
    });
    h += '<button class="knopf hell" id="az_txtneu">＋ Text hinzufügen</button></div>';
  }

  if (AZ.schritt === 6) {
    function zl(n, w) { return '<div class="summe"><span>' + E(w) + '</span><b>' + n + '</b></div>'; }
    h += '<div class="karte"><h3>6 · Prüfen &amp; übernehmen</h3>' + azFehlerHtml() +
      '<p><b>' + E(AZ.s.name) + '</b> · v' + E(AZ.s.version) + ' · id: ' + E(AZ.s.id) + '</p>' +
      zl(AZ.s.katalog.length, 'Leistungen') + zl(AZ.s.einheiten.length, 'Einheiten') +
      zl(AZ.s.zuschlaege.length, 'Zuschläge') + zl(AZ.s.objektfelder.length, 'Objektfelder') +
      zl(AZ.s.textbausteine.length, 'Texte') +
      '<p class="klein">Beim Übernehmen wird das jetzige Set ersetzt (Katalog, Einheiten, Zuschläge, Objektfelder, Texte). ' +
      'Vorhandene Angebote und Rechnungen bleiben unverändert.</p>' +
      '<button class="knopf gruen" id="az_uebernehmen">Set übernehmen</button></div>';
  }

  if (AZ.schritt > 1) h += '<button class="knopf hell" id="az_zurueck">← Zurück</button>';
  if (AZ.schritt > 1 && AZ.schritt < 6) h += '<button class="knopf" id="az_weiter">Weiter →</button>';
  h += '<p class="klein" style="text-align:center"><a href="#/einstellungen">Abbrechen</a></p>';

  app.innerHTML = h;

  // --- Handler
  app.querySelectorAll('[data-zweig]').forEach(function (b) {
    b.onclick = function () {
      zweigHolen(b.getAttribute('data-zweig')).then(function (j) {
        var p = zweigPruefen(j);
        if (!p.ok) { AZ.fehler = p.fehler; route(); return; }
        AZ.s = p.set; AZ.fehler = []; AZ.schritt = 2; route();
      }).catch(function (e) { AZ.fehler = [String(e && e.message || e)]; route(); });
    };
  });
  var azd = document.getElementById('az_datei');
  if (azd) azd.onchange = function (ev) {
    var f = ev.target.files && ev.target.files[0]; if (!f) return;
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var p = zweigPruefen(JSON.parse(fr.result));
        if (!p.ok) { AZ.fehler = p.fehler; route(); return; }
        AZ.s = p.set; AZ.fehler = []; AZ.schritt = 2; route();
      } catch (e) { AZ.fehler = ['Die Datei ist kein gültiges JSON.']; route(); }
    };
    fr.readAsText(f); ev.target.value = '';
  };
  var azk = document.getElementById('az_aktuell');
  if (azk) azk.onclick = function () {
    var p = zweigPruefen(zweigAktuell() || {});
    if (!p.ok) { AZ.fehler = p.fehler; route(); return; }
    AZ.s = p.set; AZ.fehler = []; AZ.schritt = 2; route();
  };

  app.onchange = function (ev) {
    var t = ev.target;
    if (t && t.getAttribute && (t.getAttribute('data-f') === 'kalkulation' || t.getAttribute('data-f') === 'typ')) { azLesen(); route(); }
  };

  app.querySelectorAll('[data-az="katweg"]').forEach(function (b) {
    b.onclick = function () { azLesen(); AZ.s.katalog.splice(Number(b.getAttribute('data-i')), 1); AZ.fehler = []; route(); };
  });
  app.querySelectorAll('[data-az="fldweg"]').forEach(function (b) {
    b.onclick = function () { azLesen(); AZ.s.objektfelder.splice(Number(b.getAttribute('data-i')), 1); AZ.fehler = []; route(); };
  });
  app.querySelectorAll('[data-az="zusweg"]').forEach(function (b) {
    b.onclick = function () { azLesen(); AZ.s.zuschlaege.splice(Number(b.getAttribute('data-i')), 1); AZ.fehler = []; route(); };
  });
  app.querySelectorAll('[data-az="txtweg"]').forEach(function (b) {
    b.onclick = function () { azLesen(); AZ.s.textbausteine.splice(Number(b.getAttribute('data-i')), 1); AZ.fehler = []; route(); };
  });

  var kn = document.getElementById('az_katneu');
  if (kn) kn.onclick = function () {
    azLesen();
    AZ.s.katalog.push({ id: 'neu' + Date.now().toString(36), kategorie: '', name: 'Neue Leistung',
      einheit: AZ.s.einheiten[0] ? AZ.s.einheiten[0].id : 'stk', kalkulation: 'festpreis', preis: 0,
      leistungswert: null, aufschlagProzent: null, intervall: '' });
    AZ.fehler = []; route();
  };
  var fn = document.getElementById('az_fldneu');
  if (fn) fn.onclick = function () {
    azLesen();
    AZ.s.objektfelder.push({ id: 'feld' + Date.now().toString(36), label: 'Neues Feld', typ: 'text', einheit: '', optionen: [], pflicht: false, imPdf: true });
    AZ.fehler = []; route();
  };
  var zn = document.getElementById('az_zusneu');
  if (zn) zn.onclick = function () {
    azLesen();
    AZ.s.zuschlaege.push({ id: 'zus' + Date.now().toString(36), label: 'Neuer Zuschlag', art: 'prozent', wert: 0, basis: 'auftrag', einheit: '', wenn: 'manuell' });
    AZ.fehler = []; route();
  };
  var tn = document.getElementById('az_txtneu');
  if (tn) tn.onclick = function () {
    azLesen();
    AZ.s.textbausteine.push({ id: 'txt' + Date.now().toString(36), typ: 'angebot', text: '' });
    AZ.fehler = []; route();
  };

  var zw = document.getElementById('az_zurueck');
  if (zw) zw.onclick = function () { azLesen(); AZ.fehler = []; AZ.schritt--; route(); };
  var we = document.getElementById('az_weiter');
  if (we) we.onclick = function () {
    azLesen();
    var p = zweigPruefen(AZ.s);
    if (!p.ok) { AZ.fehler = p.fehler; route(); return; }
    AZ.s = p.set; AZ.fehler = []; AZ.schritt++; route();
  };
  var ue = document.getElementById('az_uebernehmen');
  if (ue) ue.onclick = function () {
    var p = zweigPruefen(AZ.s);
    if (!p.ok) { AZ.fehler = p.fehler; route(); return; }
    if (!zweigAnwenden(p.set)) { alert('Speichern fehlgeschlagen.'); return; }
    AZ.schritt = 1; AZ.s = null; AZ.fehler = [];
    alert('Set übernommen: ' + p.set.name);
    location.hash = '#/einstellungen';
  };
}

// ============================================================ Serienrechnung (v9 E5)
var PERIODE = { monatlich: 'monatlich', quartalsweise: 'quartalsweise', jaehrlich: 'jährlich' };

function findeSerie(id) {
  for (var i = 0; i < S.serien.length; i++) if (S.serien[i].id === id) return S.serien[i];
  return null;
}

function plusMonate(iso, n, ankerTag) {
  var p = String(iso || '').split('-');
  var j = Number(p[0]), m = Number(p[1]) - 1, t = Number(p[2]);
  if (!j || m < 0 || !t) return iso;
  if (ankerTag) t = ankerTag;
  var d = new Date(j, m + n, 1);
  var letzter = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  if (t > letzter) t = letzter;
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + t).slice(-2);
}

function periodeMonate(p) { return p === 'quartalsweise' ? 3 : p === 'jaehrlich' ? 12 : 1; }

function serieNaechste(s) {
  var anker = Number(String(s.start || '').split('-')[2]) || 0;
  return plusMonate(s.naechste || s.start || isoHeute(), periodeMonate(s.periode), anker);
}

function serieFaellig(s, heute) {
  if (!s.aktiv) return false;
  var h = heute || isoHeute();
  if (!s.naechste || s.naechste > h) return false;
  if (s.ende && s.naechste > s.ende) return false;
  return true;
}

function serieRechnungBauen(s) {
  var k = s.kundeId ? findeKunde(s.kundeId) : null;
  var o = s.objektId ? findeObjekt(s.objektId) : null;
  var ziel = s.naechste || isoHeute();
  var zielTage = (k && Number(k.zahlungsziel)) ? Number(k.zahlungsziel) : (S.zahlungsziel || 14);
  var r = {
    id: uid(), nummer: neueNummer('rechnung'), datum: isoHeute(),
    leistungsdatum: ziel, faelligAm: plusTage(isoHeute(), zielTage),
    angebotId: '', serieId: s.id, objektId: s.objektId || '', art: 'normal',
    kunde: k ? { name: k.name, strasse: k.strasse, plz: k.plz, ort: k.ort, typ: k.typ, ustid: k.ustid || '', leitweg: k.leitweg || '' }
             : { name: (o && o.kunde) || (o && o.name) || '', strasse: (o && o.strasse) || '', plz: (o && o.plz) || '', ort: (o && o.ort) || '', typ: 'gewerblich', ustid: '', leitweg: '' },
    positionen: JSON.parse(JSON.stringify(s.positionen)),
    rabatt: s.rabatt ? { prozent: Number(s.rabatt.prozent) || 0, text: s.rabatt.text || '' } : { prozent: 0, text: '' },
    kalk: { lohn: Number(S.satz.lohn) || 0, neben: Number(S.satz.neben) || 0 },
    firma: JSON.parse(JSON.stringify(S.firma)),
    zahlungsziel: zielTage,
    par35a: !!(k && k.typ === 'privat'),
    reverse13b: !!s.reverse13b,
    agb: { an: !!(S.agb && S.agb.an), text: (S.agb && S.agb.text) || '' }
  };
  r.positionen.forEach(function (p) { p.id = uid(); });
  return r;
}

function viewSerien() {
  leisteSetzen('rechnungen');
  kopfSetzen('Serienrechnungen', S.serien.length + ' Serien');
  var heute = isoHeute();
  var faellig = S.serien.filter(function (s) { return serieFaellig(s, heute); });
  var h = '';

  if (faellig.length) {
    var summe = 0;
    faellig.forEach(function (s) { summe += summeRechnen(s.positionen, S.firma.kleinunternehmer || s.reverse13b, s.rabatt && s.rabatt.prozent).brutto; });
    h += '<div class="karte" style="border-color:var(--blau)"><h3>Fällig</h3>' +
      '<p>' + faellig.length + ' Serie(n) fällig · zusammen ' + euro(Math.round(summe * 100) / 100) + '</p>' +
      '<button class="knopf gruen" id="serienlauf">Alle fälligen Rechnungen erzeugen</button></div>';
  } else {
    h += '<p class="klein">Zurzeit ist keine Serie fällig.</p>';
  }

  h += S.serien.map(function (s) {
    var k = s.kundeId ? findeKunde(s.kundeId) : null;
    var o = s.objektId ? findeObjekt(s.objektId) : null;
    var su = summeRechnen(s.positionen, S.firma.kleinunternehmer || s.reverse13b, s.rabatt && s.rabatt.prozent);
    return '<a class="zeile" href="#/serie/' + E(s.id) + '">' +
      '<div><div class="l">' + E(s.name || 'Serie') + '</div><div class="s">' +
      E([k && k.name, o && o.name].filter(Boolean).join(' · ')) + ' · ' + E(PERIODE[s.periode] || s.periode) +
      ' · nächste: ' + datumDE(s.naechste) + (s.aktiv ? '' : ' · pausiert') + '</div></div>' +
      '<div class="r">' + euro(su.brutto) + '</div></a>';
  }).join('');

  if (!S.serien.length) {
    h += '<p class="klein">Noch keine Serie. Eine Serie entsteht aus einem Angebot: Angebot öffnen → „Als Serie anlegen".</p>';
  }

  document.getElementById('app').innerHTML = h;

  var sl = document.getElementById('serienlauf');
  if (sl) sl.onclick = function () {
    if (!confirm(faellig.length + ' Rechnung(en) erzeugen?')) return;
    var erzeugt = [];
    faellig.forEach(function (s) {
      var k0 = 0;
      while (serieFaellig(s, heute) && k0 < 24) {
        var r = serieRechnungBauen(s);
        S.rechnungen.unshift(r);
        s.letzteRechnung = isoHeute();
        s.naechste = serieNaechste(s);
        erzeugt.push(r);
        k0++;
      }
    });
    var offenRest = faellig.filter(function (s) { return serieFaellig(s, heute); }).length;
    if (!speichern()) { location.reload(); return; }
    alert(erzeugt.length + ' Rechnung(en) erzeugt: ' + erzeugt.map(function (r) { return r.nummer; }).join(', ') +
      (offenRest ? ('\n\nNoch offen: ' + offenRest + ' Serie(n). Pro Serie werden je Lauf hoechstens 24 Rechnungen erzeugt – bitte noch einmal antippen.') : ''));
    route();
  };
}

function viewSerieForm(id, angebotId) {
  leisteSetzen('rechnungen');
  var orig = id ? findeSerie(id) : null;
  if (id && !orig) { location.hash = '#/serien'; return; }
  var neu = !orig;
  var s;
  if (neu) {
    var a = angebotId ? findeAngebot(angebotId) : null;
    if (!a) { location.hash = '#/serien'; return; }
    var oo = a.objektId ? findeObjekt(a.objektId) : null;
    var kk = (oo && oo.kundeId) ? findeKunde(oo.kundeId) : null;
    s = { id: uid(), name: [kk && kk.name, oo && oo.name].filter(Boolean).join(' – ') || ('Serie zu ' + a.nummer),
          kundeId: kk ? kk.id : '', objektId: a.objektId || '',
          positionen: JSON.parse(JSON.stringify(a.positionen)),
          periode: 'monatlich', start: isoHeute(), ende: '', naechste: isoHeute(),
          aktiv: true, letzteRechnung: '', notiz: '',
          rabatt: a.rabatt ? JSON.parse(JSON.stringify(a.rabatt)) : { prozent: 0, text: '' },
          reverse13b: !!a.reverse13b };
  } else {
    s = JSON.parse(JSON.stringify(orig));
  }
  kopfSetzen(neu ? 'Neue Serie' : 'Serie', s.name || '');

  var h = '<div class="karte">' +
    '<div class="feld"><label>Name der Serie</label><input id="s_name" value="' + E(s.name) + '"></div>' +
    '<div class="feld"><label>Periode</label><select id="s_per">' +
      ['monatlich', 'quartalsweise', 'jaehrlich'].map(function (p) { return '<option value="' + p + '"' + (s.periode === p ? ' selected' : '') + '>' + PERIODE[p] + '</option>'; }).join('') +
    '</select></div>' +
    '<div class="reihe"><div class="feld"><label>Erste Rechnung am</label><input id="s_start" type="date" value="' + E(s.start) + '"></div>' +
    '<div class="feld"><label>Ende (leer = unbefristet)</label><input id="s_ende" type="date" value="' + E(s.ende) + '"></div></div>' +
    '<div class="feld"><label>Notiz</label><textarea id="s_notiz">' + E(s.notiz) + '</textarea></div>' +
    '<div class="feld"><label style="text-transform:none;font-size:15px;color:var(--ink)"><input type="checkbox" id="s_aktiv" style="width:22px;height:22px;vertical-align:-4px"' + (s.aktiv ? ' checked' : '') + '> Serie aktiv</label></div>' +
    '</div>';

  h += '<div class="karte"><h3>Positionen</h3>' + positionsHtml(s.positionen) +
    '<div class="summe gross"><span>Summe netto</span><span>' + euro(summeRechnen(s.positionen, true, s.rabatt && s.rabatt.prozent).nachRabatt) + '</span></div></div>';

  h += '<button class="knopf gruen" id="s_speichern">Speichern</button>';
  if (!neu) {
    h += '<button class="knopf" id="s_jetzt">Rechnung jetzt erzeugen</button>';
    h += '<button class="knopf rot" id="s_weg">Serie löschen</button>';
  }
  document.getElementById('app').innerHTML = h;

  document.getElementById('s_speichern').onclick = function () {
    var d = {
      name: document.getElementById('s_name').value.trim(),
      periode: document.getElementById('s_per').value,
      start: document.getElementById('s_start').value,
      ende: document.getElementById('s_ende').value,
      notiz: document.getElementById('s_notiz').value.trim(),
      aktiv: document.getElementById('s_aktiv').checked
    };
    if (!d.name) { alert('Bitte einen Namen eingeben.'); return; }
    if (!d.start) { alert('Bitte ein Startdatum angeben.'); return; }
    if (d.ende && d.ende < d.start) { alert('Das Ende liegt vor dem Start.'); return; }
    if (neu) {
      Object.keys(d).forEach(function (k) { s[k] = d[k]; });
      s.naechste = d.start;
      S.serien.unshift(s);
    } else {
      Object.keys(d).forEach(function (k) { orig[k] = d[k]; });
    }
    if (!speichern()) { if (neu) S.serien = S.serien.filter(function (x) { return x.id !== s.id; }); return; }
    location.hash = '#/serien';
  };

  var jz = document.getElementById('s_jetzt');
  if (jz) jz.onclick = function () {
    if (!confirm('Rechnung für ' + datumDE(orig.naechste) + ' erzeugen?')) return;
    var r = serieRechnungBauen(orig);
    S.rechnungen.unshift(r);
    orig.letzteRechnung = isoHeute();
    orig.naechste = serieNaechste(orig);
    if (!speichern()) { location.reload(); return; }
    location.hash = '#/rechnung/' + r.id;
  };

  var w = document.getElementById('s_weg');
  if (w) w.onclick = function () {
    if (!confirm('Serie „' + (orig.name || '') + '“ wirklich löschen? Erzeugte Rechnungen bleiben.')) return;
    var vs = S.serien;
    S.serien = S.serien.filter(function (x) { return x.id !== orig.id; });
    if (!speichern()) { S.serien = vs; return; }
    location.hash = '#/serien';
  };
}

// ============================================================ Abschläge (v9 E8)
function abschlaegeFuer(angebotId) {
  return S.rechnungen.filter(function (r) { return r.angebotId === angebotId && r.art === 'abschlag' && !r.storniert; });
}
function angebotNetto(a) { return summeRechnen(a.positionen, true, a.rabatt && a.rabatt.prozent).nachRabatt; }
function rechnungNetto(r) { return summeRechnen(r.positionen, true, r.rabatt && r.rabatt.prozent).nachRabatt; }

function abschlagRechnung(a, betrag) {
  var zielTage = a.zahlungsziel || S.zahlungsziel || 14;
  return {
    id: uid(), nummer: neueNummer('rechnung'), datum: isoHeute(),
    leistungsdatum: isoHeute(), faelligAm: plusTage(isoHeute(), zielTage),
    angebotId: a.id, objektId: a.objektId || '', art: 'abschlag',
    kunde: JSON.parse(JSON.stringify(a.kunde || {})),
    positionen: [{ id: uid(), typ: 'abschlag', text: 'Abschlagsrechnung auf Angebot ' + a.nummer, menge: 1, einheit: 'pauschal',
                   einzelpreis: betrag, preis: betrag, kalkulation: '', katalogId: '', lohnanteil: 0 }],
    rabatt: { prozent: 0, text: '' },
    kalk: { lohn: Number(S.satz.lohn) || 0, neben: Number(S.satz.neben) || 0 },
    firma: JSON.parse(JSON.stringify(S.firma)),
    zahlungsziel: zielTage, par35a: false, reverse13b: !!a.reverse13b,
    agb: a.agb ? { an: !!a.agb.an, text: a.agb.text || '' } : { an: !!(S.agb && S.agb.an), text: (S.agb && S.agb.text) || '' }
  };
}

// ============================================================ Zahlungen & Mahnung (v9 E6)
function zahlungenFuer(rid) {
  return S.zahlungen.filter(function (z) { return z.rechnungId === rid; });
}
function mahnungenFuer(rid) {
  return S.mahnungen.filter(function (m) { return m.rechnungId === rid; });
}
function rechnungBrutto(r) {
  return summeRechnen(r.positionen, (r.firma || S.firma).kleinunternehmer || r.reverse13b, r.rabatt && r.rabatt.prozent).brutto;
}
function rechnungStatus(r) {
  if (r.storniert) return { text: 'storniert', klasse: 'mute', offen: 0, bezahlt: 0, summe: 0 };
  var summe = rechnungBrutto(r);
  var bez = 0;
  zahlungenFuer(r.id).forEach(function (z) { bez += Number(z.betrag) || 0; });
  bez = Math.round(bez * 100) / 100;
  var offen = Math.round((summe - bez) * 100) / 100;
  var heute = isoHeute();
  var ueber = !!(r.faelligAm && r.faelligAm < heute && offen > 0.01);
  var tage = 0;
  if (ueber) tage = Math.round((new Date(heute + 'T12:00:00') - new Date(r.faelligAm + 'T12:00:00')) / 86400000);
  if (offen <= 0.01) return { text: 'bezahlt', klasse: 'gruen', offen: 0, bezahlt: bez, summe: summe, tage: 0 };
  if (bez > 0) return { text: 'teilbezahlt', klasse: '', offen: offen, bezahlt: bez, summe: summe, ueberfaellig: ueber, tage: tage };
  return { text: 'offen', klasse: 'rot', offen: offen, bezahlt: 0, summe: summe, ueberfaellig: ueber, tage: tage };
}
function offenePosten() {
  return S.rechnungen.filter(function (r) { return !r.storniert && rechnungStatus(r).offen > 0.01; })
    .sort(function (a, b) { return String(a.faelligAm || '').localeCompare(String(b.faelligAm || '')); });
}

function viewOffen() {
  leisteSetzen('rechnungen');
  kopfSetzen('Offene Posten', S.rechnungen.length + ' Rechnungen');
  var op = offenePosten();
  var summe = 0, ueberSumme = 0, ueberN = 0;
  op.forEach(function (r) { var st = rechnungStatus(r); summe += st.offen; if (st.ueberfaellig) { ueberSumme += st.offen; ueberN++; } });
  var h = '<div class="karte"><div class="summe gross"><span>Offen gesamt</span><span>' + euro(Math.round(summe * 100) / 100) + '</span></div>' +
    (ueberN ? '<div class="summe"><span>davon überfällig (' + ueberN + ')</span><span class="rot">' + euro(Math.round(ueberSumme * 100) / 100) + '</span></div>' : '') +
    '</div>';
  if (!op.length) h += '<p class="klein">Nichts offen – alle Rechnungen sind bezahlt.</p>';
  h += op.map(function (r) {
    var st = rechnungStatus(r);
    return '<a class="zeile" href="#/rechnung/' + E(r.id) + '">' +
      '<div><div class="l">' + E(r.nummer) + ' · ' + E(r.kunde && r.kunde.name || '') + '</div>' +
      '<div class="s">fällig ' + datumDE(r.faelligAm) + (st.ueberfaellig ? ' · ' + st.tage + ' Tage überfällig' : '') +
      (st.bezahlt > 0 ? ' · ' + euro(st.bezahlt) + ' bezahlt' : '') + '</div></div>' +
      '<div class="r">' + euro(st.offen) + '</div></a>';
  }).join('');
  document.getElementById('app').innerHTML = h;
}

function zahlungHtml(r) {
  var st = rechnungStatus(r);
  var zs = zahlungenFuer(r.id);
  var h = '<div class="karte"><h3>Zahlung</h3>' +
    '<p><b class="' + st.klasse + '">' + st.text + '</b>' + (st.offen > 0.01 ? ' · offen ' + euro(st.offen) : '') + '</p>';
  if (zs.length) {
    h += zs.map(function (z) {
      return '<div class="summe"><span>' + datumDE(z.datum) + (z.notiz ? ' · ' + E(z.notiz) : '') + '</span>' +
        '<b>' + euro(z.betrag) + '</b> <button class="knopf rot klein" data-zw="' + E(z.id) + '" style="width:auto;padding:4px 8px;margin:0 0 0 6px">×</button></div>';
    }).join('');
  }
  if (!r.storniert && st.offen > 0.01) {
    h += '<div class="reihe" style="margin-top:10px">' +
      '<div class="feld" style="margin:0"><label>Betrag €</label><input id="z_betrag" type="number" inputmode="decimal" step="0.01" value="' + E(st.offen) + '"></div>' +
      '<div class="feld" style="margin:0"><label>Datum</label><input id="z_datum" type="date" value="' + isoHeute() + '"></div></div>' +
      '<button class="knopf gruen" id="z_add">Zahlung erfassen</button>';
  }
  h += '</div>';
  return h;
}

function mahnungHtml(r) {
  var st = rechnungStatus(r);
  var ms = mahnungenFuer(r.id);
  var naechste = ms.length ? Math.min(3, ms[ms.length - 1].stufe + 1) : 1;
  var h = '<div class="karte"><h3>Mahnung</h3>';
  if (ms.length) {
    h += ms.map(function (m) {
      return '<div class="summe"><span>Stufe ' + m.stufe + ' · ' + datumDE(m.datum) + (m.gebuehr > 0 ? ' · Gebühr ' + euro(m.gebuehr) : '') + '</span>' +
        '<button class="knopf hell klein" style="width:auto;padding:4px 10px;margin:0" data-mpdf="' + E(m.id) + '">PDF</button></div>';
    }).join('');
  }
  if (st.offen > 0.01 && naechste <= 3) {
    h += '<div class="reihe" style="margin-top:10px"><div class="feld" style="margin:0"><label>Mahngebühr €</label>' +
      '<input id="m_geb" type="number" inputmode="decimal" step="0.01" value="' + (naechste === 1 ? '0' : naechste === 2 ? '5' : '10') + '"></div>' +
      '<div class="feld" style="margin:0"><label>Frist (Tage)</label><input id="m_tage" type="number" inputmode="numeric" value="7"></div></div>' +
      '<button class="knopf" id="m_add">Mahnung Stufe ' + naechste + ' erstellen</button>';
  } else if (st.offen > 0.01) {
    h += '<p class="klein">Stufe 3 erreicht.</p>';
  } else if (!r.storniert) {
    h += '<p class="klein">Keine Mahnung nötig.</p>';
  }
  h += '</div>';
  return h;
}

function pdfMahnung(r, m) {
  var doc = new PdfDoc();
  var F = r.firma || S.firma;
  var st = rechnungStatus(r);
  var grau = [0.42, 0.44, 0.46];
  doc.neueSeite();
  doc.text(20, 22, kurz(F.name, 60), { size: 11, fett: true });
  var kopf = [F.strasse, (F.plz + ' ' + F.ort).trim(), F.tel ? 'Tel. ' + F.tel : '', F.email].filter(Boolean);
  for (var i = 0; i < kopf.length; i++) doc.text(20, 27.5 + i * 4.4, kurz(kopf[i], 46), { size: 8.5, farbe: grau });

  doc.text(190, 30, 'MAHNUNG', { size: 21, fett: true, align: 'right' });
  doc.text(190, 38, 'Stufe ' + m.stufe, { size: 11, fett: true, align: 'right' });
  doc.text(190, 43.5, 'Datum: ' + datumDE(m.datum), { size: 9.5, align: 'right' });

  var k = r.kunde || {};
  var y2 = 74;
  doc.text(20, y2, kurz(k.name || '', 60), { size: 10.5, fett: true }); y2 += 5;
  if (k.strasse) { doc.text(20, y2, kurz(k.strasse, 55), { size: 10.5 }); y2 += 5; }
  var ort = ((k.plz || '') + ' ' + (k.ort || '')).trim();
  if (ort) doc.text(20, y2, kurz(ort, 55), { size: 10.5 });

  var y = 98;
  doc.text(20, y, 'Sehr geehrte Damen und Herren,', { size: 10 }); y += 8;
  var zeilen = [
    'für die Rechnung Nr. ' + r.nummer + ' vom ' + datumDE(r.datum) + ' (fällig am ' + datumDE(r.faelligAm) + ')',
    'haben wir bis heute keinen vollständigen Zahlungseingang festgestellt.',
    '',
    'Rechnungsbetrag: ' + euroZahl(st.summe) + ' €',
    (st.bezahlt > 0 ? 'Bereits erhalten: ' + euroZahl(st.bezahlt) + ' €' : ''),
    'Offener Betrag: ' + euroZahl(st.offen) + ' €',
    (m.gebuehr > 0 ? 'Mahngebühr: ' + euroZahl(m.gebuehr) + ' €' : ''),
    (m.gebuehr > 0 ? 'Gesamt zu zahlen: ' + euroZahl(st.offen + m.gebuehr) + ' €' : ''),
    '',
    'Bitte überweisen Sie den Betrag bis zum ' + datumDE(m.frist) + '.',
    '',
    'Sollte sich Ihre Zahlung mit diesem Schreiben überschnitten haben, betrachten Sie es bitte als gegenstandslos.'
  ];
  for (var j = 0; j < zeilen.length; j++) {
    if (!zeilen[j]) { y += 4; continue; }
    var zl = pdfUmbruch(zeilen[j], 80, 10, false);
    for (var q = 0; q < zl.length; q++) { doc.text(20, y, zl[q], { size: 10 }); y += 5; }
  }
  y += 8;
  doc.text(20, y, 'Mit freundlichen Grüßen', { size: 10 }); y += 5;
  doc.text(20, y, kurz(F.name, 60), { size: 10 });
  if (F.iban) doc.text(20, 260, 'IBAN: ' + F.iban, { size: 8.5, farbe: grau });
  return doc.daten();
}

// ============================================================ E-Rechnung XRechnung (v9 E9)
function xmlEsc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
function xmlZahl(n) { return (Math.round((Number(n) || 0) * 100) / 100).toFixed(2); }
function xmlEinheit(e) {
  var m = { 'Std.': 'HUR', 'm²': 'MTK', 'Stk.': 'C62', 'pauschal': 'C62', 'km': 'KMT', 'lfm': 'MTR', 'Monat': 'MON', 'm³': 'MTQ' };
  return m[String(e || '').trim()] || 'C62';
}

function xrechnungBauen(r) {
  var F = r.firma || S.firma;
  var k = r.kunde || {};
  var klein = !!F.kleinunternehmer;
  var dreizehnb = !!r.reverse13b;
  var su = summeRechnen(r.positionen, klein || dreizehnb, r.rabatt && r.rabatt.prozent);
  var cat = klein ? 'E' : (dreizehnb ? 'AE' : 'S');
  var pct = (klein || dreizehnb) ? '0' : '19';

  var x = '<?xml version="1.0" encoding="UTF-8"?>\n';
  x += '<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">\n';
  x += '  <cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0</cbc:CustomizationID>\n';
  x += '  <cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID>\n';
  x += '  <cbc:ID>' + xmlEsc(r.nummer) + '</cbc:ID>\n';
  x += '  <cbc:IssueDate>' + xmlEsc(r.datum) + '</cbc:IssueDate>\n';
  if (r.faelligAm) x += '  <cbc:DueDate>' + xmlEsc(r.faelligAm) + '</cbc:DueDate>\n';
  x += '  <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>\n';
  x += '  <cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>\n';
  if (k.leitweg) x += '  <cbc:BuyerReference>' + xmlEsc(k.leitweg) + '</cbc:BuyerReference>\n';

  x += '  <cac:AccountingSupplierParty>\n    <cac:Party>\n';
  x += '      <cac:PartyName><cbc:Name>' + xmlEsc(F.name) + '</cbc:Name></cac:PartyName>\n';
  x += '      <cac:PostalAddress>\n';
  x += '        <cbc:StreetName>' + xmlEsc(F.strasse) + '</cbc:StreetName>\n';
  x += '        <cbc:CityName>' + xmlEsc(F.ort) + '</cbc:CityName>\n';
  x += '        <cbc:PostalZone>' + xmlEsc(F.plz) + '</cbc:PostalZone>\n';
  x += '        <cac:Country><cbc:IdentificationCode>DE</cbc:IdentificationCode></cac:Country>\n';
  x += '      </cac:PostalAddress>\n';
  if (F.ustid) x += '      <cac:PartyTaxScheme>\n        <cbc:CompanyID>' + xmlEsc(F.ustid) + '</cbc:CompanyID>\n        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>\n      </cac:PartyTaxScheme>\n';
  x += '      <cac:PartyLegalEntity>\n        <cbc:RegistrationName>' + xmlEsc(F.name) + '</cbc:RegistrationName>\n';
  if (F.steuernummer) x += '        <cbc:CompanyID>' + xmlEsc(F.steuernummer) + '</cbc:CompanyID>\n';
  x += '      </cac:PartyLegalEntity>\n';
  x += '      <cac:Contact>\n';
  x += '        <cbc:Name>' + xmlEsc(F.name) + '</cbc:Name>\n';
  if (F.tel) x += '        <cbc:Telephone>' + xmlEsc(F.tel) + '</cbc:Telephone>\n';
  if (F.email) x += '        <cbc:ElectronicMail>' + xmlEsc(F.email) + '</cbc:ElectronicMail>\n';
  x += '      </cac:Contact>\n';
  x += '    </cac:Party>\n  </cac:AccountingSupplierParty>\n';

  x += '  <cac:AccountingCustomerParty>\n    <cac:Party>\n';
  x += '      <cac:PartyName><cbc:Name>' + xmlEsc(k.name) + '</cbc:Name></cac:PartyName>\n';
  x += '      <cac:PostalAddress>\n';
  x += '        <cbc:StreetName>' + xmlEsc(k.strasse) + '</cbc:StreetName>\n';
  x += '        <cbc:CityName>' + xmlEsc(k.ort) + '</cbc:CityName>\n';
  x += '        <cbc:PostalZone>' + xmlEsc(k.plz) + '</cbc:PostalZone>\n';
  x += '        <cac:Country><cbc:IdentificationCode>DE</cbc:IdentificationCode></cac:Country>\n';
  x += '      </cac:PostalAddress>\n';
  if (k.ustid) x += '      <cac:PartyTaxScheme>\n        <cbc:CompanyID>' + xmlEsc(k.ustid) + '</cbc:CompanyID>\n        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>\n      </cac:PartyTaxScheme>\n';
  x += '      <cac:PartyLegalEntity>\n        <cbc:RegistrationName>' + xmlEsc(k.name) + '</cbc:RegistrationName>\n      </cac:PartyLegalEntity>\n    </cac:Party>\n  </cac:AccountingCustomerParty>\n';

  if (F.iban) x += '  <cac:PaymentMeans>\n    <cbc:PaymentMeansCode>58</cbc:PaymentMeansCode>\n    <cbc:PaymentID>' + xmlEsc(r.nummer) + '</cbc:PaymentID>\n    <cac:PayeeFinancialAccount>\n      <cbc:ID>' + xmlEsc(String(F.iban).replace(/\s+/g, '')) + '</cbc:ID>\n    </cac:PayeeFinancialAccount>\n  </cac:PaymentMeans>\n';

  x += '  <cac:TaxTotal>\n';
  x += '    <cbc:TaxAmount currencyID="EUR">' + xmlZahl(su.mwst) + '</cbc:TaxAmount>\n';
  x += '    <cac:TaxSubtotal>\n';
  x += '      <cbc:TaxableAmount currencyID="EUR">' + xmlZahl(su.nachRabatt) + '</cbc:TaxableAmount>\n';
  x += '      <cbc:TaxAmount currencyID="EUR">' + xmlZahl(su.mwst) + '</cbc:TaxAmount>\n';
  x += '      <cac:TaxCategory>\n';
  x += '        <cbc:ID>' + cat + '</cbc:ID>\n';
  x += '        <cbc:Percent>' + pct + '</cbc:Percent>\n';
  if (klein) x += '        <cbc:TaxExemptionReason>Kleinunternehmer nach § 19 UStG</cbc:TaxExemptionReason>\n';
  if (dreizehnb) x += '        <cbc:TaxExemptionReason>Steuerschuldnerschaft des Leistungsempfängers nach § 13b UStG</cbc:TaxExemptionReason>\n';
  x += '        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>\n';
  x += '      </cac:TaxCategory>\n    </cac:TaxSubtotal>\n  </cac:TaxTotal>\n';

  if (su.rabatt > 0) {
    x += '  <cac:AllowanceCharge>\n';
    x += '    <cbc:ChargeIndicator>false</cbc:ChargeIndicator>\n';
    x += '    <cbc:AllowanceChargeReason>' + xmlEsc('Rabatt' + (r.rabatt && r.rabatt.text ? ' ' + r.rabatt.text : '')) + '</cbc:AllowanceChargeReason>\n';
    x += '    <cbc:Amount currencyID="EUR">' + xmlZahl(su.rabatt) + '</cbc:Amount>\n';
    x += '    <cac:TaxCategory>\n      <cbc:ID>' + cat + '</cbc:ID>\n      <cbc:Percent>' + pct + '</cbc:Percent>\n      <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>\n    </cac:TaxCategory>\n';
    x += '  </cac:AllowanceCharge>\n';
  }

  x += '  <cac:LegalMonetaryTotal>\n';
  x += '    <cbc:LineExtensionAmount currencyID="EUR">' + xmlZahl(su.netto) + '</cbc:LineExtensionAmount>\n';
  x += '    <cbc:TaxExclusiveAmount currencyID="EUR">' + xmlZahl(su.nachRabatt) + '</cbc:TaxExclusiveAmount>\n';
  x += '    <cbc:TaxInclusiveAmount currencyID="EUR">' + xmlZahl(su.brutto) + '</cbc:TaxInclusiveAmount>\n';
  if (su.rabatt > 0) x += '    <cbc:AllowanceTotalAmount currencyID="EUR">' + xmlZahl(su.rabatt) + '</cbc:AllowanceTotalAmount>\n';
  x += '    <cbc:PayableAmount currencyID="EUR">' + xmlZahl(su.brutto) + '</cbc:PayableAmount>\n';
  x += '  </cac:LegalMonetaryTotal>\n';

  var nr = 0;
  (r.positionen || []).forEach(function (p) {
    if (p.typ === 'text') return;
    nr++;
    var menge = (p.menge != null && p.menge !== 0) ? p.menge : (Number(p.stunden) || 0);
    var ep = (p.einzelpreis != null) ? p.einzelpreis : (Number(p.satz) || 0);
    var preis = Number(p.preis) || 0;
    if (ep < 0) { menge = -menge; ep = -ep; }
    x += '  <cac:InvoiceLine>\n';
    x += '    <cbc:ID>' + nr + '</cbc:ID>\n';
    x += '    <cbc:InvoicedQuantity unitCode="' + xmlEinheit(p.einheit || 'Std.') + '">' + xmlZahl(menge) + '</cbc:InvoicedQuantity>\n';
    x += '    <cbc:LineExtensionAmount currencyID="EUR">' + xmlZahl(preis) + '</cbc:LineExtensionAmount>\n';
    x += '    <cac:Item>\n';
    x += '      <cbc:Name>' + xmlEsc(String(p.text || '').slice(0, 200)) + '</cbc:Name>\n';
    x += '      <cac:ClassifiedTaxCategory>\n';
    x += '        <cbc:ID>' + cat + '</cbc:ID>\n';
    x += '        <cbc:Percent>' + pct + '</cbc:Percent>\n';
    x += '        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>\n';
    x += '      </cac:ClassifiedTaxCategory>\n';
    x += '    </cac:Item>\n';
    x += '    <cac:Price>\n';
    x += '      <cbc:PriceAmount currencyID="EUR">' + xmlZahl(ep) + '</cbc:PriceAmount>\n';
    x += '    </cac:Price>\n';
    x += '  </cac:InvoiceLine>\n';
  });

  x += '</Invoice>\n';
  return x;
}

function xmlTeilen(xml, name) {
  var blob = new Blob([xml], { type: 'application/xml' });
  var datei = new File([blob], name, { type: 'application/xml' });
  function fallback() {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    return true;
  }
  if (navigator.canShare && navigator.canShare({ files: [datei] })) {
    return navigator.share({ files: [datei], title: name })
      .then(function () { return true; })
      .catch(function (e) { if (e && e.name === 'AbortError') return false; return fallback(); });
  }
  return Promise.resolve(fallback());
}

function archivAdd(e) {
  if (typeof e.xml !== 'string' || !e.xml.length || e.xml.length > 300000) return null;
  var gesamt = 0;
  (S.eArchiv || []).forEach(function (a) { gesamt += (a.xml || '').length; });
  if (gesamt + e.xml.length > 1500000) return null;
  var x = { id: uid(), art: e.art === 'empfangen' ? 'empfangen' : 'erzeugt', rechnungId: e.rechnungId || '',
            nummer: e.nummer || '', datum: e.datum || isoHeute(), name: e.name || '', xml: e.xml };
  S.eArchiv.unshift(x);
  if (!speichern()) { S.eArchiv.shift(); return null; }
  return x;
}

function xmlKurzInfo(text) {
  var doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Die Datei ist kein gültiges XML.');
  function w(name) { var els = doc.getElementsByTagNameNS('*', name); return els.length ? String(els[0].textContent || '') : ''; }
  var wurzel = doc.documentElement ? doc.documentElement.localName : '';
  if (wurzel !== 'Invoice' && wurzel !== 'CreditNote') throw new Error('Keine E-Rechnung (Invoice/CreditNote) gefunden.');
  return { nr: w('ID'), datum: w('IssueDate'), betrag: w('PayableAmount'), name: w('RegistrationName') };
}

function viewArchiv() {
  leisteSetzen('rechnungen');
  kopfSetzen('E-Rechnungs-Archiv', S.eArchiv.length + ' Dateien');
  var h = '<label class="knopf hell" for="ea_datei">＋ E-Rechnung einlesen (XML)</label>' +
    '<input type="file" id="ea_datei" accept=".xml,application/xml,text/xml" style="display:none">';
  if (!S.eArchiv.length) h += '<p class="klein">Noch keine E-Rechnung im Archiv. In einer Rechnung: „📄 E-Rechnung (XRechnung XML)" erzeugt eine Datei und legt sie hier ab.</p>';
  h += S.eArchiv.map(function (e) {
    return '<div class="karte eng"><div style="display:flex;justify-content:space-between;gap:8px">' +
      '<div><div style="font-weight:700">' + E(e.nummer || '—') + (e.art === 'empfangen' ? ' <span class="klein">(empfangen)</span>' : '') + '</div>' +
      '<div class="klein">' + datumDE(e.datum) + (e.name ? ' · ' + E(e.name) : '') + '</div></div>' +
      '<div class="klein">' + Math.round(e.xml.length / 1024) + ' KB</div></div>' +
      '<div class="reihe" style="margin-top:8px">' +
      '<button class="knopf hell klein" data-ea="' + E(e.id) + '" data-tu="dl">Herunterladen</button>' +
      '<button class="knopf rot klein" data-ea="' + E(e.id) + '" data-tu="weg">Löschen</button>' +
      '</div></div>';
  }).join('');
  document.getElementById('app').innerHTML = h;

  var ea = document.getElementById('ea_datei');
  if (ea) ea.onchange = function (ev) {
    var f = ev.target.files && ev.target.files[0]; if (!f) return;
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var info = xmlKurzInfo(fr.result);
        var e = archivAdd({ art: 'empfangen', nummer: info.nr, datum: info.datum, name: f.name, xml: fr.result });
        if (!e) { alert('Nicht gespeichert: Datei zu gross oder Archiv voll (Grenze 1,5 MB).'); return; }
        alert('E-Rechnung eingelesen: ' + (info.nr || f.name));
        route();
      } catch (err) { alert('Fehler: ' + (err && err.message || err)); }
    };
    fr.readAsText(f); ev.target.value = '';
  };
  document.querySelectorAll('[data-ea]').forEach(function (b) {
    b.onclick = function () {
      var id = b.getAttribute('data-ea');
      var e = null;
      for (var i = 0; i < S.eArchiv.length; i++) if (S.eArchiv[i].id === id) e = S.eArchiv[i];
      if (!e) return;
      if (b.getAttribute('data-tu') === 'dl') { xmlTeilen(e.xml, e.name || ('E-Rechnung-' + (e.nummer || '') + '.xml')); return; }
      if (!confirm('Eintrag löschen?')) return;
      var alt = S.eArchiv;
      S.eArchiv = S.eArchiv.filter(function (x) { return x.id !== id; });
      if (!speichern()) { S.eArchiv = alt; return; }
      route();
    };
  });
}

// ============================================================ Nachkalkulation (v9 E10)
function nachkalkWerte(d) {
  var lohn = Number(S.satz.lohn) || 0;
  var neben = Number(S.satz.neben) || 0;
  var ist = d.ist || {};
  var hatStd = String(ist.stunden == null ? '' : ist.stunden).trim() !== '';
  var sollStd = 0, sollLohn = 0;
  (d.positionen || []).forEach(function (p) {
    sollStd += Number(p.stunden) || 0;
    if (Number(p.lohnanteil) > 0) sollLohn += Number(p.lohnanteil);
    else sollLohn += (Number(p.stunden) || 0) * lohn;
  });
  var umsatz = summeRechnen(d.positionen, (d.firma || S.firma).kleinunternehmer || d.reverse13b, d.rabatt && d.rabatt.prozent).netto;
  var istStd = hatStd ? (Number(ist.stunden) || 0) : sollStd;
  var istMat = Number(ist.material) || 0;
  var istLohn = istStd * lohn;
  var istKosten = istLohn * (1 + neben / 100) + istMat;
  var sollKosten = sollLohn * (1 + neben / 100);
  return { sollStd: sollStd, istStd: istStd, hatStd: hatStd, umsatz: umsatz,
           istKosten: istKosten, sollKosten: sollKosten,
           ergebnis: umsatz - istKosten, sollErgebnis: umsatz - sollKosten,
           istMat: istMat, lohn: lohn, neben: neben, abw: istStd - sollStd };
}

function nachkalkHtml(d) {
  var w = nachkalkWerte(d);
  var ist = d.ist || {};
  function zl(a, b, kl) { return '<div class="summe' + (kl ? ' gross' : '') + '"><span>' + a + '</span><span>' + b + '</span></div>'; }
  var h = '<div class="karte"><h3>Nachkalkulation</h3>' +
    '<div class="reihe">' +
      '<div class="feld" style="margin:0"><label>Ist-Stunden</label><input id="nk_std" type="number" inputmode="decimal" step="0.1" min="0" value="' + E(ist.stunden == null ? '' : ist.stunden) + '" placeholder="' + zahlSchlank(Math.round(w.sollStd * 100) / 100) + '"></div>' +
      '<div class="feld" style="margin:0"><label>Ist-Material €</label><input id="nk_mat" type="number" inputmode="decimal" step="0.01" min="0" value="' + E(ist.material == null ? '' : ist.material) + '"></div>' +
    '</div>' +
    zl('Soll-Stunden', zahlDE(w.sollStd, 2)) +
    zl('Ist-Stunden', w.hatStd ? (zahlDE(w.istStd, 2) + (Math.abs(w.abw) > 0.001 ? ' (' + (w.abw > 0 ? '+' : '') + zahlDE(w.abw, 2) + ')' : '')) : '—') +
    zl('Umsatz netto', euro(w.umsatz)) +
    zl('Ist-Kosten (Lohn + ' + zahlSchlank(w.neben) + ' % + Material)', euro(Math.round(w.istKosten * 100) / 100)) +
    zl('Ergebnis', euro(Math.round(w.ergebnis * 100) / 100), true) +
    (w.ergebnis < 0
      ? '<div class="warn"><b>Unterdeckung:</b> Die Ist-Kosten liegen ' + euro(Math.round(-w.ergebnis * 100) / 100) + ' über dem Umsatz.</div>'
      : (w.hatStd
        ? '<p class="klein">Ergebnis ' + euro(Math.round(w.ergebnis * 100) / 100) + (w.umsatz > 0 ? ' · ' + Math.round(w.ergebnis / w.umsatz * 100) + ' % vom Umsatz' : '') + '</p>'
        : '<p class="klein">Ist-Stunden eintragen, dann rechnet die Nachkalkulation.</p>')) +
    '<button class="knopf hell" id="nk_save">Speichern</button></div>';
  return h;
}

// ============================================================ Steuerberater-Paket (v9 E11)
var STEUER = null;

function csvFeld(s) {
  s = String(s == null ? '' : s);
  return /[";\r\n]/.test(s) ? ('"' + s.replace(/"/g, '""') + '"') : s;
}
function csvZahl(n) { return (Math.round((Number(n) || 0) * 100) / 100).toFixed(2).replace('.', ','); }

function steuerBelege(von, bis) {
  var out = [];
  S.rechnungen.forEach(function (r) {
    var d = r.datum || '';
    if (von && d < von) return;
    if (bis && d > bis) return;
    out.push(r);
  });
  out.sort(function (a, b) { return String(a.datum).localeCompare(String(b.datum)) || String(a.nummer).localeCompare(String(b.nummer)); });
  return out;
}

function steuerWerte(von, bis) {
  var belege = steuerBelege(von, bis);
  var w = { anzahl: belege.length, n: 0, storniert: 0, netto: 0, basis19: 0, ust: 0, k19: 0, k13b: 0, brutto: 0 };
  belege.forEach(function (r) {
    if (r.storniert) { w.storniert++; return; }
    var F = r.firma || S.firma;
    var klein = !!F.kleinunternehmer;
    var d13 = !!r.reverse13b;
    var su = summeRechnen(r.positionen, klein || d13, r.rabatt && r.rabatt.prozent);
    w.n++;
    w.netto += su.nachRabatt; w.ust += su.mwst; w.brutto += su.brutto;
    if (klein) w.k19 += su.nachRabatt;
    else if (d13) w.k13b += su.nachRabatt;
    else w.basis19 += su.nachRabatt;
  });
  return w;
}

function steuerCsv(von, bis) {
  var belege = steuerBelege(von, bis);
  var z = ['Nummer;Datum;Leistungsdatum;Faellig;Kunde;Art;Steuer;Netto;USt;Brutto;Status'];
  belege.forEach(function (r) {
    var F = r.firma || S.firma;
    var klein = !!F.kleinunternehmer;
    var d13 = !!r.reverse13b;
    var su = summeRechnen(r.positionen, klein || d13, r.rabatt && r.rabatt.prozent);
    var sgn = r.storniert ? -1 : 1;
    z.push([
      csvFeld(r.nummer), csvFeld(r.datum ? datumDE(r.datum) : ''),
      csvFeld(r.leistungsdatum ? datumDE(r.leistungsdatum) : ''),
      csvFeld(r.faelligAm ? datumDE(r.faelligAm) : ''),
      csvFeld(r.kunde && r.kunde.name || ''),
      csvFeld(r.art === 'abschlag' ? 'Abschlag' : r.art === 'schluss' ? 'Schlussrechnung' : 'Rechnung'),
      csvFeld(klein ? '§ 19' : d13 ? '§ 13b' : '19 %'),
      csvZahl(sgn * su.nachRabatt), csvZahl(sgn * su.mwst), csvZahl(sgn * su.brutto),
      csvFeld(r.storniert ? ('storniert ' + datumDE(r.storniert)) : rechnungStatus(r).text)
    ].join(';'));
  });
  return '\ufeff' + z.join('\r\n') + '\r\n';
}

function viewSteuer() {
  leisteSetzen('rechnungen');
  kopfSetzen('Steuerberater-Paket', 'Belegliste + USt-Zusammenfassung');
  if (!STEUER) STEUER = { von: new Date().getFullYear() + '-01-01', bis: isoHeute() };

  var h = '<div class="karte"><h3>Zeitraum</h3><div class="reihe">' +
    '<div class="feld" style="margin:0"><label>Von</label><input id="st_von" type="date" value="' + E(STEUER.von) + '"></div>' +
    '<div class="feld" style="margin:0"><label>Bis</label><input id="st_bis" type="date" value="' + E(STEUER.bis) + '"></div>' +
    '</div></div>';

  var w = steuerWerte(STEUER.von, STEUER.bis);
  h += '<div class="karte"><h3>USt-Zusammenfassung</h3>' +
    '<div class="summe"><span>Rechnungen</span><b>' + w.n + '</b></div>' +
    '<div class="summe"><span>Umsatz 19 % (netto)</span><b>' + euro(Math.round(w.basis19 * 100) / 100) + '</b></div>' +
    '<div class="summe"><span>Umsatzsteuer 19 %</span><b>' + euro(Math.round(w.ust * 100) / 100) + '</b></div>' +
    (w.k19 ? '<div class="summe"><span>§ 19 Kleinunternehmer (netto)</span><b>' + euro(Math.round(w.k19 * 100) / 100) + '</b></div>' : '') +
    (w.k13b ? '<div class="summe"><span>§ 13b Steuerschuld Empfänger (netto)</span><b>' + euro(Math.round(w.k13b * 100) / 100) + '</b></div>' : '') +
    '<div class="summe gross"><span>Netto gesamt</span><span>' + euro(Math.round(w.netto * 100) / 100) + '</span></div>' +
    '<div class="summe gross"><span>Brutto gesamt</span><span>' + euro(Math.round(w.brutto * 100) / 100) + '</span></div>' +
    (w.storniert ? '<p class="klein">' + w.storniert + ' stornierte Rechnung(en) nicht eingerechnet.</p>' : '') +
    '</div>';

  h += '<button class="knopf" id="st_csv">📊 Belegliste als CSV herunterladen</button>';

  var belege = steuerBelege(STEUER.von, STEUER.bis);
  h += '<div class="karte"><h3>Belegliste (' + belege.length + ')</h3>';
  if (!belege.length) h += '<p class="klein">Keine Rechnungen im Zeitraum.</p>';
  h += belege.map(function (r) {
    var F = r.firma || S.firma;
    var su = summeRechnen(r.positionen, !!F.kleinunternehmer || !!r.reverse13b, r.rabatt && r.rabatt.prozent);
    return '<a class="zeile" href="#/rechnung/' + E(r.id) + '">' +
      '<div><div class="l">' + E(r.nummer) + (r.art === 'abschlag' ? ' (Abschlag)' : r.art === 'schluss' ? ' (Schluss)' : '') + '</div>' +
      '<div class="s">' + datumDE(r.datum) + ' · ' + E(r.kunde && r.kunde.name || '') + (r.storniert ? ' · storniert' : '') + '</div></div>' +
      '<div class="r">' + euro(su.brutto) + '</div></a>';
  }).join('');
  h += '</div>';

  document.getElementById('app').innerHTML = h;

  document.getElementById('st_von').onchange = function () { STEUER.von = this.value; route(); };
  document.getElementById('st_bis').onchange = function () { STEUER.bis = this.value; route(); };

  document.getElementById('st_csv').onclick = function () {
    var csv = steuerCsv(STEUER.von, STEUER.bis);
    var name = 'Belegliste-' + (STEUER.von || '') + '_' + (STEUER.bis || '') + '.csv';
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var datei = new File([blob], name, { type: 'text/csv' });
    function dl() {
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    }
    if (navigator.canShare && navigator.canShare({ files: [datei] })) {
      navigator.share({ files: [datei], title: name }).catch(function (e) { if (!e || e.name !== 'AbortError') dl(); });
    } else dl();
  };
}

// ============================================================ Verschlüsselte Sicherung (v10 E1)
function b64AusBuf(buf) {
  var b = new Uint8Array(buf), s = '';
  for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s);
}
function bufAusB64(s) {
  var bin = atob(s), u = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
function schluesselAbleiten(passwort, salt, iter) {
  var enc = new TextEncoder();
  return crypto.subtle.importKey('raw', enc.encode(passwort), 'PBKDF2', false, ['deriveKey']).then(function (km) {
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: iter, hash: 'SHA-256' }, km,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  });
}
function verschluesseln(text, passwort) {
  var salt = crypto.getRandomValues(new Uint8Array(16));
  var iv = crypto.getRandomValues(new Uint8Array(12));
  return schluesselAbleiten(passwort, salt, 310000).then(function (key) {
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(text));
  }).then(function (ct) {
    return JSON.stringify({ app: 'alpha-glanz-angebote', version: 1, verschluesselt: true,
      kdf: 'PBKDF2-SHA256', iterationen: 310000, salt: b64AusBuf(salt), iv: b64AusBuf(iv), ct: b64AusBuf(ct) });
  });
}
function entschluesseln(env, passwort) {
  var salt = bufAusB64(env.salt), iv = bufAusB64(env.iv);
  return schluesselAbleiten(passwort, salt, Number(env.iterationen) || 310000).then(function (key) {
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, bufAusB64(env.ct));
  }).then(function (kl) { return new TextDecoder().decode(kl); });
}
function istVerschluesselt(text) {
  try { var j = JSON.parse(text); return !!(j && j.verschluesselt && j.ct && j.salt && j.iv); }
  catch (e) { return false; }
}

// ============================================================ Unterschrift (v10 E2)
var SIGOFFEN = {};

function belegHash(d) {
  var s = JSON.stringify({ nummer: d.nummer, datum: d.datum, kunde: d.kunde, positionen: d.positionen,
    rabatt: d.rabatt, par35a: !!d.par35a, reverse13b: !!d.reverse13b, status: d.status || '',
    firma: d.firma, zahlungsziel: d.zahlungsziel, gueltigBis: d.gueltigBis || '', agb: d.agb || null });
  var h = 0x811c9dc5;
  for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return 'fnv1a-' + h.toString(16);
}

function unterschriftHtml(prefix, titel) {
  return '<div class="karte"><h3>' + E(titel || 'Unterschrift') + '</h3>' +
    '<canvas id="' + prefix + '_c" width="600" height="180" style="width:100%;height:180px;background:#fff;border:1px solid #ccc;border-radius:6px;touch-action:none"></canvas>' +
    '<button class="knopf hell klein" id="' + prefix + '_clear" style="width:auto;padding:6px 12px">Zurücksetzen</button>' +
    '<div class="feld"><label>Name</label><input id="' + prefix + '_name" value=""></div>' +
    '<label style="display:flex;align-items:center;gap:8px;font-size:15px"><input type="checkbox" id="' + prefix + '_ok" style="width:22px;height:22px"> Ich stimme zu</label>' +
    '<button class="knopf gruen" id="' + prefix + '_save">Unterschrift übernehmen</button>' +
    '<p class="klein">Die Unterschrift wird nur auf diesem Gerät gespeichert.</p></div>';
}

function unterschriftBinden(prefix, onSave) {
  var c = document.getElementById(prefix + '_c');
  if (!c) return;
  var ctx = c.getContext('2d');
  ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.strokeStyle = '#111';
  var zeichnet = false, leer = true;
  function pos(e) {
    var r = c.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (c.width / r.width), y: (e.clientY - r.top) * (c.height / r.height) };
  }
  c.addEventListener('pointerdown', function (e) {
    zeichnet = true; var p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y);
    try { c.setPointerCapture(e.pointerId); } catch (x) {}
    e.preventDefault();
  });
  c.addEventListener('pointermove', function (e) {
    if (!zeichnet) return; var p = pos(e); ctx.lineTo(p.x, p.y); ctx.stroke(); leer = false; e.preventDefault();
  });
  c.addEventListener('pointerup', function () { zeichnet = false; });
  c.addEventListener('pointercancel', function () { zeichnet = false; });
  document.getElementById(prefix + '_clear').onclick = function () { ctx.clearRect(0, 0, c.width, c.height); leer = true; };
  document.getElementById(prefix + '_save').onclick = function () {
    if (leer) { alert('Bitte unterschreiben.'); return; }
    var name = document.getElementById(prefix + '_name').value.trim();
    if (!name) { alert('Bitte Namen eintragen.'); return; }
    if (!document.getElementById(prefix + '_ok').checked) { alert('Bitte „Ich stimme zu" anhaken.'); return; }
    var tmp = document.createElement('canvas'); tmp.width = c.width; tmp.height = c.height;
    var t = tmp.getContext('2d'); t.fillStyle = '#fff'; t.fillRect(0, 0, tmp.width, tmp.height); t.drawImage(c, 0, 0);
    var bild = tmp.toDataURL('image/jpeg', 0.7);
    onSave({ bild: bild, name: name, datum: isoHeute() });
  };
}

// ============================================================ Protokolle (v10 E3)
var PROT_ART = { uebergabe: 'Übergabe', abnahme: 'Abnahme', reklamation: 'Reklamation' };

function findeProtokoll(id) {
  for (var i = 0; i < S.protokolle.length; i++) if (S.protokolle[i].id === id) return S.protokolle[i];
  return null;
}
function hashText(s) {
  var h = 0x811c9dc5;
  for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return 'fnv1a-' + h.toString(16);
}
function protokollHash(p) {
  return hashText(JSON.stringify({ art: p.art, objektId: p.objektId, datum: p.datum, notiz: p.notiz,
    maengel: p.maengel, fotos: p.fotos, unterschrift: p.unterschrift ? p.unterschrift.name + '|' + p.unterschrift.datum : '' }));
}

function viewProtokolle() {
  leisteSetzen('objekte');
  kopfSetzen('Protokolle', S.protokolle.length + ' Einträge');
  var h = '<a class="knopf" href="#/protokoll/neu">＋ Neues Protokoll</a>';
  if (!S.protokolle.length) h += '<p class="klein">Übergabe-, Abnahme- oder Reklamationsprotokoll: Fotos, Mängel, Unterschrift – als PDF.</p>';
  h += S.protokolle.slice().sort(function (a, b) { return String(b.datum).localeCompare(String(a.datum)); }).map(function (p) {
    var o = findeObjekt(p.objektId);
    var offen = (p.maengel || []).filter(function (m) { return m.status !== 'erledigt'; }).length;
    return '<a class="zeile" href="#/protokoll/' + E(p.id) + '"><div><div class="l">' + E(PROT_ART[p.art] || 'Protokoll') + ' · ' + datumDE(p.datum) + '</div>' +
      '<div class="s">' + E(o ? (o.name || 'Objekt') : '—') + (offen ? ' · ' + offen + ' Mängel offen' : '') + (p.unterschrift ? ' · unterschrieben' : '') + '</div></div><div class="r">›</div></a>';
  }).join('');
  document.getElementById('app').innerHTML = h;
}

function viewProtokollNeu() {
  leisteSetzen('objekte');
  kopfSetzen('Neues Protokoll', '');
  var objOpts = '<option value="">— kein Objekt —</option>' + S.objekte.map(function (o) {
    return '<option value="' + E(o.id) + '">' + E(o.name || 'Objekt') + '</option>';
  }).join('');
  var h = '<div class="karte">' +
    '<div class="feld"><label>Art</label><select id="p_art">' +
      ['uebergabe', 'abnahme', 'reklamation'].map(function (k) { return '<option value="' + k + '">' + PROT_ART[k] + '</option>'; }).join('') +
    '</select></div>' +
    '<div class="feld"><label>Objekt</label><select id="p_obj">' + objOpts + '</select></div>' +
    '<div class="feld"><label>Datum</label><input id="p_datum" type="date" value="' + isoHeute() + '"></div>' +
    '</div><button class="knopf gruen" id="p_anlegen">Anlegen</button>';
  document.getElementById('app').innerHTML = h;
  document.getElementById('p_anlegen').onclick = function () {
    var oid = document.getElementById('p_obj').value;
    var o = oid ? findeObjekt(oid) : null;
    var pr = { id: uid(), art: document.getElementById('p_art').value, objektId: oid,
               kundeId: o ? (o.kundeId || '') : '', datum: document.getElementById('p_datum').value || isoHeute(),
               notiz: '', maengel: [], fotos: [], unterschrift: null, hash: '' };
    S.protokolle.unshift(pr);
    if (!speichern()) { S.protokolle.shift(); return; }
    location.hash = '#/protokoll/' + pr.id;
  };
}

function viewProtokoll(id) {
  leisteSetzen('objekte');
  var p = findeProtokoll(id);
  if (!p) { location.hash = '#/protokolle'; return; }
  var o = findeObjekt(p.objektId);
  kopfSetzen(PROT_ART[p.art] || 'Protokoll', (o ? (o.name || '') : '') + ' · ' + datumDE(p.datum));

  var objOpts = '<option value="">— kein Objekt —</option>' + S.objekte.map(function (oo) {
    return '<option value="' + E(oo.id) + '"' + (oo.id === p.objektId ? ' selected' : '') + '>' + E(oo.name || 'Objekt') + '</option>';
  }).join('');

  var h = '';
  if (p.unterschrift) {
    h += '<div class="karte"><h3>Unterschrift</h3><img src="' + E(p.unterschrift.bild) + '" style="width:100%;background:#fff;border:1px solid #ddd;border-radius:6px"><p class="klein">' + E(p.unterschrift.name) + ' · ' + datumDE(p.unterschrift.datum) + '</p></div>';
  }

  h += '<div class="karte">' +
    '<div class="feld"><label>Art</label><select id="p_art">' +
      ['uebergabe', 'abnahme', 'reklamation'].map(function (k) { return '<option value="' + k + '"' + (p.art === k ? ' selected' : '') + '>' + PROT_ART[k] + '</option>'; }).join('') +
    '</select></div>' +
    '<div class="feld"><label>Objekt</label><select id="p_obj">' + objOpts + '</select></div>' +
    '<div class="feld"><label>Datum</label><input id="p_datum" type="date" value="' + E(p.datum) + '"></div>' +
    '<div class="feld"><label>Notiz</label><textarea id="p_notiz">' + E(p.notiz) + '</textarea></div>' +
    '</div>';

  h += '<div class="karte"><h3>Mängel (' + p.maengel.length + ')</h3>';
  p.maengel.forEach(function (m, i) {
    h += '<div class="summe"><span>' + E(m.text) + (m.status === 'erledigt' ? ' ✓ erledigt' : '') + '</span>' +
      '<button class="knopf hell klein" data-mst="' + i + '" style="width:auto;padding:4px 8px;margin:0">' + (m.status === 'erledigt' ? 'wieder offen' : 'erledigt') + '</button>' +
      ' <button class="knopf rot klein" data-mw="' + i + '" style="width:auto;padding:4px 8px;margin:0 0 0 6px">×</button></div>';
  });
  h += '<div class="feld"><label>Neuer Mangel</label><input id="p_mtext"></div><button class="knopf hell" id="p_madd">＋ Mangel</button></div>';

  h += '<div class="karte"><h3>Fotos</h3><div class="fotos" id="p_fotos"></div>' +
    '<input type="file" id="p_foto" accept="image/*" capture="environment" style="margin-top:10px">' +
    '<input type="file" id="p_fotogal" accept="image/*" style="margin-top:8px"></div>';

  if (!p.unterschrift) h += unterschriftHtml('prot', 'Unterschrift');

  h += '<button class="knopf gruen" id="p_speichern">Speichern</button>';
  h += '<button class="knopf hell" id="p_pdf">📄 PDF-Protokoll</button>';
  h += '<button class="knopf rot" id="p_weg">Protokoll löschen</button>';
  document.getElementById('app').innerHTML = h;

  // Fotos
  function fotosZeigen() {
    var box = document.getElementById('p_fotos');
    if (!p.fotos.length) { box.innerHTML = '<span class="klein">noch keine Fotos</span>'; return; }
    Promise.all(p.fotos.map(function (fid) {
      return FOTOS.holen(fid).then(function (r) { return { id: fid, f: r || null }; }, function () { return { id: fid, f: null }; });
    })).then(function (liste) {
      box.innerHTML = liste.map(function (x) {
        if (!x.f || !bildOk(x.f.url)) return '<div class="f"><div style="width:96px;height:96px;border:1px dashed #ccc;border-radius:11px;display:flex;align-items:center;justify-content:center;font-size:12px">Foto fehlt</div><button class="x" data-pf="' + E(x.id) + '">×</button></div>';
        return '<div class="f"><img src="' + E(x.f.url) + '" alt=""><button class="x" data-pf="' + E(x.id) + '">×</button></div>';
      }).join('');
      box.querySelectorAll('[data-pf]').forEach(function (b) {
        b.onclick = function () {
          var fid = b.getAttribute('data-pf');
          var altF = p.fotos.slice();
          p.fotos = p.fotos.filter(function (x) { return x !== fid; });
          if (!speichern()) { p.fotos = altF; return; }
          route();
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
        return FOTOS.legen(f).then(function () { p.fotos.push(f.id); speichern(); route(); });
      }).catch(function () { alert('Foto konnte nicht gespeichert werden: ' + datei.name); });
    });
    ev.target.value = '';
  }
  document.getElementById('p_foto').onchange = fotosDazu;
  document.getElementById('p_fotogal').onchange = fotosDazu;

  // Mängel
  document.getElementById('p_madd').onclick = function () {
    var t = document.getElementById('p_mtext').value.trim();
    if (!t) return;
    p.maengel.push({ text: t, status: 'offen' });
    if (!speichern()) { p.maengel.pop(); return; }
    route();
  };
  document.querySelectorAll('[data-mst]').forEach(function (b) {
    b.onclick = function () {
      var i = Number(b.getAttribute('data-mst'));
      var altS = p.maengel[i].status;
      p.maengel[i].status = altS === 'erledigt' ? 'offen' : 'erledigt';
      if (!speichern()) { p.maengel[i].status = altS; return; }
      route();
    };
  });
  document.querySelectorAll('[data-mw]').forEach(function (b) {
    b.onclick = function () {
      var altM = p.maengel.slice();
      p.maengel.splice(Number(b.getAttribute('data-mw')), 1);
      if (!speichern()) { p.maengel = altM; return; }
      route();
    };
  });

  // Unterschrift
  if (!p.unterschrift) unterschriftBinden('prot', function (u) {
    p.unterschrift = u; p.hash = protokollHash(p);
    if (!speichern()) return;
    route();
  });

  document.getElementById('p_speichern').onclick = function () {
    p.art = document.getElementById('p_art').value;
    p.objektId = document.getElementById('p_obj').value;
    var oo = p.objektId ? findeObjekt(p.objektId) : null;
    p.kundeId = oo ? (oo.kundeId || '') : '';
    p.datum = document.getElementById('p_datum').value || isoHeute();
    p.notiz = document.getElementById('p_notiz').value;
    p.hash = protokollHash(p);
    if (!speichern()) return;
    alert('Protokoll gespeichert.');
    route();
  };
  document.getElementById('p_pdf').onclick = function () {
    try { pdfKnopf(pdfProtokoll(p), 'Protokoll-' + (PROT_ART[p.art] || 'Protokoll') + '-' + p.datum + '.pdf'); }
    catch (e) { alert('PDF fehlgeschlagen: ' + (e && e.message || e)); }
  };
  document.getElementById('p_weg').onclick = function () {
    if (!confirm('Protokoll löschen?')) return;
    var altP = S.protokolle;
    S.protokolle = S.protokolle.filter(function (x) { return x.id !== p.id; });
    if (!speichern()) { S.protokolle = altP; return; }
    location.hash = '#/protokolle';
  };
}


function pdfProtokoll(p) {
  var doc = new PdfDoc();
  var F = S.firma;
  var o = p.objektId ? findeObjekt(p.objektId) : null;
  var k = p.kundeId ? findeKunde(p.kundeId) : (o && o.kundeId ? findeKunde(o.kundeId) : null);
  var grau = [0.42, 0.44, 0.46];
  doc.neueSeite();
  doc.text(20, 22, kurz(F.name, 60), { size: 11, fett: true });
  var kopf = [F.strasse, (F.plz + ' ' + F.ort).trim(), F.tel ? 'Tel. ' + F.tel : '', F.email].filter(Boolean);
  for (var i = 0; i < kopf.length; i++) doc.text(20, 27.5 + i * 4.4, kurz(kopf[i], 46), { size: 8.5, farbe: grau });

  doc.text(190, 30, (PROT_ART[p.art] || 'PROTOKOLL').toUpperCase(), { size: 21, fett: true, align: 'right' });
  doc.text(190, 38, 'Datum: ' + datumDE(p.datum), { size: 9.5, align: 'right' });

  var y = 60;
  if (k) { doc.text(20, y, kurz(k.name, 60), { size: 10.5, fett: true }); y += 5; }
  if (o) {
    doc.text(20, y, kurz(o.name, 60), { size: 10.5 }); y += 5;
    if (o.strasse) { doc.text(20, y, kurz(o.strasse, 55), { size: 10.5 }); y += 5; }
  }
  y += 6;

  if (p.notiz) {
    doc.text(20, y, 'Notiz', { size: 10, fett: true }); y += 5;
    pdfUmbruch(p.notiz, 80, 10, false).forEach(function (z) { doc.text(20, y, z, { size: 10 }); y += 5; });
    y += 4;
  }

  if (p.maengel.length) {
    doc.text(20, y, 'Mängel (' + p.maengel.length + ')', { size: 10, fett: true }); y += 5;
    p.maengel.forEach(function (m, i) {
      if (y > 255) { doc.neueSeite(); y = 25; }
      var zeilen = pdfUmbruch((i + 1) + '. ' + m.text + (m.status === 'erledigt' ? '  [erledigt]' : '  [offen]'), 80, 10, false);
      zeilen.forEach(function (z) { doc.text(20, y, z, { size: 10 }); y += 5; });
    });
    y += 4;
  }

  if (p.fotos && p.fotos.length) { doc.text(20, y, 'Fotos: ' + p.fotos.length + ' (auf dem Gerät)', { size: 9, farbe: grau }); y += 6; }

  if (p.unterschrift && p.unterschrift.bild) {
    if (y + 42 > 268) { doc.neueSeite(); y = 25; }
    var ub = dataUrlBytes(p.unterschrift.bild);
    if (ub && ub.length > 4 && ub[0] === 0xFF && ub[1] === 0xD8) {
      try { doc.bildHinzufuegen('unt', ub, 600, 180); doc.bild('unt', 20, y, 60, 18); y += 22; } catch (e) {}
    }
    doc.text(20, y, 'Unterschrift: ' + kurz(p.unterschrift.name, 60) + ' · ' + datumDE(p.unterschrift.datum), { size: 9 });
    y += 5;
  }
  if (p.hash) doc.text(20, y, 'Prüfsumme: ' + p.hash, { size: 8, farbe: grau });
  return doc.daten();
}

// ============================================================ Wartungsvertrag (v10 E4)
function findeVertrag(id) {
  for (var i = 0; i < S.vertraege.length; i++) if (S.vertraege[i].id === id) return S.vertraege[i];
  return null;
}
function vertragEnde(v) { return v.beginn ? plusTage(plusMonate(v.beginn, v.laufzeitMonate), -1) : ''; }

function viewVertraege() {
  leisteSetzen('rechnungen');
  kopfSetzen('Wartungsverträge', S.vertraege.length + ' Verträge');
  var h = '<a class="knopf" href="#/vertrag/neu">＋ Neuer Vertrag</a>';
  if (!S.vertraege.length) h += '<p class="klein">Wartungsvertrag: Laufzeit, Kündigungsfrist, Pauschale – und auf Knopfdruck eine Serie daraus.</p>';
  h += S.vertraege.map(function (v) {
    var k = v.kundeId ? findeKunde(v.kundeId) : null;
    return '<a class="zeile" href="#/vertrag/' + E(v.id) + '"><div><div class="l">' + E(v.titel) + '</div>' +
      '<div class="s">' + E(k ? k.name : '') + ' · ' + datumDE(v.beginn) + ' – ' + datumDE(vertragEnde(v)) +
      (v.status === 'gekuendigt' ? ' · gekündigt' : v.status === 'beendet' ? ' · beendet' : '') + '</div></div>' +
      '<div class="r">' + euro(v.pauschale) + '</div></a>';
  }).join('');
  document.getElementById('app').innerHTML = h;
}

function viewVertragForm(id) {
  leisteSetzen('rechnungen');
  var orig = id ? findeVertrag(id) : null;
  if (id && !orig) { location.hash = '#/vertraege'; return; }
  var neu = !orig;
  var v = neu ? { id: uid(), titel: '', kundeId: '', objektId: '', beginn: isoHeute(), laufzeitMonate: 12,
                  kuendigungsfristTage: 30, pauschale: 0, positionen: [], status: 'aktiv', gekuendigtAm: '', notiz: '' }
              : orig;
  kopfSetzen(neu ? 'Neuer Wartungsvertrag' : 'Wartungsvertrag', v.titel || '');

  var kOpts = '<option value="">— kein Kunde —</option>' + S.kunden.map(function (k) {
    return '<option value="' + E(k.id) + '"' + (k.id === v.kundeId ? ' selected' : '') + '>' + E(k.name) + '</option>';
  }).join('');
  var oOpts = '<option value="">— kein Objekt —</option>' + S.objekte.map(function (o) {
    return '<option value="' + E(o.id) + '"' + (o.id === v.objektId ? ' selected' : '') + '>' + E(o.name || 'Objekt') + '</option>';
  }).join('');

  var h = '<div class="karte">' +
    '<div class="feld"><label>Titel</label><input id="v_titel" value="' + E(v.titel) + '" placeholder="z. B. Wartungsvertrag Unterhaltsreinigung"></div>' +
    '<div class="feld"><label>Kunde</label><select id="v_kunde">' + kOpts + '</select></div>' +
    '<div class="feld"><label>Objekt</label><select id="v_objekt">' + oOpts + '</select></div>' +
    '<div class="reihe">' +
      '<div class="feld"><label>Beginn</label><input id="v_beginn" type="date" value="' + E(v.beginn) + '"></div>' +
      '<div class="feld"><label>Laufzeit (Monate)</label><input id="v_lauf" type="number" inputmode="numeric" min="1" value="' + E(v.laufzeitMonate) + '"></div>' +
    '</div>' +
    '<div class="reihe">' +
      '<div class="feld"><label>Kündigungsfrist (Tage)</label><input id="v_frist" type="number" inputmode="numeric" min="0" value="' + E(v.kuendigungsfristTage) + '"></div>' +
      '<div class="feld"><label>Pauschale € / Monat (netto)</label><input id="v_pausch" type="number" inputmode="decimal" step="0.01" min="0" value="' + E(v.pauschale) + '"></div>' +
    '</div>' +
    '<div class="feld"><label>Notiz</label><textarea id="v_notiz">' + E(v.notiz) + '</textarea></div>' +
    '</div>';
  h += '<div class="karte"><p class="klein">Muster – keine Rechtsberatung. Laufzeit und Kündigungsfrist bitte selbst prüfen (bei Privatkunden gelten besondere Regeln).</p></div>';

  if (!neu) {
    h += '<div class="karte"><div class="summe"><span>Laufzeit</span><b>' + datumDE(v.beginn) + ' – ' + datumDE(vertragEnde(v)) + '</b></div>' +
      '<div class="summe"><span>Kündigungsfrist</span><b>' + v.kuendigungsfristTage + ' Tage</b></div>' +
      '<div class="summe gross"><span>Pauschale</span><span>' + euro(v.pauschale) + ' / Monat</span></div>' +
      (v.status === 'gekuendigt' ? '<div class="warn">Gekündigt am ' + datumDE(v.gekuendigtAm) + '</div>' : '') + '</div>';
  }

  h += '<button class="knopf gruen" id="v_speichern">Speichern</button>';
  if (!neu) {
    h += '<button class="knopf" id="v_serie">🔁 Serie aus Vertrag</button>';
    h += '<button class="knopf hell" id="v_pdf">📄 Vertrags-PDF</button>';
    if (v.status === 'aktiv') h += '<button class="knopf hell" id="v_kuend">Kündigen</button>';
    h += '<button class="knopf rot" id="v_weg">Vertrag löschen</button>';
  }
  document.getElementById('app').innerHTML = h;

  document.getElementById('v_speichern').onclick = function () {
    var d = {
      titel: document.getElementById('v_titel').value.trim() || 'Wartungsvertrag',
      kundeId: document.getElementById('v_kunde').value,
      objektId: document.getElementById('v_objekt').value,
      beginn: document.getElementById('v_beginn').value || isoHeute(),
      laufzeitMonate: Math.max(1, Math.round(Number(document.getElementById('v_lauf').value) || 12)),
      kuendigungsfristTage: Math.max(0, Math.round(Number(document.getElementById('v_frist').value) || 0)),
      pauschale: Math.max(0, Number(String(document.getElementById('v_pausch').value).replace(',', '.')) || 0),
      notiz: document.getElementById('v_notiz').value
    };
    Object.keys(d).forEach(function (kk) { v[kk] = d[kk]; });
    if (neu) S.vertraege.unshift(v);
    if (!speichern()) { if (neu) S.vertraege.shift(); return; }
    location.hash = '#/vertrag/' + v.id;
  };

  if (neu) return;

  document.getElementById('v_serie').onclick = function () {
    var s = serieAusVertrag(v);
    if (!s) return;
    S.serien.unshift(s);
    if (!speichern()) { S.serien.shift(); return; }
    location.hash = '#/serie/' + s.id;
  };
  document.getElementById('v_pdf').onclick = function () {
    try { pdfKnopf(pdfVertrag(v), 'Vertrag-' + (v.titel || 'Wartung').replace(/[^A-Za-z0-9]+/g, '-') + '.pdf'); }
    catch (e) { alert('PDF fehlgeschlagen: ' + (e && e.message || e)); }
  };
  var kuendBtn = document.getElementById('v_kuend');
  if (kuendBtn) kuendBtn.onclick = function () {
    var d = prompt('Kündigung zum / am (TT.MM.JJJJ):', datumDE(isoHeute()));
    if (d == null) return;
    var tt = String(d).trim().split('.');
    var iso = tt.length === 3 ? datumAusDE(tt[0], tt[1], tt[2]) : '';
    if (!iso) { alert('Bitte TT.MM.JJJJ.'); return; }
    v.status = 'gekuendigt'; v.gekuendigtAm = iso;
    if (!speichern()) return;
    route();
  };
  document.getElementById('v_weg').onclick = function () {
    if (!confirm('Vertrag löschen? Die Serie bleibt bestehen.')) return;
    S.vertraege = S.vertraege.filter(function (x) { return x.id !== v.id; });
    if (!speichern()) return;
    location.hash = '#/vertraege';
  };
}

function serieAusVertrag(v) {
  var schon = S.serien.filter(function (s) { return s.vertragId === v.id; })[0];
  if (schon) { alert('Zu diesem Vertrag gibt es schon eine Serie.'); location.hash = '#/serie/' + schon.id; return null; }
  var betrag = Math.max(0, Number(v.pauschale) || 0);
  if (!(betrag > 0)) { alert('Bitte zuerst eine Pauschale eintragen.'); return null; }
  var s = { id: uid(), name: v.titel, kundeId: v.kundeId, objektId: v.objektId,
    positionen: [{ id: uid(), typ: 'pauschale', text: v.titel + ' (monatlich)', menge: 1, einheit: 'pauschal',
                   einzelpreis: betrag, preis: betrag, kalkulation: '', katalogId: '', lohnanteil: 0, optional: false }],
    periode: 'monatlich', start: v.beginn, ende: vertragEnde(v), naechste: v.beginn,
    aktiv: true, letzteRechnung: '', rabatt: { prozent: 0, text: '' }, reverse13b: false,
    vertragId: v.id, notiz: '' };
  return s;
}


function pdfVertrag(v) {
  var doc = new PdfDoc();
  var F = S.firma;
  var k = v.kundeId ? findeKunde(v.kundeId) : null;
  var o = v.objektId ? findeObjekt(v.objektId) : null;
  var grau = [0.42, 0.44, 0.46];
  doc.neueSeite();
  doc.text(20, 22, kurz(F.name, 60), { size: 11, fett: true });
  var kopf = [F.strasse, (F.plz + ' ' + F.ort).trim(), F.tel ? 'Tel. ' + F.tel : '', F.email].filter(Boolean);
  for (var i = 0; i < kopf.length; i++) doc.text(20, 27.5 + i * 4.4, kurz(kopf[i], 46), { size: 8.5, farbe: grau });

  doc.text(190, 30, 'WARTUNGSVERTRAG', { size: 17, fett: true, align: 'right' });
  doc.text(190, 38, 'Datum: ' + datumDE(isoHeute()), { size: 9.5, align: 'right' });

  var y = 60;
  doc.text(20, y, 'zwischen', { size: 9.5, farbe: grau }); y += 5;
  doc.text(20, y, kurz(F.name, 60), { size: 10.5, fett: true }); y += 5;
  doc.text(20, y, kurz([F.strasse, ((F.plz || '') + ' ' + (F.ort || '')).trim()].filter(Boolean).join(', '), 70), { size: 10 }); y += 8;
  doc.text(20, y, 'und', { size: 9.5, farbe: grau }); y += 5;
  if (k) { doc.text(20, y, kurz(k.name, 60), { size: 10.5, fett: true }); y += 5; }
  if (k && k.strasse) { doc.text(20, y, kurz(k.strasse, 60), { size: 10 }); y += 5; }
  if (k) { doc.text(20, y, kurz(((k.plz || '') + ' ' + (k.ort || '')).trim(), 60), { size: 10 }); y += 5; }
  y += 6;

  function absatz(t, fett) {
    if (!t) return;
    var z = pdfUmbruch(t, 80, 10, !!fett);
    for (var j = 0; j < z.length; j++) {
      if (y > 262) { doc.neueSeite(); y = 25; }
      doc.text(20, y, z[j], { size: 10, fett: !!fett }); y += 5;
    }
    y += 2;
  }
  absatz('§ 1 Vertragsgegenstand', true);
  absatz(v.titel + (o ? ' – ' + (o.name || '') : ''));
  if (o && o.strasse) absatz('Leistungsort: ' + o.strasse + ', ' + ((o.plz || '') + ' ' + (o.ort || '')).trim());
  if (v.notiz) absatz(v.notiz);
  y += 3;
  absatz('§ 2 Laufzeit', true);
  absatz('Der Vertrag beginnt am ' + datumDE(v.beginn) + ' und läuft ' + v.laufzeitMonate + ' Monate (bis ' + datumDE(vertragEnde(v)) + ').');
  y += 3;
  absatz('§ 3 Vergütung', true);
  absatz('Monatliche Pauschale: ' + euroZahl(v.pauschale) + ' € netto' + (F.kleinunternehmer ? ' (keine Umsatzsteuer, § 19 UStG).' : ' zzgl. Umsatzsteuer.'));
  y += 3;
  absatz('§ 4 Kündigung', true);
  absatz('Die Kündigungsfrist beträgt ' + v.kuendigungsfristTage + ' Tage zum Ende der Laufzeit.');
  y += 8;

  if (y > 240) { doc.neueSeite(); y = 25; }
  doc.linie(20, y, 85, y, { dicke: 0.4, farbe: grau });
  doc.linie(105, y, 190, y, { dicke: 0.4, farbe: grau });
  y += 4;
  doc.text(20, y, 'Auftragnehmer: ' + kurz(F.name, 40), { size: 8.5, farbe: grau });
  doc.text(105, y, 'Auftraggeber' + (k ? ': ' + kurz(k.name, 40) : ''), { size: 8.5, farbe: grau });
  y += 8;
  doc.text(20, y, 'Muster – keine Rechtsberatung. Bitte vor Verwendung rechtlich prüfen lassen.', { size: 8, farbe: grau });
  return doc.daten();
}

// ============================================================ Übersicht, Wiedervorlage, Historie (v10 E5)
function umsatzMonat() {
  var heute = isoHeute();
  var von = heute.slice(0, 8) + '01';
  var w = steuerWerte(von, heute);
  return { netto: w.netto, brutto: w.brutto, anzahl: w.n };
}
function angeboteOhneAntwort() {
  var heute = isoHeute();
  return S.angebote.filter(function (a) {
    if (a.status === 'abgelehnt') return false;
    var hatR = S.rechnungen.some(function (r) { return r.angebotId === a.id && !r.storniert && r.art !== 'abschlag'; });
    return !hatR && a.datum && plusTage(a.datum, 7) <= heute;
  });
}
function offeneAufgaben() { return S.aufgaben.filter(function (x) { return !x.erledigt; }); }
function faelligeAufgaben() { var h = isoHeute(); return offeneAufgaben().filter(function (x) { return x.faellig <= h; }); }

function uebersichtHtml() {
  var heute = isoHeute();
  var f = faelligeAufgaben().length;
  var a = angeboteOhneAntwort().length;
  var op = offenePosten();
  var s = 0; op.forEach(function (r) { s += rechnungStatus(r).offen; });
  var um = umsatzMonat();
  var monat = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'][Number(heute.slice(5, 7)) - 1];
  return '<div class="karte"><h3>Übersicht</h3>' +
    '<a class="summe" href="#/aufgaben" style="text-decoration:none;color:inherit"><span>Heute fällig</span><b>' + f + '</b></a>' +
    '<div class="summe"><span>Offene Angebote ohne Antwort</span><b>' + a + '</b></div>' +
    '<a class="summe" href="#/offen" style="text-decoration:none;color:inherit"><span>Offene Posten</span><b>' + euro(Math.round(s * 100) / 100) + '</b></a>' +
    '<div class="summe gross"><span>Umsatz ' + monat + '</span><span>' + euro(Math.round(um.netto * 100) / 100) + ' netto</span></div>' +
    '</div>';
}

function viewAufgaben() {
  leisteSetzen('angebote');
  kopfSetzen('Wiedervorlagen', offeneAufgaben().length + ' offen');
  var h = '<div class="karte"><h3>Neue Wiedervorlage</h3>' +
    '<div class="feld"><label>Titel</label><input id="a_titel" placeholder="z. B. Angebot nachfassen"></div>' +
    '<div class="feld"><label>Fällig</label><input id="a_faellig" type="date" value="' + isoHeute() + '"></div>' +
    '<button class="knopf" id="a_add">＋ Wiedervorlage</button></div>';

  var heute = isoHeute();
  function zeile(x) {
    var ueber = !x.erledigt && x.faellig < heute;
    return '<div class="karte eng"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center">' +
      '<div><div style="font-weight:700' + (x.erledigt ? ';text-decoration:line-through;opacity:.6' : '') + '">' + E(x.titel) + '</div>' +
      '<div class="klein">' + datumDE(x.faellig) + (ueber ? ' · überfällig' : '') + '</div></div>' +
      '<div class="reihe" style="margin:0;width:auto">' +
      '<button class="knopf ' + (x.erledigt ? 'hell' : 'gruen') + ' klein" data-at="' + E(x.id) + '" style="width:auto;padding:4px 8px;margin:0">' + (x.erledigt ? 'wieder offen' : 'erledigt') + '</button>' +
      '<button class="knopf rot klein" data-aw="' + E(x.id) + '" style="width:auto;padding:4px 8px;margin:0">×</button>' +
      '</div></div></div>';
  }
  var off = S.aufgaben.filter(function (x) { return !x.erledigt; }).sort(function (a, b) { return String(a.faellig).localeCompare(String(b.faellig)); });
  var erl = S.aufgaben.filter(function (x) { return x.erledigt; });
  h += '<div class="karte"><h3>Offen (' + off.length + ')</h3>' + (off.length ? off.map(zeile).join('') : '<p class="klein">Nichts offen.</p>') + '</div>';
  if (erl.length) h += '<div class="karte"><h3>Erledigt (' + erl.length + ')</h3>' + erl.map(zeile).join('') + '</div>';
  document.getElementById('app').innerHTML = h;

  document.getElementById('a_add').onclick = function () {
    var t = document.getElementById('a_titel').value.trim();
    if (!t) { alert('Bitte einen Titel eingeben.'); return; }
    S.aufgaben.unshift({ id: uid(), titel: t, faellig: document.getElementById('a_faellig').value || isoHeute(),
                         erledigt: false, objektId: '', angebotId: '', rechnungId: '', vertragId: '', notiz: '' });
    if (!speichern()) { S.aufgaben.shift(); return; }
    route();
  };
  document.querySelectorAll('[data-at]').forEach(function (b) {
    b.onclick = function () {
      var id = b.getAttribute('data-at');
      var a0 = S.aufgaben.filter(function (x) { return x.id === id; })[0];
      if (!a0) return;
      a0.erledigt = !a0.erledigt;
      if (!speichern()) { a0.erledigt = !a0.erledigt; return; }
      route();
    };
  });
  document.querySelectorAll('[data-aw]').forEach(function (b) {
    b.onclick = function () {
      var altA = S.aufgaben;
      S.aufgaben = S.aufgaben.filter(function (x) { return x.id !== b.getAttribute('data-aw'); });
      if (!speichern()) { S.aufgaben = altA; return; }
      route();
    };
  });
}

function objektHistorieHtml(o) {
  var eintraege = [];
  S.angebote.forEach(function (a) {
    if (a.objektId !== o.id) return;
    var su = summeRechnen(a.positionen, (a.firma || S.firma).kleinunternehmer || a.reverse13b, a.rabatt && a.rabatt.prozent);
    eintraege.push({ d: a.datum, t: 'Angebot ' + a.nummer, s: euro(su.brutto) + (a.status ? ' · ' + a.status : ''), h: '#/angebot/' + a.id });
  });
  S.rechnungen.forEach(function (r) {
    if (r.objektId !== o.id) return;
    var su = summeRechnen(r.positionen, (r.firma || S.firma).kleinunternehmer || r.reverse13b, r.rabatt && r.rabatt.prozent);
    eintraege.push({ d: r.datum, t: 'Rechnung ' + r.nummer, s: euro(su.brutto) + (r.storniert ? ' · storniert' : ''), h: '#/rechnung/' + r.id });
  });
  S.protokolle.forEach(function (p) {
    if (p.objektId !== o.id) return;
    eintraege.push({ d: p.datum, t: (PROT_ART[p.art] || 'Protokoll'), s: (p.maengel || []).length ? (p.maengel.length + ' Mängel') : '', h: '#/protokoll/' + p.id });
  });
  S.vertraege.forEach(function (v) {
    if (v.objektId !== o.id) return;
    eintraege.push({ d: v.beginn, t: 'Vertrag: ' + v.titel, s: euro(v.pauschale) + ' / Monat', h: '#/vertrag/' + v.id });
  });
  if (!eintraege.length) return '<div class="karte"><h3>Historie</h3><p class="klein">Noch nichts zu diesem Objekt.</p>' +
    '<a class="knopf hell" href="#/protokoll/neu">＋ Protokoll</a></div>';
  eintraege.sort(function (a, b) { return String(b.d).localeCompare(String(a.d)); });
  return '<div class="karte"><h3>Historie (' + eintraege.length + ')</h3>' +
    eintraege.map(function (e) {
      return '<a class="zeile" href="' + E(e.h) + '"><div><div class="l">' + E(e.t) + '</div><div class="s">' + datumDE(e.d) + (e.s ? ' · ' + E(e.s) : '') + '</div></div><div class="r">›</div></a>';
    }).join('') +
    '<a class="knopf hell" href="#/protokoll/neu">＋ Protokoll</a></div>';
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
  routeSeite();
  var box = document.getElementById('app');
  if ((LADEFEHLER || LADEWARNUNG) && box && !box.querySelector('.ladefehler-warn')) {
    var d = document.createElement('div');
    d.className = 'ladefehler-warn';
    d.innerHTML = warnungLadefehler();
    box.insertBefore(d, box.firstChild);
    var nb = document.getElementById('ladefehler_neu');
    if (nb) nb.onclick = ladefehlerNeu;
  }
}
function ladefehlerNeu() {
  if (!confirm('Beschaedigte Daten verwerfen und leer neu anfangen? Die Kopie bleibt in localStorage.')) return;
  LADEFEHLER = null;
  if (!speichern()) return;
  location.reload();
}
function routeSeite() {
  var h = (location.hash || '#/').replace(/^#/, '');
  var t = h.split('/').filter(Boolean);
  if (!t.length) return viewStart();
  if (t[0] === 'rechnungen') return viewRechnungen();
  if (t[0] === 'offen') return viewOffen();
  if (t[0] === 'earchiv') return viewArchiv();
  if (t[0] === 'steuer') return viewSteuer();
  if (t[0] === 'aufgaben') return viewAufgaben();
  if (t[0] === 'vertraege') return viewVertraege();
  if (t[0] === 'vertrag') { if (t[1] === 'neu') return viewVertragForm(null); return viewVertragForm(t[1]); }
  if (t[0] === 'protokolle') return viewProtokolle();
  if (t[0] === 'protokoll') { if (t[1] === 'neu') return viewProtokollNeu(); return viewProtokoll(t[1]); }
  if (t[0] === 'serien') return viewSerien();
  if (t[0] === 'serie') { if (t[1] === 'neu') return viewSerieForm(null, t[2] || ''); return viewSerieForm(t[1]); }
  if (t[0] === 'kunden') return viewKunden();
  if (t[0] === 'kunde') return viewKundeForm(t[1] === 'neu' ? null : t[1]);
  if (t[0] === 'objekte') return viewObjekte();
  if (t[0] === 'objekt') return viewObjektForm(t[1] === 'neu' ? null : t[1]);
  if (t[0] === 'neu') return viewNeu();
  if (t[0] === 'leistungen') return viewLeistungen(t[1], t[2] === 'rechnung');
  if (t[0] === 'rechnung-neu') return viewRechnungNeu();
  if (t[0] === 'angebot') return viewAngebot(t[1]);
  if (t[0] === 'rechnung') return viewRechnung(t[1]);
  if (t[0] === 'agb') return viewAgb();
  if (t[0] === 'einstellungen') return viewEinstellungen();
  if (t[0] === 'assistent') { if (istIntern()) return viewAssistent(); location.hash = '#/'; return; }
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

// Test-Zugang (nur mit ?test=1 in der Adresse) – fuer die Pruefung ueber Chrome/CDP
if (/[?&]test=1/.test(location.search)) {
  window.__T = {
    S: function () { return S; },
    datenPruefen: datenPruefen,
    sicherungVorschau: sicherungVorschau,
    sicherungErstellen: sicherungErstellen,
    zweigPruefen: zweigPruefen,
    zweigAktuell: zweigAktuell,
    pdfBauen: pdfBauen,
    pdfMahnung: pdfMahnung,
    pdfProtokoll: pdfProtokoll,
    pdfVertrag: pdfVertrag,
    xrechnungBauen: xrechnungBauen,
    verschluesseln: verschluesseln,
    entschluesseln: entschluesseln,
    xmlKurzInfo: xmlKurzInfo,
    steuerCsv: steuerCsv,
    steuerWerte: steuerWerte
  };
}
})();
