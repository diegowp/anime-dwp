# 03. Motor Visual Hand-Drawn, DSL v2 & Prefabs

[← Voltar ao Índice](README.md)

---

## Estética Hand-Drawn ([RoughShape.tsx](file:///c:/Users/diego/Documents/animacoes/src/video/handdrawn/RoughShape.tsx))

Todo elemento do mundo é desenhado no canvas SVG `1080×1920` usando `roughjs` com:
- **Contorno orgânico (`#1E2430`):** traços levemente irregulares com hachura opcional (`hatch: true`).
- **Preenchimento deslocado (*soft fill*):** preenchimento pastel sutilmente deslocado do contorno para dar aspecto de ilustração feita à mão.
- **Efeito *boil*:** semente determinística atualizada em cadência controlada de frames para simular animação quadro a quadro sem tremedeira excessiva.

---

## Camadas de Renderização ([DeclarativeWorld.tsx](file:///c:/Users/diego/Documents/animacoes/src/video/world/DeclarativeWorld.tsx))

A composição é renderizada em 5 camadas fixas (de trás para frente):

1. **`background`:** céu, paredes, mesas, cenários de fundo.
2. **`interior`:** anatomia ou câmaras internas reveladas quando `cutawayProgress > 0` (com recorte por `cutawayZone` e *fade-out* suave no fechamento).
3. **`mechanics`:** tubos animados (`pipe`), líquidos com ondas/bolhas (`liquid`) e engrenagens (`gear`).
4. **`exterior`:** casca externa / corpo principal do objeto ou personagem (recortado pelo `cutawayZone` quando aberto, mantendo linhas retas externas em opacidade translúcida `0.42` como efeito "raio-X").
5. **`foreground`:** olhos, bico, setas (`arrow`), curvas de fluxo (`curveFlow`), partículas (`particles`), rótulos (`text`) e lupas (`zoomInset`).

---

## Primitivas Suportadas ([worldDsl.ts](file:///c:/Users/diego/Documents/animacoes/src/shared/worldDsl.ts))

- **Formas básicas:** `rect`, `circle`, `ellipse`, `polygon`, `line`, `path` (com suporte a `motion`: `bob`, `flap`, `pulse`, `sway` e `pivotX`/`pivotY`).
- **Mecânica e fluxos:** `pipe` (pulsos deslizantes), `curveFlow` (curva Bézier com seta tangente e rótulo opcional), `liquid` (onda senoidal + bolhas), `gear` (rotação contínua), `particles` (`steam`, `bubbles`, `sparks`, `waves`, `drops`, `flames`).
- **Didática:** `arrow`, `text` (com `pillColor`), e `zoomInset` (lupa circular recortada com linha tracejada e bolinha amarela ancorada em `(anchorX, anchorY)`).

---

## Sistema de Prefabs, Vistas e Superfícies (`surfaces` + `baseY` + `mountOn`)

Para garantir consistência visual entre cenas com ângulos e estados diferentes, `DeclarativeWorldSpec` suporta `prefabs` reutilizáveis e `SceneSpec.instances`:

- **`PrefabAssetSpec`:**
  - `kind`: `'character' | 'object' | 'scenery'`.
  - `views`: mapa de vistas (ex.: `side`, `front`, `cutaway`, `top`) desenhadas em coordenadas locais `(0,0)` (ou `1080×1920` no caso de `scenery`).
  - `states`: sobreposições opcionais por estado (ex.: `assustada`, `em_risco`, `feliz_limpa`).
  - `baseY`: coordenada `Y` local da base/pés do prefab.
  - `surfaces`: superfícies nomeadas de apoio (`{ y, minX, maxX }`, ex.: `mesa`, `poleiro`, `borda`, `fundo_agua`).
- **`SceneAssetInstance`:**
  - Instancia um prefab em `(x, y, scale, flipX)` escolhendo `view` e `state`.
  - **`mountOn`:** conecta logicamente `{ instanceId, surface, offsetY }` ao pai. O motor determinístico calcula em ordem topológica:
    $$\text{inst.y} = \text{surfaceWorldY} - (\text{childBaseY} \times \text{scale}) + \text{offsetY}$$
    e limita `inst.x` dentro da largura útil da superfície para que nada flutue no ar ou caia fora da mesa.

---

## Iluminação Ambiente (`mood`)

Definido em `SceneSpec.mood` e interpolado suavemente entre cenas em [DidacticVideo.tsx](file:///c:/Users/diego/Documents/animacoes/src/video/DidacticVideo.tsx) + [NightSky.tsx](file:///c:/Users/diego/Documents/animacoes/src/video/world/NightSky.tsx):
- `'day'`: papel temático claro com grade sutil.
- `'night'`: céu azul-índigo estrelado, lua crescente e *tint* noturno multiplicativo sobre o cenário.
- `'night_lamp'`: céu noturno + brilho âmbar suave de luminária (`LampGlow`).

---

## Guardiões Determinísticos ([worldValidator.ts](file:///c:/Users/diego/Documents/animacoes/src/server/worldValidator.ts) & [worldComposer.ts](file:///c:/Users/diego/Documents/animacoes/src/server/worldComposer.ts))

Executados automaticamente antes e depois do QA Visual (custo zero de tokens):
1. Valida instâncias (`ref`, `view`, `state`), remove `kind: "text"` internos de prefabs e resolve todos os `mountOn` (com auto-detecção geométrica caso `baseY` ou `surfaces` não tenham sido informados).
2. Garante **máximo de 2 anotações textuais e 1 lupa (`r <= 120`) por cena**, mantendo a Cena 1 livre de lupas e setas explicativas.
3. Reposiciona lupas para nunca cobrir o título do topo, o selo `Cena X/N`, o Professor ou as legendas.
4. Centraliza textos da camada `interior` dentro do `cutawayZone` e afasta balões de texto que sobreponham o protagonista.
5. Usa destaque (`HighlightRing`) verde (`#2A9D8F`) em cenas `outcome: 'success'` e oculta setas/partículas de alerta nessas cenas.
