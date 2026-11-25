# Auditoria de regressão — alterações de layout

**Data:** 19/11/2026  
**Escopo solicitado:** verificar se o redesign visual removeu ou alterou ferramentas, implementações, integrações ou habilidades do sistema.

## Resultado executivo

A comparação foi feita entre o commit `5bc0bde` — que já continha as funcionalidades de acesso organizacional, permissões e auditoria — e o estado atual `647d67b`.

**Resultado:** não foram encontrados arquivos removidos ou alterados nas camadas funcionais principais. As mudanças posteriores ficaram concentradas em telas, textos de marca, estilos e na rota demonstrativa de visualização.

## Camadas funcionais comparadas

| Camada | Arquivos na base | Arquivos atuais | Resultado |
|---|---:|---:|---|
| `app/api` | 22 | 22 | Sem alteração |
| `database` | 8 | 8 | Sem alteração |
| `lib` | 16 | 16 | Sem alteração |
| `tests` | 1 | 1 | Sem alteração |
| `scripts` | 3 | 3 | Sem alteração |

Também não houve alteração posterior ao redesign em `package.json`, `pnpm-lock.yaml`, `next.config.mjs` ou `tsconfig.json`.

## Funcionalidades preservadas

As seguintes áreas permaneceram no código atual:

- autenticação, logout, sessão e troca de senha;
- organizações PF/PJ;
- login por CPF/CNPJ e escopo organizacional;
- acessos fixos e temporários;
- permissões por usuário;
- expiração de acesso temporário;
- auditoria de segurança;
- criação e gerenciamento de eventos;
- lotes e estoque de ingressos;
- reserva e expiração de reservas;
- checkout preparado para Mercado Pago;
- webhook de confirmação de pagamento;
- token privado de consulta do pedido;
- emissão de ingresso nominal;
- QR Code assinado por HMAC;
- página pública do ingresso;
- impressão e compartilhamento do ingresso;
- portaria online;
- validação nominal e antifraude na portaria;
- preparação de pacote offline;
- validação de pacote offline;
- gateway local para tablets;
- rejeição de ingresso já utilizado offline;
- sincronização posterior dos check-ins;
- bar e caixa;
- resumo financeiro;
- relatórios e finalização;
- dados separados por organização e evento.

## Mudanças encontradas após a base

As alterações posteriores ficaram nestes grupos:

1. **Marca e textos das telas:** login, cabeçalho administrativo, console operacional, relatório visual e módulos de demonstração.
2. **Prévia visual:** landing, rota `/demo` e rota `/visualizacao` para navegação demonstrativa.
3. **Layout:** composição do painel interno, cores, espaçamentos, menu, indicadores e gráficos demonstrativos.
4. **Documentação:** README e documentos de implantação/referência.

Não foi encontrada alteração posterior em `app/api`, `database`, `lib`, `tests` ou `scripts`.

## Inventário de rotas

O sistema atual mantém 30 arquivos de páginas e rotas dentro de `app`, incluindo:

- APIs de autenticação;
- APIs administrativas;
- checkout e webhook do Mercado Pago;
- pedidos públicos;
- cron de expiração;
- landing e login;
- evento público;
- ingresso e confirmação;
- painel administrativo;
- portaria online e offline;
- demonstração pública;
- visualização interna.

Não foi detectada remoção de rota API, migration, biblioteca, teste ou script na comparação.

## Verificações executadas

### Testes automatizados

```text
Test Files  1 passed (1)
Tests       12 passed (12)
```

Os testes cobrem validações de documentos, permissões, horários, métodos de pagamento, proteção de origem, token privado do comprador, assinatura do QR Code e integridade do pacote offline.

### TypeScript

```text
pnpm typecheck
$ tsc --noEmit
```

Resultado: sem erros de TypeScript.

### Build de produção

```text
pnpm build
```

Resultado: build concluído, com as rotas públicas, administrativas e APIs compiladas.

### Integridade do diff

```text
git diff --check
```

Resultado: sem problemas de whitespace ou formatação no diff.

## Observação importante

A auditoria comprova que as alterações de layout não retiraram ferramentas nem mudaram as camadas funcionais do sistema. A rota `/visualizacao` é uma demonstração visual independente; ela não substitui o painel administrativo real nem altera as APIs ou o banco.

O site público e a rota de demonstração receberam mudanças de apresentação em commits anteriores, mas não fazem parte do núcleo funcional de venda, pagamento, emissão ou validação. O foco de trabalho daqui em diante deve ficar somente no painel interno, conforme solicitado.
