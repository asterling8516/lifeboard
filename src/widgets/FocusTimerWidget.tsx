import React, { useCallback, useEffect, useState } from 'react';
import { Coffee, Flame, Pause, Play, RotateCcw, SkipForward } from 'lucide-react';
import { useDashboardContextBus } from '../state/contextBus';
import type { FocusTimerWidgetConfig } from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

type TimerPhase = 'focus' | 'short-break' | 'long-break';

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function playGentleChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.14;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.48);
    });
  } catch {
    // AudioContext blocked or unavailable
  }
}

export const FocusTimerWidget: React.FC<WidgetComponentProps<FocusTimerWidgetConfig>> = ({
  widget,
  config,
  onUpdateConfig,
}) => {
  const [phase, setPhase] = useState<TimerPhase>('focus');
  const [running, setRunning] = useState(false);
  const [sessionLabel, setSessionLabel] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(() => (config.focusMinutes || 25) * 60);
  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  const phaseDurationSec = useCallback(
    (p: TimerPhase) => {
      if (p === 'focus') return Math.max(1, config.focusMinutes || 25) * 60;
      if (p === 'short-break') return Math.max(1, config.shortBreakMinutes || 5) * 60;
      return Math.max(1, config.longBreakMinutes || 15) * 60;
    },
    [config.focusMinutes, config.shortBreakMinutes, config.longBreakMinutes]
  );

  // Reset daily counters when the date rolls over
  const today = todayKey();
  const sessionsToday = config.lastSessionDate === today ? config.sessionsCompletedToday || 0 : 0;
  const minutesToday = config.lastSessionDate === today ? config.focusMinutesToday || 0 : 0;

  const switchPhase = useCallback(
    (next: TimerPhase, autoStart = false) => {
      setPhase(next);
      setSecondsLeft(phaseDurationSec(next));
      setRunning(autoStart);
    },
    [phaseDurationSec]
  );

  const handlePhaseComplete = useCallback(() => {
    setRunning(false);
    if (config.enableSound !== false) playGentleChime();

    if (phase === 'focus') {
      const nextCount = sessionsToday + 1;
      const addedMins = config.focusMinutes || 25;
      onUpdateConfig({
        sessionsCompletedToday: nextCount,
        focusMinutesToday: minutesToday + addedMins,
        lastSessionDate: today,
      });

      const isLong = nextCount % Math.max(2, config.longBreakInterval || 4) === 0;
      const nextPhase: TimerPhase = isLong ? 'long-break' : 'short-break';
      if (config.enableNotifications !== false && 'Notification' in window && Notification.permission === 'granted') {
        new Notification('Focus session complete!', {
          body: `Nice work${sessionLabel ? ` on "${sessionLabel}"` : ''}! Time for a ${isLong ? 'long' : 'short'} break.`,
        });
      }
      switchPhase(nextPhase, false);
    } else {
      if (config.enableNotifications !== false && 'Notification' in window && Notification.permission === 'granted') {
        new Notification('Break finished', {
          body: 'Ready to start your next focus block?',
        });
      }
      switchPhase('focus', false);
    }
  }, [
    phase,
    sessionsToday,
    minutesToday,
    today,
    config.focusMinutes,
    config.longBreakInterval,
    config.enableSound,
    config.enableNotifications,
    sessionLabel,
    onUpdateConfig,
    switchPhase,
  ]);

  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(t);
          setTimeout(() => handlePhaseComplete(), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [running, handlePhaseComplete]);

  // Publish live timer state to Lifeboard AI
  useEffect(() => {
    const mins = Math.floor(secondsLeft / 60);
    publishSnapshot({
      widgetId: widget.id,
      widgetType: 'focus',
      title: widget.title,
      updatedAt: new Date().toLocaleTimeString(),
      summary: [
        `Focus Timer: ${running ? `Running (${phase}, ${mins}m left)` : `Idle (${phase})`}${sessionLabel ? ` — working on "${sessionLabel}"` : ''}`,
        `Today: ${sessionsToday} focus session(s) completed (${minutesToday} minutes total).`,
      ].join('\n'),
    });
  }, [running, phase, Math.floor(secondsLeft / 60), sessionLabel, sessionsToday, minutesToday, publishSnapshot, widget.id, widget.title]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  const totalSec = phaseDurationSec(phase);
  const progress = Math.max(0, Math.min(1, 1 - secondsLeft / totalSec));
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  const handleToggleRun = () => {
    if (!running && config.enableNotifications !== false && 'Notification' in window && Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => {});
    }
    setRunning((r) => !r);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%', alignItems: 'center' }}>
      {/* Phase selector */}
      <div className="seg-tabs">
        <button
          type="button"
          className={`seg-tab${phase === 'focus' ? ' active' : ''}`}
          onClick={() => switchPhase('focus')}
        >
          Focus
        </button>
        <button
          type="button"
          className={`seg-tab${phase === 'short-break' ? ' active' : ''}`}
          onClick={() => switchPhase('short-break')}
        >
          Short Break
        </button>
        <button
          type="button"
          className={`seg-tab${phase === 'long-break' ? ' active' : ''}`}
          onClick={() => switchPhase('long-break')}
        >
          Long Break
        </button>
      </div>

      {/* Circular Countdown Ring */}
      <div style={{ position: 'relative', width: 126, height: 126, display: 'grid', placeItems: 'center' }}>
        <svg width="126" height="126" style={{ transform: 'rotate(-90deg)' }}>
          <circle
            cx="63"
            cy="63"
            r={radius}
            fill="none"
            stroke="rgba(148, 163, 184, 0.2)"
            strokeWidth="8"
          />
          <circle
            cx="63"
            cy="63"
            r={radius}
            fill="none"
            stroke={phase === 'focus' ? 'var(--accent)' : 'var(--success)'}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 450ms linear' }}
          />
        </svg>
        <div
          style={{
            position: 'absolute',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          <span
            style={{
              fontSize: '1.65rem',
              fontWeight: 750,
              fontVariantNumeric: 'tabular-nums',
              letterSpacing: '-0.03em',
            }}
          >
            {mm}:{ss}
          </span>
          <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            {phase === 'focus' ? <Flame size={10} style={{ color: 'var(--accent)' }} /> : <Coffee size={10} style={{ color: 'var(--success)' }} />}
            {phase === 'focus' ? 'Deep Work' : 'Recharge'}
          </span>
        </div>
      </div>

      {/* Controls */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <button type="button" className="btn btn-primary" onClick={handleToggleRun}>
          {running ? <Pause size={15} /> : <Play size={15} />}
          <span>{running ? 'Pause' : 'Start'}</span>
        </button>
        <button
          type="button"
          className="btn btn-icon"
          onClick={() => switchPhase(phase, false)}
          title="Reset timer"
          aria-label="Reset timer"
        >
          <RotateCcw size={14} />
        </button>
        <button
          type="button"
          className="btn btn-icon"
          onClick={() => handlePhaseComplete()}
          title="Skip to next phase"
          aria-label="Skip phase"
        >
          <SkipForward size={14} />
        </button>
      </div>

      <input
        className="input"
        style={{ fontSize: '0.8rem', padding: '5px 10px', textAlign: 'center' }}
        placeholder="What are you focusing on?"
        value={sessionLabel}
        onChange={(e) => setSessionLabel(e.target.value)}
      />

      <div style={{ display: 'flex', gap: 8, fontSize: '0.73rem', color: 'var(--text-muted)' }}>
        <span className="pill">{sessionsToday} sessions today</span>
        <span className="pill">{minutesToday}m focused</span>
      </div>
    </div>
  );
};

export const FocusTimerWidgetSettings: React.FC<WidgetSettingsProps<FocusTimerWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
        <label className="field-label">
          Focus (min)
          <input
            type="number"
            min={1}
            max={120}
            className="input"
            value={config.focusMinutes || 25}
            onChange={(e) => onUpdateConfig({ focusMinutes: Number(e.target.value) || 25 })}
          />
        </label>
        <label className="field-label">
          Short Break (min)
          <input
            type="number"
            min={1}
            max={45}
            className="input"
            value={config.shortBreakMinutes || 5}
            onChange={(e) => onUpdateConfig({ shortBreakMinutes: Number(e.target.value) || 5 })}
          />
        </label>
        <label className="field-label">
          Long Break (min)
          <input
            type="number"
            min={5}
            max={60}
            className="input"
            value={config.longBreakMinutes || 15}
            onChange={(e) => onUpdateConfig({ longBreakMinutes: Number(e.target.value) || 15 })}
          />
        </label>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <label className="field-row item-card">
          <span>Completion Chime Sound</span>
          <input
            type="checkbox"
            checked={config.enableSound !== false}
            onChange={(e) => onUpdateConfig({ enableSound: e.target.checked })}
          />
        </label>
        <label className="field-row item-card">
          <span>Desktop Notifications</span>
          <input
            type="checkbox"
            checked={config.enableNotifications !== false}
            onChange={(e) => onUpdateConfig({ enableNotifications: e.target.checked })}
          />
        </label>
      </div>
    </div>
  );
};
