import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Dices,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import { useDashboardContextBus } from '../state/contextBus';
import type { DiceWidgetConfig } from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

const STANDARD_DICE = [4, 6, 8, 10, 12, 20, 100] as const;

interface DiceRollResult {
  id: string;
  label: string;
  formula: string;
  mode: 'normal' | 'adv' | 'dis';
  total: number;
  breakdown: string;
  isNat20: boolean;
  isNat1: boolean;
  rolledAt: string;
  postedToDiscord?: boolean;
}

function rollDie(sides: number): number {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return (arr[0] % sides) + 1;
}

// Supports formulas like: "1d20+5", "2d6+1d4-2", "4d6kh3", "2d20kl1", "8d6"
function evaluateDiceFormula(
  rawFormula: string,
  mode: 'normal' | 'adv' | 'dis' = 'normal'
): Omit<DiceRollResult, 'id' | 'label' | 'rolledAt'> {
  const cleaned = rawFormula.replace(/\s+/g, '').toLowerCase();
  if (!cleaned) throw new Error('Enter a dice formula like 1d20+5 or 4d6kh3.');

  // Special handling for single d20 with Advantage / Disadvantage
  const singleD20 = /^1?d20([+-]\d+)?$/.exec(cleaned);
  if (singleD20 && mode !== 'normal') {
    const mod = singleD20[1] ? parseInt(singleD20[1], 10) : 0;
    const r1 = rollDie(20);
    const r2 = rollDie(20);
    const chosen = mode === 'adv' ? Math.max(r1, r2) : Math.min(r1, r2);
    const dropped = mode === 'adv' ? Math.min(r1, r2) : Math.max(r1, r2);
    const total = chosen + mod;
    const modStr = mod === 0 ? '' : mod > 0 ? ` + ${mod}` : ` - ${Math.abs(mod)}`;
    return {
      formula: rawFormula.trim(),
      mode,
      total,
      breakdown: `${mode === 'adv' ? 'Adv' : 'Dis'} [${chosen}, ~~${dropped}~~]${modStr}`,
      isNat20: chosen === 20,
      isNat1: chosen === 1,
    };
  }

  // Tokenize signed terms (+ or -)
  const tokens = cleaned.match(/[+-]?[^+-]+/g);
  if (!tokens) throw new Error(`Could not parse "${rawFormula}".`);

  let total = 0;
  const parts: string[] = [];
  let isNat20 = false;
  let isNat1 = false;

  for (const token of tokens) {
    const sign = token.startsWith('-') ? -1 : 1;
    const body = token.replace(/^[+-]/, '');

    const diceMatch = /^(\d*)d(\d+)(?:(kh|kl)(\d+))?$/.exec(body);
    if (diceMatch) {
      const count = Math.max(1, Math.min(100, diceMatch[1] ? parseInt(diceMatch[1], 10) : 1));
      const sides = Math.max(2, Math.min(1000, parseInt(diceMatch[2], 10)));
      const keepType = diceMatch[3] as 'kh' | 'kl' | undefined;
      const keepCount = diceMatch[4] ? Math.max(1, Math.min(count, parseInt(diceMatch[4], 10))) : count;

      const rolls: number[] = [];
      for (let i = 0; i < count; i++) rolls.push(rollDie(sides));

      let kept = [...rolls];
      if (keepType) {
        const sorted = [...rolls].sort((a, b) => (keepType === 'kh' ? b - a : a - b));
        kept = sorted.slice(0, keepCount);
      }

      if (count === 1 && sides === 20 && sign === 1) {
        if (rolls[0] === 20) isNat20 = true;
        if (rolls[0] === 1) isNat1 = true;
      }

      const subSum = kept.reduce((acc, v) => acc + v, 0);
      total += sign * subSum;

      const prefix = parts.length === 0 ? (sign < 0 ? '-' : '') : sign < 0 ? ' - ' : ' + ';
      const rollDetail = keepType
        ? `[${rolls.join(', ')} → kept ${kept.join(', ')}]`
        : `[${rolls.join(', ')}]`;
      parts.push(`${prefix}${count}d${sides}${rollDetail}`);
    } else if (/^\d+$/.test(body)) {
      const num = parseInt(body, 10);
      total += sign * num;
      const prefix = parts.length === 0 ? (sign < 0 ? '-' : '') : sign < 0 ? ' - ' : ' + ';
      parts.push(`${prefix}${num}`);
    } else {
      throw new Error(`Invalid dice term "${body}". Try formats like 1d20+5 or 4d6kh3.`);
    }
  }

  return {
    formula: rawFormula.trim(),
    mode: 'normal',
    total,
    breakdown: parts.join(''),
    isNat20,
    isNat1,
  };
}

export const DiceWidget: React.FC<WidgetComponentProps<DiceWidgetConfig>> = ({
  widget,
  config,
}) => {
  const [rollMode, setRollMode] = useState<'normal' | 'adv' | 'dis'>('normal');
  const [modifier, setModifier] = useState(0);
  const [customFormula, setCustomFormula] = useState('');
  const [history, setHistory] = useState<DiceRollResult[]>([]);
  const [hasWebhook, setHasWebhook] = useState(false);
  const [postingId, setPostingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { publishSnapshot, removeSnapshot, emitActivity } = useDashboardContextBus();

  useEffect(() => {
    bridge
      .getSecretsStatus()
      .then((s) => setHasWebhook(Boolean(s.diceDiscordWebhookUrl || s.discordWebhookUrl)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const lines = history.slice(0, 6).map(
      (h) =>
        `- ${h.label} (${h.formula}): **${h.total}** (${h.breakdown})${h.isNat20 ? ' [NAT 20!]' : h.isNat1 ? ' [NAT 1!]' : ''}`
    );
    publishSnapshot({
      widgetId: widget.id,
      widgetType: 'dice',
      title: widget.title,
      updatedAt: new Date().toLocaleTimeString(),
      summary: [
        `D&D Dice Roller${config.characterName ? ` (${config.characterName})` : ''}`,
        lines.length ? `Recent rolls:\n${lines.join('\n')}` : 'No dice rolled yet this session.',
      ].join('\n'),
    });
  }, [history, config.characterName, publishSnapshot, widget.id, widget.title]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  const postRollToDiscord = async (entry: DiceRollResult) => {
    setPostingId(entry.id);
    setError(null);
    try {
      const color = entry.isNat20 ? 0x10b981 : entry.isNat1 ? 0xf43f5e : 0x6366f1;
      const flair = entry.isNat20 ? ' — CRITICAL NAT 20!' : entry.isNat1 ? ' — NATURAL 1!' : '';
      await bridge.postDiscordWebhook({
        secretKey: 'diceDiscordWebhookUrl',
        username: config.characterName?.trim() || 'Lifeboard Dice Roller',
        embed: {
          title: `🎲 ${entry.label}: ${entry.total}${flair}`,
          description: `**Formula:** \`${entry.formula}\`\n**Breakdown:** ${entry.breakdown}`,
          color,
          footer: 'Rolled from Lifeboard',
        },
      });
      setHistory((prev) =>
        prev.map((h) => (h.id === entry.id ? { ...h, postedToDiscord: true } : h))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post roll to Discord');
    } finally {
      setPostingId(null);
    }
  };

  const executeRoll = (formula: string, label: string, useMode = true) => {
    setError(null);
    try {
      const res = evaluateDiceFormula(formula, useMode ? rollMode : 'normal');
      const entry: DiceRollResult = {
        ...res,
        id: `roll-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        label,
        rolledAt: new Date().toLocaleTimeString(undefined, {
          hour: 'numeric',
          minute: '2-digit',
          second: '2-digit',
        }),
      };
      emitActivity({
        kind: 'dice-roll',
        widgetType: 'dice',
        title: label,
        meta: {
          total: res.total,
          formula: res.formula,
          isNat20: res.isNat20,
          isNat1: res.isNat1,
        },
      });
      setHistory((prev) => [entry, ...prev].slice(0, 20));
      if (config.autoPostDiscord && hasWebhook) {
        void postRollToDiscord(entry);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid roll formula');
    }
  };

  const rollStandard = (sides: number) => {
    const modSuffix = modifier === 0 ? '' : modifier > 0 ? `+${modifier}` : `${modifier}`;
    executeRoll(`1d${sides}${modSuffix}`, `d${sides}${modSuffix}`, sides === 20);
  };

  const latest = history[0] ?? null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      {/* Latest Roll Hero Display */}
      {latest ? (
        <div
          className="item-card"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '10px 12px',
            borderColor: latest.isNat20
              ? 'var(--success)'
              : latest.isNat1
                ? 'var(--danger)'
                : 'color-mix(in oklab, var(--accent) 45%, transparent)',
            background: latest.isNat20
              ? 'color-mix(in oklab, #10b981 14%, transparent)'
              : latest.isNat1
                ? 'color-mix(in oklab, #f43f5e 14%, transparent)'
                : 'var(--accent-soft)',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: '0.84rem' }}>{latest.label}</strong>
              {latest.isNat20 ? (
                <span className="status-inline ok" style={{ padding: '1px 6px', fontSize: '0.68rem' }}>
                  <Sparkles size={10} /> NAT 20!
                </span>
              ) : null}
              {latest.isNat1 ? (
                <span className="status-inline error" style={{ padding: '1px 6px', fontSize: '0.68rem' }}>
                  <AlertCircle size={10} /> NAT 1
                </span>
              ) : null}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 2 }}>
              {latest.breakdown}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <div
              style={{
                fontSize: '1.85rem',
                fontWeight: 800,
                lineHeight: 1,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {latest.total}
            </div>
            {hasWebhook ? (
              <button
                type="button"
                className={`btn btn-icon ${latest.postedToDiscord ? 'btn-primary' : ''}`}
                style={{ width: 28, height: 28 }}
                disabled={postingId === latest.id}
                onClick={() => void postRollToDiscord(latest)}
                title={latest.postedToDiscord ? 'Sent to Discord' : 'Send this roll to Discord Webhook'}
                aria-label="Post roll to Discord"
              >
                {latest.postedToDiscord ? <CheckCircle2 size={13} /> : <Send size={13} />}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Advantage / Disadvantage & Modifier Strip */}
      <div className="field-row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <div className="seg-tabs">
          <button
            type="button"
            className={`seg-tab${rollMode === 'normal' ? ' active' : ''}`}
            onClick={() => setRollMode('normal')}
          >
            Normal
          </button>
          <button
            type="button"
            className={`seg-tab${rollMode === 'adv' ? ' active' : ''}`}
            onClick={() => setRollMode('adv')}
            title="Roll 2d20, keep highest"
          >
            Adv
          </button>
          <button
            type="button"
            className={`seg-tab${rollMode === 'dis' ? ' active' : ''}`}
            onClick={() => setRollMode('dis')}
            title="Roll 2d20, keep lowest"
          >
            Dis
          </button>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.76rem' }}>
          <span style={{ color: 'var(--text-muted)' }}>Mod:</span>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: '2px 7px' }}
            onClick={() => setModifier((m) => m - 1)}
          >
            -
          </button>
          <strong style={{ minWidth: 24, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>
            {modifier >= 0 ? `+${modifier}` : modifier}
          </strong>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: '2px 7px' }}
            onClick={() => setModifier((m) => m + 1)}
          >
            +
          </button>
        </div>
      </div>

      {/* Polyhedral Quick-Roll Buttons */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(48px, 1fr))',
          gap: 6,
        }}
      >
        {STANDARD_DICE.map((sides) => (
          <button
            key={sides}
            type="button"
            className={`btn btn-sm${sides === 20 ? ' btn-primary' : ''}`}
            style={{ fontWeight: 700, padding: '7px 4px' }}
            onClick={() => rollStandard(sides)}
          >
            d{sides}
          </button>
        ))}
      </div>

      {/* Custom Formula Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (customFormula.trim()) {
            executeRoll(customFormula.trim(), customFormula.trim());
          }
        }}
        style={{ display: 'flex', gap: 6 }}
      >
        <input
          className="input"
          style={{ fontSize: '0.82rem', padding: '6px 10px' }}
          placeholder="Formula: 2d6+4, 4d6kh3, 8d6..."
          value={customFormula}
          onChange={(e) => setCustomFormula(e.target.value)}
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={!customFormula.trim()}>
          <Dices size={14} /> Roll
        </button>
      </form>

      {/* Saved Macros */}
      {(config.macros ?? []).length > 0 ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {config.macros.map((m) => (
            <button
              key={m.id}
              type="button"
              className="context-chip enabled"
              onClick={() => executeRoll(m.formula, m.label)}
              title={`Roll ${m.formula}`}
            >
              <span>{m.label}</span>
              <span style={{ opacity: 0.68 }}>({m.formula})</span>
            </button>
          ))}
        </div>
      ) : null}

      {error ? (
        <div className="status-inline error" style={{ fontSize: '0.76rem' }}>
          <AlertCircle size={13} />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Roll History */}
      {history.length > 1 ? (
        <div className="item-list" style={{ gap: 4, flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {history.slice(1, 10).map((item) => (
            <div
              key={item.id}
              className="field-row"
              style={{
                padding: '4px 8px',
                borderRadius: 8,
                background: 'rgba(var(--surface-2-rgb), 0.35)',
                fontSize: '0.75rem',
              }}
            >
              <span style={{ color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <strong>{item.label}</strong> · {item.breakdown}
              </span>
              <strong style={{ marginLeft: 8, fontVariantNumeric: 'tabular-nums' }}>
                {item.total}
              </strong>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
};

export const DiceWidgetSettings: React.FC<WidgetSettingsProps<DiceWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  const [macroLabel, setMacroLabel] = useState('');
  const [macroFormula, setMacroFormula] = useState('');
  const [webhookDraft, setWebhookDraft] = useState('');
  const [hasWebhook, setHasWebhook] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    bridge
      .getSecretsStatus()
      .then((s) => setHasWebhook(Boolean(s.diceDiscordWebhookUrl)))
      .catch(() => {});
  }, []);

  const addMacro = (e: React.FormEvent) => {
    e.preventDefault();
    if (!macroLabel.trim() || !macroFormula.trim()) return;
    onUpdateConfig({
      macros: [
        ...(config.macros ?? []),
        { id: `m-${Date.now()}`, label: macroLabel.trim(), formula: macroFormula.trim() },
      ],
    });
    setMacroLabel('');
    setMacroFormula('');
  };

  const saveWebhook = async () => {
    const res = await bridge.setSecret('diceDiscordWebhookUrl', webhookDraft);
    const status = await bridge.getSecretsStatus();
    setHasWebhook(Boolean(status.diceDiscordWebhookUrl));
    setNotice(
      webhookDraft.trim()
        ? `Dice Discord Webhook saved${res.encrypted ? ' (OS-encrypted)' : ''}.`
        : 'Dice Discord Webhook cleared.'
    );
    setWebhookDraft('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {notice ? (
        <div className="status-inline ok">
          <CheckCircle2 size={14} />
          <span>{notice}</span>
        </div>
      ) : null}

      <label className="field-label">
        Character / Roller Name (optional, used in AI context &amp; Discord posts)
        <input
          className="input"
          placeholder="e.g. Kaelen the Rogue"
          value={config.characterName}
          onChange={(e) => onUpdateConfig({ characterName: e.target.value })}
        />
      </label>

      {/* Saved Roll Macros */}
      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>Saved Roll Macros</div>
        <form onSubmit={addMacro} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }}>
          <input
            className="input"
            placeholder="Label (e.g. Sneak Attack)"
            value={macroLabel}
            onChange={(e) => setMacroLabel(e.target.value)}
          />
          <input
            className="input"
            placeholder="Formula (e.g. 4d6)"
            value={macroFormula}
            onChange={(e) => setMacroFormula(e.target.value)}
          />
          <button type="submit" className="btn btn-primary">
            <Plus size={14} /> Add
          </button>
        </form>

        <div className="item-list">
          {(config.macros ?? []).map((m) => (
            <div key={m.id} className="field-row" style={{ padding: '4px 6px' }}>
              <span style={{ fontSize: '0.83rem' }}>
                <strong>{m.label}</strong> — <code>{m.formula}</code>
              </span>
              <button
                type="button"
                className="btn btn-icon btn-ghost"
                style={{ color: 'var(--danger)' }}
                onClick={() =>
                  onUpdateConfig({ macros: config.macros.filter((it) => it.id !== m.id) })
                }
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Optional Discord Webhook */}
      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="field-row">
          <div>
            <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>
              Optional Discord Webhook (Post Rolls to a Channel)
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              Create a webhook in Discord Channel Settings → Integrations → Webhooks.
            </div>
          </div>
          <span className="pill">{hasWebhook ? 'Webhook Set' : 'Not set'}</span>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="password"
            className="input"
            placeholder={hasWebhook ? 'Enter new webhook URL to replace or blank & Clear' : 'https://discord.com/api/webhooks/...'}
            value={webhookDraft}
            onChange={(e) => setWebhookDraft(e.target.value)}
          />
          <button type="button" className="btn btn-primary" onClick={() => void saveWebhook()}>
            {webhookDraft.trim() ? 'Save' : 'Clear'}
          </button>
        </div>

        <label className="field-row" style={{ cursor: 'pointer' }}>
          <span style={{ fontSize: '0.82rem' }}>Automatically post every roll to Discord</span>
          <input
            type="checkbox"
            checked={config.autoPostDiscord}
            onChange={(e) => onUpdateConfig({ autoPostDiscord: e.target.checked })}
          />
        </label>
      </div>
    </div>
  );
};
