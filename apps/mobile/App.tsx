import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  DISMISSAL_OPTIONS,
  FORMAT_RULES,
  changeBowler,
  completeMatch,
  computeMatchState,
  endInnings,
  getFormatRules,
  isDismissalAllowed,
  recordDelivery,
  resolveBattingFirstTeamId,
  startInnings,
  swapStrike,
  undoLastDelivery,
} from '@cricket/engine';
import type {
  DeliveryInput,
  DismissalType,
  ExtraType,
  MatchConfig,
  MatchFormat,
  TossDecision,
} from '@cricket/engine';
import {
  deleteMatchSQLite,
  listMatchesSQLite,
  loadSession,
  saveSession,
  upsertMatchSQLite,
} from './src/db/sqlite';
import type { MobileUser } from './src/db/sqlite';
import { syncWithServer } from './src/sync/syncService';
import { THEME } from './src/theme';

type Screen =
  | 'dashboard'
  | 'login'
  | 'register'
  | 'create'
  | 'players'
  | 'live'
  | 'overs'
  | 'batting'
  | 'bowling'
  | 'result'
  | 'history'
  | 'profile';

export default function App() {
  const [screen, setScreen] = useState<Screen>('dashboard');
  const [user, setUser] = useState<MobileUser | null>(null);
  const [matches, setMatches] = useState<MatchConfig[]>([]);
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [syncLabel, setSyncLabel] = useState<'Offline' | 'Synced' | 'Syncing'>('Offline');

  // Auth form states
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');

  // Match creation states
  const [matchName, setMatchName] = useState('Club Match');
  const [teamAName, setTeamAName] = useState('Team Alpha');
  const [teamBName, setTeamBName] = useState('Team Beta');
  const [format, setFormat] = useState<MatchFormat>('T20');
  const [oversInput, setOversInput] = useState('20');
  const [tossWinner, setTossWinner] = useState<'A' | 'B'>('A');
  const [tossDecision, setTossDecision] = useState<TossDecision>('bat');

  // Modals on Live Scoring
  const [wicketModalOpen, setWicketModalOpen] = useState(false);
  const [selectedDismissal, setSelectedDismissal] = useState<DismissalType>('bowled');
  const [wicketExtraType, setWicketExtraType] = useState<ExtraType>('none');
  const [extrasModal, setExtrasModal] = useState<null | 'wide' | 'no_ball' | 'bye' | 'leg_bye' | 'penalty'>(null);

  useEffect(() => {
    void (async () => {
      const savedUser = await loadSession();
      setUser(savedUser);
      const localMatches = await listMatchesSQLite();
      setMatches(localMatches);
    })();
  }, []);

  const persistMatch = useCallback(async (updated: MatchConfig) => {
    await upsertMatchSQLite(updated, false);
    setMatches((prev) => {
      const idx = prev.findIndex((m) => m.id === updated.id);
      return idx === -1 ? [updated, ...prev] : prev.map((m) => (m.id === updated.id ? updated : m));
    });
  }, []);

  const matchStates = useMemo(() => matches.map((m) => computeMatchState(m)), [matches]);
  const activeState = useMemo(
    () => matchStates.find((ms) => ms.match.id === activeMatchId) ?? null,
    [matchStates, activeMatchId],
  );

  const handleCreateMatch = async () => {
    const overs = format === 'TEST' ? null : Math.max(1, parseInt(oversInput, 10) || 20);
    const rules = getFormatRules(format, overs);
    const id = `m-${Date.now()}`;
    const now = new Date().toISOString();
    const mkPlayers = (prefix: string, label: string) =>
      Array.from({ length: 11 }, (_, i) => ({ id: `${id}-${prefix}${i + 1}`, name: `${label} ${i + 1}` }));
    const playersA = mkPlayers('a', teamAName.slice(0, 3).toUpperCase());
    const playersB = mkPlayers('b', teamBName.slice(0, 3).toUpperCase());
    const battingFirstTeamId = resolveBattingFirstTeamId(tossWinner, tossDecision);

    const newMatch: MatchConfig = {
      id,
      userId: user?.id,
      name: matchName.trim() || 'Match',
      format,
      oversPerInnings: rules.oversPerInnings,
      maxInnings: rules.maxInnings,
      maxOversPerBowler: rules.maxOversPerBowler,
      freeHitOnNoBall: rules.freeHitOnNoBall,
      tossWinnerTeamId: tossWinner,
      tossDecision,
      battingFirstTeamId,
      teamA: { id: 'A', name: teamAName.trim() || 'Team A', players: playersA, playingXIIds: playersA.map((p) => p.id) },
      teamB: { id: 'B', name: teamBName.trim() || 'Team B', players: playersB, playingXIIds: playersB.map((p) => p.id) },
      createdAt: now,
      updatedAt: now,
      status: 'setup',
      inningsSetups: [],
      deliveries: [],
      version: 1,
    };

    await persistMatch(newMatch);
    setActiveMatchId(id);
    setScreen('players');
  };

  const handleStartFirstInnings = async () => {
    if (!activeState) return;
    const m = activeState.match;
    const batTeam = m.battingFirstTeamId === 'A' ? m.teamA : m.teamB;
    const bowlTeam = m.battingFirstTeamId === 'A' ? m.teamB : m.teamA;
    const updated = startInnings(m, {
      inningsNumber: 1,
      battingTeamId: batTeam.id,
      bowlingTeamId: bowlTeam.id,
      openingStrikerId: batTeam.playingXIIds[0],
      openingNonStrikerId: batTeam.playingXIIds[1],
      openingBowlerId: bowlTeam.playingXIIds[0],
    });
    await persistMatch(updated);
    setScreen('live');
  };

  const scoreBall = async (partial: Partial<DeliveryInput>) => {
    if (!activeState?.currentInnings) return;
    const inn = activeState.currentInnings;
    if (!inn.strikerId || !inn.nonStrikerId || !inn.currentBowlerId) {
      Alert.alert('Players needed', 'Select striker, non-striker, and bowler.');
      return;
    }
    try {
      const updated = recordDelivery(activeState.match, inn.inningsNumber, {
        strikerId: inn.strikerId,
        nonStrikerId: inn.nonStrikerId,
        bowlerId: inn.currentBowlerId,
        batRuns: 0,
        extraType: 'none',
        ...partial,
      });
      await persistMatch(updated);
    } catch (err) {
      Alert.alert('Scoring rule', err instanceof Error ? err.message : 'Unable to record ball.');
    }
  };

  const handleSync = async () => {
    if (!user?.token) {
      setSyncLabel('Offline');
      Alert.alert('Offline Mode', 'Sign in while online to sync matches across devices.');
      return;
    }
    setSyncLabel('Syncing');
    try {
      const merged = await syncWithServer(user.token);
      setMatches(merged);
      setSyncLabel('Synced');
    } catch {
      setSyncLabel('Offline');
      Alert.alert('Saved locally', 'Server unreachable. All scoring data is safely saved in SQLite.');
    }
  };

  const handleLocalAuth = async (isRegister: boolean) => {
    if (!authEmail.trim() || authPassword.length < 6) {
      Alert.alert('Validation', 'Enter a valid email and 6+ character password.');
      return;
    }
    const mobileUser: MobileUser = {
      id: `user-${Date.now()}`,
      token: null,
      name: isRegister ? authName.trim() || 'Scorer' : authEmail.split('@')[0],
      email: authEmail.trim().toLowerCase(),
      preferredFormat: 'T20',
      createdAt: new Date().toISOString(),
    };
    await saveSession(mobileUser);
    setUser(mobileUser);
    setScreen('dashboard');
  };

  const renderMatchTabs = () => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabStrip}>
      {(
        [
          ['live', 'Live'],
          ['overs', 'Overs'],
          ['batting', 'Batting'],
          ['bowling', 'Bowling'],
          ['result', 'Result'],
        ] as Array<[Screen, string]>
      ).map(([id, label]) => (
        <TouchableOpacity
          key={id}
          onPress={() => setScreen(id)}
          style={[styles.tabBtn, screen === id && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, screen === id && styles.tabTextActive]}>{label}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <View style={styles.topbar}>
        <TouchableOpacity onPress={() => setScreen('dashboard')}>
          <Text style={styles.brand}>🏏 PitchCalc</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => void handleSync()} style={styles.syncPill}>
          <Text style={styles.syncText}>{syncLabel}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* DASHBOARD */}
        {screen === 'dashboard' && (
          <View style={styles.stack}>
            <View style={styles.heroCard}>
              <Text style={styles.heroTitle}>Cricket Score Calculator</Text>
              <Text style={styles.heroSub}>MCC-compliant scoring · Offline SQLite storage</Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={() => setScreen('create')}>
                <Text style={styles.primaryBtnText}>+ Create New Match</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.sectionTitle}>My Matches ({matchStates.length})</Text>
            {matchStates.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.muted}>No matches yet. Tap Create New Match to start scoring.</Text>
              </View>
            ) : (
              matchStates.map((ms) => (
                <TouchableOpacity
                  key={ms.match.id}
                  style={styles.card}
                  onPress={() => {
                    setActiveMatchId(ms.match.id);
                    setScreen(ms.status === 'setup' ? 'players' : 'live');
                  }}
                >
                  <Text style={styles.cardTitle}>{ms.match.name}</Text>
                  <Text style={styles.muted}>
                    {ms.match.teamA.name} vs {ms.match.teamB.name} · {ms.match.format}
                  </Text>
                  {ms.currentInnings && (
                    <Text style={styles.scoreLine}>
                      {ms.currentInnings.battingTeamName}: {ms.currentInnings.totalRuns}/{ms.currentInnings.totalWickets} ({ms.currentInnings.oversDisplay})
                    </Text>
                  )}
                  <Text style={styles.resultLine}>{ms.result.summary}</Text>
                </TouchableOpacity>
              ))
            )}
          </View>
        )}

        {/* CREATE MATCH */}
        {screen === 'create' && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Create Match</Text>
            <Text style={styles.label}>Match Name</Text>
            <TextInput style={styles.input} value={matchName} onChangeText={setMatchName} />
            <Text style={styles.label}>Team A Name</Text>
            <TextInput style={styles.input} value={teamAName} onChangeText={setTeamAName} />
            <Text style={styles.label}>Team B Name</Text>
            <TextInput style={styles.input} value={teamBName} onChangeText={setTeamBName} />
            <Text style={styles.label}>Format</Text>
            <View style={styles.rowWrap}>
              {(['T10', 'T20', 'ODI', 'TEST', 'CUSTOM'] as MatchFormat[]).map((f) => (
                <TouchableOpacity
                  key={f}
                  onPress={() => {
                    setFormat(f);
                    const ov = FORMAT_RULES[f].oversPerInnings;
                    if (ov !== null) setOversInput(String(ov));
                  }}
                  style={[styles.chip, format === f && styles.chipActive]}
                >
                  <Text style={[styles.chipText, format === f && styles.chipTextActive]}>{f}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {format !== 'TEST' && (
              <>
                <Text style={styles.label}>Overs per Innings</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="number-pad"
                  value={oversInput}
                  onChangeText={setOversInput}
                />
              </>
            )}
            <Text style={styles.label}>Toss Winner & Decision</Text>
            <View style={styles.rowWrap}>
              <TouchableOpacity
                style={[styles.chip, tossWinner === 'A' && styles.chipActive]}
                onPress={() => setTossWinner('A')}
              >
                <Text style={[styles.chipText, tossWinner === 'A' && styles.chipTextActive]}>{teamAName}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.chip, tossWinner === 'B' && styles.chipActive]}
                onPress={() => setTossWinner('B')}
              >
                <Text style={[styles.chipText, tossWinner === 'B' && styles.chipTextActive]}>{teamBName}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.chip, tossDecision === 'bat' && styles.chipActive]}
                onPress={() => setTossDecision('bat')}
              >
                <Text style={[styles.chipText, tossDecision === 'bat' && styles.chipTextActive]}>Bat</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.chip, tossDecision === 'bowl' && styles.chipActive]}
                onPress={() => setTossDecision('bowl')}
              >
                <Text style={[styles.chipText, tossDecision === 'bowl' && styles.chipTextActive]}>Bowl</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => void handleCreateMatch()}>
              <Text style={styles.primaryBtnText}>Next: Select Players</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* SELECT PLAYERS */}
        {screen === 'players' && activeState && (
          <View style={styles.stack}>
            <Text style={styles.sectionTitle}>Select Players & Playing XI</Text>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{activeState.match.teamA.name} (11)</Text>
              {activeState.match.teamA.players.slice(0, 11).map((p, idx) => (
                <Text key={p.id} style={styles.playerItem}>{idx + 1}. {p.name}</Text>
              ))}
            </View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{activeState.match.teamB.name} (11)</Text>
              {activeState.match.teamB.players.slice(0, 11).map((p, idx) => (
                <Text key={p.id} style={styles.playerItem}>{idx + 1}. {p.name}</Text>
              ))}
            </View>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => void handleStartFirstInnings()}>
              <Text style={styles.primaryBtnText}>Start Live Scoring</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* LIVE SCORING */}
        {screen === 'live' && activeState?.currentInnings && (() => {
          const inn = activeState.currentInnings;
          const striker = inn.battingScorecard.find((b) => b.playerId === inn.strikerId);
          const nonStriker = inn.battingScorecard.find((b) => b.playerId === inn.nonStrikerId);
          const bowler = inn.bowlingScorecard.find((b) => b.playerId === inn.currentBowlerId);
          return (
            <View style={styles.stack}>
              {renderMatchTabs()}
              <View style={styles.heroCard}>
                <Text style={styles.heroSub}>{inn.battingTeamName} · Inn {inn.inningsNumber}</Text>
                <Text style={styles.heroScore}>
                  {inn.totalRuns}/{inn.totalWickets}{' '}
                  <Text style={{ fontSize: 18, color: '#a7f3d0' }}>({inn.oversDisplay})</Text>
                </Text>
                {inn.isFreeHit && (
                  <View style={styles.freeHitPill}>
                    <Text style={styles.freeHitText}>FREE HIT</Text>
                  </View>
                )}
                <Text style={styles.heroSub}>
                  CRR {inn.runRate.toFixed(2)}
                  {inn.target !== null ? ` · Target ${inn.target} · RRR ${inn.requiredRunRate?.toFixed(2) ?? '—'}` : ''}
                </Text>
                <View style={[styles.rowWrap, { marginTop: 8 }]}>
                  {inn.lastSixDeliveries.map((d) => (
                    <View key={d.event.clientEventId} style={[styles.ballChip, d.isWicket && { backgroundColor: THEME.wicket }]}>
                      <Text style={styles.ballChipText}>{d.displayLabel}</Text>
                    </View>
                  ))}
                </View>
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>
                  {striker?.name ?? 'Striker'}* — {striker?.runs ?? 0} ({striker?.balls ?? 0})
                </Text>
                <Text style={styles.muted}>
                  {nonStriker?.name ?? 'Non-striker'} — {nonStriker?.runs ?? 0} ({nonStriker?.balls ?? 0})
                </Text>
                <Text style={[styles.muted, { marginTop: 6 }]}>
                  Bowler: {bowler?.name ?? '—'} ({bowler?.wickets ?? 0}/{bowler?.runs ?? 0} in {bowler?.overs ?? '0.0'})
                </Text>
              </View>

              {/* Big Scoring Buttons */}
              <View style={styles.runGrid}>
                {[0, 1, 2, 3, 4, 5, 6].map((r) => (
                  <TouchableOpacity
                    key={r}
                    disabled={inn.isComplete}
                    style={[
                      styles.scoreBtn,
                      r === 4 && { borderColor: THEME.four, backgroundColor: '#e0f2fe' },
                      r === 6 && { borderColor: THEME.six, backgroundColor: '#fef3c7' },
                    ]}
                    onPress={() => void scoreBall({ extraType: 'none', batRuns: r })}
                  >
                    <Text style={styles.scoreBtnText}>{r}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.runGrid}>
                <TouchableOpacity style={[styles.extraBtn, { backgroundColor: '#f3e8ff' }]} onPress={() => setExtrasModal('wide')}>
                  <Text style={styles.extraBtnText}>Wide</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.extraBtn, { backgroundColor: '#ffedd5' }]} onPress={() => setExtrasModal('no_ball')}>
                  <Text style={styles.extraBtnText}>No Ball</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.extraBtn, { backgroundColor: '#ccfbf1' }]} onPress={() => setExtrasModal('bye')}>
                  <Text style={styles.extraBtnText}>Bye</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.extraBtn, { backgroundColor: '#ccfbf1' }]} onPress={() => setExtrasModal('leg_bye')}>
                  <Text style={styles.extraBtnText}>Leg Bye</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.extraBtn, { backgroundColor: '#f1f5f9' }]} onPress={() => setExtrasModal('penalty')}>
                  <Text style={styles.extraBtnText}>Penalty</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.extraBtn, { backgroundColor: THEME.wicket }]}
                  onPress={() => {
                    setSelectedDismissal(inn.isFreeHit ? 'run_out' : 'bowled');
                    setWicketModalOpen(true);
                  }}
                >
                  <Text style={[styles.extraBtnText, { color: '#fff' }]}>Wicket</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.rowWrap}>
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => void persistMatch(undoLastDelivery(activeState.match, inn.inningsNumber))}
                >
                  <Text style={styles.secondaryBtnText}>Undo</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => void persistMatch(swapStrike(activeState.match, inn.inningsNumber))}
                >
                  <Text style={styles.secondaryBtnText}>Swap Strike</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => {
                    const nextBowler = inn.availableBowlers.find((b) => b.id !== inn.currentBowlerId);
                    if (nextBowler) void persistMatch(changeBowler(activeState.match, inn.inningsNumber, nextBowler.id));
                  }}
                >
                  <Text style={styles.secondaryBtnText}>Next Bowler</Text>
                </TouchableOpacity>
                {!inn.isComplete && (
                  <TouchableOpacity
                    style={styles.secondaryBtn}
                    onPress={() => void persistMatch(endInnings(activeState.match, inn.inningsNumber))}
                  >
                    <Text style={styles.secondaryBtnText}>End Innings</Text>
                  </TouchableOpacity>
                )}
                {inn.isComplete && activeState.innings.length < activeState.match.maxInnings && (
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    onPress={() => {
                      const batTeam = inn.battingTeamId === 'A' ? activeState.match.teamB : activeState.match.teamA;
                      const bowlTeam = inn.battingTeamId === 'A' ? activeState.match.teamA : activeState.match.teamB;
                      void persistMatch(
                        startInnings(activeState.match, {
                          inningsNumber: activeState.innings.length + 1,
                          battingTeamId: batTeam.id,
                          bowlingTeamId: bowlTeam.id,
                          openingStrikerId: batTeam.playingXIIds[0],
                          openingNonStrikerId: batTeam.playingXIIds[1],
                          openingBowlerId: bowlTeam.playingXIIds[0],
                          target: inn.totalRuns + 1,
                        }),
                      );
                    }}
                  >
                    <Text style={styles.primaryBtnText}>Start 2nd Innings</Text>
                  </TouchableOpacity>
                )}
                {!activeState.result.isComplete && (
                  <TouchableOpacity
                    style={styles.secondaryBtn}
                    onPress={() => {
                      void persistMatch(completeMatch(activeState.match));
                      setScreen('result');
                    }}
                  >
                    <Text style={styles.secondaryBtnText}>Complete</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        })()}

        {/* OVER-BY-OVER SUMMARY */}
        {screen === 'overs' && activeState?.currentInnings && (
          <View style={styles.stack}>
            {renderMatchTabs()}
            {[...activeState.currentInnings.overs].reverse().map((over) => (
              <View key={over.overNumber} style={styles.card}>
                <Text style={styles.cardTitle}>
                  Over {over.overNumber} ({over.bowlerName}) — {over.runs} runs, {over.wickets} wkt
                </Text>
                <Text style={styles.muted}>
                  {over.deliveries.map((d) => d.displayLabel).join(', ')} · Total: {over.scoreAfterOver}
                </Text>
              </View>
            ))}
          </View>
        )}

        {/* BATTING SCORECARD */}
        {screen === 'batting' && activeState?.currentInnings && (
          <View style={styles.stack}>
            {renderMatchTabs()}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{activeState.currentInnings.battingTeamName} Batting</Text>
              {activeState.currentInnings.battingScorecard.map((b) => (
                <View key={b.playerId} style={styles.tableRow}>
                  <Text style={{ flex: 2, fontWeight: b.isCurrentlyBatting ? '800' : '600' }}>
                    {b.name}{b.isOnStrike ? '*' : ''}
                  </Text>
                  <Text style={{ flex: 1, textAlign: 'right', fontWeight: '800' }}>{b.runs} ({b.balls})</Text>
                  <Text style={{ flex: 1, textAlign: 'right', color: THEME.muted }}>SR {b.strikeRate.toFixed(0)}</Text>
                </View>
              ))}
              <Text style={[styles.muted, { marginTop: 10 }]}>
                Extras: {activeState.currentInnings.extras.total} (wd {activeState.currentInnings.extras.wides}, nb {activeState.currentInnings.extras.noBalls}, b {activeState.currentInnings.extras.byes}, lb {activeState.currentInnings.extras.legByes})
              </Text>
            </View>
          </View>
        )}

        {/* BOWLING SCORECARD */}
        {screen === 'bowling' && activeState?.currentInnings && (
          <View style={styles.stack}>
            {renderMatchTabs()}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{activeState.currentInnings.bowlingTeamName} Bowling</Text>
              {activeState.currentInnings.bowlingScorecard.map((bw) => (
                <View key={bw.playerId} style={styles.tableRow}>
                  <Text style={{ flex: 2, fontWeight: '700' }}>{bw.name}</Text>
                  <Text style={{ flex: 2, textAlign: 'right' }}>
                    {bw.overs}-{bw.maidens}-{bw.runs}-{bw.wickets}
                  </Text>
                  <Text style={{ flex: 1, textAlign: 'right', color: THEME.muted }}>
                    E {bw.economy.toFixed(1)}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* MATCH RESULT */}
        {screen === 'result' && activeState && (
          <View style={styles.stack}>
            {renderMatchTabs()}
            <View style={styles.heroCard}>
              <Text style={styles.heroTitle}>{activeState.result.summary}</Text>
              {activeState.innings.map((inn) => (
                <Text key={inn.inningsNumber} style={styles.heroSub}>
                  {inn.battingTeamName}: {inn.totalRuns}/{inn.totalWickets} ({inn.oversDisplay} ov)
                </Text>
              ))}
            </View>
          </View>
        )}

        {/* HISTORY */}
        {screen === 'history' && (
          <View style={styles.stack}>
            <Text style={styles.sectionTitle}>Match History</Text>
            {matchStates.map((ms) => (
              <View key={ms.match.id} style={styles.card}>
                <Text style={styles.cardTitle}>{ms.match.name}</Text>
                <Text style={styles.muted}>
                  {ms.match.teamA.name} vs {ms.match.teamB.name} · {ms.result.summary}
                </Text>
                <View style={[styles.rowWrap, { marginTop: 8 }]}>
                  <TouchableOpacity
                    style={styles.secondaryBtn}
                    onPress={() => {
                      setActiveMatchId(ms.match.id);
                      setScreen('batting');
                    }}
                  >
                    <Text style={styles.secondaryBtnText}>Open Scorecard</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.secondaryBtn}
                    onPress={() => {
                      void deleteMatchSQLite(ms.match.id);
                      setMatches((prev) => prev.filter((m) => m.id !== ms.match.id));
                    }}
                  >
                    <Text style={[styles.secondaryBtnText, { color: THEME.wicket }]}>Delete</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        )}

        {/* PROFILE / LOGIN / REGISTER */}
        {(screen === 'profile' || screen === 'login' || screen === 'register') && (
          <View style={styles.card}>
            {user && screen === 'profile' ? (
              <View style={styles.stack}>
                <Text style={styles.sectionTitle}>{user.name}</Text>
                <Text style={styles.muted}>{user.email}</Text>
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => {
                    void saveSession(null);
                    setUser(null);
                    setScreen('login');
                  }}
                >
                  <Text style={styles.secondaryBtnText}>Log Out</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.stack}>
                <Text style={styles.sectionTitle}>
                  {screen === 'register' ? 'Create Account' : 'Sign In'}
                </Text>
                {screen === 'register' && (
                  <TextInput style={styles.input} placeholder="Full Name" value={authName} onChangeText={setAuthName} />
                )}
                <TextInput
                  style={styles.input}
                  placeholder="Email"
                  autoCapitalize="none"
                  value={authEmail}
                  onChangeText={setAuthEmail}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Password (6+ chars)"
                  secureTextEntry
                  value={authPassword}
                  onChangeText={setAuthPassword}
                />
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => void handleLocalAuth(screen === 'register')}
                >
                  <Text style={styles.primaryBtnText}>{screen === 'register' ? 'Register' : 'Sign In'}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setScreen(screen === 'register' ? 'login' : 'register')}>
                  <Text style={styles.resultLine}>
                    {screen === 'register' ? 'Already have an account? Sign in' : 'Need an account? Register'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}
      </ScrollView>

      {/* Bottom Mobile Nav */}
      <View style={styles.bottomNav}>
        {(
          [
            ['dashboard', 'Home'],
            ['create', 'New'],
            ['history', 'History'],
            ['profile', 'Profile'],
          ] as Array<[Screen, string]>
        ).map(([id, label]) => (
          <TouchableOpacity key={id} onPress={() => setScreen(id)} style={styles.navItem}>
            <Text style={[styles.navText, screen === id && { color: THEME.pitch700, fontWeight: '800' }]}>
              {label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Extras Modal */}
      <Modal visible={extrasModal !== null} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.sectionTitle}>
              {extrasModal === 'wide'
                ? 'Wide Options'
                : extrasModal === 'no_ball'
                  ? 'No-Ball Options'
                  : extrasModal === 'bye'
                    ? 'Byes'
                    : extrasModal === 'leg_bye'
                      ? 'Leg Byes'
                      : 'Penalty Runs'}
            </Text>
            <View style={styles.runGrid}>
              {(extrasModal === 'wide'
                ? [0, 1, 2, 4]
                : extrasModal === 'no_ball'
                  ? [0, 1, 2, 4, 6]
                  : extrasModal === 'penalty'
                    ? [5]
                    : [1, 2, 3, 4]
              ).map((r) => (
                <TouchableOpacity
                  key={r}
                  style={styles.scoreBtn}
                  onPress={() => {
                    if (extrasModal === 'wide') {
                      void scoreBall({ extraType: 'wide', extraRuns: r, isBoundary: r === 4 });
                    } else if (extrasModal === 'no_ball') {
                      void scoreBall({ extraType: 'no_ball', batRuns: r, noBallSubType: r > 0 ? 'bat' : 'none', isBoundary: r === 4 || r === 6 });
                    } else if (extrasModal) {
                      void scoreBall({ extraType: extrasModal, extraRuns: r });
                    }
                    setExtrasModal(null);
                  }}
                >
                  <Text style={styles.scoreBtnText}>
                    {extrasModal === 'wide' ? (r === 0 ? 'WD' : `WD+${r}`) : extrasModal === 'no_ball' ? (r === 0 ? 'NB' : `NB+${r}`) : `${r}`}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity style={styles.secondaryBtn} onPress={() => setExtrasModal(null)}>
              <Text style={styles.secondaryBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Wicket Modal */}
      <Modal visible={wicketModalOpen} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.sectionTitle}>Record Wicket</Text>
            <View style={styles.rowWrap}>
              {DISMISSAL_OPTIONS.map((opt) => {
                const isFH = activeState?.currentInnings?.isFreeHit ?? false;
                const check = isDismissalAllowed(opt.type, wicketExtraType, isFH);
                return (
                  <TouchableOpacity
                    key={opt.type}
                    disabled={!check.allowed}
                    style={[
                      styles.chip,
                      selectedDismissal === opt.type && { backgroundColor: THEME.wicket, borderColor: THEME.wicket },
                      !check.allowed && { opacity: 0.35 },
                    ]}
                    onPress={() => setSelectedDismissal(opt.type)}
                  >
                    <Text style={[styles.chipText, selectedDismissal === opt.type && { color: '#fff' }]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: THEME.wicket }]}
              onPress={() => {
                const inn = activeState?.currentInnings;
                if (inn?.strikerId) {
                  void scoreBall({
                    extraType: wicketExtraType,
                    wicket: {
                      type: selectedDismissal,
                      dismissedBatterId: inn.strikerId,
                      newBatterId: inn.availableBatters[0]?.id,
                    },
                  });
                }
                setWicketModalOpen(false);
                setWicketExtraType('none');
              }}
            >
              <Text style={styles.primaryBtnText}>Confirm Wicket</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondaryBtn} onPress={() => setWicketModalOpen(false)}>
              <Text style={styles.secondaryBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: THEME.bg },
  topbar: {
    backgroundColor: THEME.pitch900,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brand: { color: '#fff', fontSize: 18, fontWeight: '800' },
  syncPill: { backgroundColor: 'rgba(255,255,255,0.16)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99 },
  syncText: { color: '#d1fae5', fontSize: 12, fontWeight: '700' },
  content: { padding: 14, paddingBottom: 90 },
  stack: { gap: 12 },
  heroCard: { backgroundColor: THEME.pitch900, borderRadius: 16, padding: 16, gap: 6 },
  heroTitle: { color: '#fff', fontSize: 22, fontWeight: '900' },
  heroScore: { color: '#fff', fontSize: 38, fontWeight: '900' },
  heroSub: { color: '#d1fae5', fontSize: 13, fontWeight: '600' },
  freeHitPill: { alignSelf: 'flex-start', backgroundColor: '#f59e0b', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 99 },
  freeHitText: { color: '#111827', fontWeight: '900', fontSize: 12 },
  card: { backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: THEME.border, padding: 14, gap: 6 },
  cardTitle: { color: THEME.text, fontSize: 16, fontWeight: '800' },
  sectionTitle: { color: THEME.text, fontSize: 17, fontWeight: '800', marginBottom: 4 },
  muted: { color: THEME.muted, fontSize: 13 },
  scoreLine: { color: THEME.text, fontSize: 15, fontWeight: '800', marginTop: 4 },
  resultLine: { color: THEME.pitch700, fontSize: 13, fontWeight: '700' },
  label: { fontSize: 12, fontWeight: '700', color: THEME.muted, marginTop: 6 },
  input: { borderWidth: 1, borderColor: THEME.border, borderRadius: 10, padding: 10, fontSize: 15, backgroundColor: '#fff' },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: THEME.border, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: '#fff' },
  chipActive: { backgroundColor: THEME.pitch700, borderColor: THEME.pitch700 },
  chipText: { fontSize: 12, fontWeight: '700', color: THEME.text },
  chipTextActive: { color: '#fff' },
  primaryBtn: { backgroundColor: THEME.pitch700, borderRadius: 12, paddingVertical: 13, alignItems: 'center', marginTop: 6 },
  primaryBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  secondaryBtn: { backgroundColor: '#fff', borderWidth: 1, borderColor: THEME.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  secondaryBtnText: { color: THEME.text, fontWeight: '700', fontSize: 13 },
  runGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  scoreBtn: { minWidth: '22%', flexGrow: 1, height: 60, borderRadius: 14, borderWidth: 1.5, borderColor: THEME.border, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  scoreBtnText: { fontSize: 20, fontWeight: '900', color: THEME.text },
  extraBtn: { minWidth: '30%', flexGrow: 1, height: 48, borderRadius: 12, borderWidth: 1, borderColor: THEME.border, alignItems: 'center', justifyContent: 'center' },
  extraBtnText: { fontSize: 13, fontWeight: '800', color: THEME.text },
  ballChip: { minWidth: 34, height: 34, paddingHorizontal: 6, borderRadius: 99, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  ballChipText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  playerItem: { fontSize: 14, color: THEME.text, paddingVertical: 2 },
  tableRow: { flexDirection: 'row', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#edf2ef' },
  tabStrip: { marginBottom: 4 },
  tabBtn: { paddingHorizontal: 14, paddingVertical: 8, marginRight: 6, borderRadius: 99, backgroundColor: '#fff', borderWidth: 1, borderColor: THEME.border },
  tabBtnActive: { backgroundColor: THEME.pitch700, borderColor: THEME.pitch700 },
  tabText: { fontSize: 13, fontWeight: '700', color: THEME.muted },
  tabTextActive: { color: '#fff' },
  bottomNav: { flexDirection: 'row', backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: THEME.border, paddingVertical: 10 },
  navItem: { flex: 1, alignItems: 'center' },
  navText: { fontSize: 12, fontWeight: '600', color: THEME.muted },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, gap: 12 },
});
