# RabiscoLab Studio — Wiki Técnica

Documentação completa do **RabiscoLab Studio**, um estúdio web local para criação, edição interativa e exportação Full HD (`1080×1920 @ 30fps`) de vídeos didáticos verticais no estilo *hand-drawn* colorido com narração sincronizada.

---

## Índice de Tópicos

1. **[01. Arquitetura Geral & Stack](01-arquitetura-geral.md)**  
   Visão de alto nível, organização das pastas (`src/shared`, `src/server`, `src/video`, `src/studio`, `projects/`), fluxo de dados e scripts de desenvolvimento.
2. **[02. Pipeline Multiagente & Modelos de IA](02-pipeline-multiagente.md)**  
   Como funciona o escritório de agentes especialistas (*Asset Sheets* em paralelo, Animador, Montador, Diretor de Arte e QA Visual), checkpoints com retomada, Guardião de Tempo e roteamento multi-provedor (Gemini, OpenRouter e NVIDIA NIM).
3. **[03. Motor Visual Hand-Drawn, DSL v2 & Prefabs](03-dsl-visual-e-prefabs.md)**  
   Camadas, primitivas Rough.js, *Prefabs* multi-vista/multi-estado, sistema global de superfícies (`surfaces`, `baseY`, `mountOn`), *cutaway* translúcido, `zoomInset`, iluminação noturna (`mood`) e Guardião Determinístico.
4. **[04. Roteiro Iterativo, Timeline & Legendas](04-roteiro-iterativo-e-timeline.md)**  
   Formatos narrativos (`direct-explanation` e `iterative-refinement`), timeline *audio-first*, gatilhos `beats` sincronizados por palavra (`atWord`), personagem Professor com *lip-sync* por RMS e estilos de legenda.
5. **[05. Narração TTS, Sound Design & Exportação Full HD](05-audio-tts-e-renderizacao.md)**  
   Síntese de voz com Gemini TTS (transcrição literal + cache SHA-256), alinhamento de palavras, biblioteca procedural de BGM + SFX, *auto-ducking* e pipeline de renderização Remotion + FFmpeg.
6. **[06. API REST & Interface do Estúdio](06-api-e-interface.md)**  
   Endpoints HTTP do servidor Express, variáveis de ambiente (`.env`) e layout responsivo da interface React (desktop 3 colunas e navegação por 4 abas no mobile).

---

## Início Rápido

```powershell
# Instalar dependências
pnpm install

# Subir API (porta 3001) + Estúdio Web (porta 5173)
pnpm dev

# Verificação de tipos e build de produção
pnpm typecheck
pnpm build
```

- **Estúdio Web:** `http://localhost:5173`
- **API Local:** `http://localhost:3001`
- **Remotion Studio (opcional):** `pnpm remotion:studio`
