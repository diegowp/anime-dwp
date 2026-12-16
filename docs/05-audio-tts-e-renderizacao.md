# 05. Narração TTS, Sound Design & Exportação Full HD

[← Voltar ao Índice](README.md)

---

## Síntese de Voz — Gemini TTS ([tts.ts](file:///c:/Users/diego/Documents/animacoes/src/server/tts.ts))

- **Modelos:** prioriza `gemini-3.8-flash-tts`, com fallback para `gemini-3.8-flash-lite-tts` e `gemini-2.5-flash-preview-tts`.
- **Regra de transcrição literal (*verbatim*):** os modelos TTS recebem **exclusivamente** `narration.trim()` em `contents` (sem instruções de estilo no texto, para o modelo não ler o prompt em voz alta), usando `speechConfig.languageCode: 'pt-BR'` e `prebuiltVoiceConfig.voiceName` (ex.: `Kore`, `Fenrir`, `Zephyr`, `Puck`, `Aoede`, `Charon`, `Leda`, `Orus`).
- **Cache inteligente (`computeNarrationHash`):** gera hash SHA-256 (`v: 2`) combinando texto, modelo, voz e provedor; evita re-sintetizar cenas cujo texto não mudou.
- **Fallback Offline:** sem `GEMINI_API_KEY`, sintetiza um WAV rítmico suave local para pré-visualizar ritmo e exportar testes.
- **Envelope RMS:** `computeRmsPerFrame` calcula a amplitude normalizada (`0..1`) para cada frame de 30 fps, alimentando o *lip-sync* do Professor.

---

## Alinhamento de Palavras ([aligner.ts](file:///c:/Users/diego/Documents/animacoes/src/server/aligner.ts))

Após gerar o WAV:
1. Envia o áudio + lista exata de tokens para um modelo rápido (`alignSceneAudioWords`) obter `startSec`/`endSec` por palavra.
2. Valida monotonia e coerência temporal; se o modelo falhar ou retornar timestamps deslocados, aplica automaticamente o **alinhamento guiado por envelope RMS** (`alignWordsWithRmsEnvelope`), detectando início/fim reais da fala.

---

## Sound Design Procedural ([soundEngine.ts](file:///c:/Users/diego/Documents/animacoes/src/server/soundEngine.ts))

Na inicialização, o servidor sintetiza 7 arquivos WAV (24 kHz) em `projects/_audio_library/`:
- **4 SFX:** `sfx_pop.wav`, `sfx_pencil.wav`, `sfx_whoosh.wav`, `sfx_chime.wav` — disparados automaticamente (`computeSfxCues` em [timeline.ts](file:///c:/Users/diego/Documents/animacoes/src/shared/timeline.ts)) em aberturas de *cutaway*, aparição de lupas, fluxos e destaques.
- **3 Trilhas BGM em loop:** `bgm_curious.wav` (kalimba/marimba), `bgm_upbeat.wav` (pizzicato) e `bgm_calm.wav` (Rhodes suave), além da opção `'none'`.
- **Auto-ducking:** abaixa a trilha de fundo para ~28% durante a fala do narrador e sobe suavemente nas pausas.

---

## Exportação Full HD MP4 ([renderer.ts](file:///c:/Users/diego/Documents/animacoes/src/server/renderer.ts))

O renderizador gera vídeos `1080×1920 @ 30fps` em H.264 (`yuv420p`) + AAC estéreo 44.1/48 kHz:
1. Faz *bundle* da composição `src/video/index.ts` com `@remotion/bundler`.
2. **Preflight do compositor (`canUseBundledCompositor`):**
   - **Modo nativo:** usa `renderMedia` diretamente quando o compositor nativo do Remotion está liberado.
   - **Modo fallback FFmpeg:** se o binário empacotado falhar no ambiente sandbox, renderiza apenas os frames visuais (`renderFrames` com `muteAudioTracks: true`) e usa o `ffmpeg` do sistema para mixar narração + SFX + trilha BGM com filtros `sidechaincompress` (ducking real) e `alimiter`.
3. **Limpeza automática:** `pruneOldExports` mantém apenas os **2 MP4s mais recentes** por projeto na pasta `exports/`.
4. Também expõe `renderScenePreviewStills` para gerar PNGs reais usados pelo Agente 7 (QA Visual).
