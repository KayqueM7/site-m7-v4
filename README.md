# M7 Group — v4 · Imersão

Quarta geração do site da M7 Group. A [v3](https://github.com/KayqueM7/site-m7-v3) tinha cápsulas caindo atrás
da página e uma molécula num canvas à parte. Aqui existe **um mundo 3D só**,
atrás do site inteiro, e a rolagem conta uma história com ele:

1. A tela abre como uma cápsula (duas metades se separam) e a protagonista cai
   no hero — metade laranja com a marca, metade transparente cheia de grânulos.
2. Rolar **abre a cápsula**. Os grânulos estouram para fora e formam um anel em
   volta do manifesto, que acende palavra por palavra.
3. Em *Estrutura*, os mesmos grânulos se rearranjam no símbolo de cada uma das
   seis áreas: seringa, chama, dupla hélice, caixa, megafone, escudo.
4. Em *Ecossistema* viram órbitas em torno da molécula interativa.
5. Em *Números* desenham o **Brasil**, com um alfinete em São Paulo.
6. Em *Parceria* correm num **infinito**; na equipe viram poeira ao fundo.
7. No contato voltam para dentro da cápsula; no rodapé escrevem **M7**.

**No ar:** https://kayquem7.github.io/site-m7-v4/

**Local:** `http://localhost:8317/v4/` (o `launch.json` da raiz já serve a pasta).
`?flat` na URL força o modo sem 3D, para conferir o plano B.

O conteúdo é o mesmo da v3 (textos de m7groupbr.com); nada de copy novo.

## Como a cena e a página conversam

O site não manda animações para o 3D. A cada quadro, `main.js` entrega ao mundo
um estado pequeno:

```js
{ chapter, step, hover, open, vel, sy, ptr, stage: { hero, icon, eco, brasil, … } }
```

- **`stage`** são retângulos vazios do layout (`[data-stage]`). O mundo converte
  cada um de pixels para o plano `z = 0` e põe ali a cápsula, o símbolo, a
  molécula, o mapa. Texto nunca disputa espaço com a cena, e a cena rola junto
  com a página como se fosse um elemento dela.
- **`chapter`** é a seção que cruza 55% da altura da tela; decide a formação dos
  grânulos e quanta chuva de cápsulas aparece.
- **`open`** (0–1) vem direto da rolagem do hero: é o quanto a cápsula abriu.

Tudo que depende de layout é medido uma vez (e de novo em `resize`); dentro do
quadro só há conta. Os trechos presos usam `position: sticky`, então a posição
do palco sai de uma fórmula, sem `getBoundingClientRect` por quadro.

## Os grânulos

Sete mil esferas (3 mil no celular) numa única draw call:

- **Cada grânulo é um ponto**, não uma malha. O fragment shader reconstrói a
  normal a partir do `gl_PointCoord` e pinta a esfera com luz de estúdio. Uns
  poucos emitem um pouco acima de 1.0 — é o que o bloom pega.
- **A simulação roda na CPU**: uma mola até o alvo, amortecimento e o empurrão
  do ponteiro, num `Float32Array` enviado por quadro (~1 ms). Em troca, trocar
  de alvo no meio do caminho continua suave, sem estado na GPU nem dependência
  de render-to-float.
- **Formações** (`shapes.js`) são listas de alvos num espaço local pequeno. As
  silhuetas 2D são desenhadas num canvas e amostradas pixel a pixel; hélice e
  caixa são geradas em 3D. O contorno do Brasil é o do Natural Earth (domínio
  público).
- O ponteiro repele os grânulos de leve (distância até o raio do mouse) e um
  clique em área vazia solta uma onda de choque. A reação ao mouse é contida de
  propósito: a câmera se desloca pouco e segue o ponteiro devagar.

## A molécula

Núcleo M7 dentro de uma casca de vidro, três anéis de aço em volta dele ("o
centro da engrenagem"), quatro nós de grafite em geometria tetraédrica com
símbolo e nome na esfera, um elétron em órbita por nó, condutos com pulsos de
luz correndo para o centro e uma gaiola de fios finos ligando os nós entre si.
Ao entrar em cena ela se monta: os nós saem do núcleo um por vez.

**Legibilidade vem antes do brilho.** Os nomes e o "M7" não são tinta no
albedo: vão num `emissiveMap`, com intensidade logo abaixo do limiar do bloom.
Letra iluminada pela cena varia com a luz, ganha reflexo por cima e estoura;
letra emissiva tem sempre o mesmo brilho. Os anéis são filhos do núcleo (que
encara a câmera) e só oscilam, então nunca passam de perfil na frente da marca;
o disco de grânulos fica abaixo do equador, por baixo dos nomes.

Arrastar gira (com inércia), pinça / botões / **Ctrl+roda** aproximam, clicar
num nó traz ele para a frente. A roda sozinha continua rolando a página. O
cursor mostra o nome da esfera sob o ponteiro.

## Pós-processamento

`EffectComposer` com alvo HalfFloat + MSAA, `UnrealBloomPass` em resolução
reduzida e **uma** passada final própria que faz tone mapping ACES, sRGB,
aberração cromática discreta nas bordas e grão.

**Halo, nunca flash.** O filtro de entrada do bloom foi trocado por um com teto
de luminância: um reflexo estourado contribui o mesmo que um ponto apenas
claro, então nada acende e apaga quando uma cápsula gira ou um grânulo cruza
outro. Pelo mesmo motivo não há luz presa ao ponteiro (ela varria reflexos pela
cena a cada movimento) e o verniz das cápsulas tem o reflexo um pouco aberto.

## Desempenho

| | DPR | MSAA | grânulos | cápsulas |
|---|---|---|---|---|
| desktop | até 1.75 | 4× | 7000 | 26 |
| CPU fraca (≤4 núcleos ou ≤4 GB) | até 1.5 | 2× | 4500 | 16 |
| celular | até 1.5 | — | 3000 | 10 |

O que mantém liso:

- **Um requestAnimationFrame** move rolagem suave, 3D, cursor e letreiro.
- **Regulador**: se o quadro médio passar de ~21 ms de forma sustentada, corta
  custo em degraus (resolução → bloom → quantidade de grânulos). Só desce.
- **Aquecimento atrás da abertura**: texturas enviadas à GPU, shaders compilados
  (`compileAsync`) e um quadro renderizado com tudo visível antes de a tela
  abrir — nada é criado no instante em que entra em cena.
- Canvas em `100lvh`: a barra de endereço do celular não realoca o buffer.
- Nada de `backdrop-filter` em área grande sobre o canvas (só na nav).
- Barra de progresso e parallax das fotos em **CSS scroll-driven animations**
  (`animation-timeline`), fora da thread principal; há fallback em JS.

Medido nesta máquina (RTX 5070 Ti, tela de 165 Hz, 1440×900): rolando a página
inteira logo após carregar, 165 fps, p99 de 6,3 ms, pior quadro 12 ms. **Não foi
medido em celular real nem em GPU integrada** — o layout mobile foi conferido só
em viewport emulada.

## Stack

HTML + CSS + JS puro, sem build.

- **three.js 0.187** via importmap (jsDelivr gera o `.min`; o importmap redireciona
  o import interno do core para a versão minificada) + addons de pós-processamento
- **GSAP 3.15 + SplitText** — hoje gratuito; faz as linhas mascaradas dos títulos
- **Lenis 1.3** — rolagem suave

GSAP, SplitText, Lenis (`scripts/vendor/`) e as fontes (`assets/fonts/`, só o
recorte latino) ficam no próprio site: carregados de fora, um servidor lento
prendia o visitante na abertura. Para atualizar, troque o arquivo e o `?v=` dele
(scripts no `index.html`, fontes no topo do `main.css`). Só o three continua na
CDN, e a página não espera por ele.

```
v4/
├── index.html
├── styles/main.css
├── scripts/
│   ├── main.js      # DOM: abertura, medidas, rolagem, cursor — dirige a cena
│   ├── world.js     # renderer, pós, chuva, protagonista, coreografia, regulador
│   ├── beads.js     # grânulos: simulação + shader de esfera-impostora
│   ├── shapes.js    # formações (símbolos, Brasil, hélice, "M7"…)
│   ├── molecule.js  # molécula do ecossistema
│   ├── capsule.js   # geometria e peles das cápsulas
│   ├── studio.js    # environment map procedural
│   └── vendor/      # GSAP, SplitText e Lenis
├── assets/          # logos, favicon, fontes e a imagem de prévia (1200×630)
└── conduzindo-m7/   # fotos da diretoria (JPEG)
```

## Sem 3D, sem movimento, sem JS

- **WebGL ou CDN fora do ar** → `html.no3d`: fundo estático, painel do ecossistema
  vira texto, "M7" do rodapé em contorno CSS. A página inteira continua lá.
  CDN que não responde conta como fora do ar depois de 12 s; a abertura sai em
  3,2 s de qualquer jeito.
- **`main.js` preso ou com erro** → um relógio no `index.html` tira a classe `js`
  em 5 s e a página aparece inteira, estática. Se o `main.js` chegar depois, ele
  respeita isso e não liga a abertura nem o 3D.
- **`prefers-reduced-motion`** → o mundo 3D nem é carregado; sem abertura, sem
  rolagem suave, trechos presos viram fluxo normal. (Escrito para isso, mas não
  conferido com a preferência ligada no sistema.)
- **Sem JavaScript** → conteúdo todo visível, sem trechos presos.

## Prévia do link e troca de domínio

As etiquetas de prévia (`og:` e `twitter:`) usam endereço completo, hoje o do
github.io, e a página está com `noindex`. Ao mudar para o domínio da M7, no
`<head>` do `index.html`: trocar os quatro endereços e **apagar o `noindex`**.

## Depuração

```js
__m7.go("stats")          // pula para um capítulo
__m7.state                // o que o mundo está recebendo
__m7.world.formation      // formação atual dos grânulos
__m7.world.Q              // orçamento em uso (muda se o regulador cortar)
__m7.world.debug.degrade()// força um degrau do regulador
__m7.world.molecule.debug // rotação, zoom, nó em foco
```
