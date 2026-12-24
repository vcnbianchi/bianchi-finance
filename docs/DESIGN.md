# DESIGN.md — Sistema de Identidade Visual da Suíte Bianchi

Este documento define as diretrizes canônicas de identidade visual e construção vetorial (SVG) da suíte **Bianchi** e de todas as suas aplicações (como o **Bianchi Finance**).

Qualquer agente de IA ou desenvolvedor encarregado de criar ou evoluir variantes do logo — especialmente ao lançar uma nova aplicação da suíte Bianchi — **deve seguir estas especificações** para garantir unidade visual absoluta entre todos os produtos.

---

## 1. Conceito e Princípio da Suíte

- **Conceito oficial:** **Fluent Cube** — um símbolo em forma de **"B"** construído a partir de planos geométricos arredondados inspirados no **Microsoft Fluent Design System**, com volume suave, leve perspectiva 3D e sobreposição translúcida no centro.
- **Regra de ouro da família:** a geometria vetorial do símbolo é **100% idêntica e imutável** em toda a suíte. A diferenciação entre a marca-mãe (**Bianchi**) e cada aplicativo filho (**Bianchi Finance**, etc.) ocorre **exclusivamente** por:
  1. **Cor-âncora e sua rampa tonal** (gradientes e brilhos derivados);
  2. **Nome do produto e subtítulo** nos lockups horizontais.
- **Fonte única de ativos e tokens:** [`assets/brand/`](../assets/brand/README.md), [`assets/brand/tokens.json`](../assets/brand/tokens.json) e [`assets/banner/`](../assets/banner/).

---

## 2. Paleta Oficial da Suíte (Fluent-inspired)

| Papel | Nome | Hex | Uso principal |
|---|---|---|---|
| **Primária (Suíte)** | Bianchi Blue | `#0078D4` | Marca-mãe **Bianchi** (`Suíte de aplicativos`) |
| **Finance (Destaque)** | Finance Emerald | `#16C784` | Aplicativo **Bianchi Finance** (`Gestão financeira pessoal`) |
| **Suporte / Produto** | Suite Purple | `#8A63D2` | Cor reservada da suíte / futuros produtos ou módulos de suporte |
| **Ação** | Action Orange | `#FF8C00` | Destaques de ação ou futuros produtos da suíte |
| **Superfície** | Neutral Surface | `#F3F2F1` | Fundos claros neutros e gradiente base de ícones light |
| **Texto / Dark Base** | Neutral Ink | `#1B1B1F` | Texto principal em fundo claro e base dos ícones dark |

### Diretriz para escolher a cor-âncora de um novo aplicativo

1. Escolha uma cor-âncora (`anchor`) com matiz claramente distinto das aplicações já existentes na suíte (ex.: não usar outro azul próximo de `#0078D4` nem outro verde próximo de `#16C784`).
2. Sempre que fizer sentido para o produto, priorize cores já previstas na paleta oficial (como `#8A63D2` ou `#FF8C00`) antes de introduzir um novo matiz.
3. Garanta que a cor-âncora funcione bem como texto do nome do aplicativo (`<App>`) tanto sobre fundo claro (`#FFFFFF` / `#F3F2F1`) quanto sobre fundo escuro (`#1B1B1F`). Caso a cor-âncora seja muito clara para texto em fundo branco (ex.: amarelo), use um tom ~10–15% mais escuro apenas no `<text>` da versão `light`.

---

## 3. Geometria Canônica do Símbolo (Imutável)

Todo símbolo da suíte é construído em um grid de **`viewBox="0 0 128 128"`**, centralizado matematicamente em `(64, 64)` (margem horizontal `24px`, vertical `14px`).

### 3.1 Paths SVG exatos

Nunca altere os vértices ou curvas abaixo ao criar uma variante de cor:

1. **Camada 1 — `spine` (espinha vertical traseira):**
   ```text
   M 24 30 C 24 20.5 33.5 14 43 16.2 L 54 18.8 C 61 20.4 66 26.6 66 33.8 L 66 94.2 C 66 101.4 61 107.6 54 109.2 L 43 111.8 C 33.5 114 24 107.5 24 98 Z
   ```
2. **Camada 2 — `lower-lobe` (lóbulo inferior — também usado como `<clipPath>` `lower-clip`):**
   ```text
   M 24 68 C 24 58.5 32.5 52 41.8 54.4 L 91.5 67.2 C 99 69.1 104 75.8 104 83.6 C 104 91.4 99 98.1 91.5 100.1 L 41.8 112.4 C 32.5 114.7 24 108.1 24 98.6 Z
   ```
3. **Camada 3 — `fold-shadow` (sombra suave do lóbulo superior sobre o inferior, dentro de `clip-path="url(#...-lower-clip)"`):**
   ```text
   M 24 34 C 24 24.4 32.5 17.8 41.8 20.1 L 88.2 31.6 C 95.6 33.5 100.5 40.1 100.5 47.8 C 100.5 55.5 95.6 62.1 88.2 64.1 L 41.8 76.8 C 32.5 79.3 24 72.7 24 63.1 Z
   ```
4. **Camada 4 — `upper-lobe` (lóbulo superior translúcido, com `fill-opacity="0.94"`):**
   ```text
   M 24 30 C 24 20.4 32.5 13.8 41.8 16.1 L 88.2 27.6 C 95.6 29.5 100.5 36.1 100.5 43.8 C 100.5 51.5 95.6 58.1 88.2 60.1 L 41.8 72.8 C 32.5 75.3 24 68.7 24 59.1 Z
   ```
5. **Camada 5 — `overlap-sheen` (brilho translúcido na interseção central):**
   - Mesmo path da Camada 4 (`upper-lobe`), aplicado dentro de `clip-path="url(#...-lower-clip)"`.
6. **Camada 6 — `top-rim` (filete especular superior, omitido no favicon e versões compactas `<= 64px`):**
   ```text
   M 25.5 30 C 25.5 21.4 33.2 15.4 41.5 17.5 L 87.8 29 C 94.5 30.7 99 36.6 99 43.8
   ```
   - Atributos: `stroke="url(#...-rim)" stroke-width="1.5" stroke-linecap="round"`.

### 3.2 Direção dos gradientes (iluminação padrão Fluent)

Todos os gradientes usam `gradientUnits="userSpaceOnUse"` com luz vinda do canto superior esquerdo:

| Gradiente | `x1` | `y1` | `x2` | `y2` | Stops padrão |
|---|---|---|---|---|---|
| `spine` | `24` | `16` | `66` | `112` | `0%`, `48%`, `100%` |
| `lower` | `26` | `56` | `104` | `104` | `0%`, `52%`, `100%` |
| `upper` | `26` | `16` | `100` | `68` | `0%`, `50%`, `100%` |
| `overlap` | `30` | `54` | `78` | `70` | `0%` (`0.46` light / `0.48` dark), `100%` (`#FFFFFF`, `0.08` light / `0.10` dark) |
| `shadow` | `56` | `58` | `64` | `76` | `0%` (`0.34` light / `0.40` dark), `100%` (`0`) |
| `rim` | `26` | `16` | `96` | `40` | `0%` (`#FFFFFF`, `0.45` light / `0.50` dark), `100%` (`#FFFFFF`, `0`) |

---

## 4. Fórmula de Derivação de Cores para Novos Aplicativos

A partir da **cor-âncora (`A`)** escolhida para o novo aplicativo, derive os 5 grupos de cor mantendo a mesma relação luminosa das referências aprovadas:

| Elemento | Fórmula tonal relativa à âncora `A` | Referência `Bianchi` (`#0078D4`) | Referência `Finance` (`#16C784`) |
|---|---|---|---|
| **`spine`** (`0% → 48% → 100%`) | `[A claro (+18% L)] → [A] → [A escuro (-38% L)]` | `#3AA8FF → #0078D4 → #004B87` | `#3FE0A2 → #16C784 → #09734B` |
| **`lower`** (`0% → 52% → 100%`) | `[A escuro (-30% L)] → [A (-4% L)] → [A médio-claro (+14% L)]` | `#005294 → #0078D4 → #2899F5` | `#0B7E53 → #14B87A → #2CD997` |
| **`upper`** (`0% → 50% → 100%`) | `[A muito claro (+34% L)] → [A vivo (+12% L)] → [A]` | `#69C8FF → #1E96F5 → #0078D4` | `#69F2BE → #24D692 → #16C784` |
| **`overlap`** (`0%`) | `[A pastel (+48% L)]` com `stop-opacity="0.46"` | `#9AD8FF` | `#A3F9D8` |
| **`shadow`** (`0%`) | `[A profundo (-68% L)]` com `stop-opacity="0.34"` | `#002B4D` | `#043D28` |

### Ajuste fino para tema escuro (`*-dark.svg`)

Sobre superfícies `#1B1B1F`, eleve em `+4%` a `+6%` a luminosidade dos stops claros de `spine`, `lower`, `upper` e `overlap`, aprofunde ligeiramente o `shadow` (com `stop-opacity="0.40"`) e eleve o `rim` para `stop-opacity="0.50"`. Isso garante que o símbolo "brilhe" com contraste limpo sem parecer apagado no dark mode.

---

## 5. Variantes Obrigatórias por Aplicativo

Cada nova aplicação da suíte (`bianchi-<app>`) deve possuir um diretório próprio em `assets/brand/bianchi-<app>/` contendo **exatamente 9 arquivos SVG**:

| # | Arquivo | `viewBox` | Composição e parâmetros |
|---|---|---|---|
| 1 | `bianchi-<app>-mark.svg` | `0 0 128 128` | Símbolo puro com fundo transparente (versão light). |
| 2 | `bianchi-<app>-app-icon-light.svg` | `0 0 128 128` | Squircle `rect x="4" y="4" width="120" height="120" rx="28"`, gradiente `#FFFFFF → #F3F2F1`, borda `#E5E4E2` (`1.5px`). Símbolo com `transform="translate(17.92 17.92) scale(0.72)"`. |
| 3 | `bianchi-<app>-app-icon-dark.svg` | `0 0 128 128` | Squircle `rx="28"`, gradiente `#25252B → #1B1B1F`, borda `#32323A` (`1.5px`). Símbolo versão dark com `transform="translate(17.92 17.92) scale(0.72)"`. |
| 4 | `bianchi-<app>-logo-light.svg` | `0 0 380 128`* | Símbolo `translate(0 8) scale(0.875)`. Wordmark empilhado em `x="114"`: `Bianchi` (`y="49"`, `#1B1B1F`, `38px`, `700`), `<App>` (`y="86"`, cor-âncora, `38px`, `600`), subtítulo pt-BR (`y="110"`, `x="116"`, `#52525B`, `16px`, `400`). |
| 5 | `bianchi-<app>-logo-dark.svg` | `0 0 380 128`* | Igual ao item 4, com símbolo versão dark, `Bianchi` em `#FFFFFF`, `<App>` na cor-âncora e subtítulo em `#B4B4BE`. |
| 6 | `bianchi-<app>-logo-compact-light.svg` | `0 0 320 64`* | Símbolo `translate(0 4) scale(0.4375)` (sem `rim`). Texto em 1 linha (`x="60" y="42"`, `30px`): `Bianchi ` (`#1B1B1F`, `700`) + `<App>` (cor-âncora, `600`). |
| 7 | `bianchi-<app>-logo-compact-dark.svg` | `0 0 320 64`* | Igual ao item 6, com símbolo versão dark e `Bianchi ` em `#FFFFFF`. |
| 8 | `bianchi-<app>-favicon.svg` | `0 0 64 64` | Squircle `rect x="2" y="2" width="60" height="60" rx="15"` (`#25252B → #1B1B1F`). Símbolo simplificado (sem `fold-shadow` e sem `rim`) com `translate(6.4 6.4) scale(0.4)` e overlap `#FFFFFF` (`0.22`) para máxima nitidez em `16×16`. |
| 9 | `bianchi-<app>-mark-mono.svg` | `0 0 128 128` | Apenas as 3 camadas estruturais (`spine` `0.45`, `lower-lobe` `0.72`, `upper-lobe` `0.95`) preenchidas com `currentColor`. |

> `*` Ajuste a largura do `viewBox` nos lockups horizontais caso o nome `<App>` ou o subtítulo seja mais longo que `Finance` / `Gestão financeira pessoal`, preservando sempre margem direita mínima de `16px` sem cortar texto.

---

## 6. Regras Técnicas de Qualidade SVG

1. **Nomenclatura de arquivos em inglês (`kebab-case`)**: sempre `bianchi-<app>-<variant>.svg` (conforme `AGENTS.md`).
2. **IDs de `<defs>` 100% exclusivos entre arquivos**: use o padrão `<sigla>-<variante>-<elemento>` para evitar colisões caso múltiplos SVGs sejam renderizados inline na mesma página HTML/React.
   - Siglas já reservadas:
     - `bn` → `bianchi` (Suíte)
     - `bf` → `bianchi-finance`
   - Exemplo para um futuro `Bianchi Tasks`: `bt-mark-spine`, `bt-icon-d-lower-clip`, `bt-logo-l-upper`.
3. **SVG puro e portátil**: use apenas `<path>`, `<rect>`, `<circle>`, `<line>`, `<text>`, `<tspan>`, `<linearGradient>`, `<radialGradient>`, `<clipPath>` e `fill-opacity`. Não dependa de `mix-blend-mode`, filtros `<feGaussianBlur>` ou CSS externo, garantindo renderização idêntica em navegadores, GitHub, Figma, Paper, VS Code, Illustrator e Inkscape.
4. **Tipografia Fluent**:
   - Títulos: `font-family="'Segoe UI Variable Display', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Inter', system-ui, sans-serif"`
   - Subtítulos: `font-family="'Segoe UI Variable Text', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Inter', system-ui, sans-serif"`
5. **Acessibilidade**: todo `<svg>` deve declarar `xmlns="http://www.w3.org/2000/svg"`, `fill="none"`, `role="img"` e `aria-label` adequado.

---

## 7. Checklist para Criar uma Nova Variante de Aplicativo

Ao desenvolver um novo aplicativo da suíte Bianchi, execute os passos abaixo na ordem:

1. **Definir identidade da variante:**
   - Slug em inglês (`<app>`, ex.: `tasks`, `notes`, `health`);
   - Sigla única de 2–3 letras para IDs de `<defs>` (verificar que não conflita com `bn`, `bf` ou siglas existentes em [`assets/brand/tokens.json`](../assets/brand/tokens.json));
   - Nome oficial (`Bianchi <App>`) e subtítulo curto em pt-BR;
   - Cor-âncora (`anchor`) e rampa derivada pela Seção 4.
2. **Atualizar [`assets/brand/tokens.json`](../assets/brand/tokens.json):**
   - Adicionar o bloco `logoRamps["bianchi-<app>"]` com `anchor`, `spine`, `lowerLobe`, `upperLobe`, `overlapSheen` e `foldShadow` (e, se for uma cor nova, registrá-la em `palette`).
3. **Gerar os 9 arquivos SVG** em `assets/brand/bianchi-<app>/` seguindo rigorosamente a geometria da Seção 3 e as variantes da Seção 5.
4. **Atualizar documentação e galeria:**
   - Adicionar a nova aplicação em [`assets/brand/preview.html`](../assets/brand/preview.html) (lockups light/dark, compactos, ícones, favicon e teste de escala `16px → 96px`);
   - Listar os novos arquivos em [`assets/brand/README.md`](../assets/brand/README.md);
   - Registrar a sigla reservada na Seção 6 deste `DESIGN.md`.
5. **Validar tecnicamente antes de concluir:**
   - Validar que **todos** os `.svg` em `assets/brand/` e `assets/banner/` são XML bem-formados;
   - Confirmar **zero IDs duplicados** em todo o diretório `assets/`;
   - Validar que `assets/brand/tokens.json` é JSON válido;
   - Abrir [`assets/brand/preview.html`](../assets/brand/preview.html) e inspecionar visualmente contraste, alinhamento tipográfico e nitidez em `16px` e `32px`.
6. **Integração no Frontend (quando aplicável):**
   - Seguir a regra do [`AGENTS.md`](../AGENTS.md): qualquer alteração visual em telas reais do frontend exige prototipagem/atualização prévia no **Paper** e aprovação explícita do usuário antes da implementação em código.

---

## 8. Banners Oficiais de Repositório (`assets/banner/`)

Os banners de cabeçalho para `README.md` e documentação da suíte seguem a mesma identidade **Fluent Cube** dos logotipos, garantindo unidade visual em temas claro e escuro no GitHub.

### 8.1 Especificações Canônicas

- **Dimensões e proporção:** `viewBox="0 0 1280 320"` (`1280×320`, proporção `4:1`) com cantos arredondados `rx="20"` e borda sutil (`1.5px`) para contraste limpo tanto em páginas claras quanto escuras.
- **Paridade Claro/Escuro (`1:1`):** cada variante de banner deve possuir par `*-light.svg` e `*-dark.svg` com **geometria e coordenadas idênticas**, evitando salto visual ao alternar o tema do sistema.
  - Versão `dark`: usa a rampa escura do símbolo (Seção 4) sobre superfícies `#121419`–`#1B1B1F` e cor-âncora `#16C784` no nome do app.
  - Versão `light`: usa a rampa clara do símbolo sobre superfícies `#FFFFFF`–`#F5F5F4` e tom levemente escurecido (`#12AE72`) no `<text>` do nome do app para legibilidade sobre fundo branco (conforme diretriz da Seção 2).
- **Convenção de arquivos e IDs:** `bianchi-<app>-banner-<estilo>-<tema>.svg`, com prefixos de `<defs>` exclusivos por variante e tema (ex.: `bf-b1-` / `bf-b1l-`, `bf-b5-` / `bf-b5l-`, `bf-b6-` / `bf-b6l-`).

### 8.2 Variantes Persistidas — Bianchi Finance

| Estilo | Tema Escuro (`dark`) | Tema Claro (`light`) | Prefixos `<defs>` | Uso |
|---|---|---|---|---|
| **Fluent Acrylic Hero** | [`bianchi-finance-banner-acrylic-dark.svg`](../assets/banner/bianchi-finance-banner-acrylic-dark.svg) | [`bianchi-finance-banner-acrylic-light.svg`](../assets/banner/bianchi-finance-banner-acrylic-light.svg) | `bf-b1-` / `bf-b1l-` | **Ativo no `README.md`** |
| **Editorial Minimal Center** | [`bianchi-finance-banner-minimal-dark.svg`](../assets/banner/bianchi-finance-banner-minimal-dark.svg) | [`bianchi-finance-banner-minimal-light.svg`](../assets/banner/bianchi-finance-banner-minimal-light.svg) | `bf-b5-` / `bf-b5l-` | Variante alternativa minimalista |
| **Emerald Ribbon & Architecture** | [`bianchi-finance-banner-ribbon-dark.svg`](../assets/banner/bianchi-finance-banner-ribbon-dark.svg) | [`bianchi-finance-banner-ribbon-light.svg`](../assets/banner/bianchi-finance-banner-ribbon-light.svg) | `bf-b6-` / `bf-b6l-` | Variante alternativa técnica / open-source |

### 8.3 Integração no `README.md` (Tema Automático no GitHub)

Para alternar automaticamente entre os temas claro e escuro no GitHub, utilize o elemento `<picture>` com `prefers-color-scheme`:

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/banner/bianchi-finance-banner-acrylic-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/banner/bianchi-finance-banner-acrylic-light.svg" />
  <img alt="Bianchi Finance — Gestão financeira pessoal (Suíte Bianchi)" src="./assets/banner/bianchi-finance-banner-acrylic-light.svg" width="100%" />
</picture>
```
