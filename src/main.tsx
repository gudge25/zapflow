import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { BoasVindas } from './components/BoasVindas';
import { Novidades } from './components/Novidades';
import { PrimeiraConta } from './components/PrimeiraConta';
import { DestaqueNaTela } from './components/Destaque';
import './lib/animacoes';
import { instalarUnidadeDaAba } from './lib/unidade-da-aba';
import { instalarIdiomaNaApi } from './lib/idioma-da-api';
// Fontes servidas pelo próprio ZapFlow (sem Google Fonts): funciona offline e não manda o IP de quem usa para terceiros.
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import '@fontsource/ibm-plex-mono/700.css';
import './styles.css';
import './kit.css';

// Antes de qualquer pedido: mensagens da API no idioma da tela e cada aba na unidade que está mostrando.
instalarIdiomaNaApi();
instalarUnidadeDaAba();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
    <Novidades />
    <PrimeiraConta />
    <BoasVindas />
    <DestaqueNaTela />
  </React.StrictMode>
);
