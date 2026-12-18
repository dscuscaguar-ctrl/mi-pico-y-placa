// restrictions.js — motor genérico. NO contiene reglas de ninguna ciudad: lee los JSON de /data.
//
// Esquema de ordinary-rules.json (resumen):
// {
//   "status": "VERIFIED" | "PENDING",          // solo VERIFIED permite dar un resultado
//   "validFrom": "YYYY-MM-DD", "validTo": "YYYY-MM-DD",   // vigencia del periodo
//   "source": { "name", "url", "publishedAt" },
//   "categories": {
//     "car" | "motorcycle": {
//       "digitSource": "lastDigit" | "firstDigit",
//       "activeWeekdays": [1..7],               // días en que hay restricción (1=lunes)
//       "digitsByWeekday": { "1": ["1","2"], ... },
//       "hours": [ { "start": "06:00", "end": "21:00" } ],
//       "appliesOnHolidays": true | false | null,   // null = no verificado
//       "exceptions": [ "texto" ]
//     }
//   }
// }
import { weekdayOfISO } from './dates.js';

export const VEHICLE_TYPES = { car: 'Carro particular', motorcycle: 'Moto' };
export const STATES = { RESTRICTED: 'RESTRICTED', FREE: 'FREE', UNKNOWN: 'UNKNOWN' };

export function normalizePlate(p) {
  return String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Formatos aceptados: ABC123 (carro) y ABC12D (moto). */
export function isValidPlate(p) {
  return /^[A-Z]{3}\d{3}$/.test(p) || /^[A-Z]{3}\d{2}[A-Z]$/.test(p);
}

/** Primer o último DÍGITO numérico de la placa (ignora letras). Ej: CTV24G -> último dígito = 4 */
export function plateDigit(plate, digitSource) {
  const digits = plate.match(/\d/g);
  if (!digits) return null;
  return digitSource === 'firstDigit' ? digits[0] : digits[digits.length - 1];
}

export function isWithinHours(hours, hhmm) {
  return (hours || []).some(h => hhmm >= h.start && hhmm < h.end);
}

function base(input, extra) {
  const { plate, vehicleType, dateISO, rules, verification } = input;
  return {
    dateISO, plate, vehicleType,
    type: 'ORDINARY',
    hours: [], exceptions: [], reasons: [], digit: null,
    source: rules?.source ?? null,
    dataState: verification?.state ?? 'PENDING',
    lastVerified: verification?.lastSuccessfulVerification ?? null,
    ...extra,
  };
}

const unknown = (input, reason) => base(input, { state: STATES.UNKNOWN, reasons: [reason] });

/**
 * Evalúa una placa en una fecha.
 * input: { plate, vehicleType, dateISO, rules, holidays: [{date,name}], specials: [...], verification }
 * Regla de seguridad: sin información verificada devuelve UNKNOWN, nunca FREE.
 */
export function evaluate(input) {
  const { vehicleType, dateISO, rules, holidays = [], specials = [] } = input;
  const plate = normalizePlate(input.plate);
  input = { ...input, plate };

  if (!isValidPlate(plate)) return unknown(input, 'Placa no válida');
  if (!rules || rules.status !== 'VERIFIED') return unknown(input, 'Reglas aún sin verificar con la fuente oficial');
  if (!rules.validFrom || !rules.validTo || dateISO < rules.validFrom || dateISO > rules.validTo) {
    return unknown(input, 'La fecha está fuera del periodo verificado');
  }
  const cat = rules.categories?.[vehicleType];
  if (!cat) return unknown(input, 'Tipo de vehículo sin reglas verificadas');

  const digit = plateDigit(plate, cat.digitSource);
  if (digit === null) return unknown(input, 'No se pudo leer el dígito de la placa');

  // 1) Restricciones especiales / regionales / temporales para esta fecha
  const todays = specials.filter(s => s.date === dateISO &&
    (!s.vehicleTypes || s.vehicleTypes.includes(vehicleType)));
  for (const s of todays) {
    if (s.verificationStatus !== 'VERIFIED') {
      return base(input, { digit, state: STATES.UNKNOWN, type: 'SPECIAL_PENDING',
        reasons: ['Posible restricción especial sin confirmar para esta fecha'] });
    }
  }
  for (const s of todays) {
    const sDigit = plateDigit(plate, s.digitSource || cat.digitSource);
    if (!s.digits || s.digits.includes(sDigit)) {
      return base(input, { digit, state: STATES.RESTRICTED,
        type: s.type === 'regional' ? 'REGIONAL' : 'TEMPORARY',
        hours: [{ start: s.start, end: s.end }],
        exceptions: s.exceptions || [], roads: s.roads || [],
        source: { name: s.sourceName || rules.source?.name, url: s.sourceUrl },
        reasons: [s.description || 'Restricción especial'] });
    }
  }

  // 2) Pico y placa ordinario
  const holiday = holidays.find(h => h.date === dateISO);
  if (holiday) {
    if (cat.appliesOnHolidays === true) { /* sigue a la evaluación normal */ }
    else if (cat.appliesOnHolidays === false) {
      return base(input, { digit, state: STATES.FREE, reasons: [`Festivo: ${holiday.name}`] });
    } else return unknown(input, 'No está verificado si el pico y placa aplica en festivos');
  }

  const wd = weekdayOfISO(dateISO);
  if (!cat.activeWeekdays?.includes(wd)) {
    return base(input, { digit, state: STATES.FREE, reasons: ['Sin restricción ordinaria este día de la semana'] });
  }
  const restrictedDigits = cat.digitsByWeekday?.[String(wd)];
  if (!restrictedDigits) return unknown(input, 'Faltan los dígitos verificados para este día');

  const restricted = restrictedDigits.includes(digit);
  return base(input, {
    digit,
    state: restricted ? STATES.RESTRICTED : STATES.FREE,
    hours: restricted ? cat.hours : [],
    exceptions: cat.exceptions || [],
    reasons: [restricted ? 'Dígito restringido hoy' : 'Dígito sin restricción hoy'],
  });
}

/** Banderas de calidad de datos para mostrar avisos en la interfaz. */
export function dataWarning(verification, now = new Date(), staleAfterHours = 48) {
  if (!verification || verification.state !== 'VERIFIED') {
    return 'Datos pendientes de verificación. No se puede confirmar la restricción.';
  }
  const t = Date.parse(verification.lastSuccessfulVerification);
  if (Number.isNaN(t) || (now.getTime() - t) / 3600000 > staleAfterHours) {
    return 'Datos desactualizados: la última verificación es antigua.';
  }
  return null;
}
