import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Headphones,
  KeyRound,
  ListMusic,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Settings,
  X,
} from 'lucide-react';
import { bridge } from '../services/bridge';
import { useDashboardContextBus } from '../state/contextBus';
import type {
  AbsDashboardResponse,
  AbsEpisodeItem,
  AbsItemSummary,
  AbsPlaybackSession,
  AudiobookshelfWidgetConfig,
} from '../types/dashboard';
import type { WidgetComponentProps, WidgetSettingsProps } from './registry';

const SPEED_OPTIONS = [1, 1.25, 1.5, 1.75, 2] as const;

function formatDurationShort(sec: number): string {
  if (!sec || sec <= 0) return '0m';
  const totalMin = Math.round(sec / 60);
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hrs === 0) return `${mins}m`;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

function formatTimeCode(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function findTrackForGlobalTime(
  session: AbsPlaybackSession,
  globalTime: number
): { trackIdx: number; localOffset: number } {
  const clamped = Math.max(0, Math.min(session.duration || 0, globalTime));
  for (let i = session.tracks.length - 1; i >= 0; i--) {
    const tr = session.tracks[i];
    if (clamped >= tr.startOffset) {
      return { trackIdx: i, localOffset: Math.max(0, clamped - tr.startOffset) };
    }
  }
  return { trackIdx: 0, localOffset: 0 };
}

export const AudiobookshelfWidget: React.FC<WidgetComponentProps<AudiobookshelfWidgetConfig>> = ({
  widget,
  config,
  onOpenSettings,
}) => {
  const [tab, setTab] = useState<'in-progress' | 'recent'>(config.defaultTab || 'in-progress');
  const [data, setData] = useState<AbsDashboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Inline podcast episode browser state
  const [episodesView, setEpisodesView] = useState<{
    libraryItemId: string;
    title: string;
    author: string;
    episodes: AbsEpisodeItem[];
  } | null>(null);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);

  // Native in-widget audio player state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playerSession, setPlayerSession] = useState<AbsPlaybackSession | null>(null);
  const [trackIndex, setTrackIndex] = useState(0);
  const [pendingSeekOffset, setPendingSeekOffset] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [globalTime, setGlobalTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [startingPlayId, setStartingPlayId] = useState<string | null>(null);

  const lastSyncedTimeRef = useRef<number>(0);
  const lastSyncTimestampRef = useRef<number>(0);

  const { publishSnapshot, removeSnapshot } = useDashboardContextBus();

  const loadAbs = useCallback(async () => {
    if (!config.serverUrl?.trim()) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await bridge.fetchAudiobookshelf({
        serverUrl: config.serverUrl,
        limit: config.limit || 10,
      });
      setData(res);

      const ipLines = res.inProgress.map((item) => {
        const pct = Math.round(item.progress * 100);
        const left = formatDurationShort(Math.max(0, item.durationSec - item.currentTimeSec));
        const label = item.seriesTitle ? `${item.seriesTitle} — ${item.title}` : item.title;
        return `- "${label}" by ${item.author} (${pct}% done, ${left} remaining)`;
      });
      publishSnapshot({
        widgetId: widget.id,
        widgetType: 'audiobookshelf',
        title: widget.title,
        updatedAt: new Date(res.fetchedAt).toLocaleTimeString(),
        summary: [
          `Audiobookshelf listening stats: ${formatDurationShort(res.stats.todaySec)} today, ${formatDurationShort(res.stats.totalSec)} total`,
          `Currently listening (${res.inProgress.length}):`,
          ...(ipLines.length ? ipLines : ['- None in progress']),
        ].join('\n'),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reach Audiobookshelf');
    } finally {
      setLoading(false);
    }
  }, [config.serverUrl, config.limit, publishSnapshot, widget.id, widget.title]);

  useEffect(() => {
    void loadAbs();
    const timer = window.setInterval(
      () => void loadAbs(),
      Math.max(5, config.refreshMinutes || 15) * 60000
    );
    return () => window.clearInterval(timer);
  }, [loadAbs, config.refreshMinutes]);

  useEffect(() => () => removeSnapshot(widget.id), [removeSnapshot, widget.id]);

  // Sync progress back to Audiobookshelf server
  const pushProgressToServer = useCallback(
    async (session: AbsPlaybackSession, currentSec: number, isFinished = false) => {
      if (!config.serverUrl?.trim()) return;
      lastSyncedTimeRef.current = currentSec;
      lastSyncTimestampRef.current = Date.now();
      await bridge
        .syncAbsProgress({
          serverUrl: config.serverUrl,
          libraryItemId: session.libraryItemId,
          episodeId: session.episodeId,
          currentTime: currentSec,
          duration: session.duration,
          isFinished,
        })
        .catch(() => {});
    },
    [config.serverUrl]
  );

  // Start playing an audiobook or specific podcast episode right inside the widget
  const handleStartPlay = async (libraryItemId: string, episodeId?: string) => {
    const playKey = episodeId ? `${libraryItemId}:${episodeId}` : libraryItemId;
    setStartingPlayId(playKey);
    setError(null);
    try {
      // Save previous session progress before switching tracks
      if (playerSession) {
        await pushProgressToServer(playerSession, globalTime);
      }

      const session = await bridge.startAbsPlayback({
        serverUrl: config.serverUrl,
        libraryItemId,
        episodeId,
      });

      const { trackIdx, localOffset } = findTrackForGlobalTime(session, session.currentTime);
      setPlayerSession(session);
      setTrackIndex(trackIdx);
      setPendingSeekOffset(localOffset);
      setGlobalTime(session.currentTime);
      setIsPlaying(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start playback');
    } finally {
      setStartingPlayId(null);
    }
  };

  // Load podcast episode list inline
  const handleOpenEpisodes = async (libraryItemId: string) => {
    setLoadingEpisodes(true);
    setError(null);
    try {
      const res = await bridge.fetchAbsPodcastEpisodes({
        serverUrl: config.serverUrl,
        libraryItemId,
      });
      setEpisodesView({
        libraryItemId,
        title: res.title,
        author: res.author,
        episodes: res.episodes,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load podcast episodes');
    } finally {
      setLoadingEpisodes(false);
    }
  };

  // Apply playbackRate whenever it changes or track switches
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, playerSession?.sessionId, trackIndex]);

  const seekToGlobal = (nextGlobalSec: number) => {
    if (!playerSession) return;
    const clamped = Math.max(0, Math.min(playerSession.duration || 0, nextGlobalSec));
    const { trackIdx, localOffset } = findTrackForGlobalTime(playerSession, clamped);
    setGlobalTime(clamped);

    if (trackIdx === trackIndex && audioRef.current) {
      audioRef.current.currentTime = localOffset;
    } else {
      setTrackIndex(trackIdx);
      setPendingSeekOffset(localOffset);
    }
    void pushProgressToServer(playerSession, clamped);
  };

  const togglePlayPause = () => {
    const el = audioRef.current;
    if (!el || !playerSession) return;
    if (el.paused) {
      void el.play().catch(() => {});
    } else {
      el.pause();
      void pushProgressToServer(playerSession, globalTime);
    }
  };

  const closePlayer = () => {
    if (audioRef.current) audioRef.current.pause();
    if (playerSession) {
      void pushProgressToServer(playerSession, globalTime).then(() => void loadAbs());
    }
    setPlayerSession(null);
    setIsPlaying(false);
  };

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate as (typeof SPEED_OPTIONS)[number]);
    setPlaybackRate(SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length]);
  };

  const activeTrack = playerSession?.tracks[trackIndex];

  if (!config.serverUrl?.trim()) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Connect your self-hosted <strong>Audiobookshelf</strong> server to browse audiobooks &amp;
          podcast episodes and play them directly inside this widget with automatic progress sync.
        </p>
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
          <Settings size={14} /> Connect Audiobookshelf
        </button>
      </div>
    );
  }

  const items: AbsItemSummary[] =
    tab === 'in-progress' ? data?.inProgress ?? [] : data?.recentlyAdded ?? [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      {/* Built-in Audio Player Bar */}
      {playerSession && activeTrack ? (
        <div
          className="item-card"
          style={{
            padding: '9px 11px',
            borderColor: 'color-mix(in oklab, var(--accent) 55%, transparent)',
            background: 'var(--accent-soft)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            flexShrink: 0,
          }}
        >
          <audio
            ref={audioRef}
            key={`${playerSession.sessionId}-${trackIndex}`}
            src={activeTrack.proxyUrl}
            preload="metadata"
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              el.playbackRate = playbackRate;
              if (pendingSeekOffset !== null) {
                el.currentTime = Math.min(el.duration || pendingSeekOffset, pendingSeekOffset);
                setPendingSeekOffset(null);
              }
              if (isPlaying) {
                void el.play().catch(() => setIsPlaying(false));
              }
            }}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onTimeUpdate={(e) => {
              const curGlobal = activeTrack.startOffset + e.currentTarget.currentTime;
              setGlobalTime(curGlobal);
              if (
                Date.now() - lastSyncTimestampRef.current >= 15000 &&
                Math.abs(curGlobal - lastSyncedTimeRef.current) >= 4
              ) {
                void pushProgressToServer(playerSession, curGlobal);
              }
            }}
            onEnded={() => {
              if (trackIndex + 1 < playerSession.tracks.length) {
                setTrackIndex(trackIndex + 1);
                setPendingSeekOffset(0);
              } else {
                setIsPlaying(false);
                void pushProgressToServer(playerSession, playerSession.duration, true).then(
                  () => void loadAbs()
                );
              }
            }}
            onError={() => {
              setIsPlaying(false);
              setError('Audio stream error — check Audiobookshelf server connection or audio codec.');
            }}
          />

          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            {playerSession.coverDataUrl ? (
              <img
                src={playerSession.coverDataUrl}
                alt=""
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 8,
                  objectFit: 'cover',
                  flexShrink: 0,
                }}
              />
            ) : (
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 8,
                  background: 'rgba(var(--surface-rgb), 0.7)',
                  color: 'var(--accent)',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <Headphones size={18} />
              </div>
            )}

            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 650,
                  fontSize: '0.82rem',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {playerSession.title}
              </div>
              {playerSession.subtitle ? (
                <div
                  style={{
                    fontSize: '0.72rem',
                    color: 'var(--text-secondary)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {playerSession.subtitle}
                </div>
              ) : null}
            </div>

            <button
              type="button"
              className="btn btn-icon btn-ghost"
              style={{ width: 24, height: 24 }}
              onClick={closePlayer}
              title="Stop & sync progress"
              aria-label="Close player"
            >
              <X size={13} />
            </button>
          </div>

          {/* Seek Bar */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <input
              type="range"
              min={0}
              max={Math.max(1, Math.floor(playerSession.duration))}
              value={Math.floor(globalTime)}
              onChange={(e) => seekToGlobal(Number(e.target.value))}
              aria-label="Playback position"
              style={{ width: '100%', cursor: 'pointer' }}
            />
            <div
              className="field-row"
              style={{ fontSize: '0.69rem', color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}
            >
              <span>{formatTimeCode(globalTime)}</span>
              <span>{formatTimeCode(playerSession.duration)}</span>
            </div>
          </div>

          {/* Transport Controls */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              style={{ fontSize: '0.73rem', padding: '3px 7px' }}
              onClick={cycleSpeed}
              title="Change playback speed"
            >
              {playbackRate}x
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: '4px 8px', fontSize: '0.73rem' }}
                onClick={() => seekToGlobal(globalTime - 15)}
                title="Back 15 seconds"
              >
                <RotateCcw size={12} /> 15s
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ padding: '5px 12px' }}
                onClick={togglePlayPause}
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause size={14} /> : <Play size={14} />}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: '4px 8px', fontSize: '0.73rem' }}
                onClick={() => seekToGlobal(globalTime + 30)}
                title="Forward 30 seconds"
              >
                30s <RotateCw size={12} />
              </button>
            </div>

            <span style={{ fontSize: '0.69rem', color: 'var(--text-muted)' }}>
              {playerSession.tracks.length > 1
                ? `Track ${trackIndex + 1}/${playerSession.tracks.length}`
                : 'Synced'}
            </span>
          </div>
        </div>
      ) : null}

      {/* Podcast Episodes Drill-Down View */}
      {episodesView ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minHeight: 0 }}>
          <div className="field-row" style={{ gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setEpisodesView(null)}
            >
              <ArrowLeft size={13} /> Back
            </button>
            <strong
              style={{
                fontSize: '0.84rem',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                flex: 1,
              }}
            >
              {episodesView.title} ({episodesView.episodes.length})
            </strong>
          </div>

          <div className="item-list" style={{ gap: 6, flex: 1, minHeight: 0, overflowY: 'auto' }}>
            {episodesView.episodes.map((ep) => {
              const pct = Math.round(ep.progress * 100);
              const playKey = `${ep.libraryItemId}:${ep.id}`;
              const isActive =
                playerSession?.libraryItemId === ep.libraryItemId &&
                playerSession?.episodeId === ep.id;
              return (
                <div
                  key={ep.id}
                  className="item-card"
                  style={{
                    padding: '8px 10px',
                    borderColor: isActive ? 'var(--accent)' : undefined,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.82rem' }}>{ep.title}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <span>{formatDurationShort(ep.durationSec)}</span>
                        {ep.publishedAt ? (
                          <span>
                            · {new Date(ep.publishedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                          </span>
                        ) : null}
                        {ep.isFinished ? (
                          <span style={{ color: '#6ee7b7' }}>· Finished</span>
                        ) : pct > 0 ? (
                          <span style={{ color: 'var(--accent-strong)' }}>· {pct}%</span>
                        ) : null}
                      </div>
                    </div>

                    <button
                      type="button"
                      className={`btn btn-icon ${isActive ? 'btn-primary' : ''}`}
                      style={{ width: 30, height: 30, flexShrink: 0 }}
                      disabled={startingPlayId === playKey}
                      onClick={() =>
                        isActive ? togglePlayPause() : void handleStartPlay(ep.libraryItemId, ep.id)
                      }
                      title={`Play "${ep.title}"`}
                      aria-label={`Play ${ep.title}`}
                    >
                      {isActive && isPlaying ? <Pause size={13} /> : <Play size={13} />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <>
          {/* Header tabs & listening stats */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap', flexShrink: 0 }}>
            <div className="seg-tabs">
              <button
                type="button"
                className={`seg-tab${tab === 'in-progress' ? ' active' : ''}`}
                onClick={() => setTab('in-progress')}
              >
                Listening {data ? `(${data.inProgress.length})` : ''}
              </button>
              <button
                type="button"
                className={`seg-tab${tab === 'recent' ? ' active' : ''}`}
                onClick={() => setTab('recent')}
              >
                Recent {data ? `(${data.recentlyAdded.length})` : ''}
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              {data && !data.missingToken ? (
                <span className="pill" style={{ fontSize: '0.71rem' }} title={`Total listening time: ${formatDurationShort(data.stats.totalSec)}`}>
                  <Clock size={11} style={{ color: 'var(--accent)' }} />
                  Today {formatDurationShort(data.stats.todaySec)}
                </span>
              ) : null}
              <button
                type="button"
                className="btn btn-icon btn-ghost"
                onClick={() => void loadAbs()}
                disabled={loading}
                title="Refresh Audiobookshelf"
                aria-label="Refresh Audiobookshelf"
              >
                <RefreshCw size={13} />
              </button>
            </div>
          </div>

          {data?.missingToken ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
              <div className="status-inline error">
                <KeyRound size={13} />
                <span>Audiobookshelf API Token missing</span>
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
                <KeyRound size={13} /> Set API Token
              </button>
            </div>
          ) : null}

          {error ? (
            <div className="status-inline error">
              <AlertCircle size={14} />
              <span>{error}</span>
            </div>
          ) : null}

          {!data && loading ? (
            <div style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>
              Connecting to Audiobookshelf...
            </div>
          ) : items.length === 0 && !data?.missingToken && !error ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.83rem' }}>
              {tab === 'in-progress'
                ? 'No audiobooks or podcast episodes currently in progress.'
                : 'No recently added items or podcast episodes found.'}
            </div>
          ) : (
            <div className="item-list" style={{ gap: 8, flex: 1, minHeight: 0, overflowY: 'auto' }}>
              {items.map((item) => {
                const pct = Math.round(item.progress * 100);
                const leftSec = Math.max(0, item.durationSec - item.currentTimeSec);
                const playKey = item.episodeId ? `${item.id}:${item.episodeId}` : item.id;
                const isActive =
                  playerSession?.libraryItemId === item.id &&
                  (playerSession?.episodeId ?? '') === (item.episodeId ?? '');
                const canPlayDirectly = item.mediaType !== 'podcast' || Boolean(item.episodeId);

                return (
                  <div
                    key={playKey}
                    className="item-card"
                    style={{
                      display: 'flex',
                      gap: 10,
                      alignItems: 'center',
                      padding: '8px 10px',
                      borderColor: isActive ? 'var(--accent)' : undefined,
                    }}
                  >
                    {item.coverDataUrl ? (
                      <img
                        src={item.coverDataUrl}
                        alt=""
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 8,
                          objectFit: 'cover',
                          flexShrink: 0,
                          border: '1px solid var(--border-subtle)',
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 8,
                          background: 'var(--accent-soft)',
                          color: 'var(--accent)',
                          display: 'grid',
                          placeItems: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <Headphones size={20} />
                      </div>
                    )}

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontWeight: 650,
                          fontSize: '0.83rem',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                        title={item.title}
                      >
                        {item.title}
                      </div>

                      <div
                        style={{
                          fontSize: '0.73rem',
                          color: 'var(--text-secondary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.seriesTitle ? `${item.seriesTitle}` : item.author}
                      </div>

                      {pct > 0 || tab === 'in-progress' ? (
                        <div style={{ marginTop: 5 }}>
                          <div
                            style={{
                              height: 5,
                              borderRadius: 999,
                              background: 'rgba(var(--surface-2-rgb), 0.9)',
                              overflow: 'hidden',
                            }}
                          >
                            <div
                              style={{
                                width: `${pct}%`,
                                height: '100%',
                                background: 'var(--accent)',
                                borderRadius: 999,
                              }}
                            />
                          </div>
                          <div
                            className="field-row"
                            style={{ fontSize: '0.69rem', color: 'var(--text-muted)', marginTop: 2 }}
                          >
                            <span>{pct}%</span>
                            <span>{formatDurationShort(leftSec)} left</span>
                          </div>
                        </div>
                      ) : (
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 3 }}>
                          {formatDurationShort(item.durationSec)}
                          {item.publishedAt
                            ? ` · ${new Date(item.publishedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
                            : ''}
                        </div>
                      )}
                    </div>

                    {/* Action buttons: Play directly, Browse Episodes (for podcasts), Open Web */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                      {canPlayDirectly ? (
                        <button
                          type="button"
                          className={`btn btn-icon ${isActive ? 'btn-primary' : ''}`}
                          style={{ width: 30, height: 30 }}
                          disabled={startingPlayId === playKey}
                          onClick={() =>
                            isActive
                              ? togglePlayPause()
                              : void handleStartPlay(item.id, item.episodeId)
                          }
                          title={isActive && isPlaying ? 'Pause' : `Play "${item.title}"`}
                          aria-label={isActive && isPlaying ? 'Pause' : `Play ${item.title}`}
                        >
                          {isActive && isPlaying ? <Pause size={13} /> : <Play size={13} />}
                        </button>
                      ) : null}

                      {item.mediaType === 'podcast' ? (
                        <button
                          type="button"
                          className="btn btn-icon btn-ghost"
                          style={{ width: 28, height: 28 }}
                          disabled={loadingEpisodes}
                          onClick={() => void handleOpenEpisodes(item.id)}
                          title="Browse all episodes"
                          aria-label={`Browse episodes of ${item.seriesTitle || item.title}`}
                        >
                          <ListMusic size={14} />
                        </button>
                      ) : null}

                      <button
                        type="button"
                        className="btn btn-icon btn-ghost"
                        style={{ width: 26, height: 26 }}
                        onClick={() => void bridge.openExternal(item.webUrl)}
                        title="Open in Audiobookshelf web UI"
                        aria-label="Open in browser"
                      >
                        <ExternalLink size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export const AudiobookshelfWidgetSettings: React.FC<WidgetSettingsProps<AudiobookshelfWidgetConfig>> = ({
  config,
  onUpdateConfig,
}) => {
  const [tokenDraft, setTokenDraft] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    bridge
      .getSecretsStatus()
      .then((s) => setHasToken(Boolean(s.audiobookshelfToken)))
      .catch(() => {});
  }, []);

  const saveToken = async () => {
    const res = await bridge.setSecret('audiobookshelfToken', tokenDraft);
    const status = await bridge.getSecretsStatus();
    setHasToken(Boolean(status.audiobookshelfToken));
    setNotice(
      tokenDraft.trim()
        ? `Audiobookshelf token saved${res.encrypted ? ' (OS-encrypted)' : ''}.`
        : 'Audiobookshelf token cleared.'
    );
    setTokenDraft('');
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
        Audiobookshelf Server URL
        <input
          className="input"
          placeholder="https://abs.yourdomain.com or http://192.168.1.50:13378"
          value={config.serverUrl}
          onChange={(e) => onUpdateConfig({ serverUrl: e.target.value })}
        />
      </label>

      <div className="item-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="field-row">
          <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>
            Audiobookshelf API Token (Settings → Users → API Token / API Keys)
          </span>
          <span className="pill">{hasToken ? 'Token Saved' : 'Not set'}</span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="password"
            className="input"
            placeholder={hasToken ? 'Enter new token to replace or leave blank & click Clear' : 'Paste Bearer token...'}
            value={tokenDraft}
            onChange={(e) => setTokenDraft(e.target.value)}
          />
          <button type="button" className="btn btn-primary" onClick={() => void saveToken()}>
            {tokenDraft.trim() ? 'Save' : 'Clear'}
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
        <label className="field-label">
          Default Tab
          <select
            className="select"
            value={config.defaultTab || 'in-progress'}
            onChange={(e) =>
              onUpdateConfig({ defaultTab: e.target.value as 'in-progress' | 'recent' })
            }
          >
            <option value="in-progress">Continue Listening</option>
            <option value="recent">Recent Episodes &amp; Books</option>
          </select>
        </label>
        <label className="field-label">
          Items Limit
          <input
            type="number"
            min={4}
            max={20}
            className="input"
            value={config.limit || 10}
            onChange={(e) => onUpdateConfig({ limit: Number(e.target.value) || 10 })}
          />
        </label>
        <label className="field-label">
          Refresh (min)
          <input
            type="number"
            min={5}
            max={120}
            className="input"
            value={config.refreshMinutes || 15}
            onChange={(e) => onUpdateConfig({ refreshMinutes: Number(e.target.value) || 15 })}
          />
        </label>
      </div>
    </div>
  );
};
