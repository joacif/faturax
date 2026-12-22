# FaturaX · Carbono

[**Abrir o FaturaX**](https://faturax.vercel.app) · [Testes no GitHub Actions](https://github.com/joacif/faturax/actions/workflows/quality.yml) · [Configuração do banco](#banco-e-implantação)

O FaturaX organiza faturas de cartão de crédito, divide compras entre pessoas e acompanha reembolsos em reais. Quem empresta o cartão pode atribuir 100% de uma compra a outra pessoa. O titular continua responsável perante o banco.

Os lançamentos são manuais ou preenchidos a partir de CSV. O aplicativo não acessa a conta bancária, executa pagamentos, envia cobranças automáticas ou confirma transferências.

## Começar a usar

1. Entre com e-mail e senha ou escolha **Entrar em Modo Offline (Demonstração)** para experimentar com dados de exemplo.
2. Em uma conta vazia, siga **Primeiros passos**. Cadastre nome, limite, dia de fechamento, vencimento e cor do cartão. Evite inserir número completo, senha ou código de segurança em qualquer campo.
3. Adicione pessoas em **Amigos**. Para compras pessoais, esse passo é opcional.
4. Escolha **Conferir minha fatura** para lançar em sequência ou **Lançar só uma compra**. O botão **+** abre o formulário a qualquer momento.
5. Confira o mês, o cartão, a data original, o valor, os participantes e o calendário antes de salvar. Em **Relatórios**, compare os totais com o extrato.

No celular, a navegação fica no rodapé. A partir de 1024 px, fica no cabeçalho. O tema Carbono usa a fonte Inter local e respeita a preferência de movimento reduzido.

### FaturaX no celular

| Acesso | Nova compra | Redefinição de senha |
| --- | --- | --- |
| <img src="docs/login.png" alt="Login com opção de demonstração" width="230"> | <img src="docs/compra.png" alt="Data, participantes, criação de categoria e conferência da primeira cobrança" width="230"> | <img src="docs/nova-senha.png" alt="Formulário de nova senha e confirmação" width="230"> |

As capturas usam dados de demonstração. Para criar um atalho no iPhone, abra o site no Safari e use **Compartilhar → Adicionar à Tela de Início**. No Android, procure **Adicionar à tela inicial** no menu do navegador.

### Recuperar o acesso

Abra **Esqueci a senha**, informe o e-mail da conta e toque em **Enviar link**. Abra o e-mail mais recente e digite a nova senha nos dois campos. Use pelo menos 10 caracteres. O ícone de olho permite conferir cada campo antes de salvar.

Se o link abrir em `localhost`, confira a configuração de URLs do Supabase descrita em [Banco e implantação](#banco-e-implantação) e solicite outro link. Não compartilhe o endereço de recuperação.

## Onde encontrar cada função

| Área | Recursos |
| --- | --- |
| Início | Filtrar cartão, mês e ano. Consultar fatura, parte pessoal, recebido, saldo a receber, categorias, limite estimado e vencimentos. O ícone de olho oculta valores no painel. |
| Cartões | Cadastrar, editar, consultar compras e registrar pagamento da fatura. A edição do ciclo não recalcula parcelas já gravadas. |
| Nova compra | Importar CSV, PDF ou OFX, editar compras pelo lápis do histórico, informar categoria e descrição, definir rateio, corrigir a primeira fatura, buscar no histórico, encerrar recorrência ou remover compra elegível. |
| Amigos | Consultar pendências acumuladas até o mês atual, valores recebidos e saldos futuros por pessoa. Iniciar compra com responsável preenchido e gerar resumo por cartão. |
| Relatórios | Conferir cotas, registrar recebimentos, consultar lançamentos e projetar 12 meses a partir do filtro, incluindo mensalidades em aberto. Em contas elegíveis, configurar o autenticador. |
| Cabeçalho | A lupa abre busca global, categorias, histórico e backup. Sol e lua alternam o tema salvo neste navegador. Também é possível exportar JSON e sair. |

## Compras e rateios

- **Categorias personalizadas** · Abra **Categoria → Criar categoria**, digite até 40 caracteres e confirme em **Usar categoria**. Salve a compra para reutilizar o nome nos próximos lançamentos. A lista reúne as opções padrão e as categorias das compras existentes. Para guardar uma categoria independentemente das compras, use **Lupa → Categorias**. Ali você pode escolher cor e ícone, renomear categorias personalizadas ou excluí-las e mover suas compras para Geral.
- **À vista** gera uma cobrança. **Parcelada** distribui o total em 2 a 24 parcelas. Marque **Digitei o valor de uma parcela fixa** somente se todas forem iguais. Nessa opção o total é o valor digitado multiplicado pela quantidade. Inclua no total os juros já cobrados pela loja.
- **Assinatura** recebe o valor mensal e projeta 60 cobranças desde a primeira. Encerrar preserva o mês corrente, parcelas pagas e registros com recebimentos. O servidor usa o calendário de São Paulo. Depois das 60 ocorrências, confira o extrato antes de registrar outra série.
- **Quem paga?** Sem seleção, o titular assume tudo. Selecionar apenas Luiza atribui tudo a ela. Selecionar Luiza e Gabriel divide entre os dois. Para incluir o titular, selecione também **Eu**.
- Com vários participantes, escolha divisão igual, valores em reais ou percentuais. Os valores devem fechar o total e os percentuais devem somar 100%. Os resíduos de centavos são distribuídos de forma determinística entre pessoas e parcelas.
- O pagamento ao banco e o reembolso de outra pessoa são independentes. Em **Parcial**, informe o **total acumulado** recebido naquela cota. Se recebeu R$ 30 e depois R$ 20, informe R$ 50 na segunda edição. Zero estorna o saldo. O histórico de alterações começa na migração financeira.
- Cartões e pessoas com vínculos não podem ser removidos. Compras com pagamentos ou histórico de recebimentos são protegidas. Revise a confirmação antes de remover uma compra inteira.

### Cadastrar compras anteriores

A data da compra determina o ciclo. Compras no dia do fechamento entram no ciclo seguinte. O vencimento é o primeiro dia configurado após o fechamento, ajustado ao último dia válido do mês. Feriados e datas de processamento podem alterar a fatura real. Em **Conferir com o banco**, ajuste o mês da primeira cobrança ou use **Nesta fatura** para indicar o número da parcela. O sistema rejeita vencimento anterior à compra e adiamento superior a dois meses em relação à estimativa.

Exemplo com fechamento dia 10 e vencimento dia 18. Uma compra de R$ 1.200 em 05/08/2026, dividida em 10 vezes, aparece como 5/10 em dezembro de 2026. Na conferência feita em dezembro, quatro parcelas ficam no histórico, R$ 120 entram na fatura e cinco parcelas ficam projetadas até maio de 2027.

Por padrão, meses anteriores à referência ficam no histórico sem gerar cobrança ou pagamento presumido. A referência para arquivamento nunca avança além do mês atual. Use **Incluir anteriores como pendentes** se os saldos antigos ainda precisarem de baixa. Revise a opção por compra. **Continuar lançando nesta fatura** mantém o formulário aberto para o próximo registro.

## Conferência e cobrança

- Em **Nova compra**, procure a compra no histórico e toque no lápis. Confira o novo calendário e as cotas antes de confirmar. Compras encerradas, pagas ou com histórico de recebimentos ficam protegidas. **Lupa → Histórico** mostra edições de compras, mudanças de categoria, restaurações e recebimentos ou estornos.
- Em **Relatórios → Conferir total com o banco**, filtre o cartão e mês e informe o valor do extrato. A diferença compara os totais. Revise os lançamentos individualmente se houver divergência.
- Em **Amigos**, abra uma pessoa e toque em **Cobrar pelo WhatsApp**. Confira o saldo em aberto até o mês atual, incluindo pagamentos parciais, e inclua o Pix se quiser. Ao abrir o WhatsApp, o texto é compartilhado com o serviço. Escolha o contato e confirme o envio lá.

## Arquivos e privacidade

| Formato | Como funciona |
| --- | --- |
| CSV | Em **Importar CSV**, selecione arquivo UTF-8 com até 1.000.000 bytes e 500 registros. Escolha uma linha por vez. O aviso de possível duplicata compara data, descrição e valor. Confira o cartão e salve. |
| PDF e OFX | Leitura local de até 10 MB e 500 lançamentos. OFX considera débitos. PDF aceita até 60 páginas com texto em linhas como `05/06 Mercado 120,00`. Selecione o ano para datas incompletas. Imagens, arquivos protegidos e outros layouts podem não funcionar. Revise a prévia e o total, pois linhas podem ficar de fora. |
| JSON | **Exportar** baixa os dados financeiros legíveis, inclusive pessoas e recebimentos. Guarde em local protegido. Para restaurar até 10 MB, abra **Lupa → Backup**. Na demonstração, a confirmação substitui os dados locais. Na nuvem, use uma conta vazia, sem categorias configuradas. Os identificadores são recriados e o histórico de edições anterior fica no arquivo. |
| ICS | Em **Início**, exporte até 12 datas futuras distintas, incluindo hoje, com lembrete de um dia. O arquivo omite nomes e valores. |
| PNG | Em **Amigos**, abra a pessoa e escolha compartilhar no cartão. Revise os dados antes de confirmar. O navegador usa o compartilhamento nativo quando disponível ou oferece download. |

Exemplo de CSV com valor decimal em reais e data no formato AAAA-MM-DD.

```csv
data;descricao;valor
2026-06-01;Mercado;35,90
2026-06-02;Transporte;18,00
```

O modo convidado armazena alterações no navegador em `fx_ledger_v2`. As cinco coleções legadas são lidas se a nova chave não existir. O armazenamento é compartilhado por quem usa o mesmo perfil do navegador. Limpar os dados do site pode apagar os lançamentos. A demonstração não sincroniza com a conta e não garante abertura sem conexão. Exporte antes de limpar ou trocar de aparelho.

## Desenvolvimento

Use Node.js 24, npm e Git.

```sh
git clone https://github.com/joacif/faturax.git
cd faturax
npm ci
npm run dev
```

Abra o endereço indicado pelo Vite. Sem variáveis de ambiente, use a demonstração. Para habilitar contas, copie `.env.example` para `.env.local`, preencha as duas variáveis e reinicie o servidor.

| Variável | Valor |
| --- | --- |
| VITE_SUPABASE_URL | URL HTTPS do projeto Supabase |
| VITE_SUPABASE_ANON_KEY | Chave publicável ou anon do mesmo projeto |

Variáveis VITE são incorporadas ao JavaScript público durante o build. Nunca coloque chaves administrativas, service_role, tokens pessoais ou senha do banco no cliente. Não versione o arquivo local.

### Estrutura

| Caminho | Responsabilidade |
| --- | --- |
| [src/App.tsx](src/App.tsx) | React e TypeScript, sessão, navegação, operações e telas |
| [src/lib/finance.ts](src/lib/finance.ts) | Datas civis, rateios em centavos e parcelas |
| [src/lib/supabase.ts](src/lib/supabase.ts) | Cliente, tipos e leitura paginada do banco |
| [src/lib](src/lib) | Demonstração e calendário |
| [src](src) | Componentes FirstInvoice, Import, Forecast e SecondFactor, estilos Tailwind e CSS |
| [supabase](supabase) | Conferências e migrações PostgreSQL |
| [vercel.json](vercel.json) | Rotas da aplicação e cabeçalhos de segurança |

### Testes e build

Execute com as duas variáveis VITE do Supabase vazias no build de demonstração. Os testes de conta criam um segundo build com domínio fictício e interceptam as requisições.

```sh
npm audit --audit-level=high
npm run build
npm test
npx playwright install --with-deps chromium
npm run test:e2e
npm run preview
```

O preview serve a pasta `dist`. O Playwright usa o Chromium local quando disponível. A variável `CHROMIUM` permite indicar o executável. O [workflow de qualidade](.github/workflows/quality.yml) roda em pushes, pull requests e execução manual.

| Suíte | Cobertura |
| --- | --- |
| [Finanças](tests/finance.test.mjs) | Centavos, rateios, fechamento, fevereiro, virada de ano e compras antigas |
| [Banco](tests/database.test.mjs) | PGlite em memória, migrações, isolamento, MFA, atomicidade, repetição, estorno e exclusões |
| [Ferramentas](tests/workspace.mjs) | Tema, busca, categorias, cobrança sem envio, comparação, importação, edição, histórico e restauração |
| [Interface](tests/app.mjs) | Chromium, layout em sete larguras de 320 a 1440 px, categorias personalizadas, primeiros passos, filtros, lançamentos, arquivos, pagamentos, persistência, proteção de vínculos e verificações axe nos estados visitados |
| [Sessão](tests/cloud.mjs) | API simulada, cadastro, pedido de recuperação, rejeição de senhas divergentes, redefinição, login, logout, falhas e repetição de gravação |

## Banco e implantação

**Esta versão requer uma migração coordenada com a publicação do cliente.** Aplique também a migração workspace antes do cliente. Ela cria fx_settings, fx_history e a função fx_manage para edições, categorias e restaurações. Evite deixar os dois clientes gravando durante a transição.

1. Confirme a organização correta e o projeto vinculado ao repositório. Compare a estrutura real com schema.sql, incluindo as políticas, privilégios e gatilhos. Faça backup e ensaie a restauração em uma cópia isolada. Exporte separadamente dados locais de cada aparelho.
2. Em uma base Supabase vazia, use schema.sql uma única vez como base e aplique o SQL versionado em supabase/migrations. Em bases existentes concilie a estrutura antes de aplicar a migração. Não reaplique o esquema inicial. Mantenha fx_private fora dos esquemas expostos pela Data API.
3. Antes do corte, confira vínculos, duplicatas, parcelas negativas, nomes vazios e valores incorretos. As restrições NOT VALID impedem novos dados inválidos e exigem validação posterior do legado. Registros pagos antigos são mantidos como recebidos pelo valor integral, sem fabricar eventos. Confira esses registros com os comprovantes. Revise manualmente as mensalidades antigas divididas por 60. O script não recalcula valores históricos.
4. Configure as variáveis públicas a partir de .env.example, usando a chave publicável ou anon. Nunca use chaves administrativas no cliente. Confira a origem de conexão em vercel.json caso o ambiente mude. Configure o endereço de retorno da recuperação de senha no Supabase e habilite TOTP antes de oferecer a opção em Relatórios. Teste recuperação, cadastro, login, segundo fator e logout em homologação.
5. Interrompa escritas, aplique a migração em transação e publique o cliente correspondente. Valide totais por competência, pessoa e cartão com a cópia anterior. Para reversão depois de um commit, preserve as novas operações para reconciliação, restaure a cópia verificada e volte ao cliente compatível antes de reabrir as escritas.

### Ordem e controles

- O [esquema inicial](schema.sql) sozinho é insuficiente. Para uma instalação nova, execute-o e aplique todos os arquivos de [migração](supabase/migrations) em ordem crescente, antes de permitir acesso.
- Para o esquema legado, rode a [conferência prévia](supabase/checks/before_ledger.sql) e investigue contagens diferentes de zero. Compare o histórico do ambiente com os arquivos locais antes de executar SQL. Projetos já atualizados não devem repetir migrações.
- A migração `ledger_integrity` adiciona titularidade, histórico e controle transacional. A migração `fix_purchase_removal` corrige a referência à tabela na exclusão de compras.
- `cards` e `friends` representam cartões e pessoas. `purchases` contém compras, `installments` guarda parcelas, `installment_friends` registra cotas e `receipts` mantém eventos de recebimento e estorno.
- As oito tabelas usam segurança por linha. O cliente autenticado chama `public.fx_write` para operações financeiras. A implementação em `fx_private` verifica titularidade e segundo fator quando habilitado. Mantenha as permissões das migrações.
- Configure a URL do site e a lista de redirecionamentos do Supabase Auth para as origens utilizadas. O fluxo **Esqueci a senha** retorna à origem atual. Para ativar a verificação em duas etapas, abra **Relatórios**, escaneie o QR com seu autenticador e confirme o código de seis dígitos. Preserve o acesso ao autenticador.

### Publicação e validação

A produção usa a branch `main` na Vercel, com build `npm run build` e saída `dist`. Configure as duas variáveis também na Vercel. Se mudar de projeto, ajuste a diretiva `connect-src` na política de segurança. Depois do deploy confira o domínio, os arquivos publicados e o resultado do GitHub Actions.

Os testes automatizados usam dados locais e respostas simuladas. Em homologação, valide também entrega dos e-mails, retorno do link de recuperação, TOTP com dispositivo real, persistência após novo login, isolamento entre duas contas e compartilhamento nativo em iPhone e Android. A análise automática de acessibilidade é parcial.
