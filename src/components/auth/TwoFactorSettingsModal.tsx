import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  ShieldCheck,
  Smartphone,
  QrCode,
  Copy,
  Check,
  AlertCircle,
  Laptop,
  Trash2,
  Plus,
  KeyRound,
  ShieldOff,
  Clock
} from 'lucide-react';
import { SisPolUser, TrustedDeviceInfo } from '../../types/sgp';
import { sgpManager, sanitizeClientUser, detectBrowserDeviceLabel } from '../../db/dexieDb';

interface TwoFactorSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: SisPolUser;
  onUserUpdated: (updatedUser: SisPolUser) => void;
}

export const TwoFactorSettingsModal: React.FC<TwoFactorSettingsModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onUserUpdated
}) => {
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [totpEnabled, setTotpEnabled] = useState<boolean>(Boolean(currentUser.totpEnabled));
  const [backupCodesRemaining, setBackupCodesRemaining] = useState<number>(0);
  const [trustedDevices, setTrustedDevices] = useState<TrustedDeviceInfo[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Setup state
  const [setupData, setSetupData] = useState<{ qrDataUrl: string; manualSecret: string } | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [enablePassword, setEnablePassword] = useState('');
  const [enableCode, setEnableCode] = useState('');
  const [trustOnEnable, setTrustOnEnable] = useState(true);
  const [enableDeviceLabel, setEnableDeviceLabel] = useState(() => detectBrowserDeviceLabel());
  const [newBackupCodes, setNewBackupCodes] = useState<string[] | null>(null);
  const [copiedBackup, setCopiedBackup] = useState(false);

  // Add current trusted device state
  const [showAddDeviceForm, setShowAddDeviceForm] = useState(false);
  const [addDeviceLabel, setAddDeviceLabel] = useState(() => detectBrowserDeviceLabel());
  const [addDeviceCode, setAddDeviceCode] = useState('');

  // Disable 2FA state
  const [showDisableForm, setShowDisableForm] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false);

  const [submitting, setSubmitting] = useState(false);

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    setError(null);
    try {
      const status = await sgpManager.getTwoFactorStatus(currentUser.username);
      setTotpEnabled(status.totpEnabled);
      setBackupCodesRemaining(status.backupCodesRemaining);
      setTrustedDevices(status.trustedDevices || []);
    } catch (err: any) {
      setError(err?.message || 'No se pudo cargar la configuración de 2FA.');
    } finally {
      setLoadingStatus(false);
    }
  }, [currentUser.username]);

  useEffect(() => {
    if (isOpen) {
      fetchStatus();
      setError(null);
      setFeedback(null);
      setSetupData(null);
      setNewBackupCodes(null);
      setShowAddDeviceForm(false);
      setShowDisableForm(false);
      setConfirmRevokeAll(false);
      setEnablePassword('');
      setEnableCode('');
      setAddDeviceCode('');
      setDisablePassword('');
      setDisableCode('');
      setEnableDeviceLabel(detectBrowserDeviceLabel());
      setAddDeviceLabel(detectBrowserDeviceLabel());
    }
  }, [isOpen, fetchStatus]);

  if (!isOpen) return null;

  const syncUserTotpFlag = (enabled: boolean) => {
    const updated = sanitizeClientUser({ ...currentUser, totpEnabled: enabled });
    try {
      localStorage.setItem('sispol_current_user', JSON.stringify(updated));
    } catch {}
    onUserUpdated(updated);
  };

  const handleStartSetup = async () => {
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      const data = await sgpManager.setupTwoFactor();
      setSetupData({ qrDataUrl: data.qrDataUrl, manualSecret: data.manualSecret });
    } catch (err: any) {
      setError(err?.message || 'Error al generar el código QR.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEnableSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!enablePassword || !enableCode.trim()) {
      setError('Ingrese su contraseña actual y el código de 6 dígitos de Google Authenticator.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await sgpManager.enableTwoFactor(
        currentUser.username,
        enablePassword,
        enableCode.trim(),
        trustOnEnable,
        enableDeviceLabel
      );
      setNewBackupCodes(res.backupCodes);
      setSetupData(null);
      setEnablePassword('');
      setEnableCode('');
      setTotpEnabled(true);
      syncUserTotpFlag(true);
      await fetchStatus();
      setFeedback('Google Authenticator activado correctamente.');
    } catch (err: any) {
      setError(err?.message || 'No se pudo activar Google Authenticator.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddCurrentDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (!addDeviceCode.trim()) {
      setError('Ingrese el código actual de 6 dígitos de Google Authenticator.');
      return;
    }
    setSubmitting(true);
    try {
      await sgpManager.trustCurrentDevice(currentUser.username, addDeviceCode.trim(), addDeviceLabel);
      setAddDeviceCode('');
      setShowAddDeviceForm(false);
      await fetchStatus();
      setFeedback('Dispositivo de confianza agregado. No solicitará 2FA salvo que pase más de 1 semana sin ingresar.');
    } catch (err: any) {
      setError(err?.message || 'No se pudo registrar el dispositivo.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokeOne = async (dev: TrustedDeviceInfo) => {
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      await sgpManager.revokeTrustedDevice(dev.id, currentUser.username, dev.isCurrent);
      await fetchStatus();
      setFeedback(`Dispositivo "${dev.deviceLabel}" revocado.`);
    } catch (err: any) {
      setError(err?.message || 'Error al revocar el dispositivo.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokeAll = async () => {
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      await sgpManager.revokeAllTrustedDevices(currentUser.username);
      setConfirmRevokeAll(false);
      await fetchStatus();
      setFeedback('Todos los dispositivos de confianza fueron revocados.');
    } catch (err: any) {
      setError(err?.message || 'Error al revocar dispositivos.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDisableSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (!disablePassword || !disableCode.trim()) {
      setError('Ingrese su contraseña actual y un código de Google Authenticator o respaldo.');
      return;
    }
    setSubmitting(true);
    try {
      await sgpManager.disableTwoFactor(
        currentUser.username,
        disablePassword,
        disableCode.trim()
      );
      setTotpEnabled(false);
      setShowDisableForm(false);
      setDisablePassword('');
      setDisableCode('');
      setNewBackupCodes(null);
      syncUserTotpFlag(false);
      await fetchStatus();
      setFeedback('Verificación en dos pasos desactivada.');
    } catch (err: any) {
      setError(err?.message || 'No se pudo desactivar el 2FA.');
    } finally {
      setSubmitting(false);
    }
  };

  const formatDateTime = (val: number | string) => {
    try {
      return new Date(val).toLocaleString('es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return '-';
    }
  };

  const hasCurrentDeviceTrusted = trustedDevices.some((d) => d.isCurrent);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className={`p-2 rounded-xl ${totpEnabled ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-blue-500/10 text-blue-600 dark:text-blue-400'}`}>
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Google Authenticator (2FA) y Dispositivos
                </h3>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    totpEnabled
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-500/30'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {totpEnabled ? 'ACTIVO' : 'INACTIVO'}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Cuenta: {currentUser.username} ({currentUser.nombreApellido})
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 rounded-xl text-red-600 dark:text-red-300 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {feedback && (
          <div className="flex items-center gap-2 p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 rounded-xl text-emerald-700 dark:text-emerald-300 text-xs">
            <Check className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        {/* Newly generated Backup Codes banner */}
        {newBackupCodes && newBackupCodes.length > 0 && (
          <div className="p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/60 rounded-xl space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-800 dark:text-amber-300">
                Códigos de Respaldo de Un Solo Uso (guárdelos en lugar seguro)
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(newBackupCodes.join('\n')).catch(() => {});
                  setCopiedBackup(true);
                  setTimeout(() => setCopiedBackup(false), 2000);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-800 dark:text-amber-200 rounded-lg"
              >
                {copiedBackup ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedBackup ? 'Copiados' : 'Copiar'}</span>
              </button>
            </div>
            <p className="text-[11px] text-amber-700 dark:text-amber-300/90">
              Si extravía su teléfono, cada uno de estos códigos permite ingresar una vez. No volverán a mostrarse.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {newBackupCodes.map((c) => (
                <div
                  key={c}
                  className="font-mono text-xs font-bold text-center py-1.5 px-2 bg-white dark:bg-slate-900 border border-amber-300/80 dark:border-amber-800 rounded-lg text-slate-900 dark:text-amber-200"
                >
                  {c}
                </div>
              ))}
            </div>
          </div>
        )}

        {loadingStatus && !setupData ? (
          <div className="py-8 text-center text-xs text-slate-500">Cargando estado de seguridad...</div>
        ) : !totpEnabled ? (
          /* Inactive 2FA Setup Flow */
          <div className="space-y-4">
            {!setupData ? (
              <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl space-y-3">
                <div className="flex items-start gap-3">
                  <QrCode className="w-6 h-6 text-blue-500 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    <p className="font-bold text-slate-900 dark:text-white">
                      Proteja su cuenta con Google Authenticator
                    </p>
                    <p>
                      Al activar la verificación en dos pasos, cada vez que inicie sesión desde un equipo nuevo se le pedirá un código de 6 dígitos generado en su celular.
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Podrá registrar equipos como <strong>Dispositivos de Confianza</strong>: no le volverán a pedir 2FA mientras inicie sesión al menos una vez cada 7 días.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleStartSetup}
                  disabled={submitting}
                  className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-xs flex items-center justify-center gap-2"
                >
                  <QrCode className="w-4 h-4" />
                  <span>{submitting ? 'Generando clave...' : 'Configurar Google Authenticator'}</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleEnableSubmit} className="space-y-4">
                <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl flex flex-col sm:flex-row items-center gap-4">
                  <img
                    src={setupData.qrDataUrl}
                    alt="Código QR para Google Authenticator"
                    className="w-40 h-40 rounded-xl bg-white p-2 border border-slate-200 shrink-0"
                  />
                  <div className="space-y-2 text-xs">
                    <p className="font-bold text-slate-900 dark:text-white">
                      1. Escanee el código QR con Google Authenticator
                    </p>
                    <p className="text-slate-600 dark:text-slate-300">
                      Si no puede escanear la cámara, copie e ingrese manualmente esta clave en la aplicación:
                    </p>
                    <div className="flex items-center gap-2">
                      <code className="px-2.5 py-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg font-mono text-[11px] font-bold tracking-wider break-all select-all">
                        {setupData.manualSecret}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(setupData.manualSecret).catch(() => {});
                          setCopiedSecret(true);
                          setTimeout(() => setCopiedSecret(false), 1800);
                        }}
                        className="p-2 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 rounded-lg shrink-0"
                        title="Copiar clave manual"
                      >
                        {copiedSecret ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      2. Su contraseña actual
                    </label>
                    <input
                      type="password"
                      required
                      autoComplete="current-password"
                      value={enablePassword}
                      onChange={(e) => setEnablePassword(e.target.value)}
                      placeholder="Contraseña actual"
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      3. Código de 6 dígitos
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      maxLength={6}
                      value={enableCode}
                      onChange={(e) => setEnableCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono tracking-widest text-center font-bold"
                    />
                  </div>
                </div>

                <div className="p-3 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 rounded-xl space-y-2">
                  <label className="flex items-start gap-2.5 cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={trustOnEnable}
                      onChange={(e) => setTrustOnEnable(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-600"
                    />
                    <span className="text-slate-700 dark:text-slate-200">
                      <strong>Agregar este equipo como dispositivo de confianza</strong> (no volverá a pedir 2FA mientras inicie sesión al menos 1 vez cada 7 días).
                    </span>
                  </label>
                  {trustOnEnable && (
                    <input
                      type="text"
                      maxLength={80}
                      value={enableDeviceLabel}
                      onChange={(e) => setEnableDeviceLabel(e.target.value)}
                      placeholder="Nombre identificatorio del equipo (ej: PC Guardia)"
                      className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs"
                    />
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setSetupData(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-xl shadow-xs"
                  >
                    {submitting ? 'Verificando...' : 'Confirmar y Activar 2FA'}
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : (
          /* Active 2FA & Trusted Devices Management */
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3.5 bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-900/50 rounded-xl text-xs">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div>
                  <div className="font-bold text-emerald-900 dark:text-emerald-200">
                    Google Authenticator Activo
                  </div>
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    Códigos de respaldo disponibles: <strong>{backupCodesRemaining}</strong>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDisableForm(!showDisableForm)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-bold text-red-600 dark:text-red-400 hover:bg-red-100/70 dark:hover:bg-red-950/50 rounded-lg border border-red-300/60 dark:border-red-800/60"
              >
                <ShieldOff className="w-3.5 h-3.5" />
                <span>Desactivar 2FA</span>
              </button>
            </div>

            {showDisableForm && (
              <form
                onSubmit={handleDisableSubmit}
                className="p-4 bg-red-50/60 dark:bg-red-950/20 border border-red-200 dark:border-red-900/50 rounded-xl space-y-3"
              >
                <div className="text-xs font-bold text-red-700 dark:text-red-300">
                  Confirmar desactivación de Google Authenticator
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="password"
                    required
                    value={disablePassword}
                    onChange={(e) => setDisablePassword(e.target.value)}
                    placeholder="Contraseña actual"
                    className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={disableCode}
                    onChange={(e) => setDisableCode(e.target.value)}
                    placeholder="Código 2FA (6 dígitos) o respaldo"
                    className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowDisableForm(false)}
                    className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 rounded-lg"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-3 py-1.5 text-xs font-bold bg-red-600 hover:bg-red-700 text-white rounded-lg disabled:opacity-50"
                  >
                    {submitting ? 'Procesando...' : 'Desactivar'}
                  </button>
                </div>
              </form>
            )}

            {/* Trusted Devices Section */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Laptop className="w-4 h-4 text-blue-500" />
                    <span>Dispositivos de Confianza ({trustedDevices.length})</span>
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    No solicitan código 2FA al iniciar sesión. Si no ingresa durante <strong>7 días</strong> desde un equipo, volverá a pedir 2FA.
                  </p>
                </div>

                {!hasCurrentDeviceTrusted && (
                  <button
                    type="button"
                    onClick={() => setShowAddDeviceForm(!showAddDeviceForm)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Agregar este equipo</span>
                  </button>
                )}
              </div>

              {showAddDeviceForm && !hasCurrentDeviceTrusted && (
                <form
                  onSubmit={handleAddCurrentDevice}
                  className="p-3 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 rounded-xl space-y-2.5"
                >
                  <div className="text-[11px] font-bold text-blue-800 dark:text-blue-200">
                    Registrar este equipo actual como dispositivo de confianza
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      maxLength={80}
                      value={addDeviceLabel}
                      onChange={(e) => setAddDeviceLabel(e.target.value)}
                      placeholder="Nombre del equipo"
                      className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs"
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={addDeviceCode}
                      onChange={(e) => setAddDeviceCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="Código 2FA de 6 dígitos"
                      className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono text-center font-bold"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddDeviceForm(false)}
                      className="px-3 py-1 text-[11px] text-slate-600 dark:text-slate-400"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-3 py-1 text-[11px] font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50"
                    >
                      Confirmar dispositivo
                    </button>
                  </div>
                </form>
              )}

              {trustedDevices.length === 0 ? (
                <div className="py-4 text-center text-xs text-slate-500 bg-slate-50 dark:bg-slate-800/40 rounded-xl">
                  No tiene dispositivos de confianza registrados.
                </div>
              ) : (
                <div className="space-y-2">
                  {trustedDevices.map((dev) => (
                    <div
                      key={dev.id}
                      className="flex items-center justify-between gap-3 p-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/70 rounded-xl text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 dark:text-white truncate">
                            {dev.deviceLabel}
                          </span>
                          {dev.isCurrent && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                              Este equipo
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                          <span>IP: {dev.ipAddress || '-'}</span>
                          <span>Último ingreso: {formatDateTime(dev.lastUsedAt)}</span>
                          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                            <Clock className="w-3 h-3" />
                            Caduca por inactividad: {formatDateTime(dev.expiresAt)}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRevokeOne(dev)}
                        disabled={submitting}
                        className="p-2 text-red-500 hover:bg-red-100 dark:hover:bg-red-950/50 rounded-lg shrink-0"
                        title="Revocar este dispositivo"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}

                  {trustedDevices.length > 1 && (
                    <div className="flex justify-end pt-1">
                      {!confirmRevokeAll ? (
                        <button
                          type="button"
                          onClick={() => setConfirmRevokeAll(true)}
                          className="text-[11px] font-semibold text-red-500 hover:text-red-600"
                        >
                          Revocar todos los dispositivos
                        </button>
                      ) : (
                        <div className="flex items-center gap-2 text-[11px]">
                          <span className="text-slate-500">¿Revocar todos?</span>
                          <button
                            type="button"
                            onClick={handleRevokeAll}
                            disabled={submitting}
                            className="px-2.5 py-1 bg-red-600 text-white font-bold rounded-lg"
                          >
                            Sí, revocar todos
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeAll(false)}
                            className="px-2 py-1 text-slate-500"
                          >
                            Cancelar
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
