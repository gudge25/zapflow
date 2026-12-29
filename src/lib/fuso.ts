// Fuso da operação, informado pelo servidor no bootstrap.
let fuso = 'America/Sao_Paulo';
export const definirFuso = (tz?: string) => {
  if (tz) fuso = tz;
};
export const fusoDaOperacao = () => fuso;
