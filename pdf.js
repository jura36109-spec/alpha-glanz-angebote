/* pdf.js — kleiner PDF-Schreiber, ohne fremde Bibliothek.

   Warum selbst: das PDF muss offline im Geraet entstehen — ohne Netz, ohne CDN.
   Nur was wir brauchen: Text (Helvetica), Linien, Rechtecke, JPEG-Bilder, mehrere Seiten.

   Nach aussen: Millimeter, y von oben (wie ein Layout gedacht ist).
   Intern: Punkt (1 mm = 2,8346 pt), y von unten (wie PDF rechnet).
*/
(function (global) {
  'use strict';

  var PT = 2.834645669;            // 1 mm in Punkt
  var SEITE_B = 210, SEITE_H = 297; // A4 in mm

  // Zeichenbreiten Helvetica (AFM, 1/1000 em), ASCII 32..126
  var H_N = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,
             556,556,556,556,556,556,556,556,556,556,
             278,278,584,584,584,556,1015,
             667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,
             278,278,278,469,556,333,
             556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,
             334,260,334,584];
  var H_B = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,
             556,556,556,556,556,556,556,556,556,556,
             333,333,584,584,584,611,975,
             722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,
             333,278,333,584,556,333,
             556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,
             389,280,389,584];

  function breiteMm(str, groesse, fett) {
    var tab = fett ? H_B : H_N, sum = 0, i, c;
    str = String(str);
    for (i = 0; i < str.length; i++) {
      c = str.charCodeAt(i);
      if (c >= 32 && c <= 126) sum += tab[c - 32];
      else if (c === 0xE4 || c === 0xF6 || c === 0xFC || c === 0xC4 || c === 0xD6 || c === 0xDC) sum += 556;
      else sum += 556;
    }
    return sum / 1000 * groesse / PT;
  }

  // Zeichen ausserhalb von WinAnsi, die wir ersetzen koennen (Tuerkisch, Polnisch, ...)
  var ERSATZ = { 286:'G',287:'g',304:'I',305:'i',321:'L',322:'l',346:'C',347:'c',350:'S',351:'s',
                 352:'S',353:'s',377:'Z',378:'z',379:'Z',380:'z',323:'n',324:'N',261:'c',263:'C',
                 281:'E',282:'e',330:'O',331:'o',362:'U',363:'u' };

  // Zeichen fuer WinAnsi (PDF-Standardkodierung) sichern
  function winansi(s) {
    var out = '', i, c, ch;
    s = String(s);
    for (i = 0; i < s.length; i++) {
      ch = s.charAt(i); c = s.charCodeAt(i);
      if (c === 0x20AC) out += '\\200';        // €
      else if (c === 0x201E) out += '\\204';   // „
      else if (c === 0x201C) out += '\\223';   // “
      else if (c === 0x201D) out += '\\224';   // ”
      else if (c === 0x2013) out += '\\226';   // –
      else if (c === 0x2014) out += '\\227';   // —
      else if (c === 0x2026) out += '\\205';   // …
      else if (c === 0x2019) out += '\\222';   // ’
      else if (c === 0x2018) out += '\\221';   // ‘
      else if (c === 0x2022) out += '\\225';   // •
      else if (c === 0x2212) out += '\\226';   // Minuszeichen
      else if (c < 32 || (c >= 127 && c <= 159)) out += ' ';   // Steuerzeichen raus
      else if (c < 127) {
        if (ch === '(' || ch === ')' || ch === '\\') out += '\\' + ch;
        else out += ch;
      } else if (c < 256) out += '\\' + c.toString(8).padStart(3, '0');
      else if (ERSATZ[c]) out += ERSATZ[c];      // Şahin -> Sahin statt Fragezeichen
      else out += '?';
    }
    return out;
  }

  /** Bricht Text auf eine Breite um. Gibt die Zeilen zurueck. */
  function umbruch(text, maxBreite, groesse, fett) {
    var woerter = String(text).split(/\s+/), zeilen = [], zeile = '';
    for (var i = 0; i < woerter.length; i++) {
      var w = woerter[i];
      if (!w) continue;
      while (breiteMm(w, groesse, fett) > maxBreite && w.length > 1) {   // ueberlanges Wort hart trennen
        var n = w.length;
        while (n > 1 && breiteMm(w.slice(0, n), groesse, fett) > maxBreite) n--;
        if (zeile) { zeilen.push(zeile); zeile = ''; }
        zeilen.push(w.slice(0, n));
        w = w.slice(n);
      }
      var versuch = zeile ? zeile + ' ' + w : w;
      if (breiteMm(versuch, groesse, fett) <= maxBreite || !zeile) zeile = versuch;
      else { zeilen.push(zeile); zeile = w; }
    }
    if (zeile) zeilen.push(zeile);
    return zeilen.length ? zeilen : [''];
  }

  // ---- Bytes-Puffer -------------------------------------------------------
  function Puffer() { this.teile = []; this.len = 0; }
  Puffer.prototype.text = function (s) {
    var b = new Uint8Array(s.length), i;
    for (i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xFF;
    this.teile.push(b); this.len += b.length;
  };
  Puffer.prototype.bin = function (b) { this.teile.push(b); this.len += b.length; };
  Puffer.prototype.fertig = function () {
    var out = new Uint8Array(this.len), p = 0;
    for (var i = 0; i < this.teile.length; i++) { out.set(this.teile[i], p); p += this.teile[i].length; }
    return out;
  };

  // ---- Dokument -----------------------------------------------------------
  function Doc() {
    this.seiten = [];      // [[befehl, ...], ...]
    this.bilder = [];      // [{name, w, h, bytes}]
    this.seite = null;
  }

  Doc.prototype.neueSeite = function () {
    this.seite = [];
    this.seiten.push(this.seite);
    return this;
  };

  Doc.prototype.farbe = function (c) {
    this.seite.push(c[0] + ' ' + c[1] + ' ' + c[2] + ' rg');
    return this;
  };

  Doc.prototype.text = function (x, y, str, opt) {
    opt = opt || {};
    var g = opt.size || 10;
    var fett = !!opt.fett;
    var c = opt.farbe || [0, 0, 0];
    var s = String(str);
    var w = breiteMm(s, g, fett);
    var xm = x;
    if (opt.align === 'right') xm -= w;
    else if (opt.align === 'center') xm -= w / 2;
    this.seite.push(
      c[0] + ' ' + c[1] + ' ' + c[2] + ' rg BT /' + (fett ? 'F2' : 'F1') + ' ' + g + ' Tf ' +
      (xm * PT).toFixed(2) + ' ' + ((SEITE_H - y) * PT).toFixed(2) + ' Td (' + winansi(s) + ') Tj ET'
    );
    return this;
  };

  /** Mehrzeiliger Text. Gibt die y-Position nach dem letzten Block zurueck. */
  Doc.prototype.absatz = function (x, y, str, opt) {
    opt = opt || {};
    var g = opt.size || 10;
    var zl = umbruch(str, opt.breite || 100, g, !!opt.fett);
    var lh = opt.zeilenhoehe || g * 0.42;   // mm pro Zeile
    for (var i = 0; i < zl.length; i++) this.text(x, y + i * lh, zl[i], opt);
    return y + zl.length * lh;
  };

  Doc.prototype.linie = function (x1, y1, x2, y2, opt) {
    opt = opt || {};
    var c = opt.farbe || [0, 0, 0];
    this.seite.push(
      c[0] + ' ' + c[1] + ' ' + c[2] + ' RG ' + (opt.dicke || 0.3) + ' w ' +
      (x1 * PT).toFixed(2) + ' ' + ((SEITE_H - y1) * PT).toFixed(2) + ' m ' +
      (x2 * PT).toFixed(2) + ' ' + ((SEITE_H - y2) * PT).toFixed(2) + ' l S'
    );
    return this;
  };

  Doc.prototype.balken = function (x, y, w, h, farbe) {
    var c = farbe || [0, 0, 0];
    this.seite.push(
      c[0] + ' ' + c[1] + ' ' + c[2] + ' rg ' +
      (x * PT).toFixed(2) + ' ' + ((SEITE_H - y - h) * PT).toFixed(2) + ' ' +
      (w * PT).toFixed(2) + ' ' + (h * PT).toFixed(2) + ' re f'
    );
    return this;
  };

  Doc.prototype.rahmen = function (x, y, w, h, farbe, dicke) {
    var c = farbe || [0, 0, 0];
    this.seite.push(
      c[0] + ' ' + c[1] + ' ' + c[2] + ' RG ' + (dicke || 0.3) + ' w ' +
      (x * PT).toFixed(2) + ' ' + ((SEITE_H - y - h) * PT).toFixed(2) + ' ' +
      (w * PT).toFixed(2) + ' ' + (h * PT).toFixed(2) + ' re S'
    );
    return this;
  };

  Doc.prototype.bildHinzufuegen = function (name, bytes, w, h) {
    this.bilder.push({ name: name, bytes: bytes, w: w, h: h });
    return this;
  };

  Doc.prototype.bild = function (name, x, y, w, h) {
    var nr = 0;
    for (var i = 0; i < this.bilder.length; i++) if (this.bilder[i].name === name) { nr = i + 1; break; }
    if (!nr) return this;
    this.seite.push(
      'q ' + (w * PT).toFixed(2) + ' 0 0 ' + (h * PT).toFixed(2) + ' ' +
      (x * PT).toFixed(2) + ' ' + ((SEITE_H - y - h) * PT).toFixed(2) + ' cm /Im' + nr + ' Do Q'
    );
    return this;
  };

  // ---- Datei bauen --------------------------------------------------------
  Doc.prototype.daten = function () {
    var nSeiten = this.seiten.length;
    var bilderAnzahl = this.bilder.length;
    var basis = 5 + bilderAnzahl;                // erste Seitenobjekt-Nummer
    var bau = [];

    bau[1] = function (o) { o.text('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'); };

    var kids = [];
    for (var i = 0; i < nSeiten; i++) kids.push((basis + i * 2) + ' 0 R');
    bau[2] = function (o) {
      o.text('2 0 obj\n<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + nSeiten + ' >>\nendobj\n');
    };
    bau[3] = function (o) { o.text('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n'); };
    bau[4] = function (o) { o.text('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n'); };

    for (i = 0; i < this.bilder.length; i++) {
      (function (b, nr) {
        bau[nr] = function (o) {
          o.text(nr + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + b.w + ' /Height ' + b.h +
            ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + b.bytes.length + ' >>\nstream\n');
          o.bin(b.bytes);
          o.text('\nendstream\nendobj\n');
        };
      })(this.bilder[i], 5 + i);
    }

    for (i = 0; i < nSeiten; i++) {
      (function (nrSeite, nrInhalt, befehle) {
        var bildRefs = '';
        for (var k = 0; k < bilderAnzahl; k++) bildRefs += ' /Im' + (k + 1) + ' ' + (5 + k) + ' 0 R';
        bau[nrSeite] = function (o) {
          o.text(nrSeite + ' 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
            (SEITE_B * PT).toFixed(2) + ' ' + (SEITE_H * PT).toFixed(2) +
            '] /Contents ' + nrInhalt + ' 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >>' +
            (bildRefs ? ' /XObject <<' + bildRefs + ' >>' : '') + ' >> >>\nendobj\n');
        };
        bau[nrInhalt] = function (o) {
          var strom = befehle.join('\n');
          o.text(nrInhalt + ' 0 obj\n<< /Length ' + strom.length + ' >>\nstream\n' + strom + '\nendstream\nendobj\n');
        };
      })(basis + i * 2, basis + i * 2 + 1, this.seiten[i]);
    }
    var out = new Puffer();
    out.text('%PDF-1.4\n');
    out.bin(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));

    var gesamt = basis + nSeiten * 2 - 1;
    var offsets = [];
    for (var n = 1; n <= gesamt; n++) {
      offsets[n] = out.len;
      bau[n](out);
    }

    var xrefPos = out.len;
    var xref = 'xref\n0 ' + (gesamt + 1) + '\n0000000000 65535 f \n';
    for (n = 1; n <= gesamt; n++) xref += String(offsets[n]).padStart(10, '0') + ' 00000 n \n';
    out.text(xref);
    out.text('trailer\n<< /Size ' + (gesamt + 1) + ' /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF\n');

    return out.fertig();
  };

  global.PdfDoc = Doc;
  global.pdfBreiteMm = breiteMm;
  global.pdfUmbruch = umbruch;

})(typeof window !== 'undefined' ? window : globalThis);
