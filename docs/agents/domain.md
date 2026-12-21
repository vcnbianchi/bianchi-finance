# Domain Docs

Como os agentes e skills de engenharia devem consultar a documentação de domínio e arquitetura deste repositório.

## Leia antes de explorar o código

- **`GLOSSARY.md`** na raiz do repositório (vocabulário oficial de domínio).
- **`docs/adr/`**: registros de decisões arquiteturais (*Architecture Decision Records*) relevantes para a área da tarefa.

Se algum desses arquivos ou diretórios ainda não existir, **prossiga silenciosamente**. Não sinalize a ausência como erro nem crie arquivos vazios antecipadamente; eles serão criados sob demanda quando os primeiros conceitos de domínio e decisões arquiteturais forem aprovados (por exemplo, com a skill `domain-modeling`).

## Estrutura esperada (single-context)

```text
/
├── AGENTS.md
├── GLOSSARY.md          (criado sob demanda)
├── docs/
│   ├── STATUS.md
│   ├── adr/             (criado sob demanda)
│   │   └── 0001-<decision-slug>.md
│   └── agents/
└── tasks/
```

## Use o vocabulário do glossário

Quando `GLOSSARY.md` existir, use os termos exatos definidos nele em títulos de tarefas, especificações, código e testes. Se surgir um conceito novo ou ambíguo, registre como decisão pendente para validação humana.

## Sinalize conflitos com ADRs

Se uma proposta contradisser uma ADR existente, aponte o conflito explicitamente antes de agir:

> _Contradiz ADR-XXXX (<título>), mas vale reabrir porque..._
