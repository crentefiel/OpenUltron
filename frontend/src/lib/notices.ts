/**
 * "Read my notifications", "Any messages from Ravi?" and "Reply to Ravi that I'm on my way", without an AI:
 * the words stay between this phone and its voice (NoticePlugin.kt). A reply goes out only after your yes.
 */
import { invoke } from '@tauri-apps/api/core';

type Notice = { key: string; app: string; who: string; text: string; code: boolean; hidden?: boolean; chat: boolean; canReply: boolean };
type Ask = { do: 'read'; chats: boolean; from: string } | { do: 'reply'; to: string; text: string };

// Not \W: that also strips Hindi letters.
const START = /^[^\p{L}\p{M}\p{N}]*(?:(?:hey|ok|okay|ei|oi|ol[áa])\s+)?(?:ultron[\s,.!]+)?(?:(?:please|por favor|can you|could you|voc[êe] pode|pode)\s+)*/iu;
const END = /(?:[\s,]+(?:please|por favor|ultron|sir|senhor))*[\s.!?।]*$/iu;
const WHAT = '(?:text )?(notifications?|messages?|texts|notifica[çc][õo]es|mensagens)'; // not "text": "read the text" is for the camera
const FROM = '(?: (?:from|on|in|de|do|da|no|na) (?:my |meu |minha )?(.{2,40}?))?';
const READ: [RegExp, (m: RegExpMatchArray) => [string, string | undefined]][] = [
  [new RegExp(`^(?:read|check|tell me|ler|leia|ver|verificar|checar)(?: out)?(?: me)?(?: all)?(?: of)?(?: (?:my|the|any|as|minhas))?(?: (?:new|latest|last|unread|recent|novas|[úu]ltimas|recentes))? ${WHAT}(?: (?:aloud|out loud|to me|out|em voz alta))?${FROM}$`, 'i'), (m) => [m[1], m[2]]],
  [new RegExp(`^(?:(?:do i have|have i got|did i get|are there|is there|tenho|tem|chegou) )?(?:any |alguma |algumas )?(?:new |unread |novas? )?${WHAT}${FROM}$`, 'i'), (m) => [m[1], m[2]]],
  [new RegExp(`^(?:read|check)(?: out)?(?: me)? my (?:new |latest |unread )?(.{2,30}?) ${WHAT}$`, 'i'), (m) => [m[2], m[1]]],
  [/^did (?!you\b|i\b|we\b|they\b|it\b)(.{2,40}?) (?:text|message|write to|write)(?: me)?(?: back)?$/i, (m) => ['messages', m[1]]],
  [/^(?:what did i miss|what have i missed|did i miss anything|o que eu perdi|perdi alguma coisa)$/i, () => ['notifications', '']],
];
const REPLY = /^(?:reply|answer|respond|write back|responder|responda) (?:to |para |ao |à )(.{2,40}?)(?:\s*[:,]\s*|\s+(?:that|saying|and say|and tell (?:him|her|them)(?: that)?|dizendo|que|e diga)\s+)(.{1,500})$/i;

const ON_PHONE = /\s+(?:on|from|no|na) (?:my|the|this|meu|este|esse) (?:phone|celular|telefone)$/i;

/** What you want with your notifications, or null: then it is something else. *linked*: the PC answers, unless you say "on my phone". */
export function noticeAsk(said: string, linked = false): Ask | null {
  const all = said.replace(/’/g, "'").trim().replace(START, '');
  const words = all.replace(END, '');
  if (linked && !ON_PHONE.test(words)) return null;
  const text = words.replace(ON_PHONE, '');
  // Your words as you said them: a "?" or a "please" at the end belongs to the message.
  const back = (linked ? text : all).match(REPLY);
  if (back) return { do: 'reply', to: back[1], text: back[2] };
  for (const [pattern, take] of READ) {
    const m = text.match(pattern);
    if (!m) continue;
    const [what, from = ''] = take(m);
    return { do: 'read', chats: !/^notif/i.test(what), from };
  }
  return null;
}

const MOST = 5;
const plain = (s: string) => s.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
/** Of that app or person: "ravi" is "Ravi Kumar", not "Travis". */
const isOf = (n: Notice, name: string) => [n.app, n.who].some((x) => ` ${plain(x)} `.includes(` ${plain(name)} `));
const short = (s: string, most: number) => (s.length > most ? `${s.slice(0, most).replace(/\s+\S*$/, '')}…` : s);
const speakable = (s: string) => s.replace(/https?:\/\/\S+/gi, 'um link').replace(/\s+/g, ' ').trim();
const stop = (s: string) => (/[.!?…।]$/.test(s) ? s : `${s}.`);

/** Android 15 and newer hide some messages from apps like Ultron, and who wrote them. */
const secret = (app: string, many: number, chat: boolean) => {
  const [what, it] = many > 1 ? [`${many} ${chat ? 'mensagens' : 'notificações'}`, 'elas'] : [`esta ${chat ? 'mensagem' : 'notificação'}`, 'ela'];
  return `O Android oculta ${what} de mim. Abra ${app || 'o app'} para ler.`;
};
/** After "none from Ravi": one of these could be his. */
const couldBe = (all: Notice[]) => {
  const apps = [...new Set(all.filter((n) => n.hidden && n.chat).map((n) => n.app || 'outro app'))];
  return apps.length ? ` Mas o Android oculta uma mensagem em ${apps.join(' e ')} de mim. Abra ${apps.length > 1 ? 'eles' : apps[0]} para ver.` : '';
};

function line(n: Notice): string {
  const who = speakable(n.who);
  const text = short(speakable(n.text), 200);
  if (n.code) return `${n.app || 'Um app'}: um código. Não leio códigos em voz alta.`;
  return stop([n.app, n.chat && who && text ? `${who} diz: ${text}` : [who, text].filter(Boolean).join(', ')].filter(Boolean).join(': '));
}

/** The notifications in words, the newest first. */
export function readOut(all: Notice[], ask: { chats: boolean; from: string }): string {
  const of = all.filter((n) => (!ask.chats || n.chat) && (!ask.from || isOf(n, ask.from)));
  const whatOne = ask.chats ? 'mensagem' : 'notificação';
  const whatMany = ask.chats ? 'mensagens' : 'notificações';
  if (!of.length) return `Nenhuma ${whatOne} nova${ask.from ? ` de ${ask.from}` : ''}.${ask.from ? couldBe(all) : ''}`;
  // What an app has hidden is said once, not once for each.
  const same = (a: Notice, b: Notice) => a.hidden && b.hidden && a.app === b.app && a.chat === b.chat;
  const lines = of.filter((n, i) => !n.hidden || of.findIndex((x) => same(x, n)) === i).slice(0, MOST)
    .map((n) => (n.hidden ? { many: of.filter((x) => same(x, n)).length, say: `${n.app ? `${n.app}: ` : ''}${secret(n.app, of.filter((x) => same(x, n)).length, n.chat)}` } : { many: 1, say: line(n) }));
  const more = of.length - lines.reduce((sum, l) => sum + l.many, 0);
  const count = of.length === 1 ? `Uma ${whatOne}.` : `${of.length} ${whatMany}.`;
  return [count, ...lines.map((l) => l.say), more > 0 ? `E mais ${more}. Diga o nome do app ou da pessoa para ouvir.` : ''].filter(Boolean).join(' ');
}

const OFF = 'Permita o Ultron na página que abri e pergunte novamente. O Android chama isso de acesso às notificações. Só leio quando você pede, e nenhuma IA vê o conteúdo.';
const WAIT = 60_000;
const YES = /^(?:yes|yeah|yep|sure|ok|okay|send|send it|yes send it|go ahead|हाँ|हां|भेजो|haan|sim|pode enviar|envia|enviar|claro|confirmar|confirmo|sí)$/;
const NO = /^(?:no|nope|cancel|stop|don t(?: send(?: it)?)?|do not send(?: it)?|नहीं|नही|nahi|nahin|não|nao|não enviar|nao enviar|cancela|cancelar|pare|parar)$/;
/** The reply that waits for your yes. */
let waiting: { key: string; to: string; text: string; until: number } | null = null;
export const replyWaits = (): boolean => !!waiting;
/** "Stop" and "cancel" silence Ultron before anything else hears them: they are a no as well. */
export const dropReply = (): void => void (waiting = null);

async function notices(): Promise<Notice[] | string> {
  for (let i = 0; ; i++) {
    const got = await invoke<{ state: string; items: Notice[] }>('plugin:ultronnotice|list');
    if (got.state === 'ready') return got.items;
    if (got.state === 'old') return 'O Android deste celular é antigo demais para isso.';
    if (got.state === 'off') {
      await invoke('plugin:ultronnotice|allow').catch(() => undefined);
      return OFF;
    }
    // Allowed, and Android is still connecting it.
    if (i >= 5) return 'O Android ainda não liberou suas notificações. Tente novamente em instantes.';
    await new Promise((r) => setTimeout(r, 500));
  }
}

/** Your yes or no to a reply, or null when none waits. Anything else you say drops it. */
async function decide(said: string): Promise<string | null> {
  const r = waiting;
  waiting = null;
  if (!r) return null;
  const word = plain(said.replace(START, '').replace(END, ''));
  if (NO.test(word)) return 'Não enviado.';
  if (!YES.test(word)) return null;
  if (Date.now() > r.until) return 'Já faz algum tempo, então não enviei. Diga a resposta novamente.';
  return invoke('plugin:ultronnotice|reply', { key: r.key, text: r.text }).then(
    () => `Enviado para ${r.to}.`,
    () => `Não consegui enviar: a mensagem de ${r.to} não está mais nas notificações.`,
  );
}

/** Does it: what Ultron says, or null when it was about something else. */
export async function noticeCommand(said: string, linked = false): Promise<string | null> {
  const decided = await decide(said);
  if (decided) return decided;
  const ask = noticeAsk(said, linked);
  if (!ask) return null;
  const got = await notices().catch(() => null);
  if (!got || typeof got === 'string') return got;
  if (ask.do === 'read') return readOut(got, ask);
  const from = got.filter((n) => n.canReply && !n.code && !n.hidden && isOf(n, ask.to));
  if (!from.length) return `Só consigo responder mensagens que ainda estão nas notificações, e não vi nenhuma de ${ask.to}.${couldBe(got)}`;
  const people = [...new Set(from.map((n) => n.who))];
  if (people.length > 1) return `Qual deles: ${people.slice(0, 4).join(', ou ')}? Diga a resposta novamente com o nome completo.`;
  const n = from[0];
  waiting = { key: n.key, to: n.who, text: ask.text, until: Date.now() + WAIT };
  return `Para ${n.who}${n.app ? ` no ${n.app}` : ''}: “${ask.text}” Posso enviar?`;
}
