'use client';

import { useState, useEffect, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase, isSupabaseConfigured } from '@/lib/supabase/client';
import { useI18n } from '@/lib/i18n/LanguageContext';
import { useUser } from '@/lib/auth/UserContext';
import { Logo } from '@/components/Logo';
import { EnergyLoadingBar } from '@/components/EnergyLoadingBar';
import { LogIn, Mail, Lock, AlertCircle, QrCode, RefreshCw, Upload, KeyRound, Anchor } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '@/lib/utils';

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, language, setLanguage } = useI18n();
  const { refreshProfile } = useUser();
  const [loginType, setLoginType] = useState<'staff' | 'aluno'>('staff');
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // QR Reader state
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanSuccess, setScanSuccess] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const qrFileInputRef = useRef<HTMLInputElement | null>(null);
  const requestRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (searchParams) {
      if (searchParams.get('blocked') === 'true') {
        setError('Seu acesso foi encerrado porque sua turma foi concluída. Em caso de dúvidas, procure a administração.');
        setLoginType('aluno');
      } else {
        const codeParam = searchParams.get('code') || searchParams.get('accessCode') || searchParams.get('codigo');
        const passParam = searchParams.get('password') || searchParams.get('pass') || searchParams.get('senha') || '123';
        if (codeParam) {
          setLoginType('aluno');
          setAccessCode(codeParam.trim().toUpperCase());
          setPassword(passParam.trim());
          
          // Self-executing login function to avoid block loading order issues
          const autoLogin = async () => {
            setLoading(true);
            setError(null);
            try {
              const response = await fetch('/api/auth/student-login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                  accessCode: codeParam.trim().toUpperCase(), 
                  password: passParam.trim(),
                  isQrCode: true 
                })
              });
              
              const data = await response.json();
              if (!response.ok || data.error) {
                throw new Error(data.error || 'Erro ao realizar login.');
              }

              // Garante que nenhuma sessão anterior colida
              await supabase.auth.signOut({ scope: 'local' }).catch(() => {});

              if (data.authType === 'magiclink' && data.tokenHash) {
                const { error: otpError } = await supabase.auth.verifyOtp({
                  token_hash: data.tokenHash,
                  type: 'magiclink',
                });
                if (otpError) throw otpError;
              } else {
                const { error: signInError } = await supabase.auth.signInWithPassword({
                  email: data.email,
                  password: data.password
                });
                if (signInError) throw signInError;
              }

              await refreshProfile();
              window.location.href = '/dashboard';
            } catch (err: any) {
              console.error('[QR AutoLogin Error]:', err);
              setError(err.message || 'Erro ao realizar login automático via QR Code.');
            } finally {
              setLoading(false);
            }
          };
          autoLogin();
        }
      }
    }
  }, [searchParams, router, refreshProfile]);

  // Clean raw media stream when unmounting
  useEffect(() => {
    return () => {
      if (requestRef.current) {
        cancelAnimationFrame(requestRef.current);
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  const startScan = async () => {
    setIsScanning(true);
    setScanError(null);
    setScanSuccess(null);
    setError(null);

    // Minor delay to ensure component and dynamic ref mounts in the DOM
    setTimeout(async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' }
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.setAttribute('playsinline', 'true');
          await videoRef.current.play().catch(() => {});
          requestRef.current = requestAnimationFrame(tick);
        }
      } catch (err: any) {
        console.error('[Camera Access Error]:', err);
        const errMsg = err?.message || '';
        const errName = err?.name || '';
        if (errName === 'NotAllowedError' || errMsg.toLowerCase().includes('not allowed') || errMsg.toLowerCase().includes('permission')) {
          setScanError('Acesso bloqueado pelo navegador. Use "Enviar Imagem do QR Code" abaixo ou abra o aplicativo em nova aba para usar a câmera.');
        } else {
          setScanError('Câmera indisponível ou permissão negada. Você pode enviar a foto do QR Code ou digitar o código individual.');
        }
      }
    }, 150);
  };

  const stopScan = () => {
    setIsScanning(false);
    setScanError(null);
    if (requestRef.current) {
      cancelAnimationFrame(requestRef.current);
      requestRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
  };

  const tick = async () => {
    if (
      videoRef.current &&
      videoRef.current.readyState === videoRef.current.HAVE_ENOUGH_DATA &&
      videoRef.current.videoWidth > 0 &&
      videoRef.current.videoHeight > 0
    ) {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          canvas.height = videoRef.current.videoHeight;
          canvas.width = videoRef.current.videoWidth;
          ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          
          // Dynamically load jsqr only when camera scanner is active
          const { default: jsQR } = await import('jsqr');
          const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: 'attemptBoth',
          });

          if (decoded) {
            handleQRCodeDecoded(decoded.data);
            return; // Exit recursion
          }
        }
      }
    }
    requestRef.current = requestAnimationFrame(() => {
      void tick();
    });
  };

  const handleQRImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setScanError(null);

    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new window.Image();
      img.onload = async () => {
        const offscreen = document.createElement('canvas');
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        offscreen.width = Math.max(1, Math.floor(img.width * scale));
        offscreen.height = Math.max(1, Math.floor(img.height * scale));
        const ctx = offscreen.getContext('2d');
        if (!ctx) {
          setError('Não foi possível processar a imagem selecionada.');
          return;
        }
        ctx.drawImage(img, 0, 0, offscreen.width, offscreen.height);
        const imageData = ctx.getImageData(0, 0, offscreen.width, offscreen.height);
        const { default: jsQR } = await import('jsqr');
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (decoded?.data) {
          handleQRCodeDecoded(decoded.data);
        } else {
          setError(
            language === 'pt'
              ? 'Nenhum QR Code válido foi encontrado nesta imagem. Tente aproximar o QR Code ou digite o código individual abaixo.'
              : 'No valid QR Code found in this image. Please try another image or type your access code below.'
          );
        }
      };
      img.onerror = () => {
        setError('Erro ao carregar a imagem do QR Code.');
      };
      img.src = String(ev.target?.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleQRCodeDecoded = async (text: string) => {
    // 1. Immediately kill media tracks and animation loop
    setIsScanning(false);
    if (requestRef.current) {
      cancelAnimationFrame(requestRef.current);
      requestRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }

    // 2. Play beautiful successful scan chime
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();
      osc.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      osc.frequency.setValueAtTime(800, audioCtx.currentTime); // Standard high frequency beep
      gainNode.gain.setValueAtTime(0.05, audioCtx.currentTime);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.12);
    } catch (_) {
      // Ignored if blocked by gesture restriction
    }

    setScanSuccess('QR Code lido com sucesso!');

    // 3. Algoritmo inteligente de extração do código
    let codeValue = text.trim();
    let passValue = '123'; // Standard student password default

    try {
      // Prioridade 1: Leitura de URL ou parâmetros de query (resolve QR Codes com link de acesso)
      if (text.includes('?') || text.includes('code=') || text.includes('accessCode=') || text.includes('codigo=') || text.startsWith('http://') || text.startsWith('https://')) {
        let queryString = text;
        if (text.includes('?')) {
          queryString = text.split('?')[1] || '';
        }
        if (queryString.includes('#')) {
          queryString = queryString.split('#')[0] || '';
        }
        const urlParams = new URLSearchParams(queryString);
        const codeParam = urlParams.get('code') || urlParams.get('accessCode') || urlParams.get('codigo');
        const passParam = urlParams.get('password') || urlParams.get('pass') || urlParams.get('senha');
        if (codeParam) {
          codeValue = codeParam.trim().toUpperCase();
        } else if (text.startsWith('http')) {
          // Fallback: extrai do último segmento de caminho da URL caso não venha como query
          const segments = text.split('?')[0].split('/').filter(Boolean);
          const lastSeg = segments[segments.length - 1];
          if (lastSeg && !['login', 'boletim', 'aluno'].includes(lastSeg.toLowerCase())) {
            codeValue = lastSeg.trim().toUpperCase();
          }
        }
        if (passParam) passValue = passParam.trim();
      } else if (text.startsWith('{') && text.endsWith('}')) {
        const parsed = JSON.parse(text);
        if (parsed.accessCode || parsed.codigo || parsed.code) {
          codeValue = String(parsed.accessCode || parsed.codigo || parsed.code).trim().toUpperCase();
        }
        if (parsed.password || parsed.senha || parsed.pass) {
          passValue = String(parsed.password || parsed.senha || parsed.pass).trim();
        }
      } else if (text.includes(';') && !text.startsWith('http')) {
        const parts = text.split(';');
        if (parts.length >= 2) {
          codeValue = parts[0].trim().toUpperCase();
          passValue = parts[1].trim();
        }
      } else if (text.includes(':') && !text.startsWith('http')) {
        const parts = text.split(':');
        if (parts.length >= 2) {
          codeValue = parts[0].trim().toUpperCase();
          passValue = parts[1].trim();
        }
      }
    } catch (_) {
      // Fall back to literal trimmed string value
    }

    setAccessCode(codeValue);
    setPassword(passValue);
    setLoginType('aluno');

    // 4. Inicia login automático
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/auth/student-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessCode: codeValue, password: passValue, isQrCode: true })
      });
      
      const data = await response.json();
      if (!response.ok || data.error) {
        throw new Error(data.error || 'Erro ao realizar login.');
      }

      // Limpa qualquer sessão anterior local para não colidir
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});

      if (data.authType === 'magiclink' && data.tokenHash) {
        const { error: otpError } = await supabase.auth.verifyOtp({
          token_hash: data.tokenHash,
          type: 'magiclink',
        });
        if (otpError) throw otpError;
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: data.email,
          password: data.password
        });
        if (signInError) throw signInError;
      }

      await refreshProfile();
      window.location.href = '/dashboard';
    } catch (err: any) {
      console.error('[handleQRCodeDecoded Error]:', err);
      setError(err.message || 'Código lido, mas houve um erro ao realizar o login automático. Tente novamente ou verifique se o QR Code está correto.');
      setScanSuccess(null);
    } finally {
      setLoading(false);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!isSupabaseConfigured()) {
      setError(t.auth.configRequired);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      if (loginType === 'aluno') {
        if (!accessCode.trim()) {
          throw new Error(
            language === 'pt'
              ? 'Informe o Código de Acesso Individual ou leia o seu QR Code.'
              : 'Please enter your Individual Access Code or scan your QR Code.'
          );
        }

        // Student login via accessCode
        const response = await fetch('/api/auth/student-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            accessCode: accessCode.trim().toUpperCase(),
            password: password.trim() || '123',
            isQrCode: true
          })
        });
        
        const data = await response.json();
        if (!response.ok || data.error) {
          throw new Error(data.error || 'Erro ao realizar login.');
        }

        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});

        if (data.authType === 'magiclink' && data.tokenHash) {
          const { error: otpError } = await supabase.auth.verifyOtp({
            token_hash: data.tokenHash,
            type: 'magiclink',
          });
          if (otpError) throw otpError;
        } else {
          const { error: signInError } = await supabase.auth.signInWithPassword({
            email: data.email,
            password: data.password
          });
          if (signInError) throw signInError;
        }

        // Force reload context profile information in a blocking await
        await refreshProfile();

        router.push('/dashboard');
        return;
      }

      // Staff login (Standard admin / instrutor login)
      if (isLogin) {
        const { data: signInData, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;

        const accessToken = signInData?.session?.access_token;
        if (accessToken) {
          fetch('/api/auth/sync', {
            method: 'POST',
            headers: { Authorization: `Bearer ${accessToken}` }
          }).catch(() => {});
        }

        // Record access log with user details
        try {
          fetch('/api/auth/access-logs', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
            },
            body: JSON.stringify({
              accessType: 'Login no Sistema',
              path: '/dashboard'
            })
          }).catch(() => {});
        } catch (_) {}

        // Force reload context profile information in a blocking await
        await refreshProfile();
      } else {
        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({ 
          email, 
          password,
          options: {
            data: { role: 'admin' } // Metadata for initial user
          }
        });

        if (signUpError) throw signUpError;
        
        if (signUpData?.user) {
          // Create profile record
          const { error: profileError } = await supabase
            .from('profiles')
            .upsert({
              id: signUpData.user.id,
              role: 'admin',
              full_name: email.split('@')[0],
              created_at: new Date().toISOString()
            });
            
          if (profileError) console.error('Profile creation error:', profileError);
        }

        setError(t.auth.accountCreated);
        setIsLogin(true);
        setLoading(false);
        return;
      }
      router.push('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Ocorreu um erro ao fazer login.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-sm bg-white text-slate-900 rounded-xl shadow-xl shadow-slate-200/50 p-6 sm:p-8 border border-[#c9d8e7] overflow-hidden min-h-[420px] flex flex-col justify-between relative">
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#061629] via-[#c9a227] to-[#061629]"
      />
      <div>
        <div className="flex flex-col items-center mb-4">
          <Logo className="mb-0" dark={true} />
        </div>

        {/* Language selector toggle */}
        <div className="flex items-center justify-center gap-2 mb-6">
          <Anchor size={12} className="text-[#c9a227] shrink-0" aria-hidden="true" />
          <button
            type="button"
            onClick={() => setLanguage('pt')}
            className={cn(
              "px-3 py-1 text-[10px] font-black rounded-lg border transition-all cursor-pointer",
              language === 'pt' 
                ? "bg-[#0b223d] text-white border-[#0b223d] shadow-sm" 
                : "bg-white text-[#4a6887] border-[#c9d8e7] hover:bg-[#f2f6fa]"
            )}
          >
            Português (PT)
          </button>
          <button
            type="button"
            onClick={() => setLanguage('en')}
            className={cn(
              "px-3 py-1 text-[10px] font-black rounded-lg border transition-all cursor-pointer",
              language === 'en' 
                ? "bg-[#0b223d] text-white border-[#0b223d] shadow-sm" 
                : "bg-white text-[#4a6887] border-[#c9d8e7] hover:bg-[#f2f6fa]"
            )}
          >
            English (EN)
          </button>
          <Anchor size={12} className="text-[#c9a227] shrink-0" aria-hidden="true" />
        </div>

        <AnimatePresence mode="wait">
          {isScanning ? (
            <motion.div
              key="scanner"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="flex flex-col items-center"
            >
              <div className="text-center mb-4">
                <span className="text-xs font-bold text-slate-700 block uppercase tracking-wide">Leitor de QR Code</span>
                <span className="text-[11px] text-slate-400">Aponte a câmera da carteirinha escolar</span>
              </div>

              {/* Viewfinder block */}
              <div className="relative w-full aspect-square max-w-[220px] rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 shadow-xl flex items-center justify-center">
                <video
                  ref={videoRef}
                  className="absolute inset-0 w-full h-full object-cover"
                  style={{ display: 'block' }}
                  playsInline
                  muted
                />
                
                {/* Laser scan lines */}
                <div className="absolute inset-4 pointer-events-none flex flex-col justify-between">
                  <div className="flex justify-between">
                    <div className="w-5 h-5 border-t-4 border-l-4 border-blue-500 rounded-tl-sm"></div>
                    <div className="w-5 h-5 border-t-4 border-r-4 border-blue-500 rounded-tr-sm"></div>
                  </div>
                  
                  <div className="w-full h-0.5 bg-blue-500 shadow-[0_0_8px_2px_rgba(59,130,246,0.8)] animate-bounce"></div>

                  <div className="flex justify-between">
                    <div className="w-5 h-5 border-b-4 border-l-4 border-blue-500 rounded-bl-sm"></div>
                    <div className="w-5 h-5 border-b-4 border-r-4 border-blue-500 rounded-br-sm"></div>
                  </div>
                </div>

                <canvas ref={canvasRef} className="hidden" />

                {scanError && (
                  <div className="absolute inset-0 bg-slate-900/95 flex flex-col items-center justify-center p-4 text-center space-y-1.5 overflow-y-auto">
                    <AlertCircle size={24} className="text-red-500 shrink-0" />
                    <span className="text-[11px] text-white font-bold leading-tight">{scanError}</span>
                    <p className="text-[9px] text-slate-300 leading-normal max-w-[170px]">
                      Dica: Se estiver usando o preview, clique no botão <span className="font-semibold text-blue-400">&quot;Abrir aplicativo em nova aba&quot;</span> no canto superior direito para dar permissão de câmera com segurança.
                    </p>
                  </div>
                )}
              </div>

              {/* Cancel Button */}
              <div className="flex gap-2 w-full max-w-[220px] mt-4">
                <button
                  type="button"
                  onClick={stopScan}
                  className="flex-1 py-1.5 text-xs font-bold text-slate-500 hover:text-slate-800 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopScan();
                    startScan();
                  }}
                  className="p-1.5 hover:bg-slate-50 border border-slate-200 text-slate-500 hover:text-slate-700 rounded-lg cursor-pointer transition-all flex items-center justify-center"
                  title="Recarregar"
                >
                  <RefreshCw size={14} />
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="form"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              className="space-y-4"
            >
              {/* Access Role Tabs */}
              <div className="flex bg-slate-100 p-1 rounded-xl mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setLoginType('staff');
                    setError(null);
                  }}
                  className={cn(
                    "flex-1 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer",
                    loginType === 'staff' 
                      ? "bg-white text-blue-600 shadow-sm" 
                      : "text-slate-500 hover:text-slate-800"
                  )}
                >
                  {language === 'pt' ? 'Gestão / Instrutor' : 'Staff / Instructor'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginType('aluno');
                    setError(null);
                  }}
                  className={cn(
                    "flex-1 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer",
                    loginType === 'aluno' 
                      ? "bg-white text-blue-600 shadow-sm" 
                      : "text-slate-500 hover:text-slate-800"
                  )}
                >
                  {language === 'pt' ? 'Aluno / QR Code' : 'Student / QR Code'}
                </button>
              </div>

              <form id="auth-form" onSubmit={handleAuth} className="space-y-4">
                <AnimatePresence mode="wait">
                  {error && (
                    <motion.div 
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="bg-red-50 border border-red-100 text-red-600 p-3 rounded-lg text-xs flex items-center gap-2"
                    >
                      <AlertCircle size={14} className="shrink-0" />
                      <span className="leading-relaxed">{error}</span>
                    </motion.div>
                  )}
                  {scanSuccess && (
                    <motion.div 
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="bg-emerald-50 border border-emerald-100 text-emerald-600 p-3 rounded-lg text-xs flex items-center gap-2"
                    >
                      <span className="leading-relaxed">{scanSuccess}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                {loginType === 'staff' ? (
                  <>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-500 uppercase tracking-wide ml-1">{t.auth.email}</label>
                      <div className="relative">
                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                        <input
                          id="email"
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          required
                          className="w-full pl-10 pr-4 py-2 bg-white text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 text-sm transition-all"
                          placeholder={t.auth.emailPlaceholder}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-600 uppercase tracking-wide ml-1">
                        {t.auth.password}
                      </label>
                      <div className="relative">
                        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                        <input
                          id="password"
                          type="password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                          className="w-full pl-10 pr-4 py-2 bg-white text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 text-sm transition-all"
                          placeholder="••••••••"
                        />
                      </div>
                    </div>

                    <button
                      id="auth-submit"
                      type="submit"
                      disabled={loading}
                      className="w-full py-2.5 bg-blue-600 text-white rounded-lg font-bold text-sm flex items-center justify-center gap-2 hover:bg-blue-700 transition-all active:scale-[0.98] disabled:opacity-70 shadow-sm shadow-blue-200 cursor-pointer mt-2"
                    >
                      {loading ? (
                        <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                      ) : (
                        <>
                          <LogIn size={16} />
                          {t.auth.login}
                        </>
                      )}
                    </button>
                  </>
                ) : (
                  <div className="space-y-3.5 pt-1">
                    {/* Quick QR Reader Trigger */}
                    <button
                      type="button"
                      onClick={startScan}
                      disabled={loading}
                      className="w-full py-3.5 bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2.5 transition-all cursor-pointer shadow-lg shadow-blue-500/30 hover:shadow-xl active:scale-[0.98] disabled:opacity-60"
                    >
                      <QrCode size={18} />
                      {language === 'pt' ? 'Acessar via QR Code (Câmera)' : 'Access via QR Code (Camera)'}
                    </button>

                    {/* Upload QR Code Image */}
                    <button
                      type="button"
                      onClick={() => qrFileInputRef.current?.click()}
                      disabled={loading}
                      className="w-full py-2.5 bg-white hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-bold flex items-center justify-center gap-2 border border-slate-300 transition-all cursor-pointer active:scale-[0.98] disabled:opacity-60"
                    >
                      <Upload size={15} />
                      {language === 'pt' ? 'Enviar Imagem do QR Code' : 'Upload QR Code Image'}
                    </button>
                    <input
                      ref={qrFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleQRImageUpload}
                      className="hidden"
                    />

                    {/* Divider */}
                    <div className="relative flex items-center py-1">
                      <div className="flex-grow border-t border-slate-200"></div>
                      <span className="shrink mx-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        {language === 'pt' ? 'ou código individual' : 'or individual code'}
                      </span>
                      <div className="flex-grow border-t border-slate-200"></div>
                    </div>

                    {/* Manual Access Code Input */}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wide ml-1">
                        {language === 'pt' ? 'Código de Acesso (Aluno ou Monitor)' : 'Access Code (Student or Monitor)'}
                      </label>
                      <div className="relative">
                        <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                        <input
                          id="student-access-code"
                          type="text"
                          value={accessCode}
                          onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                          className="w-full pl-10 pr-4 py-2 bg-white text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 text-sm font-mono uppercase transition-all"
                          placeholder="STU-XXXX-XXXX ou MON-XXXX"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loading || !accessCode.trim()}
                      className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 shadow-sm cursor-pointer"
                    >
                      {loading ? (
                        <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                      ) : (
                        <>
                          <LogIn size={15} />
                          {language === 'pt' ? 'Entrar via Código / QR' : 'Enter via Code / QR'}
                        </>
                      )}
                    </button>
                    
                    <p className="text-[10px] leading-relaxed text-slate-600 text-center font-medium bg-white border border-slate-200 rounded-lg p-2.5">
                      {language === 'pt' 
                        ? 'O QR CODE É FORNECIDO PELA ADMINISTRAÇÃO DO CURSO PARA ALUNOS E MONITORES DE TURMA.' 
                        : 'THE QR CODE IS PROVIDED BY THE COURSE ADMINISTRATION FOR STUDENTS AND CLASS MONITORS.'
                      }
                    </p>
                  </div>
                )}
              </form>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="auth-white-theme flex min-h-[100dvh] w-full max-w-full overflow-x-hidden items-center justify-center bg-white p-3 sm:p-4 font-sans text-slate-900">
      <Suspense fallback={
        <div className="w-full max-w-sm bg-white rounded-xl shadow-xl shadow-slate-200/50 p-6 border border-slate-200 flex flex-col items-center justify-center min-h-[400px]">
          <EnergyLoadingBar className="min-h-0 py-6" />
        </div>
      }>
        <LoginContent />
      </Suspense>
    </div>
  );
}
