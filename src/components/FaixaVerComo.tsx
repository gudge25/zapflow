import React, { useState } from 'react';
import { Eye, LogOut } from 'lucide-react';
import { Avatar } from './ui/Kit';
import { sairDoVerComo, useEu } from '../lib/rede';
import { tr } from '../i18n';

/** Faixa fixa enquanto o "ver como" está ligado: de quem é a tela, só leitura, e o botão de sair. */
export function FaixaVerComo() {
  const eu = useEu();
  const [saindo, setSaindo] = useState(false);
  if (!eu.verComo) return null;
  const cargo = eu.permissoes.nivel ? tr('nível {{nivel}}', { nivel: eu.permissoes.nivel }) : '';
  return (
    <div className="vc-faixa" role="status">
      <span className="vc-olho" aria-hidden>
        <Eye size={15} />
      </span>
      <Avatar nome={eu.verComo.nome} id={eu.verComo.id} tamanho={26} />
      <span className="vc-txt">
        <span>
          {tr('Vendo como')} <b>{eu.verComo.nome}</b>
        </span>
        <small>
          {cargo && `${cargo} · `}
          {tr('só leitura: nada que você clicar será gravado')}
        </small>
      </span>
      <button
        className="vc-sair"
        type="button"
        disabled={saindo}
        onClick={() => {
          setSaindo(true);
          sairDoVerComo();
        }}
      >
        <LogOut size={14} /> {tr('Voltar para {{nome}}', { nome: eu.verComo.por.nome.split(' ')[0] })}
      </button>
    </div>
  );
}
