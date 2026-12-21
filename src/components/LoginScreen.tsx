import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, X } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';

interface LoginScreenProps {
  onLoginAccount: (displayName: string, handle: string) => void;
  onLoginGuest: () => void;
}

export function LoginScreen({ onLoginAccount, onLoginGuest }: LoginScreenProps) {
  const { s, dir } = useI18n();
  const [rulesAccepted, setRulesAccepted] = useState(true);
  const [showGoogleModal, setShowGoogleModal] = useState(false);
  const [pulseTarget, setPulseTarget] = useState(false);
  const [shakeButtons, setShakeButtons] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [handleInput, setHandleInput] = useState('');

  const cleanHandle = handleInput.replace(/^@/, '').trim();
  const handleValid = /^[A-Za-z0-9_]{5,24}$/.test(cleanHandle);

  const triggerRulesWarning = () => {
    setToastMsg('لطفاً ابتدا تیک قوانین بازی عادلانه را فعال کنید.');
    setPulseTarget(true);
    setShakeButtons(true);
    setTimeout(() => setPulseTarget(false), 1100);
    setTimeout(() => setShakeButtons(false), 450);
    setTimeout(() => setToastMsg(null), 2400);
  };

  const handleGoogleClick = () => {
    if (!rulesAccepted) {
      triggerRulesWarning();
      return;
    }
    setShowGoogleModal(true);
  };

  const handleGuestClick = () => {
    if (!rulesAccepted) {
      triggerRulesWarning();
      return;
    }
    onLoginGuest();
  };

  const handleSubmitAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!handleValid) return;
    onLoginAccount(displayName.trim() || s.common.appName, `@${cleanHandle}`);
  };

  return (
    <div className="hgate">
      <div className="hgate-bg" />

      <div className="gate-stage">
        <div className="gate-lay gate-frame" />
        <div className="gate-lay gate-cast" />
        <div className="gate-lay gate-logo" />

        <div className={`gate-lay gate-panel ${!rulesAccepted ? 'is-locked' : ''}`}>
          <button
            id="gateGoogle"
            type="button"
            onClick={handleGoogleClick}
            className={`gate-hit ${!rulesAccepted ? 'is-locked' : ''} ${shakeButtons ? 'nope' : ''}`}
            aria-label={s.login.googleBtn}
          >
            <span className="gate-skin gate-skin-google" />
          </button>

          <button
            id="gateGuest"
            type="button"
            onClick={handleGuestClick}
            className={`gate-hit ${!rulesAccepted ? 'is-locked' : ''} ${shakeButtons ? 'nope' : ''}`}
            aria-label={s.login.guestBtn}
          >
            <span className="gate-skin gate-skin-guest" />
          </button>

          <input
            id="gateRules"
            type="checkbox"
            checked={rulesAccepted}
            onChange={(e) => setRulesAccepted(e.target.checked)}
            className={`gate-rules ${pulseTarget ? 'pulse' : ''}`}
            aria-label={s.common.rules}
          />
          <label className="gate-rules-tap" htmlFor="gateRules" />
        </div>
      </div>

      <div className={`gate-toast ${toastMsg ? 'show' : ''}`} role="status">
        {toastMsg ?? ''}
      </div>

      {showGoogleModal && (
        <div className="hsheet" onClick={() => setShowGoogleModal(false)} dir={dir}>
          <div className="hcard p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#d4af37]/25 pb-3">
              <div className="space-y-0.5">
                <h3 className="text-base font-extrabold text-[#f5d87d]">{s.login.title}</h3>
                <p className="text-[11px] text-[#d9c79b]/80">{s.login.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowGoogleModal(false)}
                className="w-8 h-8 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
                aria-label={s.common.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitAccount} className="space-y-3">
              <div>
                <label className="block text-xs text-[#d9c79b] mb-1">{s.login.displayNameLabel}</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={s.login.displayNamePlaceholder}
                  required
                  className="w-full rounded-xl bg-[#041812] border border-[#d4af37]/35 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[#f5d87d]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#d9c79b] mb-1">{s.login.handleLabel}</label>
                <div className="relative">
                  <input
                    type="text"
                    dir="ltr"
                    value={handleInput}
                    onChange={(e) => setHandleInput(e.target.value)}
                    placeholder={s.login.handlePlaceholder.replace(/^@/, '')}
                    className="w-full rounded-xl bg-[#041812] border border-[#d4af37]/35 pl-8 pr-3 py-2 text-sm text-white font-mono placeholder:text-white/30 focus:outline-none focus:border-[#f5d87d]"
                  />
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#d4af37] font-mono text-sm">
                    @
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-1.5 text-[11px]">
                  <CheckCircle2
                    className={`w-3.5 h-3.5 ${handleValid ? 'text-emerald-400' : 'text-white/25'}`}
                  />
                  <span className={handleValid ? 'text-emerald-300' : 'text-[#d9c79b]/70'}>
                    {s.login.handleHint}
                  </span>
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowGoogleModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#d4af37]/30 bg-[#08241d] text-xs font-bold text-[#d9c79b] flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {s.common.back}
                </button>
                <button
                  type="submit"
                  disabled={!handleValid}
                  className={`flex-1 py-2.5 rounded-xl font-bold text-sm transition-all ${
                    handleValid
                      ? 'royal-btn-gold cursor-pointer'
                      : 'bg-white/10 text-white/40 cursor-not-allowed'
                  }`}
                >
                  {s.login.enterBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
