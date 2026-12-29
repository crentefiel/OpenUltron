# OpenUltron para Android (Português — `pt-BR`)

Versão **somente Android** do [OpenUltron](https://github.com/codeWithNitish01/OpenUltron) (licença Apache-2.0), adaptada para falar, ouvir, entender comandos e exibir a interface em **Português do Brasil (`pt-BR`)** por padrão.

## O que está incluído

- **Interface Android em Português**: HUD principal, configurações, assistente inicial, visão por câmera, notificações, atualizações e Pilot.
- **Voz e IA em `pt-BR` por padrão**: reconhecimento de voz (`SpeechRecognizer`), síntese de voz (`TextToSpeech`), prompt de sistema do Ultron e Gemma local configurados para responder sempre em Português do Brasil.
- **Comandos instantâneos offline (bilíngue PT-BR + EN)**: alarmes, timers, lembretes, volume, mídia, lanterna, bateria, ligar para número, abrir aplicativos, configurações e resumo matinal.
- **Memória, clima, notícias e notificações em Português**: previsão via Open-Meteo (`language=pt`), notícias via Google News Brasil (`pt-BR` / `BR`), Wikipédia em português e leitura/resposta de notificações com confirmação por voz (`Sim` / `Não`).
- **Pilot (Acessibilidade Android 11+)**: confirmações de segurança e avisos em Português; bloqueia apps bancários, campos de senha e cartões.
- **CI/CD automático**: compila o frontend, executa os testes Vitest e Kotlin JUnit, gera o APK ARM64 Release assinado e publica em [Releases](https://github.com/crentefiel/OpenUltron/releases).

## Download do APK

Baixe o APK assinado mais recente em:
**https://github.com/crentefiel/OpenUltron/releases/tag/android-v1.0.12**

## Estrutura do repositório

- `android/` — Projeto Tauri v2 Android e plugins nativos Kotlin (`com.ultron.phone`)
- `frontend/` — Interface React/Vite/TypeScript do HUD móvel e lógica de voz/comandos
- `.github/workflows/android-apk.yml` — Pipeline GitHub Actions de build e assinatura do APK

## Créditos e Licença

Derivado de `codeWithNitish01/OpenUltron` sob a licença **Apache-2.0** (veja `LICENSE` e `NOTICE`).
