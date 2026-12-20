# FaturaX

Aplicação em React e TypeScript para conferir faturas de cartão e controlar rateios por pessoa. O modo convidado guarda dados neste navegador. O modo com conta depende de Supabase Auth e PostgreSQL.

## Executar e testar

Use Node.js 24 e npm. Sem variáveis de ambiente, o app oferece o modo de demonstração.

```sh
npm ci
npm run dev
```

Em outro terminal, execute a verificação com as variáveis VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY vazias para gerar o build de demonstração. O teste de nuvem monta outro build com domínio fictício. As requisições do navegador são interceptadas.

```sh
npm run build
npm test
npx playwright install chromium
npm run test:e2e
npm audit
```

O Playwright usa Chromium local quando disponível. A variável CHROMIUM permite indicar o executável. A rotina em .github/workflows/quality.yml verifica o build e os testes a cada push e pull request.

- tests/finance.test.mjs cobre calendário, valores personalizados, percentuais e conservação de centavos.
- tests/database.test.mjs reconstrói o banco em memória, simula papéis, identidade e nível de autenticação, testa integridade, isolamento, repetição de operação, estorno e rollback.
- tests/app.mjs cobre o modo local com relógio controlado, telas em diferentes larguras, recebimentos, calendário, CSV e regras automatizadas de acessibilidade.
- tests/cloud.mjs exercita falhas de leitura e escrita, encerramento de sessão e preservação do rascunho com a API simulada.

## Regras de uso

A compra feita no dia do fechamento passa para o ciclo seguinte. O vencimento usa o primeiro dia configurado depois do fechamento e respeita o último dia de cada mês. Verifique exceções do emissor. As datas de compras são civis. A baixa de compras antigas exige confirmação manual.

O valor digitado para uma assinatura é mensal. A agenda contém 60 ocorrências. O encerramento preserva o mês atual, pagamentos e registros de recebimentos. O servidor usa o calendário de São Paulo para o encerramento. O simulador mostra 12 competências e considera as mensalidades de cada mês. O limite é uma estimativa, sem integração bancária.

O rateio considera apenas pessoas selecionadas. Sem seleção, o titular assume tudo. A soma em reais precisa coincidir com o total, ou os percentuais devem somar 100%. Centavos residuais são distribuídos de forma determinística.

Pagar ao emissor mantém os reembolsos em aberto. Em Relatórios, use Parcial e informe o total acumulado já recebido da pessoa naquela cota. Para reverter, informe zero. O histórico de alterações começa na migração. A área Pessoas exibe pendências acumuladas até o mês corrente. Use Relatórios para detalhes futuros.

Em Nova compra, abra Importar CSV. Use UTF-8 com cabeçalho data;descricao;valor e uma linha por compra, por exemplo 2026-06-01;Mercado;35,90. A importação faz prévia e preenchimento de uma linha por vez. Confira as possíveis duplicatas. Selecione o cartão e confirme. Exportar gera um arquivo JSON com dados financeiros legíveis. Guarde-o em local seguro. O calendário baixa um arquivo ICS com até 12 próximas datas, sem valores ou nomes.

## Banco e implantação

**Esta versão requer uma migração coordenada com a publicação do cliente.** O cliente anterior escreve diretamente nas tabelas. A nova versão depende de public.fx_write e da tabela receipts. Evite deixar os dois clientes gravando durante a transição.

1. Confirme a organização correta e o projeto vinculado ao repositório. Compare a estrutura real com schema.sql, incluindo as políticas, privilégios e gatilhos. Faça backup e ensaie a restauração em uma cópia isolada. Exporte separadamente dados locais de cada aparelho.
2. Em uma base Supabase vazia, use schema.sql uma única vez como base e aplique o SQL versionado em supabase/migrations. Em bases existentes concilie a estrutura antes de aplicar a migração. Não reaplique o esquema inicial. Mantenha fx_private fora dos esquemas expostos pela Data API.
3. Antes do corte, confira vínculos, duplicatas, parcelas negativas, nomes vazios e valores incorretos. As restrições NOT VALID impedem novos dados inválidos e exigem validação posterior do legado. Registros pagos antigos são mantidos como recebidos pelo valor integral, sem fabricar eventos. Confira esses registros com os comprovantes. Revise manualmente as mensalidades antigas divididas por 60. O script não recalcula valores históricos.
4. Configure as variáveis públicas a partir de .env.example, usando a chave publicável ou anon. Nunca use chaves administrativas no cliente. Confira a origem de conexão em vercel.json caso o ambiente mude. Configure o endereço de retorno da recuperação de senha no Supabase e habilite TOTP antes de oferecer a opção em Relatórios. Teste recuperação, cadastro, login, segundo fator e logout em homologação.
5. Interrompa escritas, aplique a migração em transação e publique o cliente correspondente. Valide totais por competência, pessoa e cartão com a cópia anterior. Para reversão depois de um commit, preserve as novas operações para reconciliação, restaure a cópia verificada e volte ao cliente compatível antes de reabrir as escritas.

O convidado usa fx_ledger_v2 após a primeira alteração. As cinco coleções legadas são lidas quando não há novo registro e permanecem armazenadas. Entrar em uma conta mantém os dados locais separados. Para remover os dados do aparelho, exporte antes de limpar o armazenamento deste site. Um navegador compartilhado permite acesso ao modo convidado.

### Validações pendentes no ambiente real

Ainda é necessário ensaiar a migração sobre uma cópia do banco efetivo, conferir as configurações do Supabase e do domínio de publicação e validar o compartilhamento e a acessibilidade no Safari e em iPhone físico. O controle de sessão nos testes usa respostas sintéticas. As verificações automatizadas de acessibilidade cobrem os estados visitados no Chromium.
