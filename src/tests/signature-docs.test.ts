import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifyPagsmileSignature } from "../webhooks/pagsmile-signature";
import { makeOpenapi } from "../docs/swagger";
const now = 1796400000;
const body = Buffer.from('{"example":true}');
const secret = 'segredo-de-teste';
const signature = createHmac('sha256', secret).update(body).digest('hex');

test("assinatura válida usa o corpo bruto sem prefixo de timestamp", () => {
  assert.doesNotThrow(() => verifyPagsmileSignature(body, `t=${now},v2=${signature}`, secret, 86400, now));
});
for (const header of [undefined, `t=${now},v2=abc`, `t=${now - 90000},v2=${signature}`,
  `t=${now + 500},v2=${signature}`, `t=${now},t=${now},v2=${signature}`]) {
  test(`rejeita header inválido: ${header?.slice(0, 35)}`, () => {
    assert.throws(() => verifyPagsmileSignature(body, header, secret, 86400, now));
  });
}
test("OpenAPI contém as rotas e todas as referências locais são resolvíveis", () => {
  const doc = makeOpenapi(true) as Record<string, unknown>;
  function walk(value: unknown): void {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (key === '$ref' && typeof child === 'string' && child.startsWith('#/')) {
        let resolved: unknown = doc;
        for (const part of child.slice(2).split('/')) {
          assert.ok(resolved && typeof resolved === 'object');
          resolved = (resolved as Record<string, unknown>)[part];
        }
        assert.notEqual(resolved, undefined, child);
      } else walk(child);
    }
  }
  walk(doc);
  const paths = doc.paths as Record<string, unknown>;
  assert.ok(paths['/api/payments']); assert.ok(paths['/api/payments/{id}']);
  assert.ok(paths['/api/payments/{id}/sync']); assert.ok(paths['/api/webhooks/pagsmile']);
});
