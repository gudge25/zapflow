import React, { useCallback, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  type Connection,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Plus, Save, Sparkles } from 'lucide-react';
import type { WorkflowItem } from '../types';
import { tr } from '../i18n';
import { nomePadrao } from '../lib/nomes-padrao';

const KIND_VARS: Record<string, { border: string; bg: string }> = {
  trigger: { border: '#111318', bg: 'var(--pastel-menta-soft)' },
  dossier: { border: '#3b82f6', bg: 'var(--pastel-azul-soft)' },
  agent: { border: '#8b5cf6', bg: 'var(--pastel-lilas-soft)' },
  pack: { border: '#f97316', bg: 'var(--pastel-coral-soft)' },
  meeting: { border: '#10b981', bg: 'var(--pastel-menta-soft)' },
  followup: { border: '#eab308', bg: 'var(--pastel-sol-soft)' },
};

function styleNode(n: Node): Node {
  const kind = String((n.data as any)?.kind || 'agent');
  const st = KIND_VARS[kind] || KIND_VARS.agent;
  return {
    ...n,
    style: {
      background: st.bg,
      color: 'var(--tinta-1)',
      border: `1.5px solid ${st.border}`,
      borderRadius: 18,
      padding: '13px 16px',
      fontSize: 13.5,
      fontWeight: 700,
      width: 236,
      boxShadow: 'var(--sombra-card)',
      fontFamily: 'var(--fonte-texto)',
    },
  };
}

export function WorkflowCanvas({
  workflow,
  theme,
  onSave,
}: {
  workflow: WorkflowItem;
  theme: 'light' | 'dark';
  onSave: (nodes: Node[], edges: Edge[]) => Promise<void>;
}) {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(
    // O nome do bloco do fluxo de exemplo aparece no idioma da tela; o original fica guardado para salvar igual.
    (workflow.nodes || []).map((n: Node) => {
      const label = (n.data as any)?.label;
      const mostrado = nomePadrao(label);
      return styleNode({ ...n, data: { ...n.data, label: mostrado, ...(mostrado !== label ? { labelOriginal: label } : {}) } });
    })
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(workflow.edges || []);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onConnect = useCallback(
    (params: Connection) => setEdges((eds) => addEdge({ ...params, animated: true }, eds)),
    [setEdges]
  );

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;

  const addNode = (kind: string, label: string) => {
    const id = 'n_' + Math.random().toString(36).slice(2, 7);
    const newNode = styleNode({
      id,
      type: 'default',
      position: { x: 260 + Math.round(Math.random() * 220), y: 90 + Math.round(Math.random() * 200) },
      data: { label, kind, config: tr('Defina aqui a instrução deste bloco.') },
    });
    setNodes((nds) => [...nds, newNode]);
    setSelectedNodeId(id);
  };

  const updateSelected = (patch: Record<string, string>) => {
    if (!selectedNodeId) return;
    setNodes((nds) =>
      nds.map((n) => (n.id === selectedNodeId ? styleNode({ ...n, data: { ...n.data, ...patch } }) : n))
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      // Bloco padrão com o nome traduzido e não editado volta ao nome original do banco.
      const paraSalvar = nodes.map((n) => {
        const { labelOriginal, ...data } = n.data as Record<string, unknown>;
        if (typeof labelOriginal !== 'string') return n;
        return { ...n, data: { ...data, label: data.label === nomePadrao(labelOriginal) ? labelOriginal : data.label } };
      });
      await onSave(paraSalvar, edges);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`fluxo-wrap ${selectedNode ? 'com-editor' : ''}`}>
      <div style={{ position: 'relative', height: '100%' }}>
        <div className="fluxo-barra">
          <button className="btn" type="button" onClick={() => addNode('agent', tr('Novo Agente IA'))}>
            <Plus size={15} /> {tr('Agente IA')}
          </button>
          <button className="btn" type="button" onClick={() => addNode('pack', tr('Consulta de Nicho'))}>
            <Sparkles size={15} /> {tr('Superpoder')}
          </button>
          <button className="btn" type="button" onClick={() => addNode('meeting', tr('Agendar Meet'))}>
            <Plus size={15} /> {'Meet'}
          </button>
          <button className="btn" type="button" onClick={() => addNode('followup', 'Follow-up')}>
            <Plus size={15} /> Follow-up
          </button>
          <button className="btn btn-acao" type="button" disabled={saving} onClick={handleSave}>
            <Save size={15} /> {saving ? tr('Salvando...') : tr('Salvar fluxograma')}
          </button>
        </div>

        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={(_e, node) => setSelectedNodeId(node.id)}
          onPaneClick={() => setSelectedNodeId(null)}
          fitView
          colorMode={theme}
        >
          <Background gap={24} color="var(--linha-forte)" />
          <Controls />
          <MiniMap nodeStrokeColor="var(--linha-forte)" nodeColor="var(--superficie)" />
        </ReactFlow>
      </div>

      {selectedNode && (
        <aside className="ficha-coluna">
          <div className="folha-titulo">
            <span>{tr('Bloco selecionado')}</span>
            <button className="btn btn-quieto" type="button" onClick={() => setSelectedNodeId(null)}>
              {tr('Fechar')}
            </button>
          </div>
          <div>
            <label className="rotulo">{tr('Título do bloco')}</label>
            <input
              className="input"
              value={String((selectedNode.data as any)?.label || '')}
              onChange={(e) => updateSelected({ label: e.target.value })}
            />
          </div>
          <div>
            <label className="rotulo">{tr('Papel no fluxo')}</label>
            <select
              className="select"
              value={String((selectedNode.data as any)?.kind || 'agent')}
              onChange={(e) => updateSelected({ kind: e.target.value })}
            >
              <option value="trigger">{tr('Gatilho WhatsApp')}</option>
              <option value="dossier">{tr('Estudo / Dossiê')}</option>
              <option value="agent">{tr('Agente IA')}</option>
              <option value="pack">{tr('Superpoder de Nicho')}</option>
              <option value="meeting">{tr('Agenda Google Meet')}</option>
              <option value="followup">{tr('Follow-up / Marketing')}</option>
            </select>
          </div>
          <div>
            <label className="rotulo">{tr('Instrução')}</label>
            <textarea
              className="textarea"
              value={String((selectedNode.data as any)?.config || '')}
              onChange={(e) => updateSelected({ config: e.target.value })}
            />
          </div>
          <button
            className="btn btn-perigo"
            type="button"
            onClick={() => {
              setNodes((nds) => nds.filter((n) => n.id !== selectedNodeId));
              setEdges((eds) => eds.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId));
              setSelectedNodeId(null);
            }}
          >
            {tr('Remover bloco')}
          </button>
        </aside>
      )}
    </div>
  );
}
