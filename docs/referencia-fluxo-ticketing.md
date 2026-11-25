# Referência de fluxo de ticketing

A experiência foi orientada por padrões públicos observados em plataformas brasileiras de venda de ingressos. A implementação do projeto é própria e não copia código, marca, textos proprietários ou telas dessas empresas.

## Padrões incorporados

- Compra pública sem exigir uma conta complexa antes do pagamento.
- Página do evento com categoria, data, local, lotes e formas de pagamento.
- Pedido com identificador e acompanhamento do status da confirmação.
- E-ticket disponível depois da aprovação, com opção de imprimir ou usar no celular.
- QR Code para validação na entrada.
- Documento oficial com foto para conferência do titular.
- Primeiro uso válido; cópias posteriores são rejeitadas.
- Área de suporte, política de privacidade e regras de cancelamento como partes do produto.
- Limites de compra e regras de cada lote configuráveis pelo organizador.

## Decisões do CEO IA - FUTURE TECH

O sistema não libera o ingresso enquanto o pagamento estiver pendente. Depois do webhook aprovado, cria um ingresso por titular, vinculado ao CPF, lote e pedido. O link de acompanhamento usa um token privado armazenado somente como hash no banco.

O ingresso público tem layout próprio e aceita logo do evento. O QR Code aponta para o ingresso e leva uma assinatura HMAC vinculada ao evento. A portaria valida o código, a assinatura quando presente, o status e o primeiro check-in dentro de uma transação com lock.

O sistema não promete impedir uma cópia idêntica antes da apresentação. A proteção real é composta por código aleatório, assinatura contra alteração, ingresso nominal, documento com foto e bloqueio do primeiro uso. Qualquer política de transferência ou reembolso deve alterar o estado do ingresso no servidor.

## Fontes públicas consultadas

- [Blueticket — Dúvidas sobre compras](https://blueticket.movidesk.com/kb/article/325567): descreve escolha do evento, lotes, pagamento, envio das informações por e-mail e suporte ao comprador.
- [Ingresso Nacional — Dúvidas frequentes](https://www.ingressonacional.com.br/duvidas-frequentes): descreve número do pedido, status de pagamento, e-ticket, impressão/PDF, conferência na entrada, documento com foto e rejeição de cópias após o primeiro acesso.
- [Ingresso Nacional — página inicial](https://www.ingressonacional.com.br/): mostra uma vitrine pública por categorias e eventos, além de links para pedidos, suporte, privacidade e termos.
