/**
 * @openapi
 * /api/webhooks/pagsmile:
 *   post:
 *     summary: Recebe uma notificação assinada e reconsulta a Pagsmile
 *     tags: [Webhooks]
 *     description: Disponível somente quando o webhook está habilitado. O status do body não confirma pagamento sozinho.
 *     parameters:
 *       - in: header
 *         name: Pagsmile-Signature
 *         required: true
 *         schema:
 *           type: string
 *         description: t=timestamp UNIX,v2=HMAC-SHA256 do corpo bruto
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Notification'
 *     responses:
 *       '200':
 *         description: Consulta e persistência concluídas.
 *         content:
 *           text/plain:
 *             schema:
 *               type: string
 *               example: success
 *       '400':
 *         $ref: '#/components/responses/BadRequest'
 *       '401':
 *         $ref: '#/components/responses/Unauthorized'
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
 */
export const webhookDocumentation = true;