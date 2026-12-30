import { useState } from 'react';
import { Lock } from 'lucide-react';
import { resolveCoverTheme } from '../colors';
import type { CoverChoice } from '../types';
import { ClosedNotebook } from './ClosedNotebook';
import { CoverColorPicker } from './CoverColorPicker';

interface WelcomeScreenProps {
  onComplete: (title: string, coverColor: CoverChoice, customHex?: string) => void;
}

export function WelcomeScreen({ onComplete }: WelcomeScreenProps) {
  const [title, setTitle] = useState('Your Digital Diary');
  const [coverColor, setCoverColor] = useState<CoverChoice>('red');
  const [customHex, setCustomHex] = useState('#506b6f');

  const theme = resolveCoverTheme(coverColor, customHex);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = title.trim() || 'Your Digital Diary';
    onComplete(cleaned, coverColor, coverColor === 'custom' ? customHex : undefined);
  }

  return (
    <main className="welcome-card" aria-labelledby="welcome-heading">
      <div className="welcome-preview">
        <ClosedNotebook title={title} theme={theme} mini />
      </div>

      <form className="welcome-form" onSubmit={handleSubmit}>
        <h1 id="welcome-heading" className="welcome-heading">
          Keep your good moments close
        </h1>
        <p className="welcome-lead">
          Name your personal journal and choose a cover colour. You can save kind messages, small
          wins, and screenshots anytime — even offline.
        </p>

        <div className="field-group">
          <label htmlFor="diary-name-input" className="field-label">
            Book title
          </label>
          <input
            id="diary-name-input"
            type="text"
            maxLength={60}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Your Digital Diary"
            className="text-input text-input-hand"
          />
        </div>

        <CoverColorPicker
          coverColor={coverColor}
          customHex={customHex}
          onChange={(choice, nextHex) => {
            setCoverColor(choice);
            if (nextHex) setCustomHex(nextHex);
          }}
        />

        <div className="welcome-privacy-note">
          <Lock size={16} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <span>
            <strong>Private by design:</strong> No account, no server, no uploads. Everything stays
            saved on this device only.
          </span>
        </div>

        <button
          type="submit"
          className="btn btn-primary"
          style={
            {
              '--cover-base': theme.base,
              '--cover-foil': theme.foil,
              width: '100%',
              padding: '13px 20px',
              fontSize: '1rem',
            } as React.CSSProperties
          }
        >
          Open My Diary
        </button>
      </form>
    </main>
  );
}
