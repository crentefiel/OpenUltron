/** Pilot on the phone: PilotService.kt reads the screen and taps; this hands it the request and the AIs to ask. */
import { invoke } from '@tauri-apps/api/core';
import { errorText, pcKeys, routes } from './brain';
import type { PhoneLink } from './phone';

/** old: Android 10 or earlier. off: not allowed yet in Android's Accessibility settings. */
export const pilotState = (): Promise<'old' | 'off' | 'ready'> =>
  invoke<{ state: 'old' | 'off' | 'ready' }>('plugin:ultronpilot|state').then((r) => r.state, () => 'old');
/** Calls [ready] once Android has started Pilot, which can take a moment after the switch (issue #377). Returns how to stop. */
export function whenPilotReady(ready: () => void): () => void {
  let stopped = false;
  const timer = setInterval(() => void pilotState().then((s) => {
    if (s !== 'ready' || stopped) return;
    stop();
    ready();
  }), 1000);
  const stop = () => {
    stopped = true;
    clearInterval(timer);
  };
  return stop;
}
export const allowPilot = () => invoke('plugin:ultronpilot|allow').catch(() => undefined);

/** Cloud allowlist. A local request bypasses these routes completely. */
export const pilotRoutes = (link: PhoneLink, pc = pcKeys()) =>
  routes(link, pc, [], null, false, { temperature: 0, max_tokens: 400 }, true).flatMap((r) =>
    'url' in r ? [{ url: r.url, key: r.key, body: JSON.stringify(r.body) }] : [],
  );

/** Does the request; resolves to what Ultron says at the end. */
export async function fly(request: string, link: PhoneLink, signal: AbortSignal): Promise<string> {
  if (signal.aborted) return 'Pilot interrompido.';
  const localModel = link.pilotModel && link.pilotModel !== 'cloud' ? link.pilotModel : '';
  const ways = localModel ? [] : pilotRoutes(link);
  if (!localModel && !ways.length) return 'Em IA e chaves, escolha um modelo local para o Pilot ou configure uma chave de IA.';
  const halt = () => void invoke('plugin:ultronpilot|halt').catch(() => undefined);
  signal.addEventListener('abort', halt);
  try {
    return (await invoke<{ said: string }>('plugin:ultronpilot|fly', { request, routes: ways, ...(localModel ? { localModel } : {}) })).said;
  } catch (e) {
    return errorText(e) === 'off' ? 'O Pilot está desligado nas configurações de Acessibilidade do Android.' : 'Não foi possível iniciar o Pilot. Verifique sua chave de IA nas Configurações.';
  } finally {
    signal.removeEventListener('abort', halt);
  }
}
