import type { CampusPresetId, ClassSession, CustomCampus } from '../types/models';
import { matchCustomCampusByRoom } from './campusPresets';
import { toLocalDateKey } from './dateUtils';

export interface CampusLocation {
  id: string;
  name: string;
  shortName: string;
  lat: number;
  lon: number;
  mapsQuery: string;
  rushNote: string;
}

export type WeatherIconKind = 'sun' | 'cloud' | 'rain' | 'storm';
export type AdvisorySeverity = 'alert' | 'warn' | 'info';
export type AdvisoryKind = 'rain' | 'heat' | 'cold' | 'commute';

export interface HourlyWeatherPoint {
  isoHour: string; // e.g. "2026-12-17T13:00"
  dateKey: string; // "2026-12-17"
  hour: number; // 0..23
  temp: number;
  apparentTemp: number;
  rainProb: number; // 0..100
  precipMm: number;
  weatherCode: number;
  uvIndex: number;
  windKmh: number;
}

export interface CampusWeatherForecast {
  campusId: string;
  fetchedAt: string;
  current: {
    temp: number;
    apparentTemp: number;
    weatherCode: number;
    precipMm: number;
    windKmh: number;
    conditionLabel: string;
    iconKind: WeatherIconKind;
  };
  hourly: HourlyWeatherPoint[];
}

export interface WeatherCommuteAdvisory {
  id: string;
  kind: AdvisoryKind;
  severity: AdvisorySeverity;
  title: string;
  detail: string;
  badge: string;
}

export type CommuteDirection = 'to_campus' | 'to_home';

export interface CampusWeatherInsight {
  campus: CampusLocation;
  forecast: CampusWeatherForecast;
  advisories: WeatherCommuteAdvisory[];
  tomorrowSummary: string | null;
  hourlyPreview: (HourlyWeatherPoint & { iconKind: WeatherIconKind })[];
  hasInPersonClassToday: boolean;
  recommendedDirection: CommuteDirection;
  hasSavedHomeAddress: boolean;
  toCampusUrl: string;
  toHomeUrl: string;
  aroundCampusTrafficUrl: string;
  trafficUrl: string;
  pushSummaryTitle: string;
  pushSummaryBody: string;
}

const KNOWN_CAMPUS_LOCATIONS: Record<string, CampusLocation> = {
  nha_be: {
    id: 'nha_be',
    name: 'Cơ sở Nhà Bè (Nhơn Đức)',
    shortName: 'CS Nhà Bè',
    lat: 10.6752,
    lon: 106.7049,
    mapsQuery: 'Trường Đại học Mở TP.HCM Cơ sở Nhơn Đức, Nhà Bè, TP.HCM',
    rushNote: 'Tuyến Nguyễn Hữu Thọ – Nguyễn Văn Linh hay ùn giờ cao điểm.',
  },
  ly_thuong_kiet: {
    id: 'ly_thuong_kiet',
    name: '283 Lý Thường Kiệt',
    shortName: '283 Lý Thường Kiệt',
    lat: 10.772,
    lon: 106.6581,
    mapsQuery: '283 Lý Thường Kiệt, Quận 10, TP.HCM',
    rushNote: 'Tuyến Lý Thường Kiệt – 3/2 dễ kẹt xe giờ tan tầm.',
  },
  vo_van_tan: {
    id: 'vo_van_tan',
    name: '97 Võ Văn Tần',
    shortName: '97 Võ Văn Tần',
    lat: 10.7764,
    lon: 106.6901,
    mapsQuery: '97 Võ Văn Tần, Quận 3, TP.HCM',
    rushNote: 'Khu vực trung tâm Quận 3 hay đông xe vào giờ cao điểm.',
  },
  ho_hao_hon: {
    id: 'ho_hao_hon',
    name: '35–37 Hồ Hảo Hớn',
    shortName: '35–37 Hồ Hảo Hớn',
    lat: 10.7615,
    lon: 106.6914,
    mapsQuery: '35-37 Hồ Hảo Hớn, Quận 1, TP.HCM',
    rushNote: 'Khu vực Trần Hưng Đạo – Cầu Ông Lãnh hay ùn giờ cao điểm.',
  },
  mai_thi_luu: {
    id: 'mai_thi_luu',
    name: '02 Mai Thị Lựu',
    shortName: '02 Mai Thị Lựu',
    lat: 10.7905,
    lon: 106.6975,
    mapsQuery: '02 Mai Thị Lựu, Quận 1, TP.HCM',
    rushNote: 'Khu vực Điện Biên Phủ – Nguyễn Bỉnh Khiêm hay đông xe giờ cao điểm.',
  },
  long_binh_tan: {
    id: 'long_binh_tan',
    name: 'CS Long Bình Tân (Đồng Nai)',
    shortName: 'CS Long Bình Tân',
    lat: 10.9036,
    lon: 106.8427,
    mapsQuery: 'Trường Đại học Mở TP.HCM Cơ sở Long Bình Tân, Đồng Nai',
    rushNote: 'Ngã tư Vũng Tàu – Quốc lộ 51 hay kẹt giờ cao điểm.',
  },
};

function matchKnownLocationByText(text: string): CampusLocation | null {
  const norm = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!norm) return null;
  if (norm.includes('nha be') || norm.includes('nhon duc') || /^nb\b|^nb\./.test(norm)) {
    return KNOWN_CAMPUS_LOCATIONS.nha_be;
  }
  if (norm.includes('ly thuong kiet') || norm.includes('283') || /^ltk/.test(norm)) {
    return KNOWN_CAMPUS_LOCATIONS.ly_thuong_kiet;
  }
  if (norm.includes('vo van tan') || norm.includes('97') || /^vtt/.test(norm)) {
    return KNOWN_CAMPUS_LOCATIONS.vo_van_tan;
  }
  if (norm.includes('ho hao hon') || /^hh/.test(norm)) {
    return KNOWN_CAMPUS_LOCATIONS.ho_hao_hon;
  }
  if (norm.includes('mai thi luu') || /^ml/.test(norm)) {
    return KNOWN_CAMPUS_LOCATIONS.mai_thi_luu;
  }
  if (norm.includes('long binh tan') || norm.includes('dong nai') || /^lbt|^dn/.test(norm)) {
    return KNOWN_CAMPUS_LOCATIONS.long_binh_tan;
  }
  return null;
}

/**
 * Resolves the exact OU campus location to check weather & traffic for:
 * 1) If there is an in-person class today (or next relevant session), match its room/campus first.
 * 2) Otherwise fall back to the user's configured default campusPreset / customCampuses.
 */
export function resolveActiveCampusLocation(params: {
  campusPreset: CampusPresetId;
  customCampuses?: CustomCampus[];
  inPersonSessionsToday?: ClassSession[];
}): CampusLocation {
  const { campusPreset, customCampuses = [], inPersonSessionsToday = [] } = params;

  // 1. Inspect today's first in-person class room prefix / preset
  for (const s of inPersonSessionsToday) {
    if (s.isOnline) continue;
    const roomMatch = matchKnownLocationByText(s.room || '');
    if (roomMatch) return roomMatch;

    const customMatch = matchCustomCampusByRoom(s.room || '', customCampuses);
    if (customMatch) {
      const knownFromCustom = matchKnownLocationByText(customMatch.name);
      if (knownFromCustom) {
        return {
          ...knownFromCustom,
          id: customMatch.id,
          name: customMatch.name,
          shortName: customMatch.name,
        };
      }
      return {
        id: customMatch.id,
        name: customMatch.name,
        shortName: customMatch.name,
        lat: KNOWN_CAMPUS_LOCATIONS.ly_thuong_kiet.lat,
        lon: KNOWN_CAMPUS_LOCATIONS.ly_thuong_kiet.lon,
        mapsQuery: `${customMatch.name}, TP.HCM`,
        rushNote: 'Chú ý tuyến đường quanh cơ sở vào giờ cao điểm.',
      };
    }

    if (s.campusPreset === 'nha_be') return KNOWN_CAMPUS_LOCATIONS.nha_be;
    if (s.campusPreset === 'ly_thuong_kiet') return KNOWN_CAMPUS_LOCATIONS.ly_thuong_kiet;
  }

  // 2. Match selected default campusPreset
  if (campusPreset === 'nha_be') return KNOWN_CAMPUS_LOCATIONS.nha_be;
  if (campusPreset === 'ly_thuong_kiet') return KNOWN_CAMPUS_LOCATIONS.ly_thuong_kiet;

  const customPreset = customCampuses.find((c) => c.id === campusPreset);
  if (customPreset) {
    const known = matchKnownLocationByText(customPreset.name);
    if (known) {
      return {
        ...known,
        id: customPreset.id,
        name: customPreset.name,
        shortName: customPreset.name,
      };
    }
    return {
      id: customPreset.id,
      name: customPreset.name,
      shortName: customPreset.name,
      lat: KNOWN_CAMPUS_LOCATIONS.ly_thuong_kiet.lat,
      lon: KNOWN_CAMPUS_LOCATIONS.ly_thuong_kiet.lon,
      mapsQuery: `${customPreset.name}, TP.HCM`,
      rushNote: 'Chú ý tuyến đường quanh cơ sở vào giờ cao điểm.',
    };
  }

  return KNOWN_CAMPUS_LOCATIONS.nha_be;
}

const HOME_ADDRESS_STORAGE_KEY = 'ou-track-home-address-v1';
type HomeAddressListener = (address: string) => void;
const homeAddressListeners = new Set<HomeAddressListener>();
let homeStorageBound = false;

export function loadHomeAddress(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(HOME_ADDRESS_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function saveHomeAddress(rawAddress: string): string {
  const clean = rawAddress.trim().slice(0, 140);
  if (typeof window !== 'undefined') {
    try {
      if (clean) window.localStorage.setItem(HOME_ADDRESS_STORAGE_KEY, clean);
      else window.localStorage.removeItem(HOME_ADDRESS_STORAGE_KEY);
    } catch {
      // Ignore storage quota errors
    }
  }
  for (const fn of homeAddressListeners) fn(clean);
  return clean;
}

export function subscribeHomeAddress(fn: HomeAddressListener): () => void {
  if (typeof window !== 'undefined' && !homeStorageBound) {
    homeStorageBound = true;
    window.addEventListener('storage', (ev) => {
      if (ev.key !== HOME_ADDRESS_STORAGE_KEY) return;
      const latest = loadHomeAddress();
      for (const listener of homeAddressListeners) listener(latest);
    });
  }
  homeAddressListeners.add(fn);
  return () => {
    homeAddressListeners.delete(fn);
  };
}

export function buildCampusTrafficMapsUrl(campus: CampusLocation): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    campus.mapsQuery,
  )}&travelmode=driving&layer=t`;
}

/**
 * Opens Google Maps centered directly on the OU campus with the live Traffic layer turned ON.
 * Useful when the student hasn't saved a home address yet and wants to inspect nearby red roads.
 */
export function buildAroundCampusTrafficMapsUrl(campus: CampusLocation): string {
  return `https://www.google.com/maps/@${campus.lat},${campus.lon},15z/data=!5m1!1e1`;
}

/**
 * Builds the return-home Google Maps Traffic URL:
 * - If homeAddress is set and student is currently at/leaving school, uses GPS current location -> home.
 * - If previewing return trip before arriving at school, uses campus -> home.
 * - If homeAddress is not set, opens live traffic layer around the campus.
 */
export function buildReturnHomeTrafficMapsUrl(
  campus: CampusLocation,
  homeAddress?: string,
  useCurrentAsOrigin = true,
): string {
  const cleanHome = (homeAddress ?? '').trim();
  if (!cleanHome) {
    return buildAroundCampusTrafficMapsUrl(campus);
  }
  const dest = encodeURIComponent(cleanHome);
  if (useCurrentAsOrigin) {
    return `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving&layer=t`;
  }
  const origin = encodeURIComponent(campus.mapsQuery);
  return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${dest}&travelmode=driving&layer=t`;
}

/**
 * Automatically switches between 'to_campus' (before class) and 'to_home'
 * (once class has started through 90 minutes after the last in-person class ends).
 */
export function determineSmartCommuteDirection(
  todayInPersonSessions: ClassSession[],
  now: Date = new Date(),
): CommuteDirection {
  if (todayInPersonSessions.length === 0) return 'to_campus';
  const sorted = [...todayInPersonSessions].sort((a, b) => a.startAt.localeCompare(b.startAt));
  const firstStartMs = new Date(sorted[0].startAt).getTime();
  const lastEndMs = Math.max(...sorted.map((s) => new Date(s.endAt).getTime()));
  const nowMs = now.getTime();
  if (Number.isNaN(firstStartMs) || Number.isNaN(lastEndMs)) return 'to_campus';

  if (nowMs >= firstStartMs && nowMs <= lastEndMs + 90 * 60_000) {
    return 'to_home';
  }
  return 'to_campus';
}

export function decodeWmoWeather(code: number): {
  label: string;
  iconKind: WeatherIconKind;
  isRainy: boolean;
} {
  if (code === 0) return { label: 'Trời quang', iconKind: 'sun', isRainy: false };
  if (code === 1 || code === 2) return { label: 'Ít mây', iconKind: 'sun', isRainy: false };
  if (code === 3) return { label: 'Nhiều mây', iconKind: 'cloud', isRainy: false };
  if (code === 45 || code === 48) return { label: 'Có sương nhẹ', iconKind: 'cloud', isRainy: false };
  if ((code >= 51 && code <= 57) || code === 61 || code === 80) {
    return { label: 'Mưa nhẹ', iconKind: 'rain', isRainy: true };
  }
  if (code === 63 || code === 81) {
    return { label: 'Mưa vừa', iconKind: 'rain', isRainy: true };
  }
  if (code === 65 || code === 66 || code === 67 || code === 82) {
    return { label: 'Mưa to', iconKind: 'rain', isRainy: true };
  }
  if (code >= 95) {
    return { label: 'Mưa giông', iconKind: 'storm', isRainy: true };
  }
  return { label: 'Mây rải rác', iconKind: 'cloud', isRainy: false };
}

const WEATHER_CACHE_KEY = 'ou-track-weather-cache-v1';
const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

interface CachedWeatherMap {
  [campusId: string]: CampusWeatherForecast;
}

export function readCachedCampusWeather(campusId: string): CampusWeatherForecast | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as CachedWeatherMap;
    return map[campusId] ?? null;
  } catch {
    return null;
  }
}

function writeCachedCampusWeather(forecast: CampusWeatherForecast): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(WEATHER_CACHE_KEY);
    const map: CachedWeatherMap = raw ? (JSON.parse(raw) as CachedWeatherMap) : {};
    map[forecast.campusId] = forecast;
    window.localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

interface OpenMeteoResponse {
  current?: {
    temperature_2m?: number;
    apparent_temperature?: number;
    weather_code?: number;
    precipitation?: number;
    wind_speed_10m?: number;
  };
  hourly?: {
    time?: string[];
    temperature_2m?: number[];
    apparent_temperature?: number[];
    precipitation_probability?: number[];
    precipitation?: number[];
    weather_code?: number[];
    uv_index?: number[];
    wind_speed_10m?: number[];
  };
}

export function parseOpenMeteoResponse(
  campusId: string,
  payload: OpenMeteoResponse,
  fetchedAtIso = new Date().toISOString(),
): CampusWeatherForecast | null {
  const cur = payload.current;
  const h = payload.hourly;
  if (!cur || !h || !Array.isArray(h.time) || h.time.length === 0) return null;

  const curCode = Number(cur.weather_code ?? 0);
  const decoded = decodeWmoWeather(curCode);

  const hourly: HourlyWeatherPoint[] = [];
  for (let i = 0; i < h.time.length; i++) {
    const iso = String(h.time[i] ?? '');
    const match = iso.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):/);
    if (!match) continue;
    hourly.push({
      isoHour: iso,
      dateKey: match[1],
      hour: Number(match[2]),
      temp: Math.round((Number(h.temperature_2m?.[i] ?? cur.temperature_2m ?? 30)) * 10) / 10,
      apparentTemp:
        Math.round((Number(h.apparent_temperature?.[i] ?? h.temperature_2m?.[i] ?? 30)) * 10) / 10,
      rainProb: Math.max(0, Math.min(100, Math.round(Number(h.precipitation_probability?.[i] ?? 0)))),
      precipMm: Math.max(0, Math.round(Number(h.precipitation?.[i] ?? 0) * 10) / 10),
      weatherCode: Number(h.weather_code?.[i] ?? 0),
      uvIndex: Math.max(0, Math.round(Number(h.uv_index?.[i] ?? 0) * 10) / 10),
      windKmh: Math.max(0, Math.round(Number(h.wind_speed_10m?.[i] ?? 0))),
    });
  }

  return {
    campusId,
    fetchedAt: fetchedAtIso,
    current: {
      temp: Math.round(Number(cur.temperature_2m ?? hourly[0]?.temp ?? 30)),
      apparentTemp: Math.round(Number(cur.apparent_temperature ?? cur.temperature_2m ?? 30)),
      weatherCode: curCode,
      precipMm: Math.max(0, Math.round(Number(cur.precipitation ?? 0) * 10) / 10),
      windKmh: Math.max(0, Math.round(Number(cur.wind_speed_10m ?? 0))),
      conditionLabel: decoded.label,
      iconKind: decoded.iconKind,
    },
    hourly,
  };
}

/**
 * Fetches free hourly forecast from Open-Meteo (zero API keys, zero cost) with 30-min local cache.
 */
export async function fetchCampusWeather(
  campus: CampusLocation,
  forceRefresh = false,
): Promise<CampusWeatherForecast | null> {
  const cached = readCachedCampusWeather(campus.id);
  if (!forceRefresh && cached) {
    const age = Date.now() - new Date(cached.fetchedAt).getTime();
    if (Number.isFinite(age) && age < WEATHER_CACHE_TTL_MS) {
      return cached;
    }
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return cached;
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${campus.lat}&longitude=${campus.lon}` +
    `&current=temperature_2m,apparent_temperature,weather_code,precipitation,wind_speed_10m` +
    `&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,uv_index,wind_speed_10m` +
    `&timezone=Asia%2FHo_Chi_Minh&forecast_days=2`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return cached;
    const data = (await res.json()) as OpenMeteoResponse;
    const parsed = parseOpenMeteoResponse(campus.id, data);
    if (parsed) {
      writeCachedCampusWeather(parsed);
      return parsed;
    }
    return cached;
  } catch {
    return cached;
  } finally {
    clearTimeout(timer);
  }
}

function formatHourLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

function getLocalHourMinute(iso: string): { hour: number; minute: number } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { hour: 7, minute: 0 };
  return { hour: d.getHours(), minute: d.getMinutes() };
}

/**
 * Meaningful tropical rain filter (prevents false rain alarms in HCMC when Open-Meteo shows
 * 45–55% convective probability with 0.0mm actual rainfall under bright sunshine).
 */
export function isMeaningfulRainPoint(
  pt: Pick<HourlyWeatherPoint, 'rainProb' | 'precipMm' | 'weatherCode'>,
): boolean {
  if (pt.weatherCode >= 95) return true; // Thunderstorm
  if (pt.precipMm >= 0.8) return true; // Real measurable rain (>= 0.8mm/h)
  return pt.rainProb >= 65 && pt.precipMm >= 0.2;
}

/**
 * Pure schedule-aware weather & commute advisory engine.
 * Combines Open-Meteo hourly forecast with today's/tomorrow's in-person classes.
 */
export function analyzeCampusWeatherAndCommute(params: {
  campus: CampusLocation;
  forecast: CampusWeatherForecast;
  sessions: ClassSession[];
  homeAddress?: string;
  now?: Date;
}): CampusWeatherInsight {
  const { campus, forecast, sessions, homeAddress = '', now = new Date() } = params;
  const cleanHome = homeAddress.trim();
  const todayKey = toLocalDateKey(now);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomorrowKey = toLocalDateKey(tomorrow);
  const currentHour = now.getHours();

  const todayInPerson = sessions
    .filter((s) => !s.deletedAt && s.date === todayKey && !s.isOnline)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));

  const recommendedDirection = determineSmartCommuteDirection(todayInPerson, now);
  const toCampusUrl = buildCampusTrafficMapsUrl(campus);
  const aroundCampusTrafficUrl = buildAroundCampusTrafficMapsUrl(campus);
  const toHomeUrl = buildReturnHomeTrafficMapsUrl(
    campus,
    cleanHome,
    recommendedDirection === 'to_home',
  );
  const trafficUrl = recommendedDirection === 'to_home' ? toHomeUrl : toCampusUrl;

  const tomorrowInPerson = sessions
    .filter((s) => !s.deletedAt && s.date === tomorrowKey && !s.isOnline)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));

  // Filter remaining hours of today (from current hour onward)
  const remainingTodayHours = forecast.hourly.filter(
    (pt) => pt.dateKey === todayKey && pt.hour >= currentHour,
  );
  // When no in-person class today, only scan the near 6-hour window instead of late night
  const nearTodayHours = remainingTodayHours.filter((pt) => pt.hour <= currentHour + 6);

  // Build commute target hours if student has in-person classes today (1h before start + 1h after dismissal)
  const commuteHourSet = new Set<number>();
  let hasRushHourCommute = false;

  for (const s of todayInPerson) {
    const start = getLocalHourMinute(s.startAt);
    const end = getLocalHourMinute(s.endAt);
    const startMins = start.hour * 60 + start.minute;
    const endMins = end.hour * 60 + end.minute;

    // Arrival & dismissal windows
    commuteHourSet.add(Math.max(0, start.hour - 1));
    commuteHourSet.add(start.hour);
    commuteHourSet.add(end.hour);
    commuteHourSet.add(Math.min(23, end.hour + 1));

    // HCMC peak rush windows: morning 06:45-08:15, evening 16:30-18:30
    if (
      (startMins >= 6 * 60 + 45 && startMins <= 8 * 60 + 15) ||
      (endMins >= 16 * 60 + 30 && endMins <= 18 * 60 + 30)
    ) {
      hasRushHourCommute = true;
    }
  }

  const relevantTodayHours =
    todayInPerson.length > 0
      ? remainingTodayHours.filter((pt) => commuteHourSet.has(pt.hour))
      : nearTodayHours;
  const checkPool = relevantTodayHours.length > 0 ? relevantTodayHours : nearTodayHours;

  const advisories: WeatherCommuteAdvisory[] = [];

  // 1. Rain Check (highest priority, calibrated to avoid sunny false alarms!)
  const rainyHours = checkPool.filter((pt) => isMeaningfulRainPoint(pt));
  let hasRainAlert = false;
  if (rainyHours.length > 0) {
    hasRainAlert = true;
    const peakRain = [...rainyHours].sort(
      (a, b) => b.precipMm - a.precipMm || b.rainProb - a.rainProb,
    )[0];
    const firstRain = rainyHours[0];
    const isStorm = peakRain.weatherCode >= 95 || peakRain.precipMm >= 4;
    const timeLabel =
      firstRain.hour === peakRain.hour
        ? `lúc ${formatHourLabel(peakRain.hour)}`
        : `từ ${formatHourLabel(firstRain.hour)} (mạnh nhất ${formatHourLabel(peakRain.hour)})`;

    advisories.push({
      id: `weather-rain-${todayKey}-${peakRain.hour}`,
      kind: 'rain',
      severity: isStorm || peakRain.precipMm >= 2.5 ? 'alert' : 'warn',
      badge: `Mưa ${peakRain.rainProb}%`,
      title: isStorm
        ? `Mưa giông ${timeLabel}, nhớ mang áo mưa`
        : `Có thể mưa ${peakRain.rainProb}% ${timeLabel}, nhớ mang áo mưa`,
      detail:
        todayInPerson.length > 0
          ? `Khung giờ đi/về tại ${campus.shortName} (~${peakRain.precipMm}mm). Nhớ bọc chống nước laptop.`
          : `Dự báo khu vực ${campus.shortName} (~${peakRain.precipMm}mm).`,
    });
  }

  // 2. Heat / High UV Check (only trigger on genuinely harsh UV >= 9 or apparent >= 37°C)
  const hotHours = checkPool.filter((pt) => pt.uvIndex >= 9 || pt.apparentTemp >= 37);
  if (hotHours.length > 0) {
    const peakHeat = [...hotHours].sort(
      (a, b) => b.apparentTemp - a.apparentTemp || b.uvIndex - a.uvIndex,
    )[0];
    advisories.push({
      id: `weather-heat-${todayKey}-${peakHeat.hour}`,
      kind: 'heat',
      severity: 'warn',
      badge: peakHeat.uvIndex >= 9 ? `UV ${Math.round(peakHeat.uvIndex)}` : `${Math.round(peakHeat.apparentTemp)}°C`,
      title: `Nắng gắt lúc ${formatHourLabel(peakHeat.hour)}, nhớ mang áo khoác chống nắng`,
      detail: `Cảm giác ~${Math.round(peakHeat.apparentTemp)}°C${peakHeat.uvIndex >= 8 ? `, UV ${Math.round(peakHeat.uvIndex)}` : ''} tại ${campus.shortName}.`,
    });
  }

  // 3. Chilly / Strong Wind Check
  const chillyHours = checkPool.filter((pt) => pt.temp <= 23 || pt.windKmh >= 30);
  if (chillyHours.length > 0) {
    const coolest = [...chillyHours].sort((a, b) => a.temp - b.temp || b.windKmh - a.windKmh)[0];
    advisories.push({
      id: `weather-cold-${todayKey}-${coolest.hour}`,
      kind: 'cold',
      severity: 'info',
      badge: `${Math.round(coolest.temp)}°C`,
      title: `Trời mát / gió lớn lúc ${formatHourLabel(coolest.hour)}, nhớ mang áo khoác`,
      detail: `~${Math.round(coolest.temp)}°C${coolest.windKmh >= 25 ? `, gió ${coolest.windKmh} km/h` : ''} tại ${campus.shortName}.`,
    });
  }

  // 4. Smart Commute & Rush-Hour Alert (only when student has in-person class today)
  if (todayInPerson.length > 0 && (hasRushHourCommute || hasRainAlert)) {
    const rainPlusRush = hasRainAlert && hasRushHourCommute;
    const isGoingHome = recommendedDirection === 'to_home';
    advisories.push({
      id: `commute-${todayKey}-${campus.id}-${recommendedDirection}`,
      kind: 'commute',
      severity: rainPlusRush ? 'alert' : 'info',
      badge: rainPlusRush ? 'Dễ kẹt nặng' : isGoingHome ? 'Giờ tan tầm' : 'Giờ cao điểm',
      title: isGoingHome
        ? rainPlusRush
          ? `Mưa trùng giờ tan tầm (${campus.shortName}), xem đường về`
          : `Giờ tan tầm từ ${campus.shortName}, xem đường né kẹt`
        : rainPlusRush
          ? `Mưa trùng giờ cao điểm, đi sớm 20p tới ${campus.shortName}`
          : `Giờ cao điểm tới ${campus.shortName}, đi sớm 10–15p`,
      detail: campus.rushNote,
    });
  }

  // 5. Tomorrow's concise weather line (for Evening Briefing & Tomorrow preview)
  const tomorrowDayHours = forecast.hourly.filter(
    (pt) => pt.dateKey === tomorrowKey && pt.hour >= 6 && pt.hour <= 20,
  );
  let tomorrowSummary: string | null = null;
  if (tomorrowDayHours.length > 0) {
    const minT = Math.round(Math.min(...tomorrowDayHours.map((p) => p.temp)));
    const maxT = Math.round(Math.max(...tomorrowDayHours.map((p) => p.temp)));
    const tomorrowRainy = tomorrowDayHours.filter((p) => isMeaningfulRainPoint(p));
    const peakTomRain = [...tomorrowRainy].sort(
      (a, b) => b.precipMm - a.precipMm || b.rainProb - a.rainProb,
    )[0];
    const peakTomUv = Math.max(...tomorrowDayHours.map((p) => p.uvIndex));

    let tip = 'Thời tiết dễ chịu.';
    if (peakTomRain) {
      tip = `Có khả năng mưa ${peakTomRain.rainProb}% lúc ${formatHourLabel(peakTomRain.hour)}, nhớ để sẵn áo mưa${tomorrowInPerson.length > 0 ? ' trong balo' : ''}!`;
    } else if (peakTomUv >= 9 || maxT >= 36) {
      tip = 'Nắng khá gắt, nhớ mang áo khoác chống nắng & nước uống.';
    } else if (minT <= 23) {
      tip = 'Sáng sớm hơi mát, nên mang thêm áo khoác nhẹ.';
    }
    tomorrowSummary = `${campus.shortName} (${minT}–${maxT}°C): ${tip}`;
  }

  // 6. Next 6 hours strip for Dashboard
  const hourlyPreview = forecast.hourly
    .filter((pt) => pt.dateKey > todayKey || (pt.dateKey === todayKey && pt.hour >= currentHour))
    .slice(0, 6)
    .map((pt) => ({
      ...pt,
      iconKind: decodeWmoWeather(pt.weatherCode).iconKind,
    }));

  // 7. Crisp Push Notification title/body for test & pre-class alerts
  const topAdv = advisories[0];
  const pushSummaryTitle = topAdv
    ? `🌦️ ${campus.shortName} (${forecast.current.temp}°C) • ${topAdv.badge}`
    : `☀️ Thời tiết ${campus.shortName}: ${forecast.current.temp}°C • ${forecast.current.conditionLabel}`;
  const pushSummaryBody = topAdv
    ? `${topAdv.title}\n${topAdv.detail}`
    : `Hiện tại ${forecast.current.temp}°C (${forecast.current.conditionLabel}), chưa có cảnh báo mưa hay nắng gắt tại ${campus.shortName}.`;

  return {
    campus,
    forecast,
    advisories,
    tomorrowSummary,
    hourlyPreview,
    hasInPersonClassToday: todayInPerson.length > 0,
    recommendedDirection,
    hasSavedHomeAddress: Boolean(cleanHome),
    toCampusUrl,
    toHomeUrl,
    aroundCampusTrafficUrl,
    trafficUrl,
    pushSummaryTitle,
    pushSummaryBody,
  };
}
