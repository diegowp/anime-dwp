# 04. Roteiro Iterativo, Timeline & Legendas

[← Voltar ao Índice](README.md)

---

## Formatos Narrativos ([types.ts](file:///c:/Users/diego/Documents/animacoes/src/shared/types.ts))

O estúdio suporta dois estilos de roteiro definidos em `ProjectMeta.narrativeFormat`:

1. **`iterative-refinement` ("Tentativa e Aprimoramento"):**
   - Constrói micro-ganchos em cadeia: **Problema → Tentativa Intuitiva → Falha/Por quê → Ajuste → Solução Validada**.
   - Não possui trava fixa de 4–6 cenas; usa cenas curtas e dinâmicas (6–10 cenas) dentro de um **teto rígido de 2 minutos** (`targetDurationSec` até `115s`), verificado pelo Guardião de Tempo (`estimateScriptDurationSec` + `compressScriptToDuration`).
   - Cada cena carrega `narrativePhase` (`problem | attempt | why | refinement | solution`), `outcome` (`fail | partial | success`) e `activeStates`.
2. **`direct-explanation` ("Explicação Direta"):**
   - Fluxo didático clássico: gancho exterior → abertura interna (*cutaway*) → visão integrada final.

---

## Timeline Áudio-Primeiro ([timeline.ts](file:///c:/Users/diego/Documents/animacoes/src/shared/timeline.ts))

A duração do vídeo é **dirigida pelo áudio**, nunca por timers arbitrários:
- Quando `scene.audio` existe, a duração da cena é `audio.durationSec + paddingSec` (padrão `0.45s` entre cenas, `0.7s` na cena final).
- Sem áudio gerado, `estimateNarrationDurationSec` estima o tempo pela quantidade de palavras em português (~2,35 palavras/s).
- `computeTimeline(project)` gera os intervalos exatos `startFrame` / `endFrame` a 30 fps.

---

## Sincronia por Palavra (`beats`)

Cada cena pode disparar ações visuais sincronizadas à fala em `SceneSpec.beats`:
- `atWord`: palavra-gatilho (comparação insensível a acentos via `normalizeWord`). Se não encontrada, usa `atProgress` (`0..1`) como fallback.
- Ações (`BeatAction`):
  - `'startFlow'`: ativa fluxo animado (`flowId`) no instante da palavra.
  - `'highlight'`: desenha o `HighlightRing` ao redor de um `target`.
  - `'showLabel'`: exibe callout hand-drawn (`HandDrawnCallout`).
  - `'showQuestionMarks'`: anima pontos de interrogação flutuantes (comum na Cena 1).
  - `'showSmellBlock'`: bloqueio visual no preset de encanamento.

---

## Personagem Professor ([Professor.tsx](file:///c:/Users/diego/Documents/animacoes/src/video/character/Professor.tsx))

Posicionado na zona segura inferior esquerda (`x ≈ 190`, `y ≈ 1395`):
- **7 poses:** `presenting`, `pointing_up`, `pointing_right`, `pointing_left`, `thinking`, `surprised`, `celebrating`.
- **4 expressões:** `happy`, `curious`, `surprised`, `proud`.
- **Piscar natural e *lip-sync*:** pisca periodicamente e abre a boca proporcionalmente ao envelope `rmsPerFrame` extraído do WAV real da cena.

---

## Legendas e Temas Visuais ([CaptionsOverlay.tsx](file:///c:/Users/diego/Documents/animacoes/src/video/captions/CaptionsOverlay.tsx))

- **3 estilos de legenda (`captionStyle`):**
  - `'notebook-pill'`: balão estilo caderno com marca-texto amarelo na palavra ativa.
  - `'bold-shorts'`: letras grandes com contorno espesso estilo Shorts/Reels.
  - `'minimal-dark'`: faixa escura translúcida minimalista.
- **4 temas de papel (`world.theme`):** `paper-warm`, `blueprint-light`, `mint-studio`, `craft-peach`.
