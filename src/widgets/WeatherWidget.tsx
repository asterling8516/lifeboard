import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Droplets,
  MapPin,
  RefreshCw,
  Search,
  Sun,
  Wind,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import { useDashboardContextBus } from '../state/contextBus';
import type {
  GeoLocationResult,
  WeatherForecastResult,
  WeatherWidgetConfig,
} from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

function describeWmoCode(code: number): { label: string; Icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }> } {
  if (code === 0) return { label: 'Clear Sky', Icon: Sun };
  if (code <= 3) return { label: 'Partly Cloudy', Icon: Cloud };
  if (code === 45 || code === 48) return { label: 'Foggy', Icon: CloudFog };
  if (code >= 51 && code <= 57) return { label: 'Drizzle', Icon: CloudDrizzle };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { label: 'Rain', Icon: CloudRain };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: 'Snow', Icon: CloudSnow };
  if (code >= 95) return { label: 'Thunderstorm', Icon: CloudLightning };
  return { label: 'Cloudy', Icon: Cloud };
}

export const WeatherWidget: React.FC<WidgetComponentProps<WeatherWidgetConfig>> = ({
  widget,
  config,
}) => {
  const [data, setData] = useState<WeatherForecastResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  const loadWeather = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await bridge.fetchWeather({
        latitude: config.latitude,
        longitude: config.longitude,
        locationName: config.locationName,
        units: config.units,
      });
      setData(res);
      const unitSym = res.units === 'imperial' ? '°F' : '°C';
      const windUnit = res.units === 'imperial' ? 'mph' : 'km/h';
      const cond = describeWmoCode(res.current.weatherCode).label;
      const forecastLines = res.daily.slice(0, 5).map((d) => {
        const dayName = new Date(d.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' });
        return `${dayName}: ${describeWmoCode(d.weatherCode).label}, ${d.tempMin}–${d.tempMax}${unitSym} (${d.precipProbability}% precip)`;
      });
      publishSnapshot({
        widgetId: widget.id,
        widgetType: 'weather',
        title: widget.title,
        updatedAt: new Date(res.fetchedAt).toLocaleTimeString(),
        summary: [
          `Location: ${res.locationName}`,
          `Current: ${res.current.temperature}${unitSym} (feels like ${res.current.apparentTemperature}${unitSym}), ${cond}`,
          `Humidity: ${res.current.humidity}%, Wind: ${res.current.windSpeed} ${windUnit}`,
          `5-day outlook: ${forecastLines.join(' | ')}`,
        ].join('\n'),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load weather');
    } finally {
      setLoading(false);
    }
  }, [config.latitude, config.longitude, config.locationName, config.units, publishSnapshot, widget.id, widget.title]);

  useEffect(() => {
    void loadWeather();
    const interval = window.setInterval(
      () => void loadWeather(),
      Math.max(5, config.refreshMinutes || 15) * 60000
    );
    return () => window.clearInterval(interval);
  }, [loadWeather, config.refreshMinutes]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  if (error && !data) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="status-inline error">
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void loadWeather()}>
          <RefreshCw size={13} /> Retry
        </button>
      </div>
    );
  }

  if (!data) {
    return <div style={{ color: 'var(--text-secondary)', fontSize: '0.86rem' }}>Loading weather for {config.locationName}...</div>;
  }

  const unitSym = data.units === 'imperial' ? '°F' : '°C';
  const windUnit = data.units === 'imperial' ? 'mph' : 'km/h';
  const { label: condLabel, Icon: CondIcon } = describeWmoCode(data.current.weatherCode);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="weather-hero">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 50,
              height: 50,
              borderRadius: 15,
              background: 'var(--accent-soft)',
              color: 'var(--accent)',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            <CondIcon size={28} />
          </div>
          <div>
            <div className="weather-temp">
              {data.current.temperature}
              <span style={{ fontSize: '0.52em', fontWeight: 500, opacity: 0.75 }}>{unitSym}</span>
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 5 }}>
              <MapPin size={12} style={{ color: 'var(--accent)' }} />
              <span>{data.locationName}</span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <strong style={{ color: 'var(--text-primary)' }}>{condLabel}</strong>
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              style={{ width: 24, height: 24 }}
              onClick={() => void loadWeather()}
              disabled={loading}
              title="Refresh weather"
              aria-label="Refresh weather"
            >
              <RefreshCw size={12} />
            </button>
          </div>
          <div>Feels like {data.current.apparentTemperature}{unitSym}</div>
          <div style={{ display: 'flex', gap: 10 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
              <Droplets size={12} /> {data.current.humidity}%
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
              <Wind size={12} /> {data.current.windSpeed} {windUnit}
            </span>
          </div>
        </div>
      </div>

      {config.showHourly && data.hourly.length > 0 ? (
        <div className="weather-hourly-strip" aria-label="Hourly forecast">
          {data.hourly.slice(0, 8).map((h) => {
            const hr = new Date(h.time).toLocaleTimeString(undefined, { hour: 'numeric' });
            const { Icon } = describeWmoCode(h.weatherCode);
            return (
              <div key={h.time} className="weather-hour-chip">
                <span style={{ color: 'var(--text-muted)' }}>{hr}</span>
                <Icon size={15} style={{ color: 'var(--accent)' }} />
                <strong>{h.temperature}°</strong>
                {h.precipProbability > 15 ? (
                  <span style={{ fontSize: '0.68rem', color: '#38bdf8' }}>{h.precipProbability}%</span>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {config.showDaily && data.daily.length > 0 ? (
        <div className="item-list" style={{ gap: 5 }}>
          {data.daily.slice(0, 5).map((d, idx) => {
            const dayName =
              idx === 0
                ? 'Today'
                : new Date(d.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' });
            const { Icon, label } = describeWmoCode(d.weatherCode);
            return (
              <div
                key={d.date}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '52px 24px 1fr auto',
                  alignItems: 'center',
                  gap: 8,
                  padding: '5px 8px',
                  borderRadius: 9,
                  background: 'rgba(var(--surface-2-rgb), 0.35)',
                  fontSize: '0.8rem',
                }}
              >
                <span style={{ fontWeight: idx === 0 ? 650 : 500 }}>{dayName}</span>
                <Icon size={14} style={{ color: 'var(--accent)' }} />
                <span style={{ color: 'var(--text-secondary)', fontSize: '0.76rem' }}>
                  {label}
                  {d.precipProbability > 15 ? ` · ${d.precipProbability}%` : ''}
                </span>
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                  <span style={{ color: 'var(--text-muted)' }}>{d.tempMin}°</span> /{' '}
                  <strong>{d.tempMax}°</strong>
                </span>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};

export const WeatherWidgetSettings: React.FC<WidgetSettingsProps<WeatherWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [results, setResults] = useState<GeoLocationResult[]>([]);
  const [searching, setSearching] = useState(false);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchTerm.trim().length < 2) return;
    setSearching(true);
    try {
      const list = await bridge.searchWeatherLocations(searchTerm.trim());
      setResults(list);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>
          Location: <span style={{ color: 'var(--accent)' }}>{config.locationName}</span>
        </div>
        <form onSubmit={handleSearch} style={{ display: 'flex', gap: 8 }}>
          <input
            className="input"
            placeholder="Search any city (e.g. Austin, London, Seattle)..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={searching}>
            <Search size={14} />
            {searching ? '...' : 'Search'}
          </button>
        </form>

        {results.length > 0 ? (
          <div className="item-list" style={{ maxHeight: 170, overflowY: 'auto' }}>
            {results.map((loc) => {
              const display = [loc.name, loc.admin1, loc.country].filter(Boolean).join(', ');
              return (
                <button
                  key={loc.id}
                  type="button"
                  className="item-card clickable"
                  style={{ textAlign: 'left' }}
                  onClick={() => {
                    onUpdateConfig({
                      locationName: display,
                      latitude: loc.latitude,
                      longitude: loc.longitude,
                    });
                    setResults([]);
                    setSearchTerm('');
                  }}
                >
                  <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>{display}</div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                    {loc.latitude.toFixed(2)}, {loc.longitude.toFixed(2)}
                  </div>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <label className="field-label">
          Units
          <select
            className="select"
            value={config.units}
            onChange={(e) =>
              onUpdateConfig({ units: e.target.value as 'imperial' | 'metric' })
            }
          >
            <option value="imperial">Imperial (°F, mph)</option>
            <option value="metric">Metric (°C, km/h)</option>
          </select>
        </label>

        <label className="field-label">
          Refresh Interval (minutes)
          <input
            type="number"
            min={5}
            max={120}
            className="input"
            value={config.refreshMinutes}
            onChange={(e) => onUpdateConfig({ refreshMinutes: Number(e.target.value) || 15 })}
          />
        </label>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <label className="field-row item-card">
          <span>Show Hourly Forecast</span>
          <input
            type="checkbox"
            checked={config.showHourly}
            onChange={(e) => onUpdateConfig({ showHourly: e.target.checked })}
          />
        </label>
        <label className="field-row item-card">
          <span>Show 5-Day Forecast</span>
          <input
            type="checkbox"
            checked={config.showDaily}
            onChange={(e) => onUpdateConfig({ showDaily: e.target.checked })}
          />
        </label>
      </div>
    </div>
  );
};
