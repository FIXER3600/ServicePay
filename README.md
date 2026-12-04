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
git clone --branch chore/organizar-etapas-iniciais https://github.com/FIXER3600/ServicePay.git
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

## 🧪 Testes

```powershell
npm test
```

## 🤖 Uso de IA

ChatGPT/Codex foi utilizado como apoio na interpretação do desafio, elaboração de um guia, exemplos de implementação, investigação de erros e escrita do README.
