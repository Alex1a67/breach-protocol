/* ============================================================
   BREACH PROTOCOL — v4.0  Full Game Logic
   - DFS backtracking guarantees a solvable path every time
   - Sequences solved in ORDER (seq 1 first, then 2, etc.)
   - Time BONUS per sequence solved (+1s lv1-4, +1.5s lv5-7, +2s lv8-10)
   - Timer glitch animation on bonus
   - Enter key / button to advance after ≥1 line (no stars)
   - Navbar: level select, username, per-level earnings
   - R key / Reset button fully working
   - Win/Fail glitch screen FX
   - Matrix rain + neon corner pipes
   ============================================================ */

// ─── LEVEL DEFINITIONS ──────────────────────────────────────
// bufferSize = sum(seqLengths) + 3
const LEVELS = [
  { level:1,  gridSize:4, seqLengths:[3,3],                 bufferSize:9,  time:40, star3:15,star2:25,star1:35, bonus:1   },
  { level:2,  gridSize:5, seqLengths:[3,4],                 bufferSize:10, time:40, star3:15,star2:25,star1:35, bonus:1   },
  { level:3,  gridSize:5, seqLengths:[3,4,3],               bufferSize:13, time:40, star3:16,star2:27,star1:36, bonus:1   },
  { level:4,  gridSize:6, seqLengths:[4,4,4,4],             bufferSize:19, time:40, star3:17,star2:28,star1:37, bonus:1   },
  { level:5,  gridSize:6, seqLengths:[4,4,3,4],             bufferSize:18, time:40, star3:18,star2:29,star1:37, bonus:1.5 },
  { level:6,  gridSize:7, seqLengths:[4,4,4,3,4],           bufferSize:22, time:40, star3:20,star2:30,star1:38, bonus:1.5 },
  { level:7,  gridSize:7, seqLengths:[4,4,4,4,3,4],         bufferSize:26, time:40, star3:22,star2:31,star1:38, bonus:1.5 },
  { level:8,  gridSize:8, seqLengths:[4,4,4,4,4,4,3],       bufferSize:30, time:40, star3:24,star2:33,star1:38, bonus:2   },
  { level:9,  gridSize:8, seqLengths:[4,4,4,4,4,3,4,4],     bufferSize:34, time:40, star3:26,star2:34,star1:39, bonus:2   },
  { level:10, gridSize:9, seqLengths:[3,4,4,3,4,4,3,4,4,3], bufferSize:39, time:40, star3:30,star2:35,star1:38, bonus:2   },
];

const HEX_POOL      = ['1C','55','E9','FF','7A','BD','C3','F8','2D','A0','6E','B4','09','3F','D1','8C'];
const SEQ_NAMES     = ['DATAMINE_PART_1','DATAMINE_PART_2','DATAMINE_PART_3','DATAMINE_PART_4',
                       'DATAMINE_PART_5','DATAMINE_PART_6','DATAMINE_PART_7','DATAMINE_PART_8',
                       'DATAMINE_PART_9','DATAMINE_PART_10'];
const SEQ_REWARD_VAL= [500,750,1000,1250,1500,1750,2000,2500,3000,5000];

// ─── PLAYER SAVE DATA ───────────────────────────────────────
let player = {
  username:      'NETRUNNER_01',
  levelEarnings: Array(10).fill(0),
  levelStars:    Array(10).fill(0),
  unlockedLevel: 0,
};

function savePlayer() {
  try { localStorage.setItem('bp4_save', JSON.stringify(player)); } catch(e){}
}
function loadPlayer() {
  try {
    const d = JSON.parse(localStorage.getItem('bp4_save'));
    if (d) {
      player.username      = d.username      || player.username;
      player.levelEarnings = d.levelEarnings || player.levelEarnings;
      player.levelStars    = d.levelStars    || player.levelStars;
      player.unlockedLevel = d.unlockedLevel || 0;
    }
  } catch(e){}
}

// ─── GAME STATE ─────────────────────────────────────────────
let G = {
  level:      0,
  grid:       [],
  n:          0,
  used:       new Set(),
  buffer:     [],
  bufSize:    0,
  seqs:       [],
  axis:       'row',   // next pick axis
  fixedRow:   0,
  fixedCol:   -1,
  firstPick:  true,
  active:     false,
  timerID:    null,
  timeLeft:   40,
  totalTime:  40,
  elapsed:    0,
  timerGoing: false,
  partialEarned: 0,
  bonusAccum: 0,        // fractional bonus accumulator for 1.5s levels
};

// ─── UTILITY ────────────────────────────────────────────────
const rnd  = (a,b) => Math.floor(Math.random()*(b-a+1))+a;
const pick = arr   => arr[Math.floor(Math.random()*arr.length)];
function shuffle(a) {
  for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
  return a;
}

/* ============================================================
   GRID GENERATION — DFS backtracking
   Guarantees a valid alternating row→col path of exactly
   `pathLen` steps exists, with no dead ends mid-path.
   All sequence codes are embedded on path positions 0..N-1.
   ============================================================ */

function generateLevel(def) {
  const n       = def.gridSize;
  const pathLen = def.bufferSize;   // = totalCodes + 3
  const totalCodes = def.seqLengths.reduce((a,b)=>a+b, 0);

  // 1. Build guaranteed path via DFS
  const path = buildPath(n, pathLen);

  // 2. Generate sequence codes, ensuring consecutive codes
  //    in the SAME sequence also appear consecutive on path
  const allCodes = [];
  const seqBounds = [];
  def.seqLengths.forEach(len => {
    const s = allCodes.length;
    for (let i=0;i<len;i++) allCodes.push(pick(HEX_POOL));
    seqBounds.push({s, e: allCodes.length-1});
  });

  // 3. Stamp codes onto path
  const grid = Array.from({length:n}, ()=>Array(n).fill(null));
  for (let i=0; i<allCodes.length && i<path.length; i++) {
    const [r,c] = path[i];
    grid[r][c] = allCodes[i];
  }
  // Fill remaining path cells
  for (let i=allCodes.length; i<path.length; i++) {
    const [r,c] = path[i];
    if (!grid[r][c]) grid[r][c] = pick(HEX_POOL);
  }
  // Fill rest of grid
  for (let r=0;r<n;r++) for (let c=0;c<n;c++) if (!grid[r][c]) grid[r][c] = pick(HEX_POOL);

  const seqs = seqBounds.map(({s,e}) => ({
    codes: allCodes.slice(s, e+1),
    solved: false,
    matchedCount: 0,
  }));

  return {grid, seqs, path};
}

/**
 * DFS with backtracking.
 * Path starts at row 0, any column.
 * After picking cell (r,c) from a ROW, next pick is from COLUMN c.
 * After picking cell (r,c) from a COL, next pick is from ROW r.
 * We try multiple start cols and shuffle candidates at each step.
 */
function buildPath(n, need) {
  const used = new Set();
  let path   = [];
  let found  = false;

  const startCols = shuffle([...Array(n).keys()]);
  for (const sc of startCols) {
    used.clear(); path = [];
    // First pick is always from row 0, axis constraint = col (we just picked row)
    if (dfs(0, sc, 'col', need)) { found = true; break; }
  }
  if (!found) {
    // Greedy fallback (virtually impossible to reach)
    return greedyPath(n, need);
  }
  return path;

  function dfs(r, c, nextAxis, rem) {
    const k = `${r},${c}`;
    path.push([r,c]); used.add(k);
    if (rem === 1) return true;

    // Build candidates for next step
    const cands = [];
    if (nextAxis === 'col') {
      // Picked from row → next pick from column c
      for (let nr=0; nr<n; nr++) {
        const nk = `${nr},${c}`;
        if (!used.has(nk)) cands.push([nr, c, 'row']);
      }
    } else {
      // Picked from col → next pick from row r
      for (let nc=0; nc<n; nc++) {
        const nk = `${r},${nc}`;
        if (!used.has(nk)) cands.push([r, nc, 'col']);
      }
    }
    shuffle(cands);

    for (const [nr,nc,na] of cands) {
      if (dfs(nr,nc,na,rem-1)) return true;
    }
    path.pop(); used.delete(k);
    return false;
  }
}

function greedyPath(n, need) {
  const path=[], used=new Set();
  let axis='row', fr=0, fc=-1;
  for (let i=0; i<need && path.length<n*n; i++) {
    const cands=[];
    if (axis==='row') { for(let c=0;c<n;c++) if(!used.has(`${fr},${c}`)) cands.push([fr,c]); }
    else              { for(let r=0;r<n;r++) if(!used.has(`${r},${fc}`)) cands.push([r,fc]); }
    if (!cands.length) break;
    const [r,c]=pick(cands); path.push([r,c]); used.add(`${r},${c}`);
    if (axis==='row') { axis='col'; fc=c; } else { axis='row'; fr=r; }
  }
  return path;
}

// ─── BOOT SEQUENCE ──────────────────────────────────────────
const BOOT_LINES = [
  {t:'> INITIALIZING NETRUNNER OS v4.0.0...',      c:'yellow', d:0},
  {t:'> NEURAL LINK HANDSHAKE... OK',               c:'',       d:200},
  {t:'> LOADING ICE BREACH MODULE v9.99... OK',     c:'dim',    d:450},
  {t:'> RAM CHECK: 1024 TB OPTICAL... OK',          c:'dim',    d:650},
  {t:'> PATH VERIFICATION ENGINE: ONLINE',          c:'',       d:850},
  {t:'> ARASAKA GRID DETECTED — 10 ICE LAYERS',     c:'yellow', d:1050},
  {t:'> WARNING: WATCHDOG ACTIVE — ALL DAEMONS REQUIRED', c:'error', d:1300},
  {t:'> BYPASSING EXTERNAL FIREWALL [##########] 100%', c:'',  d:1600},
  {t:'> TIME BONUS SYSTEM: ARMED',                  c:'dim',    d:1850},
  {t:'> BREACH PROTOCOL ONLINE. GOOD LUCK, NETRUNNER.', c:'',  d:2100},
];

function runBootSequence() {
  loadPlayer();
  const term = document.getElementById('bootTerminal');
  const fill = document.getElementById('bootProgressFill');
  const pct  = document.getElementById('bootPercent');
  let idx = 0;

  function next() {
    if (idx >= BOOT_LINES.length) {
      let p=0;
      const t=setInterval(()=>{
        p+=2; fill.style.width=p+'%'; pct.textContent=p+'%';
        if(p>=100){clearInterval(t);setTimeout(startGame,500);}
      },16);
      return;
    }
    const item = BOOT_LINES[idx];
    const sp=document.createElement('span');
    sp.className='boot-line '+(item.c||'');
    sp.textContent=item.t;
    term.appendChild(sp); term.appendChild(document.createElement('br'));
    term.scrollTop=term.scrollHeight;
    fill.style.width=Math.round((idx/BOOT_LINES.length)*80)+'%';
    pct.textContent=Math.round((idx/BOOT_LINES.length)*80)+'%';
    idx++;
    setTimeout(next, idx<BOOT_LINES.length ? BOOT_LINES[idx].d - item.d : 300);
  }
  setTimeout(next,120);
}

function startGame() {
  document.getElementById('loadingScreen').classList.add('fade-out');
  setTimeout(()=>{
    document.getElementById('loadingScreen').style.display='none';
    document.getElementById('gameUI').classList.add('visible');
    buildNavbar();
    loadLevel(0);
  },800);
}

// ─── NAVBAR ─────────────────────────────────────────────────
function buildNavbar() { renderNavContent(); }

function renderNavContent() {
  const nav = document.getElementById('navPanel');
  if (!nav) return;
  const totalEarned = player.levelEarnings.reduce((a,b)=>a+b,0);

  nav.innerHTML = `
    <div class="nav-header">
      <div class="nav-title">// NETRUNNER PROFILE //</div>
      <button class="nav-close-btn" onclick="closeNav()">✕ CLOSE</button>
    </div>
    <div class="nav-user-section">
      <div class="nav-user-label">OPERATOR ID</div>
      <div class="nav-username-wrap">
        <span class="nav-username">${escH(player.username)}</span>
        <button class="nav-edit-btn" onclick="editUsername()">✎</button>
      </div>
      <div class="nav-earnings-total">TOTAL EARNINGS: <span class="nav-money">${totalEarned.toLocaleString()} €$</span></div>
    </div>
    <div class="nav-divider"></div>
    <div class="nav-section-title">SELECT LEVEL</div>
    <div class="nav-levels">
      ${LEVELS.map((def,i)=>{
        const locked = i > player.unlockedLevel;
        const earned = player.levelEarnings[i];
        const stars  = player.levelStars[i];
        const active = i === G.level;
        const starStr = '★'.repeat(stars)+'☆'.repeat(3-stars);
        const maxE    = SEQ_REWARD_VAL.slice(0,def.seqLengths.length).reduce((a,b)=>a+b,0);
        return `<div class="nav-level-row ${locked?'locked':''} ${active?'active-level':''}"
             onclick="${locked?'':'navGoLevel('+i+')'}">
          <div class="nav-level-num">LV.${def.level}</div>
          <div class="nav-level-info">
            <div class="nav-level-stars ${stars>0?'has-stars':''}">${starStr}</div>
            <div class="nav-level-earn">${locked?'LOCKED':earned>0?earned.toLocaleString()+' / '+maxE.toLocaleString()+' €$':'--- / '+maxE.toLocaleString()+' €$'}</div>
          </div>
          <div class="nav-level-seqs">${def.seqLengths.length} DAEMONS<br><span style="font-size:7px;color:rgba(237,245,0,0.3);">+${def.bonus}s BONUS/LINE</span></div>
        </div>`;
      }).join('')}
    </div>
    <div class="nav-divider"></div>
    <div class="nav-footer">
      <button class="nav-footer-btn" onclick="resetAllData()">⚠ WIPE ALL PROGRESS</button>
    </div>`;
}

function escH(s){ const d=document.createElement('div');d.textContent=s;return d.innerHTML; }

function toggleNav() {
  const nav=document.getElementById('navPanel');
  const ov=document.getElementById('navOverlay');
  if (nav.classList.contains('open')) closeNav();
  else { renderNavContent(); nav.classList.add('open'); ov.classList.add('show'); }
}
function closeNav() {
  document.getElementById('navPanel').classList.remove('open');
  document.getElementById('navOverlay').classList.remove('show');
}
function navGoLevel(idx) {
  if (idx > player.unlockedLevel) return;
  closeNav();
  stopGlitch();
  loadLevel(idx);
}
function editUsername() {
  const v = prompt('Enter operator name (max 16 chars):', player.username);
  if (v && v.trim()) {
    player.username = v.trim().toUpperCase().slice(0,16);
    savePlayer(); renderNavContent();
  }
}
function resetAllData() {
  if (!confirm('WIPE ALL PROGRESS? Cannot be undone.')) return;
  player = {username:'NETRUNNER_01', levelEarnings:Array(10).fill(0), levelStars:Array(10).fill(0), unlockedLevel:0};
  savePlayer(); renderNavContent(); closeNav(); loadLevel(0);
}

// ─── LEVEL LOADER ───────────────────────────────────────────
function loadLevel(idx) {
  clearInterval(G.timerID);
  stopGlitch();
  closeNav();

  const def = LEVELS[idx];
  const {grid,seqs,path} = generateLevel(def);

  G.level      = idx;
  G.grid       = grid;
  G.n          = def.gridSize;
  G.used       = new Set();
  G.buffer     = [];
  G.bufSize    = def.bufferSize;
  G.seqs       = seqs;
  G.axis       = 'row';
  G.fixedRow   = 0;
  G.fixedCol   = -1;
  G.firstPick  = true;
  G.active     = true;
  G.timeLeft   = def.time;
  G.totalTime  = def.time;
  G.elapsed    = 0;
  G.timerGoing = false;
  G.partialEarned = 0;
  G.bonusAccum = 0;
  G.path       = path;   // keep for debugging

  renderPips();
  renderMatrix();
  renderSeqs();
  renderBuffer();
  updateTimer();
  updateAxis();
  updateEnterBtn();
  setStatus('<span>SYSTEM READY</span> — Select a code from the top row to begin');

  const td = document.getElementById('timerDisplay');
  td.classList.add('timer-waiting');
  td.classList.remove('urgent','timer-bonus');

  const overlay = document.getElementById('overlay');
  overlay.className=''; overlay.style.display='none';

  hexNoiseTick();
}

// ─── RENDER PIPS ────────────────────────────────────────────
function renderPips() {
  const el = document.getElementById('levelPips');
  el.innerHTML='';
  for(let i=0;i<10;i++){
    const d=document.createElement('div');
    d.className='level-pip'+(i<=G.level?' active':'');
    el.appendChild(d);
  }
}

// ─── RENDER MATRIX ──────────────────────────────────────────
function renderMatrix() {
  const cont = document.getElementById('codeMatrix');
  cont.style.gridTemplateColumns=`repeat(${G.n},1fr)`;
  cont.innerHTML='';
  for(let r=0;r<G.n;r++) {
    for(let c=0;c<G.n;c++) {
      const cell=document.createElement('div');
      cell.className='matrix-cell';
      cell.dataset.r=r; cell.dataset.c=c;
      const sp=document.createElement('span');
      sp.textContent=G.grid[r][c];
      cell.appendChild(sp);
      cell.addEventListener('click',()=>onCell(r,c));
      cont.appendChild(cell);
    }
  }
  updateHighlights();
}

// ─── HIGHLIGHTS ─────────────────────────────────────────────
function updateHighlights() {
  document.querySelectorAll('.matrix-cell').forEach(cell=>{
    const r=+cell.dataset.r, c=+cell.dataset.c;
    const k=`${r},${c}`;
    cell.classList.remove('active-line','inactive','used');
    if (G.used.has(k))     { cell.classList.add('used'); return; }
    if (!G.active)         { cell.classList.add('inactive'); return; }
    let on=false;
    if      (G.firstPick)          on=(r===0);
    else if (G.axis==='row')       on=(r===G.fixedRow);
    else                           on=(c===G.fixedCol);
    cell.classList.add(on?'active-line':'inactive');
  });
}

// ─── CELL CLICK ─────────────────────────────────────────────
function onCell(r,c) {
  if (!G.active) return;
  const k=`${r},${c}`;
  if (G.used.has(k)) return;

  // validate axis
  let ok=false;
  if      (G.firstPick)         ok=(r===0);
  else if (G.axis==='row')      ok=(r===G.fixedRow);
  else                          ok=(c===G.fixedCol);
  if (!ok) return;

  // start timer on first click
  if (!G.timerGoing) {
    G.timerGoing=true;
    document.getElementById('timerDisplay').classList.remove('timer-waiting');
    G.timerID=setInterval(tick,1000);
  }

  const code=G.grid[r][c];
  G.used.add(k);
  G.buffer.push(code);

  // flash cell
  const el=document.querySelector(`.matrix-cell[data-r="${r}"][data-c="${c}"]`);
  if(el){el.classList.add('clicked');setTimeout(()=>el.classList.remove('clicked'),300);}

  // advance axis
  if (G.firstPick || G.axis==='row') {
    G.axis='col'; G.fixedCol=c; G.firstPick=false;
  } else {
    G.axis='row'; G.fixedRow=r;
  }

  updateHighlights();
  renderBuffer();
  checkSeqs();
  updateAxis();
  updateBufCount();
  updateEnterBtn();

  // buffer full?
  if (G.buffer.length >= G.bufSize) {
    if (G.seqs.every(s=>s.solved)) doWin();
    else doFail('BUFFER OVERFLOW — NOT ALL DAEMONS UPLOADED');
    return;
  }
  checkDeadEnd();
}

// ─── CHECK SEQUENCES ────────────────────────────────────────
function checkSeqs() {
  const def = LEVELS[G.level];
  let newlySolved = false;

  G.seqs.forEach((seq,i)=>{
    if (seq.solved) return;
    const bufStr=G.buffer.join(',');
    const seqStr=seq.codes.join(',');
    if (bufStr.includes(seqStr)) {
      seq.solved=true;
      newlySolved=true;
      G.partialEarned += SEQ_REWARD_VAL[i];
      awardTimeBonus(def.bonus, i);
    }
    seq.matchedCount = longestSuffix(G.buffer, seq.codes);
  });

  renderSeqs();
  if (newlySolved) {
    updateEnterBtn();
    if (G.seqs.every(s=>s.solved)) doWin();
  }
}

// ─── TIME BONUS ─────────────────────────────────────────────
function awardTimeBonus(bonus, seqIdx) {
  // bonus may be fractional (1.5) — accumulate and grant whole seconds
  G.bonusAccum += bonus;
  const wholeSeconds = Math.floor(G.bonusAccum);
  G.bonusAccum -= wholeSeconds;

  if (wholeSeconds <= 0) return;

  // Cap at totalTime so it never exceed original
  G.timeLeft = Math.min(G.totalTime, G.timeLeft + wholeSeconds);
  // Adjust elapsed so star calc stays accurate — DON'T change elapsed,
  // the bonus is a reward, not time travel.

  // Glitch animation on timer display
  const td = document.getElementById('timerDisplay');
  td.classList.remove('timer-bonus');
  // Force reflow to restart animation
  void td.offsetWidth;
  td.classList.add('timer-bonus');
  setTimeout(()=>td.classList.remove('timer-bonus'), 700);

  updateTimer();
  setStatus(`<span>+${wholeSeconds}s BONUS</span> — DAEMON ${seqIdx+1} UPLOADED`);
}

function longestSuffix(buf,seq) {
  for(let len=Math.min(buf.length,seq.length);len>0;len--){
    const tail=buf.slice(buf.length-len);
    if(tail.every((v,i)=>v===seq[i])) return len;
  }
  return 0;
}

// ─── DEAD END ───────────────────────────────────────────────
function checkDeadEnd() {
  let has=false;
  if (G.axis==='row') {
    for(let c=0;c<G.n;c++) if(!G.used.has(`${G.fixedRow},${c}`)){has=true;break;}
  } else {
    for(let r=0;r<G.n;r++) if(!G.used.has(`${r},${G.fixedCol}`)){has=true;break;}
  }
  if (!has) {
    const mp=document.querySelector('.matrix-panel');
    mp.classList.add('dead-end-flash');
    setTimeout(()=>mp.classList.remove('dead-end-flash'),400);
    setTimeout(()=>doFail('DEAD END — NO VALID MOVES REMAINING'),400);
  }
}

// ─── TIMER ──────────────────────────────────────────────────
function tick() {
  if (!G.active) return;
  G.timeLeft--; G.elapsed++;
  updateTimer();
  if (G.timeLeft<=0) doFail('TIME EXPIRED — TRACE COMPLETE');
}

function updateTimer() {
  const mins=Math.floor(G.timeLeft/60).toString().padStart(2,'0');
  const secs=(G.timeLeft%60).toString().padStart(2,'0');
  const td=document.getElementById('timerDisplay');
  const fill=document.getElementById('timerBarFill');
  td.textContent=`${mins}:${secs}`;
  fill.style.width=Math.max(0,(G.timeLeft/G.totalTime)*100)+'%';
  const urg=G.timeLeft<=10;
  td.classList.toggle('urgent',urg);
  fill.classList.toggle('urgent',urg);
}

function updateAxis() {
  const el=document.getElementById('axisIndicator');
  if      (G.firstPick)       el.innerHTML='<span class="axis-arrow-sym">→</span><span>SELECT FROM TOP ROW</span>';
  else if (G.axis==='row')    el.innerHTML='<span class="axis-arrow-sym">→</span><span>SELECT HORIZONTAL</span>';
  else                        el.innerHTML='<span class="axis-arrow-sym">↓</span><span>SELECT VERTICAL</span>';
}

// ─── RENDER SEQUENCES ───────────────────────────────────────
function renderSeqs() {
  const body=document.getElementById('sequenceBody');
  body.innerHTML='';
  G.seqs.forEach((seq,i)=>{
    const item=document.createElement('div');
    item.className='sequence-item'+(seq.solved?' solved':'');

    const info=document.createElement('div'); info.className='seq-info';
    const nm=document.createElement('div'); nm.className='seq-name'; nm.textContent=SEQ_NAMES[i];
    const rw=document.createElement('div'); rw.className='seq-reward'; rw.textContent=SEQ_REWARD_VAL[i].toLocaleString()+' €$';
    info.appendChild(nm); info.appendChild(rw);

    const codes=document.createElement('div'); codes.className='seq-codes';
    seq.codes.forEach((code,ci)=>{
      const cd=document.createElement('div'); cd.className='seq-code';
      if(seq.solved||ci<seq.matchedCount)               cd.classList.add('matched');
      else if(ci===seq.matchedCount&&ci<seq.codes.length) cd.classList.add('active-match');
      cd.textContent=code; codes.appendChild(cd);
    });

    const st=document.createElement('div'); st.className='seq-status';
    const ic=document.createElement('div');
    ic.className='seq-status-icon '+(seq.solved?'done':'pending');
    ic.textContent=seq.solved?'✓':'◆';
    st.appendChild(ic);

    item.appendChild(info); item.appendChild(codes); item.appendChild(st);
    body.appendChild(item);
    if(i<G.seqs.length-1){
      const dv=document.createElement('div'); dv.className='seq-divider'; body.appendChild(dv);
    }
  });
}

// ─── RENDER BUFFER ──────────────────────────────────────────
function renderBuffer() {
  const body=document.getElementById('bufferBody');
  body.innerHTML='';
  for(let i=0;i<G.bufSize;i++){
    const sl=document.createElement('div'); sl.className='buffer-slot';
    if(i<G.buffer.length){
      sl.classList.add('filled');
      if(i===G.buffer.length-1) sl.classList.add('latest');
      sl.textContent=G.buffer[i];
    }
    body.appendChild(sl);
    if((i+1)%6===0 && i<G.bufSize-1){
      const dv=document.createElement('div'); dv.className='buffer-divider'; body.appendChild(dv);
    }
  }
  updateBufCount();
}
function updateBufCount(){ document.getElementById('bufferCount').textContent=`${G.buffer.length}/${G.bufSize}`; }
function setStatus(h){ document.getElementById('statusText').innerHTML=h; }

// ─── ENTER BUTTON ───────────────────────────────────────────
function updateEnterBtn() {
  const btn=document.getElementById('enterBtn');
  if(!btn) return;
  const hasSolved = G.seqs.some(s=>s.solved);
  const allSolved = G.seqs.every(s=>s.solved);
  const canUse    = hasSolved && !allSolved && G.active;
  btn.disabled    = !canUse;
  btn.classList.toggle('active-enter', canUse);
}

function pressEnter() {
  if (!G.active) return;
  if (!G.seqs.some(s=>s.solved)) return;
  if (G.seqs.every(s=>s.solved)) return;

  G.active=false;
  clearInterval(G.timerID);

  // Save partial — no stars for partial advance
  recordResult(0, G.partialEarned);

  const solved = G.seqs.filter(s=>s.solved).length;
  const total  = G.seqs.length;
  const isLast = G.level===LEVELS.length-1;

  startGlitch('win');
  setTimeout(()=>{
    showOverlay({
      bgClass:'overlay-bg-partial', boxClass:'partial-box',
      icon:'◈', iconColor:'var(--neon-cyan)',
      title:'PARTIAL BREACH', titleColor:'var(--neon-cyan)',
      sub:`${solved}/${total} DAEMONS UPLOADED — INCOMPLETE JACK-IN`,
      timeText:`TIME: ${G.elapsed}s`, timeColor:'var(--neon-cyan)',
      stars:0, earnings:G.partialEarned,
      nextInfo: isLast ? null : `ADVANCING TO LEVEL ${G.level+2} — NO STARS AWARDED`,
      btnText: isLast ? 'PLAY AGAIN' : 'CONTINUE',
      btnAction: isLast ? 'restart' : 'next',
      btnClass:'btn-partial',
    });
  },500);
}

// ─── STARS ──────────────────────────────────────────────────
function calcStars() {
  const def=LEVELS[G.level];
  if(G.elapsed<=def.star3) return 3;
  if(G.elapsed<=def.star2) return 2;
  if(G.elapsed<=def.star1) return 1;
  return 1; // still a win
}

// ─── RECORD RESULT ──────────────────────────────────────────
function recordResult(stars, earnings) {
  const i=G.level;
  if(stars>player.levelStars[i])    player.levelStars[i]=stars;
  if(earnings>player.levelEarnings[i]) player.levelEarnings[i]=earnings;
  if(i+1<LEVELS.length && i>=player.unlockedLevel) player.unlockedLevel=i+1;
  savePlayer();
}

// ─── WIN ────────────────────────────────────────────────────
function doWin() {
  if(!G.active) return;
  G.active=false;
  clearInterval(G.timerID);
  const stars   = calcStars();
  const maxEarn = SEQ_REWARD_VAL.slice(0,G.seqs.length).reduce((a,b)=>a+b,0);
  const isLast  = G.level===LEVELS.length-1;
  recordResult(stars, maxEarn);
  startGlitch('win');
  setTimeout(()=>{
    showOverlay({
      bgClass:'overlay-bg-win', boxClass:'win-box',
      icon:'⚡', iconColor:'var(--neon-green)',
      title: isLast?'FULL BREACH COMPLETE':'HACK SUCCESSFUL',
      titleColor:'var(--neon-green)',
      sub: isLast?'ALL ICE LAYERS BREACHED — ARASAKA COMPROMISED':'ALL DAEMONS UPLOADED',
      timeText:`TIME: ${G.elapsed}s`, timeColor:'var(--neon-cyan)',
      stars, earnings:maxEarn,
      nextInfo: isLast?null:`ADVANCING TO LEVEL ${G.level+2}`,
      btnText: isLast?'PLAY AGAIN':'CONTINUE',
      btnAction: isLast?'restart':'next',
      btnClass:'btn-win',
    });
  },600);
}

// ─── FAIL ───────────────────────────────────────────────────
function doFail(reason) {
  if(!G.active) return;
  G.active=false;
  clearInterval(G.timerID);
  startGlitch('fail');
  setTimeout(()=>{
    showOverlay({
      bgClass:'overlay-bg-fail', boxClass:'fail-box',
      icon:'⊗', iconColor:'var(--neon-red)',
      title:'BREACH FAILED', titleColor:'var(--neon-red)',
      sub: reason||'INTRUSION DETECTED — NEURAL LINK SEVERED',
      timeText:'ERROR', timeColor:'var(--neon-red)',
      stars:0, earnings:0,
      nextInfo:null,
      btnText:'RETRY', btnAction:'retry', btnClass:'btn-fail',
    });
  },700);
}

// ─── OVERLAY ────────────────────────────────────────────────
function showOverlay(o) {
  const ov    = document.getElementById('overlay');
  const box   = document.getElementById('overlayBox');
  const icon  = document.getElementById('overlayIcon');
  const title = document.getElementById('overlayTitle');
  const sub   = document.getElementById('overlaySub');
  const td    = document.getElementById('overlayTimeDisplay');
  const stars = document.getElementById('overlayStars');
  const earn  = document.getElementById('overlayEarnings');
  const nxt   = document.getElementById('overlayNextInfo');
  const btn   = document.getElementById('overlayBtn');

  ov.className='show '+o.bgClass; ov.style.display='flex';
  box.className='overlay-warning '+o.boxClass;
  icon.textContent=o.icon; icon.style.color=o.iconColor;
  title.textContent=o.title; title.dataset.text=o.title; title.style.color=o.titleColor;
  sub.textContent=o.sub;
  td.textContent=o.timeText; td.style.color=o.timeColor||'var(--neon-cyan)';

  stars.innerHTML='';
  for(let i=1;i<=3;i++){
    const s=document.createElement('span');
    s.className='star-icon'+(i<=o.stars?' earned':'');
    s.textContent='★'; s.style.animationDelay=(i*.15)+'s';
    stars.appendChild(s);
  }

  if(o.earnings>0){ earn.style.display='block'; earn.textContent=`+${o.earnings.toLocaleString()} €$ EARNED`; }
  else { earn.style.display='none'; }

  nxt.style.display=o.nextInfo?'block':'none';
  if(o.nextInfo) nxt.textContent=o.nextInfo;

  btn.textContent=o.btnText;
  btn.className=`btn btn-overlay ${o.btnClass}`;
  btn.dataset.action=o.btnAction;
}

function overlayAction() {
  const a=document.getElementById('overlayBtn').dataset.action;
  stopGlitch();
  if      (a==='next')    loadLevel(G.level+1);
  else if (a==='retry')   loadLevel(G.level);
  else if (a==='restart') loadLevel(0);
}

// ─── RESET ──────────────────────────────────────────────────
function resetCurrentLevel() {
  // Works during game AND from overlay (retry same level)
  stopGlitch();
  loadLevel(G.level);
}

// ─── GLITCH FX ──────────────────────────────────────────────
let _glitchRAF=null, _glitchIVs=[];

function startGlitch(type) {
  stopGlitch();
  const cv=document.getElementById('glitchCanvas');
  cv.classList.add('active');
  cv.width=innerWidth; cv.height=innerHeight;
  const ctx=cv.getContext('2d');
  const rgb=type==='win'?'0,255,0':'255,0,60';
  let f=0;
  function draw(){
    f++;
    ctx.clearRect(0,0,cv.width,cv.height);
    const w=cv.width,h=cv.height;
    // Horizontal scan slices
    for(let i=0;i<rnd(4,10);i++){
      const sy=Math.random()*h, sh=Math.random()*28+2, a=Math.random()*.4;
      ctx.fillStyle=`rgba(${rgb},${a})`; ctx.fillRect(0,sy,w,sh);
      if(Math.random()>.5){ctx.fillStyle=`rgba(0,255,255,${a*.45})`; ctx.fillRect((Math.random()-.5)*70,sy,w,sh*.3);}
    }
    // Vertical bars
    if(f%3===0) for(let i=0;i<rnd(0,5);i++){ctx.fillStyle=`rgba(${rgb},${Math.random()*.65})`;ctx.fillRect(Math.random()*w,0,Math.random()*4+1,h);}
    // Scanlines burst
    if(Math.random()>.65) for(let y=0;y<h;y+=4) if(Math.random()>.84){ctx.fillStyle=`rgba(${rgb},.055)`;ctx.fillRect(0,y,w,2);}
    // Screen flash
    ctx.fillStyle=`rgba(${rgb},${Math.random()*.14})`; ctx.fillRect(0,0,w,h);
    // Hex chars
    ctx.font='12px Share Tech Mono,monospace'; ctx.fillStyle=`rgba(${rgb},.55)`;
    const C='0123456789ABCDEF';
    for(let i=0;i<22;i++) ctx.fillText(C[rnd(0,15)]+C[rnd(0,15)],Math.random()*w,Math.random()*h);
    _glitchRAF=requestAnimationFrame(draw);
  }
  draw();
  document.getElementById('gameUI').style.animation='screen-glitch-h .3s infinite';
  const fl=setInterval(()=>{ctx.fillStyle=`rgba(${rgb},.22)`;ctx.fillRect(0,0,cv.width,cv.height);},200);
  _glitchIVs.push(fl);
}

function stopGlitch() {
  if(_glitchRAF){cancelAnimationFrame(_glitchRAF);_glitchRAF=null;}
  _glitchIVs.forEach(clearInterval); _glitchIVs=[];
  const cv=document.getElementById('glitchCanvas');
  cv.classList.remove('active');
  try{cv.getContext('2d').clearRect(0,0,cv.width,cv.height);}catch(e){}
  document.getElementById('gameUI').style.animation='';
}

// ─── HEX NOISE ──────────────────────────────────────────────
let _hexIV=null;
function hexNoiseTick() {
  clearInterval(_hexIV);
  const el=document.getElementById('hexNoise'); if(!el) return;
  const C='0123456789ABCDEF';
  _hexIV=setInterval(()=>{
    if(!G.active){clearInterval(_hexIV);return;}
    let s='';
    for(let j=0;j<48;j++){s+=C[Math.floor(Math.random()*16)];if((j+1)%8===0)s+=' ';}
    el.textContent=s;
  },140);
}

// ─── MATRIX RAIN ────────────────────────────────────────────
(function(){
  const cv=document.getElementById('matrixCanvas'),ctx=cv.getContext('2d');
  let cols,drops;
  function rs(){cv.width=innerWidth;cv.height=innerHeight;cols=Math.floor(cv.width/16);drops=new Array(cols).fill(1);}
  rs(); window.addEventListener('resize',rs);
  const MC='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZアイウエオカキクケコサシスセソ';
  setInterval(()=>{
    ctx.fillStyle='rgba(5,10,5,0.05)';ctx.fillRect(0,0,cv.width,cv.height);
    ctx.fillStyle='#00ff00';ctx.font='14px Share Tech Mono,monospace';
    for(let i=0;i<cols;i++){
      ctx.fillText(MC[Math.floor(Math.random()*MC.length)],i*16,drops[i]*16);
      if(drops[i]*16>cv.height&&Math.random()>.975)drops[i]=0;
      drops[i]++;
    }
  },60);
})();

// ─── NEON PIPES ─────────────────────────────────────────────
(function(){
  const cv=document.getElementById('pipesCanvas'),ctx=cv.getContext('2d');
  function rs(){cv.width=innerWidth;cv.height=innerHeight;}
  rs(); window.addEventListener('resize',rs);
  const PC=['rgba(0,255,0,.7)','rgba(237,245,0,.6)','rgba(0,255,255,.5)','rgba(255,0,170,.4)'];
  const CZ=[{xn:0,xx:.25,yn:0,yx:.25},{xn:.75,xx:1,yn:0,yx:.25},{xn:0,xx:.25,yn:.75,yx:1},{xn:.75,xx:1,yn:.75,yx:1}];
  const lerp=(a,b,t)=>a+(b-a)*t;
  const DIRS={right:[1,0],left:[-1,0],up:[0,-1],down:[0,1]};
  const DN=['right','left','up','down'];
  function mkZone(z,i){return{z,segs:[],hx:lerp(z.xn,z.xx,Math.random())*innerWidth,hy:lerp(z.yn,z.yx,Math.random())*innerHeight,dir:DN[i%4],col:PC[i%PC.length],len:0,mLen:rnd(40,120),sLen:0,mSLen:rnd(20,60),on:true,alpha:1};}
  const zones=CZ.map(mkZone);
  function turn(d){if(Math.random()>.3)return d;const p=d==='right'||d==='left'?['up','down']:['right','left'];return p[Math.floor(Math.random()*2)];}
  setInterval(()=>{
    ctx.clearRect(0,0,cv.width,cv.height);
    const W=cv.width,H=cv.height;
    zones.forEach((zone,zi)=>{
      zone.segs.forEach(s=>{
        ctx.save();ctx.globalAlpha=s.alpha*zone.alpha;ctx.strokeStyle=zone.col;ctx.lineWidth=2;ctx.shadowBlur=8;ctx.shadowColor=zone.col;
        ctx.beginPath();ctx.moveTo(s.x1,s.y1);ctx.lineTo(s.x2,s.y2);ctx.stroke();
        ctx.fillStyle=zone.col;ctx.beginPath();ctx.arc(s.x1,s.y1,3,0,Math.PI*2);ctx.fill();ctx.restore();
      });
      if(!zone.on){
        zone.alpha-=.005;
        if(zone.alpha<=0){ const nz=mkZone(CZ[zi],zi); Object.assign(zone,nz); }
        return;
      }
      const z=zone.z;
      const[dx,dy]=DIRS[zone.dir],sp=2,px=zone.hx,py=zone.hy;
      zone.hx+=dx*sp; zone.hy+=dy*sp; zone.sLen+=sp; zone.len+=sp;
      zone.hx=Math.max(z.xn*W,Math.min(z.xx*W,zone.hx));
      zone.hy=Math.max(z.yn*H,Math.min(z.yx*H,zone.hy));
      const edge=zone.hx<=z.xn*W+5||zone.hx>=z.xx*W-5||zone.hy<=z.yn*H+5||zone.hy>=z.yx*H-5;
      if(zone.sLen>=zone.mSLen||edge){zone.segs.push({x1:px,y1:py,x2:zone.hx,y2:zone.hy,alpha:.8});zone.dir=turn(zone.dir);zone.sLen=0;zone.mSLen=rnd(15,50);}
      if(zone.len>=zone.mLen||zone.segs.length>30)zone.on=false;
      ctx.save();ctx.globalAlpha=zone.alpha;ctx.fillStyle='#fff';ctx.shadowBlur=12;ctx.shadowColor=zone.col;ctx.beginPath();ctx.arc(zone.hx,zone.hy,3,0,Math.PI*2);ctx.fill();ctx.restore();
    });
  },30);
})();

// ─── KEYBOARD ───────────────────────────────────────────────
document.addEventListener('keydown',e=>{
  if(e.key.toLowerCase()==='r') resetCurrentLevel();
  if(e.key==='Enter')           pressEnter();
  if(e.key==='Escape')          closeNav();
});

// ─── BOOT ───────────────────────────────────────────────────
window.addEventListener('load', runBootSequence);
