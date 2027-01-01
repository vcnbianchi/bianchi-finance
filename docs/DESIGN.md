# DESIGN.md — Sistema de Design da Suíte Bianchi

Este documento define as diretrizes canônicas de design da suíte **Bianchi** e de todas
as suas aplicações (como o **Bianchi Finance**): identidade visual, construção vetorial
(SVG), fundamentos e tokens de interface, layout responsivo, padrões de tela e
componentes. É um documento único — marca e interface são a mesma linguagem, o
**Microsoft Fluent Design System**, e é aqui que ela fica registrada.

Qualquer desenvolvedor ou agente de IA encarregado de criar uma nova aplicação da suíte,
evoluir variantes do logo ou desenhar telas **deve seguir estas especificações** para
garantir unidade visual e de comportamento entre todos os produtos. Quem aprende um
aplicativo da suíte já sabe usar o próximo.

**Fontes de verdade complementares:**

- Ativos e tokens de marca: [`assets/brand/`](../assets/brand/README.md),
  [`assets/brand/tokens.json`](../assets/brand/tokens.json) e
  [`assets/banner/`](../assets/banner/).
- Implementação de referência da interface: o front-end do Bianchi Finance (`apps/web`,
  React + Vite + Fluent UI v9 + TanStack Query + React Router v7, arquitetura modular por
  feature). Os padrões de interface abaixo foram extraídos dele e valem para a suíte
  inteira.
- Termos de produto: `docs/GLOSSARY.md`.

**Como ler as marcações:**

- **[Atual]** = já existe no código/ativos e deve ser mantido/padronizado.
- **[Proposta]** = recomendação nova, sustentada por Fluent Design e boas práticas.
- **[Lacuna]** = inconsistência ou ausência encontrada na inspeção do front atual
  (detalhe na seção 9).

Decisões de design já tomadas estão incorporadas como regras ao longo do texto, sem
apêndice de dúvidas: conteúdo centralizado em telas largas (4.3), painel de detalhes
master-detail na versão 0.0.1 aparecendo só quando há seleção (4.4), densidade compacta
no backlog (6.6), fonte Segoe UI Variable mantida sem planos de mudança (3.2) e tela de
login com fundo sutil na cor-âncora (4.5).

---

## 1. Princípios de design da suíte

A suíte Bianchi segue o **Microsoft Fluent Design System** como linguagem visual e de
interação, implementado via **Fluent UI v9** (`@fluentui/react-components`). Os princípios
abaixo traduzem o Fluent para o contexto da suíte: ferramentas pessoais de uso diário,
densas em dados, usadas majoritariamente em desktop (incluindo ultrawide), por uma pessoa
que quer **confiar nos números e terminar a tarefa rápido**.

### 1.1 Calma e confiança antes de espetáculo

- A interface é um instrumento, não uma vitrine. Cor de marca aparece com parcimônia:
  ação primária, item de navegação ativo, foco e destaques pontuais. O resto é neutro.
- Nenhum elemento decorativo compete com o dado. Se um enfeite não ajuda a ler, decidir
  ou agir, ele sai.
- Movimento é funcional: confirma uma ação, mostra de onde algo veio, mantém o contexto.
  Nunca é enfeite (ver 3.6).

### 1.2 Densidade honesta

- Aplicações da suíte são ferramentas de trabalho: a densidade padrão é a do Fluent
  (controles de 32–36 px, texto base de 14 px), não a de landing page.
- Densidade não é aperto: respiro vem de espaçamento consistente e hierarquia tipográfica
  clara, não de fontes grandes e cards vazios.
- Densidade compacta opcional nas listagens está no **backlog** (ver 6.6); a beta nasce
  com a densidade padrão única.

### 1.3 Uma tela, uma tarefa principal

- Cada tela tem uma ação primária óbvia (um único botão `appearance="primary"` por
  contexto) e o restante é secundário, sutil ou menu.
- O título da página diz onde a pessoa está; o subtítulo diz o que ela pode fazer ali.
  **[Atual]** O `PageHeader` já impõe esse padrão — ele é obrigatório em toda tela
  autenticada.

### 1.4 Consistência entre aplicativos é o produto

- Mesmo shell, mesma navegação, mesmos padrões de listagem, formulário, diálogo e estado
  vazio em toda a suíte.
- A diferenciação entre a marca-mãe (**Bianchi**) e cada aplicativo filho (**Bianchi
  Finance**, etc.) ocorre **exclusivamente** por **cor-âncora e sua rampa tonal** e por
  **nome do produto e subtítulo** nos lockups — nunca por geometria do símbolo, layout,
  tipografia ou comportamento (ver seção 2).
- Padrão novo só entra na suíte se for documentado aqui e reutilizável. Solução local de
  uma tela que diverge do padrão é dívida, não criatividade.

### 1.5 Largura é recurso, não obrigação

- Monitor ultrawide não pede conteúdo esticado; pede **zonas**: navegação, conteúdo com
  largura legível e, quando há seleção, painel de detalhes (seção 4.4).
- Texto corrido nunca passa de ~75 caracteres por linha. Formulário nunca vira campo de
  um metro. Tabela ganha colunas e contexto, não fonte maior.
- Em qualquer largura, o olho deve saber onde o conteúdo "mora": conteúdo
  **centralizado** no espaço disponível, com respiro simétrico dos dois lados. Conteúdo
  colado à esquerda com um vazio enorme à direita é o sintoma a eliminar. **[Lacuna]** É
  o estado atual em ultrawide (ver 4.3, 4.4 e 9).

### 1.6 Acessibilidade não é etapa final

- Contraste WCAG AA, foco visível, navegação por teclado e leitores de tela são
  requisitos de aceite de qualquer tela, não polimento posterior (seção 8).
- Cor nunca é o único portador de significado: status tem ícone ou texto junto.

### 1.7 Erro é parte da interface

- Toda tela prevê os quatro estados: **carregando, vazio, erro e sucesso** — nesta ordem
  de desenho, não como remendo.
- Mensagem de erro diz o que aconteceu **e o que fazer**; sempre que possível, oferece a
  ação de recuperação no próprio lugar (ex.: "Tentar novamente").

---

## 2. Identidade e marca

### 2.1 Conceito: Fluent Cube

- **Conceito oficial:** **Fluent Cube** — um símbolo em forma de **"B"** construído a
  partir de planos geométricos arredondados inspirados no **Microsoft Fluent Design
  System**, com volume suave, leve perspectiva 3D e sobreposição translúcida no centro.
- **Regra de ouro da família:** a geometria vetorial do símbolo é **100% idêntica e
  imutável** em toda a suíte. A diferenciação entre aplicativos ocorre exclusivamente
  por cor-âncora/rampa tonal e por nome/subtítulo nos lockups horizontais (princípio
  1.4).
- A cor-âncora de cada aplicativo não vive só no logo: ela gera a rampa de marca da
  interface inteira (seção 3.1). Logo, tema e tela de login falam a mesma cor.

### 2.2 Paleta oficial da suíte (Fluent-inspired)

Esta é a única tabela de cores de marca do documento; todo o restante referencia estes
valores em vez de repeti-los.

| Papel | Nome | Hex | Uso principal |
|---|---|---|---|
| **Primária (Suíte)** | Bianchi Blue | `#0078D4` | Marca-mãe **Bianchi** (`Suíte de aplicativos`) |
| **Finance (Destaque)** | Finance Emerald | `#16C784` | Aplicativo **Bianchi Finance** (`Gestão financeira pessoal`) |
| **Suporte / Produto** | Suite Purple | `#8A63D2` | Cor reservada da suíte / futuros produtos ou módulos de suporte |
| **Ação** | Action Orange | `#FF8C00` | Destaques de ação ou futuros produtos da suíte |
| **Superfície** | Neutral Surface | `#F3F2F1` | Fundos claros neutros e gradiente base de ícones light |
| **Texto / Dark Base** | Neutral Ink | `#1B1B1F` | Texto principal em fundo claro e base dos ícones dark |

#### Diretriz para escolher a cor-âncora de um novo aplicativo

1. Escolha uma cor-âncora (`anchor`) com matiz claramente distinto das aplicações já
   existentes na suíte (ex.: não usar outro azul próximo de `#0078D4` nem outro verde
   próximo de `#16C784`).
2. Sempre que fizer sentido para o produto, priorize cores já previstas na paleta oficial
   (como `#8A63D2` ou `#FF8C00`) antes de introduzir um novo matiz.
3. Garanta que a cor-âncora funcione bem como texto do nome do aplicativo (`<App>`)
   tanto sobre fundo claro (`#FFFFFF` / `#F3F2F1`) quanto sobre fundo escuro
   (`#1B1B1F`). Caso a cor-âncora seja muito clara para texto em fundo branco (ex.:
   amarelo), use um tom ~10–15% mais escuro apenas no `<text>` da versão `light`.

### 2.3 Geometria canônica do símbolo (imutável)

Todo símbolo da suíte é construído em um grid de **`viewBox="0 0 128 128"`**,
centralizado matematicamente em `(64, 64)` (margem horizontal `24px`, vertical `14px`).

#### Paths SVG exatos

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
   - Mesmo path da Camada 4 (`upper-lobe`), aplicado dentro de
     `clip-path="url(#...-lower-clip)"`.
6. **Camada 6 — `top-rim` (filete especular superior, omitido no favicon e versões compactas `<= 64px`):**
   ```text
   M 25.5 30 C 25.5 21.4 33.2 15.4 41.5 17.5 L 87.8 29 C 94.5 30.7 99 36.6 99 43.8
   ```
   - Atributos: `stroke="url(#...-rim)" stroke-width="1.5" stroke-linecap="round"`.

#### Direção dos gradientes (iluminação padrão Fluent)

Todos os gradientes usam `gradientUnits="userSpaceOnUse"` com luz vinda do canto
superior esquerdo:

| Gradiente | `x1` | `y1` | `x2` | `y2` | Stops padrão |
|---|---|---|---|---|---|
| `spine` | `24` | `16` | `66` | `112` | `0%`, `48%`, `100%` |
| `lower` | `26` | `56` | `104` | `104` | `0%`, `52%`, `100%` |
| `upper` | `26` | `16` | `100` | `68` | `0%`, `50%`, `100%` |
| `overlap` | `30` | `54` | `78` | `70` | `0%` (`0.46` light / `0.48` dark), `100%` (`#FFFFFF`, `0.08` light / `0.10` dark) |
| `shadow` | `56` | `58` | `64` | `76` | `0%` (`0.34` light / `0.40` dark), `100%` (`0`) |
| `rim` | `26` | `16` | `96` | `40` | `0%` (`#FFFFFF`, `0.45` light / `0.50` dark), `100%` (`#FFFFFF`, `0`) |

### 2.4 Fórmula de derivação de cores para novos aplicativos

A partir da **cor-âncora (`A`)** escolhida para o novo aplicativo (seção 2.2), derive os
5 grupos de cor mantendo a mesma relação luminosa das referências aprovadas:

| Elemento | Fórmula tonal relativa à âncora `A` | Referência `Bianchi` (`#0078D4`) | Referência `Finance` (`#16C784`) |
|---|---|---|---|
| **`spine`** (`0% → 48% → 100%`) | `[A claro (+18% L)] → [A] → [A escuro (-38% L)]` | `#3AA8FF → #0078D4 → #004B87` | `#3FE0A2 → #16C784 → #09734B` |
| **`lower`** (`0% → 52% → 100%`) | `[A escuro (-30% L)] → [A (-4% L)] → [A médio-claro (+14% L)]` | `#005294 → #0078D4 → #2899F5` | `#0B7E53 → #14B87A → #2CD997` |
| **`upper`** (`0% → 50% → 100%`) | `[A muito claro (+34% L)] → [A vivo (+12% L)] → [A]` | `#69C8FF → #1E96F5 → #0078D4` | `#69F2BE → #24D692 → #16C784` |
| **`overlap`** (`0%`) | `[A pastel (+48% L)]` com `stop-opacity="0.46"` | `#9AD8FF` | `#A3F9D8` |
| **`shadow`** (`0%`) | `[A profundo (-68% L)]` com `stop-opacity="0.34"` | `#002B4D` | `#043D28` |

#### Ajuste fino para tema escuro (`*-dark.svg`)

Sobre superfícies `#1B1B1F`, eleve em `+4%` a `+6%` a luminosidade dos stops claros de
`spine`, `lower`, `upper` e `overlap`, aprofunde ligeiramente o `shadow` (com
`stop-opacity="0.40"`) e eleve o `rim` para `stop-opacity="0.50"`. Isso garante que o
símbolo "brilhe" com contraste limpo sem parecer apagado no dark mode.

### 2.5 Variantes obrigatórias por aplicativo

Cada nova aplicação da suíte (`bianchi-<app>`) deve possuir um diretório próprio em
`assets/brand/bianchi-<app>/` contendo **exatamente 9 arquivos SVG**:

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

> `*` Ajuste a largura do `viewBox` nos lockups horizontais caso o nome `<App>` ou o
> subtítulo seja mais longo que `Finance` / `Gestão financeira pessoal`, preservando
> sempre margem direita mínima de `16px` sem cortar texto.

### 2.6 Regras técnicas de qualidade SVG

1. **Nomenclatura de arquivos em inglês (`kebab-case`)**: sempre
   `bianchi-<app>-<variant>.svg` (conforme `AGENTS.md`).
2. **IDs de `<defs>` 100% exclusivos entre arquivos**: use o padrão
   `<sigla>-<variante>-<elemento>` para evitar colisões caso múltiplos SVGs sejam
   renderizados inline na mesma página HTML/React.
   - Siglas já reservadas:
     - `bn` → `bianchi` (Suíte)
     - `bf` → `bianchi-finance`
   - Exemplo para um futuro `Bianchi Tasks`: `bt-mark-spine`, `bt-icon-d-lower-clip`,
     `bt-logo-l-upper`.
3. **SVG puro e portátil**: use apenas `<path>`, `<rect>`, `<circle>`, `<line>`,
   `<text>`, `<tspan>`, `<linearGradient>`, `<radialGradient>`, `<clipPath>` e
   `fill-opacity`. Não dependa de `mix-blend-mode`, filtros `<feGaussianBlur>` ou CSS
   externo, garantindo renderização idêntica em navegadores, GitHub, Figma, Paper,
   VS Code, Illustrator e Inkscape.
4. **Tipografia Fluent** (mesma família da interface, seção 3.2):
   - Títulos: `font-family="'Segoe UI Variable Display', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Inter', system-ui, sans-serif"`
   - Subtítulos: `font-family="'Segoe UI Variable Text', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Inter', system-ui, sans-serif"`
5. **Acessibilidade**: todo `<svg>` deve declarar `xmlns="http://www.w3.org/2000/svg"`,
   `fill="none"`, `role="img"` e `aria-label` adequado.

### 2.7 Banners oficiais de repositório (`assets/banner/`)

Os banners de cabeçalho para `README.md` e documentação da suíte seguem a mesma
identidade **Fluent Cube** dos logotipos, garantindo unidade visual em temas claro e
escuro no GitHub.

#### Especificações canônicas

- **Dimensões e proporção:** `viewBox="0 0 1280 320"` (`1280×320`, proporção `4:1`) com
  cantos arredondados `rx="20"` e borda sutil (`1.5px`) para contraste limpo tanto em
  páginas claras quanto escuras.
- **Paridade Claro/Escuro (`1:1`):** cada variante de banner deve possuir par
  `*-light.svg` e `*-dark.svg` com **geometria e coordenadas idênticas**, evitando salto
  visual ao alternar o tema do sistema.
  - Versão `dark`: usa a rampa escura do símbolo (seção 2.4) sobre superfícies
    `#121419`–`#1B1B1F` e cor-âncora `#16C784` no nome do app.
  - Versão `light`: usa a rampa clara do símbolo sobre superfícies `#FFFFFF`–`#F5F5F4` e
    tom levemente escurecido (`#12AE72`) no `<text>` do nome do app para legibilidade
    sobre fundo branco (conforme diretriz da seção 2.2).
- **Convenção de arquivos e IDs:** `bianchi-<app>-banner-<estilo>-<tema>.svg`, com
  prefixos de `<defs>` exclusivos por variante e tema (ex.: `bf-b1-` / `bf-b1l-`,
  `bf-b5-` / `bf-b5l-`, `bf-b6-` / `bf-b6l-`).

#### Variantes persistidas — Bianchi Finance

| Estilo | Tema Escuro (`dark`) | Tema Claro (`light`) | Prefixos `<defs>` | Uso |
|---|---|---|---|---|
| **Fluent Acrylic Hero** | [`bianchi-finance-banner-acrylic-dark.svg`](../assets/banner/bianchi-finance-banner-acrylic-dark.svg) | [`bianchi-finance-banner-acrylic-light.svg`](../assets/banner/bianchi-finance-banner-acrylic-light.svg) | `bf-b1-` / `bf-b1l-` | **Ativo no `README.md`** |
| **Editorial Minimal Center** | [`bianchi-finance-banner-minimal-dark.svg`](../assets/banner/bianchi-finance-banner-minimal-dark.svg) | [`bianchi-finance-banner-minimal-light.svg`](../assets/banner/bianchi-finance-banner-minimal-light.svg) | `bf-b5-` / `bf-b5l-` | Variante alternativa minimalista |
| **Emerald Ribbon & Architecture** | [`bianchi-finance-banner-ribbon-dark.svg`](../assets/banner/bianchi-finance-banner-ribbon-dark.svg) | [`bianchi-finance-banner-ribbon-light.svg`](../assets/banner/bianchi-finance-banner-ribbon-light.svg) | `bf-b6-` / `bf-b6l-` | Variante alternativa técnica / open-source |

#### Integração no `README.md` (tema automático no GitHub)

Para alternar automaticamente entre os temas claro e escuro no GitHub, utilize o elemento
`<picture>` com `prefers-color-scheme`:

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/banner/bianchi-finance-banner-acrylic-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/banner/bianchi-finance-banner-acrylic-light.svg" />
  <img alt="Bianchi Finance — Gestão financeira pessoal (Suíte Bianchi)" src="./assets/banner/bianchi-finance-banner-acrylic-light.svg" width="100%" />
</picture>
```

---

## 3. Fundamentos e tokens de interface

Regra geral: **nenhum valor visual solto no código**. Cor, espaçamento, tipografia, raio
e sombra vêm dos tokens semânticos do Fluent UI v9 (`tokens.*` via `makeStyles`/Griffel).
Hexadecimais só existem em três lugares legítimos: a rampa de marca do tema (derivada da
cor-âncora da seção 2.2), os ativos de logo (seção 2) e cores de terceiros (ex.:
bandeiras de cartão). **[Atual]** O front já cumpre isso quase integralmente: são 541
referências a `tokens.*` e os hexadecimais encontrados estão concentrados no tema, nos
logos e nas bandeiras — ponto forte a preservar.

### 3.1 Cor

**Marca por aplicativo.** Cada aplicativo define uma rampa `BrandVariants` (10–160)
derivada da sua cor-âncora (seção 2.2) e gera os temas com
`createLightTheme`/`createDarkTheme`. **[Atual]** O Finance usa a rampa Finance Emerald
ancorada em `#16C784`, com o stop 80 (`#0B7A50`) garantindo contraste AA de texto branco
sobre controles primários no tema claro e o stop 110 brilhando no tema escuro — solução
correta e documentada no código; replicar o raciocínio (não os valores) nos próximos
aplicativos.

**Uso semântico (obrigatório):**

| Papel | Token | Uso |
|---|---|---|
| Fundo da aplicação | `colorNeutralBackground2` | Área atrás dos cards (shell) |
| Superfície | `colorNeutralBackground1` | Cards, sidebar, topbar, diálogos |
| Superfície sutil | `colorNeutralBackground3` | Badges neutros, áreas recessadas |
| Texto principal | `colorNeutralForeground1` | Títulos, valores, corpo |
| Texto secundário | `colorNeutralForeground2` | Navegação inativa, descrições |
| Texto terciário | `colorNeutralForeground3` | Metadados, legendas, placeholders |
| Borda padrão | `colorNeutralStroke2` | Cards, divisores, linhas de lista |
| Borda forte | `colorNeutralStroke1` | Controles, diálogos, foco estrutural |
| Marca (fundo) | `colorBrandBackground` | Botão primário, avatar |
| Marca (fundo sutil) | `colorBrandBackground2` | Item de navegação ativo, caixa de ícone |
| Marca (texto) | `colorBrandForeground1` | Links de ação, item ativo, destaques |
| Sucesso / alerta / perigo | `colorStatus*Foreground1/Background1/Border1` | Status, validação, valores positivos/negativos |

Regras:

- **Nunca** usar a cor-âncora crua (ex.: `#16C784`) como texto ou fundo de controle: ela
  pode ser clara demais para texto sobre branco. Quem aparece na interface é o token
  semântico, que já resolve claro/escuro e contraste. (A mesma lógica vale no logo e no
  banner: texto do nome do app usa tom escurecido quando necessário, seção 2.2.)
- Verde/vermelho financeiro (receita/despesa) usa os tokens de status
  (`colorStatusSuccessForeground1` / `colorStatusDangerForeground1`), **não** a cor de
  marca — mesmo no Finance, onde a marca é verde. **[Atual]** O `StatCard` e o
  `StatusBadge` já fazem isso; manter a distinção para a suíte inteira, porque num
  aplicativo azul "positivo" continuaria verde.
- Status sempre em trio fundo+borda+texto do mesmo tom (padrão do `StatusBadge`).
- **[Lacuna]** `#FFFFFF` aparece 16 vezes fora dos logos (principalmente em gradientes e
  superfícies de marca). Onde for superfície de interface, trocar por
  `colorNeutralBackground1` para o tema escuro não quebrar.

### 3.2 Tipografia

- **Família:** Segoe UI Variable (Text para corpo, Display para títulos grandes), com
  fallback `system-ui` — a mesma dos SVGs de logo (seção 2.6). **[Atual]** Definida no
  `global.css` e nos ativos de marca. **Não embarcar fonte própria e não trocar a
  família**: a suíte é Fluent, a fonte do sistema é parte da identidade, e não há planos
  de mudar isso.
- **Escala:** usar exclusivamente os tokens `fontSizeBase100`–`Base600` e `Hero700+`,
  sempre pareados com o `lineHeight` correspondente.

| Papel | Token | Onde |
|---|---|---|
| Título de página | `fontSizeBase600` semibold | `PageHeader` |
| Título de seção/card | `fontSizeBase400` semibold | `SectionCard` |
| Valor de destaque | `fontSizeBase500` / `Hero700` semibold | `StatCard` |
| Corpo e controles | `fontSizeBase300` | Texto, botões, linhas de lista |
| Apoio e metadados | `fontSizeBase200` | Subtítulos, descrições, datas |
| Microtexto | `fontSizeBase100` semibold | Badges, notas de rodapé de card |

- **Pesos:** apenas `fontWeightRegular` e `fontWeightSemibold` na interface. Bold (700)
  fica restrito ao wordmark do logo (seção 2.5). Hierarquia se faz com tamanho + peso
  semibold + cor, nessa ordem.
- **[Lacuna]** Há tamanhos fixos em px fora da escala (`16px`, `18px`, `20px`, `22px` em
  `SectionCard`, `SupportPage`, `SettingsPage`, `DocumentsPage`, `ErrorBoundary`).
  Padronizar para o token mais próximo (`Base400`, `Base500`, `Base600`).
- **[Proposta] Números tabulares:** valores monetários, saldos e colunas numéricas devem
  usar `fontVariantNumeric: 'tabular-nums'` para os dígitos alinharem verticalmente e
  não "dançarem" ao atualizar. Hoje nenhum lugar do front usa — é a melhoria tipográfica
  de maior impacto para um aplicativo financeiro. Aplicar em `StatCard`, linhas de
  transação, faturas e qualquer coluna de valores.

### 3.3 Espaçamento

- Grade base de **4 px**, expressa só pelos tokens `spacingHorizontal*` /
  `spacingVertical*` (XXS=2, XS=4, S=8, M=12, L=16, XL=20, XXL=24, XXXL=32).
- Ritmo vertical de página: seções separadas por `spacingVerticalXL` (20 px)
  **[Atual]**; dentro do card, `spacingVerticalM` (12 px); entre título e subtítulo,
  `spacingVerticalXXS` (2 px).
- Padding de card: `spacingHorizontalL` (16 px) para cards de estatística,
  `spacingHorizontalXL` (20 px) para cards de seção. **[Atual]** Manter a distinção:
  card de leitura densa respira menos que card de conteúdo.
- **[Lacuna]** Valores soltos de 2 px aparecem como string (`paddingTop: '2px'`,
  `gap: '2px'`) em vez de `spacingVerticalXXS`. Trocar pelo token.
- Larguras e alturas estruturais (sidebar 232 px, topbar 56 px, item de navegação
  38 px) são decisões de layout, não espaçamento: ficam como constantes nomeadas no
  shell, documentadas na seção 4.

### 3.4 Elevação (sombra)

Escala da suíte, do plano ao flutuante:

| Nível | Token | Uso |
|---|---|---|
| 0 | nenhum (só borda) | Linhas de lista, áreas recessadas |
| 1 | `shadow2` | `StatCard` e cards de resumo |
| 2 | `shadow4` | `SectionCard` |
| 3 | `shadow8` | Card de login/registro (foco único na tela) |
| 4 | `shadow16` | Popovers e menus |
| 5 | `shadow28` | Diálogos modais |

- Sombra sempre acompanha borda `colorNeutralStroke2` (ou `Stroke1` em diálogo): no tema
  escuro a sombra quase some e é a borda que separa as superfícies.
- **[Lacuna]** A escala acima foi inferida do código; ela é coerente, mas não estava
  escrita em lugar nenhum. A partir deste documento, ela é a regra: card novo não inventa
  nível novo.

### 3.5 Raio de borda

| Token | Valor | Uso |
|---|---|---|
| `borderRadiusSmall` | 2 px | Badges |
| `borderRadiusMedium` | 4 px | Botões, inputs, itens de navegação, linhas |
| `borderRadiusLarge` | 8 px | Cards, diálogos |
| `borderRadiusCircular` | 50% | Avatar, badge de contagem |

**[Atual]** O uso no código já segue essa tabela (20× Medium, 8× Small, 6× Large,
4× Circular). Nenhum raio customizado fora dela. (O squircle do ícone de aplicativo,
`rx="28"` em 128 px, é geometria de marca da seção 2.5, não raio de interface.)

### 3.6 Movimento

- **[Atual]** O front praticamente não tem animação própria: só as transições internas
  dos componentes Fluent (menus, diálogos, drawer). Isso é aceitável e até desejável
  numa ferramenta de dados.
- **[Proposta]** Quando houver movimento próprio, usar os tokens de duração/curva do
  Fluent (`durationFast`/`durationNormal`, `curveEasyEase`), apenas para: entrada de
  painel/drawer, expansão de seção e feedback de estado. Nada de animação em lista,
  número ou gráfico que atrase a leitura.
- **[Proposta]** Respeitar `prefers-reduced-motion` desligando qualquer animação não
  essencial. Hoje não há tratamento — entra junto com a primeira animação própria.

### 3.7 Ícones

- Biblioteca única: `@fluentui/react-icons`. Navegação e ações principais usam a variante
  **Filled**; ações secundárias e utilitárias, **Regular**. **[Atual]** O shell já faz
  isso (menu Filled, suporte/tema Regular).
- Tamanhos: 18 px na navegação, 16 px dentro de botões e caixas de ícone, 14 px em
  chevrons e indicadores.
- Ícone nunca substitui rótulo em ação importante; botão só-ícone exige `aria-label` e,
  quando a ação não for óbvia, tooltip.

---

## 4. Layout responsivo

### 4.1 O shell **[Atual, manter]**

Estrutura fixa de toda aplicação da suíte:

```
┌──────────────────────────────────────────────────────────────┐
│ Topbar 56px: logo à esquerda · alternância de tema à direita │
├────────────┬─────────────────────────────────────────────────┤
│ Sidebar    │  Conteúdo (main)                                │
│ 232px      │  padding 24px · seções com gap de 20px          │
│ navegação  │                                                 │
│ + perfil   │                                                 │
└────────────┴─────────────────────────────────────────────────┘
```

- **Topbar** fixa (`sticky`), fundo `colorNeutralBackground1`, borda inferior
  `colorNeutralStroke2`. Contém só marca (lockup compacto da seção 2.5) e utilidades
  globais (tema; no futuro, busca e notificações, se existirem). Nada de ação de página
  aqui.
- **Sidebar** de 232 px com navegação principal (itens de 38 px, ícone 18 px + rótulo,
  estado ativo com `colorBrandBackground2` + texto de marca semibold), suporte e menu de
  perfil no rodapé. Badge de contagem em `colorStatusDangerBackground3` quando houver
  pendência.
- **Conteúdo** sobre `colorNeutralBackground2`, cards em `colorNeutralBackground1`.
- Abaixo de 900 px, a sidebar vira `OverlayDrawer` acionado por botão na topbar e o
  padding do conteúdo cai para 16 px. **[Atual]** É o único breakpoint do front hoje.

### 4.2 Faixas de largura **[Proposta]**

Hoje existe um único corte (899 px). A suíte passa a trabalhar com quatro faixas, pensadas
para os monitores reais de uso (notebook, Full HD, QHD e ultrawide 3440×1440):

| Faixa | Largura | Shell | Conteúdo |
|---|---|---|---|
| **Compacta** | < 900 px | Drawer sobreposto | Coluna única, padding 16 px |
| **Padrão** | 900–1599 px | Sidebar 232 px | Largura máxima de leitura (4.3), grades de 2 colunas |
| **Ampla** | 1600–2559 px | Sidebar 232 px | Conteúdo até o teto da faixa, grades de 3 colunas, painel de detalhes quando há seleção |
| **Ultrawide** | ≥ 2560 px | Sidebar 232 px | Zonas fixas (4.4): conteúdo + painel, nunca esticar |

Regras de transição:

- Breakpoint muda **estrutura** (colunas, zonas, presença de painel), nunca tamanho de
  fonte ou de controle. A interface não "cresce" em monitor grande; ela **se organiza**.
- Grades usam `repeat(auto-fit, minmax(<mínimo>, 1fr))` com mínimo por tipo de card
  (resumo 220 px, seção 340 px, filtro 175 px) **[Atual]**, mas com **teto de colunas**
  por faixa para o card não ficar largo demais em ultrawide (ver 4.4).
- Nenhuma rolagem horizontal de página em nenhuma faixa. Tabela larga rola dentro do
  próprio card, com a primeira coluna fixa quando fizer sentido.

### 4.3 Largura máxima de conteúdo

**[Atual/Lacuna]** O conteúdo tem `maxWidth: 1164px` **alinhado à esquerda**, sem margem
automática. Em Full HD isso já deixa respiro desigual; em ultrawide, sobra um vazio de
mais de 1.500 px à direita e a interface parece quebrada/desproporcional — exatamente o
incômodo relatado no monitor novo.

**Regra:** largura máxima por **tipo de tela**, sempre **centralizada** no espaço
disponível (descontada a sidebar), com o fundo neutro preenchendo as laterais.
Centralizar não é desperdiçar: é o que faz a tela parecer intencional em qualquer
monitor. O vazio simétrico dos dois lados é descanso visual; o vazio só à direita é
defeito.

| Tipo de tela | Largura máxima | Justificativa |
|---|---|---|
| Leitura/configuração (Suporte, Configurações, Saúde) | 760–840 px | Linha de texto legível; hoje 720/820 px, padronizar |
| Formulário em página | 840 px | Campo não estica; duas colunas internas |
| Dashboard | 1440 px | Grades de cards respiram sem virar faixa infinita |
| Listagem/tabela | 1600 px | Colunas de dados aproveitam a largura |
| Listagem + painel de detalhes | 1920 px (lista 1280 + painel 400 + gaps) | Master-detail sem modal (4.4) |

Quando o painel de detalhes aparece, ele ocupa a direita e o **conjunto**
lista+painel se recentraliza; sem seleção, a lista volta a se centralizar sozinha.

### 4.4 Ultrawide (3440×1440) — seção dedicada

O ultrawide de 34" é o monitor principal de desenvolvimento e uso. A regra-mãe:
**tratar a tela como zonas**, igual ao FancyZones no sistema operacional, mas dentro da
aplicação.

```
┌────────┬──────────────────────────────┬─────────────┐
│ Sidebar│  Conteúdo principal          │  Painel de  │
│ 232px  │  (largura da tabela 4.3)     │  detalhes   │
│        │                              │  360–420px  │
└────────┴──────────────────────────────┴─────────────┘
   navegação      tarefa principal        contexto
```

**O que ganha com a largura:**

- **Dashboard:** grades sobem para 3 colunas de seções (contas, faturas, categorias lado
  a lado) com teto de largura por card (~480 px). Cards de resumo (StatCard) em fileira
  única de 4, sem crescer além de ~340 px cada.
- **Listagens:** a lista ganha o **painel de detalhes** à direita (master-detail):
  selecionar uma transação/conta/cartão mostra o detalhe no painel, sem abrir diálogo e
  sem perder a lista de vista. É o maior ganho de UX do ultrawide e substitui metade dos
  diálogos de leitura. **Entra na versão 0.0.1.**
- **Tabelas:** colunas secundárias que em Full HD ficam escondidas ou truncadas
  (categoria, conta, data de vencimento, status) aparecem; a coluna de descrição para
  de truncar. Valor sempre à direita, tabular, sem esticar.
- **Filtros:** a barra de filtros vira uma linha só, sem quebra, ou migra para uma
  coluna de filtros à esquerda do conteúdo quando houver muitos critérios.

**O que NÃO estica, nunca:**

- Texto corrido (teto de ~75 caracteres/linha), formulário (teto de 840 px, campos em
  duas colunas no máximo), diálogo (teto por tipo, seção 6.4), card de estatística
  isolado, gráfico de barras simples (ganha altura ou categorias, não largura infinita).
- Fonte, botão e altura de linha não aumentam. Ultrawide é mais **contexto simultâneo**,
  não interface maior.

**Comportamentos obrigatórios:**

- O conjunto conteúdo+painel é centralizado; em 3440 px sobra respiro simétrico.
- O painel de detalhes **aparece só quando há seleção** e some ao fechar ou limpar a
  seleção, com o conteúdo se recentralizando. Sem seleção, não há painel vazio ocupando
  a zona — a lista respira.
- Nada de conteúdo encostado nas bordas extremas: a zona útil fica no campo visual
  central, como num layout 25/50/25. Informação crítica nunca mora nos 15% extremos da
  tela.
- Testar toda tela nova em 3440×1440 **e** em 1366×768: se funciona nos dois extremos,
  funciona no meio.

### 4.5 Telas públicas (autenticação)

**[Atual, manter]** Header público simples + card centralizado de 420 px. Em ultrawide, o
card continua centralizado e do mesmo tamanho — tela de login não ganha painel lateral
nem ilustração gigante.

**Regra:** o fundo é **sutil na cor-âncora do aplicativo** (no Finance, o Finance
Emerald da seção 2.2), em gradiente muito leve, opcionalmente com o motivo do Fluent
Cube em baixa opacidade, para a tela de entrada carregar a identidade da suíte sem virar
distração; imagem fotográfica, não. O fundo precisa funcionar nos temas claro e escuro
sem comprometer o contraste do card.

---

## 5. Padrões de tela

Toda tela autenticada segue o esqueleto: `PageHeader` (título + subtítulo + ações) →
alertas (`MessageBar`) → conteúdo em `SectionCard`s, com gap vertical de 20 px.

### 5.1 Dashboard

- Cabeçalho com saudação/contexto e controles de período à direita; ação primária única
  apontando para a tarefa mais frequente.
- Primeira fileira: cards de resumo (`StatCard`) com os números que respondem "como
  estou?" em 5 segundos. Valor grande, rótulo pequeno, nota de contexto quando houver.
- Seções em grade (2 colunas na faixa padrão, 3 na ampla/ultrawide), cada uma com título,
  ícone em caixa de marca sutil e ação "gerenciar" que leva à tela completa.
- Troca de período mantém os dados anteriores visíveis com indicador discreto de
  atualização (spinner pequeno), nunca tela em branco. **[Atual]** Já é assim; virar regra
  para toda tela com filtro.

### 5.2 Listagem / tabela

- Estrutura: `PageHeader` com ação primária de criação → barra de filtros → card de
  resumo do filtro (quando houver totais) → lista → paginação.
- **[Atual]** As listagens usam linhas (`rowItem`) em vez de `DataGrid`: título +
  metadados à esquerda, valor + status + menu de ações à direita. Para o volume pessoal
  (dezenas a poucas centenas de itens), linha é mais legível que grade densa — manter.
- **[Proposta]** Migrar para `DataGrid` do Fluent apenas quando a tela precisar de
  ordenação por coluna, seleção múltipla ou centenas de linhas visíveis. Não migrar por
  estética.
- Linha inteira clicável quando houver detalhe; ações destrutivas nunca são o clique
  principal, vivem no menu `...` e pedem confirmação.
- Valor monetário à direita, tabular, com sinal e cor de status; descrição truncada com
  reticências e tooltip, nunca quebrando a altura da linha.
- Paginação ou rolagem infinita: **[Atual]** paginação de 20 itens. Manter paginação em
  telas financeiras (posição previsível, totais por página fazem sentido).
- Nas faixas ampla/ultrawide: painel de detalhes à direita (4.4) em vez de diálogo para
  leitura, aparecendo só quando há seleção; edição continua em diálogo ou no próprio
  painel, conforme a complexidade.

### 5.3 Formulário

- Formulário curto (até ~8 campos): diálogo (6.4). Formulário longo ou com etapas:
  página própria com largura máxima de 840 px.
- Campos em coluna única por padrão; duas colunas (`twoColGrid`, mínimo 200 px) só para
  pares naturais (valor+data, início+fim, cidade+UF).
- Rótulo acima do campo, sempre visível (nunca só placeholder). Ajuda e erro abaixo do
  campo, no mesmo lugar, sem deslocar o layout de forma brusca.
- Validação no envio e na correção do campo; erro de servidor vira `MessageBar` no topo
  do formulário **e** marcação no campo quando for específico.
- Botões no rodapé, alinhados à direita: cancelar (secundário) à esquerda do primário;
  ação destrutiva separada dos dois, nunca vizinha do primário.
- Campo monetário usa o `CurrencyInput` compartilhado, com máscara e alinhamento à
  direita. **[Atual]** Manter como único caminho para digitar dinheiro na suíte.

### 5.4 Detalhe

- Três formas, nesta ordem de preferência conforme a largura: **painel lateral**
  (ampla/ultrawide, leitura e edição simples, só quando há seleção) → **página própria**
  (detalhe complexo, com sublistas) → **diálogo** (detalhe curto, confirmação, leitura
  rápida em tela estreita).
- Detalhe sempre mostra: título/identidade, status, dados principais em pares
  rótulo/valor, histórico ou itens relacionados, ações no topo ou rodapé fixo do painel.
- Fechar o detalhe devolve o foco para o item selecionado na lista.

### 5.5 Estados vazios

- **[Atual/Lacuna]** O `EmptyState` atual é só uma frase em cinza, alinhada à esquerda.
  Funciona, mas não orienta: falta ícone, explicação do porquê e ação de saída em vários
  usos.
- **[Proposta]** Estado vazio padrão da suíte: ícone Regular grande em cor terciária,
  título curto ("Nenhuma transação neste período"), uma frase de orientação e, quando
  existir próximo passo, botão com a ação ("Nova transação", "Limpar filtros").
- Distinguir **vazio de primeira vez** (ainda não criou nada → convida a criar) de
  **vazio de filtro** (nada combina → convida a limpar/ajustar o filtro). São mensagens e
  ações diferentes.
- Estado vazio ocupa o lugar do conteúdo, dentro do card, centralizado — nunca uma tela
  inteira em branco.

### 5.6 Carregamento

- Primeira carga da tela: `LoadingState` (spinner + rótulo do que está carregando) dentro
  do card de conteúdo. **[Atual]**
- Atualização com dados já visíveis (troca de mês, filtro, refetch): manter os dados,
  mostrar spinner pequeno junto ao controle que disparou. Nunca piscar a tela.
- **[Proposta]** Skeleton apenas em dashboard e listagens de entrada, se o tempo de
  carga passar a incomodar; spinner rotulado resolve o caso atual sem complexidade.
- Botão que dispara ação assíncrona mostra progresso e fica desabilitado até concluir,
  para não duplicar envio. **[Atual]** Reforçar como regra, junto da idempotência já
  existente na API.

### 5.7 Erro

- Erro de carga: `MessageBar` de erro no lugar do conteúdo, com mensagem compreensível e
  botão "Tentar novamente". **[Atual]** Padrão do dashboard; estender a todas as telas.
- Erro de ação (salvar, excluir): toast de erro com a causa, mantendo o formulário aberto
  e os dados digitados. Nunca perder o que a pessoa escreveu por causa de erro de rede.
- Erro inesperado de renderização: `ErrorBoundary` com tela de recuperação e caminho de
  volta. **[Atual]**
- 404 e rota inexistente: página própria com retorno ao início. **[Atual]**
- Mensagens em pt-BR, sem código de erro cru, sem "algo deu errado" genérico quando a
  causa é conhecida.

### 5.8 Confirmação e feedback

- Ação destrutiva ou irreversível: `ConfirmDialog` nomeando o item afetado e a
  consequência ("Excluir a conta Nubank? As transações vinculadas serão..."). Botão de
  confirmação em vermelho de status, texto verbal ("Excluir"), nunca "OK".
- Sucesso de ação: toast curto de confirmação; a lista reflete a mudança sem recarregar a
  página.
- **[Proposta]** Onde for seguro, preferir **desfazer** (toast com ação "Desfazer") a
  confirmação prévia, para ações frequentes e reversíveis.

---

## 6. Componentes

### 6.1 Inventário compartilhado **[Atual]**

A suíte parte destes componentes já existentes em `shared/ui` — toda aplicação nova
começa com eles, não com equivalentes recriados:

| Componente | Papel |
|---|---|
| `PageHeader` | Título, subtítulo e ações de toda tela |
| `SectionCard` | Bloco de conteúdo com título, ícone e ações |
| `StatCard` | Número de destaque com rótulo, nota e tom |
| `StatusBadge` | Status em 5 tons (neutro, marca, sucesso, alerta, perigo) |
| `EmptyState` | Estado vazio (a evoluir, ver 5.5) |
| `LoadingState` | Spinner rotulado de primeira carga |
| `ConfirmDialog` | Confirmação de ação destrutiva |
| `CurrencyInput` | Entrada monetária única da suíte |
| `FormField` | Rótulo + campo + erro padronizados |
| `ErrorBoundary` | Recuperação de erro inesperado |
| `BrandLogos` / `PublicHeaderBar` | Marca (variantes da seção 2.5) e cabeçalho público |

Componente novo só nasce em `shared/ui` quando aparece em **duas ou mais telas** ou quando
é padrão de suíte desde o desenho. Antes disso, vive na feature.

### 6.2 Botões

- **Primário** (`appearance="primary"`): um por contexto. É a ação que a tela quer que
  aconteça. Altura mínima de 36 px nas ações de página **[Atual]**.
- **Secundário** (`secondary`): alternativas legítimas ao lado do primário.
- **Sutil** (`subtle`): utilidades, navegação, fechar, alternar tema.
- **Perigo**: fundo `colorStatusDangerBackground3`, só em confirmação destrutiva.
- Texto de botão é verbo no infinitivo com objeto quando couber: "Nova transação",
  "Salvar alterações", "Excluir conta". Nunca "OK", "Sim", "Clique aqui".
- Ícone em botão acompanha o texto; botão só-ícone só para ações universais (fechar,
  voltar, menu, tema) com `aria-label`.

### 6.3 Cards

- `SectionCard` para conteúdo com título; `StatCard` para número; linha (`rowItem`) para
  item de lista. Card dentro de card só com fundo recessado (`colorNeutralBackground2`) e
  motivo claro — nunca três níveis de card.
- Card clicável inteiro só quando a ação é única e óbvia; senão, ação explícita dentro
  dele.

### 6.4 Diálogos

- **[Lacuna]** Hoje cada diálogo define a própria largura: 420, 460, 480, 520, 560, 580,
  680 px. Padronizar em três tamanhos:
  - **Pequeno — 480 px:** confirmação e formulário curto (confirma o `ConfirmDialog` atual).
  - **Médio — 560 px:** formulário padrão (o `dialogSurface` atual).
  - **Grande — 680 px:** formulário com duas colunas ou detalhe rico (o
    `dialogSurfaceWide` atual).
- Diálogo sempre com título, fechamento por X/Esc/clique fora (exceto confirmação
  destrutiva em andamento), foco inicial no primeiro campo ou no botão seguro, e retorno
  de foco ao fechar.
- Diálogo não é página: se precisa de rolagem longa ou de navegação interna, vira página
  ou painel.

### 6.5 Menus, popovers e toasts

- Menu de ações da linha (`...`) para ações secundárias e destrutivas; ação principal da
  linha fica visível ou é o clique na linha.
- Popover com `shadow16`, raio médio e borda `colorNeutralStroke2` **[Atual]**.
- Toast para confirmação e erro de ação; `MessageBar` para estado persistente da tela
  (erro de carga, aviso importante). Não usar toast para o que a pessoa precisa reler.

### 6.6 Densidade

- Padrão Fluent em tudo: controles de 32 px, botões de página de 36 px, item de
  navegação de 38 px, linha de lista com padding vertical de 12 px.
- **Densidade compacta opcional** (linhas e controles menores nas listagens, salva por
  usuário) fica no **backlog**: só entra quando o volume de itens justificar, depois da
  beta. Até lá, uma única densidade para toda a suíte.
- Densidade nunca reduz alvo de toque abaixo de 32 px em telas compactas.

### 6.7 Proibições práticas

1. Cor hexadecimal fora de tema, logo e cor de terceiro.
2. Fonte, tamanho ou peso fora da escala de tokens.
3. Dois botões primários disputando o mesmo contexto.
4. Texto branco sobre preto puro ou preto puro sobre branco em área grande (ver 8.3).
5. Conteúdo esticado até a borda em ultrawide; formulário ou texto sem largura máxima;
   conteúdo desalinhado à esquerda em tela larga (ver 4.3).
6. Diálogo para leitura longa; página nova para confirmação simples.
7. Status comunicado só por cor.
8. Placeholder fazendo papel de rótulo.
9. Spinner sem rótulo; tela em branco durante refetch.
10. Componente visual novo dentro de uma feature sem passar pelo inventário da suíte.
11. Alterar a geometria do símbolo Fluent Cube ou criar variante de logo fora das 9
    obrigatórias (seções 2.3 e 2.5).

### 6.8 Mapa de decisão de componentes

Para cada necessidade, use primeiro o componente indicado. Criar equivalente novo exige justificativa escrita e, quando o componente for padrão da suíte, nascimento em `shared/ui`.

| Necessidade | Usar primeiro | Evitar |
|---|---|---|
| Título e ações da tela | `PageHeader` | Cabeçalho montado na feature |
| Bloco de conteúdo | `SectionCard` | Card genérico novo |
| Número de destaque | `StatCard` | Texto grande solto |
| Status | `StatusBadge` | Cor sozinha ou texto colorido solto |
| Lista de itens | Linha `rowItem` | `DataGrid` sem necessidade de ordenação ou seleção múltipla |
| Detalhe de item | Painel lateral com seleção | Diálogo de leitura em tela larga |
| Formulário curto | Diálogo pequeno ou médio | Página nova sem necessidade |
| Formulário longo | Página com largura máxima de 840 px | Diálogo com rolagem longa |
| Dinheiro | `CurrencyInput` e formatadores compartilhados | Campo de texto com máscara própria |
| Confirmação destrutiva | `ConfirmDialog` | `window.confirm` ou diálogo genérico |
| Erro de carga | `MessageBar` com tentar novamente | Toast passageiro |
| Sucesso ou erro de ação | Toast | `MessageBar` permanente |
| Carregamento inicial | `LoadingState` | Tela em branco |
| Atualização com dados visíveis | Spinner pequeno junto ao controle | Apagar a lista durante refetch |
| Vazio | `EmptyState` completo | Frase cinza solta |

### 6.9 Certo e errado

- **Cor:** errado usar hexadecimal diretamente num componente; certo usar token de marca, neutro ou status do tema.
- **Largura:** errado conteúdo com largura máxima colado à esquerda em ultrawide; certo largura máxima por tipo de tela, centralizada.
- **Detalhe:** errado painel vazio ocupando a direita sem seleção; certo painel aparece só depois da seleção e some ao fechar.
- **Botão:** errado dois botões primários disputando a ação principal; certo um primário e alternativas secundárias ou sutis.
- **Estado vazio:** errado a mesma frase para primeira utilização e filtro sem resultado; certo primeira vez convida a criar e filtro vazio convida a limpar filtros.
- **Número:** errado valor monetário com algarismos proporcionais; certo `tabular-nums`, alinhamento consistente e formatador compartilhado.

---

## 7. Conteúdo e linguagem

- **pt-BR** em toda a interface e nos subtítulos dos lockups de marca, com os termos do
  glossário do produto (`docs/GLOSSARY.md`). Nome de tela, botão e mensagem usam o mesmo
  termo para a mesma coisa em toda a suíte.
- Frases curtas, voz ativa, sem jargão técnico para o usuário ("Não foi possível salvar.
  Verifique sua conexão e tente novamente." em vez de código HTTP).
- Valores monetários sempre com moeda e formato brasileiro (`R$ 1.234,56`), datas em
  `dd/mm/aaaa`, meses por extenso nos seletores de período.
- **[Atual]** A formatação já é centralizada nos utilitários compartilhados; nenhuma tela
  formata dinheiro ou data por conta própria.

---

## 8. Acessibilidade e temas

### 8.1 Contraste e cor

- Texto normal ≥ 4,5:1 e texto grande/componentes ≥ 3:1 (WCAG AA). A rampa de marca de
  cada aplicativo precisa provar isso nos stops usados em controle primário e texto de
  marca, nos dois temas — como o Finance já faz e documenta. A mesma exigência vale para
  o nome do aplicativo nos lockups e banners (seções 2.2 e 2.7).
- Informação nunca só por cor: status tem texto, valor positivo/negativo tem sinal,
  gráfico tem rótulo.

### 8.2 Teclado e foco

- Tudo que é clicável é alcançável e operável por teclado, na ordem visual.
- Foco visível sempre: contorno de 2 px em `colorStrokeFocus2`. **[Atual]** Shell e
  navegação já fazem; estender a qualquer elemento clicável customizado (linhas, cards).
- Diálogo e drawer prendem o foco enquanto abertos e devolvem ao fechar; fechar o painel
  de detalhes devolve o foco ao item selecionado.
- Atalhos de teclado, se existirem, são documentados e nunca conflitam com o navegador.

### 8.3 Temas claro e escuro

- **[Atual]** Três preferências — Claro, Escuro, Sistema — persistidas e aplicadas via
  `FluentProvider`, com `color-scheme` sincronizado. É o padrão da suíte.
- Tema escuro **não é preto puro**: superfícies nos cinzas do Fluent
  (`colorNeutralBackground1/2` escuros), texto em branco suave de token. Isso evita o
  rastro colorido (ghosting) que painéis VA mostram com texto branco sobre preto puro em
  movimento — sintoma observado no monitor ultrawide de uso diário — e reduz fadiga
  visual. A mesma regra vale para qualquer superfície customizada: nada de `#000000` de
  fundo nem `#FFFFFF` de texto em área grande. (Os fundos escuros de marca, como o
  `#1B1B1F` dos ícones e banners, já respeitam isso.)
- Toda tela nova é revisada nos dois temas antes de pronta. Cor que só funciona num tema
  está errada por definição — quase sempre significa token trocado por hexadecimal.
- Imagens e logos têm variante por tema (seções 2.5 e 2.7), com paridade geométrica
  entre claro e escuro para não haver salto visual ao alternar.

### 8.4 Leitura e movimento

- Linha de texto entre 45 e 75 caracteres; parágrafos com respiro de `spacingVerticalM`.
- Respeitar `prefers-reduced-motion` (3.6) e zoom do navegador até 200% sem perda de
  função ou rolagem horizontal.

---

## 9. Lacunas e inconsistências do front atual

Levantadas na inspeção de 30/12/2026, priorizadas para a revisão visual anterior à
**beta 0.0.1**. Nenhum item aqui exige redesenho; são ajustes de consistência e de
aproveitamento de largura.

### Prioridade alta — afeta a percepção de qualidade na beta

1. **Conteúdo desalinhado em telas largas.** `maxWidth: 1164px` colado à esquerda, sem
   centralização: em ultrawide sobra um vazio enorme à direita e a interface parece
   desproporcional. Correção: larguras máximas por tipo de tela, centralizadas (4.3).
   É o item que mais muda a sensação de "produto pronto" no monitor novo.
2. **Um único breakpoint (899 px).** Nada muda entre notebook e ultrawide: grades param
   em 2 colunas, listagens não ganham painel, filtros quebram sem necessidade.
   Correção: faixas da seção 4.2, começando pelo teto de colunas das grades e pela
   centralização.
3. **Painel de detalhes (master-detail) ausente.** Decidido para a **0.0.1**: em
   Transações/Contas/Cartões nas faixas ampla/ultrawide, selecionar um item abre o
   detalhe no painel à direita, só quando há seleção, substituindo diálogos de leitura
   (4.4/5.4).
4. **Números sem algarismos tabulares.** Valores em cards e linhas não alinham e
   "dançam" ao atualizar. Correção barata e de alto impacto: `tabular-nums` nos
   componentes de valor (3.2).
5. **Estado vazio fraco.** Só uma frase cinza, sem ícone, orientação ou ação, e sem
   distinguir primeira vez de filtro vazio (5.5). É a primeira impressão de quem instala
   a beta sem dados — justamente o cenário do onboarding.
6. **Tela de login sem identidade.** Card puro sobre fundo neutro; aplicar o fundo sutil
   na cor-âncora (4.5).

### Prioridade média — consistência

7. **Larguras de diálogo dispersas** (420–680 px, sete valores). Padronizar nos três
   tamanhos da seção 6.4.
8. **Tamanhos de fonte fora da escala** (`16/18/20/22px` soltos em cinco arquivos).
   Trocar pelos tokens equivalentes.
9. **Espaçamentos de 2 px como string** em vez de `spacingVerticalXXS`; `#FFFFFF` fora
   de logos em superfícies que deveriam usar token.
10. **Larguras máximas de página divergentes** (720 px em Suporte/Saúde, 820 px em
    Configurações, 1164 px no shell) sem regra escrita. A tabela da seção 4.3 resolve.
11. **Elevação sem escala documentada** — o uso é coerente, mas estava implícito. A
    seção 3.4 registra; falta só conferir o card de autenticação (`shadow8`) contra a
    escala.

### Prioridade baixa — evolução pós-beta

12. **Densidade compacta opcional** nas listagens — **backlog** (6.6).
13. **Skeleton** em dashboard/listagens se a carga incomodar; hoje o spinner rotulado
    basta (5.6).
14. **`prefers-reduced-motion`** junto da primeira animação própria (3.6).
15. **Desfazer em toast** para ações reversíveis frequentes (5.8).

### O que já está certo e não deve regredir

- Disciplina de tokens: 541 referências a `tokens.*`, hexadecimais confinados a tema,
  logo e bandeiras.
- Tema claro/escuro/sistema completo, com rampa de marca pensada para contraste AA.
- Shell consistente, navegação com estado ativo e badge, drawer mobile, foco visível.
- Componentes compartilhados reais (`PageHeader`, `SectionCard`, `StatCard`,
  `StatusBadge`, `ConfirmDialog`, `CurrencyInput`) usados pelas features, sem reinvenção
  por tela.
- Estados de erro com recuperação ("Tentar novamente") e refetch sem piscar a tela.
- Formatação de dinheiro/data centralizada.
- Identidade Fluent Cube completa: 9 variantes SVG por aplicativo, banners com paridade
  claro/escuro e tokens de marca registrados em `assets/brand/tokens.json`.

---

## 10. Checklist para uma nova aplicação da suíte

Marca e interface nascem juntas, nesta ordem:

1. [ ] **Definir a identidade da variante:**
   - Slug em inglês (`<app>`, ex.: `tasks`, `notes`, `health`);
   - Sigla única de 2–3 letras para IDs de `<defs>` (verificar que não conflita com
     `bn`, `bf` ou siglas existentes em
     [`assets/brand/tokens.json`](../assets/brand/tokens.json));
   - Nome oficial (`Bianchi <App>`) e subtítulo curto em pt-BR;
   - Cor-âncora (`anchor`) escolhida pela diretriz da seção 2.2 e rampa derivada pela
     seção 2.4.
2. [ ] **Registrar os tokens de marca:** adicionar o bloco `logoRamps["bianchi-<app>"]`
   em [`assets/brand/tokens.json`](../assets/brand/tokens.json) com `anchor`, `spine`,
   `lowerLobe`, `upperLobe`, `overlapSheen` e `foldShadow` (e, se for uma cor nova,
   registrá-la em `palette`).
3. [ ] **Gerar os 9 arquivos SVG** em `assets/brand/bianchi-<app>/` seguindo
   rigorosamente a geometria da seção 2.3 e as variantes da seção 2.5; gerar também o
   par de banners claro/escuro (seção 2.7) se o aplicativo tiver repositório próprio.
4. [ ] **Atualizar documentação e galeria:**
   - Adicionar a nova aplicação em
     [`assets/brand/preview.html`](../assets/brand/preview.html) (lockups light/dark,
     compactos, ícones, favicon e teste de escala `16px → 96px`);
   - Listar os novos arquivos em [`assets/brand/README.md`](../assets/brand/README.md);
   - Registrar a sigla reservada na seção 2.6 deste documento.
5. [ ] **Validar tecnicamente os ativos:**
   - Todos os `.svg` em `assets/brand/` e `assets/banner/` são XML bem-formados;
   - Zero IDs duplicados em todo o diretório `assets/`;
   - `assets/brand/tokens.json` é JSON válido;
   - Inspecionar visualmente contraste, alinhamento tipográfico e nitidez em `16px` e
     `32px` no `preview.html`.
6. [ ] **Criar a rampa `BrandVariants`** a partir da cor-âncora e provar contraste AA do
   controle primário e do texto de marca nos temas claro e escuro (3.1/8.1).
7. [ ] **Subir o shell padrão:** topbar 56 px com lockup compacto, sidebar 232 px,
   drawer abaixo de 900 px, menu de perfil com Claro/Escuro/Sistema (4.1).
8. [ ] **Importar os componentes de `shared/ui`** (6.1) em vez de recriá-los;
   `pageStyles` como base de estilos de página.
9. [ ] **Toda tela nasce** com `PageHeader`, largura máxima da tabela 4.3 **centralizada**
   e os quatro estados desenhados (carregando, vazio, erro, sucesso).
10. [ ] **Listagens** no padrão linha + filtros + paginação, com painel de detalhes só
    quando há seleção nas faixas ampla/ultrawide; **formulários** no padrão 5.3;
    **diálogos** só nos três tamanhos de 6.4.
11. [ ] **Tela de login** com card de 420 px sobre fundo sutil na cor-âncora (4.5).
12. [ ] **Valores numéricos** com `tabular-nums`; dinheiro e data só pelos formatadores
    compartilhados.
13. [ ] **Revisar cada tela** em 1366×768, 1920×1080 e 3440×1440, nos temas claro e
    escuro, e navegando só por teclado.
14. [ ] **Conferir as proibições** da seção 6.7 antes do primeiro merge de interface.
15. [ ] **Prototipagem prévia no Paper** (opcional, recomendada sob demanda) para telas
    novas ou mudanças visuais complexas, conforme `AGENTS.md`.
16. [ ] **Registrar neste documento** qualquer padrão novo que a aplicação introduzir —
    se não está aqui, não é padrão da suíte.

---

## 11. Protocolo para agentes de IA

Este documento é a fonte de verdade de design da suíte. Para agentes de código, ele funciona junto do resumo obrigatório em `AGENTS.md`: o resumo fica sempre visível durante a tarefa, e este documento guarda o detalhe.

### 11.1 Precedência

Em caso de conflito, vale esta ordem:

1. Pedido explícito do Victor na tarefa atual.
2. Este `DESIGN.md`.
3. Padrões existentes em `shared/ui`.
4. Fluent UI v9 e Fluent 2 oficial.
5. Preferência estética do agente, que nunca vence os itens acima.

### 11.2 Verificação automática

O comando `pnpm design:check` executa `scripts/check-design.mjs` e verifica desvios objetivos no front-end:

- cor hexadecimal fora de tema, logo e cor de terceiro reprova a verificação;
- tamanho de fonte literal fora da escala de tokens e largura de diálogo fora dos tamanhos 480, 560 e 680 px geram aviso enquanto as ocorrências legadas da seção 9 não forem corrigidas, e reprovam com `node scripts/check-design.mjs --strict`.

A verificação automática não substitui a revisão visual em 1366×768, 1920×1080 e 3440×1440, nos temas claro e escuro, navegando só por teclado.

### 11.3 Padrão novo

Se uma tarefa exigir padrão que não está neste documento, o agente deve parar, propor a regra com exemplos de certo e errado e aguardar decisão. Exceção temporária precisa ser registrada na issue ou no PR, com prazo ou condição de remoção. Se não está aqui, não é padrão da suíte.
