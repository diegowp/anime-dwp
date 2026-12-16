# RabiscoLab Studio — Vídeos Didáticos Hand-Drawn (9:16 Full HD)

Estúdio local para criação de vídeos curtos didáticos verticais (`1080×1920`) no estilo **hand-drawn colorido simples**, com **mundo persistente em camadas** (ex.: casa inteira → corte na parede → encanamento → sifão → esgoto), **personagem Professor modular** com *lip-sync* automático, **legendas sincronizadas palavra por palavra** e narração via **Google AI Studio / Gemini API TTS**.

## Como rodar

1. Instale as dependências (caso ainda não tenha instalado):
   ```powershell
   npm install
   ```
2. *(Opcional — para narração real com Google Studio TTS e Diretor IA)* Crie um arquivo `.env` na raiz a partir do `.env.example` e informe sua chave do [Google AI Studio](https://aistudio.google.com/apikey):
   ```env
   GEMINI_API_KEY=sua_chave_aqui
   GEMINI_TTS_MODEL=gemini-3.8-flash-tts
   ```
   > Você também pode colar a chave diretamente pela interface clicando em **"Configurar API Key"** no topo (ou usar o modo **Preview Offline** sem chave para testar o fluxo completo).
3. Inicie o Studio (API local + interface web):
   ```powershell
   npm run dev
   ```
4. Abra `http://localhost:5173` no navegador.

## O que está incluído no MVP

- **Projeto exemplo completo (`encanamento-casa`)**: 5 cenas contínuas explicando como funciona o encanamento residencial (fachada → abertura da parede em corte → caixa d'água e canos azuis → torneira e pia → zoom didático no sifão bloqueando o mau cheiro → rede de esgoto).
- **Motor visual Hand-Drawn**: SVG + Rough.js com efeito *line boil* suave, máscaras de parede cortada (`cutawayProgress`), fluxos animados e câmera virtual com pan/zoom contínuo.
- **Narração Audio-First**: gera `.wav` independente por cena com cache por hash, extrai curva RMS por frame para o *lip-sync* do Professor e alinha timestamps por palavra para legendas estilo karaokê e gatilhos visuais (`beats`).
- **Pré-visualização & Exportação Full HD**: preview 9:16 em tempo real via `@remotion/player` e exportação real em **MP4 Full HD (1080×1920 @ 30fps, H.264 + AAC)** salva em `projects/<id>/exports/`.
