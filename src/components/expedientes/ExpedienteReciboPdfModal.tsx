import React, { useState } from 'react';
import { X, FileText, CheckSquare, Square, Printer, UserCheck } from 'lucide-react';
import { Expediente, ExpedienteCustomFields, ElementoPeritado } from '../../types/sgp';
import { SgpPaperSize, SgpOrientation } from '../common/PdfPreviewModal';
import {
  ExpedienteReciboFieldsConfig,
  DEFAULT_RECIBO_FIELDS_CONFIG
} from '../../utils/sgpPdfGenerator';

interface ExpedienteReciboPdfModalProps {
  expediente: Expediente | null;
  elementosVinculados: ElementoPeritado[];
  onClose: () => void;
  onGenerate: (
    fieldsConfig: ExpedienteReciboFieldsConfig,
    paperSize: SgpPaperSize,
    orientation: SgpOrientation
  ) => void;
}

const FIELD_OPTIONS: {
  key: keyof ExpedienteReciboFieldsConfig;
  label: string;
  desc: string;
}[] = [
  {
    key: 'datosExpediente',
    label: 'Datos del Expediente y Requerimiento',
    desc: 'N° de expediente, año, fecha de expediente, tipo de requerimiento y plazo.'
  },
  {
    key: 'fechaRecepcionElementos',
    label: 'Recepción o Retiro de Elementos a Peritar',
    desc: 'Constancia de recepción física o fecha programada de retiro de dispositivos.'
  },
  {
    key: 'datosOficio',
    label: 'Datos relacionados al Oficio',
    desc: 'Oficio de origen, tipo, año y letras.'
  },
  {
    key: 'juzgadoDependencia',
    label: 'Juzgado Interviniente y Dependencia',
    desc: 'Órgano judicial requirente y dependencia remitente.'
  },
  {
    key: 'resumenPedido',
    label: 'Resumen Expediente · Pedido y Carátula',
    desc: 'Objeto de pericia y puntos periciales solicitados.'
  },
  {
    key: 'observaciones',
    label: 'Observaciones Generales del Caso',
    desc: 'Notas operativas y aclaraciones de cadena de custodia.'
  },
  {
    key: 'diligenciamientoInforme',
    label: 'Personal Designado e Informe Técnico',
    desc: 'Personal designado, N° de informe técnico, fecha de pericia y tarea.'
  },
  {
    key: 'elementosInformaticos',
    label: 'Detalle de Elementos Informáticos',
    desc: 'Listado con tipo, marca, modelo, serie, IMEI, color y estado físico.'
  },
  {
    key: 'resultadosObservacionesElemento',
    label: 'Resultados y Observaciones por Elemento',
    desc: 'Estado Exitoso/Fallido, conclusión detallada y observaciones técnicas.'
  },
  {
    key: 'personalPolicialInvolucrado',
    label: 'Personal Policial Involucrado',
    desc: 'Datos del efectivo policial si la causa posee marca PPI.'
  },
  {
    key: 'elevacionEntrega',
    label: 'Constancia de Elevación / Devolución',
    desc: 'Estado de elevación, fecha, hora y receptor externo.'
  },
  {
    key: 'constanciasAdjuntas',
    label: 'Imágenes Adjuntas de Oficio y Recibo',
    desc: 'Incrustar copias digitalizadas de oficio o recibo si son imágenes.'
  }
];

export const ExpedienteReciboPdfModal: React.FC<ExpedienteReciboPdfModalProps> = ({
  expediente,
  elementosVinculados,
  onClose,
  onGenerate
}) => {
  const [fields, setFields] = useState<ExpedienteReciboFieldsConfig>({
    ...DEFAULT_RECIBO_FIELDS_CONFIG
  });
  const [paperSize, setPaperSize] = useState<SgpPaperSize>('a4');
  const [orientation, setOrientation] = useState<SgpOrientation>('portrait');

  if (!expediente) return null;

  let custom: ExpedienteCustomFields = {};
  try {
    custom = expediente.customFieldsJson ? JSON.parse(expediente.customFieldsJson) : {};
  } catch {
    custom = {};
  }

  const personalDesignado =
    custom.personalDiligenciamiento ||
    custom.personalACargo ||
    expediente.personalAsignado ||
    'Personal de Turno';

  const toggleField = (key: keyof ExpedienteReciboFieldsConfig) => {
    setFields((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const selectAll = () => {
    setFields({
      datosExpediente: true,
      fechaRecepcionElementos: true,
      datosOficio: true,
      juzgadoDependencia: true,
      resumenPedido: true,
      observaciones: true,
      diligenciamientoInforme: true,
      elementosInformaticos: true,
      resultadosObservacionesElemento: true,
      personalPolicialInvolucrado: true,
      elevacionEntrega: true,
      constanciasAdjuntas: true
    });
  };

  const selectReciboBasico = () => {
    setFields({
      datosExpediente: true,
      fechaRecepcionElementos: true,
      datosOficio: true,
      juzgadoDependencia: true,
      resumenPedido: true,
      observaciones: true,
      diligenciamientoInforme: true,
      elementosInformaticos: true,
      resultadosObservacionesElemento: false,
      personalPolicialInvolucrado: false,
      elevacionEntrega: false,
      constanciasAdjuntas: false
    });
  };

  const selectedCount = Object.values(fields).filter(Boolean).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full my-6 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-blue-600/15 text-blue-600 dark:text-blue-400">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Configurar PDF — Recibo de Entrega para Pericia
              </h3>
              <p className="text-xs text-slate-500 font-mono">
                Expte. N° {expediente.nroExpediente}/{expediente.anio} • {elementosVinculados.length} elemento(s)
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* Recipient highlight */}
          <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 flex items-center gap-3">
            <UserCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            <div className="text-xs text-blue-900 dark:text-blue-200">
              <span className="font-bold block">Personal Designado Receptor de la Pericia:</span>
              <span className="font-semibold">{personalDesignado}</span>
              {custom.informeTecnicoNro && (
                <span className="ml-2 font-mono text-[11px] opacity-80">
                  (Inf. Téc. N° {custom.informeTecnicoNro}/{expediente.anio})
                </span>
              )}
            </div>
          </div>

          {/* Preset shortcuts */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Seleccionar datos a incluir ({selectedCount} de {FIELD_OPTIONS.length})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={selectReciboBasico}
                className="px-2.5 py-1 text-[11px] font-bold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Solo Recibo de Entrega
              </button>
              <button
                type="button"
                onClick={selectAll}
                className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-100"
              >
                Seleccionar Todos
              </button>
            </div>
          </div>

          {/* Checkboxes Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {FIELD_OPTIONS.map((opt) => {
              const checked = fields[opt.key];
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => toggleField(opt.key)}
                  className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-all ${
                    checked
                      ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-300 dark:border-blue-800'
                      : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 opacity-75 hover:opacity-100'
                  }`}
                >
                  {checked ? (
                    <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                      {opt.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      {opt.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Paper Size & Orientation */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Tamaño de Papel
              </label>
              <select
                value={paperSize}
                onChange={(e) => setPaperSize(e.target.value as SgpPaperSize)}
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="a4">A4 · Estándar Oficial</option>
                <option value="legal">Oficio / Legal</option>
                <option value="letter">Carta</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Orientación
              </label>
              <select
                value={orientation}
                onChange={(e) => setOrientation(e.target.value as SgpOrientation)}
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="portrait">Vertical</option>
                <option value="landscape">Horizontal</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={selectedCount === 0}
            onClick={() => onGenerate(fields, paperSize, orientation)}
            className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md disabled:opacity-50"
          >
            <Printer className="w-4 h-4" />
            <span>Generar Vista Preliminar PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
};
