/**
 * Instant phone commands, understood here without an AI: they work at once, offline and with no key.
 * Each pattern must cover the whole sentence; anything longer goes to the AI or to Pilot.
 * Adapted from Vikas Kashyap's Ultron phone app (mobile/src/phone/commands.ts). CommandPlugin.kt does them.
 */
import { invoke } from '@tauri-apps/api/core';
import { brief } from './brief';

export type Command = { action: string; text?: string; number?: number; hour?: number; minute?: number };

/** "7", "7:30 am", "19:05", "noon", "meio-dia", "meia-noite", "7 da noite": the next time the clock shows that. */
export function nextClock(text: string, now: Date, morning = false): Date | null {
  let t = text.trim().toLowerCase()
    .replace(/(\d)\.(\d)/g, '$1:$2')
    .replace(/\./g, '')
    .replace(/\s*o'?clock/, '')
    .replace(/\s*horas?\b/, '');
  let h: number, mi = 0, half = '';
  if (t === 'noon' || t === 'meio-dia' || t === 'meio dia') h = 12;
  else if (t === 'midnight' || t === 'meia-noite' || t === 'meia noite') h = 0;
  else {
    t = t
      .replace(/\s+da\s+manh[ãa](?:\s|$)/, ' am')
      .replace(/\s+da\s+(?:tarde|noite)(?:\s|$)/, ' pm')
      .replace(/\s+e\s+meia(?:\s|$)/, ':30');
    const m = t.match(/^(\d{1,2})(?:[: h](\d{2}))?\s*(am|pm)?$/);
    if (!m) return null;
    h = Number(m[1]);
    mi = Number(m[2] ?? 0);
    half = m[3] ?? '';
    if (h > 23 || mi > 59 || (half && (h < 1 || h > 12))) return null;
    if (half) h = (h % 12) + (half === 'pm' ? 12 : 0);
  }
  // A bare "7" may mean the evening, whichever comes first; "wake me at 7" never does.
  const vague = !half && h >= 1 && h <= 12 && t !== 'noon' && t !== 'meio-dia' && t !== 'meio dia' && !morning;
  // Step by calendar day, never by 24 real hours: across a clock change that moves the time by an hour.
  // Each candidate is built fresh from h:mi, so a skipped spring-forward hour does not drift.
  for (let day = 0; day < 3; day++)
    for (const hh of vague ? [h, h + 12] : [h]) {
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, hh, mi, 0, 0);
      if (at > now) return at;
    }
  return null;
}

const UNIT: Record<string, number> = { s: 1, m: 60, h: 3600 };
const WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30,
  um: 1, uma: 1, dois: 2, duas: 2, 'três': 3, tres: 3, cinco: 5, dez: 10, quinze: 15, vinte: 20, trinta: 30,
};
const SPAN = String.raw`(\d{1,4}|an?|one|two|three|five|ten|fifteen|twenty|thirty|uma?|dois|duas|tr[êe]s|cinco|dez|quinze|vinte|trinta)\s*-?\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?|segundos?|minutos?|horas?)`;
const seconds = (n: string, unit: string) => (WORDS[n.toLowerCase()] ?? Number(n)) * UNIT[unit[0].toLowerCase()];
const CLOCK = String.raw`([\d:. h]+(?:[ap]\.?m\.?|da manh[ãa]|da tarde|da noite|e meia|horas?)?|noon|midnight|meio[- ]dia|meia[- ]noite)`;
const NAME = String.raw`([\p{L}\p{M}\p{N} .'&+-]{1,40}?)(?: app| aplicativo)?`;
const PIECE = String.raw`(?:(?:the|this|my|a|o|esta|essa|minha|meu) )?(?:song|track|music|video|playback|audio|m[úu]sica|faixa|v[íi]deo|[áa]udio)`;

const alarm = (at: Date | null, text = ''): Command | null =>
  at && { action: 'alarm', hour: at.getHours(), minute: at.getMinutes(), text: text.trim() };
// A reminder is an alarm or timer with your words on it: the clock app rings on time, also after a restart.
// ponytail: so it reaches 24 hours ahead; later days need the calendar.
const DAY = 24 * 3600_000;
const remindIn = (what: string, s: number): Command => (s >= 1 && s * 1000 <= DAY ? { action: 'remindin', number: s, text: what.trim() } : { action: 'toofar' });
function remindAt(what: string, clock: string, tomorrow: boolean, now: Date): Command | null {
  // "tomorrow at 9" is its morning; read it from midnight.
  const from = tomorrow ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, -1) : now;
  const at = nextClock(clock, from, tomorrow);
  if (!at) return null;
  return at.getTime() - now.getTime() > DAY ? { action: 'toofar' } : { action: 'remindat', hour: at.getHours(), minute: at.getMinutes(), text: what.trim() };
}
const torch = (how: string): Command => ({ action: 'torch', number: /on|enable/i.test(how) ? 1 : 0 });
const LIGHT = String.raw`(?:the |my )?(?:flash ?light|torch(?: ?light)?)`;

/** Android settings pages, by what people call them. CommandPlugin.kt has the same names. */
const PAGES: Record<string, string> = {
  '': 'main', phone: 'main', celular: 'main', telefone: 'main', wifi: 'wifi', 'wi-fi': 'wifi', bluetooth: 'bluetooth', display: 'display', screen: 'display', tela: 'display', sound: 'sound', som: 'sound',
  volume: 'sound', battery: 'battery', bateria: 'battery', storage: 'storage', armazenamento: 'storage', apps: 'apps', app: 'apps', aplicativos: 'apps', location: 'location', 'localização': 'location', localizacao: 'location', notification: 'notifications', notifications: 'notifications', 'notificações': 'notifications', notificacoes: 'notifications',
};

type Rule = [string, (m: RegExpMatchArray, now: Date) => Command | null];
const RULES: Rule[] = [
  // Portuguese offline commands
  [`(?:pausar|pausa|parar|para)(?: de tocar)? ${PIECE}|pausar|pausa`, () => ({ action: 'pause' })],
  [`(?:continuar|continua|retomar|retoma)(?: a tocar)? ${PIECE}|tocar (?:uma |a |minha )?m[úu]sica`, () => ({ action: 'play' })],
  ['(?:pular|pr[óo]xim[ao])(?: (?:m[úu]sica|faixa|v[íi]deo))?|tocar (?:a )?pr[óo]xima', () => ({ action: 'next' })],
  ['(?:voltar (?:para |a )?)?(?:m[úu]sica |faixa )?anterior', () => ({ action: 'previous' })],
  ['(?:aumentar|aumenta|subir|sobe) (?:o )?volume|(?:mais|deixar mais) alto', () => ({ action: 'louder' })],
  ['(?:abaixar|abaixa|diminuir|diminui|baixar|baixa) (?:o )?volume|(?:mais|deixar mais) baixo', () => ({ action: 'quieter' })],
  ['(?:colocar |definir |ajustar |deixar )?(?:o )?volume (?:em |para |no )?(\\d{1,3})\\s*(?:%|por cento)?', (m) => (Number(m[1]) <= 100 ? { action: 'volume', number: Number(m[1]) } : null)],
  ['(?:silenciar|silencia|mutar|muta|mudo)(?: (?:o )?(?:som|volume|celular|m[úu]sica))?', () => ({ action: 'volume', number: 0 })],
  ['(?:ligar|liga|acender|acende|ativar|ativa) (?:a |minha )?lanterna|lanterna (?:ligada|acesa)', () => ({ action: 'torch', number: 1 })],
  ['(?:desligar|desliga|apagar|apaga|desativar|desativa) (?:a |minha )?lanterna|lanterna (?:desligada|apagada)', () => ({ action: 'torch', number: 0 })],
  [`(?:definir|defina|criar|crie|colocar|coloque|marcar|marque|p[ôo]r|ponha|bota|bote|coloca|cria|define) (?:um |o |meu )?alarme (?:para |às |as |pro )?(?:às |as )?${CLOCK}(?: (?:chamado|com o nome|para|de) (.{1,60}))?`, (m, now) => alarm(nextClock(m[1], now), m[2])],
  [`me acord[ae] (?:às |as )?${CLOCK}`, (m, now) => alarm(nextClock(m[1], now, true), 'Acordar')],
  [`(?:(?:definir|defina|iniciar|inicie|colocar|coloque|criar|crie|inicia|coloca|cria) (?:um )?)?(?:timer|temporizador|cron[ôo]metro) (?:de |para |por )?${SPAN}`, (m) => {
    const s = seconds(m[1], m[2]);
    return s >= 1 && s <= 86400 ? { action: 'timer', number: s } : null;
  }],
  [`me lembr[ae](?:r)? (?:em|daqui a|depois de) ${SPAN} (?:de|para|sobre|que) (.{2,100})`, (m) => remindIn(m[3], seconds(m[1], m[2]))],
  [`me lembr[ae](?:r)? (amanh[ãa] )?(?:às |as )?${CLOCK}( amanh[ãa])? (?:de|para|sobre|que) (.{2,100})`, (m, now) => remindAt(m[4], m[2], !!(m[1] || m[3]), now)],
  [`me lembr[ae](?:r)? (amanh[ãa] )?(?:de|para|sobre|que) (.{2,100}?)( amanh[ãa])? (?:às |as )?${CLOCK}( amanh[ãa])?`, (m, now) => remindAt(m[2], m[4], !!(m[1] || m[3] || m[5]), now)],
  ['(?:qual (?:[ée] )?a |como est[áa] a |quanto est[áa] a |n[íi]vel d[ae] |quanta )?bateria(?: eu tenho| restante)?', () => ({ action: 'battery' })],
  ['(?:abrir|abra|abre|mostrar|ir para) (?:as |os )?configura[çc][õo]es(?: (?:de|do|da) ([\\p{L}-]+))?', (m) => {
    const page = PAGES[(m[1] ?? '').toLowerCase()];
    return page ? { action: 'settings', text: page } : null;
  }],
  [`(?:(?:me )?(?:d[êe]|faz|fa[çc]a|leia|ler|qual [ée] o) )?(?:(?:o|meu) )?resumo (?:matinal|da manh[ãa]|do dia)(?: (?:para|em|de) ([\\p{L}\\p{M} .'-]{2,50}))?|bom dia ultron`, (m) => ({ action: 'brief', text: (m[1] ?? '').trim() })],
  ['(?:ligar|liga|telefonar|discar|chamar) (?:para )?(\\+?[\\d ()-]{3,20})', (m) => ({ action: 'call', text: m[1].replace(/[^\d+]/g, '') })],
  ['(?:tocar|toca|reproduzir|colocar para tocar) (?!m[úu]sica$|a m[úu]sica$|pr[óo]xima$|anterior$|um jogo|jogos|xadrez)(.{2,80})', (m) => {
    const what = m[1].replace(/^(?:a m[úu]sica|o v[íi]deo|a faixa) /i, '').trim();
    const on = what.match(/^(.{2,}) (?:no|na|em) (youtube|spotify)$/i);
    return what.split(/\s+/).length > 10 ? null : { action: 'playthis', text: on ? on[1] : what };
  }],
  // English offline commands
  [`(?:pause|stop|halt)(?: playing)? ${PIECE}|pause|stop playing`, () => ({ action: 'pause' })],
  [`(?:resume|continue|unpause)(?: playing)? ${PIECE}|play (?:some |the |my )?music`, () => ({ action: 'play' })],
  ['(?:(?:play|skip to|go to) )?(?:the )?next (?:song|track|video)|skip (?:this |the )?(?:song|track|video)', () => ({ action: 'next' })],
  ['(?:(?:play|go (?:back )?to) )?(?:the )?(?:previous|last) (?:song|track|video)', () => ({ action: 'previous' })],
  ['(?:turn )?(?:the )?volume (up|down)|turn (up|down) (?:the )?volume|(?:make it |play it )?(louder|quieter)', (m) => ({ action: /up|louder/i.test(m[1] ?? m[2] ?? m[3]) ? 'louder' : 'quieter' })],
  ['(?:set (?:the |my )?|turn (?:the |my )?)?volume (?:to |at )?(\\d{1,3})\\s*(?:%|percent)?', (m) => (Number(m[1]) <= 100 ? { action: 'volume', number: Number(m[1]) } : null)],
  ['mute(?: (?:the )?(?:sound|volume|music|phone))?', () => ({ action: 'volume', number: 0 })],
  [`(?:turn|switch) (on|off) ${LIGHT}|(enable|disable) ${LIGHT}|(?:turn |switch )?${LIGHT} (on|off)`, (m) => torch(m[1] ?? m[2] ?? m[3])],
  [`(?:set|create|make) (?:an |my )?alarm (?:for |at )?${CLOCK}(?: (?:called|named|for|to) (.{1,60}))?`, (m, now) => alarm(nextClock(m[1], now), m[2])],
  [`wake me(?: up)? at ${CLOCK}`, (m, now) => alarm(nextClock(m[1], now, true), 'Wake up')],
  [
    `(?:(?:set|start) (?:a |an )?)?(?:timer (?:for |of )?${SPAN}|${SPAN} timer)`,
    (m) => {
      const s = seconds(m[1] ?? m[3], m[2] ?? m[4]);
      return s >= 1 && s <= 86400 ? { action: 'timer', number: s } : null;
    },
  ],
  [`remind me (?:in|after) ${SPAN} (?:to|about|that) (.{2,100})`, (m) => remindIn(m[3], seconds(m[1], m[2]))],
  [`remind me (?:to|about|that) (.{2,100}?) (?:in|after) ${SPAN}`, (m) => remindIn(m[1], seconds(m[2], m[3]))],
  [`remind me (tomorrow )?at ${CLOCK}( tomorrow)? (?:to|about|that) (.{2,100})`, (m, now) => remindAt(m[4], m[2], !!(m[1] || m[3]), now)],
  [`remind me (tomorrow )?(?:to|about|that) (.{2,100}?)( tomorrow)? at ${CLOCK}( tomorrow)?`, (m, now) => remindAt(m[2], m[4], !!(m[1] || m[3] || m[5]), now)],
  ["what(?:'?s| is) (?:my |the )?battery(?: level| status| percentage)?|how much battery (?:do i have|is left)(?: left)?|(?:my )?battery (?:level|status|percentage)", () => ({ action: 'battery' })],
  ['(?:open|show|go to) (?:the |my )?(?:([\\p{L}-]+) )?settings', (m) => {
    const page = PAGES[(m[1] ?? '').toLowerCase()];
    return page ? { action: 'settings', text: page } : null;
  }],
  // "for Pune" is a city; "in Hindi" and "in two sentences" say how, and that is for the AI.
  [`(?:(?:give|read|tell) me |what(?:'?s| is) |start |read )?(?:(?:my|the|a|today'?s) )?(?:morning|daily) brief(?:ing)?(?: (?:for|in) (?!(?:english|hindi|hinglish|spanish|portuguese|german|french|russian|korean|chinese)$)(?!.*\\b(?:sentences?|words?|minutes?|seconds?|short|detail|my|me|the|today|tomorrow)\\b)([\\p{L}\\p{M} .'-]{2,50}))?|brief me`, (m) => ({ action: 'brief', text: (m[1] ?? '').trim() })],
  // A number only: names need the contacts permission, which comes later.
  ['(?:call|dial|phone) (\\+?[\\d ()-]{3,20})', (m) => ({ action: 'call', text: m[1].replace(/[^\d+]/g, '') })],
  ['play (?!(?:me |a |an |the |some |any |my )*(?:games?|quiz|chess|cards|trivia|music|songs?|videos?|something|anything|along|with|it|that|this|them|one|store)$)(?!.*\\b(?:game|quiz|chess|with me|and then)\\b)(.{2,80})', (m) => {
    const what = m[1].replace(/^(?:me )?(?:(?:a|the|this|some) )?(?:(?:song|track|video)s? (?:called|named|of|by) )?/i, '').trim();
    const on = what.match(/^(.{2,}) (?:on|in|with) (youtube|spotify)$/i);
    return what.split(/\s+/).length > 10 ? null : { action: 'playthis', text: on ? on[1] : what };
  }],
  // Last, and only when the phone really has such an app: "open the door" goes to the AI.
  [`(?:open|launch|start|abrir|abra|abre|iniciar|execute) (?:the |my |o |a |os |as |meu |minha )?(?:app |aplicativo )?${NAME}`, (m) => ({ action: 'open', text: m[1].trim() })],
];

// Not \W: that also strips Hindi letters and vowel signs.
const FILLER = /^[^\p{L}\p{M}\p{N}+]*((hey|ok|okay|ei|oi|ol[áa])\s+)?(ultron[\s,.!]+)?((please|por favor|can you|could you|voc[êe] pode|pode)\s+)*|([\s,]+(please|por favor|ultron|sir|senhor))*[^\p{L}\p{M}\p{N}%]*$/giu;
const ON_PHONE = /\s+(?:on|in|no|na) (?:my |the |this |meu |este |esse )?(?:phone|mobile|celular|telefone)$/i;

/** The command *said* is, or null when it is for the AI. *linked*: the PC does these, unless you say "on my phone". */
export function parseCommand(said: string, linked = false, now = new Date()): Command | null {
  const words = said.trim().replace(FILLER, '');
  if (linked && !ON_PHONE.test(words)) return null;
  const text = words.replace(ON_PHONE, '').trim();
  // A compound request belongs to Pilot, not the launcher.
  if (/^(?:abra|abre|abrir|iniciar) .+ (?:e|depois) (?:som[ae]|somar|calcule|digite|multiplique|subtraia|divida|faça|escreva|toque|clique)\b/iu.test(text)) return null;
  for (const [pattern, act] of RULES) {
    const m = text.match(new RegExp(`^(?:${pattern})$`, 'iu'));
    const command = m && act(m, now);
    if (command) return command;
  }
  return null;
}

/** Does it. What Ultron says, or null when the phone can't (no such app): then the AI gets the sentence. */
export const runCommand = (c: Command): Promise<string | null> =>
  c.action === 'brief' ? brief(c.text ?? '') :
  c.action === 'toofar' ? Promise.resolve('Por enquanto consigo criar lembretes para até 24 horas.') :
  invoke<{ said?: string }>('plugin:ultroncommand|run', c).then((r) => r.said || null, () => null);
