import { useState, type FormEvent } from 'react';
import {
  ArrowLeftRight,
  Check,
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

function WeatherGlyph({ kind, className = 'w-5 h-5' }: { kind: WeatherIconKind; className?: string }) {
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
        ? 'Đường về nhà'
        : 'Kẹt xe quanh trường'
      : 'Tới trường';

  const handleToggleDirection = () => {
    setManualDir(activeDir === 'to_campus' ? 'to_home' : 'to_campus');
  };

  const handleOpenHomeEditor = () => {
    setHomeDraft(homeAddress);
    setEditingHome(true);
  };

  const handleSubmitHome = (e: FormEvent) => {
    e.preventDefault();
    onSaveHomeAddress(homeDraft);
    setEditingHome(false);
  };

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
                {campus.shortName}
              </span>
              {insight?.hasInPersonClassToday && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30">
                  {recommendedDir === 'to_home' ? 'Đang học / Sắp tan' : 'Có lịch tại phòng'}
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

        {/* Two-way Traffic Actions: Primary Go/Return Maps + Flip ⇄ + Home Area + Refresh */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <a
            href={activeTrafficUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap transition"
          >
            {activeDir === 'to_home' ? (
              <Home className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Navigation className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{activeTrafficLabel}</span>
            <ExternalLink className="w-3 h-3 opacity-80 shrink-0" />
          </a>
          <button
            type="button"
            onClick={handleToggleDirection}
            title={
              activeDir === 'to_campus'
                ? 'Đổi sang xem chiều từ trường về nhà'
                : 'Đổi sang xem chiều tới trường'
            }
            aria-label="Đổi chiều xem kẹt xe (Tới trường / Về nhà)"
            className="p-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-sky-300 cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleOpenHomeEditor}
            title={cleanHome ? `Khu vực nhà: ${cleanHome} (bấm để sửa)` : 'Lưu khu vực nhà để xem kẹt xe chiều về'}
            aria-label="Cài đặt khu vực nhà"
            className={`p-2 rounded-xl border cursor-pointer transition ${
              cleanHome
                ? 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                : 'bg-slate-950 hover:bg-slate-800 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Home className="w-3.5 h-3.5" />
          </button>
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

      {/* Inline Private Home Area Editor (100% local on device, never synced to Cloud) */}
      {editingHome ? (
        <form
          onSubmit={handleSubmitHome}
          className="p-3 rounded-xl bg-slate-950 border border-sky-500/40 space-y-2 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-white flex items-center gap-1.5">
              <Home className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              Khu vực nhà / phòng trọ (lưu riêng trên máy này)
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
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Chỉ cần nhập tên quận, ngã tư hoặc địa chỉ gần nhà (VD: <em>Ngã tư Hàng Xanh, Bình Thạnh</em> hoặc <em>Cầu Kênh Tẻ, Quận 7</em>). Khi đang học / sắp tan học, nút kẹt xe sẽ tự chuyển sang chiều về nhà!
          </p>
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
      ) : activeDir === 'to_home' && !cleanHome ? (
        <div className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-slate-400">
          <span>
            Đang mở bản đồ kẹt xe quanh <strong className="text-slate-200">{campus.shortName}</strong>.
          </span>
          <button
            type="button"
            onClick={handleOpenHomeEditor}
            className="text-sky-400 hover:text-sky-300 font-semibold whitespace-nowrap cursor-pointer"
          >
            + Lưu khu vực nhà để xem đường về →
          </button>
        </div>
      ) : cleanHome && activeDir === 'to_home' ? (
        <div className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="truncate">
            Chiều về: <strong className="text-slate-200">{cleanHome}</strong>
          </span>
          <button
            type="button"
            onClick={handleOpenHomeEditor}
            className="text-sky-400 hover:text-sky-300 font-medium shrink-0 cursor-pointer"
          >
            Đổi
          </button>
        </div>
      ) : null}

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
          Thời tiết quanh {campus.shortName} khá đẹp — không có cảnh báo mưa lớn hay nắng gắt trong các khung giờ tới.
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
