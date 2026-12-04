/**
 * @openapi
 * /health:
 *   get:
 *     summary: Verifica se o processo HTTP está respondendo
 *     tags: [Health]
 *     responses:
 *       '200':
 *         description: Servidor disponível; não é uma consulta de saúde ao provedor.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: ok
 * /api/payments:
 *   get:
 *     summary: Lista as cobranças locais, da mais recente para a mais antiga
 *     description: Não consulta a Pagsmile. Não há filtro de status; inclui pendentes e concluídas.
 *     tags: [Payments]
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 1000000
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 100
 *           default: 20
 *     responses:
 *       '200':
 *         description: Página de cobranças; data pode ser um array vazio.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PaymentList'
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '413':
 *         $ref: '#/components/responses/TooLarge'
 *       '415':
 *         $ref: '#/components/responses/UnsupportedMedia'
 *       '422':
 *         $ref: '#/components/responses/Invalid'
 *       '500':
 *         $ref: '#/components/responses/Internal'
 *   post:
 *     summary: Cria uma cobrança PIX no sandbox
 *     tags: [Payments]
 *     parameters:
 *       - $ref: '#/components/parameters/IdempotencyKey'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreatePaymentInput'
 *     responses:
 *       '200':
 *         $ref: '#/components/responses/Payment'
 *       '201':
 *         $ref: '#/components/responses/Created'
 *       '202':
 *         $ref: '#/components/responses/Accepted'
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '409':
 *         $ref: '#/components/responses/Conflict'
 *       '413':
 *         $ref: '#/components/responses/TooLarge'
 *       '415':
 *         $ref: '#/components/responses/UnsupportedMedia'
 *       '422':
 *         $ref: '#/components/responses/Invalid'
 *       '500':
 *         $ref: '#/components/responses/Internal'
 * /api/payments/{id}:
 *   get:
 *     summary: Consulta o registro local, sem acessar a Pagsmile
 *     tags: [Payments]
 *     parameters:
 *       - $ref: '#/components/parameters/PaymentId'
 *     responses:
 *       '200':
 *         $ref: '#/components/responses/Payment'
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 *       '413':
 *         $ref: '#/components/responses/TooLarge'
 *       '415':
 *         $ref: '#/components/responses/UnsupportedMedia'
 *       '422':
 *         $ref: '#/components/responses/Invalid'
 *       '500':
 *         $ref: '#/components/responses/Internal'
 * /api/payments/{id}/sync:
 *   post:
 *     summary: Consulta a Pagsmile e reconcilia o registro salvo
 *     description: Não exige body. Não cria nova cobrança nem simula aprovação.
 *     tags: [Payments]
 *     parameters:
 *       - $ref: '#/components/parameters/PaymentId'
 *     responses:
 *       '200':
 *         $ref: '#/components/responses/Payment'
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '404':
 *         $ref: '#/components/responses/NotFound'
 *       '409':
 *         $ref: '#/components/responses/Conflict'
 *       '413':
 *         $ref: '#/components/responses/TooLarge'
 *       '415':
 *         $ref: '#/components/responses/UnsupportedMedia'
 *       '422':
 *         $ref: '#/components/responses/Invalid'
 *       '500':
 *         $ref: '#/components/responses/Internal'
 *       '502':
 *         $ref: '#/components/responses/Provider'
 *       '504':
 *         $ref: '#/components/responses/Timeout'
 * /openapi.json:
 *   get:
 *     summary: Entrega a especificação OpenAPI
 *     responses:
 *       '200':
 *         description: Documento OpenAPI em JSON.
 * /docs/:
 *   get:
 *     summary: Abre a interface Swagger UI
 *     responses:
 *       '200':
 *         description: Página HTML da documentação interativa.
 */
export const paymentsDocumentation = true;