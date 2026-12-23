# Bianchi Brand Assets (`Fluent Cube`)

Ativos vetoriais oficiais em SVG da suíte **Bianchi** e do aplicativo **Bianchi Finance**, construídos sobre uma **única geometria Fluent-based** (um "B" formado por planos suaves com volume e sobreposição translúcida), diferenciados exclusivamente pela paleta de cores de cada produto.

> **Guia completo para criar novas variantes da suíte:** consulte [`docs/DESIGN.md`](../../docs/DESIGN.md) antes de gerar logos para novas aplicações da suíte Bianchi (geometria canônica, fórmula de rampas de cor, convenção de IDs e checklist de validação).

## Paleta oficial (ver [`tokens.json`](./tokens.json))

| Papel | Cor | Hex |
|---|---|---|
| Primária (Bianchi) | Azul Fluent | `#0078D4` |
| Finance (destaque) | Verde Esmeralda | `#16C784` |
| Suporte / Produto | Roxo | `#8A63D2` |
| Ação | Laranja | `#FF8C00` |
| Superfície | Cinza Claro | `#F3F2F1` |
| Texto | Grafite Escuro | `#1B1B1F` |

## Estrutura de arquivos

### Suíte Bianchi (`./bianchi/`)
- `bianchi-mark.svg` — Símbolo puro (fundo transparente, `128×128`)
- `bianchi-app-icon-light.svg` — Ícone de aplicativo sobre base clara (`128×128`)
- `bianchi-app-icon-dark.svg` — Ícone de aplicativo sobre base escura `#1B1B1F` (`128×128`)
- `bianchi-logo-light.svg` — Lockup horizontal completo para fundo claro (`Bianchi` + `Suíte de aplicativos`)
- `bianchi-logo-dark.svg` — Lockup horizontal completo para fundo escuro
- `bianchi-logo-compact-light.svg` — Lockup compacto para cabeçalhos e barras laterais (fundo claro)
- `bianchi-logo-compact-dark.svg` — Lockup compacto para fundo escuro
- `bianchi-mark-mono.svg` — Versão monocromática (`currentColor`)

### Bianchi Finance (`./bianchi-finance/`)
- `bianchi-finance-mark.svg` — Símbolo puro na paleta Finance (fundo transparente, `128×128`)
- `bianchi-finance-app-icon-light.svg` — Ícone de aplicativo sobre base clara (`128×128`)
- `bianchi-finance-app-icon-dark.svg` — Ícone de aplicativo sobre base escura `#1B1B1F` (`128×128`)
- `bianchi-finance-logo-light.svg` — Lockup horizontal completo para fundo claro (`Bianchi` / `Finance` + `Gestão financeira pessoal`)
- `bianchi-finance-logo-dark.svg` — Lockup horizontal completo para fundo escuro
- `bianchi-finance-logo-compact-light.svg` — Lockup compacto em uma linha para fundo claro
- `bianchi-finance-logo-compact-dark.svg` — Lockup compacto em uma linha para fundo escuro
- `bianchi-finance-favicon.svg` — Favicon otimizado (`64×64`)
- `bianchi-finance-mark-mono.svg` — Versão monocromática (`currentColor`)

## Visualização local

Abra [`preview.html`](./preview.html) diretamente no navegador para inspecionar todas as variantes lado a lado em fundos claros, neutros e escuros, além do teste de escala (`16px` a `96px`).
