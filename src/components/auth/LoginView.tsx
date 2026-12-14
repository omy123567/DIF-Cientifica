import React, { useState } from 'react';
import {
  User,
  ArrowRight,
  ShieldCheck,
  KeyRound,
  AlertCircle,
  Smartphone,
  ArrowLeft,
  Laptop
} from 'lucide-react';
import { SisPolUser, SisPolDelegacion } from '../../types/sgp';
import { sgpManager, sanitizeClientUser, detectBrowserDeviceLabel } from '../../db/dexieDb';

interface LoginViewProps {
  onLoginSuccess: (user: SisPolUser) => void;
  delegaciones: SisPolDelegacion[];
}

export const LoginView: React.FC<LoginViewProps> = ({ onLoginSuccess }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Step 2 (2FA Google Authenticator)
  const [twoFactorState, setTwoFactorState] = useState<{
    challengeToken: string;
    username: string;
    nombreApellido: string;
    trustedDeviceExpired: boolean;
  } | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [trustDevice, setTrustDevice] = useState(true);
  const [deviceLabel, setDeviceLabel] = useState(() => detectBrowserDeviceLabel());

  const finalizeUserLogin = (rawUser: SisPolUser) => {
    const safeUser = sanitizeClientUser(rawUser);
    if (typeof safeUser.allowedModules === 'string') {
      try { safeUser.allowedModules = JSON.parse(safeUser.allowedModules); } catch { safeUser.allowedModules = []; }
    }
    if (typeof safeUser.allowedDelegacionIds === 'string') {
      try { safeUser.allowedDelegacionIds = JSON.parse(safeUser.allowedDelegacionIds); } catch { safeUser.allowedDelegacionIds = [safeUser.delegacionId || 1]; }
    }
    localStorage.setItem('sispol_current_user', JSON.stringify(safeUser));
    onLoginSuccess(safeUser);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim()) {
      setError('Por favor ingrese su usuario.');
      return;
    }
    if (!password.trim()) {
      setError('Por favor ingrese su contraseña.');
      return;
    }

    setIsSubmitting(true);
    const cleanUser = username.trim();
    const cleanPass = password.trim();

    try {
      const result = await sgpManager.authenticate(cleanUser, cleanPass);

      if (result.requires2FA && result.challengeToken) {
        setTwoFactorState({
          challengeToken: result.challengeToken,
          username: result.username || cleanUser,
          nombreApellido: result.nombreApellido || '',
          trustedDeviceExpired: Boolean(result.trustedDeviceExpired)
        });
        setTotpCode('');
        setDeviceLabel(detectBrowserDeviceLabel());
        return;
      }

      if (result.error || !result.user) {
        setError(result.error || 'Usuario o credenciales inválidas.');
        return;
      }

      finalizeUserLogin(result.user);
    } catch (err) {
      console.error('Error during authentication:', err);
      setError('Ocurrió un error al procesar el ingreso al sistema.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyTwoFactor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!twoFactorState) return;
    setError(null);

    const cleaned = totpCode.trim();
    if (!cleaned) {
      setError('Ingrese el código de 6 dígitos de Google Authenticator o un código de respaldo.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await sgpManager.verifyTwoFactorLogin(
        twoFactorState.challengeToken,
        cleaned,
        trustDevice,
        deviceLabel
      );
      if (res.error || !res.user) {
        setError(res.error || 'Código de verificación inválido.');
        return;
      }
      finalizeUserLogin(res.user);
    } catch (err) {
      console.error('Error verifying 2FA:', err);
      setError('No se pudo validar el código de verificación.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-slate-950 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(14,165,233,0.15),rgba(255,255,255,0))] p-4 text-slate-100">
      <div className="w-full max-w-md">
        <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl shadow-blue-950/40 space-y-6">
          {/* Official Emblem & Branding */}
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="relative group">
              <div className="absolute -inset-1.5 rounded-full bg-gradient-to-r from-blue-600 via-cyan-400 to-indigo-600 opacity-60 blur-xs group-hover:opacity-100 transition duration-300" />
              <img
                src="/assets/aistudio/DIF-nuevo_5b9e9f84.png"
                alt="Emblema Oficial S.I.S.D.I.F. - División Informática Forense"
                className="relative w-28 h-28 object-contain rounded-full bg-black p-1 shadow-2xl border-2 border-cyan-500/40"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = '/logo-policia-formosa.png';
                }}
              />
            </div>

            <div>
              <span className="text-[11px] font-black tracking-widest text-blue-400 uppercase">
                POLICÍA DE LA PROVINCIA DE FORMOSA
              </span>
              <h1 className="text-2xl font-black text-white tracking-tight mt-1">
                S.I.S.D.I.F.
              </h1>
              <p className="text-xs text-blue-200/90 font-semibold mt-0.5">
                División Informática Forense
              </p>
              <p className="text-[10px] text-slate-400">
                Dirección General Policía Científica • Formosa Capital
              </p>
            </div>
          </div>

          {!twoFactorState ? (
            /* Step 1: Username & Password */
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="flex items-center gap-2 p-3 bg-red-950/60 border border-red-800/80 rounded-xl text-red-200 text-xs animate-in fade-in">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Usuario del Sistema
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <User className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Ingrese su usuario..."
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Contraseña
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Ingrese su contraseña..."
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-bold rounded-xl shadow-lg shadow-blue-600/30 transition-all active:scale-[0.98] cursor-pointer"
              >
                {isSubmitting ? (
                  <span>Validando credenciales...</span>
                ) : (
                  <>
                    <span>Ingresar al Sistema Seguro</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          ) : (
            /* Step 2: Google Authenticator 2FA + Trusted Device */
            <form onSubmit={handleVerifyTwoFactor} className="space-y-4">
              <div className="p-3 bg-blue-950/50 border border-blue-800/70 rounded-xl flex items-center gap-3 text-xs">
                <div className="p-2 bg-blue-600/20 text-blue-400 rounded-lg shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-white truncate">
                    {twoFactorState.nombreApellido || twoFactorState.username}
                  </div>
                  <div className="text-[11px] text-blue-300">
                    Verificación Google Authenticator (@{twoFactorState.username})
                  </div>
                </div>
              </div>

              {twoFactorState.trustedDeviceExpired && (
                <div className="flex items-start gap-2 p-3 bg-amber-950/60 border border-amber-700/70 rounded-xl text-amber-200 text-xs">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    Pasaron más de 7 días sin iniciar sesión en este dispositivo. Ingrese un nuevo código 2FA para revalidarlo.
                  </span>
                </div>
              )}

              {error && (
                <div className="flex items-center gap-2 p-3 bg-red-950/60 border border-red-800/80 rounded-xl text-red-200 text-xs">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Código de 6 dígitos (Google Authenticator) o código de respaldo
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  autoComplete="one-time-code"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.toUpperCase().slice(0, 12))}
                  placeholder="000000"
                  className="w-full px-4 py-3 bg-slate-950 border border-slate-700 rounded-xl text-lg font-mono font-bold tracking-[0.25em] text-center text-white placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="p-3 bg-slate-950/80 border border-slate-800 rounded-xl space-y-2">
                <label className="flex items-start gap-2.5 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={trustDevice}
                    onChange={(e) => setTrustDevice(e.target.checked)}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600"
                  />
                  <span className="text-slate-300 leading-relaxed">
                    <strong className="text-white">Agregar como dispositivo de confianza.</strong> No volverá a pedir 2FA en este equipo salvo que pase <strong>1 semana</strong> sin iniciar sesión.
                  </span>
                </label>

                {trustDevice && (
                  <div className="relative pt-1">
                    <div className="absolute inset-y-0 left-0 top-1 pl-3 flex items-center pointer-events-none text-slate-500">
                      <Laptop className="w-3.5 h-3.5" />
                    </div>
                    <input
                      type="text"
                      maxLength={80}
                      value={deviceLabel}
                      onChange={(e) => setDeviceLabel(e.target.value)}
                      placeholder="Nombre del equipo"
                      className="w-full pl-9 pr-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-slate-200 placeholder-slate-500"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTwoFactorState(null);
                    setError(null);
                    setTotpCode('');
                  }}
                  className="px-3.5 py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Volver</span>
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 flex items-center justify-center gap-2 py-3 px-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-bold rounded-xl shadow-lg shadow-emerald-600/25 transition-all cursor-pointer"
                >
                  {isSubmitting ? (
                    <span>Verificando...</span>
                  ) : (
                    <>
                      <span>Verificar e Ingresar</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* Security footnote */}
          <div className="text-center text-[10px] text-slate-500 flex items-center justify-center gap-1.5 pt-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span>Acceso Oficial Restringido • Servidor Central S.I.S.D.I.F.</span>
          </div>
        </div>
      </div>
    </div>
  );
};
