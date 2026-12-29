import assert from 'node:assert/strict';
import { pedePreco } from '../server/pede-preco.mjs';

for (const t of [
  'quanto custa?', 'Qual o preço', 'me manda um orçamento',
  'Не працює телефонія, скільки коштує ремонт?', 'Яка ціна?', 'Які у вас ціни', 'Підкажіть вартість',
  'Скільки це вартує?', 'Скиньте прайс', 'Потрібен кошторис', 'Надішліть комерційну пропозицію', 'скільки за годину?',
]) assert.equal(pedePreco(t), true, t);

for (const t of ['Добрий день', 'Дякую за оцінку', 'Це дуже цінний досвід', 'Мої кошти не повернули', 'Скільки вас людей?', 'oi, tudo bem?']) {
  assert.equal(pedePreco(t), false, t);
}
console.log('ok: pedido de preço em português e ucraniano');
