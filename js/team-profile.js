/**
 * W+ | チーム紹介（チームDNA＆コート上の5人）モーダル (js/team-profile.js)
 */
(function initWLeagueTeamProfile(global) {
    'use strict';

    const FALLBACK_TEAM_COLORS = {
        'ENEOSサンフラワーズ': '#D1D13E',
        '富士通 レッドウェーブ': '#C8283B',
        'デンソー アイリス': '#B82E58',
        'トヨタ自動車 アンテロープス': '#2A7B50',
        'シャンソン化粧品 シャンソンVマジック': '#C85A8A',
        'トヨタ紡織 サンシャインラビッツ': '#FCE068',
        '日立ハイテク クーガーズ': '#3A8972',
        'アイシン ウィングス': '#2B7499',
        '三菱電機 コアラーズ': '#B93138',
        '東京羽田ヴィッキーズ': '#347A9E',
        '山梨クィーンビーズ': '#D7CE42',
        'プレステージ・インターナショナル アランマーレ': '#D06332',
        '新潟アルビレックスBBラビッツ': '#B87824',
        '広島イーグレッツ': '#FA7058',
        'SMBC TOKYO SOLUA': '#247A61'
    };

    const COURT_SLOTS = [
        { left: '50%', top: '76%' }, // PG: トップ
        { left: '17%', top: '59%' }, // SG: 左ウィング
        { left: '83%', top: '59%' }, // SF: 右ウィング
        { left: '26%', top: '30%' }, // PF: 左ローポスト/エルボー
        { left: '72%', top: '26%' }  // C: 右インサイド
    ];

    const POS_RANK = { PG: 0, SG: 1, SF: 2, PF: 3, C: 4 };

    const LINEUP_MODES = [
        { key: 'starter', label: '先発' },
        { key: 'pts', label: '得点' },
        { key: 'def', label: '守備' },
        { key: 'wia', label: 'WIA+' }
    ];

    let TEAM_STATS_CACHE = null;
    let TEAM_STATS_PROMISE = null;
    let DIRECTORY_NEEDS_BUNDLE_SYNC = false;
    let CURRENT_STATE = {
        team: null,
        leagueAvg: null,
        divKey: 'premier',
        teamColor: '#1B2742',
        lineupMode: 'starter',
        posFilter: 'ALL',
        sortKey: 'num',
        sortAsc: true
    };

    function normalizeKey(str) {
        return String(str || '')
            .normalize('NFKC')
            .replace(/[\s\u3000・･\-_.]/g, '')
            .toLowerCase();
    }

    function normalizeTeamDisplay(value) {
        if (typeof global.normalizeTeamDisplayText === 'function') {
            return global.normalizeTeamDisplayText(value);
        }
        return String(value ?? '')
            .replace(/[Ａ-Ｚａ-ｚ０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
            .replace(/\u3000+/g, ' ')
            .replace(/ {2,}/g, ' ')
            .trim();
    }

    function esc(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function parseHexRgb(hex) {
        const clean = String(hex || '').trim().replace(/^#/, '');
        if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
        return [
            parseInt(clean.slice(0, 2), 16),
            parseInt(clean.slice(2, 4), 16),
            parseInt(clean.slice(4, 6), 16)
        ];
    }

    function getContrastTextColor(hex) {
        const rgb = parseHexRgb(hex);
        if (!rgb) return '#FFFFFF';
        const yiq = (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 1000;
        return yiq >= 155 ? '#0F172A' : '#FFFFFF';
    }

    function lightenHex(hex, ratio) {
        const rgb = parseHexRgb(hex);
        if (!rgb) return '#93C5FD';
        const mix = (c) => Math.round(c + (255 - c) * ratio);
        const toHex = (n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
        return `#${toHex(mix(rgb[0]))}${toHex(mix(rgb[1]))}${toHex(mix(rgb[2]))}`;
    }

    function getTeamColor(teamName) {
        const map = (typeof global.TEAM_COLORS === 'object' && global.TEAM_COLORS)
            ? global.TEAM_COLORS
            : FALLBACK_TEAM_COLORS;
        if (map[teamName]) return map[teamName];
        const target = normalizeKey(teamName);
        for (const [k, v] of Object.entries(map)) {
            if (normalizeKey(k) === target) return v;
        }
        if (typeof global.getTeamUniformColors === 'function') {
            const u = global.getTeamUniformColors(teamName);
            if (u && u.main) {
                const rgb = parseHexRgb(u.main);
                const yiq = rgb ? (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 1000 : 128;
                if (yiq < 50 && u.sub && parseHexRgb(u.sub)) return u.sub;
                return u.main;
            }
        }
        if (global.WLeagueTeamSns && typeof global.WLeagueTeamSns.getTeamMaster === 'function') {
            const master = global.WLeagueTeamSns.getTeamMaster(teamName);
            if (master && master.color) return master.color;
        }
        return '#1B2742';
    }

    function buildTeamShareUrl(teamName, divKey) {
        const origin = (location.origin && location.origin !== 'null') ? location.origin : '';
        const cleanPath = (location.protocol === 'http:' || location.protocol === 'https:')
            ? location.pathname.replace(/\/index\.html$/i, '/')
            : location.pathname;
        const base = `${origin}${cleanPath}`;
        const q = new URLSearchParams();
        q.set('team', teamName);
        if (divKey) q.set('div', divKey);
        return `${base}?${q.toString()}`;
    }

    function copyTextToClipboard(text) {
        if (typeof global.copyTextToClipboard === 'function') {
            return global.copyTextToClipboard(text);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            return navigator.clipboard.writeText(text);
        }
        return new Promise((resolve, reject) => {
            try {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                const ok = document.execCommand('copy');
                document.body.removeChild(ta);
                if (ok) resolve();
                else reject(new Error('copy failed'));
            } catch (err) {
                reject(err);
            }
        });
    }

    function loadTeamStats() {
        if (TEAM_STATS_CACHE) return Promise.resolve(TEAM_STATS_CACHE);
        if (TEAM_STATS_PROMISE) return TEAM_STATS_PROMISE;

        const ver = (typeof global.__WLEAGUE_DATA_VERSION__ === 'string' && global.__WLEAGUE_DATA_VERSION__)
            ? global.__WLEAGUE_DATA_VERSION__
            : '';
        const baseUrl = ver
            ? `data/team_stats.json?v=${encodeURIComponent(ver)}`
            : 'data/team_stats.json';
        const url = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}t=${Date.now()}`;

        TEAM_STATS_PROMISE = fetch(url, { cache: 'no-store' })
            .then(resp => {
                if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                return resp.json();
            })
            .then(data => {
                TEAM_STATS_CACHE = data;
                return data;
            })
            .catch(err => {
                TEAM_STATS_PROMISE = null;
                console.warn('team_stats.json load failed:', err);
                return null;
            });

        return TEAM_STATS_PROMISE;
    }

    function findTeamEntry(data, teamName, divisionHint) {
        if (!data || !data.divisions) return null;
        const target = normalizeKey(teamName);
        const order = divisionHint === 'future'
            ? ['future', 'premier']
            : ['premier', 'future'];

        for (const divKey of order) {
            const divObj = data.divisions[divKey];
            if (!divObj || !divObj.teams) continue;
            if (divObj.teams[teamName]) {
                return { team: divObj.teams[teamName], leagueAvg: divObj.league_avg || {}, divKey };
            }
            for (const [k, val] of Object.entries(divObj.teams)) {
                if (normalizeKey(k) === target) {
                    return { team: val, leagueAvg: divObj.league_avg || {}, divKey };
                }
            }
        }
        return null;
    }

    function ensureModalElement() {
        let backdrop = document.getElementById('tp-modal-backdrop');
        if (backdrop) return backdrop;

        backdrop = document.createElement('div');
        backdrop.id = 'tp-modal-backdrop';
        backdrop.className = 'tp-modal-backdrop';
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.setAttribute('aria-labelledby', 'tp-modal-team-name');
        backdrop.innerHTML = `
            <div class="tp-modal-dialog" id="tp-modal-dialog">
                <div class="tp-accent-bar"></div>
                <div class="tp-modal-header">
                    <div class="tp-header-main" id="tp-header-main"></div>
                    <button type="button" class="tp-close-btn" id="tp-close-btn" aria-label="チーム紹介を閉じる">&times;</button>
                </div>
                <div class="tp-modal-body" id="tp-modal-body"></div>
            </div>
        `;
        document.body.appendChild(backdrop);

        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) closeTeamProfileModal();
        });
        document.getElementById('tp-close-btn').addEventListener('click', closeTeamProfileModal);
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && backdrop.classList.contains('is-open')) {
                closeTeamProfileModal();
            }
        });

        return backdrop;
    }

    function closeTeamProfileModal() {
        const backdrop = document.getElementById('tp-modal-backdrop');
        if (!backdrop) return;
        backdrop.classList.remove('is-open');
        document.body.style.overflow = '';
    }

    function navigateToPlayer(playerName) {
        if (!playerName) return;
        closeTeamProfileModal();
        if (typeof global.closeMatchCenterModal === 'function') {
            global.closeMatchCenterModal();
        } else {
            const mcDetail = document.getElementById('mc-detail-backdrop');
            if (mcDetail && !mcDetail.hidden) {
                mcDetail.hidden = true;
            }
        }
        const mcMatrix = document.getElementById('mc-matrix-backdrop');
        if (mcMatrix && !mcMatrix.hidden) {
            const closeBtn = document.getElementById('mc-mx-close-btn');
            if (closeBtn) closeBtn.click();
            else mcMatrix.hidden = true;
        }
        const mcCal = document.getElementById('mc-cal-backdrop');
        if (mcCal && !mcCal.hidden) {
            const closeBtn = document.getElementById('mc-cal-close-btn');
            if (closeBtn) closeBtn.click();
            else mcCal.hidden = true;
        }
        document.body.style.overflow = '';

        if (typeof global.jumpToPlayerAcrossDivisions === 'function') {
            global.jumpToPlayerAcrossDivisions(playerName);
        } else if (typeof global.jumpToPlayerDetail === 'function') {
            global.jumpToPlayerDetail(playerName);
        }
    }

    function buildRadarSvgHtml(dna, teamColor) {
        const isEn = typeof document !== 'undefined' && Boolean(document.body && document.body.classList.contains('lang-en'));
        const axes = [
            { key: 'offense', label: isEn ? 'Offense' : 'オフェンス' },
            { key: 'three_pt', label: isEn ? '3P%' : '3P成功率' },
            { key: 'playmaking', label: isEn ? 'Assists' : 'アシスト' },
            { key: 'bench', label: isEn ? 'Bench PTS' : 'ベンチ得点' },
            { key: 'rebound', label: isEn ? 'Rebounds' : 'リバウンド' },
            { key: 'defense', label: isEn ? 'Defense' : 'ディフェンス' }
        ];
        const cx = 160;
        const cy = 145;
        const maxR = 92;
        const count = axes.length;

        const polar = (idx, pct) => {
            const angle = (-Math.PI / 2) + (2 * Math.PI * idx) / count;
            const r = (maxR * pct) / 100;
            return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
        };

        const rings = [25, 50, 75, 100].map(level => {
            const pts = axes.map((_, i) => polar(i, level).map(v => v.toFixed(1)).join(',')).join(' ');
            const isAvg = level === 50;
            return `<polygon points="${pts}" fill="none" stroke="${isAvg ? '#94a3b8' : 'rgba(148,163,184,0.32)'}" stroke-width="${isAvg ? 1.6 : 1}" ${isAvg ? 'stroke-dasharray="4 3"' : ''} />`;
        }).join('');

        const spokes = axes.map((_, i) => {
            const [x2, y2] = polar(i, 100);
            return `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="rgba(148,163,184,0.32)" stroke-width="1" />`;
        }).join('');

        const teamPts = axes.map((ax, i) => {
            const score = dna && dna[ax.key] ? Number(dna[ax.key].score || 50) : 50;
            return polar(i, score).map(v => v.toFixed(1)).join(',');
        }).join(' ');

        const dots = axes.map((ax, i) => {
            const score = dna && dna[ax.key] ? Number(dna[ax.key].score || 50) : 50;
            const [x, y] = polar(i, score);
            return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.6" fill="${esc(teamColor)}" stroke="#ffffff" stroke-width="1.2" />`;
        }).join('');

        const labels = axes.map((ax, i) => {
            const [x, y] = polar(i, 120);
            const anchor = Math.abs(x - cx) < 10 ? 'middle' : (x > cx ? 'start' : 'end');
            const dy = y < cy - 60 ? -2 : (y > cy + 60 ? 6 : 3);
            return `<text x="${x.toFixed(1)}" y="${(y + dy).toFixed(1)}" text-anchor="${anchor}" font-size="11" font-weight="700" fill="currentColor">${esc(ax.label)}</text>`;
        }).join('');

        const miniItems = axes.map(ax => {
            const item = (dna && dna[ax.key]) || { raw: '-', unit: '' };
            return `
                <div class="tp-dna-mini-item">
                    <span class="tp-dna-mini-lbl${isEn ? ' notranslate' : ''}"${isEn ? ' translate="no"' : ''}>${esc(ax.label)}</span>
                    <span class="tp-dna-mini-val">${esc(item.raw)}${esc(item.unit)}</span>
                </div>
            `;
        }).join('');

        return `
            <div class="tp-radar-wrap">
                <svg class="tp-radar-svg notranslate" translate="no" viewBox="0 0 320 290" aria-label="${isEn ? 'Team DNA radar chart' : 'チームDNAレーダーチャート'}">
                    ${rings}
                    ${spokes}
                    <polygon points="${teamPts}" fill="${esc(teamColor)}" fill-opacity="0.24" stroke="${esc(teamColor)}" stroke-width="2.4" stroke-linejoin="round" />
                    ${dots}
                    ${labels}
                </svg>
                <div class="tp-radar-legend">
                    <span class="tp-legend-item"><span class="tp-legend-swatch" style="background:${esc(teamColor)}"></span>${isEn ? '<span class="notranslate" translate="no">This Team</span>' : '当チーム'}</span>
                    <span class="tp-legend-item"><span class="tp-legend-swatch is-avg"></span>${isEn ? '<span class="notranslate" translate="no">League Avg (50)</span>' : 'リーグ平均 (50)'}</span>
                </div>
                <div class="tp-dna-mini-grid">${miniItems}</div>
            </div>
        `;
    }

    function selectLineupPlayers(team, mode) {
        const roster = Array.isArray(team.roster) ? [...team.roster] : [];
        let picked = [];

        if (mode === 'pts') {
            picked = roster
                .sort((a, b) => Number(b.pts || 0) - Number(a.pts || 0))
                .slice(0, 5);
        } else if (mode === 'def') {
            picked = roster
                .sort((a, b) => {
                    const da = Number(a.def_pressure || 0);
                    const db = Number(b.def_pressure || 0);
                    if (db !== da) return db - da;
                    return (Number(b.stl || 0) + Number(b.blk || 0)) - (Number(a.stl || 0) + Number(a.blk || 0));
                })
                .slice(0, 5);
        } else if (mode === 'wia') {
            picked = roster
                .sort((a, b) => (b.wia != null ? Number(b.wia) : -999) - (a.wia != null ? Number(a.wia) : -999))
                .slice(0, 5);
        } else {
            picked = Array.isArray(team.starting5) ? [...team.starting5] : [];
        }

        // コート配置用にポジション順 (PG -> SG -> SF -> PF -> C) に並べる
        picked.sort((a, b) => {
            const pa = POS_RANK[a.pos] != null ? POS_RANK[a.pos] : 2;
            const pb = POS_RANK[b.pos] != null ? POS_RANK[b.pos] : 2;
            if (pa !== pb) return pa - pb;
            return Number(a.height || 170) - Number(b.height || 170);
        });

        return picked.slice(0, 5).map(p => {
            let metricText = '';
            if (mode === 'pts') {
                metricText = `${Number(p.pts || 0).toFixed(1)}点`;
            } else if (mode === 'def') {
                metricText = `守備 ${Number(p.def_pressure || 0).toFixed(1)}`;
            } else if (mode === 'wia') {
                metricText = p.wia != null ? `WIA ${Number(p.wia).toFixed(1)}` : 'WIA -';
            } else {
                metricText = `${Number(p.min || 0).toFixed(1)}分`;
            }
            return Object.assign({}, p, {
                surname: p.surname || String(p.name || '').split(/[\s\u3000]+/)[0],
                metricText
            });
        });
    }

    function renderLineupSection() {
        const host = document.getElementById('tp-lineup-host');
        if (!host || !CURRENT_STATE.team) return;

        const team = CURRENT_STATE.team;
        const mode = CURRENT_STATE.lineupMode || 'starter';
        const players = selectLineupPlayers(team, mode);

        const tabsHtml = LINEUP_MODES.map(m => `
            <button type="button" class="tp-lineup-tab${mode === m.key ? ' is-active' : ''}" data-tp-lineup="${m.key}">
                ${esc(m.label)}
            </button>
        `).join('');

        const chipsHtml = players.map((p, idx) => {
            const slot = COURT_SLOTS[idx] || COURT_SLOTS[0];
            return `
                <button type="button" class="tp-court-chip" data-tp-player="${esc(p.name)}"
                    style="left:${slot.left};top:${slot.top};"
                    title="#${esc(p.num)} ${esc(p.name)} (${esc(p.metricText)}) の選手詳細を見る">
                    <span class="tp-chip-circle">
                        <span class="tp-chip-num">#${esc(p.num || '-')}</span>
                        <span class="tp-chip-pos">${esc(p.pos)}</span>
                    </span>
                    <span class="tp-chip-name">${esc(p.surname || p.name)}</span>
                    <span class="tp-chip-metric">${esc(p.metricText)}</span>
                </button>
            `;
        }).join('');

        const noteMap = {
            starter: team.latest_game_date
                ? `直近試合 (${esc(team.latest_game_date)}) スターティング5 · チップクリックで選手詳細へ`
                : '直近試合スターティング5 · チップクリックで選手詳細へ',
            pts: '平均得点 上位5名 · チップクリックで選手詳細へ',
            def: '守備的圧力（STL/BLK/DRB等）上位5名 · チップクリックで選手詳細へ',
            wia: 'WIA+ 上位5名 · チップクリックで選手詳細へ'
        };

        host.innerHTML = `
            <div class="tp-lineup-tabs" role="tablist" aria-label="コート上の5人 指標切替">
                ${tabsHtml}
            </div>
            <div class="tp-court-container">
                <svg class="tp-court-svg" viewBox="0 0 400 310" aria-hidden="true">
                    <rect x="14" y="12" width="372" height="286" class="tp-court-line" />
                    <rect x="140" y="12" width="120" height="122" class="tp-court-paint" />
                    <circle cx="200" cy="134" r="44" class="tp-court-line" />
                    <path d="M 42 12 L 42 82 A 164 164 0 0 0 358 82 L 358 12" class="tp-court-line" />
                    <line x1="176" y1="26" x2="224" y2="26" class="tp-court-line" />
                    <circle cx="200" cy="36" r="8" class="tp-court-line" />
                    <path d="M 156 298 A 44 44 0 0 1 244 298" class="tp-court-line" />
                </svg>
                ${chipsHtml}
            </div>
            <div class="tp-card-sub" style="margin-top:8px;text-align:center;">
                ${noteMap[mode] || ''}
            </div>
        `;

        host.querySelectorAll('[data-tp-lineup]').forEach(btn => {
            btn.addEventListener('click', () => {
                CURRENT_STATE.lineupMode = btn.getAttribute('data-tp-lineup') || 'starter';
                renderLineupSection();
            });
        });

        host.querySelectorAll('[data-tp-player]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                navigateToPlayer(btn.getAttribute('data-tp-player'));
            });
        });
    }

    function buildTeamLeadersHtml(team) {
        const roster = Array.isArray(team && team.roster) ? team.roster : [];
        const list = roster.filter(r => Number(r.gp || 0) > 0);
        const teamGames = Math.max(Number((team && team.games) || 0), 1);

        const getPctTop3 = (pctKey, madeKey, attKey, perGameRate) => {
            const minMade = Math.ceil(teamGames * perGameRate);
            const sortFn = (a, b) => {
                const diff = Number(b[pctKey] || 0) - Number(a[pctKey] || 0);
                if (diff !== 0) return diff;
                return Number(b[madeKey] || 0) - Number(a[madeKey] || 0);
            };
            const qual = list.filter(p => Number(p[attKey] || 0) > 0 && Number(p[madeKey] || 0) >= minMade).sort(sortFn);
            if (qual.length >= 3) return qual.slice(0, 3);
            const qualSet = new Set(qual);
            let fallback = [];
            for (const factor of [0.5, 0.25, 0]) {
                const th = factor > 0 ? Math.ceil(minMade * factor) : 0;
                const cand = list.filter(p => !qualSet.has(p) && Number(p[attKey] || 0) > 0 && Number(p[madeKey] || 0) >= th);
                if (qual.length + cand.length >= 3 || factor === 0) {
                    fallback = cand.sort(sortFn).map(p => ({ ...p, _tpNonQual: true }));
                    break;
                }
            }
            return [...qual, ...fallback].slice(0, 3);
        };

        const wiaSort = (a, b) => Number(b.wia || -999) - Number(a.wia || -999);
        const wiaQual = list.filter(p => p.wia_qualified && p.wia != null).sort(wiaSort);
        const wiaQualSet = new Set(wiaQual);
        const wiaFallback = wiaQual.length >= 3
            ? []
            : list.filter(p => p.wia != null && !wiaQualSet.has(p)).sort(wiaSort).map(p => ({ ...p, _tpNonQual: true }));
        const wiaTop3 = [...wiaQual, ...wiaFallback].slice(0, 3);

        const categories = [
            { label: 'WIA+', unit: 'WIA+', list: wiaTop3, fmt: p => `${Number(p.wia || 0).toFixed(1)}${p._tpNonQual ? '*' : ''}` },
            { label: '得点', unit: 'PPG', list: [...list].sort((a, b) => Number(b.pts || 0) - Number(a.pts || 0)).slice(0, 3), fmt: p => Number(p.pts || 0).toFixed(1) },
            { label: 'リバウンド', unit: 'RPG', list: [...list].sort((a, b) => Number(b.reb || 0) - Number(a.reb || 0)).slice(0, 3), fmt: p => Number(p.reb || 0).toFixed(1) },
            { label: 'アシスト', unit: 'APG', list: [...list].sort((a, b) => Number(b.ast || 0) - Number(a.ast || 0)).slice(0, 3), fmt: p => Number(p.ast || 0).toFixed(1) },
            { label: 'スティール', unit: 'SPG', list: [...list].sort((a, b) => Number(b.stl || 0) - Number(a.stl || 0)).slice(0, 3), fmt: p => Number(p.stl || 0).toFixed(1) },
            { label: 'ブロック', unit: 'BPG', list: [...list].sort((a, b) => Number(b.blk || 0) - Number(a.blk || 0)).slice(0, 3), fmt: p => Number(p.blk || 0).toFixed(1) },
            { label: '3P成功数', unit: '3PM', list: [...list].sort((a, b) => Number(b.fg3m || 0) - Number(a.fg3m || 0)).slice(0, 3), fmt: p => Number(p.fg3m || 0).toFixed(1) },
            { label: 'FG成功率', unit: 'FG%', list: getPctTop3('fg_pct', 'fgm_total', 'fga_total', 4.0), fmt: p => `${Number(p.fg_pct || 0).toFixed(1)}%${p._tpNonQual ? '*' : ''}` },
            { label: '3P成功率', unit: '3P%', list: getPctTop3('fg3_pct', 'fg3m_total', 'fg3a_total', 1.0), fmt: p => `${Number(p.fg3_pct || 0).toFixed(1)}%${p._tpNonQual ? '*' : ''}` },
            { label: 'FT成功率', unit: 'FT%', list: getPctTop3('ft_pct', 'ftm_total', 'fta_total', 1.5), fmt: p => `${Number(p.ft_pct || 0).toFixed(1)}%${p._tpNonQual ? '*' : ''}` }
        ];

        const cardsHtml = categories.map(cat => {
            const rowsHtml = cat.list.length > 0
                ? cat.list.map((p, idx) => {
                    const val = cat.fmt(p);
                    const dispName = p.surname || p.name;
                    return `
                        <button type="button" class="tp-leader-row${idx === 0 ? ' is-first' : ''}" data-tp-player="${esc(p.name)}"
                            title="#${esc(p.num)} ${esc(p.name)} (${esc(val)}) の選手詳細を見る">
                            <span class="tp-leader-rank">${idx + 1}</span>
                            <span class="tp-leader-num">#${esc(p.num || '-')}</span>
                            <span class="tp-leader-name">${esc(dispName)}</span>
                            <span class="tp-leader-val">${esc(val)}</span>
                        </button>
                    `;
                }).join('')
                : '<div style="font-size:11px;color:var(--text-muted);padding:4px;">データなし</div>';

            return `
                <div class="tp-leader-card">
                    <div class="tp-leader-head">
                        <span class="tp-leader-cat">${esc(cat.label)}</span>
                        <span class="tp-leader-unit">${esc(cat.unit)}</span>
                    </div>
                    <div class="tp-leader-list">${rowsHtml}</div>
                </div>
            `;
        }).join('');

        const rosterMap = new Map(roster.map(r => [r.name, r]));
        const bundle = (typeof APP_STATE !== 'undefined' && APP_STATE && APP_STATE.bundle) || window.W_LEAGUE_BUNDLE || null;
        const divKey = (team && team.division) ? team.division : '';
        const rawClutchList = bundle
            ? (divKey && bundle[divKey]?.clutch_players
                ? bundle[divKey].clutch_players
                : [...(bundle.premier?.clutch_players || []), ...(bundle.future?.clutch_players || [])])
            : [];
        const clutchTop3 = rawClutchList
            .filter(cp => cp['チーム名'] === (team && team.team_name) && (Number(cp['総得点'] || 0) > 0 || Number(cp['クラッチ秒'] || 0) >= 60))
            .sort((a, b) => {
                const ptsDiff = Number(b['総得点'] || 0) - Number(a['総得点'] || 0);
                if (ptsDiff !== 0) return ptsDiff;
                const pmDiff = Number(b['plus_minus'] || 0) - Number(a['plus_minus'] || 0);
                if (pmDiff !== 0) return pmDiff;
                return Number(b['クラッチ秒'] || 0) - Number(a['クラッチ秒'] || 0);
            })
            .slice(0, 3);

        const clutchRowsHtml = clutchTop3.length > 0
            ? clutchTop3.map((cp, idx) => {
                const rInfo = rosterMap.get(cp['選手名']);
                const dispName = (rInfo && rInfo.surname) || String(cp['選手名'] || '').split(/[\s\u3000]+/)[0] || cp['選手名'];
                const num = (rInfo && rInfo.num) || cp['背番号'] || '-';
                const pts = Number(cp['総得点'] || 0);
                return `
                    <button type="button" class="tp-leader-row${idx === 0 ? ' is-first' : ''}" data-tp-player="${esc(cp['選手名'])}"
                        title="#${esc(num)} ${esc(cp['選手名'])} (${pts}点 / ${esc(cp['クラッチ時間'] || '0:00')}) の選手詳細を見る">
                        <span class="tp-leader-rank">${idx + 1}</span>
                        <span class="tp-leader-num">#${esc(num)}</span>
                        <span class="tp-leader-name">${esc(dispName)}</span>
                        <span class="tp-leader-val">${pts}点</span>
                    </button>
                `;
            }).join('')
            : '<div style="font-size:11px;color:var(--text-muted);padding:4px;">データなし</div>';

        const clutchCardHtml = `
            <div class="tp-leader-card">
                <div class="tp-leader-head">
                    <span class="tp-leader-cat">クラッチタイム</span>
                    <span class="tp-leader-unit">CLUTCH PTS</span>
                </div>
                <div class="tp-leader-list">${clutchRowsHtml}</div>
            </div>
        `;

        const hotlines = Array.isArray(team && team.hotlines) ? team.hotlines.slice(0, 3) : [];
        const hotlineRowsHtml = hotlines.length > 0
            ? hotlines.map((h, idx) => `
                <div class="tp-leader-hotline-row${idx === 0 ? ' is-first' : ''}">
                    <span class="tp-leader-rank">${idx + 1}</span>
                    <span class="tp-leader-pair">
                        <button type="button" class="tp-leader-pair-btn" data-tp-player="${esc(h.passer)}" title="#${esc(h.passer_num)} ${esc(h.passer)} の選手詳細を見る">${esc(h.passer_short || h.passer)}</button>
                        <span class="tp-leader-pair-arrow" aria-hidden="true">→</span>
                        <button type="button" class="tp-leader-pair-btn" data-tp-player="${esc(h.scorer)}" title="#${esc(h.scorer_num)} ${esc(h.scorer)} の選手詳細を見る">${esc(h.scorer_short || h.scorer)}</button>
                    </span>
                    <span class="tp-leader-val">${esc(h.pts)}点</span>
                </div>
            `).join('')
            : '<div style="font-size:11px;color:var(--text-muted);padding:4px;">データなし</div>';

        const hotlineCardHtml = `
            <div class="tp-leader-card">
                <div class="tp-leader-head">
                    <span class="tp-leader-cat">ホットライン</span>
                    <span class="tp-leader-unit">AST→PTS</span>
                </div>
                <div class="tp-leader-list">${hotlineRowsHtml}</div>
            </div>
        `;

        return `<div class="tp-leaders-grid">${cardsHtml}${clutchCardHtml}${hotlineCardHtml}</div><p class="tp-leaders-note">※ * は規定試合数・試投数未満の参考記録（補充枠）</p>`;
    }

    function getEarlyEntryRosterItemsForTeam(teamName, existingRoster) {
        const list = (global.APP_STATE && Array.isArray(global.APP_STATE.earlyEntryPlayers))
            ? global.APP_STATE.earlyEntryPlayers
            : [];
        if (!list.length || !teamName) return [];
        const targetTeamKey = normalizeKey(teamName);
        const existingNames = new Set((existingRoster || []).map(r => normalizeKey(r && r.name)));
        const items = [];
        list.forEach(ee => {
            if (!ee || normalizeKey(ee.team_name || ee['チーム名']) !== targetTeamKey) return;
            const pName = String(ee['選手名'] || ee.name_ja || '').trim();
            if (!pName || existingNames.has(normalizeKey(pName))) return;
            const rawNum = ee['背番号'];
            const cleanNum = (rawNum !== null && rawNum !== undefined && String(rawNum).trim() !== '' && String(rawNum).trim() !== '-' && String(rawNum).trim().toLowerCase() !== 'null')
                ? String(rawNum).trim()
                : '';
            items.push({
                num: cleanNum,
                name: pName,
                pos: ee.pos || ee['ポジション'] || '-',
                height: ee.height_cm != null ? ee.height_cm : null,
                wia: null,
                pts: null,
                fg3_pct: null,
                min: null,
                is_starter: false,
                is_early_entry: true
            });
        });
        return items;
    }

    function renderRosterSection() {
        const host = document.getElementById('tp-roster-host');
        if (!host || !CURRENT_STATE.team) return;

        const baseRoster = CURRENT_STATE.team.roster || [];
        const eeRoster = getEarlyEntryRosterItemsForTeam(CURRENT_STATE.team.team_name, baseRoster);
        const roster = [...baseRoster, ...eeRoster];
        const posFilter = CURRENT_STATE.posFilter;
        const sortKey = CURRENT_STATE.sortKey;
        const asc = CURRENT_STATE.sortAsc;

        const filtered = posFilter === 'ALL'
            ? [...roster]
            : roster.filter(r => r.pos === posFilter);

        filtered.sort((a, b) => {
            if (sortKey === 'num') {
                const na = /^\d+$/.test(a.num) ? Number(a.num) : 999;
                const nb = /^\d+$/.test(b.num) ? Number(b.num) : 999;
                return asc ? na - nb : nb - na;
            }
            if (sortKey === 'pos' || sortKey === 'name') {
                return asc
                    ? String(a[sortKey] || '').localeCompare(String(b[sortKey] || ''), 'ja')
                    : String(b[sortKey] || '').localeCompare(String(a[sortKey] || ''), 'ja');
            }
            const aNull = a[sortKey] == null;
            const bNull = b[sortKey] == null;
            if (aNull !== bNull) return aNull ? 1 : -1;
            if (aNull && bNull) {
                const na = /^\d+$/.test(a.num) ? Number(a.num) : 999;
                const nb = /^\d+$/.test(b.num) ? Number(b.num) : 999;
                return na - nb;
            }
            const va = Number(a[sortKey]);
            const vb = Number(b[sortKey]);
            return asc ? va - vb : vb - va;
        });

        const posButtons = ['ALL', 'PG', 'SG', 'SF', 'PF', 'C'].map(p =>
            `<button type="button" class="tp-pos-filter-btn${posFilter === p ? ' is-active' : ''}" data-tp-pos="${p}">${p === 'ALL' ? '全員' : p}</button>`
        ).join('');

        const cols = [
            { key: 'num', label: '#' },
            { key: 'name', label: '選手名' },
            { key: 'pos', label: 'POS' },
            { key: 'height', label: '身長' },
            { key: 'wia', label: 'WIA+' },
            { key: 'pts', label: '得点' },
            { key: 'fg3_pct', label: '3P%' },
            { key: 'min', label: '出場分' }
        ];

        const theadHtml = cols.map(c => {
            const isSorted = sortKey === c.key;
            const arrow = isSorted ? (asc ? ' ▲' : ' ▼') : '';
            return `<th data-tp-sort="${c.key}" class="${isSorted ? 'is-sorted' : ''}">${c.label}${arrow}</th>`;
        }).join('');

        const tbodyHtml = filtered.length > 0
            ? filtered.map(r => `
                <tr${r.is_early_entry ? ' class="tp-roster-row-ee"' : ''}>
                    <td>${esc(r.num || '-')}</td>
                    <td>
                        ${r.is_starter ? '<span class="tp-starter-dot" title="直近スターター"></span>' : ''}
                        <button type="button" class="tp-roster-player-btn" data-tp-player="${esc(r.name)}">${esc(r.name)}</button>${r.is_early_entry ? '<span class="ee-pill is-compact notranslate" translate="no" title="2026-27 アーリーエントリー">EE</span>' : ''}
                    </td>
                    <td>${esc(r.pos || '-')}</td>
                    <td>${r.height != null ? `${esc(r.height)}cm` : '-'}</td>
                    <td><strong>${r.wia != null ? Number(r.wia).toFixed(1) : '-'}</strong></td>
                    <td>${r.pts != null ? Number(r.pts).toFixed(1) : '-'}</td>
                    <td>${r.fg3_pct != null ? `${Number(r.fg3_pct).toFixed(1)}%` : '-'}</td>
                    <td>${r.min != null ? Number(r.min).toFixed(1) : '-'}</td>
                </tr>
            `).join('')
            : `<tr><td colspan="8" style="text-align:center;padding:14px;">該当ポジションの選手がいません</td></tr>`;

        host.innerHTML = `
            <div class="tp-roster-controls">
                <div class="tp-pos-filters">${posButtons}</div>
                <span class="tp-card-sub">● 直近スターター / 列クリックでソート</span>
            </div>
            <div class="tp-roster-table-wrap">
                <table class="tp-roster-table">
                    <thead><tr>${theadHtml}</tr></thead>
                    <tbody>${tbodyHtml}</tbody>
                </table>
            </div>
        `;

        host.querySelectorAll('[data-tp-pos]').forEach(btn => {
            btn.addEventListener('click', () => {
                CURRENT_STATE.posFilter = btn.getAttribute('data-tp-pos') || 'ALL';
                renderRosterSection();
            });
        });

        host.querySelectorAll('[data-tp-sort]').forEach(th => {
            th.addEventListener('click', () => {
                const k = th.getAttribute('data-tp-sort');
                if (CURRENT_STATE.sortKey === k) {
                    CURRENT_STATE.sortAsc = !CURRENT_STATE.sortAsc;
                } else {
                    CURRENT_STATE.sortKey = k;
                    CURRENT_STATE.sortAsc = (k === 'num' || k === 'pos' || k === 'name');
                }
                renderRosterSection();
            });
        });

        host.querySelectorAll('[data-tp-player]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                navigateToPlayer(btn.getAttribute('data-tp-player'));
            });
        });
    }

    function applyTeamColorVars(dialog, teamColor) {
        if (!dialog) return;
        const onColor = getContrastTextColor(teamColor);
        const inkColor = lightenHex(teamColor, 0.42);
        dialog.style.setProperty('--active-team-color', teamColor);
        dialog.style.setProperty('--active-team-on-color', onColor);
        dialog.style.setProperty('--active-team-ink', inkColor);
    }

    function renderModalContent(team, leagueAvg, divKey) {
        const dialog = document.getElementById('tp-modal-dialog');
        const headerMain = document.getElementById('tp-header-main');
        const body = document.getElementById('tp-modal-body');
        if (!dialog || !headerMain || !body) return;

        const teamColor = getTeamColor(team.team_name);
        applyTeamColorVars(dialog, teamColor);

        const divLabel = divKey === 'future' ? 'W LEAGUE FUTURE' : 'W LEAGUE PREMIER';
        const snsHtml = (global.WLeagueTeamSns && typeof global.WLeagueTeamSns.renderTeamSnsLinksHtml === 'function')
            ? global.WLeagueTeamSns.renderTeamSnsLinksHtml(team.team_name, { compact: true })
            : '';

        headerMain.innerHTML = `
            <div class="tp-header-kicker">
                <span class="tp-div-badge">${esc(divLabel)}</span>
                <span>チーム情報＆選手名鑑</span>
            </div>
            <div class="tp-title-row">
                <h2 class="tp-team-name" id="tp-modal-team-name">${esc(normalizeTeamDisplay(team.team_name))}</h2>
                <button type="button" class="tp-copy-url-btn" id="tp-copy-url-btn" title="このチームのURLをコピー">
                    <svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                    <span>URLをコピー</span>
                </button>
                <span class="tp-record-pill">
                    <span class="tp-record-rank">${esc(team.rank)}位</span>
                    <span>${esc(team.wins)}勝${esc(team.losses)}敗 (${esc(team.win_pct.toFixed(1))}%)</span>
                </span>
            </div>
            <div class="tp-sns-wrap" id="tp-sns-wrap">${snsHtml}</div>
        `;

        const copyBtn = document.getElementById('tp-copy-url-btn');
        if (copyBtn) {
            copyBtn.addEventListener('click', () => {
                const url = buildTeamShareUrl(team.team_name, divKey);
                const labelEl = copyBtn.querySelector('span');
                copyTextToClipboard(url).then(() => {
                    copyBtn.classList.add('is-copied');
                    if (labelEl) labelEl.textContent = 'コピーしました';
                    setTimeout(() => {
                        copyBtn.classList.remove('is-copied');
                        if (labelEl) labelEl.textContent = 'URLをコピー';
                    }, 2000);
                }).catch(() => {
                    window.prompt('こちらのURLをコピーしてください:', url);
                });
            });
        }

        // teams.json 未ロード時の遅延反映（SNSリンク＋color再適用）
        if (global.WLeagueTeamSns && typeof global.WLeagueTeamSns.loadTeamsMaster === 'function') {
            global.WLeagueTeamSns.loadTeamsMaster().then(() => {
                const refreshedColor = getTeamColor(team.team_name);
                if (refreshedColor !== teamColor) {
                    applyTeamColorVars(dialog, refreshedColor);
                }
                const wrap = document.getElementById('tp-sns-wrap');
                if (wrap && !wrap.innerHTML) {
                    wrap.innerHTML = global.WLeagueTeamSns.renderTeamSnsLinksHtml(team.team_name, { compact: true });
                }
            });
        }

        body.innerHTML = `
            <div class="tp-grid-2col">
                <section class="tp-card">
                    <div class="tp-card-head">
                        <h3 class="tp-card-title">チームDNA</h3>
                        <span class="tp-card-sub">リーグ平均=50 相対評価</span>
                    </div>
                    ${buildRadarSvgHtml(team.dna, teamColor)}
                </section>
                <section class="tp-card">
                    <div class="tp-card-head">
                        <h3 class="tp-card-title">コート上の5人（LINEUP ANALYTICS）</h3>
                    </div>
                    <div id="tp-lineup-host"></div>
                </section>
            </div>
            <section class="tp-card">
                <div class="tp-card-head">
                    <h3 class="tp-card-title">チーム内リーダーズ（Top3）</h3>
                    <span class="tp-card-sub">1試合平均・公式規定準拠 · 選手クリックで詳細へ</span>
                </div>
                ${buildTeamLeadersHtml(team)}
            </section>
            <section class="tp-card">
                <div class="tp-card-head">
                    <h3 class="tp-card-title">ロスター一覧</h3>
                </div>
                <div id="tp-roster-host"></div>
            </section>
        `;

        CURRENT_STATE = {
            team,
            leagueAvg,
            divKey,
            teamColor,
            lineupMode: 'starter',
            posFilter: 'ALL',
            sortKey: 'num',
            sortAsc: true
        };
        renderLineupSection();
        renderRosterSection();

        body.querySelectorAll('.tp-leader-row[data-tp-player], .tp-leader-pair-btn[data-tp-player]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                navigateToPlayer(btn.getAttribute('data-tp-player'));
            });
        });
    }

    async function openTeamProfileModal(teamName, divisionHint) {
        if (!teamName) return;
        const backdrop = ensureModalElement();
        const headerMain = document.getElementById('tp-header-main');
        const body = document.getElementById('tp-modal-body');

        backdrop.classList.add('is-open');
        document.body.style.overflow = 'hidden';

        if (headerMain) {
            headerMain.innerHTML = `<h2 class="tp-team-name" id="tp-modal-team-name">${esc(teamName)}</h2>`;
        }
        if (body) {
            body.innerHTML = `<div style="padding:24px;text-align:center;">チームデータを読み込んでいます...</div>`;
        }

        const data = await loadTeamStats();
        const found = findTeamEntry(data, teamName, divisionHint);
        if (!found) {
            if (body) {
                body.innerHTML = `<div style="padding:24px;text-align:center;">該当チームのデータが見つかりませんでした。</div>`;
            }
            return;
        }
        renderModalContent(found.team, found.leagueAvg, found.divKey);
    }

    function checkDeepLinkOnLoad() {
        try {
            const params = new URLSearchParams(global.location.search || '');
            let teamParam = params.get('team');
            let divParam = params.get('div') || undefined;
            if (!teamParam && global.location.hash && global.location.hash.includes('team=')) {
                const hp = new URLSearchParams(global.location.hash.replace(/^#/, ''));
                teamParam = hp.get('team');
                divParam = hp.get('div') || divParam;
            }
            if (teamParam) {
                openTeamProfileModal(teamParam, divParam);
            }
        } catch (_) { }
    }

    async function renderTeamDirectoryHub() {
        const host = document.getElementById('tp-hub-teams-directory') || document.getElementById('tp-hub-teams-pane');
        if (!host) return;

        if (!host.innerHTML) {
            host.innerHTML = '<div style="padding:24px;text-align:center;">チーム一覧を読み込んでいます...</div>';
        }

        const [statsData] = await Promise.all([
            loadTeamStats(),
            (global.WLeagueTeamSns && typeof global.WLeagueTeamSns.loadTeamsMaster === 'function')
                ? global.WLeagueTeamSns.loadTeamsMaster()
                : Promise.resolve({})
        ]);

        const divs = [
            { key: 'premier', title: 'Wリーグ プレミア', kicker: 'Premier Division', isFuture: false },
            { key: 'future', title: 'Wリーグ フューチャー', kicker: 'Future Division', isFuture: true }
        ];

        const getStarterBenchSummary = (teamName, divKey, fallbackGames) => {
            const divData = global.APP_STATE && global.APP_STATE.bundle ? global.APP_STATE.bundle[divKey] : null;
            if (!divData || !Array.isArray(divData.players)) {
                DIRECTORY_NEEDS_BUNDLE_SYNC = true;
                return null;
            }
            const tKey = normalizeKey(teamName);
            const tPlayers = divData.players.filter(p => p && normalizeKey(p['チーム名']) === tKey);
            if (tPlayers.length === 0) return null;

            let starterPts = 0;
            let benchPts = 0;
            tPlayers.forEach(p => {
                (p['試合ログ'] || []).forEach(g => {
                    if (!g || !g['出場フラグ']) return;
                    const pts = Number(g['ポイント'] || 0);
                    if (g['先発']) starterPts += pts;
                    else benchPts += pts;
                });
            });
            const totPts = starterPts + benchPts;
            if (totPts <= 0) return null;

            const teamObj = Array.isArray(divData.teams)
                ? divData.teams.find(tm => tm && normalizeKey(tm['チーム名']) === tKey)
                : null;
            const gamesCount = Math.max(Number(teamObj?.['試合数'] || fallbackGames || 1), 1);
            return {
                starterPpg: starterPts / gamesCount,
                benchPpg: benchPts / gamesCount,
                benchShare: (benchPts / totPts) * 100
            };
        };

        const formatTeamCardName = (teamName) => {
            const raw = normalizeTeamDisplay(teamName);
            if (!raw) return '';
            // 英字のみのチーム名（例: SMBC TOKYO SOLUA）は単語間のスペースを維持する
            if (/^[A-Za-z0-9\s\-_.]+$/.test(raw)) {
                return raw.replace(/\s+/g, ' ');
            }
            return raw.replace(/[\s\u3000]+/g, '');
        };

        const renderTeamTileHtml = (t, divKey, offRankMap, defRankMap, benchMap, starterRankMap, benchRankMap) => {
            const color = getTeamColor(t.team_name);
            const onColor = getContrastTextColor(color);
            const fullName = formatTeamCardName(t.team_name);
            const rankNum = Number(t.rank || 99);
            let zonePillHtml = '';
            if (divKey === 'premier') {
                if (rankNum >= 1 && rankNum <= 4) {
                    zonePillHtml = '<span class="tp-zone-pill is-po">PO圏</span>';
                } else if (rankNum >= 7) {
                    zonePillHtml = '<span class="tp-zone-pill is-rel">降格圏</span>';
                }
            } else if (divKey === 'future') {
                if (rankNum >= 1 && rankNum <= 2) {
                    zonePillHtml = '<span class="tp-zone-pill is-promo">昇格圏</span>';
                }
            }

            const formList = Array.isArray(t.recent_form) ? t.recent_form : [];
            const formHtml = formList.map((res, fi) => {
                const isW = res === 'W';
                const isLatest = fi === formList.length - 1;
                return `<span class="tp-form-badge ${isW ? 'is-w' : 'is-l'}${isLatest ? ' is-latest' : ''}" title="${isW ? '勝' : '敗'}${isLatest ? '（最新）' : ''}">${isW ? 'W' : 'L'}</span>`;
            }).join('');
            const offRawNum = (t.dna && t.dna.offense && Number.isFinite(Number(t.dna.offense.raw))) ? Number(t.dna.offense.raw) : null;
            const defRawNum = (t.dna && t.dna.defense && Number.isFinite(Number(t.dna.defense.raw))) ? Number(t.dna.defense.raw) : null;
            const offRaw = offRawNum !== null ? offRawNum.toFixed(1) : '-';
            const defRaw = defRawNum !== null ? defRawNum.toFixed(1) : '-';
            const diffVal = Number.isFinite(Number(t.diff))
                ? Number(t.diff)
                : ((offRawNum !== null && defRawNum !== null) ? (offRawNum - defRawNum) : 0);
            const diffTxt = `${diffVal >= 0 ? '+' : ''}${diffVal.toFixed(1)}`;
            const diffCls = diffVal >= 0 ? 'is-plus' : 'is-minus';
            const offRank = offRankMap ? offRankMap.get(t.team_name) : null;
            const defRank = defRankMap ? defRankMap.get(t.team_name) : null;

            const logoHtml = (typeof global.getTeamLogoHtml === 'function')
                ? global.getTeamLogoHtml(t.team_name, 'team-logo-profile')
                : '';

            const buildSplitDonutHtml = (primaryVal, secondaryVal, primaryCls, secondaryCls, centerLabel, centerVal, centerValCls) => {
                const r = 28.5;
                const circ = 2 * Math.PI * r;
                const gap = 3.5;
                const usable = circ - gap * 2;
                const pVal = Number.isFinite(primaryVal) ? Math.max(0, primaryVal) : 0;
                const sVal = Number.isFinite(secondaryVal) ? Math.max(0, secondaryVal) : 0;
                const total = pVal + sVal;
                const pRatio = total > 0 ? (pVal / total) : 0.5;
                const sRatio = total > 0 ? (sVal / total) : 0.5;
                const pLen = Math.max(0, usable * pRatio);
                const sLen = Math.max(0, usable * sRatio);

                return `
                    <div class="tp-dir-balance-donut">
                        <svg viewBox="0 0 72 72" width="62" height="62" aria-hidden="true">
                            <circle class="${primaryCls}" cx="36" cy="36" r="${r}" fill="none" stroke-width="5.5"
                                stroke-linecap="butt"
                                stroke-dasharray="${pLen.toFixed(2)} ${(circ - pLen).toFixed(2)}"
                                transform="rotate(-90 36 36)" />
                            <circle class="${secondaryCls}" cx="36" cy="36" r="${r}" fill="none" stroke-width="5.5"
                                stroke-linecap="butt"
                                stroke-dasharray="${sLen.toFixed(2)} ${(circ - sLen).toFixed(2)}"
                                stroke-dashoffset="${(-(pLen + gap)).toFixed(2)}"
                                transform="rotate(-90 36 36)" />
                        </svg>
                        <div class="tp-dir-bal-center">
                            <span class="tp-dir-bal-lbl">${esc(centerLabel)}</span>
                            <span class="tp-dir-bal-val${centerValCls ? ' ' + centerValCls : ''}">${esc(centerVal)}</span>
                        </div>
                    </div>
                `;
            };

            const buildLegendRowHtml = (cls, label, rawTxt, rankVal) => {
                const rankPill = rankVal ? `<span class="tp-dir-stat-rank">${esc(rankVal)}位</span>` : '';
                return `
                    <div class="tp-dir-stat-row ${cls}">
                        <span class="tp-dir-stat-dot" aria-hidden="true"></span>
                        <span class="tp-dir-stat-lbl">${esc(label)}</span>
                        <span class="tp-dir-stat-val">${esc(rawTxt)}</span>
                        ${rankPill}
                    </div>
                `;
            };

            const benchInfo = benchMap ? benchMap.get(t.team_name) : null;
            let benchBlockHtml = '';
            if (benchInfo) {
                const stRank = starterRankMap ? starterRankMap.get(t.team_name) : null;
                const bnRank = benchRankMap ? benchRankMap.get(t.team_name) : null;
                benchBlockHtml = `
                    <div class="tp-dir-balance-wrap tp-dir-bench-wrap">
                        ${buildSplitDonutHtml(benchInfo.starterPpg, benchInfo.benchPpg, 'tp-dir-bal-starter', 'tp-dir-bal-bench', 'ベンチ比', `${benchInfo.benchShare.toFixed(1)}%`, '')}
                        <div class="tp-dir-stat-legend">
                            ${buildLegendRowHtml('is-starter', 'スターター', benchInfo.starterPpg.toFixed(1), stRank)}
                            ${buildLegendRowHtml('is-bench', 'ベンチ', benchInfo.benchPpg.toFixed(1), bnRank)}
                        </div>
                    </div>
                `;
            }

            return `
                <button type="button" class="tp-dir-tile" data-tp-team="${esc(t.team_name)}" data-tp-div="${esc(divKey)}"
                    style="--tile-team-color:${esc(color)};--tile-on-color:${esc(onColor)};"
                    title="${esc(normalizeTeamDisplay(t.team_name))} のチーム情報＆選手名鑑を開く">
                    <div class="tp-dir-card-body">
                        <div class="tp-dir-top-row">
                            <div class="tp-dir-rank-wl">
                                <span class="tp-dir-rank-num">${esc(t.rank)}位</span>
                                <span class="tp-dir-rank-sep" aria-hidden="true">|</span>
                                <span class="tp-dir-wl-text">${esc(t.wins)}-${esc(t.losses)}</span>
                                ${zonePillHtml}
                            </div>
                            <div class="tp-form-dots" aria-label="直近5試合成績">${formHtml}</div>
                        </div>
                        <div class="tp-dir-name-row">
                            ${logoHtml}
                            <div class="tp-dir-name">${esc(fullName)}</div>
                        </div>
                        <div class="tp-dir-charts-row${benchBlockHtml ? '' : ' is-single'}">
                            <div class="tp-dir-balance-wrap">
                                ${buildSplitDonutHtml(offRawNum, defRawNum, 'tp-dir-bal-off', 'tp-dir-bal-def', '得失点差', diffTxt, diffCls)}
                                <div class="tp-dir-stat-legend">
                                    ${buildLegendRowHtml('is-off', '平均得点', offRaw, offRank)}
                                    ${buildLegendRowHtml('is-def', '平均失点', defRaw, defRank)}
                                </div>
                            </div>
                            ${benchBlockHtml}
                        </div>
                        <div class="tp-dir-foot-row">
                            <span class="tp-dir-link">チーム情報を見る<span class="tp-dir-link-arrow" aria-hidden="true">→</span></span>
                        </div>
                    </div>
                </button>
            `;
        };

        const buildStatRankMap = (list, getVal, desc) => {
            const valid = list.filter(item => Number.isFinite(getVal(item)));
            valid.sort((a, b) => {
                const va = getVal(a);
                const vb = getVal(b);
                return desc ? (vb - va) : (va - vb);
            });
            const map = new Map();
            let prev = null;
            let curRank = 0;
            valid.forEach((item, idx) => {
                const v = getVal(item);
                if (prev === null || v !== prev) {
                    curRank = idx + 1;
                    prev = v;
                }
                map.set(item.team_name, curRank);
            });
            return map;
        };

        const activeDiv = (global.APP_STATE && global.APP_STATE.league === 'future') ? 'future' : 'premier';
        DIRECTORY_NEEDS_BUNDLE_SYNC = false;
        const sectionsHtml = divs.map(d => {
            const divObj = statsData && statsData.divisions ? statsData.divisions[d.key] : null;
            const teamsMap = divObj && divObj.teams ? divObj.teams : {};
            const teamsList = Object.values(teamsMap).sort((a, b) => Number(a.rank || 99) - Number(b.rank || 99));
            if (teamsList.length === 0) return '';

            const offRankMap = buildStatRankMap(teamsList, item => Number(item.dna?.offense?.raw), true);
            const defRankMap = buildStatRankMap(teamsList, item => Number(item.dna?.defense?.raw), false);

            const benchMap = new Map();
            teamsList.forEach(item => {
                const bs = getStarterBenchSummary(item.team_name, d.key, item.games);
                if (bs) benchMap.set(item.team_name, bs);
            });
            const starterRankMap = buildStatRankMap(teamsList, item => {
                const bs = benchMap.get(item.team_name);
                return bs ? Number(bs.starterPpg.toFixed(1)) : NaN;
            }, true);
            const benchRankMap = buildStatRankMap(teamsList, item => {
                const bs = benchMap.get(item.team_name);
                return bs ? Number(bs.benchPpg.toFixed(1)) : NaN;
            }, true);

            const zoneDefs = d.key === 'premier'
                ? [
                    { cls: 'is-po', title: 'プレーオフ圏内（1〜4位）', match: r => r >= 1 && r <= 4 },
                    { cls: 'is-stay', title: '残留ゾーン（5〜6位）', match: r => r >= 5 && r <= 6 },
                    { cls: 'is-rel', title: '降格圏内（7〜8位）', match: r => r >= 7 }
                ]
                : [
                    { cls: 'is-promo', title: '昇格圏内（1〜2位）', match: r => r >= 1 && r <= 2 },
                    { cls: 'is-other', title: 'その他（3位〜）', match: r => r >= 3 }
                ];

            const zonesHtml = zoneDefs.map(z => {
                const zTeams = teamsList.filter(t => z.match(Number(t.rank || 99)));
                if (zTeams.length === 0) return '';
                const tilesHtml = zTeams.map(t => renderTeamTileHtml(t, d.key, offRankMap, defRankMap, benchMap, starterRankMap, benchRankMap)).join('');
                return `
                    <div class="tp-zone-block ${z.cls}">
                        <div class="tp-zone-head">
                            <h3 class="tp-zone-title">${esc(z.title)}</h3>
                            <span class="tp-zone-line" aria-hidden="true"></span>
                        </div>
                        <div class="tp-dir-grid">${tilesHtml}</div>
                    </div>
                `;
            }).join('');

            return `
                <section class="card-section tp-dir-div-block${d.isFuture ? ' is-future' : ''}" data-tp-dir-div="${d.key}"${d.key !== activeDiv ? ' hidden' : ''}>
                    <div class="section-header tp-dir-div-head">
                        <div>
                            <span class="french-kicker">${esc(d.kicker)}</span>
                            <h2 class="section-title tp-dir-div-title">${esc(d.title)}</h2>
                        </div>
                        <span class="tp-dir-div-count">${teamsList.length}チーム</span>
                    </div>
                    ${zonesHtml}
                </section>
            `;
        }).join('');

        host.innerHTML = sectionsHtml || '<div style="padding:24px;text-align:center;">チームデータが見つかりませんでした。</div>';
    }

    function syncTeamDirectoryDivision(leagueKey) {
        if (DIRECTORY_NEEDS_BUNDLE_SYNC && global.APP_STATE && global.APP_STATE.bundle) {
            renderTeamDirectoryHub();
            return;
        }
        const activeDiv = leagueKey === 'future' ? 'future' : 'premier';
        const host = document.getElementById('tp-hub-teams-pane');
        if (!host) return;
        host.querySelectorAll('.tp-dir-div-block[data-tp-dir-div]').forEach(sec => {
            sec.hidden = (sec.getAttribute('data-tp-dir-div') !== activeDiv);
        });
    }

    function setTeamPlayerHubMode(mode) {
        const nextMode = mode === 'players' ? 'players' : 'teams';
        const teamsPane = document.getElementById('tp-hub-teams-pane');
        const playersPane = document.getElementById('tp-hub-players-pane');
        if (teamsPane) teamsPane.hidden = nextMode !== 'teams';
        if (playersPane) playersPane.hidden = nextMode !== 'players';

        document.querySelectorAll('.tp-hub-seg-btn[data-tp-hub]').forEach(btn => {
            const active = btn.getAttribute('data-tp-hub') === nextMode;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });

        if (nextMode === 'teams') {
            renderTeamDirectoryHub();
            if (typeof global.renderTeamPhysicalBenchTable === 'function') {
                global.renderTeamPhysicalBenchTable();
            }
        }
    }

    function initTeamPlayerHub() {
        document.querySelectorAll('.tp-hub-seg-btn[data-tp-hub]').forEach(btn => {
            if (btn.dataset.tpHubBound === '1') return;
            btn.dataset.tpHubBound = '1';
            btn.addEventListener('click', () => {
                setTeamPlayerHubMode(btn.getAttribute('data-tp-hub'));
            });
        });

        // URLに ?player= が含まれていない場合はデフォルトのチーム一覧を描画
        const params = new URLSearchParams(global.location.search || '');
        if (!params.get('player')) {
            renderTeamDirectoryHub();
        }
    }

    // グローバルクリックデリゲーション（[data-tp-team] を持つ要素からチーム紹介モーダルを開く）
    // キャプチャフェーズで先に捕捉し、親の試合カード（.mc-game-card）等の click 発火を防ぐ
    document.addEventListener('click', (e) => {
        const trigger = e.target && e.target.closest ? e.target.closest('[data-tp-team]') : null;
        if (!trigger) return;
        const teamName = trigger.getAttribute('data-tp-team');
        if (!teamName) return;
        e.preventDefault();
        e.stopPropagation();
        const divHint = trigger.getAttribute('data-tp-div') || undefined;
        openTeamProfileModal(teamName, divHint);
    }, true);

    function attachRadarLangObserver() {
        if (typeof MutationObserver === 'undefined' || !document.body) return;
        let lastLangEn = document.body.classList.contains('lang-en');
        const obs = new MutationObserver(() => {
            const nowEn = document.body.classList.contains('lang-en');
            if (nowEn === lastLangEn) return;
            lastLangEn = nowEn;
            const backdrop = document.getElementById('tp-modal-backdrop');
            if (!backdrop || !backdrop.classList.contains('is-open') || !CURRENT_STATE.team) return;
            const wrap = backdrop.querySelector('.tp-radar-wrap');
            if (wrap) {
                wrap.outerHTML = buildRadarSvgHtml(CURRENT_STATE.team.dna, CURRENT_STATE.teamColor);
            }
        });
        obs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }

    // ページ初期ロード時にプリフェッチ＋ハブ初期化＋ディープリンク確認
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            loadTeamStats();
            initTeamPlayerHub();
            checkDeepLinkOnLoad();
            attachRadarLangObserver();
        }, { once: true });
    } else {
        loadTeamStats();
        initTeamPlayerHub();
        checkDeepLinkOnLoad();
        attachRadarLangObserver();
    }

    function resetTeamStatsCache() {
        TEAM_STATS_CACHE = null;
        TEAM_STATS_PROMISE = null;
    }

    function refreshRosterIfOpen() {
        const backdrop = document.getElementById('tp-modal-backdrop');
        if (!backdrop || !backdrop.classList.contains('is-open') || !CURRENT_STATE.team) return;
        renderRosterSection();
        const host = document.getElementById('tp-roster-host');
        if (host && global.W_LEAGUE_EN_I18N && document.body && document.body.classList.contains('lang-en') && typeof global.W_LEAGUE_EN_I18N.applyToSubtree === 'function') {
            global.W_LEAGUE_EN_I18N.applyToSubtree(host);
        }
    }

    global.openTeamProfileModal = openTeamProfileModal;
    global.closeTeamProfileModal = closeTeamProfileModal;
    global.buildTeamShareUrl = buildTeamShareUrl;
    global.setTeamPlayerHubMode = setTeamPlayerHubMode;
    global.syncTeamDirectoryDivision = syncTeamDirectoryDivision;
    global.resetTeamStatsCache = resetTeamStatsCache;
    global.WLeagueTeamProfile = {
        open: openTeamProfileModal,
        close: closeTeamProfileModal,
        buildShareUrl: buildTeamShareUrl,
        setHubMode: setTeamPlayerHubMode,
        syncDirectoryDivision: syncTeamDirectoryDivision,
        loadTeamStats,
        resetCache: resetTeamStatsCache,
        refreshRosterIfOpen
    };
})(window);
