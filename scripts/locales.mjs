// Genera locales.json: sucursales de las cadenas que aparecen en ofertas.json, sacadas de OpenStreetMap.
// Lo corre GitHub Actions (ver .github/workflows/locales.yml). La app lo lee del mismo sitio,
// así la ubicación de quien la usa nunca sale del celular.
// Datos © colaboradores de OpenStreetMap, licencia ODbL.
import { writeFileSync } from 'node:fs';

// Zona: AMBA (Capital y Gran Buenos Aires). sur, oeste, norte, este.
const ZONA = { n: 'AMBA', bbox: [-35.10, -59.10, -34.30, -57.85] };

// clave → expresión que reconoce la cadena en brand o name (sin tildes, en minúscula)
const CADENAS = {
  dia: /^(supermercado )?dia( |$)/,
  coto: /^coto( |$)/,
  carrefour: /^carrefour/,
  changomas: /^(hiper |super )?chango ?mas/,
  josimar: /^josimar/,
  laanonima: /^la anonima/,
  mostaza: /^mostaza/,
  ypf: /^ypf/,
  shell: /^shell/,
  axion: /^axion/,
  puma: /^puma( energy)?$/,
};

const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[âàä]/g, 'a').toLowerCase().trim();

const nombres = 'D[ií]a|DIA|Coto|COTO|Carrefour|Chango ?M[aáâ]s|ChangoM[aáâ]s|Hiper ChangoM[aáâ]s|Josimar|La An[oó]nima|Mostaza|YPF|Shell|Axion|AXION|Puma';
const [s, w, n, e] = ZONA.bbox;
const q = `[out:json][timeout:180];
(
  nwr["brand"~"^(${nombres})",i](${s},${w},${n},${e});
  nwr["name"~"^(Supermercado )?(${nombres})",i]["shop"](${s},${w},${n},${e});
  nwr["name"~"^(${nombres})",i]["amenity"~"^(fuel|fast_food)$"](${s},${w},${n},${e});
);
out center tags;`;

const SERVIDORES = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

const espera = ms => new Promise(r => setTimeout(r, ms));
async function bajar() {
  for (let intento = 0; intento < 3; intento++) {
    for (const url of SERVIDORES) {
      try {
        const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'User-Agent': 'tusgastitos-locales/1.0 (+https://github.com/EzeRozen1202/tusgastitos)' } });
        const txt = await r.text();
        if (r.ok && txt.trim().startsWith('{')) return JSON.parse(txt);
        console.error(url, r.status, txt.replace(/\s+/g, ' ').slice(0, 300));
      } catch (x) { console.error(url, x.message); }
    }
    await espera(30000 * (intento + 1)); // los servidores públicos a veces están saturados
  }
  throw new Error('No pude bajar los datos de OpenStreetMap');
}

const d = await bajar();
const b = Object.fromEntries(Object.keys(CADENAS).map(k => [k, []]));
const vistos = new Set();
for (const el of d.elements) {
  const t = el.tags || {};
  const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
  if (lat == null) continue;
  const nom = norm(t.brand || t.name);
  const k = Object.keys(CADENAS).find(c => CADENAS[c].test(nom)) || Object.keys(CADENAS).find(c => CADENAS[c].test(norm(t.name)));
  if (!k) continue;
  const clave = k + Math.round(lat * 2000) + ',' + Math.round(lon * 2000); // evita repetidos a menos de ~50 m
  if (vistos.has(clave)) continue;
  vistos.add(clave);
  const dir = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ');
  b[k].push([+lat.toFixed(5), +lon.toFixed(5), dir]);
}

const out = { act: new Date().toISOString().slice(0, 10), zona: ZONA.n, fuente: '© colaboradores de OpenStreetMap (ODbL)', b };
writeFileSync(new URL('../locales.json', import.meta.url), JSON.stringify(out));
console.log(Object.entries(b).map(([k, v]) => `${k}: ${v.length}`).join('\n'));
