const EMB={
'Blade Mastery':'<path d="M30 30 L70 70 M70 30 L30 70"/><path d="M24 36 L36 24 M64 76 L76 64 M64 24 L76 36 M24 64 L36 76"/>',
'Iron Body':'<path d="M50 22 L74 30 V50 C74 66 62 76 50 80 C38 76 26 66 26 50 V30Z"/><path d="M50 22 V80 M26 46 H74"/>',
'Deadeye':'<circle cx="50" cy="50" r="18"/><circle cx="50" cy="50" r="6"/><path d="M50 20 V38 M50 62 V80 M20 50 H38 M62 50 H80"/>',
'Creature Hunter':'<path d="M36 26 C30 44 30 60 36 76 M50 22 C44 42 44 60 50 80 M64 26 C58 44 58 60 64 76"/>',
'Inventor':'<circle cx="50" cy="50" r="9"/><path d="M50 24 V32 M50 68 V76 M24 50 H32 M68 50 H76 M32 32 L38 38 M62 62 L68 68 M68 32 L62 38 M38 62 L32 68"/><circle cx="50" cy="50" r="19"/>',
'Spirit Discipline':'<path d="M50 22 C62 36 66 46 62 60 C60 70 54 76 50 78 C40 74 34 64 36 54 C38 46 44 42 44 34 C48 40 50 44 50 50 C54 44 54 32 50 22Z"/>',
'Medicine':'<path d="M42 24 H58 V42 H76 V58 H58 V76 H42 V58 H24 V42 H42Z"/>',
'Hand-to-Hand':'<path d="M32 50 V36 C32 32 38 32 38 36 V48 M38 34 C38 28 44 28 44 34 V48 M44 32 C44 26 50 26 50 32 V48 M50 34 C50 28 56 28 56 34 V54 C60 50 66 52 64 58 L58 70 C54 76 48 78 42 78 C36 78 32 72 32 64Z"/>',
'Shadow Arts':'<path d="M60 22 C42 26 32 40 34 54 C36 68 48 78 62 78 C50 72 44 62 44 50 C44 38 50 28 60 22Z"/><path d="M66 36 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z"/>',
'Acrobatics':'<path d="M22 66 C32 58 40 58 50 66 C60 74 68 74 78 66"/><path d="M28 54 C34 30 62 22 74 38"/><path d="M66 32 L75 39 L66 44"/>',
'Beast Bond':'<ellipse cx="50" cy="62" rx="13" ry="11"/><circle cx="32" cy="46" r="6"/><circle cx="42" cy="32" r="6"/><circle cx="58" cy="32" r="6"/><circle cx="68" cy="46" r="6"/>',
'Command':'<path d="M34 80 V22"/><path d="M34 24 C46 18 54 30 70 24 V48 C54 54 46 42 34 48"/>'};
const emblem=(n,cls='emb')=>`<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" class="emb-bg"/><circle cx="50" cy="50" r="42" class="emb-ring"/><g class="emb-g">${EMB[n]||''}</g></svg>`;
