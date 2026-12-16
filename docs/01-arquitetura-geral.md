# 01. Arquitetura Geral & Stack

[← Voltar ao Índice](README.md)

---

## Visão Geral

O **RabiscoLab Studio** combina um servidor local em Node.js/Express, um estúdio web em React/Vite com preview em tempo real (`@remotion/player`) e um renderizador de vídeo programático (`@remotion/renderer` + FFmpeg) para produzir Shorts/Reels didáticos em **1080×1920 @ 30fps (H.264 + AAC)**.

```text
┌───────────────────────────┐       HTTP/JSON        ┌──────────────────────────────┐
│   Estúdio Web (Vite)      │ ◄────────────────────► │   API Express (:3001)        │
│   src/studio/             │                        │   src/server/                │
│   - Preview @remotion     │   /media/* (WAV/MP4)   │   - Escritório Multiagente   │
│   - Inspetor & Modal IA   │ ◄───────────────────── │   - Gemini TTS + Aligner     │
└───────────────────────────┘                        │   - SoundEngine + Renderer   │
                                                     └──────────────┬───────────────┘
                                                                    │
                                                                    ▼
                                                     ┌──────────────────────────────┐
                                                     │  Composição Remotion (SVG)   │
                                                     │  src/video/                  │
                                                     │  - Rough.js + Prefabs DSL v2 │
                                                     │  - Professor + Legendas      │
                                                     └──────────────────────────────┘
```

---

## Stack Tecnológica

| Camada | Tecnologias |
|---|---|
| **Linguagem & Runtime** | TypeScript 5.9 (`tsc --noEmit`), Node.js (ESM via `tsx`) |
| **Interface Web** | React 18, Vite 6, Lucide Icons, CSS responsivo (`100dvh`) |
| **Motor de Vídeo** | Remotion 4 (`@remotion/player`, `@remotion/bundler`, `@remotion/renderer`) |
| **Estilo Hand-Drawn** | `roughjs` + SVG procedural com efeito *boil* orgânico |
| **Backend & Mídia** | Express 4, `dotenv`, sistema `ffmpeg`/`ffprobe` |
| **Provedores de IA** | `@google/genai` (Gemini + TTS), OpenRouter, NVIDIA NIM |

---

## Estrutura de Pastas

```text
animacoes/
├── index.html                  # Entrada HTML (viewport-fit=cover + fontes)
├── package.json                # Scripts dev, build, typecheck, remotion:studio
├── docs/                       # Esta wiki técnica
├── projects/                   # Dados persistidos em disco (não versionar WAV/MP4)
│   ├── _audio_library/         # 7 WAVs procedurais (4 SFX + 3 trilhas BGM)
│   ├── _checkpoints/           # Checkpoints temporários de geração multiagente
│   ├── encanamento-casa/       # Projeto modelo nativo (template plumbing-house)
│   ├── cafeteira-italiana/     # Projeto modelo nativo (template declarative-dsl)
│   └── <slug-do-projeto>/
│       ├── project.json        # Especificação completa (ProjectSpec)
│       ├── audio/*.wav         # Narrações geradas por cena (cache por hash)
│       └── exports/*.mp4       # Vídeos Full HD exportados (mantém os 2 últimos)
└── src/
    ├── shared/                 # Tipos e cálculos compartilhados (Browser + Node)
    │   ├── types.ts            # ProjectSpec, SceneSpec, SceneMood, NarrativeFormatId
    │   ├── worldDsl.ts         # DeclarativeWorldSpec, PrefabAssetSpec, SceneAssetInstance
    │   ├── timeline.ts         # Timeline áudio-primeiro, beats, RMS lip-sync, SFX cues
    │   ├── defaultProject.ts   # Preset encanamento-casa
    │   └── mokaPreset.ts       # Preset cafeteira-italiana
    ├── video/                  # Composição Remotion pura (1080×1920)
    │   ├── DidacticVideo.tsx   # Orquestrador visual + áudio + câmera + mood
    │   ├── world/              # DeclarativeWorld, PlumbingWorld, NightSky
    │   ├── character/          # Professor.tsx (poses, expressões, piscar, boca RMS)
    │   ├── captions/           # CaptionsOverlay.tsx (3 estilos palavra-a-palavra)
    │   └── handdrawn/          # roughUtils.ts + RoughShape.tsx
    ├── server/                 # Backend Express + IA + Áudio + Render
    │   ├── index.ts            # Rotas REST e serving estático /media
    │   ├── aiGenerator.ts      # Fachada para orquestrador e refino visual
    │   ├── aiDirector.ts       # Refino rápido de cena única
    │   ├── agents/             # Escritório de agentes especialistas + shared.ts
    │   ├── worldComposer.ts    # Encaixe de superfícies, orçamento de rótulos, lupas
    │   ├── worldValidator.ts   # Guardião determinístico pré/pós QA
    │   ├── tts.ts              # Google Studio TTS + preview offline + RMS
    │   ├── aligner.ts          # Alinhamento de palavras (Gemini áudio + fallback RMS)
    │   ├── soundEngine.ts      # Sintetizador WAV de BGM e SFX
    │   └── renderer.ts         # Render Full HD (Remotion + fallback FFmpeg)
    └── studio/                 # Aplicação Web do Estúdio
        ├── App.tsx             # Shell principal (3 colunas desktop / 4 abas mobile)
        ├── api.ts              # Cliente HTTP tipado
        ├── styles.css          # Tema escuro + media queries mobile/tablet
        └── components/         # NewProjectModal.tsx, SceneInspector.tsx
```

---

## Princípio de Persistência

Todo projeto é armazenado em `projects/<id>/project.json` como um único documento `ProjectSpec` autocontido. Alterações no estúdio podem ser salvas a qualquer momento via `PUT /api/projects/:id`, mantendo áudios em cache e permitindo re-exportar sem regenerar o roteiro ou as ilustrações.
