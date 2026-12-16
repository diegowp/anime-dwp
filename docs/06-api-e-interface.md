# 06. API REST & Interface do Estúdio

[← Voltar ao Índice](README.md)

---

## Variáveis de Ambiente (`.env`)

| Variável | Obrigatória | Descrição |
|---|---|---|
| `GEMINI_API_KEY` | Sim (para IA/TTS) | Chave do Google AI Studio (usada no Gemini TTS e modelos Gemini). Também pode ser configurada em runtime via modal na UI. |
| `OPENROUTER_API_KEYS` | Recomendada | Uma ou mais chaves OpenRouter separadas por vírgula (`sk-or-v1-...`); alimenta `claude-sonnet-5.5`, `gemini-4-neon`, `gemini-4-hydrogen` e Vision QA. |
| `NVIDIA_API_KEY` | Opcional | Chave NVIDIA NIM (`nvapi-...`) para fallback nos modelos `qwen4-35b-a3b`, `kimi-k3.1-pro`, `minimax-m3.1-flash` e `nemotron-3.5-bolt-e4b`. |
| `GEMINI_TTS_MODEL` | Opcional | Padrão: `gemini-3.8-flash-tts`. |
| `GEMINI_ARCHITECT_MODEL` | Opcional | Padrão: `gemini-4-hydrogen`. |
| `GEMINI_DIRECTOR_MODEL` | Opcional | Padrão: `gemini-3.6-flash`. |
| `PORT` | Opcional | Porta da API Express (padrão `3001`). |

---

## Endpoints da API ([index.ts](file:///c:/Users/diego/Documents/animacoes/src/server/index.ts))

### Configuração & Saúde
- `GET /api/health` — status do servidor, presença de `GEMINI_API_KEY` e modelos ativos.
- `POST /api/config/apikey` — define/atualiza a `GEMINI_API_KEY` em memória na sessão atual.

### Projetos & Geração Multiagente
- `GET /api/projects` — lista projetos salvos em `projects/` (garante os presets padrão).
- `GET /api/projects/:id` — retorna o `ProjectSpec` completo.
- `PUT /api/projects/:id` — salva alterações do projeto no `project.json`.
- `POST /api/projects/:id/reset` — restaura projetos modelo padrão (`encanamento-casa`, `cafeteira-italiana`).
- `DELETE /api/projects/:id` — remove um projeto criado pelo usuário.
- `POST /api/projects/generate` — inicia job assíncrono no Escritório Multiagente (`topic`, `narrativeFormat`, `targetDurationSec`, `tone`, `theme`, `voiceName`, `autoTts`, `enableVisionQa`).
- `POST /api/projects/generate/:jobId/resume` — retoma um job interrompido a partir do último checkpoint salvo.
- `GET /api/generation-jobs/:jobId` — acompanha progresso, etapa atual, logs e nota do QA Visual.

### Edição Assistida por IA & Áudio
- `POST /api/projects/:id/ai-refine` — refina uma cena individual via Diretor IA (`aiDirector.ts`).
- `POST /api/projects/:id/ai-refine-world` — ajusta visualmente o mundo declarativo.
- `POST /api/projects/:id/rechoreograph` — re-coreografa câmera, poses e `beats` preservando áudio.
- `POST /api/projects/:id/run-visual-qa` — executa o QA Visual sob demanda no projeto atual.
- `POST /api/projects/:id/scenes/:sceneId/tts` — gera/atualiza narração WAV + alinhamento de uma cena.
- `POST /api/projects/:id/tts-all` — narra todas as cenas do projeto em sequência.

### Exportação
- `POST /api/projects/:id/export` — inicia renderização Full HD MP4 em background.
- `GET /api/exports` e `GET /api/exports/:jobId` — lista e acompanha progresso da exportação.
- `/media/*` — serve estaticamente os WAVs e MP4s de `projects/`.

---

## Interface do Estúdio ([App.tsx](file:///c:/Users/diego/Documents/animacoes/src/studio/App.tsx) & [styles.css](file:///c:/Users/diego/Documents/animacoes/src/studio/styles.css))

### Desktop (`> 900px`)
Layout de **3 colunas** dentro de `100dvh`:
1. **Esquerda:** lista de cenas (com badges `✕ Falha`, `⚠ Ajuste`, `✓ Solução`) + configurações globais (título, voz, tema de papel, estilo de legenda, trilha BGM, auto-ducking e SFX).
2. **Centro:** Player interativo `9:16` (`@remotion/player`), barra rápida de salto entre cenas (`C1..CN`) e banner de progresso/download do MP4.
3. **Direita ([SceneInspector.tsx](file:///c:/Users/diego/Documents/animacoes/src/studio/components/SceneInspector.tsx)):** edição de título, narração, geração de TTS, ajustes via Diretor IA, ações do Escritório IA (`QA Visual A7`, `Beats/Câm A6`), câmera/cutaway, pose/expressão do Professor e fluxos ativos.

### Mobile & Tablet (`<= 900px`)
- **Navegação por 4 abas fixas no rodapé** (`Preview`, `Cenas`, `Editar`, `Estilo`) com suporte a `env(safe-area-inset-bottom)`.
- Os painéis permanecem montados no DOM e alternam visibilidade via CSS para que o `<Player>` **nunca perca o frame atual** ao trocar de aba.
- Cabeçalho compacto em 2 linhas, campos em `16px` (evita zoom automático no iOS Safari) e modais ([NewProjectModal.tsx](file:///c:/Users/diego/Documents/animacoes/src/studio/components/NewProjectModal.tsx)) em formato *bottom-sheet* em telas `<= 640px`.
