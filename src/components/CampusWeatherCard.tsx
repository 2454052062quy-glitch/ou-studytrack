import {
  Cloud,
  CloudLightning,
  CloudRain,
  ExternalLink,
  MapPin,
  Navigation,
  RefreshCw,
  Sun,
  Thermometer,
  Umbrella,
  Wind,
} from 'lucide-react';
import type { CampusWeatherInsight, WeatherIconKind } from '../lib/campusWeather';

interface CampusWeatherCardProps {
  insight: CampusWeatherInsight | null;
  loading: boolean;
  campusNameFallback: string;
  trafficUrlFallback: string;
  onRefresh: () => void;
}

function WeatherGlyph({ kind, className = 'w-5 h-5' }: { kind: WeatherIconKind; className?: string }) {
  if (kind === 'storm') return <CloudLightning className={`${className} text-amber-400`} />;
  if (kind === 'rain') return <CloudRain className={`${className} text-sky-400`} />;
  if (kind === 'cloud') return <Cloud className={`${className} text-slate-300`} />;
  return <Sun className={`${className} text-amber-400`} />;
}

export function CampusWeatherCard({
  insight,
  loading,
  campusNameFallback,
  trafficUrlFallback,
  onRefresh,
}: CampusWeatherCardProps) {
  const campusName = insight?.campus.shortName ?? campusNameFallback;
  const trafficUrl = insight?.trafficUrl ?? trafficUrlFallback;

  return (
    <section className="p-4 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3.5">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0">
            {insight ? (
              <WeatherGlyph kind={insight.forecast.current.iconKind} className="w-6 h-6" />
            ) : (
              <Sun className="w-6 h-6 text-amber-400" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs font-bold text-white">
                <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                {campusName}
              </span>
              {insight?.hasInPersonClassToday && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30">
                  Có lịch tại phòng
                </span>
              )}
            </div>

            {insight ? (
              <div className="mt-0.5 space-y-0.5">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-lg font-extrabold text-white font-mono">
                    {insight.forecast.current.temp}°C
                  </span>
                  <span className="text-xs font-medium text-slate-300">
                    {insight.forecast.current.conditionLabel}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">
                  Cảm giác {insight.forecast.current.apparentTemp}°C • Gió{' '}
                  {insight.forecast.current.windKmh} km/h
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-400 mt-0.5">
                {loading
                  ? 'Đang lấy dự báo thời tiết khu vực cơ sở...'
                  : 'Chưa có dữ liệu thời tiết (mạng ngoại tuyến).'}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <a
            href={trafficUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition"
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>Xem kẹt xe</span>
            <ExternalLink className="w-3 h-3 opacity-80" />
          </a>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            title="Cập nhật thời tiết ngay"
            aria-label="Cập nhật thời tiết"
            className="p-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-sky-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Actionable Advisories (Raincoat / Jacket / Rush-hour Commute) */}
      {insight && insight.advisories.length > 0 ? (
        <div className="space-y-2">
          {insight.advisories.map((adv) => {
            const cls =
              adv.severity === 'alert'
                ? 'bg-rose-500/12 border-rose-500/35 text-rose-200'
                : adv.severity === 'warn'
                  ? 'bg-amber-500/12 border-amber-500/35 text-amber-200'
                  : 'bg-sky-500/10 border-sky-500/30 text-sky-200';
            const AdvIcon =
              adv.kind === 'rain'
                ? Umbrella
                : adv.kind === 'heat'
                  ? Thermometer
                  : adv.kind === 'cold'
                    ? Wind
                    : Navigation;

            return (
              <div
                key={adv.id}
                className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs ${cls}`}
              >
                <AdvIcon className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold leading-snug">{adv.title}</div>
                  <p className="text-[11px] opacity-85 mt-0.5 leading-relaxed">{adv.detail}</p>
                </div>
              </div>
            );
          })}
        </div>
      ) : insight ? (
        <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300">
          Thời tiết quanh {campusName} khá đẹp — không có cảnh báo mưa lớn hay nắng gắt trong các khung giờ tới.
        </div>
      ) : null}

      {/* Next 6 Hours Compact Strip */}
      {insight && insight.hourlyPreview.length > 0 && (
        <div className="grid grid-cols-6 gap-1.5 pt-1">
          {insight.hourlyPreview.map((pt) => {
            const rainy = pt.rainProb >= 45 || pt.precipMm >= 0.4;
            return (
              <div
                key={pt.isoHour}
                className={`p-2 rounded-xl border text-center space-y-1 ${
                  rainy
                    ? 'bg-sky-500/15 border-sky-500/35'
                    : 'bg-slate-950 border-slate-800'
                }`}
              >
                <div className="text-[10.5px] font-mono text-slate-400">
                  {String(pt.hour).padStart(2, '0')}h
                </div>
                <div className="flex justify-center">
                  <WeatherGlyph kind={pt.iconKind} className="w-4 h-4" />
                </div>
                <div className="text-xs font-bold font-mono text-white">
                  {Math.round(pt.temp)}°
                </div>
                <div
                  className={`text-[10px] font-mono font-semibold ${
                    rainy ? 'text-sky-300' : 'text-slate-500'
                  }`}
                >
                  {pt.rainProb}%
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
