import { inferTemperatureUnit } from '@/modules/vital-signs';

/** `vital_signs` stores no unit. Staff enter °C, older rows hold °F, and body temperatures never overlap. */
export const temperatureLabel = (value: number | string | null | undefined) =>
  inferTemperatureUnit(Number(value)) === 'fahrenheit' ? '°F' : '°C';
