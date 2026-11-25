# CEO IA - FUTURE TECH

Cópia de desenvolvimento preparada a partir do ZIP enviado. O arquivo original foi preservado. Esta cópia não foi publicada, não guarda credenciais reais e não inicia cobranças: `MP_CHECKOUT_MODE` permanece `disabled` por padrão. O PostgreSQL descartável usado nos testes locais não é uma conexão configurada para a aplicação.

## Executar localmente

Requisitos: Node.js compatível com Next.js 16, pnpm e PostgreSQL 14+ local ou de homologação.

1. Instale as dependências com `pnpm install --frozen-lockfile`.
2. Copie `.env.example` para `.env.local` e configure somente segredos de desenvolvimento. Gere `AUTH_SESSION_SECRET` e `MP_TOKEN_ENCRYPTION_KEY` conforme `docs/implantacao.md`; não use credenciais de produção.
3. Crie um banco PostgreSQL descartável, configure `DATABASE_URL` e `PG_SSL=disable` apenas no ambiente local, então execute `pnpm db:migrate`. A migration inicial cria o schema e a tabela de controle em transação; execuções seguintes reconhecem a versão aplicada.
4. Crie o primeiro usuário com `BOOTSTRAP_ADMIN_USERNAME` e `BOOTSTRAP_ADMIN_PASSWORD` no ambiente e execute `pnpm bootstrap:admin`. Use uma senha temporária de pelo menos 12 caracteres e remova-a do ambiente após o comando.
5. Valide com `pnpm test`, `pnpm typecheck` e `pnpm build`, depois execute `pnpm dev`. Entre em `/login` para abrir o painel; eventos publicados ficam disponíveis em `/evento/<slug>`.

## O que foi verificado localmente

- `pnpm test`, `pnpm typecheck` e o build de produção passam na cópia de desenvolvimento.
- O typecheck, o build de produção e os testes automatizados de domínio passaram nesta cópia.
- A aplicação da migration em PostgreSQL real/descartável e os fluxos externos de Mercado Pago ainda devem ser executados no ambiente de homologação da instalação.
- O checkout permanece recusado por configuração (`MP_CHECKOUT_MODE=disabled`); nenhuma cobrança é iniciada enquanto o Mercado Pago não for configurado posteriormente.

## Logo e lotes por evento

Cada evento pode ter uma logo própria, configurada como URL pública HTTPS ou caminho público local. Ela aparece na vitrine de compra e no ingresso nominal do fluxo demonstrativo. O painel também permite ajustar preço e capacidade, ou criar novos lotes; lotes existentes não são apagados e a capacidade não pode ficar abaixo do volume vendido/reservado. Para um banco já implantado, a alteração de schema é aplicada pela migration `database/migrations/0002_event_branding.sql` ao executar `pnpm db:migrate`. Essa migration não foi executada nesta cópia.

## Pagamentos

Em homologação, configure exclusivamente credenciais sandbox do Mercado Pago e `MP_CHECKOUT_MODE=sandbox`; o app só redireciona para o link de teste. A produção exige `MP_CHECKOUT_MODE=production`, `MP_ALLOW_REAL_PAYMENTS=true`, HTTPS, credenciais e homologação. Nenhum desses valores foi habilitado nesta cópia.

A escolha Pix/cartão filtra os tipos de pagamento disponíveis conforme a API do Mercado Pago. O saldo em conta (`account_money`) pode continuar visível no Checkout Pro conforme as regras do provedor.

## Fluxo do ingresso

Após a aprovação do pagamento pelo webhook, um ingresso nominal é emitido para cada titular e fica disponível em uma página pública segura. O cliente pode abrir o ingresso no celular, imprimir ou salvá-lo como PDF. O QR Code é assinado no servidor e a portaria valida o evento, o status, o titular e o primeiro uso; o documento oficial com foto continua sendo obrigatório.

## Portaria online e offline

A portaria online continua sendo o modo padrão. Depois do corte de vendas, o contratante pode usar **Preparar pacote offline** no console da Portaria e iniciar `pnpm offline:gateway -- --package <arquivo.json>` em um computador da rede local. Dois ou mais tablets conectados ao mesmo gateway validam os ingressos sem internet; os check-ins são exportados pelo gateway e sincronizados depois. Consulte `docs/operacao-portaria-online-offline.md` antes de usar em produção.

## Rotina de expiração

O cron `GET /api/cron/expire-events` exige `Authorization: Bearer <CRON_SECRET>` e também libera reservas de ingressos vencidas, cancela pedidos pendentes correspondentes e encerra eventos cujo prazo final expirou. Execute-o pelo menos uma vez por minuto. A migration `database/migrations/0003_expire_ticket_reservations.sql` deve estar aplicada antes de ativar esse cron.

## Antes de produção

As conexões do banco definitivo e da conta Mercado Pago seguem pendentes para configuração ao final, como combinado. O Mercado Pago continua desativado por padrão (`MP_CHECKOUT_MODE=disabled`) e será configurado somente na instalação. Ainda são necessários: homologar OAuth e webhooks com contas sandbox; validar Pix, cartão, reembolso parcial/integral, chargeback e divergências; configurar URL HTTPS, proxy confiável para `X-Forwarded-For`, job de expiração, monitoramento, backups/recuperação e credenciais no gerenciador de segredos; revisar termos de venda, política de privacidade, retenção e processos LGPD; e fazer testes por perfil e evento. Não aplique migrations em produção sem revisão, backup e plano de rollback. Consulte `docs/implantacao.md`.
