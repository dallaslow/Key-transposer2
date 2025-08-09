// --- Music utils ---
const NOTE_NAMES_SHARP = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
const NOTE_NAMES_FLAT  = ["C","Db","D","Eb","E","F","Gb","G","Ab","A","Bb","B"];
const ALL_KEYS_MAJOR = ["C","Db","D","Eb","E","F","Gb","G","Ab","A","Bb","B"];
const CHORD_REGEX = /\b([A-G](?:#|b)?(?:m|maj|min|dim|aug|sus(?:2|4)?|add\d+)?(?:\d+)?(?:b\d+|#\d+)?(?:\/?[A-G](?:#|b)?)?)(?![a-zA-Z])/g;

let useSharps = true;

function splitChord(ch) {
  const m = ch.match(/^([A-G](?:#|b)?)(.*?)(?:\/([A-G](?:#|b)?))?$/);
  if (!m) return null;
  const [, root, rest, bass] = m;
  return { root, rest: rest ?? "", bass: bass ?? null };
}

function transposeNote(note, semis, useSharpsLocal) {
  const iSharp = NOTE_NAMES_SHARP.indexOf(note);
  const iFlat  = NOTE_NAMES_FLAT.indexOf(note);
  const idx = iSharp !== -1 ? iSharp : iFlat;
  if (idx === -1) return note;
  const out = (idx + semis + 1200) % 12;
  return useSharpsLocal ? NOTE_NAMES_SHARP[out] : NOTE_NAMES_FLAT[out];
}

function transposeChord(ch, semis, useSharpsLocal) {
  const parts = splitChord(ch);
  if (!parts) return ch;
  const root = transposeNote(parts.root, semis, useSharpsLocal);
  const bass = parts.bass ? transposeNote(parts.bass, semis, useSharpsLocal) : null;
  return root + parts.rest + (bass ? `/${bass}` : "");
}

function keyToIndex(key) {
  const m = key.match(/^([A-G](?:#|b)?)(m?)$/);
  if (!m) return null;
  const tonic = m[1];
  const i = NOTE_NAMES_SHARP.indexOf(tonic);
  const j = i !== -1 ? i : NOTE_NAMES_FLAT.indexOf(tonic);
  return j !== -1 ? j : null;
}

function detectLikelyKey(text) {
  const counts = new Array(12).fill(0);
  const matches = text.matchAll(CHORD_REGEX);
  for (const m of matches) {
    const chord = m[1];
    const parts = splitChord(chord);
    if (!parts) continue;
    const idx = NOTE_NAMES_SHARP.indexOf(parts.root);
    const j = idx !== -1 ? idx : NOTE_NAMES_FLAT.indexOf(parts.root);
    if (j !== -1) counts[j]++;
  }
  let best = 0, bestIdx = 0;
  counts.forEach((c, i) => { if (c > best) { best = c; bestIdx = i; } });
  return { index: bestIdx, nameSharp: NOTE_NAMES_SHARP[bestIdx], nameFlat: NOTE_NAMES_FLAT[bestIdx] };
}

function transposeText(text, semis, useSharpsLocal) {
  return text.replace(CHORD_REGEX, (full) => transposeChord(full, semis, useSharpsLocal));
}

function updateOutput() {
  const raw = document.getElementById('raw').value;
  const fromKey = document.getElementById('fromKey').value;
  const toKey = document.getElementById('toKey').value;
  const a = keyToIndex(fromKey);
  const b = keyToIndex(toKey);
  const semis = (a == null || b == null) ? 0 : (b - a + 1200) % 12;
  const out = transposeText(raw, semis, useSharps);
  document.getElementById('out').textContent = out;
  document.getElementById('interval').textContent = semis;
  return { out, semis };
}

function initKeySelects() {
  const fromSel = document.getElementById('fromKey');
  const toSel = document.getElementById('toKey');
  ALL_KEYS_MAJOR.forEach(k => {
    const o1 = document.createElement('option'); o1.value = k; o1.textContent = k; fromSel.appendChild(o1);
    const o2 = document.createElement('option'); o2.value = k; o2.textContent = k; toSel.appendChild(o2);
  });
  fromSel.value = 'G';
  toSel.value = 'A';
}

async function handleFile(evt) {
  const f = evt.target.files?.[0];
  if (!f) return;
  if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
    const buf = await f.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
    let out = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      const strings = content.items.map(i => ('str' in i ? i.str : ''));
      out.push(strings.join(' '));
    }
    document.getElementById('raw').value = out.join('\\n\\n');
  } else {
    const reader = new FileReader();
    reader.onload = () => { document.getElementById('raw').value = String(reader.result ?? ''); updateOutput(); };
    reader.readAsText(f);
  }
  updateOutput();
}

function downloadTxt(filename, text) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function exportPDF() {
  const { out } = updateOutput();
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  doc.setFont('courier', 'normal');
  const margin = 54, maxWidth = 612 - margin*2, lineHeight = 14;
  const paragraphs = out.split(/\\n/);
  let y = margin;
  paragraphs.forEach((para) => {
    const lines = doc.splitTextToSize(para || ' ', maxWidth);
    lines.forEach((ln) => {
      if (y + lineHeight > 792 - margin) { doc.addPage(); doc.setFont('courier','normal'); y = margin; }
      doc.text(ln, margin, y);
      y += lineHeight;
    });
  });
  const toKey = document.getElementById('toKey').value || 'Unknown';
  doc.save(`transposed-${toKey}.pdf`);
}

function main() {
  initKeySelects();
  document.getElementById('file').addEventListener('change', handleFile);
  document.getElementById('raw').addEventListener('input', updateOutput);
  document.getElementById('fromKey').addEventListener('change', updateOutput);
  document.getElementById('toKey').addEventListener('change', updateOutput);
  document.getElementById('btnSharps').addEventListener('click', () => { useSharps = true; updateOutput(); });
  document.getElementById('btnFlats').addEventListener('click', () => { useSharps = false; updateOutput(); });
  document.getElementById('exportPDF').addEventListener('click', exportPDF);
  document.getElementById('downloadTxt').addEventListener('click', () => {
    const { out } = updateOutput();
    const toKey = document.getElementById('toKey').value || 'Unknown';
    downloadTxt(`transposed-${toKey}.txt`, out);
  });
  document.getElementById('detect').addEventListener('click', () => {
    const raw = document.getElementById('raw').value;
    const k = detectLikelyKey(raw);
    document.getElementById('fromKey').value = k.nameSharp;
    document.getElementById('detectMsg').textContent = `Likely key: ${k.nameSharp} / ${k.nameFlat}`;
    updateOutput();
  });
  updateOutput();
}

document.addEventListener('DOMContentLoaded', main);
