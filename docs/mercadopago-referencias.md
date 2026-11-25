# Referências Mercado Pago usadas nesta cópia

A implementação foi preparada com base nas referências oficiais abaixo. A consulta desta documentação não conectou a conta do Mercado Pago nem criou pagamentos.

- [Métodos de pagamento no Checkout Pro](https://www.mercadopago.com.br/developers/en/docs/checkout-pro-preferences/additional-settings/payment-methods): `payment_methods.excluded_payment_types` restringe tipos de pagamento; saldo em conta (`account_money`) não pode ser excluído do Checkout Pro.
- [Consultar métodos de pagamento disponíveis](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-api/payment-methods/get): a API retorna os métodos/tipos disponíveis para a conta do vendedor. O checkout consulta essa lista antes de aplicar Pix (`bank_transfer`) ou cartão (`credit_card`).
- [Criar preferência de pagamento](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/create-payment-preference): o Checkout Pro usa `marketplace_fee` na preferência para a taxa da plataforma; não usa `application_fee` nesse endpoint.
- [Obter pagamento por ID](https://www.mercadopago.com.uy/developers/pt/reference/online-payments/checkout-api-payments/get-payment/get): a resposta do pagamento inclui `status`, `status_detail`, `transaction_amount` e `transaction_amount_refunded`.
- [Reembolsar order no Checkout Pro](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro/refund-order/post): existem reembolsos totais e parciais. A cópia só libera estoque quando identifica reembolso integral confirmado e o ingresso ainda não foi usado; casos parciais/ambíguos são sinalizados para revisão.

Essas referências orientam o código, mas não substituem a homologação com credenciais sandbox da conta que será usada pelo organizador.
