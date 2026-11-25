# Correções aplicadas (24/11/2026)

## Segurança
- Sessão revogável: coluna `event_users.session_version` (migration 0009). Logout e troca de senha invalidam cookies antigos. O logout encerra o usuário em todos os aparelhos.
- Login: limite por usuário+IP (8 erros) e por IP (30), sem bloqueio só por usuário. Verifica origem.
- Checkout: limite por CPF+IP e por IP (migration 0008).
- `lib/client-ip.ts`: IP lido do X-Forwarded-For a partir da direita (`TRUSTED_PROXY_HOPS`, padrão 1).
- Troca de senha exige a senha atual (a tela `PasswordChangeGate` já pede a senha temporária).
- Chaves derivadas por finalidade (`lib/derived-keys.ts`) e CSP em Report-Only (`next.config.mjs`).

## Testes
- `pnpm test`: testes unitários; os de integração são ignorados sem banco.
- `pnpm test:db:up` → `pnpm test:integration` → `pnpm test:db:down`: sobe um Postgres descartável (Docker), aplica as migrations e roda tudo (webhook e portaria incluídos).

## Antes de publicar
1. Aplicar as migrations 0008 e 0009 em homologação: `pnpm db:migrate`.
2. Definir `AUTH_SESSION_SECRET` (32+ bytes) e `TRUSTED_PROXY_HOPS` no servidor.
3. Quem já está logado precisa entrar de novo (cookie antigo não tem versão).
4. Depois de validar no navegador, trocar o CSP de Report-Only para ativo.
