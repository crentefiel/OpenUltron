import { useEffect, useState } from 'react';
import { ArrowLeft, Check, KeyRound, Monitor, Smartphone, X } from 'lucide-react';
import { cloudNames, copyPcKeys, errorText, forgetPaidPcKeys, FREE, gemmaDelete, gemmaGet, gemmaState, keyOwner, openKeyPage, pasteKey, pcKeys, tryKey, type GemmaState, type Paid, type Provider } from '../lib/brain';
import type { PhoneLink } from '../lib/phone';

export type SetupStep = 'start' | 'key' | 'gemma';
const NAMES: Record<Provider, string> = { openrouter: 'OpenRouter', nvidia: 'NVIDIA', google: 'Google', claude: 'Claude', openai: 'OpenAI' };
const BRAINS: (Provider | 'other')[] = ['openrouter', 'nvidia', 'google', 'claude', 'openai', 'other'];
const SIGN_IN: Record<Provider, string> = {
  openrouter: 'É gratuito, sem cartão.',
  nvidia: 'É gratuito; pode pedir seu número de telefone.',
  google: 'É gratuito, sem cartão e ótimo com fotos. No plano gratuito, o Google pode usar o que você envia para melhorar seus produtos. Se ativar cobrança lá, será cobrado.',
  claude: 'Você paga à Anthropic pelo uso.',
  openai: 'Você paga à OpenAI pelo uso.',
};
const MAKE: Record<Provider, string> = { openrouter: 'Create Key', nvidia: 'Generate API Key', google: 'Create API key', claude: 'Create Key', openai: 'Create new secret key' };

/** Gemma's download, looked at every second. */
export function useGemma(): GemmaState | null {
  const [gemma, setGemma] = useState<GemmaState | null>(null);
  useEffect(() => {
    const look = () => void gemmaState().then(setGemma);
    look();
    const id = setInterval(look, 1000);
    return () => clearInterval(id);
  }, []);
  return gemma;
}

/** First run on the phone: three ways, none needs the others. Later the same steps are pages in Settings. */
export function PhoneSetup(p: { link: PhoneLink; step: SetupStep; onStep: (s: SetupStep) => void; onSave: (l: PhoneLink) => void; onScan: () => void; onClose: () => void }) {
  const { link, step, onStep: setStep } = p;
  const gemma = useGemma();
  const clouds = cloudNames(link);
  const ready = clouds.length > 0 || gemma?.state === 'ready';
  return (
    <div className="pu" role="dialog" aria-modal="true" aria-label="Configurar Ultron">
      <header>
        {step === 'start' ? <span /> : <button className="ph-ico" onClick={() => setStep('start')} aria-label="Voltar"><ArrowLeft size={24} /></button>}
        <button className="ph-ico" onClick={p.onClose} aria-label="Fechar configuração"><X size={24} /></button>
      </header>
      {step === 'start' && (
        <>
          <h2>Como devo pensar?</h2>
          <p>Escolha uma opção. Há alternativas gratuitas e você pode adicionar outras depois.</p>
          <button className="pu-way" onClick={p.onScan}>
            <Monitor size={26} aria-hidden />
            <span><b>Vincular meu PC</b><small>Já usa o Ultron no PC? Escaneie o QR Code.</small></span>
          </button>
          <button className="pu-way" onClick={() => setStep('key')}>
            {clouds.length ? <Check size={26} aria-hidden /> : <KeyRound size={26} aria-hidden />}
            <span><b>Chave de IA</b><small>{clouds.length ? `Pronto: ${clouds.join(', ')}` : 'Grátis no OpenRouter, NVIDIA ou Google. Ou sua chave Claude/OpenAI.'}</small></span>
          </button>
          <button className="pu-way" onClick={() => setStep('gemma')}>
            {gemma?.state === 'ready' ? <Check size={26} aria-hidden /> : <Smartphone size={26} aria-hidden />}
            <span><b>Neste celular</b><small>{gemma?.state === 'ready' ? 'Pronto: Google Gemma' : 'Google Gemma. Sem chave, privado e offline. 2,5 GB.'}</small></span>
          </button>
          <button className={ready ? 'jv-reset jv-go' : 'jv-reset'} onClick={p.onClose}>{ready ? 'Concluir' : 'Depois'}</button>
        </>
      )}
      {step === 'key' && (
        <>
          <h2>Suas chaves de IA</h2>
          <KeyStep link={link} onSave={p.onSave} />
        </>
      )}
      {step === 'gemma' && (
        <>
          <h2>Gemma neste celular</h2>
          <GemmaStep link={link} gemma={gemma} onSave={p.onSave} onDone={() => setStep('start')} />
        </>
      )}
      <style>{SETUP_CSS}</style>
    </div>
  );
}

/** Every AI service in its own section: its key, and a switch once it has one. A paid one asks before it goes on. */
export function KeyStep({ link, onSave }: { link: PhoneLink; onSave: (l: PhoneLink) => void }) {
  const [open, setOpen] = useState<Provider | null>(null);
  const [asking, setAsking] = useState<Paid | null>(null);
  const [key, setKey] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [paidBusy, setPaidBusy] = useState(false);
  const [paidNote, setPaidNote] = useState('');
  const pc = pcKeys();
  const show = (p: Provider | null) => (setOpen(p), setKey(''), setNote(''));

  const add = async (raw: string) => {
    const k = raw.trim();
    const owner = keyOwner(k);
    setKey(k);
    if (!owner) return setNote('Isso não parece ser uma chave de IA. Elas começam assim: OpenRouter sk-or-, NVIDIA nvapi-, Google AQ. ou AIza, Claude sk-ant-api, OpenAI sk-proj-.');
    setBusy(true);
    setNote('Verificando…');
    const problem = await tryKey(link, owner, k);
    setBusy(false);
    if (problem) return setNote(problem);
    onSave({ ...link, [owner]: k });
    show(null);
    if (!FREE.includes(owner)) setAsking(owner as Paid);
  };
  const flip = (b: Provider | 'other', on: boolean) => {
    if (FREE.includes(b as Provider)) onSave({ ...link, off: on ? link.off.filter((x) => x !== b) : [...link.off, b as Provider] });
    else if (on) {
      setPaidNote('');
      setAsking(b as Paid);
    } else {
      forgetPaidPcKeys();
      onSave({ ...link, paid: '' });
    }
  };
  const enablePaid = async (b: Paid) => {
    setPaidNote('');
    const cur = pcKeys();
    const hasOwn = b === 'other' ? !!link.cloudKey : !!link[b];
    const hasCopied = b === 'other' ? !!cur.other : !!cur[b];
    if (!hasOwn && !hasCopied) {
      if (!link.address || !link.key) {
        return setPaidNote('Link your PC first to copy its key, or add one below.');
      }
      setPaidBusy(true);
      const ok = await copyPcKeys(link.address, link.key, true);
      setPaidBusy(false);
      const latest = pcKeys();
      const copied = ok && (b === 'other' ? !!latest.other : !!latest[b]);
      if (!copied) {
        return setPaidNote(`Connect to your PC first to copy its ${b === 'other' ? 'AI' : NAMES[b]} key, or add one below.`);
      }
    }
    onSave({ ...link, paid: b });
    setAsking(null);
  };

  return (
    <>
      <p>As gratuitas se revezam quando uma está ocupada. Uma paga só é usada enquanto você ativá-la.</p>
      {BRAINS.map((b) => {
        const free = FREE.includes(b as Provider);
        const pcHasAvail = !free && !!pc.paid_available?.includes(b as Paid);
        const mine = b === 'other' ? link.cloudKey : link[b];
        const hasCopied = !!(mine || pc[b]);
        const has = hasCopied || pcHasAvail;
        if (b === 'other' && !has) return null; // added in Settings, AI and keys, "Another AI"
        const name = b === 'other' ? 'Outra IA' : NAMES[b];
        const on = hasCopied && (free ? !link.off.includes(b as Provider) : link.paid === b);
        const keySource = mine ? 'Chave adicionada' : pc[b] ? 'Chave do seu PC' : 'Chave no seu PC';
        return (
          <section key={b} className="pu-ai" aria-label={name}>
            <div>
              <button onClick={() => b !== 'other' && show(open === b ? null : b)} aria-expanded={open === b}>
                <b>{name}</b>
                <small>{free ? 'Grátis' : 'Paga'} · {!has ? 'Adicionar chave' : `${keySource}, ${on ? 'ligada' : 'desligada'}`}</small>
              </button>
              {has && <input type="checkbox" role="switch" checked={on} onChange={(e) => flip(b, e.target.checked)} aria-label={`Usar ${name}`} />}
            </div>
            {asking === b && (
              <div className="pu-cost" role="alertdialog" aria-label={`Usar ${name}?`}>
                <p><b>Isso gera custos.</b> {name} é uma API paga: cada resposta é cobrada na sua conta. Verifique se há créditos.</p>
                <button className="jv-reset jv-go" disabled={paidBusy} onClick={() => void enablePaid(b as Paid)}>
                  {paidBusy ? 'Copiando chave do PC…' : `Sim, usar ${name}`}
                </button>
                <button className="jv-reset" disabled={paidBusy} onClick={() => (setAsking(null), setPaidNote(''))}>Manter desligada</button>
                {paidNote && <p role="status">{paidNote}</p>}
              </div>
            )}
            {open === b && (
              <>
                <ol>
                  <li>
                    Abra {name} e faça login. {SIGN_IN[b]}
                    <button className="jv-reset jv-go" onClick={() => void openKeyPage(b).catch((e) => setNote(errorText(e)))}>Abrir {name}</button>
                  </li>
                  <li>Toque em <b>{MAKE[b]}</b>, dê qualquer nome e copie a chave.</li>
                  <li>
                    Volte aqui e cole a chave.
                    <button className="jv-reset jv-go" disabled={busy} onClick={() => void pasteKey().then(add).catch((e) => setNote(errorText(e)))}>Colar minha chave</button>
                  </li>
                </ol>
                <form onSubmit={(e) => (e.preventDefault(), void add(key))}>
                  <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Ou digite aqui" aria-label="Chave de IA" autoComplete="off" />
                  {key && <button className="jv-reset" disabled={busy}>Adicionar</button>}
                </form>
                <p role="status">{note || 'A chave fica neste celular e vai somente para esse serviço.'}</p>
                {mine && <button className="jv-reset" onClick={() => (onSave({ ...link, [b]: '', paid: link.paid === b ? '' : link.paid }), show(null))}>Remover esta chave</button>}
              </>
            )}
          </section>
        );
      })}
    </>
  );
}

export function GemmaStep({ link, gemma, onSave, onDone }: { link: PhoneLink; gemma: GemmaState | null; onSave: (l: PhoneLink) => void; onDone?: () => void }) {
  const [note, setNote] = useState('');
  const s = gemma?.state ?? 'none';
  const pct = Math.min(100, Math.round((gemma?.done ?? 0) * 100));
  const get = () => (setNote(''), void gemmaGet().catch((e) => setNote(errorText(e))));
  return (
    <>
      <p>A IA gratuita do Google roda dentro do seu celular. Ela responde e vê imagens sem internet, e nada sai do aparelho. Chaves na nuvem são mais rápidas e economizam bateria.</p>
      {gemma?.lowMemory && s !== 'ready' && <p className="pu-warn">Este celular tem menos de 6 GB de memória, então o Gemma pode ficar lento ou fechar. Uma chave gratuita funciona melhor aqui.</p>}
      {(s === 'none' || s === 'failed') && (
        <>
          {s === 'failed' && !note && <p role="status">O download não terminou. Tente novamente.</p>}
          <button className="jv-reset jv-go" onClick={get}>Baixar (2,5 GB, no Wi‑Fi)</button>
        </>
      )}
      {(s === 'loading' || s === 'waiting' || s === 'checking') && (
        <>
          <progress max={100} value={s === 'checking' ? 100 : pct} aria-label="Download do Gemma" />
          <p role="status">
            {s === 'checking' ? 'Verificando download…' : s === 'waiting' ? `Aguardando Wi‑Fi (${pct}%). Se já estiver no Wi‑Fi, verifique se a rede não está marcada como limitada.` : `${pct}%. Você pode sair do Ultron, continua baixando.`}
          </p>
        </>
      )}
      {s === 'ready' && (
        <>
          <label className="pu-check">
            <input type="checkbox" checked={link.gemmaFirst} onChange={(e) => onSave({ ...link, gemmaFirst: e.target.checked })} />
            <span><b>Sempre usar o Gemma primeiro</b><small>Desligado: o Gemma entra quando não há internet ou chave.</small></span>
          </label>
          {onDone && <button className="jv-reset jv-go" onClick={onDone}>Concluir</button>}
        </>
      )}
      {s !== 'none' && s !== 'checking' && (
        <button className="jv-reset" onClick={() => void gemmaDelete()}>{s === 'ready' ? 'Remover (libera 2,5 GB)' : 'Cancelar'}</button>
      )}
      <p role="alert">{note}</p>
    </>
  );
}

export const SETUP_CSS = `
.pu{position:absolute;inset:0;z-index:11;display:flex;flex-direction:column;gap:16px;overflow-y:auto;padding:max(env(safe-area-inset-top),36px) 20px max(env(safe-area-inset-bottom),28px);background:#0d0404;color:var(--text);font:400 16px/1.45 "Geist Variable",sans-serif}
.pu>header{display:flex;justify-content:space-between;flex:none}
.pu h2{margin:0 0 -4px;font-size:32px;font-weight:300;line-height:1.15;letter-spacing:-.02em}
.pu p{margin:0;color:var(--muted)}.pu p:empty{display:none}.pu .pu-warn{color:#ffb4a0}
.pu-way{display:flex;align-items:center;gap:18px;flex:none;min-height:96px;padding:18px 20px;border:1px solid var(--edge);border-radius:28px;background:#1d0b0b;color:var(--text);text-align:left;font:inherit}
.pu-way:active{background:#2c1010}.pu-way svg{flex:none;color:var(--acc)}
.pu b{font-weight:500}.pu-way b{font-size:18px}.pu small{display:block;margin-top:2px;font-size:15px;line-height:1.4;color:var(--muted)}
.pu .jv-reset{flex:none;width:100%;min-height:52px;border:1px solid var(--edge);border-radius:26px;background:none;color:var(--text);font:500 16px "Geist Variable",sans-serif}
.pu .jv-go{border-color:var(--acc);background:color-mix(in srgb,var(--acc) 22%,transparent)}.pu .jv-reset:disabled{opacity:.5}
.pu-ai{flex:none;display:flex;flex-direction:column;gap:16px;padding:6px 20px;border:1px solid var(--edge);border-radius:28px;background:#1d0b0b}
.pu-ai>div:first-child{display:flex;align-items:center;gap:16px}.pu-ai>div:first-child>button{flex:1;min-height:60px;padding:0;border:0;background:none;color:var(--text);text-align:left;font:inherit}
.pu-ai>:last-child:not(:first-child){margin-bottom:14px}.pu-cost{display:flex;flex-direction:column;gap:12px}.pu-cost p{color:#ffb4a0}
.pu ol{margin:0;padding:0;list-style:none;counter-reset:s;display:flex;flex-direction:column;gap:18px}
.pu li{position:relative;padding-left:42px;counter-increment:s}
.pu li::before{content:counter(s);position:absolute;left:0;top:-3px;width:28px;height:28px;border-radius:50%;background:rgba(255,255,255,.1);text-align:center;font-size:15px;line-height:28px}
.pu li .jv-reset{margin-top:12px}
.pu form{display:flex;gap:10px}.pu form .jv-reset{width:auto;padding:0 22px}
.pu input[type=password]{flex:1;min-width:0;height:52px;padding:0 18px;border:1px solid var(--edge);border-radius:26px;background:#1d0b0b;color:var(--text);font:inherit}
.pu progress{width:100%;height:8px;accent-color:var(--acc)}
.pu-check{display:flex;gap:16px;align-items:center;min-height:56px}.pu-check input{flex:none;width:24px;height:24px;accent-color:var(--acc)}
`;
