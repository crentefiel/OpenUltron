import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowLeft, AudioLines, ChevronRight, CircleHelp, ExternalLink, Heart, KeyRound, MessageSquareText, Monitor, Palette, type LucideIcon } from 'lucide-react';
import { cloudNames, errorText, openKeyPage } from '../lib/brain';
import { invoke } from '@tauri-apps/api/core';
import { onWebPhone, speakNative, type PhoneLink } from '../lib/phone';
import { NOTES, type Notes } from '../lib/releaseNotes';
import type { License } from '../lib/license';
import type { Settings } from '../pages/UltronPage';
import { OtherAi, PhoneLinkSettings, WebLinkSettings } from './PhoneLink';
import { GemmaStep, KeyStep, SETUP_CSS, useGemma } from './PhoneSetup';
import { UpdateRow, type UpdateState } from './PhoneUpdate';

/**
 * Settings on the phone, laid out like Android's own: a short menu with the current value under
 * each name, every topic on its own page, and "About and help" last. The PC keeps its drawer.
 */
export type SettingsPage = 'menu' | 'ai' | 'gemma' | 'other' | 'pc' | 'voice' | 'talk' | 'look' | 'support' | 'about' | 'help' | 'notes';
const PARENT: Partial<Record<SettingsPage, SettingsPage>> = { gemma: 'ai', other: 'ai', help: 'about', notes: 'about' };
/** Where "back" goes; null closes Settings. */
export const pageBefore = (page: SettingsPage): SettingsPage | null => (page === 'menu' ? null : PARENT[page] ?? 'menu');

const TITLES: Record<SettingsPage, string> = {
  menu: 'Configurações',
  ai: 'IA e chaves',
  gemma: 'Gemma neste celular',
  other: 'Outra IA',
  pc: 'Seu PC',
  voice: 'Voz e idioma',
  talk: 'Conversa',
  look: 'Visual e tema',
  support: 'Apoiar o Ultron',
  about: 'Sobre e ajuda',
  help: 'O que você pode dizer',
  notes: 'Novidades',
};
const LANGS: Record<Settings['lang'], string> = {
  'pt-BR': 'Português (Brasil)',
  'en-IN': 'English (India)',
  'en-GB': 'English (UK)',
  'en-US': 'English (US)',
  'hi-IN': 'Hindi',
  'es-ES': 'Español',
  'it-IT': 'Italiano',
};
type LookId = Settings['orb'] | 'humanoid';
const LOOKS: [LookId, string, string][] = [
  ['neural', 'Orbe neural', 'O orbe vermelho que reage a tudo'],
  ['classic', 'Orbe clássico', 'Uma rede brilhante, mais leve para celulares antigos'],
  ['humanoid', 'Humanoide', 'O holograma em tela cheia'],
];
const lookOf = (s: Settings): LookId => (s.look === 'humanoid' ? 'humanoid' : s.orb);
const HELP: [title: string, text: string, say?: string][] = [
  ['Converse por voz', 'Toque no orbe e fale, ou digite abaixo.', 'Como está o clima em São Paulo?'],
  ['Comandos rápidos', 'Alarmes, timers, música, volume, lanterna, ligações e abrir apps funcionam na hora, sem IA.', 'Coloque um timer de 10 minutos'],
  ['Mostre pela câmera', 'Toque na câmera, aponte para um cardápio, planta ou página e pergunte.', 'Traduza isto'],
  ['Pilot (usar seus apps)', 'Toque no ícone de mira e diga a tarefa. O Pilot pede confirmação antes de enviar, comprar ou apagar.', 'Abra a calculadora e calcule 5 mais 4'],
  ['Memória', 'Ele guarda o que você pedir neste celular.', 'Lembre que estacionei no subsolo 3'],
  ['Trocar visual', 'Toque no boneco no topo ou fale.', 'Modo humanoide'],
  ['Com seu PC', 'Quando vinculado, seu PC executa os comandos. Diga “no meu celular” para executar aqui.', 'Defina um alarme para as 7 no meu celular'],
];

const WEB_HELP = ['Converse por voz', 'Mostre pela câmera']; // the rest needs the Android app

type Props = {
  page: SettingsPage;
  onPage: (p: SettingsPage | null) => void;
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  onReset: () => void;
  onLook: (look: Settings['look'], orb: Settings['orb']) => void;
  accents: Record<Settings['accent'], { label: string; c: string }>;
  pcVoices: readonly (readonly [id: string, name: string])[];
  phoneVoices: SpeechSynthesisVoice[];
  link: PhoneLink;
  linked: boolean; // the PC answers right now
  onLink: (l: PhoneLink) => void;
  onSave: (l: PhoneLink) => void;
  onScan: () => void;
  onForget: () => void;
  adhd: boolean | null; // null: kept on the PC, which isn't there
  onAdhd: (on: boolean) => void;
  supporter: License | null;
  onKey: (key: string) => Promise<boolean>;
  onSupport: () => void;
  updates: UpdateState;
};

export function PhoneSettings(p: Props) {
  const { page, onPage: go, settings: s, update, link } = p;
  const web = onWebPhone(); // the PC has the AI and its keys
  const gemma = useGemma();
  const title = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLElement>(null);
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    title.current?.focus({ preventScroll: true }); // a screen reader says where you are
  }, [page]);

  const clouds = cloudNames(link);
  const version = p.updates.mine.split('-')[0];
  const found = p.updates.update?.version;
  const male = s.kokoroVoice[1] === 'm';
  const voiceName = !p.linked || s.engine !== 'browser' ? (male ? 'Masculina' : 'Feminina') : 'Voz do celular';

  return (
    <aside ref={body} className="jv-drawer ps" role="dialog" aria-modal="true" aria-labelledby="ps-title">
      <style>{SETUP_CSS + CSS}</style>
      <header className="ps-head">
        <button className="ph-ico" onClick={() => go(pageBefore(page))} aria-label={page === 'menu' ? 'Fechar configurações' : 'Voltar'}><ArrowLeft size={24} /></button>
        <h2 id="ps-title" ref={title} tabIndex={-1}>{TITLES[page]}</h2>
      </header>
      <div className="ps-page" key={page}>
        {page === 'menu' && (
          <>
            <Card>
              {!web && <Row icon={KeyRound} name="IA e chaves" now={clouds.join(', ') || (gemma?.state === 'ready' ? 'Gemma neste celular' : 'Adicionar chave gratuita')} onClick={() => go('ai')} />}
              <Row icon={Monitor} name="Seu PC" now={!web && link.standalone ? 'Não utilizado' : p.linked ? 'Vinculado' : (web || link.address) && link.key ? 'Sem resposta' : 'Não vinculado'} onClick={() => go('pc')} />
            </Card>
            <Card>
              <Row icon={AudioLines} name="Voz e idioma" now={`${voiceName}, ${LANGS[s.lang]}`} onClick={() => go('voice')} />
              <Row icon={MessageSquareText} name="Conversa" now={`Respostas ${s.replyStyle === 'short' ? 'curtas' : 'detalhadas'}${s.callMe ? `, chama você de ${s.callMe}` : ''}`} onClick={() => go('talk')} />
              <Row icon={Palette} name="Visual e tema" now={`${LOOKS.find(([l]) => l === lookOf(s))?.[1]}, ${p.accents[s.accent].label}`} onClick={() => go('look')} />
            </Card>
            <Card>
              <Row icon={Heart} name="Apoiar o Ultron" now={p.supporter ? `Obrigado, ${p.supporter.who}` : 'O Ultron é gratuito. Apoie o projeto'} onClick={() => go('support')} />
              <Row icon={CircleHelp} name="Sobre e ajuda" now={web ? 'O que dizer, privacidade, código' : found ? `Versão ${found} disponível` : `Versão ${version}`} dot={!!found} onClick={() => go('about')} />
            </Card>
          </>
        )}

        {page === 'ai' && (
          <>
            {!web && <PilotModels link={link} save={p.onSave} gemma={() => go('gemma')} />}
            <div className="pu ps-pu"><KeyStep link={link} onSave={p.onSave} /></div>
            <Card>
              <Row name="Gemma neste celular" now={gemma?.state === 'ready' ? 'Pronto, funciona offline' : 'Privado e grátis, sem chave. 2,5 GB'} onClick={() => go('gemma')} />
              <Row name="Outra IA" now={link.cloudKey ? 'Chave adicionada' : 'Qualquer API compatível com OpenAI'} onClick={() => go('other')} />
            </Card>
          </>
        )}
        {page === 'gemma' && <div className="pu ps-pu"><GemmaStep link={link} gemma={gemma} onSave={p.onSave} /></div>}
        {page === 'other' && <OtherAi link={link} onChange={p.onLink} onSave={p.onSave} />}

        {page === 'pc' && (
          <>
            {web ? (
              <WebLinkSettings link={link} linked={p.linked} onChange={p.onLink} onSave={p.onSave} onForget={p.onForget} />
            ) : (
              <PhoneLinkSettings link={link} linked={p.linked} onChange={p.onLink} onSave={p.onSave} onScan={p.onScan} onForget={p.onForget} />
            )}
            {p.linked && (
              <label>
                Seu PC responde com
                <select value={s.model} onChange={(e) => update({ model: e.target.value as Settings['model'] })}>
                  <option value="ultron-free">Nuvem primeiro (rápido e grátis)</option>
                  <option value="qwen3.5:2b">Apenas IA local (privado e mais lento)</option>
                </select>
              </label>
            )}
          </>
        )}

        {page === 'voice' && (
          <>
            <label>
              Idioma que você fala
              <select value={s.lang} onChange={(e) => update({ lang: e.target.value as Settings['lang'] })}>
                {(Object.keys(LANGS) as Settings['lang'][]).map((l) => <option key={l} value={l}>{LANGS[l]}</option>)}
              </select>
            </label>
            {p.linked && (
              <label>
                Motor de voz
                <select value={s.engine} onChange={(e) => update({ engine: e.target.value as Settings['engine'] })}>
                  <option value="browser">Voz do celular (instantânea e em português)</option>
                  <option value="ultron">Ultron (grave, metálica)</option>
                  <option value="kokoro">Kokoro (seu PC, ~3 s por frase)</option>
                </select>
              </label>
            )}
            {!p.linked && !web ? (
              <Pick name="Voz" now={male ? 'bm_george' : 'bf_emma'} from={[['bm_george', 'Masculina'], ['bf_emma', 'Feminina']]} onPick={(v) => update({ kokoroVoice: v })} />
            ) : s.engine === 'browser' ? (
              <label>
                Voz
                <select value={s.browserVoice} onChange={(e) => update({ browserVoice: e.target.value })}>
                  <option value="">Automática (melhor voz do idioma)</option>
                  {p.phoneVoices.filter((v) => /^(pt|en)/i.test(v.lang)).map((v) => <option key={v.name} value={v.name}>{v.name} · {v.lang}</option>)}
                </select>
              </label>
            ) : (
              <label>
                Voz
                <select value={s.kokoroVoice} onChange={(e) => update({ kokoroVoice: e.target.value })}>
                  {p.pcVoices.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
            )}
            {!web && !p.linked && <>
              <label>Tom da voz · {(s.pitch ?? 1).toFixed(2)}×
                <input type="range" min="0.8" max="1.2" step="0.05" value={s.pitch ?? 1} onChange={(e) => update({ pitch: Number(e.target.value) })} />
              </label>
              <button type="button" onClick={() => void speakNative('Olá! Vamos experimentar esta voz em português.', 'pt-BR', male, s.rate, s.pitch).catch(() => undefined)}>Ouvir exemplo</button>
              <button type="button" onClick={() => update({ pitch: 1, rate: 1 })}>Restaurar tom e velocidade</button>
            </>}
            <label>
              <span>Velocidade da fala <output>{s.rate.toFixed(2)}×</output></span>
              <input type="range" min="0.7" max="1.5" step="0.05" value={s.rate} onChange={(e) => update({ rate: Number(e.target.value) })} />
            </label>
            <Card>
              <Switch name="Dizer “Ultron” para iniciar" now="Continuações em até 30 segundos não precisam" on={s.wakeWord} onFlip={(on) => update({ wakeWord: on })} />
            </Card>
          </>
        )}

        {page === 'talk' && (
          <>
            <Pick name="Respostas" now={s.replyStyle} from={[['short', 'Curtas'], ['detailed', 'Detalhadas']]} onPick={(v) => update({ replyStyle: v })} />
            <label>
              Como o Ultron te chama
              <input value={s.callMe} onChange={(e) => update({ callMe: e.target.value })} placeholder="senhor" />
            </label>
            <label>
              Quem o criou, quando perguntarem
              <input value={s.creator} onChange={(e) => update({ creator: e.target.value })} placeholder="Seu nome" />
              <small>Fica apenas neste celular.</small>
            </label>
            {p.adhd !== null && (
              <Card>
                <Switch name="Modo TDAH" now="Respostas curtas, próximo passo primeiro, um passo por vez" on={p.adhd} onFlip={p.onAdhd} />
              </Card>
            )}
          </>
        )}

        {page === 'look' && (
          <>
            <fieldset>
              <legend>Visual padrão</legend>
              <Card>
                {LOOKS.filter(([l]) => !web || l !== 'humanoid').map(([l, name, about]) => (
                  <label key={l} className="ps-row">
                    <span><b>{name}</b><small>{about}</small></span>
                    <input type="radio" name="look" checked={lookOf(s) === l} onChange={() => p.onLook(l === 'humanoid' ? 'humanoid' : 'orb', l === 'humanoid' ? s.orb : l)} />
                  </label>
                ))}
              </Card>
            </fieldset>
            {!web && <p className="jv-hint">O Ultron abre com este visual. Diga “modo humanoide” ou “modo orbe”, ou toque no ícone no topo.</p>}
            <fieldset>
              <legend>Cor <output>{p.accents[s.accent].label}</output></legend>
              <div className="jv-swatches">
                {(Object.keys(p.accents) as Settings['accent'][]).map((k) => (
                  <button key={k} className={s.accent === k ? 'on' : ''} style={{ '--sw': p.accents[k].c } as CSSProperties} onClick={() => update({ accent: k })} aria-label={p.accents[k].label} aria-pressed={s.accent === k} />
                ))}
              </div>
            </fieldset>
          </>
        )}

        {page === 'support' && <Support supporter={p.supporter} onKey={p.onKey} onSupport={p.onSupport} />}

        {page === 'about' && (
          <>
            {!web && <UpdateRow s={p.updates} />}
            <Card>
              {!web && <Row name="Novidades" now="O que mudou em cada versão" onClick={() => go('notes')} />}
              <Row name="O que você pode dizer" now="Exemplos de comandos do Ultron" onClick={() => go('help')} />
            </Card>
            <Links from={[['problem', 'Reportar problema', 'Abre o GitHub. Nunca publique suas chaves de IA'], ['privacy', 'Privacidade', 'O que sai do seu celular e para onde vai'], ['star', 'Código-fonte', 'Código aberto (Apache-2.0)']]} />
            <h3>Créditos</h3>
            <Links from={[['instagram', 'Criado por Nitish', '@mrashwathama no Instagram'], ...(web ? [] : [['credits', 'Projetos abertos', 'Base do Pilot'] as ['credits', string, string]])]} />
            <Reset onReset={p.onReset} />
          </>
        )}
        {page === 'help' && (
          <Card>
            {HELP.filter(([name]) => !web || WEB_HELP.includes(name)).map(([name, text, say]) => (
              <div key={name} className="ps-text">
                <b>{name}</b>
                <p>{text}</p>
                {say && <q>{say}</q>}
              </div>
            ))}
          </Card>
        )}
        {page === 'notes' && (
          <>
            {NOTES.map((n) => (
              <section key={n.version} aria-labelledby={`v${n.version}`}>
                <h3 id={`v${n.version}`}>Versão {n.version}{n.version === version && <small>Você tem esta</small>}</h3>
                <Card><Changes notes={n} /></Card>
              </section>
            ))}
            <Links from={[['releases', 'Todas as versões', 'No GitHub']]} />
          </>
        )}
      </div>
    </aside>
  );
}

/** Once after an update: what the new version brings. */
export function WhatsNew({ notes, onClose }: { notes: Notes; onClose: () => void }) {
  return (
    <div className="ph-scrim up-over" onClick={onClose}>
      <style>{CSS}</style>
      <section className="ph-sheet ps-new" role="dialog" aria-modal="true" aria-labelledby="ps-new" onClick={(e) => e.stopPropagation()}>
        <h2 id="ps-new">Novidades na versão {notes.version}</h2>
        <div className="ps-scroll" tabIndex={0} role="group" aria-label="Mudanças"><Changes notes={notes} /></div>
        <button className="ph-start" autoFocus onClick={onClose}>Entendi</button>
      </section>
    </div>
  );
}

const Changes = ({ notes }: { notes: Notes }) => notes.items.map(([name, text]) => <div key={name} className="ps-text"><b>{name}</b><p>{text}</p></div>);
const Card = ({ children }: { children: ReactNode }) => <div className="ps-card">{children}</div>;

function Row({ icon: Icon, name, now, dot, out, onClick }: { icon?: LucideIcon; name: string; now: string; dot?: boolean; out?: boolean; onClick: () => void }) {
  return (
    <button className="ps-row" onClick={onClick}>
      {Icon && <Icon size={24} strokeWidth={1.75} aria-hidden />}
      <span><b>{name}</b><small className={dot ? 'on' : ''}>{now}</small></span>
      {out ? <ExternalLink size={18} aria-hidden /> : <ChevronRight size={20} aria-hidden />}
    </button>
  );
}

function Switch({ name, now, on, onFlip }: { name: string; now: string; on: boolean; onFlip: (on: boolean) => void }) {
  return (
    <label className="ps-row">
      <span><b>{name}</b><small>{now}</small></span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onFlip(e.target.checked)} />
    </label>
  );
}

/** One of two: both are in sight, one tap. */
function Pick<T extends string>({ name, now, from, onPick }: { name: string; now: T; from: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="ps-pick">
      <span>{name}</span>
      <div className="ph-tabs pl-mode" role="group" aria-label={name}>
        {from.map(([v, label]) => <button key={v} aria-pressed={now === v} onClick={() => onPick(v)}>{label}</button>)}
      </div>
    </div>
  );
}

function Links({ from }: { from: [page: Parameters<typeof openKeyPage>[0], name: string, now: string][] }) {
  const [note, setNote] = useState('');
  return (
    <>
      <Card>
        {from.map(([page, name, now]) => <Row key={page} out name={name} now={now} onClick={() => (setNote(''), void openKeyPage(page).catch((e) => setNote(errorText(e))))} />)}
      </Card>
      {note && <p className="jv-hint" role="alert">{note}</p>}
    </>
  );
}

function Reset({ onReset }: { onReset: () => void }) {
  const [step, setStep] = useState<'' | 'ask' | 'done'>('');
  if (step !== 'ask')
    return (
      <>
        <button className="jv-reset" onClick={() => setStep('ask')}>Redefinir configurações</button>
        {step && <p className="jv-hint" role="status">Pronto. Tudo voltou ao padrão.</p>}
      </>
    );
  return (
    <div className="ps-ask" role="alertdialog" aria-label="Redefinir configurações?">
      <p>Voz, idioma, conversa, visual e cor voltam ao padrão. Suas chaves de IA, vínculo com PC e memórias são mantidos.</p>
      <button className="jv-reset jv-go" onClick={() => (onReset(), setStep('done'))}>Sim, redefinir</button>
      <button className="jv-reset" autoFocus onClick={() => setStep('')}>Cancelar</button>
    </div>
  );
}

function Support({ supporter, onKey, onSupport }: { supporter: Props['supporter']; onKey: Props['onKey']; onSupport: () => void }) {
  const [key, setKey] = useState('');
  const [bad, setBad] = useState(false);
  return (
    <>
      <p className="jv-hint">O Ultron é gratuito e de código aberto. Uma contribuição ajuda a manter o projeto.</p>
      <button className="jv-reset jv-go" onClick={onSupport}>Apoiar o Ultron</button>
      {supporter ? (
        <p className="jv-hint">Obrigado, {supporter.who}. Novos recursos chegam primeiro para você{supporter.exp < '2090' ? `, até ${supporter.exp}` : ''}.</p>
      ) : (
        <form onSubmit={(e) => (e.preventDefault(), void onKey(key).then((ok) => setBad(!ok)))}>
          <label>
            Chave de apoiador
            <input value={key} onChange={(e) => (setKey(e.target.value), setBad(false))} placeholder="PRO1...." spellCheck={false} autoCapitalize="none" />
          </label>
          <button className="jv-reset" disabled={!key.trim()}>Adicionar chave</button>
          <p className="jv-hint" role="status">
            {bad ? 'Esta chave não é válida ou expirou.' : 'Apoiadores recebem novos recursos antes. Todo o restante continua gratuito.'}
          </p>
        </form>
      )}
    </>
  );
}

const CSS = `
.jv-phone .jv-drawer.ps{position:fixed;inset:0;z-index:10;display:block;color-scheme:dark;padding-top:0;animation:ps-in .22s cubic-bezier(.2,.8,.2,1)}
.ps-head{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:8px;max-width:640px;margin:0 auto;padding:max(env(safe-area-inset-top),36px) 0 14px;background:#0d0404}
.ps-head .ph-ico{flex:none;margin-left:-10px}
.jv-phone .ps-head h2{flex:1;min-width:0;line-height:1.15;outline:none;overflow-wrap:anywhere}
.ps-page{display:flex;flex-direction:column;gap:22px;max-width:640px;margin:0 auto;padding-top:6px;animation:ps-in .22s cubic-bezier(.2,.8,.2,1)}
@keyframes ps-in{from{opacity:0;transform:translateX(24px)}}
.ps-card{overflow:hidden;border:1px solid var(--edge);border-radius:24px;background:#1d0b0b}
.ps-card>*+*{border-top:1px solid var(--edge)}
.jv-phone .jv-drawer .ps-row{display:flex;flex-direction:row;align-items:center;gap:18px;width:100%;min-height:72px;padding:12px 18px;border-width:0;background:none;color:var(--text);text-align:left;font:400 16px/1.35 "Geist Variable",sans-serif}
.ps-card>.ps-row+.ps-row{border-top:1px solid var(--edge)!important}
.ps-row:active{background:rgba(255,255,255,.07)}
.ps-row:focus-visible{outline-offset:-3px}
.ps-row>svg{flex:none;color:var(--muted)}.ps-row>svg:first-child{color:color-mix(in srgb,var(--acc) 62%,#fff)}
.ps-row span{flex:1;min-width:0}.ps b,.ps-new b{font-weight:500}.ps-row b{display:block;font-size:17px}
.ps small{display:block;margin-top:2px;font-size:14px;line-height:1.4;color:var(--muted);overflow-wrap:anywhere}
.ps small.on{color:var(--text)}.ps small.on::before{content:"";display:inline-block;width:8px;height:8px;margin-right:8px;border-radius:50%;background:var(--acc)}
.ps legend output{float:none;margin-left:10px;font-size:15px;font-weight:400;color:var(--muted)}
.ps-pick{display:flex;flex-direction:column;gap:8px;font-size:15px;color:var(--muted)}
.ps-pick .ph-tabs button,.ps .pl-mode button{min-width:0;padding-inline:8px;overflow-wrap:anywhere}
.ps input[type=radio]{flex:none;width:24px;height:24px;margin:0;accent-color:var(--acc)}
.ps-text{padding:16px 18px;font-size:16px;line-height:1.45}.ps-text b{font-size:17px}
.ps-text p{margin:4px 0 0;color:var(--muted);text-wrap:pretty}.ps-text q{display:block;margin-top:8px;color:var(--text)}
.ps h3{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 12px;margin:0 0 10px;font:500 18px/1.3 "Geist Variable",sans-serif;color:var(--text)}
.ps h3 small{margin:0}
.ps form,.ps-ask{display:flex;flex-direction:column;gap:14px}.ps-ask p{margin:0;font-size:16px;line-height:1.45;color:var(--text)}
.ps .jv-hint{margin:0}.ps .jv-reset{flex:none}
.jv-phone .jv-drawer .pu.ps-pu{position:static;padding:0;overflow:visible;background:none}
.jv-phone .ps-new{height:auto;max-height:86dvh;padding:28px 0 max(env(safe-area-inset-bottom),20px)}
.ps-new h2{margin:0;padding:0 24px 8px;font:400 26px/1.2 "Geist Variable",sans-serif;letter-spacing:-.02em}
.ps-scroll{flex:1;min-height:0;overflow-y:auto;padding:0 6px;margin-bottom:14px}.ps-scroll>*+*{border-top:1px solid var(--edge)}
.ps-new .ph-start{flex:none}
/* narrow phones, big text: the colours wrap */
.jv-phone .ps .jv-swatches{flex-wrap:wrap;justify-content:flex-start;gap:12px}
@media (prefers-reduced-motion:reduce){.jv-phone .jv-drawer.ps,.ps-page{animation:none}}
`;

function PilotModels({ link, save, gemma }: { link: PhoneLink; save: (v: PhoneLink) => void; gemma: () => void }) {
  const id = link.pilotModel || 'cloud';
  const [status, setStatus] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => {
    setStatus('');
    setNote('');
    if (id === 'cloud') return;
    let alive = true;
    const poll = () => void invoke<{state: string; done: number}>('plugin:ultronbrain|gemmastatus', { modelId: id })
      .then(r => { if (alive) setStatus(r.state === 'loading' ? Math.min(100, Math.round(r.done * 100)) + '%' : r.state) })
      .catch(() => { if (alive) setNote('Não foi possível verificar o modelo.') });
    poll();
    const timer = setInterval(poll, 1500);
    return () => { alive = false; clearInterval(timer) };
  }, [id]);
  const manage = (remove: boolean) => {
    setNote('');
    void invoke(remove ? 'plugin:ultronbrain|gemmadelete' : 'plugin:ultronbrain|gemmaget', { modelId: id })
      .catch(e => setNote(errorText(e)));
  };
  return <section className="pu ps-pu">
    <label>Modelo do Pilot
      <select value={id} onChange={e => save({ ...link, pilotModel: e.target.value as PhoneLink['pilotModel'] })}>
        <option value="cloud">Nuvem · usa as chaves configuradas</option>
        <option value="gemma">Gemma 4 E2B · 2,5 GB</option>
        <option value="qwen3">Qwen3 0,6B · 614 MB</option>
        <option value="qwen25">Qwen2.5 1,5B · 1,6 GB</option>
      </select>
    </label>
    {id !== 'cloud' && <>
      <p>Experimental. Só o Pilot usa esta seleção. O texto da tela fica no aparelho. Ative o Pilot e peça a tarefa completa.</p>
      <p role="status">{({ ready: 'Instalado', none: 'Ainda não baixado', checking: 'Verificando arquivo', waiting: 'Aguardando Wi-Fi', failed: 'Falha no download' } as Record<string,string>)[status] || status}</p>
      {id === 'gemma' ? <button type="button" onClick={gemma}>Gerenciar Gemma</button> :
        status && status !== 'checking' && (status === 'none' || status === 'failed'
          ? <button type="button" onClick={() => manage(false)}>Baixar por Wi-Fi</button>
          : <button type="button" onClick={() => manage(true)}>{status === 'ready' ? 'Remover modelo' : 'Cancelar download'}</button>)}
      {note && <p role="alert">{note}</p>}
    </>}
  </section>;
}
