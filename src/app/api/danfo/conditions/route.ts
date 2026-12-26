import { NextResponse } from 'next/server';
import {
  estimateVisibilityMeters,
  evaluateLagosCalendar,
  evaluateLagosDayPeriod,
} from '@/games/trc-danfo/game/clock/lagosCalendar';
import { evaluateRoadConditions } from '@/games/trc-danfo/game/roads/roadConditions';
import {
  buildSimulatedTrafficFeed,
  TRAFFIC_PROVIDER_AUDIT,
} from '@/games/trc-danfo/game/traffic/trafficProvider';

/**
 * Server-side Lagos Conditions Adapter.
 * Keeps external API keys (TOMTOM_API_KEY, OPENWEATHER_API_KEY) strictly server-side.
 * Never disguises simulated game-world data as LIVE or HISTORICAL.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const day = Math.max(1, Math.floor(Number(url.searchParams.get('day') || 1)));
  const minutesOfDay = Number(url.searchParams.get('minutes') || 8 * 60 + 15);
  const calendar = evaluateLagosCalendar(day, minutesOfDay);
  const dayPeriod = evaluateLagosDayPeriod(minutesOfDay, calendar.suggestedWeather);

  const hasTomTom = Boolean(process.env.TOMTOM_API_KEY);
  const hasOpenWeather = Boolean(process.env.OPENWEATHER_API_KEY);
  const fetchedAtIso = new Date().toISOString();

  // Attempt live OpenWeather fetch ONLY when server key is configured
  let liveWeather: { tempC: number; condition: string; source: 'LIVE' } | null = null;
  if (hasOpenWeather) {
    try {
      const apiKey = process.env.OPENWEATHER_API_KEY!;
      const owResp = await fetch(
        `https://api.openweathermap.org/data/2.5/weather?lat=6.5569&lon=3.3489&units=metric&appid=${encodeURIComponent(apiKey)}`,
        { signal: AbortSignal.timeout(4000) },
      );
      if (owResp.ok) {
        const j = (await owResp.json()) as {
          main?: { temp?: number };
          weather?: Array<{ main?: string }>;
        };
        if (j?.main?.temp !== undefined) {
          liveWeather = {
            tempC: Number(j.main.temp.toFixed(1)),
            condition: j.weather?.[0]?.main || 'Clear',
            source: 'LIVE',
          };
        }
      }
    } catch {
      liveWeather = null;
    }
  }

  const traffic = buildSimulatedTrafficFeed({
    rushHourMultiplier: dayPeriod.trafficMultiplier,
    weather: calendar.suggestedWeather,
    seed: day,
  });
  const defects = evaluateRoadConditions(calendar);
  const visibilityM = estimateVisibilityMeters(calendar.suggestedWeather, calendar.season);

  return NextResponse.json({
    fetchedAtIso,
    weatherSource: liveWeather ? 'LIVE' : 'SIMULATED',
    trafficSource: traffic.source,
    configuredKeys: {
      tomtomConfigured: hasTomTom,
      openWeatherConfigured: hasOpenWeather,
    },
    liveWeather,
    calendar,
    dayPeriod,
    visibilityM,
    defectsCount: defects.length,
    defects: defects.slice(0, 24),
    trafficProvider: traffic.providerName,
    trafficAudit: TRAFFIC_PROVIDER_AUDIT,
    notes: hasTomTom || hasOpenWeather
      ? 'External key detected; unavailable feeds continue falling back honestly to SIMULATED.'
      : 'No external TOMTOM_API_KEY / OPENWEATHER_API_KEY configured. All conditions honestly labeled SIMULATED.',
  });
}
