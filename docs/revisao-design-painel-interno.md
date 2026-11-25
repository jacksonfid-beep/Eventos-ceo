# Revisão detalhada do design do painel interno

**Escopo:** somente aparência e experiência visual do painel interno. Nenhuma API, regra de negócio, banco, integração ou permissão deve ser alterada.

## 1. Diagnóstico principal

Existem atualmente duas experiências diferentes:

- **Painel real:** `app/admin` renderiza `PlatformDashboard` para `SUPER_ADMIN` e `ScopedEventConsole` para usuários de evento/organização.
- **Maquete:** `/visualizacao` é uma tela demonstrativa independente, com dados fictícios e navegação visual própria.

O principal problema não é apenas a cor. O painel real e a maquete não compartilham a mesma arquitetura visual. Isso faz a experiência parecer inconsistente e dificulta avaliar o produto real.

## 2. Painel real — problemas encontrados

### 2.1 Aparência escura e genérica

`PlatformDashboard` usa fundo `slate-950`, navegação escura, bordas escuras, texto cinza e acento âmbar. Esse conjunto produz uma aparência de console técnico genérico e não se aproxima da referência enviada, que usa fundo claro, azul-marinho, cartões brancos, indicadores, gráficos e uma hierarquia comercial.

### 2.2 Hierarquia insuficiente

O painel real começa com uma barra superior e abas horizontais. Falta uma estrutura de navegação lateral persistente com agrupamento claro das áreas: dashboard, vendas, ingressos, clientes, eventos, relatórios, financeiro, configurações e ajuda.

### 2.3 Falta de panorama executivo

A referência começa com saudação, período selecionado, notificações e quatro indicadores grandes. O painel real não apresenta esse panorama visual. A `VisaoGeral` existente deve ser reorganizada visualmente sem alterar suas consultas nem seus dados.

### 2.4 Módulos parecem telas independentes

CRM, configuração, operação e reconciliação são trocados por abas, mas não há uma moldura comum de produto. O usuário não recebe contexto visual persistente de organização, evento, período ou perfil.

## 3. Maquete `/visualizacao` — problemas encontrados

### 3.1 Ela não é o painel real

A maquete possui dados fictícios e componentes próprios. Alterá-la não altera o painel acessado por `/admin`. Ela deve servir, no máximo, como referência visual temporária.

### 3.2 Ainda há repetição de cartões

Mesmo após a limpeza visual, a maquete continua usando muitos blocos semelhantes: indicadores, evolução, evento, vendas recentes e portaria. O resultado ainda se aproxima de um template de dashboard, em vez de uma composição autoral baseada na operação de eventos.

### 3.3 Elementos decorativos sem origem no produto

O evento em destaque usa um bloco abstrato com formas geométricas e números fictícios. Para o produto real, o destaque deve usar a imagem/capa do evento cadastrada ou uma área editorial neutra quando não houver imagem.

### 3.4 Conteúdo fictício precisa ficar isolado

Nomes como Jackson, Show Nacional, Festival de Verão e métricas fixas são aceitáveis em uma maquete, mas não devem ser confundidos com dados reais. A visualização deve estar claramente marcada como demonstração ou ser alimentada pelos mesmos dados do painel real.

### 3.5 Identidade visual repetida de forma excessiva

O nome completo `CEO IA - FUTURE TECH` aparece no cabeçalho, no menu e em um bloco promocional. O nome oficial deve aparecer no local de marca; o restante da interface deve usar nomes de módulos e informações operacionais.

## 4. Comparação com o modelo de referência

| Referência enviada | Situação atual | Direção necessária |
|---|---|---|
| Menu lateral fixo | Painel real usa abas horizontais | Adotar menu lateral no painel real |
| Fundo claro azulado | Painel real escuro; maquete off-white | Usar fundo claro neutro com azul de ação |
| Saudação e contexto | Ausentes no painel real | Adicionar cabeçalho de contexto sem mudar dados |
| Seletor de período | Ausente no painel real | Criar componente visual conectado ao filtro existente ou somente visual inicialmente |
| Quatro indicadores | Não há composição equivalente garantida | Reorganizar `VisaoGeral` em indicadores reais |
| Gráfico de evolução | Não há composição equivalente no shell | Exibir o componente/resultado existente com nova apresentação |
| Evento em destaque | Não há destaque visual integrado | Usar evento real e imagem configurada |
| Vendas recentes | Não há bloco equivalente no shell | Criar apresentação a partir de pedidos existentes |
| Portaria | Existe funcionalmente | Apresentar check-ins como módulo de operação |
| Visual limpo | Painel real é console escuro | Remover estética de console |

## 5. Direção estética recomendada

**Direção:** corporativo moderno para gestão de eventos, com influência editorial e operacional.

- Fundo base: azul muito claro ou cinza quente quase branco.
- Superfícies: branco, com borda fina e pouca ou nenhuma sombra.
- Cor de ação: azul sólido, usado para navegação ativa e ações primárias.
- Texto: azul-marinho/preto para títulos e cinza quente para apoio.
- Estados: verde para confirmação, laranja para atenção e vermelho somente para erro.
- Tipografia: sans-serif legível para dados; uma variação editorial apenas em títulos de destaque, sem exagero.
- Raio: moderado, sem transformar todo elemento em pílula.
- Ícones: somente nos grupos de navegação e nos indicadores onde ajudam a localizar a função.
- Movimento: transições curtas de estado, sem brilho, zoom ou animação decorativa.

## 6. Plano de redesign sem alteração funcional

1. Criar um shell visual único para `PlatformDashboard` e `ScopedEventConsole`.
2. Trocar a barra de abas do administrador por navegação lateral mantendo os mesmos estados e componentes renderizados.
3. Reorganizar o cabeçalho para conter marca, usuário, organização/evento e período.
4. Reapresentar os dados já fornecidos por `VisaoGeral`, `CrmParticipantes`, `AdminManagement`, `PlatformOperations` e `ReconciliationQueue`.
5. Não alterar fetch, endpoints, SQL, tipos, permissões ou callbacks de negócio.
6. Fazer a maquete `/visualizacao` usar a mesma linguagem visual do shell real, ou retirar sua função quando o painel real estiver redesenhado.
7. Validar responsividade em desktop e tablet, principalmente para portaria e operação.
8. Rodar testes, typecheck e build após cada etapa visual.

## 7. Critério de aceitação

O redesign será considerado correto quando:

- o usuário reconhecer imediatamente que está em um sistema de gestão de eventos;
- o painel real `/admin` e a maquete, se mantida, tiverem a mesma linguagem visual;
- o layout se aproximar da referência sem copiar textos ou dados fictícios;
- todas as ferramentas existentes continuarem acessíveis;
- nenhum endpoint, migration, regra de autorização ou integração for alterado;
- o sistema não usar estética de console escuro, neon, glow ou dashboard genérico de IA;
- os dados exibidos vierem dos componentes e APIs já existentes;
- os testes, typecheck e build permanecerem aprovados.

**Conclusão:** a próxima intervenção deve ser um redesign do shell visual do painel real, não uma nova maquete independente e não uma alteração nas funcionalidades.
