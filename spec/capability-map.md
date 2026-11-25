# Capability Map: acesso organizacional e permissões por evento

| Módulo | Responsabilidade | Depende de |
|---|---|---|
| identity | Organização PF/PJ, login por documento, senha temporária e troca obrigatória | — |
| access-scope | Escopo organização/evento, acessos fixos/temporários e expiração | identity |
| permissions | Permissões granulares por usuário e autorização server-side | identity, access-scope |
| contractor-dashboard | Seleção de múltiplos eventos e indicadores filtrados | identity, access-scope, permissions |
| audit-security | Auditoria de ações e testes de isolamento | identity, access-scope, permissions |

Build order: identity → access-scope → permissions → contractor-dashboard → audit-security.
