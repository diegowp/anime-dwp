# 02. Pipeline Multiagente & Modelos de IA

[← Voltar ao Índice](README.md)

---

## Visão Geral do Escritório de Produção

A geração de um vídeo completo é orquestrada por [orchestrator.ts](file:///c:/Users/diego/Documents/animacoes/src/server/agents/orchestrator.ts) com foco em **divisão estrita de responsabilidades**, **paralelismo das ilustrações** e **controle determinístico por código**.

```text
[Etapa 1] Roteirista & Manifesto (scriptwriterAgent)
             │
             ├──► [Guardião de Tempo <= 115s] (compressScriptToDuration se exceder)
             ▼
[Etapa 2] 3 Asset Sheets em PARALELO (Promise.all):
             ├── Character Sheet (characterSheetAgent)
             ├── Object Sheet    (objectSheetAgent)
             └── Scenery Sheet   (scenerySheetAgent)
             ▼
[Etapa 3] Animador Independente (assetAnimatorAgent)
             ▼
[Etapa 4] Montador de Cenas (sceneAssemblerAgent)
             ▼
[Etapa 5] Diretor de Arte / Coreógrafo (choreographerAgent)
             │
             ├──► [Guardião Determinístico] (worldValidator + worldComposer)
             ▼
[Etapa 6] QA Visual Multimodal (visualQaAgent — frames PNG reais, até 2 rodadas)
```

*(Caso o `assetManifest` venha vazio, o orquestrador executa automaticamente o fluxo clássico sequencial: `layoutArchitectAgent` → `exteriorIllustratorAgent` → `interiorIllustratorAgent` → `physicsInsetsAgent` → `choreographerAgent` → `visualQaAgent`.)*

---

## Papel de Cada Agente

| Agente | Arquivo | Responsabilidade Única |
|---|---|---|
| **Roteirista** | `scriptwriterAgent.ts` | Escreve narrações naturais em PT-BR, define `mood`, `narrativePhase`, `outcome`, `stateGroups` e o `assetManifest` (paleta + personagens + objetos + cenários). |
| **Character Sheet** | `characterSheetAgent.ts` | Desenha cada personagem em coordenadas locais `(0,0)` com múltiplas vistas (`side`, `front`) e estados (`normal`, `assustada`, `feliz_limpa`) + `baseY`. |
| **Object Sheet** | `objectSheetAgent.ts` | Desenha objetos/props em coordenadas locais `(0,0)` com vistas (`exterior`, `cutaway`, `top`), estados, `baseY` e `surfaces`. |
| **Scenery Sheet** | `scenerySheetAgent.ts` | Desenha o fundo em `1080×1920` (camada `background`) e declara `surfaces` de apoio (ex.: `mesa`, `chao`). |
| **Animador de Assets** | `assetAnimatorAgent.ts` | Atribui `motion` (`flap`, `sway`, `pulse`, `bob`) e pivôs locais às sub-peças dos prefabs sem alterar formas. |
| **Montador de Cenas** | `sceneAssemblerAgent.ts` | Instancia os prefabs em cada cena (`ref`, `view`, `state`, `x`, `y`, `scale`, `mountOn`) e adiciona no máx. 1 lupa (`zoomInset`), fluxos e `targets`. |
| **Diretor de Arte** | `choreographerAgent.ts` | Define câmera (`x`, `y`, `zoom`), pose/expressão do Professor e `beats` sincronizados às palavras exatas (`atWord`). |
| **QA Visual** | `visualQaAgent.ts` | Renderiza PNGs reais das cenas (até 8 frames representativos) e aplica *patches* cirúrgicos preservando `prefabs`, `beats` e áudio. |

---

## Roteamento Especializado de Modelos & Failover ([shared.ts](file:///c:/Users/diego/Documents/animacoes/src/server/agents/shared.ts))

Em vez de depender de um único modelo, `callAgentJson` escolhe o melhor modelo por função e faz failover automático entre **OpenRouter**, **Gemini API** e **NVIDIA NIM**:

| Tier (`AgentTier`) | Usado por | Rota Principal | Fallbacks Automáticos |
|---|---|---|---|
| **`illustrator`** | Character Sheet, Object Sheet, Exterior/Interior, Física | `anthropic/claude-sonnet-5.5` *(OpenRouter)* | `google/gemini-4-neon` → `google/gemini-4-hydrogen` → `qwen/qwen4-max` → Gemini API → NVIDIA NIM |
| **`architect`** | Scenery Sheet, Montador de Cenas, Layout | `google/gemini-4-neon` *(OpenRouter)* | `anthropic/claude-sonnet-5.5` → `google/gemini-4-hydrogen` → Gemini API → NVIDIA NIM |
| **`vision`** | QA Visual (frames PNG) | `google/gemini-4-neon` *(OpenRouter)* | `anthropic/claude-sonnet-5.5` → `google/gemini-4-hydrogen` → `nvidia/nemotron-3.5-super-vl:free` → Gemini API |
| **`script`** | Roteirista Didático | Gemini API (`4-hydrogen`, `3.8-flash`, `3.6-flash`) | NVIDIA NIM → OpenRouter (`gemini-4-hydrogen`, `claude-haiku-5.5`) |
| **`fast`** | Animador, Coreógrafo, Aligner, Diretor de Cena | Gemini API (`3.6-flash`, `3.5-flash-lite`) | NVIDIA NIM → OpenRouter (`claude-haiku-5.5`, `openrouter/auto`) |

### Detalhes de Resiliência
- **Backoff exponencial com *jitter*:** retenta automaticamente erros `503 UNAVAILABLE` / `429` antes de trocar de modelo ou provedor.
- **Rotação de chaves OpenRouter:** `OPENROUTER_API_KEYS` aceita múltiplas chaves separadas por vírgula; ao receber `401/402/403`, gira para a próxima chave.
- **Parâmetros específicos por modelo na NVIDIA NIM (`getNvidiaModelConfig`):**
  - `qwen/qwen4-35b-a3b` e `moonshotai/kimi-k3.1-pro`: enviam `chat_template_kwargs: { enable_thinking: false }`.
  - `minimaxai/minimax-m3.1-flash`: envia `chat_template_kwargs: { reasoning_effort: 'low' }`, `temperature: 1.0`, `top_p: 0.95`.
  - `nvidia/nemotron-3.5-bolt-e4b`: envia `chat_template_args: { enable_thinking: false }`.
- **Extração tolerante de JSON (`extractJsonFromText`):** remove blocos `<think>...</think>` e cercas markdown antes do `JSON.parse`.

---

## Checkpoints & Retomada por Etapa

Cada etapa concluída grava um snapshot em `projects/_checkpoints/<jobId>.json`. Se alguma chamada falhar no meio do processo (por rede ou cota), o job marca `canResume: true` e `failedStage`, permitindo retomar exatamente da etapa interrompida via `POST /api/projects/generate/:jobId/resume` sem redesenhar as etapas já concluídas. Ao concluir com sucesso, o checkpoint é removido automaticamente.
