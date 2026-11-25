# Spec: Acesso organizacional e permissões por evento — V1

## Objetivo
Permitir que uma organização identificada por um único CPF ou CNPJ tenha um login principal fixo e acesse vários eventos com a mesma credencial, sem misturar organizações. Permitir acessos temporários por evento, expiração automática, múltiplos logins e permissões granulares aplicadas no servidor.

## Premissas
- Aplicação web Next.js com sessões em cookie HttpOnly.
- PostgreSQL como fonte de verdade; migrations versionadas.
- CPF/CNPJ é identificador de login, normalizado sem pontuação.
- Contratante PF e PJ seguem o mesmo modelo de autorização.

## Requisitos
- Organização possui `PF/PJ`, documento único e índice único por tipo/documento.
- Login principal da organização usa CPF/CNPJ normalizado; senha inicial aleatória, hash scrypt, troca obrigatória no primeiro acesso.
- Usuário fixo pode acessar todos os eventos da organização permitidos pelas suas permissões.
- Usuário temporário tem evento(s) explicitamente autorizado(s), validade e expira/desativa no encerramento.
- Acesso de portaria permanece restrito ao evento.
- Permissões granulares são persistidas e verificadas em toda rota sensível; UI não é mecanismo de segurança.
- Contratante vê somente dados permitidos do próprio evento/organização; dados financeiros da plataforma ficam separados.
- Eventos só podem pertencer à organização do mesmo CPF/CNPJ; troca de titularidade não altera histórico.
- Auditoria registra login, falhas relevantes, criação/revogação de usuários, alterações de permissões e exportações.

## Comandos
- `pnpm test`
- `pnpm typecheck`
- `pnpm build`
- `git diff --check`

## Estrutura
- `database/migrations/`: schema incremental.
- `lib/session.ts`, `lib/authorization.ts`: identidade e autorização server-side.
- `app/api/admin/`: APIs protegidas.
- `components/admin/`: painéis por papel.
- `tests/`: regras unitárias e regressões.
- `docs/`: operação e implantação.

## Estilo
Rotas validam sessão, escopo e permissão antes de consultar dados. Falhas retornam `401/403` sem revelar existência de recursos. Documentos são normalizados antes de persistir. Segredos nunca são enviados ao navegador.

## Estratégia de testes
- Unitários: normalização PF/PJ, permissões, validade, expiração, escopo e troca de senha.
- Estáticos: todas as rotas sensíveis usam autorização server-side.
- Build/typecheck: obrigatórios antes do commit.
- Integração PostgreSQL: executar migrations em banco de homologação antes de produção.

## Limites
- Sempre: negar por padrão, validar no servidor, usar escopo de organização/evento, auditar alterações sensíveis.
- Pedir antes: mudanças de credenciais reais do Mercado Pago, deploy de produção e migração destrutiva.
- Nunca: armazenar senha em claro, usar CPF/CNPJ como senha, confiar em `eventId` enviado pelo cliente, expor dados de outra organização.

## Critérios de sucesso
- Um contratante PF/PJ acessa múltiplos eventos da mesma organização com um login.
- Um contratante não acessa evento de outra organização mesmo conhecendo o UUID.
- Login temporário expira por validade e ao encerrar o evento.
- Portaria não acessa resumo financeiro sem permissão.
- Permissões removidas bloqueiam a API, não apenas a UI.
- CPF/CNPJ duplicado não cria duas organizações do mesmo tipo.
- Testes, typecheck e build passam.

## Fora de escopo desta fatia
- Onboarding bancário completo e split real do provedor: depende de credenciais/contrato do Mercado Pago; a configuração financeira existente permanece preparada e será integrada em etapa própria.
- Recuperação por e-mail: pode ser adicionada após configurar serviço de e-mail transacional.

## Questões resolvidas
- Contratante PF e PJ: ambos suportados.
- Login organizacional: documento normalizado.
- Fixo/temporário: selecionável por usuário.
- Permissões: individuais e verificadas no backend.
