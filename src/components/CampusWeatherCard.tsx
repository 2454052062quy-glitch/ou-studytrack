import { useState, type FormEvent } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudLightning,
  CloudRain,
  ExternalLink,
  Home,
  MapPin,
  Navigation,
  RefreshCw,
  Sun,
  Thermometer,
  Umbrella,
  Wind,
  X,
} from 'lucide-react';
import {
  buildCampusTrafficMapsUrl,
  buildReturnHomeTrafficMapsUrl,
  isMeaningfulRainPoint,
  type CampusLocation,
  type CampusWeatherInsight,
  type CommuteDirection,
  type WeatherIconKind,
} from '../lib/campusWeather';

interface CampusWeatherCardProps {
  insight: CampusWeatherInsight | null;
  loading: boolean;
  activeCampus: CampusLocation;
  homeAddress: string;
  onSaveHomeAddress: (address: string) => void;
  onRefresh: () => void;
}

function WeatherGlyph({ kind, className = 'w-4 h-4' }: { kind: WeatherIconKind; className?: string }) {
  if (kind === 'storm') return <CloudLightning className={`${className} text-amber-400`} />;
  if (kind === 'rain') return <CloudRain className={`${className} text-sky-400`} />;
  if (kind === 'cloud') return <Cloud className={`${className} text-slate-300`} />;
  return <Sun className={`${className} text-amber-400`} />;
}

export function CampusWeatherCard({
  insight,
  loading,
  activeCampus,
  homeAddress,
  onSaveHomeAddress,
  onRefresh,
}: CampusWeatherCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [manualDir, setManualDir] = useState<CommuteDirection | null>(null);
  const [editingHome, setEditingHome] = useState(false);
  const [homeDraft, setHomeDraft] = useState(homeAddress);

  const campus = insight?.campus ?? activeCampus;
  const recommendedDir: CommuteDirection = insight?.recommendedDirection ?? 'to_campus';
  const activeDir: CommuteDirection = manualDir ?? recommendedDir;
  const cleanHome = homeAddress.trim();

  const toCampusUrl = insight?.toCampusUrl ?? buildCampusTrafficMapsUrl(campus);
  const toHomeUrl =
    insight?.toHomeUrl ??
    buildReturnHomeTrafficMapsUrl(campus, cleanHome, recommendedDir === 'to_home');

  const activeTrafficUrl = activeDir === 'to_home' ? toHomeUrl : toCampusUrl;
  const activeTrafficLabel =
    activeDir === 'to_home'
      ? cleanHome
        ? 'Đường về'
        : 'Kẹt xe'
      : 'Tới trường';

  const handleToggleDirection = () => {
    setManualDir(activeDir === 'to_campus' ? 'to_home' : 'to_campus');
  };

  const handleOpenHomeEditor = () => {
    setHomeDraft(homeAddress);
    setEditingHome(true);
    setExpanded(true);
  };

  const handleSubmitHome = (e: FormEvent) => {
    e.preventDefault();
    onSaveHomeAddress(homeDraft);
    setEditingHome(false);
  };

  const primaryAdvisory = insight?.advisories[0] ?? null;
  const extraAdvisoryCount = insight ? Math.max(0, insight.advisories.length - 1) : 0;

  return (
    <section className="px-3.5 py-3 sm:px-4 sm:py-3.5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2">
      {/* Strictly Single-Row Header: Never drops right controls abruptly onto a 2nd line */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-xl bg-sky-500/12 border border-sky-500/25 flex items-center justify-center shrink-0">
            {insight ? (
              <WeatherGlyph kind={insight.forecast.current.iconKind} className="w-5 h-5" />
            ) : (
              <Sun className="w-5 h-5 text-amber-400" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              {insight ? (
                <>
                  <span className="text-base font-extrabold text-white font-mono leading-none shrink-0">
                    {insight.forecast.current.temp}°C
                  </span>
                  <span className="hidden sm:inline text-xs font-medium text-slate-300 leading-none truncate">
                    {insight.forecast.current.conditionLabel}
                  </span>
                </>
              ) : (
                <span className="text-xs text-slate-400 truncate">
                  {loading ? 'Đang lấy thời tiết...' : 'Ngoại tuyến'}
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center gap-1 text-[11px] font-medium text-slate-400 min-w-0">
              <MapPin className="w-3 h-3 text-sky-400 shrink-0" />
              <span className="truncate">{campus.shortName}</span>
            </div>
          </div>
        </div>

        {/* Right Controls: Always stay strictly on 1 single row */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <a
            href={activeTrafficUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap transition"
          >
            {activeDir === 'to_home' ? (
              <Home className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Navigation className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{activeTrafficLabel}</span>
            <ExternalLink className="hidden sm:block w-3 h-3 opacity-80 shrink-0" />
          </a>

          <button
            type="button"
            onClick={handleToggleDirection}
            title={
              activeDir === 'to_campus'
                ? 'Đổi sang chiều từ trường về nhà'
                : 'Đổi sang chiều tới trường'
            }
            aria-label="Đổi chiều xem kẹt xe"
            className="p-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-sky-300 cursor-pointer shrink-0"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            aria-label={expanded ? 'Thu gọn thời tiết' : 'Xem chi tiết thời tiết'}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[11px] font-medium text-slate-300 whitespace-nowrap cursor-pointer shrink-0"
          >
            <span className="hidden sm:inline">{expanded ? 'Thu gọn' : 'Chi tiết'}</span>
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Optional single-line concise advisory strip when collapsed */}
      {!expanded && primaryAdvisory && (
        <div className="pt-1.5 border-t border-slate-800/70 flex items-center gap-1.5 text-[11px] min-w-0">
          <span
            className={`inline-flex items-center px-1.5 py-0.5 rounded font-semibold shrink-0 ${
              primaryAdvisory.severity === 'alert'
                ? 'bg-rose-500/15 text-rose-300'
                : primaryAdvisory.severity === 'warn'
                  ? 'bg-amber-500/15 text-amber-300'
                  : 'bg-sky-500/12 text-sky-300'
            }`}
          >
            {primaryAdvisory.badge}
          </span>
          <span className="text-slate-300 truncate flex-1 min-w-0">{primaryAdvisory.title}</span>
          {extraAdvisoryCount > 0 && (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="text-sky-400 font-semibold shrink-0 cursor-pointer"
            >
              +{extraAdvisoryCount}
            </button>
          )}
        </div>
      )}

      {/* Expandable Detail Drawer */}
      {expanded && (
        <div className="pt-2.5 border-t border-slate-800/80 space-y-2.5">
          {/* Quick Meta + Home Area + Refresh (full unobstructed info line + balanced controls) */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[11.5px] text-slate-300">
            <div className="leading-snug">
              {insight
                ? `${insight.forecast.current.conditionLabel} • Cảm giác ${insight.forecast.current.apparentTemp}°C • Gió ${insight.forecast.current.windKmh} km/h`
                : 'Chưa có dữ liệu dự báo'}
            </div>
            <div className="grid grid-cols-2 sm:flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleOpenHomeEditor}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 sm:py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[11px] text-sky-300 font-medium whitespace-nowrap cursor-pointer"
              >
                <Home className="w-3 h-3 shrink-0" />
                {cleanHome ? 'Đổi khu vực nhà' : 'Lưu khu vực nhà'}
              </button>
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                aria-label="Cập nhật thời tiết"
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 sm:py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-300 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 shrink-0 ${loading ? 'animate-spin text-sky-400' : ''}`} />
                Làm mới
              </button>
            </div>
          </div>

          {cleanHome && !editingHome && (
            <div className="text-[11px] text-slate-400 leading-snug break-words">
              Khu vực nhà đã lưu: <strong className="text-slate-200">{cleanHome}</strong>
            </div>
          )}

          {/* Inline Private Home Area Editor */}
          {editingHome && (
            <form
              onSubmit={handleSubmitHome}
              className="p-3 rounded-xl bg-slate-950 border border-sky-500/40 space-y-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-white flex items-center gap-1.5">
                  <Home className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  Khu vực nhà / phòng trọ (lưu riêng trên máy)
                </span>
                <button
                  type="button"
                  onClick={() => setEditingHome(false)}
                  className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Đóng"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={homeDraft}
                  onChange={(e) => setHomeDraft(e.target.value)}
                  placeholder="VD: Ngã tư Hàng Xanh, TP.HCM"
                  className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs sm:text-sm text-white placeholder:text-slate-500"
                />
                <div className="flex items-center gap-1.5 shrink-0">
                  {cleanHome && (
                    <button
                      type="button"
                      onClick={() => {
                        onSaveHomeAddress('');
                        setHomeDraft('');
                        setEditingHome(false);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-rose-300 text-xs font-medium cursor-pointer"
                    >
                      Xóa
                    </button>
                  )}
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Lưu
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Detailed Advisories (compact rows) */}
          {insight && insight.advisories.length > 0 && (
            <div className="space-y-1.5">
              {insight.advisories.map((adv) => {
                const cls =
                  adv.severity === 'alert'
                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                    : adv.severity === 'warn'
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                      : 'bg-sky-500/10 border-sky-500/25 text-sky-200';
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
                    className={`px-3 py-2 rounded-xl border flex items-start gap-2 text-xs ${cls}`}
                  >
                    <AdvIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold leading-snug">{adv.title}</div>
                      <p className="text-[11px] opacity-80 mt-0.5">{adv.detail}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Next 6 Hours Compact Strip */}
          {insight && insight.hourlyPreview.length > 0 && (
            <div className="grid grid-cols-6 gap-1.5">
              {insight.hourlyPreview.map((pt) => {
                const rainy = isMeaningfulRainPoint(pt);
                return (
                  <div
                    key={pt.isoHour}
                    className={`p-1.5 rounded-xl border text-center space-y-0.5 ${
                      rainy
                        ? 'bg-sky-500/15 border-sky-500/35'
                        : 'bg-slate-950 border-slate-800'
                    }`}
                  >
                    <div className="text-[10px] font-mono text-slate-400">
                      {String(pt.hour).padStart(2, '0')}h
                    </div>
                    <div className="flex justify-center">
                      <WeatherGlyph kind={pt.iconKind} className="w-3.5 h-3.5" />
                    </div>
                    <div className="text-xs font-bold font-mono text-white">
                      {Math.round(pt.temp)}°
                    </div>
                    <div
                      className={`text-[10px] font-mono ${
                        rainy ? 'text-sky-300 font-semibold' : 'text-slate-500'
                      }`}
                    >
                      {pt.rainProb}%
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
