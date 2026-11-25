# Implantação e homologação — CEO IA - FUTURE TECH

Esta versão prepara o painel administrativo, as rotas PostgreSQL e a integração de pagamento para implantação. Nenhum banco, token ou cobrança foi conectado durante a implementação. Não use dados reais antes de revisar segurança, privacidade, termos do provedor e rotinas operacionais.

## Configuração de servidor

Configure variáveis apenas no gerenciador de segredos do ambiente de implantação; não as comite nem coloque em variáveis `NEXT_PUBLIC_*`:

- `DATABASE_URL`: conexão PostgreSQL 14+ com TLS em produção.
- `AUTH_SESSION_SECRET`: chave aleatória com pelo menos 32 bytes; use `openssl rand -base64 48`.
- `MP_TOKEN_ENCRYPTION_KEY`: chave AES-256 em base64 com exatamente 32 bytes; use `openssl rand -base64 32` e mantenha cópia protegida para rotação/recuperação.
- `APP_BASE_URL`: URL pública HTTPS do app, usada em retornos e notificações.
- `CRON_SECRET`: segredo aleatório para o job de expiração.
- `MP_WEBHOOK_SECRET`: assinatura configurada para notificações do Mercado Pago, quando a conta estiver homologada.
- `MP_CLIENT_ID`: Client ID da aplicação Mercado Pago. Pode também ser salvo pelo Super Admin junto com o Access Token cifrado.
- `MP_CHECKOUT_MODE`: `disabled` por padrão; use `sandbox` somente com credenciais de teste. `production` exige HTTPS e autorização explícita adicional.
- `MP_ALLOW_REAL_PAYMENTS`: deve ser exatamente `true` junto com `MP_CHECKOUT_MODE=production`; mantenha ausente ou `false` fora de uma ativação autorizada.
- `MP_PLATFORM_ACCESS_TOKEN`: opcional para tarefas administrativas do marketplace; não é retornado ao navegador.
- `PG_SSL`: somente use `disable` em desenvolvimento local; produção exige validação TLS.

O login limita oito falhas por usuário normalizado e por IP em uma janela de 15 minutos, bloqueando novas tentativas por 15 minutos; registra apenas HMACs derivados de `AUTH_SESSION_SECRET`. Em produção, configure o proxy reverso para substituir `X-Forwarded-For` com o IP real do cliente, nunca para confiar cegamente no valor enviado pelo navegador.

O cadastro aceita CNPJ numérico e alfanumérico de 14 caracteres e valida os dígitos verificadores conforme a [documentação técnica da Receita Federal](https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/publicacoes/documentos-tecnicos/cnpj). O novo formato começou a ser emitido em julho de 2026; revise também os sistemas externos que receberão esse identificador.

As contas do contratante usam tokens OAuth próprios armazenados cifrados por evento (`mp_contractor_tokens`). O segredo de cifragem deve ser persistente e protegido por KMS/secret manager em produção. Perder/rotacionar a chave sem recriptografar os envelopes impede a leitura dos tokens existentes.

## Banco e primeiro acesso

1. A cópia inclui as migrations `database/migrations/0001_initial.sql`, `0002_event_branding.sql`, `0003_expire_ticket_reservations.sql` e `0004_order_customer_access.sql`, além do runner `pnpm db:migrate`, que aplica cada versão uma vez, em transação e sob advisory lock. Revise o SQL e teste primeiro em PostgreSQL descartável; `database/schema.sql` permanece como referência do schema inicial. Isso não substitui backup/rollback.
2. Configure `DATABASE_URL` para esse banco descartável e `PG_SSL=disable` apenas localmente; TLS é obrigatório em produção. Rode `pnpm db:migrate` e confirme a migration registrada em `schema_migrations` antes de prosseguir.
3. Defina temporariamente `BOOTSTRAP_ADMIN_USERNAME`, `BOOTSTRAP_ADMIN_PASSWORD` (mínimo 12 caracteres) e opcionalmente `BOOTSTRAP_ADMIN_EMAIL`, então execute `pnpm bootstrap:admin`. Remova a senha do ambiente após o comando. O script aborta se já houver Super Admin.
4. Configure `AUTH_SESSION_SECRET`, `MP_TOKEN_ENCRYPTION_KEY`, `APP_BASE_URL` e `CRON_SECRET`; depois rode `pnpm test`, `pnpm typecheck` e `pnpm build`. Nenhum banco externo, hospedagem ou publicação foi conectado nesta cópia.
5. Faça login em `/login`. O Super Admin cria cada evento e os usuários `CONTRATANTE`/`PORTARIA_BAR` no painel. A configuração de banco de homologação e a conexão Mercado Pago devem ficar para a etapa final, depois dos testes locais.

## Corte e expiração

`datetime-local` é validado estritamente como horário civil `America/Sao_Paulo` e convertido para `TIMESTAMPTZ` antes de persistir. O checkout verifica o corte no servidor e a função transacional de reserva repete a verificação sob lock. No instante exato do corte as vendas continuam abertas; são recusadas quando o relógio passa do limite. O corte não encerra Portaria nem Bar.

A expiração de eventos e de reservas é aplicada sob demanda nas sessões e APIs e deve também ser chamada por um job externo, pelo menos a cada minuto: `GET /api/cron/expire-events` com `Authorization: Bearer <CRON_SECRET>`. A rotina libera até 1.000 reservas vencidas por execução, marca-as como `expired`, cancela pedidos pendentes e encerra eventos cujo `expires_at` passou. Configure o scheduler do provedor após validar URL, segredo, logs e alertas. Não exponha o segredo no navegador.

## Ingresso nominal e antifraude

Depois que o webhook confirmar `approved`, o sistema cria um ingresso por titular em `tickets`. O comprador recebe um link privado de acompanhamento do pedido; enquanto o pagamento estiver pendente, nenhum ingresso é liberado. Após a aprovação, cada ingresso fica disponível em `/ingresso/<código>`, com nome do titular, CPF mascarado, lote, evento, QR Code, impressão e salvamento como PDF.

O QR Code contém uma URL com o código aleatório do ingresso e uma assinatura HMAC vinculada ao evento. A portaria aceita o QR Code assinado ou o código digitado e rejeita conteúdo alterado. O banco registra o primeiro check-in sob lock; uma cópia do mesmo ingresso pode ser apresentada, mas somente a primeira validação libera a entrada. Isso reduz falsificação e duplicidade, mas não torna possível impedir que uma pessoa compartilhe uma cópia antes do evento — por isso o documento oficial com foto e a conferência nominal continuam obrigatórios.

## Mercado Pago e split

O Checkout Pro usa o Access Token OAuth do contratante conectado e envia `marketplace_fee`, calculado no servidor com o percentual do evento. A documentação oficial distingue `marketplace_fee` para `/checkout/preferences` (Checkout Pro) de `application_fee` para pagamentos em `/v1/payments` (Checkout Transparente): [integração de marketplace do Mercado Pago](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/how-tos/integrate-marketplace). O percentual é aplicado no servidor. A escolha Pix/cartão consulta os tipos ativos em `/v1/payment_methods` e exclui as categorias incompatíveis usando `payment_methods.excluded_payment_types`; a API do Mercado Pago não permite excluir `account_money` (saldo em conta), que pode continuar aparecendo no Checkout Pro. Consulte a [documentação oficial sobre métodos de pagamento](https://www.mercadopago.com.br/developers/en/docs/checkout-pro-preferences/additional-settings/payment-methods) e a [referência dos tipos](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-api/payment-methods/get).

`MP_CHECKOUT_MODE` fica desativado se ausente. Em `sandbox`, a rota só retorna `sandbox_init_point`; não cai silenciosamente no link de produção. Para produção, além de `MP_CHECKOUT_MODE=production`, `MP_ALLOW_REAL_PAYMENTS` deve ser exatamente `true` e a URL deve usar HTTPS. Esses sinalizadores não foram definidos nesta cópia.

Antes de produção: configure conta e OAuth do vendedor em sandbox; confira moeda, valor, taxa, titular, retorno e notificações; valide assinatura do webhook e reenvio; use pedidos de teste; confira estorno/cancelamento e reconciliação; só então troque para credenciais de produção. O webhook reconsulta o pagamento com o token do vendedor, confere referência, valor e moeda e processa com idempotência por pagamento e estado, sem descartar a transição de pendente para aprovado. Pagamento aprovado sem reserva válida, após fechamento ou associado a pedido incompatível fica sinalizado para reconciliação manual. Reembolso integral confirmado revoga ingressos não utilizados e libera estoque; reembolso parcial, chargeback com check-in ou divergência exige revisão financeira. Não use token de produção em homologação.

Os casos ficam em `webhook_deliveries.status='needs_review'` e aparecem na aba **Reconciliação** do Super Admin. Depois de verificar o caso no Mercado Pago e executar os passos financeiros/operacionais cabíveis, o Super Admin pode marcá-lo como revisado; isso apenas registra usuário e horário e arquiva o alerta, sem reembolsar, alterar estoque, pedido ou ingresso. A interface apresenta até 100 casos pendentes mais recentes.

O checkout grava a hora do aceite operacional do comprador em `checkout_buyers.privacy_notice_accepted_at`, separada de `marketing_consent`; o aceite necessário à emissão do ingresso não dá permissão para publicidade. Antes de abrir vendas, o organizador ainda precisa fornecer/revisar política de privacidade, termos de venda, canais de contato, retenção e processos LGPD.

## Caixa e relatórios

O Caixa de Fichas registra Pix, cartão ou dinheiro informados pela equipe, calcula troco, emite um voucher único por bebida e oferece impressão do navegador em layout de 80 mm. Esta rota não captura pagamentos de cartão nem gera QR Pix do bar; integre um adquirente/PSP e concilie os pagamentos antes de apresentar o caixa como liquidação automática.

A geração final exporta CSV Financeiro, Portaria e Bar; encerra o evento e desativa todos os logins vinculados, incluindo `CONTRATANTE` e `PORTARIA_BAR`. O histórico permanece no banco sob escopo Super Admin. Teste exports, mascaramento de CPF, auditoria, retenção LGPD e recuperação de backup numa base descartável.

## Limites conhecidos desta entrega

O painel de Visão Geral e o CRM global consultam as tabelas reais de eventos, pedidos, ingressos, check-ins e participantes; não carregam dados de demonstração do navegador. O contratante recebe somente o resumo e as ferramentas do evento vinculado, pode gerar acessos `PORTARIA_BAR` limitados ao mesmo evento, consultar/imprimir a lista nominal em ordem alfabética e alterar titularidade antes do início. A API não entrega ao contratante comissão percentual nem configuração/credenciais do Mercado Pago; o CRM global e a configuração da plataforma são exclusivos do Super Admin. O caixa do bar aparece apenas quando habilitado no evento.

Os testes, o build TypeScript e o build de produção devem ser executados antes da implantação. Nenhum PostgreSQL real, segredo, credencial Mercado Pago, conta externa ou pagamento foi conectado/testado nesta entrega. Antes de produção, aplique as migrations revisadas em uma base descartável e valide consultas, expiração de reservas, autorização por perfil/evento, encerramento, impressão e transferência nominal. O webhook depende de validar assinatura e notificações em homologação; o checkout só funciona após configurar banco, `APP_BASE_URL`, `MP_CLIENT_ID`, token OAuth do contratante e webhook. A integração permanece pronta para configuração posterior, mas os pagamentos ficam desligados enquanto `MP_CHECKOUT_MODE=disabled`.
