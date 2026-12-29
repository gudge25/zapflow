// Nomes que o próprio ZapFlow grava ao criar a base (unidade, setor, etapas, agentes e fluxo de exemplo).
// No banco ficam em português; na tela aparecem no idioma escolhido. Um nome que a pessoa digitou
// passa igual, mesmo que seja uma palavra que existe no dicionário.
import { tr } from '../i18n';

const PADRAO = new Set([
  // rede
  'Empresa 1',
  'Unidade principal',
  'Sem setor',
  // etapas do funil comercial e da operação
  'Novo',
  'Em análise',
  'Em conversa',
  'Proposta',
  'Reunião',
  'Fechado',
  'Recebido',
  'Em andamento',
  'Pronto / Envio',
  'Concluído',
  // agentes de exemplo
  'Clara · Triagem & SDR',
  'Marcos · Oferta & Proposta',
  'Lia · Follow-up & Marketing',
  'Dr. IA · Triagem & DataJud',
  // fluxo de exemplo
  'Gatilho: Nova mensagem WhatsApp',
  'Qualquer mensagem recebida via Baileys',
  'Estudo do Cliente (Dossiê Vivo)',
  'Extrai dor, orçamento, nicho e intenção',
  'Agente Triagem & SDR',
  'Qualifica e faz match com catálogo',
  'Superpoder de Nicho (DataJud / Nutri / Site)',
  'Executa consulta externa conforme o nicho',
  'Agente Oferta & Proposta',
  'Gera proposta personalizada + checa estoque',
  'Agenda Google Meet',
  'Sugere horário e gera link da reunião',
  'Agente Follow-up (24h)',
  'Retoma conversa com base no dossiê',
  'Lead novo',
  'Nº Processo / URL / Anamnese',
  'Pediu preço / proposta',
  'Qualificado',
  'Sem resposta',
]);

/** Nome para mostrar: traduz só os nomes padrão do ZapFlow; o resto passa como está. */
export function nomePadrao<T extends string | null | undefined>(nome: T): T | string {
  return typeof nome === 'string' && PADRAO.has(nome) ? tr(nome) : nome;
}

export const NOMES_PADRAO: ReadonlySet<string> = PADRAO;
