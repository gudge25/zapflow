/**
 * O resultado do envio traz `sent` e `sentViaWhatsApp`: a tela lê o segundo.
 *   NODE_ENV=test ZAPFLOW_TEST_MEMORY=1 node scripts/test-whatsapp-resultado-envio.mjs
 */
import assert from 'node:assert/strict';

if (process.env.NODE_ENV !== 'test' || process.env.ZAPFLOW_TEST_MEMORY !== '1') {
  throw new Error('Execute com NODE_ENV=test ZAPFLOW_TEST_MEMORY=1 para usar o banco isolado em memória.');
}

const { sendWhatsAppTextUnified } = await import('../server/whatsapp-dispatcher.mjs');

const r = await sendWhatsAppTextUnified('5566900000041', 'oi');
assert.equal(r.sent, false);
assert.equal(r.sentViaWhatsApp, false, 'mesmo sem envio, o campo existe');

console.log('✅ Resultado do envio traz sent e sentViaWhatsApp.');
