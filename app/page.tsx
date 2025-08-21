'use client';
import React, { useEffect, useMemo, useState } from 'react';

/* ===== 型 ===== */
type Role = '看護師' | '医師' | '救急救命士';
type Rhythm = 'VF' | 'VT' | 'Asys' | 'PEA';
type EvType =
  | 'defib'
  | 'cpr'
  | 'rhythm_check'
  | 'rhythm'
  | 'epi'
  | 'amiodarone'
  | 'lidocaine'
  | 'order'
  | 'rosc'
  | 'note'
  | 'system';

type Ev = {
  id: string;
  ts: number;
  type: EvType;
  text: string;
  undone?: boolean;
  recorder: { name: string; role: Role }; // 表示はしないがデータとして保持
};

/* ===== 定数 ===== */
const DEFIB_J = 150;
const CPR_SEC = 120;
const EPI_SEC = 300;
const EPI_WARN = 180;

/* ===== ユーティリティ ===== */
const mmss = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

export default function Page() {
  /* ===== 基本ステート ===== */
  const [role, setRole] = useState<Role>('看護師');
  const [recorder, setRecorder] = useState('');

  /* ===== タイムライン（ここが “右のタイムライン” のソース）===== */
  const [evs, setEvs] = useState<Ev[]>([]);
  const add = (e: Omit<Ev, 'id' | 'ts' | 'recorder'>) =>
    setEvs((p) => [
      ...p,
      {
        ...e,
        id: Math.random().toString(36).slice(2),
        ts: Date.now(),
        recorder: { name: recorder || '（記録者未入力）', role },
      },
    ]);
  const undo = (id: string) => setEvs((p) => p.map((x) => (x.id === id ? { ...x, undone: true } : x)));
  const clearAll = () => {
    if (confirm('このケースのイベントをすべてクリアしますか？')) setEvs([]);
  };

  /* ===== 触感 ===== */
  const tap = (ms = 25) => {
    try {
      (navigator as any)?.vibrate?.(ms);
    } catch {}
  };

  /* ===== タイマー ===== */
  const [cprRemain, setCprRemain] = useState<number | null>(null);
  const [epiRemain, setEpiRemain] = useState<number | null>(null);

  useEffect(() => {
    if (cprRemain == null) return;
    if (cprRemain <= 0) {
      setCprRemain(null);
      add({ type: 'system', text: 'CPR 2分経過：リズムチェック/除細動準備' });
      tap(120);
      return;
    }
    const t = setTimeout(() => setCprRemain((s) => (s ?? 0) - 1), 1000);
    return () => clearTimeout(t);
  }, [cprRemain]);

  useEffect(() => {
    if (epiRemain == null) return;
    if (epiRemain <= 0) {
      setEpiRemain(null);
      add({ type: 'system', text: 'Epi 5分到達：再投与検討' });
      tap(90);
      return;
    }
    const t = setTimeout(() => setEpiRemain((s) => (s ?? 0) - 1), 1000);
    return () => clearTimeout(t);
  }, [epiRemain]);

  /* ===== リズム関連（提案 / 点滅）===== */
  const [lastRhythm, setLastRhythm] = useState<Rhythm | null>(null);
  const shockable = lastRhythm === 'VF' || lastRhythm === 'VT';
  const [blink, setBlink] = useState(false);
  useEffect(() => {
    if (shockable) {
      setBlink(true);
      const t = setTimeout(() => setBlink(false), 3000);
      return () => clearTimeout(t);
    }
  }, [shockable]);
  const suggestion =
    lastRhythm == null ? '' : shockable ? '→ 除細動 150J' : '→ CPR 2分 / Epi 1mg';

  /* ===== カウンタで抗不整脈の出現制御 ===== */
  const defibCount = useMemo(
    () => evs.filter((e) => e.type === 'defib' && !e.undone).length,
    [evs]
  );
  const showAnti = defibCount >= 3;

  /* ===== 操作（左も右もこれを使う）===== */
  const onDefib = () => {
    tap();
    add({ type: 'defib', text: `除細動 ${DEFIB_J}J 実施` });
  };
  const onCPR = () => {
    tap();
    add({ type: 'cpr', text: 'CPR（2分）開始' });
    setCprRemain(CPR_SEC);
  };
  const onRhythmCheck = () => {
    tap();
    add({ type: 'rhythm_check', text: 'リズムチェック' });
    setPickerOpen(true);
  };
  const onEpi = () => {
    tap();
    add({ type: 'epi', text: 'アドレナリン 1mg' });
    setEpiRemain(EPI_SEC);
  };
  const onAnti = () => {
    tap();
    const ans = prompt(
      '抗不整脈：A=アミオダロン300mg（→150mg追加） / L=リドカイン 1mg/kg（→0.5mg/kg）\nA か L を入力'
    );
    if (!ans) return;
    if (ans.toLowerCase() === 'a') add({ type: 'amiodarone', text: 'アミオダロン 300mg 投与' });
    if (ans.toLowerCase() === 'l') add({ type: 'lidocaine', text: 'リドカイン 1 mg/kg 投与' });
  };
  const onROSC = () => {
    tap();
    add({ type: 'rosc', text: '自己心拍再開（ROSC）' });
  };
  const order = (name: string) => {
    tap();
    add({ type: 'order', text: name });
  };

  /* ===== 自由記載 ===== */
  const [memo, setMemo] = useState('');
  const addNote = () => {
    const text = memo.trim();
    if (!text) return;
    add({ type: 'note', text });
    setMemo('');
    tap();
  };

  /* ===== リズム選択モーダル ===== */
  const [pickerOpen, setPickerOpen] = useState(false);
  const chooseRhythm = (r: Rhythm) => {
    setPickerOpen(false);
    setLastRhythm(r);
    add({ type: 'rhythm', text: `波形：${r}` });
    tap();
  };

  /* ===== タイムライン・フィルタ ===== */
  type FilterMode = 'all' | 'cpr';
  const [filter, setFilter] = useState<FilterMode>('all');
  const CPR_SET: EvType[] = [
    'defib',
    'cpr',
    'rhythm_check',
    'rhythm',
    'epi',
    'amiodarone',
    'lidocaine',
    'system',
  ];
  const filtered = useMemo(() => {
    const base = evs.slice().sort((a, b) => a.ts - b.ts);
    return filter === 'all' ? base : base.filter((e) => CPR_SET.includes(e.type));
  }, [evs, filter]);

  /* ===== 要約（右のタイムラインを集計）===== */
  const onSummary = () => {
    const list = evs.filter((e) => !e.undone).sort((a, b) => a.ts - b.ts);
    if (!list.length) {
      alert('イベントがありません');
      return;
    }

    const start = list[0].ts;
    const end = list[list.length - 1].ts;
    const elapsedSec = Math.max(1, Math.round((end - start) / 1000));

    const count = (t: EvType) => list.filter((e) => e.type === t).length;

    const epiTimes = list.filter((e) => e.type === 'epi').map((e) => e.ts);
    const epiIntervals = epiTimes
      .slice(1)
      .map((t, i) => Math.round((t - epiTimes[i]) / 1000));

    const lastRhythmEv = [...list].reverse().find((e) => e.type === 'rhythm');
    const rosc = list.find((e) => e.type === 'rosc');

    const lines: string[] = [];
    lines.push('【要約】');
    lines.push(`・経過: ${mmss(elapsedSec)}`);
    if (lastRhythmEv) lines.push(`・直近の波形: ${lastRhythmEv.text.replace('波形：', '')}`);
    lines.push(`・除細動: ${count('defib')} 回`);
    lines.push(`・CPR開始: ${count('cpr')} 回`);
    lines.push(`・アドレナリン: ${epiTimes.length} 回`);
    if (epiIntervals.length)
      lines.push(`  └ 間隔: ${epiIntervals.map((s) => mmss(s)).join(' / ')}`);
    if (count('amiodarone') || count('lidocaine'))
      lines.push(
        `・抗不整脈: アミオ ${count('amiodarone')} / リド ${count('lidocaine')}`
      );
    lines.push(
      `・ROSC: ${
        rosc
          ? `あり（${new Date(rosc.ts).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })}）`
          : 'なし'
      }`
    );

    alert(lines.join('\n'));
  };

  /* ===== CPRタイマーの見た目（色/点滅）===== */
  const cprClass = (() => {
    if (cprRemain == null) return 'timer';
    if (cprRemain <= 10) return 'timer danger blink';
    if (cprRemain < 60) return 'timer danger';
    return 'timer running';
  })();

  return (
    <main className="wrap">
      {/* ヘッダー */}
      <header className="header">
        <div className="brand">
          <span className="logo">⛑️</span>
          <div>
            <div className="title">MedFlow CPA</div>
            <div className="subtitle">v0.3 – iPad / Mobile first</div>
          </div>
        </div>

        <div className="hud">
          <div className={cprClass} aria-live="polite">
            CPR 残り：<span className="timer-num">{cprRemain == null ? '--:--' : mmss(cprRemain)}</span>
          </div>
          <div
            className="pill"
            style={{
              fontSize: 14,
              borderColor:
                epiRemain == null
                  ? undefined
                  : epiRemain <= 120
                  ? '#dc2626'
                  : epiRemain <= EPI_SEC - EPI_WARN
                  ? '#f59e0b'
                  : undefined,
              color:
                epiRemain == null
                  ? undefined
                  : epiRemain <= 120
                  ? '#dc2626'
                  : epiRemain <= EPI_SEC - EPI_WARN
                  ? '#b45309'
                  : undefined,
            }}
          >
            Epi 次回まで：{epiRemain == null ? '--:--' : mmss(epiRemain)}
          </div>
        </div>
      </header>

      {/* 記録者・ケース */}
      <section className="card">
        <div className="card-head">記録者・ケース</div>
        <div className="row">
          <div className="field">
            <label>ケース</label>
            <input value="ケースID: case-001" className="input" readOnly />
          </div>
          <div className="field">
            <label>入力者ロール</label>
            <select className="input" value={role} onChange={(e) => setRole(e.target.value as Role)}>
              <option>看護師</option>
              <option>医師</option>
              <option>救急救命士</option>
            </select>
          </div>
          <div className="field">
            <label>記録者氏名</label>
            <input
              className="input"
              placeholder="例：亀田 じゅり"
              value={recorder}
              onChange={(e) => setRecorder(e.target.value)}
            />
          </div>
        </div>
      </section>

      {/* 本体 */}
      <div className="grid">
        {/* 左：操作 */}
        <section className="card">
          <div className="card-head">CPAテンプレ（基本）</div>

          {/* 波形・提案 */}
          {lastRhythm && (
            <div className="row rhythm-hud">
              <Waveform rhythm={lastRhythm} />
              <div className={`hint ${shockable ? 'shockable' : ''}`}>{suggestion}</div>
            </div>
          )}

          <div className="grid-3">
            <button className="btn big" onClick={onRhythmCheck}>
              リズムチェック
            </button>
            <button className={`btn big ${blink ? 'blink-soft' : ''}`} onClick={onDefib}>
              除細動 {DEFIB_J}J
            </button>
            <button className="btn big" onClick={onCPR}>
              <div>直ちにCPR再開</div>
              <div className="sub">2分</div>
            </button>

            <button className="btn big" onClick={onEpi}>
              アドレナリン 1mg
            </button>
            {showAnti ? (
              <button className="btn big" onClick={onAnti}>
                抗不整脈（アミオ/リド）
              </button>
            ) : (
              <button className="btn big ghost" disabled>
                抗不整脈（第3ショック以降）
              </button>
            )}
            <button className="btn big warn" onClick={onROSC}>
              自己心拍再開（ROSC）
            </button>
          </div>

          <div className="divider" />

          <div className="grid-3">
            <button className="btn" onClick={() => order('気管挿管')}>
              気管挿管
            </button>
            <button className="btn" onClick={() => order('静脈路確保')}>
              静脈路確保
            </button>
            <button className="btn" onClick={() => order('Aライン')}>
              Aライン
            </button>
            <button className="btn" onClick={() => order('採血')}>
              採血
            </button>
            <button className="btn" onClick={() => order('ガス ABG/VBG')}>
              ガス ABG/VBG
            </button>
            <button className="btn" onClick={() => order('心電図')}>
              心電図
            </button>
            <button className="btn" onClick={() => order('心エコー')}>
              心エコー
            </button>
          </div>

          <div className="divider" />

          {/* 自由記載 */}
          <div>
            <label className="text-xs">自由記載</label>
            <div className="row" style={{ marginTop: 6 }}>
              <textarea
                className="input"
                placeholder="例：ROSC後 MAP 58、ノルアド0.1γ開始"
                rows={2}
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
              />
              <button className="btn" onClick={addNote}>
                追加
              </button>
            </div>
          </div>
        </section>

        {/* 右：タイムライン */}
        <section className="card">
          <div
            className="card-head row"
            style={{ justifyContent: 'space-between', alignItems: 'center' }}
          >
            <div>タイムライン</div>
            <div className="row" style={{ gap: 8 }}>
              <div className="seg">
                <button
                  className={`seg-btn ${filter === 'all' ? 'active' : ''}`}
                  onClick={() => setFilter('all')}
                >
                  すべて
                </button>
                <button
                  className={`seg-btn ${filter === 'cpr' ? 'active' : ''}`}
                  onClick={() => setFilter('cpr')}
                >
                  CPR関連のみ
                </button>
              </div>
              <button className="btn" onClick={onSummary}>
                要約
              </button>
              <button className="btn" onClick={clearAll}>
                全クリア
              </button>
            </div>
          </div>

          {/* クイック操作バー（右からも記録可能） */}
          <div className="row quickbar">
            <button className="btn small" onClick={onRhythmCheck}>
              リズム
            </button>
            <button className="btn small" onClick={onDefib}>
              除細動
            </button>
            <button className="btn small" onClick={onCPR}>
              CPR
            </button>
            <button className="btn small" onClick={onEpi}>
              Epi
            </button>
            {showAnti && (
              <button className="btn small" onClick={onAnti}>
                抗不整脈
              </button>
            )}
            <button className="btn small" onClick={() => order('挿管')}>
              挿管
            </button>
            <button className="btn small" onClick={() => order('静脈路')}>
              静脈路
            </button>
            <button className="btn small" onClick={() => order('Aライン')}>
              Aライン
            </button>
            <button className="btn small" onClick={() => order('採血')}>
              採血
            </button>
            <button className="btn small" onClick={() => order('ガス')}>
              ガス
            </button>
            <button className="btn small" onClick={() => order('心電図')}>
              心電図
            </button>
            <button className="btn small" onClick={() => order('心エコー')}>
              心エコー
            </button>
          </div>

          {filtered.length === 0 ? (
            <div className="empty">イベントはまだありません。</div>
          ) : (
            <div style={{ maxHeight: '68vh', overflow: 'auto', paddingRight: 4 }}>
              {filtered.map((e) => (
                <div key={e.id} className="row item">
                  <div className="ts">
                    {new Date(e.ts).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </div>
                  <div
                    className="text"
                    style={{
                      textDecoration: e.undone ? 'line-through' : 'none',
                      opacity: e.undone ? 0.5 : 1,
                    }}
                  >
                    {e.text}
                  </div>
                  {!e.undone && (
                    <button className="btn" onClick={() => undo(e.id)}>
                      取消
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* モーダル：波形選択 */}
      {pickerOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,.4)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div className="card" style={{ width: 340 }}>
            <div className="card-head">波形を選択</div>
            <div className="grid-3" style={{ gridTemplateColumns: '1fr 1fr' }}>
              {(['VF', 'VT', 'Asys', 'PEA'] as Rhythm[]).map((r) => (
                <button key={r} className="btn big" onClick={() => chooseRhythm(r)}>
                  {r}
                </button>
              ))}
            </div>
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
              <button className="btn" onClick={() => setPickerOpen(false)}>
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}

      {/* スタイル */}
      <style jsx global>{`
        :root {
          --bg: #f6f7fb;
          --card: #fff;
          --line: #eaecef;
          --text: #0b0d12;
          --muted: #6b7280;
          --warn: #dc2626;
        }
        * {
          box-sizing: border-box;
        }
        body {
          margin: 0;
          background: var(--bg);
          color: var(--text);
          font-family: -apple-system, system-ui, Segoe UI, Roboto, Helvetica, Arial;
        }
        .wrap {
          max-width: 1400px;
          margin: 0 auto;
          padding: 88px 16px 24px;
        }
        .header {
          position: fixed;
          inset: 0 0 auto 0;
          height: 64px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 0 16px;
          background: rgba(255, 255, 255, 0.85);
          backdrop-filter: blur(8px);
          border-bottom: 1px solid var(--line);
          z-index: 10;
        }
        .brand {
          display: flex;
          gap: 12px;
          align-items: center;
        }
        .logo {
          font-size: 24px;
        }
        .title {
          font-weight: 800;
          letter-spacing: 0.2px;
        }
        .subtitle {
          font-size: 12px;
          color: var(--muted);
        }
        .hud {
          display: flex;
          gap: 10px;
          align-items: center;
          flex-wrap: wrap;
        }
        .pill {
          border: 1px solid var(--line);
          padding: 6px 10px;
          border-radius: 999px;
          background: #fff;
        }
        .timer {
          border: 1px solid var(--line);
          background: #fff;
          padding: 6px 12px;
          border-radius: 12px;
          display: flex;
          align-items: center;
          gap: 8px;
          font-weight: 600;
        }
        .timer.running .timer-num {
          font-size: 22px;
        }
        .timer.danger {
          border-color: #fecaca;
          background: #fff5f5;
          color: #dc2626;
        }
        .timer.danger .timer-num {
          font-size: 24px;
        }
        .timer.blink {
          animation: dangerBlink 0.9s steps(2, end) infinite;
        }
        @keyframes dangerBlink {
          50% {
            filter: brightness(0.7);
          }
        }

        .card {
          background: var(--card);
          border: 1px solid var(--line);
          border-radius: 16px;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
          padding: 12px 16px 16px;
        }
        .card-head {
          font-weight: 700;
          margin-bottom: 12px;
        }
        .grid {
          display: grid;
          gap: 16px;
          margin-top: 16px;
        }
        /* 左右 1:1 */
        @media (min-width: 1024px) {
          .grid {
            grid-template-columns: 1fr 1fr;
          }
        }
        .grid-3 {
          display: grid;
          grid-template-columns: 1fr 1fr 1fr;
          gap: 10px;
        }
        .row {
          display: flex;
          gap: 12px;
          flex-wrap: wrap;
        }
        .field {
          flex: 1 1 240px;
          min-width: 220px;
        }
        .input {
          width: 100%;
          border: 1px solid var(--line);
          border-radius: 12px;
          padding: 10px 12px;
          font-size: 14px;
          background: #fff;
        }
        .divider {
          height: 1px;
          background: var(--line);
          margin: 16px 0;
        }
        .empty {
          color: var(--muted);
          font-size: 14px;
          padding: 8px 0;
        }

        .item {
          align-items: center;
          padding: 10px 0;
          border-bottom: 1px solid #eee;
        }
        .item .ts {
          font-weight: 600;
          min-width: 92px;
          opacity: 0.85;
        }
        .item .text {
          flex: 1;
        }

        .rhythm-hud {
          align-items: center;
          gap: 12px;
          margin-bottom: 8px;
        }
        .hint {
          border: 1px dashed #e5e7eb;
          padding: 6px 10px;
          border-radius: 10px;
          font-size: 13px;
          background: #fafafa;
        }
        .hint.shockable {
          border-color: #fecaca;
          background: #fff5f5;
        }
        .sub {
          font-size: 12px;
          opacity: 0.75;
          margin-top: 2px;
        }

        .quickbar {
          margin: -4px 0 8px;
          gap: 6px;
        }
        .seg {
          display: flex;
          border: 1px solid var(--line);
          border-radius: 999px;
          overflow: hidden;
        }
        .seg-btn {
          padding: 6px 10px;
          font-size: 12px;
          background: #fff;
          border: none;
          cursor: pointer;
        }
        .seg-btn.active {
          background: #111;
          color: #fff;
        }

        .btn {
          border: 1px solid var(--line);
          background: #fff;
          padding: 10px 12px;
          border-radius: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: transform 0.04s ease, box-shadow 0.12s ease, filter 0.12s ease;
          user-select: none;
          -webkit-tap-highlight-color: transparent;
        }
        .btn:hover {
          transform: translateY(-1px);
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
        }
        .btn:active {
          transform: translateY(0);
          filter: brightness(0.96);
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06) inset;
        }
        .btn.big {
          padding: 16px 14px;
          font-size: 14px;
        }
        .btn.small {
          padding: 6px 10px;
          font-size: 12px;
          border-radius: 10px;
        }
        .btn.warn {
          border-color: #fecaca;
          background: #fff5f5;
          color: var(--warn);
        }
        .btn.ghost {
          background: #fafafa;
          opacity: 0.8;
        }
        .blink-soft {
          animation: blinkSoft 0.9s linear infinite;
        }
        @keyframes blinkSoft {
          50% {
            filter: brightness(0.92);
          }
        }
        @media (max-width: 768px) {
          .grid-3 {
            grid-template-columns: 1fr 1fr;
          }
          .hud {
            gap: 6px;
          }
          .timer .timer-num {
            font-size: 20px;
          }
        }
      `}</style>
    </main>
  );
}

/* ===== 簡易波形（SVG）===== */
function Waveform({ rhythm }: { rhythm: Rhythm }) {
  const color = rhythm === 'VF' || rhythm === 'VT' ? '#dc2626' : '#0b0d12';
  const path =
    rhythm === 'VF'
      ? 'M0,14 L10,12 L20,18 L30,10 L40,20 L50,9 L60,21 L70,11 L80,19 L90,12 L100,16 L110,13'
      : rhythm === 'VT'
      ? 'M0,14 L10,14 L15,4 L20,14 L30,14 L35,4 L40,14 L50,14 L55,4 L60,14 L70,14'
      : rhythm === 'Asys'
      ? 'M0,14 L120,14'
      : 'M0,14 L12,14 L18,6 L24,22 L30,14 L42,14 L48,6 L54,22 L60,14 L72,14 L78,6 L84,22 L90,14';
  const label = rhythm === 'Asys' ? 'Asystole' : rhythm;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <svg width="120" height="28" viewBox="0 0 120 28">
        <path d={path} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <span style={{ fontWeight: 700, color }}>{label}</span>
    </div>
  );
}




