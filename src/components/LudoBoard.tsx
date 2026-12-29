import type { CSSProperties } from 'react';
import { ludoTrackCell } from '../utils/ludo';

interface LudoBoardProps {
  positions: number[][];
  currentPlayer: number;
  legalTokens: number[];
  onMove: (token: number) => void;
  playerNames: string[];
}

const SIZE = 600;
const CELL = 40;
const TRACK: Array<[number, number]> = [
  ...Array.from({ length: 5 }, (_, i): [number, number] => [6, i + 1]),
  ...Array.from({ length: 6 }, (_, i): [number, number] => [5 - i, 6]),
  [0, 7], [0, 8],
  ...Array.from({ length: 5 }, (_, i): [number, number] => [i + 1, 8]),
  ...Array.from({ length: 6 }, (_, i): [number, number] => [6, i + 9]),
  [7, 14], [8, 14],
  ...Array.from({ length: 5 }, (_, i): [number, number] => [8, 13 - i]),
  ...Array.from({ length: 6 }, (_, i): [number, number] => [i + 9, 8]),
  [14, 7], [14, 6],
  ...Array.from({ length: 5 }, (_, i): [number, number] => [13 - i, 6]),
  ...Array.from({ length: 6 }, (_, i): [number, number] => [8, 5 - i]),
  [7, 0], [6, 0],
];

const PALETTE = [
  { name: 'Ruby', color: '#e5484d', light: '#ffe4e4', dark: '#a91e2a', start: 0, base: [0, 0], lane: (i: number): [number, number] => [7, 1 + i], spots: [[2,2],[2,4],[4,2],[4,4]] as [number,number][] },
  { name: 'Jade', color: '#22a06b', light: '#d9f8e8', dark: '#126344', start: 13, base: [0, 9], lane: (i: number): [number, number] => [1 + i, 7], spots: [[2,10],[2,12],[4,10],[4,12]] as [number,number][] },
  { name: 'Amber', color: '#e6a23c', light: '#fff0cf', dark: '#9a5c0b', start: 26, base: [9, 9], lane: (i: number): [number, number] => [7, 13 - i], spots: [[10,10],[10,12],[12,10],[12,12]] as [number,number][] },
  { name: 'Azure', color: '#3988e8', light: '#dcecff', dark: '#1556a4', start: 39, base: [9, 0], lane: (i: number): [number, number] => [13 - i, 7], spots: [[10,2],[10,4],[12,2],[12,4]] as [number,number][] },
];

function xy(row: number, col: number) { return { x: col * CELL, y: row * CELL }; }

export function LudoBoard({ positions, currentPlayer, legalTokens, onMove, playerNames }: LudoBoardProps) {
  const tokens = positions.flatMap((row, player) => row.map((progress, token) => ({ player, token, progress })));
  const homeCells = PALETTE.flatMap((p, player) => Array.from({ length: 6 }, (_, i) => {
    const [r,c] = p.lane(i);
    return { player, r, c, i };
  }));
  const trackTokens = tokens.filter(t => t.progress > 0 && t.progress < 52);
  const homeTokens = tokens.filter(t => t.progress >= 52 && t.progress <= 57);
  const baseTokens = tokens.filter(t => t.progress === -1);

  const renderToken = (player: number, token: number, progress: number, r: number, c: number, key: string) => {
    const p = PALETTE[player];
    const isLegal = player === currentPlayer && legalTokens.includes(token);
    const { x, y } = xy(r, c);
    const stack = tokens.filter(t => {
      if (t.player === player && t.token === token) return false;
      if (progress < 52 && progress > 0) return t.progress > 0 && t.progress < 52 && ludoTrackCell(t.player, t.progress) === ludoTrackCell(player, progress);
      return t.player === player && t.progress === progress;
    });
    const offset = stack.length ? ((token % 4) - 1.5) * 4 : 0;
    return (
      <g key={key} transform={`translate(${x + CELL/2 + offset} ${y + CELL/2 + offset})`}
        role={isLegal ? 'button' : undefined} tabIndex={isLegal ? 0 : undefined}
        aria-label={isLegal ? `Move ${playerNames[player]} token ${token + 1}` : undefined}
        onClick={isLegal ? () => onMove(token) : undefined}
        onKeyDown={isLegal ? e => { if (e.key === 'Enter' || e.key === ' ') onMove(token); } : undefined}
        style={{ cursor: isLegal ? 'pointer' : 'default' }}>
        {isLegal && <circle r="18" fill={p.color} opacity=".18" className="ludo-token-pulse"/>}
        <circle cy="2" r="13.5" fill="#0b1220" opacity=".28"/>
        <circle r="13" fill={p.color} stroke="#fff" strokeWidth="2.5"/>
        <circle cy="-1" r="7" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="1.5"/>
        <circle cx="-3" cy="-4" r="2.2" fill="#fff" opacity=".75"/>
        {isLegal && <circle r="18" fill="none" stroke="#fff" strokeWidth="2" strokeDasharray="3 3" className="ludo-token-pulse"/>}
      </g>
    );
  };

  return (
    <div className="ludo-board-shell w-full max-w-[560px] rounded-[28px] p-2 sm:p-3">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label="Four-colour Ludo board with home bases, safe squares and central home" className="block h-auto w-full overflow-visible rounded-[20px]">
        <defs>
          <linearGradient id="ludo-board-bg" x2="0" y2="1"><stop stopColor="#fff" /><stop offset="1" stopColor="#e8edf5" /></linearGradient>
          <filter id="ludo-shadow" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#101828" floodOpacity=".2"/></filter>
        </defs>
        <rect x="0" y="0" width="600" height="600" rx="18" fill="url(#ludo-board-bg)"/>
        {PALETTE.map((p, i) => {
          const [r,c] = p.base;
          const {x,y} = xy(r,c);
          return <g key={p.name}>
            <rect x={x} y={y} width={240} height={240} fill={p.color}/>
            <rect x={x+22} y={y+22} width={196} height={196} rx={17} fill="#fff" stroke={p.dark} strokeOpacity=".22" strokeWidth="2"/>
            {p.spots.map(([sr,sc], n) => {
              const pt = xy(sr,sc);
              return <g key={n}><circle cx={pt.x+20} cy={pt.y+20} r="17" fill={p.light} stroke={p.color} strokeWidth="2.5"/><circle cx={pt.x+20} cy={pt.y+20} r="8" fill={p.color} opacity=".18"/></g>;
            })}
          </g>;
        })}
        {TRACK.map(([r,c], i) => {
          const {x,y} = xy(r,c);
          const isStart = [0,13,26,39].includes(i);
          const p = PALETTE[[0,1,2,3][[0,13,26,39].indexOf(i)]];
          return <g key={i}>
            <rect x={x+1} y={y+1} width="38" height="38" fill={isStart ? p.color : '#fff'} stroke="#aeb8c6" strokeWidth="1"/>
            {([8,21,34,47].includes(i)) && <path d={`M ${x+20} ${y+7} l3.5 8 8.5 1 -6.5 5.5 2 8.5 -7.5 -4.5 -7.5 4.5 2 -8.5 -6.5 -5.5 8.5 -1z`} fill="#e6ad3d" stroke="#b87a14" strokeWidth=".8"/>}
          </g>;
        })}
        {homeCells.map(({player,r,c,i}) => {
          const {x,y} = xy(r,c); const p=PALETTE[player];
          return <rect key={player+'-'+i} x={x+1} y={y+1} width="38" height="38" fill={p.light} stroke={p.color} strokeWidth="1.5"/>;
        })}
        <path d="M 240 240 L 360 240 L 360 360 L 240 360 Z" fill="#fff" stroke="#b9c3d0" strokeWidth="2"/>
        <path d="M 240 240 L 360 240 L 300 300 Z" fill={PALETTE[0].color}/>
        <path d="M 360 240 L 360 360 L 300 300 Z" fill={PALETTE[1].color}/>
        <path d="M 360 360 L 240 360 L 300 300 Z" fill={PALETTE[2].color}/>
        <path d="M 240 360 L 240 240 L 300 300 Z" fill={PALETTE[3].color}/>
        <circle cx="300" cy="300" r="13" fill="#fff" stroke="#d5dce5" strokeWidth="2"/>
        <path d="M 300 290 l2.8 7.2 7.7.6 -5.9 5 1.8 7.5 -6.4 -4.1 -6.4 4.1 1.8 -7.5 -5.9 -5 7.7-.6z" fill="#e6ad3d"/>
        {baseTokens.map(t => {
          const p=PALETTE[t.player]; const [r,c]=p.spots[t.token]; const {x,y}=xy(r,c);
          return renderToken(t.player,t.token,t.progress,r,c,`base-${t.player}-${t.token}`);
        })}
        {trackTokens.map(t => {
          const idx=ludoTrackCell(t.player,t.progress); if(idx===null)return null;
          const [r,c]=TRACK[idx]; return renderToken(t.player,t.token,t.progress,r,c,`track-${t.player}-${t.token}`);
        })}
        {homeTokens.map(t => {
          const laneIndex=Math.min(5,Math.max(0,t.progress-52));
          const [r,c]=PALETTE[t.player].lane(laneIndex);
          return renderToken(t.player,t.token,t.progress,r,c,`home-${t.player}-${t.token}`);
        })}
      </svg>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {PALETTE.map((p,i)=><div key={p.name} className={`flex items-center gap-2 rounded-xl px-2.5 py-2 ${currentPlayer===i?'bg-white/10 ring-1 ring-white/20':'bg-black/10'}`}>
          <span className="h-3 w-3 shrink-0 rounded-full ring-2 ring-white/60" style={{background:p.color}}/>
          <span className="min-w-0 truncate text-[11px] font-semibold text-white">{playerNames[i] || p.name}</span>
          <span className="ml-auto text-[10px] text-white/65">{positions[i]?.filter(v=>v===57).length || 0}/4</span>
        </div>)}
      </div>
    </div>
  );
}
