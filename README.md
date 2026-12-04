# ServicePay

API REST para criar e acompanhar cobranças PIX de serviços, integrada ao sandbox da Pagsmile. As cobranças são persistidas em PostgreSQL e podem ser listadas, consultadas individualmente e sincronizadas com o provedor.

Projeto desenvolvido para um desafio técnico de backend júnior.

## Funcionalidades

- Criação de cobranças PIX com validação de entrada.
- Idempotência persistente: repetir a mesma chave e os mesmos dados reutiliza a cobrança.
- Listagem paginada, da cobrança mais recente para a mais antiga.
- Consulta local pelo identificador da cobrança.
- Sincronização com a Pagsmile, conferindo referência, valor e moeda.
- Proteção contra regressão de estados finais por respostas pendentes antigas.
- Documentação interativa com Swagger UI.
- Testes de criação e sincronização com dependências controladas.

**Autenticação:** todas as rotas de pagamentos exigem `Authorization: Bearer <accessToken>`. Cada conta acessa somente suas próprias cobranças. Cadastro e login são públicos; o webhook usa assinatura HMAC da Pagsmile em vez do token de usuário. Health e documentação continuam públicos.

**Webhook:** conectado antes do parser JSON. Para habilitar, configure `PAGSMILE_WEBHOOK_ENABLED=true`, `PAGSMILE_WEBHOOK_SECRET` com a chave de assinatura do dashboard e `PAGSMILE_WEBHOOK_TOLERANCE_SECONDS=86400`. O handler valida o corpo bruto, confere os dados locais, reconsulta o provedor e só confirma recebimento depois da persistência. Reenvios não criam pagamentos. A entrega real pela Pagsmile não foi comprovada pelos testes locais.

## Tecnologias

Node.js, Express 5, TypeScript, PostgreSQL 17 via Docker, TypeORM, Zod, `swagger-jsdoc` e `swagger-ui-express`. A comunicação externa usa `fetch` nativo e os testes usam `node:test` e `node:assert`.

As dependências e suas versões instaláveis são registradas em `package.json` e `package-lock.json`. Use `npm ci` para reproduzir a instalação.

## Pré-requisitos

- Node.js e npm, com suporte a `fetch`, `node:test` e `--env-file`.
- Docker com o plugin Docker Compose; no Windows, Docker Desktop iniciado.
- Credenciais da Pagsmile habilitadas para PIX no sandbox.
- Endereço HTTPS público para informar em `notify_url` na criação.

## Executar localmente

### 1. Instalar dependências

```powershell
npm ci
```

### 2. Configurar o ambiente

Se ainda não existir `.env`, copie o exemplo:

```powershell
Copy-Item .env.example .env
```

Não sobrescreva um `.env` que já tenha suas configurações. Revise os valores conforme este modelo; todas as credenciais abaixo são ilustrativas:

```dotenv
PORT=3000
NODE_ENV=development

DB_HOST=127.0.0.1
DB_PORT=5434
POSTGRES_USER=payments
POSTGRES_PASSWORD=senha_local_de_exemplo
POSTGRES_DB=payments

PAGSMILE_BASE_URL=https://gateway-test.pagsmile.com
PAGSMILE_APP_ID=preencha_com_seu_app_id
PAGSMILE_SECURITY_KEY=preencha_com_sua_chave
PAGSMILE_NOTIFY_URL=https://SEU-ENDERECO-PUBLICO/api/webhooks/pagsmile
PAGSMILE_TIMEZONE=UTC
```

| Variável | Finalidade |
| --- | --- |
| `PORT` | Porta HTTP da API; padrão 3000. |
| `DB_HOST`, `DB_PORT` | Endereço do PostgreSQL visto pela API executada no computador. |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Credenciais e banco usados tanto pelo Compose quanto pela API. |
| `PAGSMILE_BASE_URL` | O client permite exclusivamente o endereço de sandbox mostrado acima. |
| `PAGSMILE_APP_ID`, `PAGSMILE_SECURITY_KEY` | Identificação e autenticação no provedor. |
| `PAGSMILE_NOTIFY_URL` | URL pública enviada à Pagsmile na criação. Localhost não é acessível pelo provedor. |
| `PAGSMILE_TIMEZONE` | Fuso usado para formatar o timestamp. UTC é o padrão do projeto. |

O Compose atual publica `127.0.0.1:5434:5432`: a API usa a porta **5434** do computador, enquanto o PostgreSQL continua ouvindo em **5432** dentro do contêiner.

Para obter um endereço público durante o desenvolvimento, é possível encaminhar a porta da API com `ngrok http 3000` e usar o endereço HTTPS fornecido, acrescentando `/api/webhooks/pagsmile`.

### 3. Iniciar o PostgreSQL

```powershell
docker compose up -d
docker compose ps
docker compose logs db
```

Espere o banco ficar saudável. Com o usuário e o banco do exemplo:

```powershell
docker compose exec db psql -U payments -d payments -c "SELECT current_database();"
```
### 4. Aplicar migrations e iniciar a API

```powershell
npm run migration:run
npm start
```

`migration:run` compila o projeto e aplica as migrations pendentes. Não é necessário gerar novamente a migration inicial. O TypeORM usa `synchronize: false` na aplicação.

A API aguarda a conexão com o banco antes de abrir a porta e escuta em `127.0.0.1`.

- Saúde do processo HTTP: [http://localhost:3000/health](http://localhost:3000/health)
- Swagger UI: [http://localhost:3000/docs/](http://localhost:3000/docs/)
- OpenAPI JSON: [http://localhost:3000/openapi.json](http://localhost:3000/openapi.json)

`/health` confirma que o servidor responde; não consulta a disponibilidade da Pagsmile.

## Desenvolvimento

Faça uma primeira compilação:

```powershell
npm run build
```

Depois, mantenha dois terminais abertos:

```powershell
# Terminal 1: recompilar ao salvar TypeScript.
npm run dev:compile
```

```powershell
# Terminal 2: reiniciar ao mudar o JavaScript compilado.
npm run dev:server
```

| Comando | Uso |
| --- | --- |
| `npm run typecheck` | Conferir os tipos sem gerar arquivos. |
| `npm run build` | Compilar `src` para `dist`. |
| `npm start` | Executar o servidor compilado, carregando `.env`. |
| `npm run migration:run` | Compilar e aplicar migrations pendentes. |
| `npm test` | Executar o script de testes com descoberta automática configurado no projeto. |

## Rotas

| Método | Caminho | Descrição |
| --- | --- | --- |
| GET | `/health` | Verificar o processo HTTP. |
| POST | `/api/auth/register` | Cadastrar nome, e-mail e senha. |
| POST | `/api/auth/login` | Obter token Bearer válido por 24 horas. |
| POST | `/api/auth/logout` | Revogar o token atual. |
| POST | `/api/webhooks/pagsmile` | Receber notificação assinada, quando habilitado. |
| POST | `/api/payments` | Criar cobrança; exige `Idempotency-Key`. |
| GET | `/api/payments?page=1&limit=20` | Listar cobranças persistidas localmente. |
| GET | `/api/payments/:id` | Consultar uma cobrança local pelo UUID. |
| POST | `/api/payments/:id/sync` | Consultar o provedor e reconciliar o registro; não exige body. |
| GET | `/docs/` | Abrir Swagger UI. |
| GET | `/openapi.json` | Obter a especificação OpenAPI. |

Use o token obtido no login em todas as rotas de pagamentos. No Swagger, clique em Authorize e cole apenas o accessToken. Use HTTPS fora do ambiente local: o token concede acesso à conta.

### Cadastrar e fazer login

O cadastro exige nome (2–120 caracteres), e-mail e senha de 12–128 caracteres. O e-mail é normalizado para minúsculas. Senhas usam scrypt com salt individual; tokens aleatórios de 256 bits são armazenados apenas como SHA-256 no banco. Sessões duram 24 horas e podem ser revogadas por logout. Não há JWT nem chave de assinatura adicional.

```powershell
$cadastro = @{ name = "Guilherme"; email = "guilherme@example.com"; password = "senha-de-teste-com-12-ou-mais" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/auth/register" -ContentType "application/json" -Body $cadastro
$login = @{ email = "guilherme@example.com"; password = "senha-de-teste-com-12-ou-mais" } | ConvertTo-Json
$sessao = Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/auth/login" -ContentType "application/json" -Body $login
$cabecalhosPagamento = @{ Authorization = "Bearer $($sessao.accessToken)" }
# Quando quiser encerrar esta sessão:
# Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/auth/logout" -Headers $cabecalhosPagamento
```

Cadastro/login têm limite conjunto de 10 tentativas por minuto por IP, em memória. Reiniciar o processo reinicia esse limite; múltiplas instâncias exigem um limitador compartilhado. Não confiamos em X-Forwarded-For. As rotas retornam 401 para sessão inválida/expirada, 409 para e-mail duplicado e 429 para excesso de tentativas.

### Criar uma cobrança

Exemplo com dados fictícios de sandbox:

```powershell
$corpoPagamento = @{
  description = "Consultoria de desenvolvimento"
  amountCents = 1201
  customer = @{
    name = "Test User Name"
    email = "test@example.com"
    document = "11032341882"
  }
} | ConvertTo-Json -Depth 3

$cabecalhosPagamento = @{ "Idempotency-Key" = "demonstracao-pix-001"; Authorization = "Bearer $($sessao.accessToken)" }

$cobranca = Invoke-RestMethod -Method Post `
  -Uri "http://localhost:3000/api/payments" `
  -ContentType "application/json" `
  -Headers $cabecalhosPagamento `
  -Body $corpoPagamento

$cobranca | ConvertTo-Json -Depth 5
```

`amountCents: 1201` representa R$ 12,01. A entrada aceita valores inteiros de 10 a 5.000.000 centavos. A validação do CPF confere apenas o formato de 11 dígitos, não os dígitos verificadores.

O DTO público contém `id`, `description`, `amountCents`, `currency`, `status`, `pix`, `createdAt` e `lastSyncedAt`. `pix.copyPaste` e `pix.paymentUrl` podem ser nulos. Chave de idempotência, hash da entrada e dados internos não são incluídos no DTO.

### Consultar e sincronizar

```powershell
# Consulta o que já está salvo no PostgreSQL.
Invoke-RestMethod -Headers $cabecalhosPagamento -Uri "http://localhost:3000/api/payments/$($cobranca.id)"

# Consulta a Pagsmile e atualiza o registro após validar a resposta.
Invoke-RestMethod -Headers $cabecalhosPagamento -Method Post -Uri "http://localhost:3000/api/payments/$($cobranca.id)/sync"
```

O ID das rotas é o UUID local, também usado como `out_trade_no`; ele não é o `trade_no` gerado pela Pagsmile. Se a consulta externa omitir o código PIX, o valor salvo anteriormente é preservado.

### Listar cobranças anteriores

```powershell
$pagina = Invoke-RestMethod -Headers $cabecalhosPagamento -Uri "http://localhost:3000/api/payments?page=1&limit=10"
$pagina.data | Format-Table id, description, amountCents, status, createdAt
$pagina.pagination
```

- `page`: inteiro positivo, padrão 1, máximo 1.000.000.
- `limit`: inteiro de 1 a 100, padrão 20.
- Ordenação: `createdAt DESC`, com `id DESC` como desempate.
- Resposta: `data` e `pagination`, contendo `page`, `limit`, `total` e `totalPages`.
- Banco vazio ou página além do resultado: HTTP 200 com `data: []`.
- Não há filtro de status; a listagem inclui cobranças pendentes e concluídas.
- A listagem não sincroniza automaticamente; consulte `lastSyncedAt`.

São listados os registros criados pela aplicação. O diagnóstico independente `scripts/sandbox.mjs` não insere automaticamente suas tentativas na tabela `payments`. A paginação por deslocamento pode mudar quando novas cobranças são inseridas entre consultas.

## Idempotência e persistência

A cobrança é salva como `CREATING` antes da chamada externa. O UUID persistido é enviado como referência ao provedor.

A chave é isolada por usuário: contas diferentes podem usar o mesmo texto sem compartilhar cobranças. A chave `Idempotency-Key` tem de 8 a 100 caracteres e fica associada ao hash dos dados validados:

- Mesma chave e mesmos dados: retornar o registro existente, sem criar outro pagamento externo.
- Mesma chave e dados diferentes: HTTP 409.
- Duas requisições concorrentes: a restrição UNIQUE no banco decide qual inserção vence; somente a vencedora chama o provedor.
- Timeout ou falha externa esperada na criação: preservar a tentativa em `UNKNOWN` e retornar HTTP 202 com seu ID.

HTTP 202 não confirma aprovação nem promete processamento automático. Reutilize a chave e consulte/sincronize a cobrança; gerar outra chave pode criar uma segunda intenção de pagamento. Não existe rotina automática de reconciliação nesta versão.

## Estados e respostas de erro

| Estado local | Significado |
| --- | --- |
| `CREATING` | Tentativa salva, ainda sem resultado persistido da criação. |
| `UNKNOWN` | Resultado inconclusivo ou aguardando reconciliação. |
| `PENDING` | Aguardando confirmação externa. |
| `PAID` | Sucesso confirmado por consulta, com referência, valor e moeda correspondentes. |
| `REFUSED` | Recusa informada na consulta. |
| `EXPIRED` | Expiração informada na consulta. |
| `CANCELED` | Cancelamento informado na consulta. |

Na sincronização, `INITIAL`/`PROCESSING` correspondem a `PENDING`, `SUCCESS` a `PAID`, `REFUSED` a `REFUSED`, `EXPIRED` a `EXPIRED` e `CANCEL` a `CANCELED`. A criação, isoladamente, não confirma `PAID`.

Uma resposta pendente antiga não regride um estado final. Estados finais conflitantes preservam o estado conhecido e exigem revisão. Estados externos não mapeados são registrados para investigação. A sincronização relê a linha com bloqueio dentro de uma transação curta; a espera da rede fica fora dessa transação.

HTTP 200 e `code: "10000"` indicam sucesso da operação externa, não necessariamente pagamento concluído. O client aceita `order_amount` como texto ou número e normaliza para conversão em centavos.

| HTTP | Situação |
| --- | --- |
| 200 / 201 / 202 | Consulta ou repetição; nova cobrança; tentativa inconclusiva. |
| 400 | JSON malformado. |
| 404 | Rota ou cobrança não encontrada. |
| 409 | Conflito de chave ou de estados finais. |
| 413 / 415 | Corpo acima de 100 KB ou formato/codificação não suportado. |
| 422 | Entrada ou parâmetros inválidos. |
| 500 | Falha inesperada. |
| 502 / 504 | Falha de sincronização externa ou timeout na consulta. |

Erros seguem o formato:

```json
{
  "error": {
    "code": "PAYMENT_NOT_FOUND",
    "message": "Cobrança não encontrada."
  }
}
```

Erros de validação também podem incluir `fields`. Logs HTTP registram identificador da requisição, status e duração, sem imprimir o body ou credenciais.

## Testes e verificações

Para executar explicitamente os testes atualmente presentes, sem depender da descoberta automática do Node:

```powershell
npm run typecheck
npm run build
npm test
```

Em 04/12/2026, a verificação do código local passou na checagem de tipos, compilação e **31 testes locais**, sem testes ignorados. A suíte cobre criação, idempotência, concorrência simulada, falhas antes/depois da chamada externa, timeout, divergência de dados, preservação do PIX e transições de estado.

Esses testes usam repositories e providers controlados. Não comprovam migrations em banco vazio, bloqueio real do PostgreSQL, aprovação de PIX ou entrega real de webhook. Testes HTTP, webhook e referências OpenAPI estão incluídos. O teste auth.integration.test.ts cobre autenticação e isolamento com PostgreSQL real e provedor controlado; execute-o separadamente conforme abaixo.

No desenvolvimento foi observada criação e consulta reais no sandbox com HTTP 200, `code: "10000"` e estado `PROCESSING`. Esse resultado comprova aquelas operações, não aprovação de pagamento. A execução da revisão deste README não realizou novas cobranças nem validou migrations em banco vazio.

## Organização do código

```text
src/
  auth/           Cadastro, sessões Bearer e proteção das rotas
  config/         Validação das configurações do ambiente
  database/       DataSource e migrations
  docs/           Schemas e comentários OpenAPI
  integrations/   Contrato do provider e client Pagsmile
  payments/       Entidade, schemas, service, controller e rotas
  shared/         Erros, middleware e conversões monetárias
  tests/          Testes de criação e sincronização
  webhooks/       Verificação da assinatura e processamento de notificações
  app.ts          Montagem do Express com dependências recebidas
  server.ts       Conexão ao banco, abertura da porta e encerramento
```

## Uso de IA

ChatGPT/Codex foi utilizado como apoio na interpretação do desafio, elaboração de um guia, exemplos de implementação, investigação de erros e escrita do README.

## Referências

- [Criação de PIX na Pagsmile](https://docs.pagsmile.com/reference/payin/submit-a-payin/brazil/pix)
- [Consulta de pagamentos](https://docs.pagsmile.com/reference/payin/payin-detail)
- [Estados do provedor](https://docs.pagsmile.com/reference/payin/data/payin-status)
- [Notificações e assinatura](https://docs.pagsmile.com/reference/payin/notification)

## Migration de autenticação e dados anteriores

Execute `npm run migration:run` antes de iniciar esta versão. A migration adiciona users, auth_sessions e payments.ownerId, sem apagar as cobranças anteriores. Registros antigos permanecem com ownerId nulo e não aparecem para nenhuma conta nova. Não há atribuição automática ao primeiro usuário; eventual associação exige decisão explícita do responsável pelos dados. O webhook continua podendo reconciliar registros antigos autenticados pela assinatura e consulta externa.

## Teste integrado isolado

O teste exige um banco dedicado chamado servicepay_auth_test e aplica migrations nele. Não use o banco de demonstração. Em 04/12/2026 o teste passou num contêiner PostgreSQL 17 temporário, verificando cadastro, duplicidade, senha inválida, sessão, isolamento entre contas, idempotência por usuário, logout, expiração e webhook repetido. O provedor foi controlado, sem criar cobranças reais.

```powershell
$env:AUTH_TEST_DATABASE_URL = "postgresql://postgres:SENHA_DO_BANCO_TESTE@127.0.0.1:PORTA_DO_BANCO_TESTE/servicepay_auth_test"
npm run test:integration
Remove-Item Env:AUTH_TEST_DATABASE_URL
```

Sem a variável, o teste é ignorado (SKIP); isso não significa aprovação da integração. Os dados de teste permanecem no banco dedicado até ele ser descartado.
