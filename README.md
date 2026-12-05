# 💳 ServicePay — API de pagamentos PIX

Backend para criar, listar e acompanhar cobranças PIX de serviços pelo sandbox da **Pagsmile**, com cadastro, login e acesso individual aos pagamentos de cada usuário.

---

## 🚀 Tecnologias utilizadas

- **Node.js, Express e TypeScript** — desenvolvimento da API.
- **PostgreSQL 17 e Docker** — banco de dados local.
- **TypeORM e Zod** — persistência e validação.
- **Swagger** — documentação e testes das rotas.
- **Fetch e ferramentas nativas do Node.js** — integração externa, senhas e sessões.

## 💡 Por que a Pagsmile?

A Pagsmile foi escolhida porque, no ambiente de testes utilizado, não foi necessário pagar pela geração do token de acesso à API. Isso permitiu desenvolver e testar a integração PIX sem esse custo inicial. Essa motivação se refere ao acesso de teste, não às tarifas de transações em produção.

---

## 📂 Organização do projeto

- `src/auth/` — cadastro, login e sessões.
- `src/payments/` — criação, listagem e acompanhamento de cobranças.
- `src/integrations/` — comunicação com a Pagsmile.
- `src/webhooks/` — recebimento de notificações.
- `src/database/`, `src/docs/` e `src/tests/` — banco, documentação e testes.

---

## ⚙️ Instalação e execução

Tenha **Node.js com npm**, **Docker Desktop iniciado** e **credenciais de sandbox da Pagsmile**. Os comandos abaixo usam PowerShell.

### 1. Baixar o projeto e instalar as dependências

```powershell
git clone https://github.com/FIXER3600/ServicePay.git
cd ServicePay
npm ci
```

Se já estiver com o projeto no computador, execute apenas `npm ci` na pasta dele.

### 2. Configurar o ambiente

```powershell
Copy-Item .env.example .env
```

Se já tiver um `.env`, preserve suas configurações. Preencha os valores abaixo com os dados do seu ambiente:

```dotenv
PORT=3000
DB_HOST=127.0.0.1
DB_PORT=5434
POSTGRES_USER=payments
POSTGRES_PASSWORD=defina_uma_senha_local
POSTGRES_DB=payments

PAGSMILE_BASE_URL=https://gateway-test.pagsmile.com
PAGSMILE_APP_ID=seu_app_id
PAGSMILE_SECURITY_KEY=sua_chave
PAGSMILE_NOTIFY_URL=https://seu-endereco-publico/api/webhooks/pagsmile
PAGSMILE_TIMEZONE=UTC

PAGSMILE_WEBHOOK_ENABLED=false
PAGSMILE_WEBHOOK_SECRET=
PAGSMILE_WEBHOOK_TOLERANCE_SECONDS=86400
```

O banco usa a porta **5434** no computador. Não envie o `.env` para o Git.

Para obter uma URL pública de desenvolvimento, execute `ngrok http 3000`. Use o endereço HTTPS recebido, seguido de `/api/webhooks/pagsmile`, em `PAGSMILE_NOTIFY_URL`.

Para receber notificações, preencha `PAGSMILE_WEBHOOK_SECRET` com a chave de assinatura do dashboard e altere `PAGSMILE_WEBHOOK_ENABLED` para `true`. Mantenha a API e o túnel abertos.

### 3. Iniciar o banco e a API

```powershell
docker compose up -d
docker compose ps
```

O PostgreSQL roda localmente pelo Docker. A API roda fora do contêiner e acessa o banco em `127.0.0.1:5434`.

| Configuração | Valor do exemplo |
| --- | --- |
| Host | `127.0.0.1` |
| Porta | `5434` |
| Banco e usuário | `payments` |
| Senha | A definida em `POSTGRES_PASSWORD` no `.env` |

Para conferir a conexão e abrir o terminal SQL (ajuste usuário/banco se os alterou):

```powershell
docker compose logs db
docker compose exec db psql -U payments -d payments -c "SELECT current_database();"
docker compose exec db psql -U payments -d payments
```

No terminal SQL, use `\dt` para listar tabelas e `\q` para sair. As tabelas são criadas pelo comando de migrations abaixo.

Para parar e iniciar o banco sem apagar seus dados:

```powershell
docker compose stop db
docker compose start db
```

Os dados ficam no volume do Docker. Não use `docker compose down -v` se quiser preservá-los. Se a porta 5434 estiver ocupada, altere o primeiro número do mapeamento em `compose.yaml` e o `DB_PORT` do `.env`. Alterar a senha no `.env` não troca a senha de um banco já inicializado.

Quando o banco estiver saudável (`healthy`):

```powershell
npm run migration:run
npm start
```

👉 API: **http://localhost:3000**

👉 [Swagger — documentação interativa](http://localhost:3000/docs/)

Após alterar o código, execute `npm run build` e reinicie com `npm start`.

---

## 🔑 Autenticação

No Swagger:

1. Use **Auth → POST /api/auth/register** para cadastrar nome, e-mail e senha de 12 a 128 caracteres.
2. Faça login em **POST /api/auth/login**.
3. Copie o `accessToken`, clique em **Authorize** e cole somente o token.
4. Use as operações da seção **Payments**.

### Exemplo de cadastro

Envie este JSON em `POST /api/auth/register` (Swagger ou Postman):

```json
{
  "name": "Usuário de teste",
  "email": "usuario.teste@example.com",
  "password": "MinhaSenhaDeTeste2026!"
}
```

- **Nome:** de 2 a 120 caracteres.
- **E-mail:** um endereço válido, ainda não cadastrado.
- **Senha:** de **12 a 128 caracteres**. A API não exige combinações específicas de maiúsculas, números ou símbolos.

### Exemplo de login

Depois do cadastro, envie **o mesmo e-mail e a mesma senha**, sem o campo `name`, em `POST /api/auth/login`:

```json
{
  "email": "usuario.teste@example.com",
  "password": "MinhaSenhaDeTeste2026!"
}
```

Se o cadastro retornar **409**, o e-mail já existe: faça login ou use outro endereço. Se retornar **422**, confira os campos indicados em `error.fields` e as regras acima.

O token vale por **24 horas**. Para encerrar a sessão, use `POST /api/auth/logout`. Fora do Swagger, envie `Authorization: Bearer SEU_TOKEN` nas requisições de pagamentos.

## 💰 Pagamentos

| Método | Rota | Uso |
| --- | --- | --- |
| POST | `/api/payments` | Criar uma cobrança. |
| GET | `/api/payments?page=1&limit=20` | Listar suas cobranças. |
| GET | `/api/payments/:id` | Consultar uma cobrança. |
| POST | `/api/payments/:id/sync` | Atualizar o estado pela Pagsmile. |

### Exemplo de criação

Informe uma `Idempotency-Key`, como `minha-cobranca-001`, e este corpo com dados fictícios:

```json
{
  "description": "Consultoria de desenvolvimento",
  "amountCents": 1201,
  "customer": {
    "name": "Test User Name",
    "email": "test@example.com",
    "document": "11032341882"
  }
}
```

- `1201` representa **R$ 12,01**.
- Reutilize a mesma chave ao repetir o mesmo pedido; use outra somente para uma nova cobrança.
- Use o `id` retornado na criação ou listagem para consultar e sincronizar.
- A listagem mostra as cobranças mais recentes primeiro, com até 100 itens por página.
- `PENDING` indica pagamento pendente. Ao receber `UNKNOWN` ou HTTP 202, guarde o ID e sincronize antes de tentar criar outra cobrança.

---

## 🔄 Fluxo de pagamentos

1. **Cadastro e login:** o usuário obtém o token para acessar apenas suas cobranças.
2. **Criação:** a API valida o pedido, salva uma tentativa e solicita o PIX à Pagsmile. O valor é recebido em centavos.
3. **Resposta:** o código PIX é devolvido quando disponível. `PENDING` significa que o pagamento ainda não foi confirmado.
4. **Acompanhamento:** listar e consultar leem o banco local. A rota `/sync` consulta a Pagsmile, confere valor, moeda e referências e atualiza o registro.
5. **Notificação:** com o webhook habilitado, uma notificação assinada dispara essa mesma conferência. O servidor só responde `success` após concluir o processamento.

Uma chave de idempotência repetida com os mesmos dados reutiliza a cobrança. Com dados diferentes, retorna 409. Em timeout de criação, a tentativa permanece salva como `UNKNOWN`: consulte/sincronize o mesmo ID. Um resultado `SUCCESS` confirmado na consulta vira `PAID`; uma resposta pendente antiga não desfaz essa confirmação. O sandbox não aprova o pagamento apenas porque você chamou `/sync`.

## 📬 Usar no Postman

Importe [ServicePay.postman_collection.json](docs/postman/ServicePay.postman_collection.json) pelo botão **Import** do Postman.

1. Nas variáveis da coleção, confirme `baseUrl=http://localhost:3000` e preencha `name`, `email` e `password` (12–128 caracteres).
2. Execute **Auth → Cadastrar usuário** uma vez; depois **Fazer login**. O login salva `accessToken` automaticamente.
3. Execute **Payments → Criar cobrança PIX**. A resposta salva `paymentId` para consulta e sincronização.
4. Use a listagem ou a consulta individual; mantenha `idempotencyKey` ao repetir o mesmo pedido. Troque-a somente para uma nova cobrança.
5. Ao terminar, use **Sessão → Encerrar sessão**.

A pasta **Webhook** é opcional e manual: exige assinatura do corpo exato e não é necessária para executar o fluxo acima. A coleção não gera essa assinatura. Não execute todas as pastas automaticamente nem exporte a coleção com senhas e tokens preenchidos.

## 🧪 Testes

```powershell
npm test
```

A suíte local não precisa do banco ou das credenciais da Pagsmile. O build limpa `dist` antes de compilar, evitando testes antigos deixados após uma troca de branch.

Se estiver numa `master` local desatualizada, com suas alterações salvas em commits, atualize antes de testar:

```powershell
git switch master
git pull --ff-only origin master
npm ci
npm test
```

O teste com banco real é separado (`npm run test:integration`) e exige `AUTH_TEST_DATABASE_URL` apontando para um banco dedicado chamado `servicepay_auth_test`. Sem essa variável, ele aparece como ignorado (SKIP). Não use seu banco de demonstração.

## 🤖 Uso de IA

ChatGPT/Codex foi utilizado como apoio na interpretação do desafio, elaboração de um guia, exemplos de implementação, investigação de erros e escrita do README.
