# ServicePay

API para criar, listar e acompanhar cobranças PIX pelo sandbox da Pagsmile. Cada usuário acessa apenas suas próprias cobranças.

## Tecnologias

Node.js, TypeScript, Express, PostgreSQL 17, Docker, TypeORM, Zod e Swagger. Requisições externas com `fetch` nativo.

## Configuração

Tenha Node.js com npm, Docker Desktop iniciado e credenciais de sandbox da Pagsmile. Os comandos abaixo usam PowerShell, na pasta do projeto.

```powershell
npm ci
Copy-Item .env.example .env
```

Se já tiver um `.env`, mantenha suas configurações. Preencha-o com os valores do seu ambiente:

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

A porta do banco no Compose é **5434**. Use credenciais de sandbox e não envie o `.env` para o Git.

A Pagsmile exige uma URL pública para notificações. Para desenvolvimento, você pode usar `ngrok http 3000` e acrescentar `/api/webhooks/pagsmile` ao endereço HTTPS recebido. Substitua o exemplo acima pelo endereço real.

Para receber notificações, preencha `PAGSMILE_WEBHOOK_SECRET` com a chave de assinatura do dashboard e altere `PAGSMILE_WEBHOOK_ENABLED` para `true`. Mantenha a API e o túnel abertos.

## Executar

```powershell
docker compose up -d
docker compose ps
```

Quando o banco estiver saudável (`healthy`):

```powershell
npm run migration:run
npm start
```

Abra o [Swagger](http://localhost:3000/docs/) para usar a API. Após alterar o código, execute `npm run build` e reinicie com `npm start`.

## Como usar

No Swagger:

1. Em **Auth**, use `POST /api/auth/register` para cadastrar nome, e-mail e senha de 12 a 128 caracteres.
2. Use `POST /api/auth/login` com e-mail e senha.
3. Copie o `accessToken`, clique em **Authorize** e cole somente o token.
4. Em **Payments**, crie, liste, consulte ou sincronize suas cobranças.

O token vale por 24 horas. Use `POST /api/auth/logout` para encerrar a sessão. Fora do Swagger, envie `Authorization: Bearer SEU_TOKEN` nas requisições de pagamentos.

### Criar um PIX

Em `POST /api/payments`, informe uma `Idempotency-Key`, como `minha-cobranca-001`, e este corpo com dados fictícios:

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

`1201` representa **R$ 12,01**. Reutilize a mesma chave ao repetir o mesmo pedido; use outra somente para uma nova cobrança.

### Consultar cobranças

| Operação | Rota |
| --- | --- |
| Listar suas cobranças | `GET /api/payments?page=1&limit=20` |
| Consultar uma cobrança | `GET /api/payments/:id` |
| Atualizar o estado pela Pagsmile | `POST /api/payments/:id/sync` |

Use o `id` retornado pela criação ou listagem. A listagem mostra as mais recentes primeiro e aceita até 100 itens por página.

`PENDING` significa que o pagamento ainda está pendente. Se receber `UNKNOWN` ou HTTP 202, guarde o ID e sincronize antes de tentar criar outra cobrança.

Cobranças anteriores à implementação da autenticação foram preservadas, mas não aparecem nas contas novas porque não têm usuário associado.

## Testes

```powershell
npm test
```

## Uso de IA

ChatGPT/Codex foi utilizado como apoio na interpretação do desafio, elaboração de um guia, exemplos de implementação, investigação de erros e escrita do README.
