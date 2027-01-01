export interface GeoLocationResult {
  id: number;
  name: string;
  admin1?: string;
  country: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

export interface WeatherForecastResult {
  locationName: string;
  latitude: number;
  longitude: number;
  timezone: string;
  units: 'imperial' | 'metric';
  fetchedAt: string;
  current: {
    temperature: number;
    apparentTemperature: number;
    humidity: number;
    windSpeed: number;
    weatherCode: number;
    isDay: boolean;
  };
  hourly: Array<{
    time: string;
    temperature: number;
    weatherCode: number;
    precipProbability: number;
  }>;
  daily: Array<{
    date: string;
    weatherCode: number;
    tempMax: number;
    tempMin: number;
    precipProbability: number;
    sunrise: string;
    sunset: string;
  }>;
}

export async function searchLocations(query: string): Promise<GeoLocationResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.searchParams.set('name', q);
  url.searchParams.set('count', '8');
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');

  const res = await fetch(url.toString(), {
    headers: { 'User-Agent': 'Lifeboard/0.1' },
  });
  if (!res.ok) {
    throw new Error(`Geocoding failed (${res.status})`);
  }
  const json = (await res.json()) as { results?: GeoLocationResult[] };
  return (json.results ?? []).map((item) => ({
    id: item.id,
    name: item.name,
    admin1: item.admin1,
    country: item.country,
    latitude: item.latitude,
    longitude: item.longitude,
    timezone: item.timezone,
  }));
}

export async function fetchWeather(params: {
  latitude: number;
  longitude: number;
  locationName: string;
  units: 'imperial' | 'metric';
}): Promise<WeatherForecastResult> {
  const { latitude, longitude, locationName, units } = params;
  const isImperial = units === 'imperial';

  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(latitude));
  url.searchParams.set('longitude', String(longitude));
  url.searchParams.set(
    'current',
    'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m'
  );
  url.searchParams.set(
    'hourly',
    'temperature_2m,precipitation_probability,weather_code'
  );
  url.searchParams.set(
    'daily',
    'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max'
  );
  url.searchParams.set('temperature_unit', isImperial ? 'fahrenheit' : 'celsius');
  url.searchParams.set('wind_speed_unit', isImperial ? 'mph' : 'kmh');
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('forecast_days', '7');

  const res = await fetch(url.toString(), {
    headers: { 'User-Agent': 'Lifeboard/0.1' },
  });
  if (!res.ok) {
    throw new Error(`Weather request failed (${res.status})`);
  }

  const data = (await res.json()) as {
    timezone: string;
    current: {
      time: string;
      temperature_2m: number;
      apparent_temperature: number;
      relative_humidity_2m: number;
      wind_speed_10m: number;
      weather_code: number;
      is_day: number;
    };
    hourly: {
      time: string[];
      temperature_2m: number[];
      weather_code: number[];
      precipitation_probability: number[];
    };
    daily: {
      time: string[];
      weather_code: number[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_probability_max: number[];
      sunrise: string[];
      sunset: string[];
    };
  };

  // Pick next 12 hours starting from current hour
  const currentHourPrefix = data.current.time.slice(0, 13);
  let startIdx = data.hourly.time.findIndex((t) => t.startsWith(currentHourPrefix));
  if (startIdx < 0) startIdx = 0;

  const hourly = data.hourly.time.slice(startIdx, startIdx + 12).map((time, idx) => ({
    time,
    temperature: Math.round(data.hourly.temperature_2m[startIdx + idx]),
    weatherCode: data.hourly.weather_code[startIdx + idx],
    precipProbability: data.hourly.precipitation_probability[startIdx + idx] ?? 0,
  }));

  const daily = data.daily.time.map((date, idx) => ({
    date,
    weatherCode: data.daily.weather_code[idx],
    tempMax: Math.round(data.daily.temperature_2m_max[idx]),
    tempMin: Math.round(data.daily.temperature_2m_min[idx]),
    precipProbability: data.daily.precipitation_probability_max[idx] ?? 0,
    sunrise: data.daily.sunrise[idx],
    sunset: data.daily.sunset[idx],
  }));

  return {
    locationName,
    latitude,
    longitude,
    timezone: data.timezone,
    units,
    fetchedAt: new Date().toISOString(),
    current: {
      temperature: Math.round(data.current.temperature_2m),
      apparentTemperature: Math.round(data.current.apparent_temperature),
      humidity: Math.round(data.current.relative_humidity_2m),
      windSpeed: Math.round(data.current.wind_speed_10m),
      weatherCode: data.current.weather_code,
      isDay: data.current.is_day === 1,
    },
    hourly,
    daily,
  };
}
