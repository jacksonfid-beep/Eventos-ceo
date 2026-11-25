# Controle de acessos e organizações

## Organização

Cada organização possui um único titular: pessoa física identificada por CPF ou pessoa jurídica identificada por CNPJ. O documento é normalizado sem pontuação e é único dentro da plataforma. Eventos adicionais do mesmo contratante são cadastrados na mesma organização; um CPF e um CNPJ diferentes formam organizações separadas.

## Tipos de login

O acesso fixo usa o CPF/CNPJ da organização como login principal e pode alternar entre os eventos da própria organização. O acesso temporário recebe um identificador próprio, fica restrito ao evento escolhido e é desativado por expiração, encerramento do evento ou revogação administrativa. Portaria e caixa devem usar acessos temporários por padrão.

Toda senha inicial é aleatória, armazenada apenas como hash scrypt e marcada para troca obrigatória no primeiro acesso. O administrador não visualiza a senha antiga nem recupera senha em claro.

## Permissões

As permissões são armazenadas por usuário e verificadas no backend: vendas, repasse do contratante, valor da plataforma, compradores, check-ins, portaria, bar, exportação e gestão de usuários. Esconder um menu não concede segurança; toda rota deve negar a requisição sem a permissão e sem o escopo de organização/evento.

O valor da plataforma não é concedido a usuários de contratante. O Super Admin permanece responsável por configurações globais, credenciais do Mercado Pago e relatórios completos.

## Auditoria

A tabela `security_audit_log` registra troca de senha, criação e alteração de acessos, organização, evento, usuário executor, ação, alvo, metadados não sensíveis e hash do IP. Senhas, tokens OAuth, CPFs de compradores e credenciais não entram nos metadados.

## Migrations

Depois de aplicar as migrations anteriores, aplicar também `0005_contractor_person_type.sql`, `0006_organization_access_permissions.sql` e `0007_security_audit_log.sql`. Execute-as com `pnpm migrate` usando `DATABASE_URL` seguro e a confirmação de produção exigida pelo script.
