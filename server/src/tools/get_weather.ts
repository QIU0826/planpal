import fs from 'fs';
import path from 'path';
import { GetWeatherInput, GetWeatherOutput } from '../types';

interface WeatherScenario {
  temperature: { min: number; max: number };
  condition: 'sunny' | 'cloudy' | 'rainy' | 'stormy';
  precipitation_probability: number;
  outdoor_suitable: boolean;
  summary: string;
  hourly_template: { condition: string; precipitation_probability: number };
}

interface WeatherData {
  scenarios: Record<string, WeatherScenario>;
  default_condition: string;
}

let weatherData: WeatherData | null = null;

function loadWeatherData(): WeatherData {
  if (!weatherData) {
    weatherData = JSON.parse(
      fs.readFileSync(path.join(__dirname, 'mock-data', 'weather.json'), 'utf-8')
    ) as WeatherData;
  }
  return weatherData;
}

export function getWeather(input: GetWeatherInput): GetWeatherOutput {
  const data = loadWeatherData();

  // Check if a demo scenario was explicitly requested (via the date or from the planner context)
  const scenarioKey = (input as any).scenario || data.default_condition;
  const scenario: WeatherScenario = data.scenarios[scenarioKey] || data.scenarios[data.default_condition];

  const { temperature, condition, precipitation_probability, outdoor_suitable, summary, hourly_template } = scenario;

  const hourly = Array.from({ length: 12 }, (_, i) => ({
    hour: 10 + i,
    temp: temperature.min + Math.floor(Math.random() * (temperature.max - temperature.min)),
    condition: hourly_template.condition,
    precipitation_probability: hourly_template.precipitation_probability + Math.floor(Math.random() * 10),
  }));

  return {
    temperature: { ...temperature },
    condition,
    precipitation_probability,
    outdoor_suitable,
    summary: summary.replace('周六', input.date ? `${input.date}（周${['日','一','二','三','四','五','六'][new Date(input.date).getDay()]}）` : '当日'),
    hourly,
  };
}
