import { describe, expect, it } from 'vitest';
import {
  analyzeCampusWeatherAndCommute,
  buildCampusTrafficMapsUrl,
  buildReturnHomeTrafficMapsUrl,
  determineSmartCommuteDirection,
  parseOpenMeteoResponse,
  resolveActiveCampusLocation,
} from '../src/lib/campusWeather';
import type { ClassSession } from '../src/types/models';

function makeSession(overrides: Partial<ClassSession> = {}): ClassSession {
  return {
    id: 's1',
    semesterKey: '20261',
    courseCode: 'ITEC2303',
    courseName: 'Phân tích dữ liệu',
    groupCode: 'IM2402',
    credits: 3,
    className: 'DH24IM02',
    dayOfWeek: 5,
    startPeriod: 7,
    periodCount: 5,
    date: '2026-12-17',
    startAt: '2026-12-17T13:00:00+07:00',
    endAt: '2026-12-17T17:30:00+07:00',
    room: 'NB.A209',
    isOnline: false,
    lecturer: 'H.H.Thiên',
    campusPreset: 'nha_be',
    gcalSyncStatus: 'synced',
    updatedAt: '2026-12-17T00:00:00Z',
    ...overrides,
  };
}

describe('campusWeather (Campus Coordinates, Open-Meteo Forecast & Commute Advisories)', () => {
  it('resolves exact OU campus coordinates from today in-person room prefix before default preset', () => {
    const loc = resolveActiveCampusLocation({
      campusPreset: 'nha_be',
      inPersonSessionsToday: [makeSession({ room: 'VTT.301', campusPreset: 'custom' })],
    });
    expect(loc.id).toBe('vo_van_tan');
    expect(loc.shortName).toBe('97 Võ Văn Tần');
    expect(buildCampusTrafficMapsUrl(loc)).toContain('layer=t');
  });

  it('triggers rain + rush-hour commute alerts matched to in-person class hours', () => {
    const forecast = parseOpenMeteoResponse('nha_be', {
      current: {
        temperature_2m: 32,
        apparent_temperature: 37,
        weather_code: 2,
        precipitation: 0,
        wind_speed_10m: 12,
      },
      hourly: {
        time: [
          '2026-12-17T12:00',
          '2026-12-17T13:00',
          '2026-12-17T17:00',
          '2026-12-17T18:00',
          '2026-12-18T08:00',
          '2026-12-18T16:00',
        ],
        temperature_2m: [33, 33, 28, 27, 27, 29],
        apparent_temperature: [38, 37, 30, 29, 29, 32],
        precipitation_probability: [15, 20, 80, 65, 20, 70],
        precipitation: [0, 0, 3.2, 1.5, 0, 2.4],
        weather_code: [2, 2, 81, 61, 1, 80],
        uv_index: [9, 8, 1, 0, 5, 2],
        wind_speed_10m: [12, 14, 20, 15, 10, 16],
      },
    });
    expect(forecast).not.toBeNull();

    const campus = resolveActiveCampusLocation({ campusPreset: 'nha_be' });
    const insight = analyzeCampusWeatherAndCommute({
      campus,
      forecast: forecast!,
      sessions: [makeSession()],
      now: new Date('2026-12-17T11:30:00+07:00'),
    });

    expect(insight.hasInPersonClassToday).toBe(true);
    expect(insight.advisories.some((a) => a.kind === 'rain' && a.title.includes('áo mưa'))).toBe(true);
    expect(insight.advisories.some((a) => a.kind === 'heat' && a.title.includes('áo khoác'))).toBe(true);
    expect(
      insight.advisories.some(
        (a) => a.kind === 'commute' && a.severity === 'alert' && a.title.includes('Mưa trùng giờ cao điểm'),
      ),
    ).toBe(true);
    expect(insight.tomorrowSummary).toContain(': Có khả năng mưa');
    expect(insight.tomorrowSummary).toContain('áo mưa');
  });

  it('skips rush-hour commute warning when all classes today are Online', () => {
    const forecast = parseOpenMeteoResponse('nha_be', {
      current: { temperature_2m: 29, apparent_temperature: 31, weather_code: 1, precipitation: 0, wind_speed_10m: 8 },
      hourly: {
        time: ['2026-12-17T13:00', '2026-12-17T17:00'],
        temperature_2m: [30, 29],
        apparent_temperature: [32, 31],
        precipitation_probability: [10, 15],
        precipitation: [0, 0],
        weather_code: [1, 2],
        uv_index: [5, 1],
        wind_speed_10m: [10, 10],
      },
    });
    const campus = resolveActiveCampusLocation({ campusPreset: 'nha_be' });
    const insight = analyzeCampusWeatherAndCommute({
      campus,
      forecast: forecast!,
      sessions: [makeSession({ isOnline: true, room: 'NBC_ONLINE001' })],
      now: new Date('2026-12-17T11:30:00+07:00'),
    });

    expect(insight.hasInPersonClassToday).toBe(false);
    expect(insight.advisories.some((a) => a.kind === 'commute')).toBe(false);
  });

  it('auto-switches traffic direction to return home during/after class and handles missing home address', () => {
    const session = makeSession({
      startAt: '2026-12-17T13:00:00+07:00',
      endAt: '2026-12-17T17:30:00+07:00',
    });
    const campus = resolveActiveCampusLocation({ campusPreset: 'nha_be' });

    // Before class -> to_campus
    expect(
      determineSmartCommuteDirection([session], new Date('2026-12-17T11:30:00+07:00')),
    ).toBe('to_campus');

    // During class / right after dismissal -> to_home
    expect(
      determineSmartCommuteDirection([session], new Date('2026-12-17T17:15:00+07:00')),
    ).toBe('to_home');
    expect(
      determineSmartCommuteDirection([session], new Date('2026-12-17T18:10:00+07:00')),
    ).toBe('to_home');

    // With saved home area -> routes to home with traffic layer
    const withHome = buildReturnHomeTrafficMapsUrl(campus, 'Ngã tư Hàng Xanh, TP.HCM', true);
    expect(withHome).toContain('destination=Ng%C3%A3');
    expect(withHome).toContain('layer=t');

    // Previewing return trip from home before class -> includes campus origin
    const previewReturn = buildReturnHomeTrafficMapsUrl(campus, 'Quận 7, TP.HCM', false);
    expect(previewReturn).toContain('origin=');
    expect(previewReturn).toContain('destination=Qu%E1%BA%ADn');

    // Without saved home area -> opens live traffic map centered on campus
    const noHome = buildReturnHomeTrafficMapsUrl(campus, '', true);
    expect(noHome).toContain(`@${campus.lat},${campus.lon}`);
    expect(noHome).toContain('!5m1!1e1');
  });

  it('does NOT trigger false rain alarm on sunny HCMC afternoons with 45-55% probability and 0.0mm rain', () => {
    const sunnyFalseAlarmForecast = parseOpenMeteoResponse('nha_be', {
      current: {
        temperature_2m: 32,
        apparent_temperature: 34,
        weather_code: 1,
        precipitation: 0,
        wind_speed_10m: 9,
      },
      hourly: {
        time: ['2026-12-17T13:00', '2026-12-17T14:00', '2026-12-17T15:00'],
        temperature_2m: [32, 33, 32],
        apparent_temperature: [34, 35, 34],
        precipitation_probability: [48, 52, 55],
        precipitation: [0, 0, 0.1],
        weather_code: [2, 80, 2],
        uv_index: [7, 7, 5],
        wind_speed_10m: [10, 11, 10],
      },
    });
    const campus = resolveActiveCampusLocation({ campusPreset: 'nha_be' });
    const insight = analyzeCampusWeatherAndCommute({
      campus,
      forecast: sunnyFalseAlarmForecast!,
      sessions: [],
      now: new Date('2026-12-17T13:00:00+07:00'),
    });
    expect(insight.advisories.some((a) => a.kind === 'rain')).toBe(false);
    expect(insight.advisories.some((a) => a.kind === 'heat')).toBe(false);
  });
});
