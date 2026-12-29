/**
 * Resumo matinal no celular, sem PC e sem IA: data, clima, três manchetes e bateria baixa.
 */
import { invoke } from '@tauri-apps/api/core';
import { forecast, lookup, readNews, SKY } from './skills';

const LOW = 30; // percent of battery worth mentioning before you leave
const WET = 50; // percent chance of rain worth an umbrella

async function sky(city: string, signal: AbortSignal): Promise<string> {
  const found = await forecast(city, signal);
  if (found === '') return 'Para saber o clima, diga “resumo matinal para” e sua cidade uma vez.';
  if (!found) return `Não encontrei nenhum lugar chamado ${city || 'esse'}.`;
  const { at, c, d } = found, n = Math.round, rain = d.precipitation_probability_max[0];
  return (
    `Em ${at.name} faz ${n(c.temperature_2m)} graus e ${SKY[c.weather_code] ?? 'tempo variável'}. ` +
    `Hoje: ${SKY[d.weather_code[0]] ?? 'tempo variável'}, de ${n(d.temperature_2m_min[0])} a ${n(d.temperature_2m_max[0])} graus` +
    (rain >= WET ? `, ${rain} por cento de chance de chuva, então leve guarda-chuva.` : '.')
  );
}

async function headlines(): Promise<string> {
  // "Title - Paper (28 Dec 2026)": only the title is worth hearing.
  const titles = readNews(await lookup('news', '')).slice(0, 3).map((x) => x.replace(/ \(\d+ \w+ \d+\)$/, '').replace(/ - (?!.* - ).*$/, '').trim());
  if (!titles.length) throw new Error('no news');
  return `Nas notícias: ${titles.map((x) => (/[.!?]$/.test(x) ? x : `${x}.`)).join(' ')}`;
}

async function battery(): Promise<string> {
  const said = (await invoke<{ said?: string }>('plugin:ultroncommand|run', { action: 'battery' })).said ?? '';
  return Number(said.match(/(\d+)\s*(?:por cento|percent)/i)?.[1] ?? 100) < LOW && !/carregando|charging/i.test(said) ? said : '';
}

/** O que o Ultron diz. *city* é lembrada para a próxima vez; vazio usa a última. Nunca lança exceção. */
export async function brief(city: string): Promise<string> {
  const now = new Date(), h = now.getHours(), soon = AbortSignal.timeout(12_000);
  const late = new Promise<never>((_, no) => soon.addEventListener('abort', () => no(new Error('too slow'))));
  const got = async (part: Promise<string>) => Promise.race([part, late]).catch(() => null);
  const [weather, news, power] = await Promise.all([got(sky(city, soon)), got(headlines()), got(battery())]);
  const missing = [weather === null && 'o clima', news === null && 'as notícias'].filter(Boolean);
  return [
    h >= 4 && h < 12 ? 'Bom dia.' : h >= 12 && h < 18 ? 'Boa tarde.' : 'Boa noite.',
    `Hoje é ${now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}.`,
    weather,
    news,
    power,
    missing.length === 2 ? 'Não consegui acessar a internet para ver o clima e as notícias.' : missing.length ? `Não consegui obter ${missing[0]}.` : '',
  ].filter(Boolean).join(' ');
}
