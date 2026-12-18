// dates.js — todas las fechas se calculan en hora de Bogotá (America/Bogota, UTC-5, sin horario de verano).
export const TZ = 'America/Bogota';

const WD = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** Devuelve {iso:'2026-12-18', hhmm:'14:05', weekday:5} para un instante, en hora de Bogotá. weekday: 1=lunes ... 7=domingo */
export function bogotaParts(date = new Date()) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
  });
  const p = Object.fromEntries(f.formatToParts(date).map(x => [x.type, x.value]));
  return {
    iso: `${p.year}-${p.month}-${p.day}`,
    hhmm: `${p.hour}:${p.minute}`,
    weekday: WD[p.weekday],
  };
}

/** Suma días a una fecha ISO (YYYY-MM-DD) sin usar zonas horarias (evita errores de cambio de día). */
export function addDaysISO(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Día de la semana de una fecha ISO: 1=lunes ... 7=domingo */
export function weekdayOfISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=domingo
  return js === 0 ? 7 : js;
}

/** "viernes, 18 de diciembre de 2026" */
export function formatLongES(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** "vie 18 dic" */
export function formatShortES(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short',
  }).format(new Date(Date.UTC(y, m - 1, d))).replace(/\./g, '');
}

/** Días completos transcurridos entre un timestamp ISO y ahora. */
export function ageInHours(isoTimestamp, now = new Date()) {
  const t = Date.parse(isoTimestamp);
  if (Number.isNaN(t)) return Infinity;
  return (now.getTime() - t) / 3600000;
}
