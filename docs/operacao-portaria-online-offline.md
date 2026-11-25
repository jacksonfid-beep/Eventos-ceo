# Operação de portaria online e offline

O sistema mantém as duas modalidades. A operação online é o padrão: cada validação consulta a API e grava o check-in diretamente no banco principal. A operação offline é preparada por evento depois do encerramento das vendas e usa um gateway local compartilhado pelos tablets.

## Preparar o modo offline

No console da Portaria, depois do corte de vendas, use **Preparar pacote offline**. A API só gera o arquivo quando o evento possui `sales_cutoff_at` no passado. O arquivo contém os ingressos válidos, os titulares, CPFs mascarados, lotes, dados do evento, validade e uma assinatura do pacote.

Copie o arquivo para o computador que ficará na rede local da portaria. Configure no computador o mesmo `OFFLINE_PACKAGE_SECRET` usado no servidor e execute:

```bash
pnpm offline:gateway -- --package portaria-offline-<event-id>.json --port 8787
```

Os tablets devem entrar na mesma rede Wi-Fi do computador. No navegador de cada tablet, abra `http://IP-DO-COMPUTADOR:8787`. As validações feitas nos dois tablets serão serializadas pelo gateway e gravadas no mesmo arquivo local de check-ins. Assim, um ingresso usado no primeiro tablet aparece como usado no segundo.

## Retorno à internet

O gateway disponibiliza `GET /api/checkins`, que exporta os registros locais. Quando a internet retornar, um operador autorizado deve enviar esse conteúdo para `POST /api/admin/events/<eventId>/gate/offline-sync` no sistema online. A sincronização é idempotente: ingressos já registrados aparecem como conflito e não são duplicados.

## Regras de segurança

O pacote é vinculado a um evento e tem assinatura HMAC. O gateway recusa pacote alterado. Os QR Codes dos ingressos também são assinados e o check-in local recusa um ingresso que não esteja no pacote. O estado de uso fica no gateway local; por isso os tablets devem permanecer na mesma rede durante a entrada.

O modo online continua disponível a qualquer momento. Não se deve operar o mesmo evento simultaneamente em modo online e offline sem um procedimento de reconciliação, pois um check-in online e outro local podem ocorrer ao mesmo tempo. A recomendação é escolher uma modalidade para a janela de operação e registrar essa escolha no relatório do evento.

O gateway é uma primeira versão operacional para ambiente controlado. Em produção, o computador local deve ter conta de sistema dedicada, firewall permitindo somente a rede local, backup do arquivo de check-ins e horário sincronizado. A câmera pode ser adicionada ao front-end do gateway em uma próxima etapa; o campo de código já aceita a saída de leitores USB/Bluetooth e entrada manual.
