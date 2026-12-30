/**
 * W+ | HOME マッチセンター（横並び試合スコアボード）＆ 試合詳細モーダル (js/match-center.js)
 * - HOMEタブ最上部に日付切替タブ＋横並び試合カードを描画
 * - カードクリック時に data/w_game_details.json を遅延読み込み（Lazy Fetch）し、
 *   クォーター別得点（1Q〜4Q・OT・TOT）と試合単体チーム別主要6部門TOP3を表示
 */
(function initMatchCenter() {
    'use strict';

    const CATEGORIES = [
        { key: 'wia', label: 'WIA+', unit: 'WIA+', isFloat: true },
        { key: 'pts', label: '得点', unit: 'PTS', isFloat: false },
        { key: 'reb', label: 'リバウンド', unit: 'REB', isFloat: false },
        { key: 'ast', label: 'アシスト', unit: 'AST', isFloat: false },
        { key: 'stl', label: 'スティール', unit: 'STL', isFloat: false },
        { key: 'blk', label: 'ブロック', unit: 'BLK', isFloat: false }
    ];

    const MOBILE_INITIAL_COUNT = 4;
    const LIVE_DURATION_MS = 150 * 60 * 1000;      // ティップオフ〜2時間30分を「試合中」目安
    const PENDING_MAX_MS = 24 * 60 * 60 * 1000;    // 2時間30分超過〜24時間以内（結果未反映）を「結果集計中」
    const HALFTIME_RELOAD_INTERVAL_MS = 2 * 60 * 1000;

    let DETAILS_CACHE = null;
    let DETAILS_PROMISE = null;
    let DETAILS_CACHE_VERSION = '';
    let HALFTIME_MAP = new Map();
    let HALFTIME_PROMISE = null;
    let HALFTIME_LOADED_AT = 0;
    let HALFTIME_SIGNATURE = '';
    let EMPRESS_GAMES = [];
    let EMPRESS_BRACKET = [];
    let EMPRESS_PROMISE = null;
    let EMPRESS_DETAILS_CACHE = null;
    let EMPRESS_DETAILS_PROMISE = null;
    let EMPRESS_DETAILS_CACHE_VERSION = '';
    let ACTIVE_DATE = null;
    let USER_SELECTED_DATE = false;
    let ACTIVE_GAME = null;
    let RETURN_TO_GAME = null;
    let RETURN_TO_MATRIX = false;
    let ACTIVE_CAT = 'wia';
    let DATE_GROUPS = [];
    let DATE_MAP = new Map();
    let CAL_VIEW_YEAR = null;
    let CAL_VIEW_MONTH = null; // 0-indexed (0..11)
    let MOBILE_EXPANDED = false;
    let ACTIVE_MATRIX_DIV = 'premier';
    let MATRIX_GAMES_REF = [];
    let HEADER_MQ = null;
    let HEADER_MQ_HANDLER = null;
    let NAV_RESIZE_HANDLER = null;
    let STATUS_REFRESH_TIMER = null;
    let LAST_STATUS_SNAPSHOT = '';
    let LIFECYCLE_BOUND = false;

    function getFavoriteTeamPriorityMaps() {
        const favTeamSet = new Set();
        const favPlayerTeamSet = new Set();

        try {
            const nativeApi = window.WLeagueNative;
            const notif = nativeApi?.getNotifSettings?.();
            if (notif && notif.favoriteTeam) {
                favTeamSet.add(String(notif.favoriteTeam).trim());
            }
            const favPlayers = nativeApi?.getFavoritePlayers?.() || [];
            if (Array.isArray(favPlayers) && favPlayers.length > 0) {
                const favNameSet = new Set(favPlayers.map(n => String(n || '').trim()).filter(Boolean));
                const bundle = getBundle();
                ['premier', 'future'].forEach(dk => {
                    const list = (bundle && bundle[dk]?.players) ? bundle[dk].players : [];
                    list.forEach(p => {
                        if (favNameSet.has(p['選手名']) && p['チーム名']) {
                            favPlayerTeamSet.add(p['チーム名']);
                        }
                    });
                });
            }
        } catch (_) {
            // ignore
        }

        return { favTeamSet, favPlayerTeamSet };
    }

    function sortGamesWithFavorites(games) {
        if (!Array.isArray(games) || games.length <= 1) return games || [];
        const { favTeamSet, favPlayerTeamSet } = getFavoriteTeamPriorityMaps();
        if (favTeamSet.size === 0 && favPlayerTeamSet.size === 0) return games;

        const scoreGame = (g) => {
            const hf = g['HOME正式名'] || g['HOME'] || '';
            const af = g['AWAY正式名'] || g['AWAY'] || '';
            let sc = 0;
            if (favTeamSet.has(hf) || favTeamSet.has(af)) sc += 2;
            if (favPlayerTeamSet.has(hf) || favPlayerTeamSet.has(af)) sc += 1;
            return sc;
        };

        return games
            .map((g, idx) => ({ g, idx, sc: scoreGame(g) }))
            .sort((a, b) => (b.sc - a.sc) || (a.idx - b.idx))
            .map(x => x.g);
    }

    function fmtDow(dow) {
        if (typeof window.formatDowHtml === 'function') {
            return window.formatDowHtml(dow);
        }
        if (!dow) return '';
        if (dow === '日') return '<span class="dow-sun">(日)</span>';
        return `(${esc(dow)})`;
    }

    function renderStatusBadgeHtml(status, isProvisional = false, isHalftime = false) {
        if (status === 'final') {
            return isProvisional
                ? '<span class="mc-status-badge is-final is-provisional">試合終了<span class="mc-provisional-note">(暫定)</span></span>'
                : '<span class="mc-status-badge is-final">試合終了</span>';
        }
        if (isHalftime || status === 'live') {
            return '<span class="mc-status-badge is-ht-live"><span class="mc-ht-live-dot" aria-hidden="true"></span>試合中</span>';
        }
        if (status === 'pending') {
            return '<span class="mc-status-badge is-pending">結果集計中</span>';
        }
        return '<span class="mc-status-badge is-scheduled">開催予定</span>';
    }

    function formatScheduledTopLabel(g) {
        const timeStr = String((g && g['開始時間']) || '').trim();
        const timeMatch = timeStr.match(/^(\d{1,2}):(\d{2})$/);
        if (timeMatch) {
            const hour = parseInt(timeMatch[1], 10);
            const min = timeMatch[2];
            return (min === '00') ? `${hour}時開始予定` : `${hour}時${min}分開始予定`;
        }
        return '開催予定';
    }

    function parseNonNegInt(val) {
        if (val === null || val === undefined || val === '' || typeof val === 'boolean') return null;
        const n = Number(val);
        if (!Number.isInteger(n) || n < 0) return null;
        return n;
    }

    function formatHalftimeClock(recordedAt) {
        const s = String(recordedAt || '').trim();
        if (!s) return '';
        const m = s.match(/T(\d{2}:\d{2})/);
        if (m) return m[1];
        const ts = Date.parse(s);
        if (Number.isNaN(ts)) return '';
        const d = new Date(ts);
        return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }

    function getHalftimeEntry(g) {
        if (!g || g['実施済'] || g.is_empress_cup) return null;
        if (getGameStatus(g) === 'final') return null;
        if (!HALFTIME_MAP || HALFTIME_MAP.size === 0) return null;
        const entry = HALFTIME_MAP.get(makeGameKey(g));
        if (!entry) return null;
        if (parseNonNegInt(entry.home_score) === null || parseNonNegInt(entry.away_score) === null) return null;
        return entry;
    }

    function refreshHalftimeDependentViews() {
        if (ACTIVE_DATE && DATE_MAP.has(ACTIVE_DATE)) {
            renderCardsForActiveDate();
        }
        const backdrop = document.getElementById('mc-detail-backdrop');
        if (ACTIVE_GAME && backdrop && !backdrop.hidden && getGameStatus(ACTIVE_GAME) !== 'final') {
            const topBadges = document.getElementById('mc-modal-topbar-badges');
            if (topBadges) {
                const isEmpress = Boolean(ACTIVE_GAME.is_empress_cup);
                const isFut = !isEmpress && ACTIVE_GAME['リーグ'] === 'フューチャー';
                const divHtml = isEmpress
                    ? `<span class="mc-div-badge is-empress">皇后杯${ACTIVE_GAME.empress_round ? ' ' + esc(ACTIVE_GAME.empress_round) : ''}</span>`
                    : `<span class="mc-div-badge ${isFut ? 'is-future' : 'is-premier'}">${isFut ? 'FUTURE' : 'PREMIER'}</span>`;
                topBadges.innerHTML = divHtml + renderStatusBadgeHtml(
                    getGameStatus(ACTIVE_GAME),
                    Boolean(ACTIVE_GAME['is_provisional']),
                    Boolean(getHalftimeEntry(ACTIVE_GAME))
                );
            }
            renderDetailShell(ACTIVE_GAME, null, false);
        }
    }

    function loadHalftimeScores(force = false) {
        const now = Date.now();
        if (!force && HALFTIME_LOADED_AT > 0 && (now - HALFTIME_LOADED_AT) < HALFTIME_RELOAD_INTERVAL_MS) {
            return Promise.resolve(HALFTIME_MAP);
        }
        if (HALFTIME_PROMISE && !force) return HALFTIME_PROMISE;

        HALFTIME_PROMISE = fetch('data/halftime_scores.json', { cache: 'no-store' })
            .then(res => {
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                return res.json();
            })
            .then(json => {
                const nextMap = new Map();
                const sigParts = [];
                const gamesObj = (json && typeof json.games === 'object' && json.games !== null && !Array.isArray(json.games))
                    ? json.games
                    : {};
                Object.keys(gamesObj).sort().forEach(gid => {
                    const item = gamesObj[gid];
                    if (!item || typeof item !== 'object') return;
                    const mk = String(item.match_key || '').trim()
                        || (item.date && item.home_team && item.away_team
                            ? `${item.date}__${item.home_team}__${item.away_team}`
                            : '');
                    const hs = parseNonNegInt(item.home_score);
                    const as = parseNonNegInt(item.away_score);
                    if (!mk || hs === null || as === null) return;
                    const normalized = {
                        play_schedule_id: item.play_schedule_id ?? gid,
                        date: String(item.date || ''),
                        home_team: String(item.home_team || ''),
                        away_team: String(item.away_team || ''),
                        match_key: mk,
                        home_score: hs,
                        away_score: as,
                        recorded_at: String(item.recorded_at || '')
                    };
                    nextMap.set(mk, normalized);
                    sigParts.push(`${mk}:${hs}-${as}`);
                });
                const nextSig = sigParts.join('|');
                const changed = nextSig !== HALFTIME_SIGNATURE;
                HALFTIME_MAP = nextMap;
                HALFTIME_SIGNATURE = nextSig;
                HALFTIME_LOADED_AT = Date.now();
                HALFTIME_PROMISE = null;
                if (changed) {
                    refreshHalftimeDependentViews();
                }
                return HALFTIME_MAP;
            })
            .catch(() => {
                HALFTIME_PROMISE = null;
                return HALFTIME_MAP;
            });
        return HALFTIME_PROMISE;
    }

    function esc(str) {
        if (typeof window.escapeHtmlStr === 'function') {
            return window.escapeHtmlStr(str);
        }
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getAppState() {
        return (typeof APP_STATE !== 'undefined' && APP_STATE) ? APP_STATE : (window.APP_STATE || null);
    }

    function getBundle() {
        const st = getAppState();
        return (st && st.bundle) || window.W_LEAGUE_BUNDLE || null;
    }

    function getSchedule() {
        const st = getAppState();
        if (st && Array.isArray(st.schedule) && st.schedule.length > 0) {
            return st.schedule;
        }
        const b = getBundle();
        return (b && Array.isArray(b.schedule)) ? b.schedule : [];
    }

    function normalizeEmpressGame(g) {
        const homeDiv = g.home_div || '';
        const awayDiv = g.away_div || '';
        const leagueLabel = (homeDiv === 'future' && awayDiv !== 'premier') || (awayDiv === 'future' && homeDiv !== 'premier')
            ? 'フューチャー'
            : 'プレミア';
        return {
            is_empress_cup: true,
            empress_game_id: g.game_id || '',
            empress_round: g.round_label || '',
            empress_match_code: g.match_code || '',
            home_is_w_league: Boolean(g.home_is_w_league),
            away_is_w_league: Boolean(g.away_is_w_league),
            home_div: homeDiv,
            away_div: awayDiv,
            'リーグ': leagueLabel,
            '節': `皇后杯 ${g.round_label || ''}`.trim(),
            '試合日': g.date || '',
            '曜日': g.dow || '',
            '開始時間': g.start_time || '',
            '会場名': g.venue || '',
            '開催都市': g.court || '',
            'HOME': g.home_short || g.home_team || '',
            'HOME正式名': g.home_team || '',
            'HOME得点': g.home_score,
            'AWAY': g.away_short || g.away_team || '',
            'AWAY正式名': g.away_team || '',
            'AWAY得点': g.away_score,
            '実施済': g.status === 'final',
            '公式URL': g.url || ''
        };
    }

    function loadEmpressCupSchedule(forceReload = false) {
        if (!forceReload && EMPRESS_PROMISE) return EMPRESS_PROMISE;
        EMPRESS_PROMISE = fetch(`data/empress_cup_93.json?t=${Date.now()}`, { cache: 'no-store' })
            .then(res => {
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                return res.json();
            })
            .then(json => {
                const list = Array.isArray(json?.games) ? json.games : [];
                EMPRESS_GAMES = list.map(normalizeEmpressGame);
                EMPRESS_BRACKET = Array.isArray(json?.bracket) ? json.bracket : [];
                return EMPRESS_GAMES;
            })
            .catch(() => {
                EMPRESS_GAMES = [];
                EMPRESS_BRACKET = [];
                return [];
            });
        return EMPRESS_PROMISE;
    }

    function getMergedSchedule() {
        const base = getSchedule();
        return EMPRESS_GAMES.length ? base.concat(EMPRESS_GAMES) : base;
    }

    function normalizeTeamDisplay(value) {
        if (typeof window.normalizeTeamDisplayText === 'function') {
            return window.normalizeTeamDisplayText(value);
        }
        return String(value ?? '')
            .replace(/[Ａ-Ｚａ-ｚ０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
            .replace(/\u3000+/g, ' ')
            .replace(/ {2,}/g, ' ')
            .trim();
    }

    function getTeamNick(name) {
        if (typeof window.getTeamNickname === 'function') {
            return normalizeTeamDisplay(window.getTeamNickname(name));
        }
        return normalizeTeamDisplay(name);
    }

    function getTeamLogo(teamObjOrName) {
        if (typeof window.getTeamLogoHtml === 'function') {
            return window.getTeamLogoHtml(teamObjOrName, 'team-logo-inline');
        }
        return '';
    }

    function buildTeamMaps(bundleOverride) {
        const teamObjMap = {};
        const rankMap = {};
        const bundle = bundleOverride || getBundle();
        ['premier', 'future'].forEach(dk => {
            const list = (bundle && bundle[dk]?.teams) ? bundle[dk].teams : [];
            list.forEach(t => { teamObjMap[t['チーム名']] = t; });
            const sorted = [...list].sort((a, b) => {
                const wa = Number(a['勝率'] || 0);
                const wb = Number(b['勝率'] || 0);
                if (wb !== wa) return wb - wa;
                return Number(b['得失点差'] || 0) - Number(a['得失点差'] || 0);
            });
            sorted.forEach((t, idx) => { rankMap[t['チーム名']] = idx + 1; });
        });
        return { teamObjMap, rankMap };
    }

    function formatShortDate(ymd) {
        const m = String(ymd || '').match(/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
        if (!m) return String(ymd || '');
        return `${parseInt(m[2], 10)}/${parseInt(m[3], 10)}`;
    }

    function getTodayYmd() {
        const now = new Date();
        return `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}`;
    }

    function parseGameDateTime(ymd, timeStr) {
        const m = String(ymd || '').match(/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
        if (!m) return null;
        const tm = String(timeStr || '').match(/(\d{1,2}):(\d{2})/);
        const hh = tm ? parseInt(tm[1], 10) : 14;
        const mm = tm ? parseInt(tm[2], 10) : 0;
        return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10), hh, mm, 0);
    }

    function getGameStatus(g) {
        if (g['実施済']) return 'final';
        const dt = parseGameDateTime(g['試合日'], g['開始時間']);
        if (dt) {
            const now = Date.now();
            const start = dt.getTime();
            const liveEnd = start + LIVE_DURATION_MS;
            const pendingEnd = start + PENDING_MAX_MS;
            if (now >= start && now <= liveEnd) return 'live';
            if (now > liveEnd && now <= pendingEnd) return 'pending';
        }
        return 'scheduled';
    }

    function computeActiveDateStatusSnapshot() {
        const grp = DATE_MAP.get(ACTIVE_DATE);
        if (!grp || !grp.games.length) return '';
        return grp.games.map(g => `${makeGameKey(g)}:${getGameStatus(g)}`).join('|');
    }

    function clearStatusRefreshTimer() {
        if (STATUS_REFRESH_TIMER) {
            clearTimeout(STATUS_REFRESH_TIMER);
            STATUS_REFRESH_TIMER = null;
        }
    }

    function scheduleNextStatusRefresh() {
        clearStatusRefreshTimer();
        if (typeof document !== 'undefined' && document.hidden) return;

        const schedule = getMergedSchedule();
        if (!schedule.length) return;

        const now = Date.now();
        const horizon = now + PENDING_MAX_MS;
        let nextTransition = Infinity;

        for (let i = 0; i < schedule.length; i++) {
            const g = schedule[i];
            if (!g || g['実施済']) continue;
            const dt = parseGameDateTime(g['試合日'], g['開始時間']);
            if (!dt) continue;
            const start = dt.getTime();
            const candidates = [start, start + LIVE_DURATION_MS + 1000, start + PENDING_MAX_MS + 1000];
            for (let j = 0; j < candidates.length; j++) {
                const t = candidates[j];
                if (t > now && t <= horizon && t < nextTransition) {
                    nextTransition = t;
                }
            }
        }

        if (!Number.isFinite(nextTransition)) return;
        const delay = Math.max(1000, Math.min(nextTransition - now + 1000, 60 * 60 * 1000));
        STATUS_REFRESH_TIMER = setTimeout(() => {
            STATUS_REFRESH_TIMER = null;
            refreshStatusesIfChanged();
        }, delay);
    }

    function refreshStatusesIfChanged() {
        const schedule = getMergedSchedule();
        if (!schedule.length || !ACTIVE_DATE || !DATE_MAP.has(ACTIVE_DATE)) {
            scheduleNextStatusRefresh();
            return false;
        }

        const nextSnapshot = computeActiveDateStatusSnapshot();
        const changed = nextSnapshot !== LAST_STATUS_SNAPSHOT;
        if (changed) {
            // DATE_MAP の hasLive / hasPending / hasScheduled も最新化
            const built = buildDateGroups(schedule);
            DATE_GROUPS = built.groups;
            DATE_MAP = built.map;
            renderCardsForActiveDate();

            // 試合詳細モーダルが開いていれば上部ステータスバッジも同期更新
            const backdrop = document.getElementById('mc-detail-backdrop');
            if (ACTIVE_GAME && backdrop && !backdrop.hidden) {
                const topBadges = document.getElementById('mc-modal-topbar-badges') || document.getElementById('mc-detail-top-badges');
                if (topBadges) {
                    const isFut = ACTIVE_GAME['リーグ'] === 'フューチャー';
                    const divHtml = `<span class="mc-div-badge ${isFut ? 'is-future' : 'is-premier'}">${isFut ? 'FUTURE' : 'PREMIER'}</span>`;
                    topBadges.innerHTML = divHtml + renderStatusBadgeHtml(
                        getGameStatus(ACTIVE_GAME),
                        Boolean(ACTIVE_GAME && ACTIVE_GAME['is_provisional']),
                        Boolean(getHalftimeEntry(ACTIVE_GAME))
                    );
                }
            }
        }
        loadHalftimeScores(false);
        scheduleNextStatusRefresh();
        return changed;
    }

    function makeGameKey(g) {
        const nd = g['試合日'] || '';
        const hf = g['HOME正式名'] || g['HOME'] || '';
        const af = g['AWAY正式名'] || g['AWAY'] || '';
        return `${nd}__${hf}__${af}`;
    }

    function pickInitialDate(groups) {
        if (!groups.length) return null;
        const today = getTodayYmd();

        // 1. 今日試合があれば今日
        const exactToday = groups.find(gr => gr.date === today);
        if (exactToday) return exactToday.date;

        const doneGroups = groups.filter(gr => gr.hasFinal);
        const upcomingGroups = groups.filter(gr => gr.date > today && gr.hasScheduled);

        const lastDone = doneGroups.length ? doneGroups[doneGroups.length - 1] : null;
        const nextUpcoming = upcomingGroups.length ? upcomingGroups[0] : null;

        // 2. 直近2日以内に終了日があれば、試合結果の振り返りとして直近の終了日を優先
        if (lastDone) {
            const lastDt = parseGameDateTime(lastDone.date, '23:59');
            const nowDt = new Date();
            if (lastDt) {
                const diffDays = (nowDt.getTime() - lastDt.getTime()) / (24 * 60 * 60 * 1000);
                if (diffDays >= 0 && diffDays <= 2.5) {
                    return lastDone.date;
                }
            }
        }
        // 3. そうでなければ直近の開催予定日、なければ最後の終了日
        if (nextUpcoming) return nextUpcoming.date;
        if (lastDone) return lastDone.date;
        return groups[0].date;
    }

    function buildDateGroups(schedule) {
        const valid = schedule.filter(g => g && g['試合日'] && (g['リーグ'] === 'プレミア' || g['リーグ'] === 'フューチャー'));
        const map = new Map();
        valid.forEach(g => {
            const d = g['試合日'];
            if (!map.has(d)) {
                map.set(d, {
                    date: d,
                    shortDate: formatShortDate(d),
                    dow: g['曜日'] || '',
                    week: g['週'] || '',
                    games: [],
                    hasFinal: false,
                    hasLive: false,
                    hasPending: false,
                    hasScheduled: false
                });
            }
            const grp = map.get(d);
            const st = getGameStatus(g);
            if (st === 'final') grp.hasFinal = true;
            else if (st === 'live') grp.hasLive = true;
            else if (st === 'pending') grp.hasPending = true;
            else grp.hasScheduled = true;
            grp.games.push(g);
        });

        const groups = Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
        groups.forEach(gr => {
            gr.games.sort((a, b) => {
                const da = a['リーグ'] === 'フューチャー' ? 1 : 0;
                const db = b['リーグ'] === 'フューチャー' ? 1 : 0;
                if (da !== db) return da - db;
                return String(a['開始時間'] || '').localeCompare(String(b['開始時間'] || ''));
            });
        });
        return { groups, map };
    }

    // -------------------------------------------------------------------------
    // HOME マッチセンター描画
    // -------------------------------------------------------------------------
    function renderMatchCenter() {
        const host = document.getElementById('home-match-center');
        if (!host) return;

        const schedule = getMergedSchedule();
        if (!schedule.length) {
            host.hidden = true;
            return;
        }

        const built = buildDateGroups(schedule);
        DATE_GROUPS = built.groups;
        DATE_MAP = built.map;
        if (!DATE_GROUPS.length) {
            host.hidden = true;
            return;
        }

        if (!ACTIVE_DATE || !DATE_MAP.has(ACTIVE_DATE) || !USER_SELECTED_DATE) {
            ACTIVE_DATE = pickInitialDate(DATE_GROUPS);
        }

        const activeGrp = DATE_MAP.get(ACTIVE_DATE) || DATE_GROUPS[0];
        const dateTabsHtml = DATE_GROUPS.map(gr => {
            const isActive = gr.date === activeGrp.date;
            return `
                <button type="button" class="mc-date-tab${isActive ? ' is-active' : ''}"
                    role="tab" aria-selected="${isActive ? 'true' : 'false'}"
                    data-mc-date="${esc(gr.date)}">
                    <span>${esc(gr.shortDate)}${fmtDow(gr.dow)}</span>
                    <span class="mc-date-games-cnt">${gr.games.length}</span>
                </button>
            `;
        }).join('');

        const showLatestGameDate = host.dataset.showLatestGameDate === 'true';
        const titleMetaHtml = showLatestGameDate
            ? `<span id="mc-latest-game-date" class="leaders-latest-game-text mc-latest-game-text"></span>`
            : `<span id="mc-day-summary" class="mc-count-pill"></span>`;

        host.hidden = false;
        host.innerHTML = `
            <div class="mc-header">
                <div class="mc-header-left">
                    <div id="mc-kicker-row" class="mc-kicker-row">
                        <span class="french-kicker">Match Center</span>
                    </div>
                    <div id="mc-title-row" class="mc-title-row">
                        <h2 class="section-title">試合スコアボード</h2>
                        ${titleMetaHtml}
                        <button type="button" id="mc-matrix-open-btn" class="mc-matrix-trigger" aria-haspopup="dialog" aria-controls="mc-matrix-backdrop">
                            <svg class="mc-matrix-icon" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <rect x="3" y="3" width="18" height="18" rx="2"></rect>
                                <line x1="3" y1="9" x2="21" y2="9"></line>
                                <line x1="3" y1="15" x2="21" y2="15"></line>
                                <line x1="9" y1="3" x2="9" y2="21"></line>
                                <line x1="15" y1="3" x2="15" y2="21"></line>
                            </svg>
                            <span>星取表はこちら</span>
                        </button>
                        <button type="button" id="mc-empress-bracket-btn" class="mc-empress-bracket-trigger" aria-controls="tab-empress-bracket">
                            <svg class="mc-empress-icon" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"></path>
                                <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"></path>
                                <path d="M4 22h16"></path>
                                <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"></path>
                                <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"></path>
                                <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"></path>
                            </svg>
                            <span>皇后杯トーナメント表はこちら</span>
                        </button>
                    </div>
                </div>
                <div id="mc-header-right" class="mc-header-right"></div>
            </div>

            <div id="mc-date-bar" class="mc-date-bar">
                <button type="button" id="mc-cal-open-btn" class="mc-cal-trigger" aria-label="カレンダーから試合日を選ぶ" title="カレンダーから試合日を選ぶ">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                        <line x1="16" y1="2" x2="16" y2="6"></line>
                        <line x1="8" y1="2" x2="8" y2="6"></line>
                        <line x1="3" y1="10" x2="21" y2="10"></line>
                    </svg>
                    <span>カレンダーから選択</span>
                </button>
                <div id="mc-date-tabs" class="mc-date-tabs" role="tablist" aria-label="試合日切り替え">
                    ${dateTabsHtml}
                </div>
            </div>

            <div class="mc-slider-wrap">
                <button type="button" id="mc-prev-btn" class="mc-nav-btn is-prev is-hidden" aria-label="前の試合カードへ">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>
                </button>
                <div id="mc-cards-track" class="mc-cards-track" role="region" aria-label="試合カード一覧"></div>
                <button type="button" id="mc-next-btn" class="mc-nav-btn is-next is-hidden" aria-label="次の試合カードへ">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>
                </button>
            </div>
            <div id="mc-mobile-more-wrap" class="mc-mobile-more-wrap"></div>
        `;

        // 星取表ボタンクリック
        const matrixBtn = document.getElementById('mc-matrix-open-btn');
        if (matrixBtn) {
            matrixBtn.addEventListener('click', () => openMatrixModal('premier'));
        }
        const bracketBtn = document.getElementById('mc-empress-bracket-btn');
        if (bracketBtn) {
            bracketBtn.addEventListener('click', openEmpressBracketView);
        }

        // レスポンシブ配置同期（PC幅: 見出し行右端に星取表＋全日程 / スマホ幅: 1行目にキッカー+試合数、2行目に見出し+星取表、3行目に全日程+カレンダー）
        const calBtn = document.getElementById('mc-cal-open-btn');
        const headerRight = document.getElementById('mc-header-right');
        const dateBar = document.getElementById('mc-date-bar');
        const kickerRow = document.getElementById('mc-kicker-row');
        const titleRow = document.getElementById('mc-title-row');
        const summaryPill = document.getElementById('mc-day-summary');
        const latestGameDateEl = document.getElementById('mc-latest-game-date');
        const subInfoEl = latestGameDateEl || summaryPill;

        if (calBtn) {
            calBtn.addEventListener('click', openCalendarModal);
        }

        if (HEADER_MQ && HEADER_MQ_HANDLER) {
            if (typeof HEADER_MQ.removeEventListener === 'function') {
                HEADER_MQ.removeEventListener('change', HEADER_MQ_HANDLER);
            } else if (typeof HEADER_MQ.removeListener === 'function') {
                HEADER_MQ.removeListener(HEADER_MQ_HANDLER);
            }
            window.removeEventListener('resize', HEADER_MQ_HANDLER);
            window.removeEventListener('load', HEADER_MQ_HANDLER);
            window.removeEventListener('pageshow', HEADER_MQ_HANDLER);
        }

        if (headerRight && dateBar && kickerRow && titleRow) {
            HEADER_MQ = window.matchMedia('(max-width: 767px)');
            HEADER_MQ_HANDLER = () => {
                const isMobile = typeof window.isMobileLayout === 'function'
                    ? window.isMobileLayout(767)
                    : HEADER_MQ.matches;
                if (isMobile) {
                    if (subInfoEl && subInfoEl.parentElement !== kickerRow) {
                        kickerRow.appendChild(subInfoEl);
                    }
                    if (matrixBtn && matrixBtn.parentElement !== titleRow) {
                        titleRow.appendChild(matrixBtn);
                    }
                    if (calBtn && calBtn.parentElement !== headerRight) {
                        headerRight.appendChild(calBtn);
                    }
                } else {
                    if (matrixBtn && matrixBtn.parentElement !== headerRight) {
                        headerRight.appendChild(matrixBtn);
                    }
                    if (subInfoEl && subInfoEl.parentElement !== titleRow) {
                        titleRow.appendChild(subInfoEl);
                    }
                    if (calBtn && calBtn.parentElement !== dateBar) {
                        dateBar.insertBefore(calBtn, dateBar.firstChild);
                    }
                }
            };
            HEADER_MQ_HANDLER();
            if (typeof HEADER_MQ.addEventListener === 'function') {
                HEADER_MQ.addEventListener('change', HEADER_MQ_HANDLER);
            } else if (typeof HEADER_MQ.addListener === 'function') {
                HEADER_MQ.addListener(HEADER_MQ_HANDLER);
            }
            window.addEventListener('resize', HEADER_MQ_HANDLER, { passive: true });
            window.addEventListener('load', HEADER_MQ_HANDLER);
            window.addEventListener('pageshow', HEADER_MQ_HANDLER);
        }

        if (showLatestGameDate && typeof window.updateHeaderLastUpdatedBadge === 'function') {
            window.updateHeaderLastUpdatedBadge();
        }

        // 日付タブクリック
        const tabsEl = document.getElementById('mc-date-tabs');
        tabsEl.querySelectorAll('.mc-date-tab').forEach(btn => {
            btn.addEventListener('click', () => {
                const d = btn.dataset.mcDate;
                if (d) selectMatchCenterDate(d, true);
            });
        });

        // 左右ナビボタン
        const track = document.getElementById('mc-cards-track');
        const prevBtn = document.getElementById('mc-prev-btn');
        const nextBtn = document.getElementById('mc-next-btn');

        const updateNavVisibility = () => {
            if (!track || !prevBtn || !nextBtn) return;
            const maxScroll = track.scrollWidth - track.clientWidth;
            if (maxScroll <= 4) {
                prevBtn.classList.add('is-hidden');
                nextBtn.classList.add('is-hidden');
                return;
            }
            prevBtn.classList.toggle('is-hidden', track.scrollLeft <= 6);
            nextBtn.classList.toggle('is-hidden', track.scrollLeft >= maxScroll - 6);
        };

        if (prevBtn && track) {
            prevBtn.addEventListener('click', () => {
                track.scrollBy({ left: -Math.max(280, track.clientWidth * 0.72), behavior: 'smooth' });
            });
        }
        if (nextBtn && track) {
            nextBtn.addEventListener('click', () => {
                track.scrollBy({ left: Math.max(280, track.clientWidth * 0.72), behavior: 'smooth' });
            });
        }
        if (NAV_RESIZE_HANDLER) {
            window.removeEventListener('resize', NAV_RESIZE_HANDLER);
            NAV_RESIZE_HANDLER = null;
        }
        if (track) {
            track.addEventListener('scroll', updateNavVisibility, { passive: true });
            NAV_RESIZE_HANDLER = updateNavVisibility;
            window.addEventListener('resize', NAV_RESIZE_HANDLER, { passive: true });
        }

        renderCardsForActiveDate();
        requestAnimationFrame(() => {
            centerActiveDateTab(false);
            updateNavVisibility();
        });
    }

    function selectMatchCenterDate(ymd, smoothScrollTab = true) {
        if (!ymd || !DATE_MAP.has(ymd)) return;
        ACTIVE_DATE = ymd;
        USER_SELECTED_DATE = true;
        MOBILE_EXPANDED = false;
        const tabsEl = document.getElementById('mc-date-tabs');
        if (tabsEl) {
            tabsEl.querySelectorAll('.mc-date-tab').forEach(t => {
                const active = t.dataset.mcDate === ymd;
                t.classList.toggle('is-active', active);
                t.setAttribute('aria-selected', active ? 'true' : 'false');
            });
        }
        renderCardsForActiveDate();
        centerActiveDateTab(smoothScrollTab);
    }

    function centerActiveDateTab(smooth) {
        const tabsEl = document.getElementById('mc-date-tabs');
        if (!tabsEl) return;
        const activeBtn = tabsEl.querySelector('.mc-date-tab.is-active');
        if (!activeBtn) return;
        const targetLeft = activeBtn.offsetLeft - (tabsEl.clientWidth / 2) + (activeBtn.clientWidth / 2);
        tabsEl.scrollTo({ left: Math.max(0, targetLeft), behavior: smooth ? 'smooth' : 'auto' });
    }

    function renderCardsForActiveDate() {
        const track = document.getElementById('mc-cards-track');
        const summaryPill = document.getElementById('mc-day-summary');
        const moreWrap = document.getElementById('mc-mobile-more-wrap');
        if (!track) return;

        const grp = DATE_MAP.get(ACTIVE_DATE);
        if (!grp || !grp.games.length) {
            track.innerHTML = '<div class="mc-empty-msg">この日の試合予定はありません。</div>';
            track.classList.remove('is-expanded');
            if (summaryPill) summaryPill.textContent = '';
            if (moreWrap) moreWrap.innerHTML = '';
            return;
        }

        const displayGames = sortGamesWithFavorites(grp.games);

        if (summaryPill) {
            const wk = grp.week ? `${grp.week} · ` : '';
            summaryPill.innerHTML = `${esc(wk)}${esc(grp.shortDate)}${fmtDow(grp.dow)} ${displayGames.length}試合`;
        }

        const { teamObjMap } = buildTeamMaps();
        track.classList.toggle('is-expanded', MOBILE_EXPANDED);

        track.innerHTML = displayGames.map((g, idx) => {
            const isEmpress = Boolean(g.is_empress_cup);
            const isFut = !isEmpress && g['リーグ'] === 'フューチャー';
            const divKey = isFut ? 'future' : 'premier';
            const divLabel = isEmpress
                ? `皇后杯${g.empress_round ? ' ' + g.empress_round : ''}`
                : (isFut ? 'FUTURE' : 'PREMIER');
            const badgeCls = isEmpress ? 'is-empress' : (isFut ? 'is-future' : 'is-premier');
            const homeIsWL = isEmpress ? Boolean(g.home_is_w_league) : true;
            const awayIsWL = isEmpress ? Boolean(g.away_is_w_league) : true;
            const homeDivAttr = (isEmpress && g.home_div) ? g.home_div : divKey;
            const awayDivAttr = (isEmpress && g.away_div) ? g.away_div : divKey;
            const status = getGameStatus(g);
            const homeFull = g['HOME正式名'] || g['HOME'] || '';
            const awayFull = g['AWAY正式名'] || g['AWAY'] || '';
            const homeNick = getTeamNick(homeFull);
            const awayNick = getTeamNick(awayFull);
            const homeLogo = homeIsWL ? getTeamLogo(teamObjMap[homeFull] || homeFull) : '';
            const awayLogo = awayIsWL ? getTeamLogo(teamObjMap[awayFull] || awayFull) : '';
            const renderCardTeamName = (cls, full, nick, isWL, tDiv) => isWL
                ? `<span class="${cls} tp-team-trigger" data-tp-team="${esc(full)}" data-tp-div="${esc(tDiv)}" title="${esc(nick)} のチーム紹介を見る">${esc(nick)}</span>`
                : `<span class="${cls} is-non-wleague">${esc(nick)}</span>`;

            const htEntry = getHalftimeEntry(g);
            const isHalftime = Boolean(htEntry);
            const isScheduledCard = (status === 'scheduled' && !isHalftime);
            const statusBadgeHtml = renderStatusBadgeHtml(status, Boolean(g['is_provisional']), isHalftime);
            const desktopStatusBadgeHtml = isScheduledCard
                ? `<span class="mc-status-badge is-scheduled is-scheduled-datetime">${esc(formatScheduledTopLabel(g))}</span>`
                : statusBadgeHtml;

            const isFinal = status === 'final';
            const hs = isFinal ? Number(g['HOME得点']) : (isHalftime ? htEntry.home_score : NaN);
            const as = isFinal ? Number(g['AWAY得点']) : (isHalftime ? htEntry.away_score : NaN);
            const hWin = isFinal && !Number.isNaN(hs) && !Number.isNaN(as) && hs > as;
            const aWin = isFinal && !Number.isNaN(hs) && !Number.isNaN(as) && as > hs;

            const scoreColHtml = isFinal
                ? `
                    <div class="mc-card-score-col">
                        <span class="mc-team-score${hWin ? ' is-winner' : ''}">${Number.isNaN(hs) ? '-' : hs}</span>
                        <span class="mc-team-score${aWin ? ' is-winner' : ''}">${Number.isNaN(as) ? '-' : as}</span>
                    </div>
                `
                : (isHalftime
                    ? `
                        <div class="mc-card-score-col is-ht">
                            <span class="mc-team-score is-ht">${hs}</span>
                            <span class="mc-team-score is-ht">${as}</span>
                        </div>
                    `
                    : `
                        <div class="mc-card-score-col is-vs">
                            <span class="mc-vs-pill">VS</span>
                        </div>
                    `);

            const bodyHtml = `
                <div class="mc-card-matchup">
                    <div class="mc-card-teams-col">
                        <div class="mc-team-row ${hWin ? 'is-winner' : (aWin ? 'is-loser' : '')}">
                            <div class="mc-team-ident">
                                ${homeLogo}
                                ${renderCardTeamName('mc-team-name', homeFull, homeNick, homeIsWL, homeDivAttr)}
                                <span class="mc-ha-tag">H</span>
                            </div>
                        </div>
                        <div class="mc-team-row ${aWin ? 'is-winner' : (hWin ? 'is-loser' : '')}">
                            <div class="mc-team-ident">
                                ${awayLogo}
                                ${renderCardTeamName('mc-team-name', awayFull, awayNick, awayIsWL, awayDivAttr)}
                                <span class="mc-ha-tag">A</span>
                            </div>
                        </div>
                    </div>
                    ${scoreColHtml}
                </div>
            `;

            const timeStr = String(g['開始時間'] || '').trim();
            const venueText = (g['会場名'] || '').replace(/（.*?）$/, '');
            const ctaText = status === 'final' ? '詳細・TOP3 →' : 'プレビュー →';
            const htSubRowHtml = isHalftime
                ? '<div class="mc-card-ht-subrow"><span class="mc-ht-pill">前半終了時点スコア</span></div>'
                : '';

            const mobileRightHtml = isFinal
                ? `
                    <div class="mc-mb-scores">
                        <span class="mc-mb-score-num${hWin ? ' is-winner' : ''}">${Number.isNaN(hs) ? '-' : hs}</span>
                        <span class="mc-mb-score-num${aWin ? ' is-winner' : ''}">${Number.isNaN(as) ? '-' : as}</span>
                    </div>
                `
                : (isHalftime
                    ? `
                        <div class="mc-mb-ht-stack">
                            <span class="mc-ht-pill is-mobile">前半終了時点スコア</span>
                            <div class="mc-mb-ht-score-pair">
                                <span class="mc-mb-score-num is-ht">${hs}</span>
                                <span class="mc-mb-ht-sep">-</span>
                                <span class="mc-mb-score-num is-ht">${as}</span>
                            </div>
                        </div>
                    `
                    : `<span class="mc-mb-time">${esc(timeStr || '開催予定')}</span>`);

            const extraCls = idx >= MOBILE_INITIAL_COUNT ? ' is-mobile-extra' : '';

            return `
                <button type="button" class="mc-game-card${isFut ? ' is-future' : ''}${isHalftime ? ' is-ht' : ''}${extraCls}" data-mc-idx="${idx}"
                    aria-label="${esc(homeNick)} 対 ${esc(awayNick)} の試合詳細を開く">
                    <div class="mc-card-desktop">
                        <div class="mc-card-top">
                            <span class="mc-div-badge ${badgeCls}">${esc(divLabel)}</span>
                            ${desktopStatusBadgeHtml}
                        </div>
                        ${htSubRowHtml}
                        ${bodyHtml}
                        <div class="mc-card-footer">
                            <div class="mc-card-meta">
                                ${!isScheduledCard && !isFinal && timeStr ? `<span class="mc-meta-datetime">${esc(timeStr)}</span>` : ''}
                                ${venueText ? `<span class="mc-meta-venue">${esc(venueText)}</span>` : ''}
                            </div>
                            <span class="mc-card-cta">${ctaText}</span>
                        </div>
                    </div>
                    <div class="mc-card-mobile-bar">
                        <div class="mc-mb-left">
                            <span class="mc-div-badge ${badgeCls}">${esc(divLabel)}</span>
                            ${statusBadgeHtml}
                        </div>
                        <div class="mc-mb-teams">
                            <div class="mc-mb-team-row ${hWin ? 'is-winner' : (aWin ? 'is-loser' : '')}">
                                ${homeLogo}
                                ${renderCardTeamName('mc-mb-team-name', homeFull, homeNick, homeIsWL, homeDivAttr)}
                                <span class="mc-mb-ha">H</span>
                            </div>
                            <div class="mc-mb-team-row ${aWin ? 'is-winner' : (hWin ? 'is-loser' : '')}">
                                ${awayLogo}
                                ${renderCardTeamName('mc-mb-team-name', awayFull, awayNick, awayIsWL, awayDivAttr)}
                                <span class="mc-mb-ha">A</span>
                            </div>
                        </div>
                        <div class="mc-mb-right">
                            ${mobileRightHtml}
                            <span class="mc-mb-arrow" aria-hidden="true">›</span>
                        </div>
                    </div>
                </button>
            `;
        }).join('');

        track.scrollTo({ left: 0, behavior: 'auto' });

        track.querySelectorAll('.mc-game-card').forEach(card => {
            card.addEventListener('click', (e) => {
                if (e.target && e.target.closest && e.target.closest('[data-tp-team]')) return;
                const i = parseInt(card.dataset.mcIdx, 10);
                const game = displayGames[i];
                if (game) openMatchDetailModal(game);
            });
        });

        // スマホ限定：5試合以上ある日の「他◯試合をすべて見る ∨ / 閉じる ∧」開閉ボタン
        if (moreWrap) {
            const extraCount = displayGames.length - MOBILE_INITIAL_COUNT;
            if (extraCount > 0) {
                moreWrap.innerHTML = `
                    <button type="button" id="mc-mobile-more-btn" class="mc-mobile-more-btn" aria-expanded="${MOBILE_EXPANDED ? 'true' : 'false'}">
                        ${MOBILE_EXPANDED ? '閉じる ∧' : `他${extraCount}試合をすべて見る ∨`}
                    </button>
                `;
                const moreBtn = document.getElementById('mc-mobile-more-btn');
                if (moreBtn) {
                    moreBtn.addEventListener('click', () => {
                        MOBILE_EXPANDED = !MOBILE_EXPANDED;
                        track.classList.toggle('is-expanded', MOBILE_EXPANDED);
                        moreBtn.setAttribute('aria-expanded', MOBILE_EXPANDED ? 'true' : 'false');
                        moreBtn.textContent = MOBILE_EXPANDED ? '閉じる ∧' : `他${extraCount}試合をすべて見る ∨`;
                    });
                }
            } else {
                moreWrap.innerHTML = '';
            }
        }

        requestAnimationFrame(() => {
            const prevBtn = document.getElementById('mc-prev-btn');
            const nextBtn = document.getElementById('mc-next-btn');
            if (!prevBtn || !nextBtn) return;
            const maxScroll = track.scrollWidth - track.clientWidth;
            prevBtn.classList.add('is-hidden');
            nextBtn.classList.toggle('is-hidden', maxScroll <= 4);
        });

        LAST_STATUS_SNAPSHOT = computeActiveDateStatusSnapshot();
        scheduleNextStatusRefresh();
    }

    // -------------------------------------------------------------------------
    // 試合詳細データの遅延読み込み（Lazy Fetch）＋ クライアント側TOP3フォールバック
    // -------------------------------------------------------------------------
    function getDetailsCacheVersion() {
        const raw = getBundle()?.updated_at || '';
        return String(raw).replace(/\D/g, '');
    }

    function invalidateDetailsCache() {
        DETAILS_CACHE = null;
        DETAILS_PROMISE = null;
        DETAILS_CACHE_VERSION = '';
        EMPRESS_DETAILS_CACHE = null;
        EMPRESS_DETAILS_PROMISE = null;
        EMPRESS_DETAILS_CACHE_VERSION = '';
    }

    function loadEmpressDetailsLazy() {
        const currentVer = getDetailsCacheVersion();
        if (currentVer && EMPRESS_DETAILS_CACHE_VERSION && currentVer !== EMPRESS_DETAILS_CACHE_VERSION) {
            EMPRESS_DETAILS_CACHE = null;
            EMPRESS_DETAILS_PROMISE = null;
        }
        if (EMPRESS_DETAILS_CACHE) return Promise.resolve(EMPRESS_DETAILS_CACHE);
        if (EMPRESS_DETAILS_PROMISE) return EMPRESS_DETAILS_PROMISE;

        EMPRESS_DETAILS_PROMISE = fetch(`data/empress_cup_93_details.json?t=${Date.now()}`, { cache: 'no-store' })
            .then(res => {
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                return res.json();
            })
            .then(json => {
                EMPRESS_DETAILS_CACHE = (json && json.games) ? json.games : {};
                EMPRESS_DETAILS_CACHE_VERSION = currentVer;
                return EMPRESS_DETAILS_CACHE;
            })
            .catch(() => {
                EMPRESS_DETAILS_PROMISE = null;
                return {};
            });
        return EMPRESS_DETAILS_PROMISE;
    }

    function loadGameDetailsLazy() {
        const currentVer = getDetailsCacheVersion();
        if (currentVer && DETAILS_CACHE_VERSION && currentVer !== DETAILS_CACHE_VERSION) {
            DETAILS_CACHE = null;
            DETAILS_PROMISE = null;
        }
        if (DETAILS_CACHE) return Promise.resolve(DETAILS_CACHE);
        if (DETAILS_PROMISE) return DETAILS_PROMISE;

        const url = currentVer
            ? `data/w_game_details.json?v=${encodeURIComponent(currentVer)}`
            : 'data/w_game_details.json';

        DETAILS_PROMISE = fetch(url, { cache: 'no-store' })
            .then(res => {
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                return res.json();
            })
            .then(json => {
                DETAILS_CACHE = (json && json.games) ? json.games : {};
                DETAILS_CACHE_VERSION = currentVer;
                return DETAILS_CACHE;
            })
            .catch(() => {
                DETAILS_PROMISE = null;
                return {};
            });
        return DETAILS_PROMISE;
    }

    function computeFallbackTop3ForTeam(divKey, dateStr, teamFull) {
        const bundle = getBundle();
        const players = (bundle && bundle[divKey]?.players) ? bundle[divKey].players : [];
        const rows = [];
        players.forEach(p => {
            if (p['チーム名'] !== teamFull) return;
            const lg = (p['試合ログ'] || []).find(l => l['試合日'] === dateStr && l['出場フラグ']);
            if (!lg) return;
            rows.push({
                name: p['選手名'] || '',
                no: String(p['背番号'] || ''),
                min: String(lg['出場時間'] || ''),
                minNum: Number(lg['出場時間_分'] || 0),
                wia: lg['W_IMPACT'] != null ? Number(lg['W_IMPACT']) : null,
                pts: Number(lg['ポイント'] || 0),
                reb: Number(lg['トータルリバウンド数'] || 0),
                ast: Number(lg['アシスト数'] || 0),
                stl: Number(lg['スティール数'] || 0),
                blk: Number(lg['ブロック数'] || 0)
            });
        });

        const res = {};
        const wiaRows = rows.filter(r => r.wia !== null)
            .sort((a, b) => (b.wia - a.wia) || (b.minNum - a.minNum) || (b.pts - a.pts));
        res.wia = wiaRows.slice(0, 3).map(r => ({
            name: r.name, no: r.no, val: Math.round(r.wia * 10) / 10, min: r.min
        }));

        ['pts', 'reb', 'ast', 'stl', 'blk'].forEach(cat => {
            const pos = rows.filter(r => r[cat] > 0)
                .sort((a, b) => (b[cat] - a[cat]) || (b.minNum - a.minNum) || ((b.wia ?? -999) - (a.wia ?? -999)));
            res[cat] = pos.slice(0, 3).map(r => ({
                name: r.name, no: r.no, val: r[cat], min: r.min
            }));
        });
        return res;
    }

    // -------------------------------------------------------------------------
    // 試合詳細モーダル表示
    // -------------------------------------------------------------------------
    function openMatchDetailModal(game, options = {}) {
        const backdrop = document.getElementById('mc-detail-backdrop');
        const body = document.getElementById('mc-detail-body');
        const stripe = document.getElementById('mc-modal-stripe');
        const topBadges = document.getElementById('mc-modal-topbar-badges');
        const backBtn = document.getElementById('mc-modal-back-btn');
        if (!backdrop || !body) return;

        const isEmpress = Boolean(game.is_empress_cup);
        ACTIVE_GAME = game;
        RETURN_TO_GAME = options.returnToGame || null;
        RETURN_TO_MATRIX = Boolean(options.returnToMatrix);
        ACTIVE_CAT = isEmpress ? 'pts' : 'wia';

        if (backBtn) {
            const backLabel = RETURN_TO_GAME
                ? '対戦プレビューへ戻る'
                : (RETURN_TO_MATRIX ? '星取表へ戻る' : 'HOMEへ戻る');
            const labelSpan = backBtn.querySelector('span:last-child');
            if (labelSpan) {
                labelSpan.textContent = backLabel;
            }
            backBtn.setAttribute('aria-label', backLabel);
        }

        const isFut = !isEmpress && game['リーグ'] === 'フューチャー';
        const status = getGameStatus(game);

        if (stripe) stripe.classList.toggle('is-future', isFut);
        if (topBadges) {
            const divHtml = isEmpress
                ? `<span class="mc-div-badge is-empress">皇后杯${game.empress_round ? ' ' + esc(game.empress_round) : ''}</span>`
                : `<span class="mc-div-badge ${isFut ? 'is-future' : 'is-premier'}">${isFut ? 'FUTURE' : 'PREMIER'}</span>`;
            topBadges.innerHTML = divHtml + renderStatusBadgeHtml(status, Boolean(game['is_provisional']), Boolean(getHalftimeEntry(game)));
        }

        backdrop.hidden = false;
        document.body.style.overflow = 'hidden';

        if (status === 'final') {
            renderDetailShell(game, null, true);
            if (isEmpress) {
                loadEmpressDetailsLazy().then(allDetails => {
                    if (ACTIVE_GAME !== game) return;
                    const detail = allDetails[game.empress_game_id] || null;
                    renderDetailShell(game, detail, false);
                });
            } else {
                loadGameDetailsLazy().then(allDetails => {
                    if (ACTIVE_GAME !== game) return;
                    const detail = allDetails[makeGameKey(game)] || null;
                    renderDetailShell(game, detail, false);
                });
            }
        } else {
            renderDetailShell(game, null, false);
        }

        if (typeof window.trackGaEvent === 'function') {
            window.trackGaEvent('match_center_open', {
                league_div: isFut ? 'future' : 'premier',
                status,
                game: `${game['試合日']} ${game['HOME']} vs ${game['AWAY']}`
            });
        }
    }

    function closeMatchDetailModal() {
        const backdrop = document.getElementById('mc-detail-backdrop');
        if (!backdrop || backdrop.hidden) return;
        backdrop.hidden = true;
        const matrixBackdrop = document.getElementById('mc-matrix-backdrop');
        const calBackdrop = document.getElementById('mc-cal-backdrop');
        const otherModalOpen = (matrixBackdrop && !matrixBackdrop.hidden) || (calBackdrop && !calBackdrop.hidden);
        if (!otherModalOpen) {
            document.body.style.overflow = '';
        }
        ACTIVE_GAME = null;
        RETURN_TO_GAME = null;
        RETURN_TO_MATRIX = false;
    }

    function handleModalBack() {
        if (RETURN_TO_GAME) {
            const prev = RETURN_TO_GAME;
            RETURN_TO_GAME = null;
            openMatchDetailModal(prev);
            return;
        }
        closeMatchDetailModal();
    }

    function safeExtUrl(url) {
        if (typeof window.safeHttpUrl === 'function') return window.safeHttpUrl(url);
        const s = String(url || '').trim();
        return /^https?:\/\//i.test(s) ? s : '';
    }

    function buildDetailHeroHtml(opts) {
        const {
            leftFull, rightFull,
            leftNick, rightNick,
            leftLogo, rightLogo,
            leftSub, rightSub,
            leftIsWL = true, rightIsWL = true,
            leftDiv = 'premier', rightDiv = 'premier',
            game = null,
            showJumpBtn = false,
            snsSlotPrefix = 'mc-detail'
        } = opts;

        const isEmpress = Boolean(game && game.is_empress_cup);
        const status = game ? getGameStatus(game) : 'vs';
        const htEntry = (game && status !== 'final') ? getHalftimeEntry(game) : null;

        let metaRowHtml = '';
        if (game) {
            const dtHtml = `${esc(game['試合日'])}${fmtDow(game['曜日'])}${game['開始時間'] ? ' | ' + esc(game['開始時間']) : ''}`;
            const venueStr = [game['会場名'], game['開催都市']].filter(Boolean).join(' · ');
            metaRowHtml = `
                <div class="mc-detail-meta-row">
                    <span class="mc-detail-meta-date">${dtHtml}</span>
                    ${venueStr ? `<span>${esc(venueStr)}</span>` : ''}
                </div>
            `;
        }

        let centerHtml = '';
        if (!game) {
            centerHtml = `<span class="mc-detail-vs-badge">VS</span>`;
        } else if (status === 'final') {
            const hs = Number(game['HOME得点']);
            const as = Number(game['AWAY得点']);
            const hWin = !Number.isNaN(hs) && !Number.isNaN(as) && hs > as;
            const aWin = !Number.isNaN(hs) && !Number.isNaN(as) && as > hs;
            centerHtml = `
                <div class="mc-detail-score-pair">
                    <span class="mc-detail-score-num${hWin ? ' is-winner' : ''}">${Number.isNaN(hs) ? '-' : hs}</span>
                    <span class="mc-detail-score-sep">-</span>
                    <span class="mc-detail-score-num${aWin ? ' is-winner' : ''}">${Number.isNaN(as) ? '-' : as}</span>
                </div>
                <span class="mc-detail-team-sub">試合結果</span>
            `;
        } else if (htEntry) {
            const htClock = formatHalftimeClock(htEntry.recorded_at);
            centerHtml = `
                <div class="mc-detail-ht-badges">
                    <span class="mc-status-badge is-ht-live"><span class="mc-ht-live-dot" aria-hidden="true"></span>試合中</span>
                    <span class="mc-ht-pill is-detail">前半終了時点スコア</span>
                </div>
                <div class="mc-detail-score-pair is-ht">
                    <span class="mc-detail-score-num">${htEntry.home_score}</span>
                    <span class="mc-detail-score-sep">-</span>
                    <span class="mc-detail-score-num">${htEntry.away_score}</span>
                </div>
                <div class="mc-detail-ht-notes">
                    <span class="mc-detail-ht-note">試合終了後に最終スコアへ更新</span>
                    ${htClock ? `<span class="mc-detail-ht-time">${esc(htClock)} 記録</span>` : ''}
                </div>
            `;
        } else if (status === 'live') {
            centerHtml = `
                <span class="mc-status-badge is-ht-live"><span class="mc-ht-live-dot" aria-hidden="true"></span>試合中</span>
                <span class="mc-detail-tipoff">${esc(game['開始時間'] || 'TBD')}</span>
                <span class="mc-detail-team-sub">ティップオフ</span>
            `;
        } else {
            centerHtml = `
                <span class="mc-detail-preview-badge">対戦プレビュー</span>
                <span class="mc-detail-tipoff">${esc(game['開始時間'] || 'TBD')}</span>
                <span class="mc-detail-team-sub">ティップオフ</span>
            `;
        }

        const extBtns = [];
        if (game) {
            const ticketUrl = safeExtUrl(game['チケットURL']);
            const liveUrl = safeExtUrl(game['ライブ配信URL']);
            const vodUrl = safeExtUrl(game['見逃し配信URL']);
            if (status !== 'final' && ticketUrl) {
                extBtns.push(`<a href="${esc(ticketUrl)}" target="_blank" rel="noopener noreferrer" class="mc-detail-ext-btn">観戦チケット ↗</a>`);
            }
            if (status !== 'final' && liveUrl) {
                extBtns.push(`<a href="${esc(liveUrl)}" target="_blank" rel="noopener noreferrer" class="mc-detail-ext-btn is-live">バスケットLIVE ↗</a>`);
            }
            if (status === 'final' && (vodUrl || liveUrl)) {
                extBtns.push(`<a href="${esc(vodUrl || liveUrl)}" target="_blank" rel="noopener noreferrer" class="mc-detail-ext-btn is-live">見逃し配信（バスケットLIVE）↗</a>`);
            }
            if (isEmpress && game['公式URL']) {
                const offUrl = safeExtUrl(game['公式URL']);
                if (offUrl) {
                    extBtns.push(`<a href="${esc(offUrl)}" target="_blank" rel="noopener noreferrer" class="mc-detail-ext-btn">JBA大会公式ページ ↗</a>`);
                }
            }
        }
        if (showJumpBtn && (!isEmpress || (leftIsWL && rightIsWL))) {
            extBtns.push(`<button type="button" id="mc-jump-preview-btn" class="mc-detail-ext-btn is-preview-jump">対戦予習・見どころを見る →</button>`);
        }

        const renderSnsSlot = (teamName, slotId, isWL) => {
            if (!isWL) return '';
            const inner = (window.WLeagueTeamSns && typeof window.WLeagueTeamSns.renderTeamSnsLinksHtml === 'function')
                ? window.WLeagueTeamSns.renderTeamSnsLinksHtml(teamName, { compact: true })
                : '';
            return `<div id="${slotId}" class="mc-detail-team-sns">${inner}</div>`;
        };

        const renderDetailTeamNameHtml = (full, nick, isWL, tDiv) => isWL
            ? `<div class="mc-detail-team-name tp-team-trigger" data-tp-team="${esc(full)}" data-tp-div="${esc(tDiv)}" title="${esc(nick)} のチーム紹介を見る">${esc(nick)}</div>`
            : `<div class="mc-detail-team-name is-non-wleague">${esc(nick)}</div>`;

        return `
            <div class="mc-detail-hero">
                ${metaRowHtml}
                <div class="mc-detail-scoreboard">
                    <div class="mc-detail-team">
                        ${leftLogo}
                        ${renderDetailTeamNameHtml(leftFull, leftNick, leftIsWL, leftDiv)}
                        ${leftSub ? `<div class="mc-detail-team-sub">${esc(leftSub)}</div>` : ''}
                        ${renderSnsSlot(leftFull, `${snsSlotPrefix}-left-sns`, leftIsWL)}
                    </div>
                    <div class="mc-detail-center">
                        ${centerHtml}
                    </div>
                    <div class="mc-detail-team">
                        ${rightLogo}
                        ${renderDetailTeamNameHtml(rightFull, rightNick, rightIsWL, rightDiv)}
                        ${rightSub ? `<div class="mc-detail-team-sub">${esc(rightSub)}</div>` : ''}
                        ${renderSnsSlot(rightFull, `${snsSlotPrefix}-right-sns`, rightIsWL)}
                    </div>
                </div>
                ${extBtns.length > 0 ? `<div class="mc-detail-actions">${extBtns.join('')}</div>` : ''}
            </div>
        `;
    }

    function renderDetailShell(game, detail, isLoading) {
        const body = document.getElementById('mc-detail-body');
        if (!body) return;

        const isEmpress = Boolean(game.is_empress_cup);
        const isFut = !isEmpress && game['リーグ'] === 'フューチャー';
        const divKey = isFut ? 'future' : 'premier';
        const homeIsWL = isEmpress ? Boolean(game.home_is_w_league) : true;
        const awayIsWL = isEmpress ? Boolean(game.away_is_w_league) : true;
        const homeDivAttr = (isEmpress && game.home_div) ? game.home_div : divKey;
        const awayDivAttr = (isEmpress && game.away_div) ? game.away_div : divKey;
        const status = getGameStatus(game);
        const homeFull = game['HOME正式名'] || game['HOME'] || '';
        const awayFull = game['AWAY正式名'] || game['AWAY'] || '';
        const homeNick = getTeamNick(homeFull);
        const awayNick = getTeamNick(awayFull);
        const { teamObjMap, rankMap } = buildTeamMaps();
        const homeObj = homeIsWL ? teamObjMap[homeFull] : null;
        const awayObj = awayIsWL ? teamObjMap[awayFull] : null;
        const homeLogo = homeIsWL ? getTeamLogo(homeObj || homeFull) : '';
        const awayLogo = awayIsWL ? getTeamLogo(awayObj || awayFull) : '';
        const homeRank = (!isEmpress && homeIsWL) ? rankMap[homeFull] : null;
        const awayRank = (!isEmpress && awayIsWL) ? rankMap[awayFull] : null;

        // 本体コンテンツ
        let contentSectionsHtml = '';
        let h2hGames = [];
        const empressNoteHtml = isEmpress
            ? `<p class="mc-empress-pbp-note">※ 皇后杯はPBP非公開のため、Q別スコア・チーム比較・BOXSCOREのみ表示（WIA+は対象外）</p>`
            : '';
        if (status === 'final') {
            if (isLoading) {
                contentSectionsHtml = `<div class="mc-loading-note">試合詳細データを読み込んでいます...</div>`;
            } else {
                contentSectionsHtml = empressNoteHtml
                    + renderQuarterSectionHtml(game, detail, homeLogo, awayLogo, homeNick, awayNick)
                    + (isEmpress ? renderTeamCompareSectionHtml(detail, homeNick, awayNick) : '')
                    + renderTop3SectionHtml(game, detail, divKey, homeFull, awayFull, homeLogo, awayLogo, homeNick, awayNick)
                    + renderBoxScoreSectionShellHtml(homeLogo, awayLogo, homeNick, awayNick);
            }
        } else if (isEmpress && !(homeIsWL && awayIsWL)) {
            contentSectionsHtml = empressNoteHtml
                + `<div class="mc-loading-note">皇后杯（対 他カテゴリーチーム）の対戦カードです。試合終了後にQ別スコア・チーム比較・BOXSCOREを掲載します。</div>`;
        } else {
            const h2hRes = buildHeadToHeadSection(game, homeFull, awayFull, homeNick, awayNick, teamObjMap);
            h2hGames = h2hRes.games;
            contentSectionsHtml = (isEmpress ? empressNoteHtml : '') + h2hRes.html + renderPreviewCompareHtml(homeObj, awayObj, homeNick, awayNick);
        }

        const heroHtml = buildDetailHeroHtml({
            leftFull: homeFull,
            rightFull: awayFull,
            leftNick: homeNick,
            rightNick: awayNick,
            leftLogo: homeLogo,
            rightLogo: awayLogo,
            leftSub: `HOME${homeRank ? ` · ${homeRank}位` : ''}`,
            rightSub: `AWAY${awayRank ? ` · ${awayRank}位` : ''}`,
            leftIsWL: homeIsWL,
            rightIsWL: awayIsWL,
            leftDiv: homeDivAttr,
            rightDiv: awayDivAttr,
            game,
            showJumpBtn: true,
            snsSlotPrefix: 'mc-detail'
        });

        body.innerHTML = heroHtml + contentSectionsHtml;

        // teams.json 未ロード時の遅延反映
        if (window.WLeagueTeamSns && typeof window.WLeagueTeamSns.loadTeamsMaster === 'function') {
            window.WLeagueTeamSns.loadTeamsMaster().then(() => {
                const homeSlot = document.getElementById('mc-detail-left-sns');
                const awaySlot = document.getElementById('mc-detail-right-sns');
                if (homeSlot && !homeSlot.innerHTML) {
                    homeSlot.innerHTML = window.WLeagueTeamSns.renderTeamSnsLinksHtml(homeFull, { compact: true });
                }
                if (awaySlot && !awaySlot.innerHTML) {
                    awaySlot.innerHTML = window.WLeagueTeamSns.renderTeamSnsLinksHtml(awayFull, { compact: true });
                }
            });
        }

        // 対戦予習タブへのジャンプ
        const jumpBtn = document.getElementById('mc-jump-preview-btn');
        if (jumpBtn) {
            jumpBtn.addEventListener('click', () => {
                closeMatchDetailModal();
                const st = getAppState();
                if (typeof window.applyLeagueDivision === 'function' && st?.league !== divKey) {
                    window.applyLeagueDivision(divKey);
                }
                if (typeof window.switchTab === 'function') {
                    window.switchTab('tab-fanzone');
                }
                const selA = document.getElementById('matchup-team-a');
                const selB = document.getElementById('matchup-team-b');
                if (selA && selB) {
                    selA.value = homeFull;
                    selB.value = awayFull;
                    if (typeof window.renderFanZoneMatchup === 'function') window.renderFanZoneMatchup();
                }
                setTimeout(() => {
                    const sec = document.getElementById('fanzone-matchup-section');
                    if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 80);
            });
        }

        // 部門タブと選手クリックイベント
        bindTop3Interactions(game, detail, divKey, homeFull, awayFull, homeLogo, awayLogo, homeNick, awayNick);

        // Boxスコア表示トグル＆チームタブ切替
        bindBoxScoreInteractions(game, detail, divKey, homeFull, awayFull);

        // 今季直接対戦カードクリック → 過去試合のFINAL詳細ビューへ遷移
        if (h2hGames.length > 0) {
            body.querySelectorAll('[data-mc-h2h-idx]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const idx = parseInt(btn.dataset.mcH2hIdx, 10);
                    const pastGame = h2hGames[idx];
                    if (pastGame) {
                        openMatchDetailModal(pastGame, { returnToGame: game });
                    }
                });
            });
        }
    }

    function renderQuarterSectionHtml(game, detail, homeLogo, awayLogo, homeNick, awayNick) {
        const q = detail && detail.q;
        if (!q || !Array.isArray(q.labels) || !q.labels.length) {
            return `
                <section class="mc-section-block">
                    <div class="mc-block-head">
                        <h3 class="mc-block-title">クォーター別得点</h3>
                    </div>
                    <div class="mc-loading-note">この試合のクォーター別得点データは準備中です。</div>
                </section>
            `;
        }

        const hs = Number(game['HOME得点']);
        const as = Number(game['AWAY得点']);
        const hWin = !Number.isNaN(hs) && !Number.isNaN(as) && hs > as;
        const aWin = !Number.isNaN(hs) && !Number.isNaN(as) && as > hs;

        const ths = q.labels.map(lbl => `<th>${esc(lbl)}</th>`).join('');
        const homeCells = q.home.map((v, i) => {
            const lead = v > (q.away[i] ?? -1);
            return `<td class="mc-q-val${lead ? ' is-q-lead' : ''}">${v}</td>`;
        }).join('');
        const awayCells = q.away.map((v, i) => {
            const lead = v > (q.home[i] ?? -1);
            return `<td class="mc-q-val${lead ? ' is-q-lead' : ''}">${v}</td>`;
        }).join('');

        const verticalRowsHtml = q.labels.map((lbl, i) => {
            const hv = q.home[i] ?? 0;
            const av = q.away[i] ?? 0;
            return `
                <tr>
                    <td class="is-q-col">${esc(lbl)}</td>
                    <td class="mc-q-val${hv > av ? ' is-q-lead' : ''}">${hv}</td>
                    <td class="mc-q-val${av > hv ? ' is-q-lead' : ''}">${av}</td>
                </tr>
            `;
        }).join('');

        return `
            <section class="mc-section-block">
                <div class="mc-block-head">
                    <h3 class="mc-block-title">クォーター別得点</h3>
                    <span class="mc-block-sub">Quarter-by-Quarter</span>
                </div>
                <div class="mc-quarter-table-wrap">
                    <table class="mc-quarter-table mc-quarter-table--wide">
                        <thead>
                            <tr>
                                <th class="is-team-col">TEAM</th>
                                ${ths}
                                <th>TOT</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr>
                                <td class="is-team-col">
                                    <span class="mc-q-team-cell">${homeLogo}<span>${esc(homeNick)}</span></span>
                                </td>
                                ${homeCells}
                                <td class="mc-q-tot${hWin ? ' is-winner' : ''}">${Number.isNaN(hs) ? '-' : hs}</td>
                            </tr>
                            <tr>
                                <td class="is-team-col">
                                    <span class="mc-q-team-cell">${awayLogo}<span>${esc(awayNick)}</span></span>
                                </td>
                                ${awayCells}
                                <td class="mc-q-tot${aWin ? ' is-winner' : ''}">${Number.isNaN(as) ? '-' : as}</td>
                            </tr>
                        </tbody>
                    </table>
                    <table class="mc-quarter-table mc-quarter-table--vertical">
                        <thead>
                            <tr>
                                <th class="is-q-col">Q</th>
                                <th><span class="mc-q-team-cell">${homeLogo}<span>${esc(homeNick)}</span></span></th>
                                <th><span class="mc-q-team-cell">${awayLogo}<span>${esc(awayNick)}</span></span></th>
                            </tr>
                        </thead>
                        <tbody>
                            ${verticalRowsHtml}
                            <tr class="is-tot-row">
                                <td class="is-q-col">TOT</td>
                                <td class="mc-q-tot${hWin ? ' is-winner' : ''}">${Number.isNaN(hs) ? '-' : hs}</td>
                                <td class="mc-q-tot${aWin ? ' is-winner' : ''}">${Number.isNaN(as) ? '-' : as}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </section>
        `;
    }

    function buildHeadToHeadSection(currentGame, homeFull, awayFull, homeNick, awayNick, teamObjMap, options = {}) {
        const allSched = Array.isArray(options.schedule) ? options.schedule : getSchedule();
        const pastGames = allSched
            .filter(g => {
                if (!g || !g['実施済']) return false;
                const gh = g['HOME正式名'] || g['HOME'] || '';
                const ga = g['AWAY正式名'] || g['AWAY'] || '';
                return (gh === homeFull && ga === awayFull) || (gh === awayFull && ga === homeFull);
            })
            .sort((a, b) => String(a['試合日'] || '').localeCompare(String(b['試合日'] || '')));

        if (pastGames.length === 0) {
            if (options.emptyAsSection) {
                return {
                    games: [],
                    html: `
                        <section class="mc-section-block">
                            <div class="mc-block-head">
                                <h3 class="mc-block-title">今季直接対戦</h3>
                                <span class="mc-block-sub">Head-to-Head</span>
                            </div>
                            <div class="mc-h2h-empty-box">今季の直接対戦はまだありません</div>
                        </section>
                    `
                };
            }
            return {
                games: [],
                html: `
                    <div class="mc-h2h-first-pill">
                        <span class="mc-h2h-first-tag">HEAD-TO-HEAD</span>
                        <span>今季初対戦</span>
                    </div>
                `
            };
        }

        let homeTeamWins = 0;
        let awayTeamWins = 0;
        pastGames.forEach(pg => {
            const gh = pg['HOME正式名'] || pg['HOME'] || '';
            const hs = Number(pg['HOME得点']);
            const as = Number(pg['AWAY得点']);
            if (Number.isNaN(hs) || Number.isNaN(as) || hs === as) return;
            const winnerFull = hs > as ? gh : (pg['AWAY正式名'] || pg['AWAY'] || '');
            if (winnerFull === homeFull) homeTeamWins++;
            else if (winnerFull === awayFull) awayTeamWins++;
        });

        const gamesHtml = pastGames.map((pg, idx) => {
            const pHomeFull = pg['HOME正式名'] || pg['HOME'] || '';
            const pAwayFull = pg['AWAY正式名'] || pg['AWAY'] || '';
            const pHomeNick = getTeamNick(pHomeFull);
            const pAwayNick = getTeamNick(pAwayFull);
            const pHomeLogo = getTeamLogo(teamObjMap[pHomeFull] || pHomeFull);
            const pAwayLogo = getTeamLogo(teamObjMap[pAwayFull] || pAwayFull);
            const hs = Number(pg['HOME得点']);
            const as = Number(pg['AWAY得点']);
            const hWin = !Number.isNaN(hs) && !Number.isNaN(as) && hs > as;
            const aWin = !Number.isNaN(hs) && !Number.isNaN(as) && as > hs;
            const dateTxt = `${pg['試合日']}(${pg['曜日'] || ''})`;
            const dateHtml = `${esc(pg['試合日'])}${fmtDow(pg['曜日'])}`;
            const venueTxt = (pg['会場名'] || '').replace(/（.*?）$/, '');

            return `
                <button type="button" class="mc-h2h-game-btn" data-mc-h2h-idx="${idx}"
                    data-mc-h2h-date="${esc(pg['試合日'] || '')}"
                    data-mc-h2h-home="${esc(pHomeFull)}"
                    data-mc-h2h-away="${esc(pAwayFull)}"
                    title="${esc(dateTxt)} ${esc(pHomeNick)} vs ${esc(pAwayNick)} の試合詳細を見る">
                    <div class="mc-h2h-game-meta">
                        <span class="mc-h2h-game-date">${dateHtml}</span>
                        ${venueTxt ? `<span class="mc-h2h-game-venue">${esc(venueTxt)}</span>` : ''}
                    </div>
                    <div class="mc-h2h-game-main">
                        <span class="mc-h2h-side is-home${hWin ? ' is-winner' : ''}">
                            <span class="mc-h2h-side-name">${esc(pHomeNick)}</span>
                            ${pHomeLogo}
                        </span>
                        <span class="mc-h2h-score">
                            <span class="${hWin ? 'is-winner' : ''}">${Number.isNaN(hs) ? '-' : hs}</span>
                            <span>-</span>
                            <span class="${aWin ? 'is-winner' : ''}">${Number.isNaN(as) ? '-' : as}</span>
                        </span>
                        <span class="mc-h2h-side is-away${aWin ? ' is-winner' : ''}">
                            ${pAwayLogo}
                            <span class="mc-h2h-side-name">${esc(pAwayNick)}</span>
                        </span>
                        <span class="mc-h2h-cta">詳細 →</span>
                    </div>
                </button>
            `;
        }).join('');

        return {
            games: pastGames,
            html: `
                <section class="mc-section-block">
                    <div class="mc-block-head">
                        <h3 class="mc-block-title">今季直接対戦</h3>
                        <span class="mc-block-sub">Head-to-Head · 試合タップで詳細へ</span>
                    </div>
                    <div class="mc-h2h-card-wrap">
                        <div class="mc-h2h-summary">
                            <span class="mc-h2h-sum-team">${esc(homeNick)}</span>
                            <span class="mc-h2h-sum-record">
                                <span class="${homeTeamWins > awayTeamWins ? 'is-lead' : ''}">${homeTeamWins}勝</span>
                                <span> - </span>
                                <span class="${awayTeamWins > homeTeamWins ? 'is-lead' : ''}">${awayTeamWins}勝</span>
                            </span>
                            <span class="mc-h2h-sum-team">${esc(awayNick)}</span>
                        </div>
                        <div class="mc-h2h-list">
                            ${gamesHtml}
                        </div>
                    </div>
                </section>
            `
        };
    }

    function renderPreviewCompareHtml(homeObj, awayObj, homeNick, awayNick) {
        if (!homeObj || !awayObj) {
            return `
                <section class="mc-section-block">
                    <div class="mc-block-head">
                        <h3 class="mc-block-title">対戦プレビュー</h3>
                    </div>
                    <div class="mc-loading-note">「対戦予習・見どころを見る」ボタンから詳しいチーム比較・注目選手を確認できます。</div>
                </section>
            `;
        }

        const fmt1 = (v) => (v != null && !Number.isNaN(Number(v))) ? Number(v).toFixed(1) : '-';

        const rows = [
            {
                label: '今季成績',
                l: `${homeObj['勝利'] ?? 0}勝${homeObj['敗戦'] ?? 0}敗`,
                r: `${awayObj['勝利'] ?? 0}勝${awayObj['敗戦'] ?? 0}敗`,
                lv: Number(homeObj['勝利'] || 0) - Number(homeObj['敗戦'] || 0),
                rv: Number(awayObj['勝利'] || 0) - Number(awayObj['敗戦'] || 0),
                higherBetter: true
            },
            {
                label: '平均得点',
                l: fmt1(homeObj['得点']),
                r: fmt1(awayObj['得点']),
                lv: Number(homeObj['得点'] || 0),
                rv: Number(awayObj['得点'] || 0),
                higherBetter: true
            },
            {
                label: '平均失点',
                l: fmt1(homeObj['失点']),
                r: fmt1(awayObj['失点']),
                lv: Number(homeObj['失点'] || 0),
                rv: Number(awayObj['失点'] || 0),
                higherBetter: false
            },
            {
                label: '得失点差',
                l: `${Number(homeObj['得失点差'] || 0) >= 0 ? '+' : ''}${fmt1(homeObj['得失点差'])}`,
                r: `${Number(awayObj['得失点差'] || 0) >= 0 ? '+' : ''}${fmt1(awayObj['得失点差'])}`,
                lv: Number(homeObj['得失点差'] || 0),
                rv: Number(awayObj['得失点差'] || 0),
                higherBetter: true
            }
        ];

        const rowsHtml = rows.map(row => {
            const lBetter = row.higherBetter ? row.lv > row.rv : row.lv < row.rv;
            const rBetter = row.higherBetter ? row.rv > row.lv : row.rv < row.lv;
            return `
                <div class="mc-cmp-row">
                    <div class="mc-cmp-val is-left${lBetter ? ' is-better' : ''}">${esc(row.l)}</div>
                    <div class="mc-cmp-label">${esc(row.label)}</div>
                    <div class="mc-cmp-val is-right${rBetter ? ' is-better' : ''}">${esc(row.r)}</div>
                </div>
            `;
        }).join('');

        return `
            <section class="mc-section-block">
                <div class="mc-block-head">
                    <h3 class="mc-block-title">今季チーム成績 比較</h3>
                    <span class="mc-block-sub">${esc(homeNick)} vs ${esc(awayNick)}</span>
                </div>
                <div class="mc-preview-compare">
                    ${rowsHtml}
                </div>
            </section>
        `;
    }

    function renderTeamCompareSectionHtml(detail, homeNick, awayNick) {
        const list = Array.isArray(detail?.team_compare) ? detail.team_compare : [];
        if (!list.length) return '';
        const rowsHtml = list.map(row => `
            <div class="mc-cmp-row">
                <div class="mc-cmp-val is-left">${esc(row.home)}</div>
                <div class="mc-cmp-label">${esc(row.label)}</div>
                <div class="mc-cmp-val is-right">${esc(row.away)}</div>
            </div>
        `).join('');
        return `
            <section class="mc-section-block">
                <div class="mc-block-head">
                    <h3 class="mc-block-title">チーム比較</h3>
                    <span class="mc-block-sub">${esc(homeNick)} vs ${esc(awayNick)}</span>
                </div>
                <div class="mc-preview-compare">
                    ${rowsHtml}
                </div>
            </section>
        `;
    }

    function getTop3Data(game, detail, divKey, homeFull, awayFull) {
        if (detail && detail.top3 && detail.top3.home && detail.top3.away) {
            return detail.top3;
        }
        return {
            home: computeFallbackTop3ForTeam(divKey, game['試合日'], homeFull),
            away: computeFallbackTop3ForTeam(divKey, game['試合日'], awayFull)
        };
    }

    function renderTop3GridInner(top3Data, catKey, homeLogo, awayLogo, homeNick, awayNick, clickableSides = { home: true, away: true }) {
        const catMeta = CATEGORIES.find(c => c.key === catKey) || CATEGORIES[0];
        const buildCard = (side, teamLogo, teamNick) => {
            const isClickable = Boolean(clickableSides[side]);
            const items = (top3Data[side] && top3Data[side][catKey]) ? top3Data[side][catKey] : [];
            const listHtml = items.length
                ? `<ul class="mc-top3-list">${items.map((item, idx) => {
                    const valText = catMeta.isFloat ? Number(item.val).toFixed(1) : String(item.val);
                    const inner = `
                        <span class="mc-top3-left">
                            <span class="mc-rank-badge top5-rank-badge rank-${idx + 1} is-r${idx + 1}">${idx + 1}</span>
                            <span class="mc-player-no">#${esc(item.no || '-')}</span>
                            <span class="mc-player-name">${esc(item.name)}</span>
                        </span>
                        <span class="mc-top3-val">${esc(valText)}<span class="mc-val-unit">${esc(catMeta.unit)}</span></span>
                    `;
                    return isClickable
                        ? `<li><button type="button" class="mc-top3-item" data-mc-player="${esc(item.name)}" title="${esc(item.name)} の選手プロフィールを見る">${inner}</button></li>`
                        : `<li><div class="mc-top3-item is-static">${inner}</div></li>`;
                }).join('')}</ul>`
                : '<div class="mc-top3-empty">記録なし</div>';

            return `
                <div class="mc-top3-team-card${side === 'away' ? ' is-away' : ''}">
                    <div class="mc-top3-team-head">
                        <span class="mc-top3-team-title">${teamLogo}<span>${esc(teamNick)}</span></span>
                        <span class="mc-detail-team-sub">${side === 'home' ? 'HOME' : 'AWAY'}</span>
                    </div>
                    ${listHtml}
                </div>
            `;
        };

        return buildCard('home', homeLogo, homeNick) + buildCard('away', awayLogo, awayNick);
    }

    function renderTop3SectionHtml(game, detail, divKey, homeFull, awayFull, homeLogo, awayLogo, homeNick, awayNick) {
        const isEmpress = Boolean(game.is_empress_cup);
        const cats = isEmpress ? CATEGORIES.filter(c => c.key !== 'wia') : CATEGORIES;
        const clickableSides = isEmpress
            ? { home: Boolean(game.home_is_w_league), away: Boolean(game.away_is_w_league) }
            : { home: true, away: true };
        const top3Data = getTop3Data(game, detail, divKey, homeFull, awayFull);
        const tabsHtml = cats.map(cat => `
            <button type="button" class="mc-cat-tab${cat.key === ACTIVE_CAT ? ' is-active' : ''}"
                role="tab" aria-selected="${cat.key === ACTIVE_CAT ? 'true' : 'false'}"
                data-mc-cat="${cat.key}">
                ${esc(cat.label)}
            </button>
        `).join('');
        const wimpactBtnHtml = isEmpress ? '' : `
                    <button type="button" class="inline-glossary-link is-wimpact-link mc-wimpact-link" data-open-wimpact="true">
                        独自指標 WIA+ (ウィア・プラス)の詳細はこちら
                    </button>`;

        return `
            <section class="mc-section-block">
                <div class="mc-section-head-row">
                    <div class="mc-block-head">
                        <div class="mc-block-head-text">
                            <h3 class="mc-block-title">この試合のチーム別 TOP3</h3>
                            <span class="mc-block-sub">出場選手のみ対象${(clickableSides.home || clickableSides.away) ? ' · 選手名タップで詳細へ' : ''}</span>
                        </div>
                    </div>
                    ${wimpactBtnHtml}
                </div>
                <div id="mc-cat-tabs" class="mc-cat-tabs" role="tablist" aria-label="主要部門切り替え">
                    ${tabsHtml}
                </div>
                <div id="mc-top3-grid" class="mc-top3-grid">
                    ${renderTop3GridInner(top3Data, ACTIVE_CAT, homeLogo, awayLogo, homeNick, awayNick, clickableSides)}
                </div>
            </section>
        `;
    }

    function bindTop3Interactions(game, detail, divKey, homeFull, awayFull, homeLogo, awayLogo, homeNick, awayNick) {
        const isEmpress = Boolean(game.is_empress_cup);
        const clickableSides = isEmpress
            ? { home: Boolean(game.home_is_w_league), away: Boolean(game.away_is_w_league) }
            : { home: true, away: true };
        const bindPlayerButtons = () => {
            const grid = document.getElementById('mc-top3-grid');
            if (!grid) return;
            grid.querySelectorAll('[data-mc-player]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const pName = btn.dataset.mcPlayer;
                    if (!pName) return;
                    closeMatchDetailModal();
                    if (typeof window.jumpToPlayerAcrossDivisions === 'function') {
                        window.jumpToPlayerAcrossDivisions(pName);
                    }
                });
            });
        };

        const wimpactBtn = document.querySelector('#mc-detail-body [data-open-wimpact]');
        if (wimpactBtn) {
            wimpactBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (typeof window.openWimpactDetailModal === 'function') {
                    window.openWimpactDetailModal();
                }
            });
        }

        const catTabs = document.getElementById('mc-cat-tabs');
        const grid = document.getElementById('mc-top3-grid');
        if (catTabs && grid) {
            const top3Data = getTop3Data(game, detail, divKey, homeFull, awayFull);
            catTabs.querySelectorAll('.mc-cat-tab').forEach(btn => {
                btn.addEventListener('click', () => {
                    const cat = btn.dataset.mcCat;
                    if (!cat || cat === ACTIVE_CAT) return;
                    ACTIVE_CAT = cat;
                    catTabs.querySelectorAll('.mc-cat-tab').forEach(t => {
                        const act = t.dataset.mcCat === cat;
                        t.classList.toggle('is-active', act);
                        t.setAttribute('aria-selected', act ? 'true' : 'false');
                    });
                    grid.innerHTML = renderTop3GridInner(top3Data, cat, homeLogo, awayLogo, homeNick, awayNick, clickableSides);
                    bindPlayerButtons();
                });
            });
        }
        bindPlayerButtons();
    }

    // -------------------------------------------------------------------------
    // Boxスコア（チーム別ボックススコア展開表示）
    // -------------------------------------------------------------------------
    function renderBoxScoreSectionShellHtml(homeLogo, awayLogo, homeNick, awayNick) {
        return `
            <section class="mc-section-block mc-boxscore-section">
                <div class="mc-boxscore-toggle-wrap">
                    <button type="button" id="mc-boxscore-toggle-btn" class="mc-boxscore-toggle-btn" aria-expanded="false" aria-controls="mc-boxscore-panel">
                        <span id="mc-boxscore-toggle-label">Boxスコアを表示</span>
                        <span class="mc-boxscore-chevron" aria-hidden="true">▾</span>
                    </button>
                </div>
                <div id="mc-boxscore-panel" class="mc-boxscore-panel" hidden>
                    <div class="mc-block-head">
                        <h3 class="mc-block-title">Boxスコア</h3>
                        <span class="mc-block-sub">選手名タップで詳細へ</span>
                    </div>
                    <div id="mc-box-team-tabs" class="mc-box-team-tabs" role="tablist" aria-label="Boxスコア チーム切り替え">
                        <button type="button" class="mc-box-team-tab is-active" role="tab" aria-selected="true" data-box-side="home">
                            ${homeLogo}<span>${esc(homeNick)} (HOME)</span>
                        </button>
                        <button type="button" class="mc-box-team-tab" role="tab" aria-selected="false" data-box-side="away">
                            ${awayLogo}<span>${esc(awayNick)} (AWAY)</span>
                        </button>
                    </div>
                    <div id="mc-box-table-host"></div>
                </div>
            </section>
        `;
    }

    function collectTeamBoxScoreRows(divKey, dateStr, teamFull) {
        const bundle = getBundle();
        const players = (bundle && bundle[divKey]?.players) ? bundle[divKey].players : [];
        const rows = [];

        players.forEach(p => {
            if (p['チーム名'] !== teamFull) return;
            const lg = (p['試合ログ'] || []).find(l => l['試合日'] === dateStr && l['出場フラグ']);
            if (!lg) return;
            rows.push({
                name: p['選手名'] || '',
                no: String(p['背番号'] || ''),
                starter: Boolean(lg['先発']),
                min: String(lg['出場時間'] || '0:00'),
                minNum: Number(lg['出場時間_分'] || 0),
                pts: Number(lg['ポイント'] || 0),
                p2m: Number(lg['2P_成功'] || 0),
                p2a: Number(lg['2P_試投'] || 0),
                p3m: Number(lg['3P_成功'] || 0),
                p3a: Number(lg['3P_試投'] || 0),
                ftm: Number(lg['FT_成功'] || 0),
                fta: Number(lg['FT_試投'] || 0),
                orb: Number(lg['オフェンスリバウンド数'] || 0),
                drb: Number(lg['ディフェンスリバウンド数'] || 0),
                reb: Number(lg['トータルリバウンド数'] || 0),
                ast: Number(lg['アシスト数'] || 0),
                stl: Number(lg['スティール数'] || 0),
                blk: Number(lg['ブロック数'] || 0),
                to: Number(lg['ターンオーバー数'] || 0),
                pf: Number(lg['ファウル数'] || 0),
                wia: lg['W_IMPACT'] != null ? Number(lg['W_IMPACT']) : null
            });
        });

        rows.sort((a, b) => {
            if (a.starter !== b.starter) return a.starter ? -1 : 1;
            if (b.minNum !== a.minNum) return b.minNum - a.minNum;
            const na = parseInt(a.no.replace(/\D/g, ''), 10) || 999;
            const nb = parseInt(b.no.replace(/\D/g, ''), 10) || 999;
            return na - nb;
        });

        return rows;
    }

    function collectEmpressBoxScoreRows(detail, side) {
        const raw = (detail && detail.boxscore && Array.isArray(detail.boxscore[side]))
            ? detail.boxscore[side]
            : [];
        return raw.filter(r => !r.dnp).map(r => ({
            name: r.name || '',
            no: String(r.no || ''),
            starter: Boolean(r.starter),
            min: String(r.min || '0:00'),
            pts: Number(r.pts || 0),
            p2m: Number(r.p2m || 0),
            p2a: Number(r.p2a || 0),
            p3m: Number(r.p3m || 0),
            p3a: Number(r.p3a || 0),
            ftm: Number(r.ftm || 0),
            fta: Number(r.fta || 0),
            orb: Number(r.orb || 0),
            drb: Number(r.drb || 0),
            reb: Number(r.reb || 0),
            ast: Number(r.ast || 0),
            stl: Number(r.stl || 0),
            blk: Number(r.blk || 0),
            to: Number(r.to || 0),
            pf: Number(r.pf || 0),
            wia: null
        }));
    }

    function renderBoxScoreTableHtml(rows, options = {}) {
        const hideWia = Boolean(options.hideWia);
        const allowPlayerClick = options.allowPlayerClick !== false;
        if (!rows.length) {
            return '<div class="mc-loading-note">この試合のBoxスコアデータが見つかりませんでした。</div>';
        }

        const tot = rows.reduce((acc, r) => {
            acc.pts += r.pts;
            acc.p2m += r.p2m; acc.p2a += r.p2a;
            acc.p3m += r.p3m; acc.p3a += r.p3a;
            acc.ftm += r.ftm; acc.fta += r.fta;
            acc.orb += r.orb; acc.drb += r.drb;
            acc.reb += r.reb;
            acc.ast += r.ast;
            acc.stl += r.stl;
            acc.blk += r.blk;
            acc.to += r.to;
            acc.pf += r.pf;
            if (r.starter) acc.starterPts += r.pts;
            else acc.benchPts += r.pts;
            return acc;
        }, { pts: 0, p2m: 0, p2a: 0, p3m: 0, p3a: 0, ftm: 0, fta: 0, orb: 0, drb: 0, reb: 0, ast: 0, stl: 0, blk: 0, to: 0, pf: 0, starterPts: 0, benchPts: 0 });

        const bodyRows = rows.map(r => {
            const playerInner = `
                <span class="mc-box-no">#${esc(r.no || '-')}</span>
                <span class="mc-box-player-name">${esc(r.name)}${r.starter ? ' <span class="mc-box-starter" title="スターター">ST</span>' : ''}</span>
            `;
            const playerColHtml = allowPlayerClick
                ? `<button type="button" class="mc-box-player-btn" data-mc-box-player="${esc(r.name)}" title="${esc(r.name)} の選手プロフィールを見る">${playerInner}</button>`
                : `<span class="mc-box-player-btn is-static">${playerInner}</span>`;
            return `
            <tr>
                <td class="is-player-col">${playerColHtml}</td>
                <td>${esc(r.min)}</td>
                <td class="mc-box-pts">${r.pts}</td>
                <td>${r.p2m}-${r.p2a}</td>
                <td>${r.p3m}-${r.p3a}</td>
                <td>${r.ftm}-${r.fta}</td>
                <td>${r.reb}</td>
                <td>${r.ast}</td>
                <td>${r.stl}</td>
                <td>${r.blk}</td>
                <td>${r.to}</td>
                <td>${r.pf}</td>
                ${hideWia ? '' : `<td class="mc-box-wia">${r.wia != null ? r.wia.toFixed(1) : '-'}</td>`}
            </tr>`;
        }).join('');

        const fgm = tot.p2m + tot.p3m;
        const fga = tot.p2a + tot.p3a;
        const fmtPct = (m, a) => (a > 0 ? `${((m / a) * 100).toFixed(1)}%` : '-');
        const pctItems = [
            { label: '2P%', pct: fmtPct(tot.p2m, tot.p2a), ratio: `${tot.p2m}-${tot.p2a}` },
            { label: '3P%', pct: fmtPct(tot.p3m, tot.p3a), ratio: `${tot.p3m}-${tot.p3a}` },
            { label: 'FT%', pct: fmtPct(tot.ftm, tot.fta), ratio: `${tot.ftm}-${tot.fta}` },
            { label: 'FG%', pct: fmtPct(fgm, fga), ratio: `${fgm}-${fga}` }
        ];

        const pctItemsHtml = pctItems.map(item => `
            <div class="mc-box-pct-item">
                <span class="mc-box-pct-label">${item.label}</span>
                <span class="mc-box-pct-val">${item.pct}</span>
                <span class="mc-box-pct-ratio">${item.ratio}</span>
            </div>
        `).join('');

        const p2Pts = tot.p2m * 2;
        const p3Pts = tot.p3m * 3;
        const ftPts = tot.ftm;
        const ptsDenom = tot.pts > 0 ? tot.pts : (p2Pts + p3Pts + ftPts);
        const p2Share = ptsDenom > 0 ? (p2Pts / ptsDenom) * 100 : 0;
        const p3Share = ptsDenom > 0 ? (p3Pts / ptsDenom) * 100 : 0;
        const ftShare = ptsDenom > 0 ? (ftPts / ptsDenom) * 100 : 0;
        const astToVal = tot.to > 0 ? (tot.ast / tot.to).toFixed(2) : (tot.ast > 0 ? '∞' : '-');
        const benchPctStr = ptsDenom > 0 ? `${((tot.benchPts / ptsDenom) * 100).toFixed(1)}%` : '-';

        return `
            <div class="mc-box-table-wrap">
                <table class="mc-box-table">
                    <thead>
                        <tr>
                            <th class="is-player-col">PLAYER</th>
                            <th>MIN</th>
                            <th>PTS</th>
                            <th>2P</th>
                            <th>3P</th>
                            <th>FT</th>
                            <th>REB</th>
                            <th>AST</th>
                            <th>STL</th>
                            <th>BLK</th>
                            <th>TO</th>
                            <th>PF</th>
                            ${hideWia ? '' : '<th>WIA+</th>'}
                        </tr>
                    </thead>
                    <tbody>
                        ${bodyRows}
                        <tr class="is-total-row">
                            <td class="is-player-col">TOTAL</td>
                            <td>-</td>
                            <td>${tot.pts}</td>
                            <td>${tot.p2m}-${tot.p2a}</td>
                            <td>${tot.p3m}-${tot.p3a}</td>
                            <td>${tot.ftm}-${tot.fta}</td>
                            <td>${tot.reb}</td>
                            <td>${tot.ast}</td>
                            <td>${tot.stl}</td>
                            <td>${tot.blk}</td>
                            <td>${tot.to}</td>
                            <td>${tot.pf}</td>
                            ${hideWia ? '' : '<td>-</td>'}
                        </tr>
                    </tbody>
                </table>
            </div>
            <div class="mc-box-scroll-hint">※ 表は横スクロールできます（ST = スターター）</div>
            <div class="mc-box-pct-card" aria-label="チームシュート成功率・チーム補足スタッツ">
                <div class="mc-box-pct-head">
                    <span class="mc-box-pct-title">TEAM PERCENTAGES</span>
                    <span class="mc-box-pct-sub">チーム成功率（成功-試投）</span>
                </div>
                <div class="mc-box-pct-grid">
                    ${pctItemsHtml}
                </div>
                <div class="mc-box-mix-block" aria-label="得点構成比">
                    <div class="mc-box-mix-head">
                        <span class="mc-box-reb-title">SCORING MIX</span>
                        <span class="mc-box-pct-sub">得点構成比（2P / 3P / FT）</span>
                    </div>
                    <div class="mc-box-mix-bar" role="img" aria-label="2P ${p2Share.toFixed(1)}%、3P ${p3Share.toFixed(1)}%、FT ${ftShare.toFixed(1)}%">
                        <span class="mc-box-mix-seg is-2p" style="width:${p2Share.toFixed(2)}%"></span>
                        <span class="mc-box-mix-seg is-3p" style="width:${p3Share.toFixed(2)}%"></span>
                        <span class="mc-box-mix-seg is-ft" style="width:${ftShare.toFixed(2)}%"></span>
                    </div>
                    <div class="mc-box-mix-grid">
                        <div class="mc-box-mix-item">
                            <span class="mc-box-mix-label"><span class="mc-box-mix-dot is-2p"></span>2P</span>
                            <span class="mc-box-mix-val">${ptsDenom > 0 ? `${p2Share.toFixed(1)}%` : '-'}</span>
                            <span class="mc-box-mix-pts">${p2Pts}点</span>
                        </div>
                        <div class="mc-box-mix-item">
                            <span class="mc-box-mix-label"><span class="mc-box-mix-dot is-3p"></span>3P</span>
                            <span class="mc-box-mix-val">${ptsDenom > 0 ? `${p3Share.toFixed(1)}%` : '-'}</span>
                            <span class="mc-box-mix-pts">${p3Pts}点</span>
                        </div>
                        <div class="mc-box-mix-item">
                            <span class="mc-box-mix-label"><span class="mc-box-mix-dot is-ft"></span>FT</span>
                            <span class="mc-box-mix-val">${ptsDenom > 0 ? `${ftShare.toFixed(1)}%` : '-'}</span>
                            <span class="mc-box-mix-pts">${ftPts}点</span>
                        </div>
                    </div>
                </div>
                <div class="mc-box-substats" aria-label="チーム補足スタッツ">
                    <div class="mc-box-reb-row" aria-label="チームリバウンド内訳">
                        <span class="mc-box-reb-title">REBOUNDS</span>
                        <div class="mc-box-reb-stats">
                            <span class="mc-box-reb-chip"><span class="mc-box-reb-k">ORB</span><strong class="mc-box-reb-v">${tot.orb}</strong></span>
                            <span class="mc-box-reb-chip"><span class="mc-box-reb-k">DRB</span><strong class="mc-box-reb-v">${tot.drb}</strong></span>
                            <span class="mc-box-reb-chip"><span class="mc-box-reb-k">TOT</span><strong class="mc-box-reb-v">${tot.reb}</strong></span>
                        </div>
                    </div>
                    <div class="mc-box-reb-row is-with-hint" aria-label="アシスト・ターンオーバー比">
                        <div class="mc-box-reb-main">
                            <span class="mc-box-reb-title">AST / TO</span>
                            <div class="mc-box-reb-stats">
                                <span class="mc-box-reb-chip"><span class="mc-box-reb-k">RATIO</span><strong class="mc-box-reb-v">${astToVal}</strong></span>
                                <span class="mc-box-reb-note">AST ${tot.ast} / TO ${tot.to}</span>
                            </div>
                        </div>
                        <div class="mc-box-reb-hint">目安：1.5以上＝優秀 ／ 1.0未満＝ミス多め</div>
                    </div>
                    <div class="mc-box-reb-row" aria-label="スターター得点とベンチ得点">
                        <span class="mc-box-reb-title">STARTERS vs BENCH</span>
                        <div class="mc-box-reb-stats">
                            <span class="mc-box-reb-chip"><span class="mc-box-reb-k">ST</span><strong class="mc-box-reb-v">${tot.starterPts}</strong></span>
                            <span class="mc-box-reb-chip"><span class="mc-box-reb-k">BENCH</span><strong class="mc-box-reb-v">${tot.benchPts}</strong></span>
                            <span class="mc-box-reb-note">BENCH ${benchPctStr}</span>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    function bindBoxScoreInteractions(game, detail, divKey, homeFull, awayFull) {
        const toggleBtn = document.getElementById('mc-boxscore-toggle-btn');
        const toggleLabel = document.getElementById('mc-boxscore-toggle-label');
        const panel = document.getElementById('mc-boxscore-panel');
        const tabsWrap = document.getElementById('mc-box-team-tabs');
        const tableHost = document.getElementById('mc-box-table-host');
        if (!toggleBtn || !panel || !tableHost) return;

        const isEmpress = Boolean(game.is_empress_cup);
        let activeSide = 'home';
        let rendered = false;

        const renderSide = (side) => {
            activeSide = side;
            const teamFull = side === 'away' ? awayFull : homeFull;
            const allowPlayerClick = isEmpress
                ? Boolean(side === 'away' ? game.away_is_w_league : game.home_is_w_league)
                : true;
            const rows = isEmpress
                ? collectEmpressBoxScoreRows(detail, side)
                : collectTeamBoxScoreRows(divKey, game['試合日'], teamFull);
            tableHost.innerHTML = renderBoxScoreTableHtml(rows, { hideWia: isEmpress, allowPlayerClick });
            tableHost.querySelectorAll('[data-mc-box-player]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const pName = btn.dataset.mcBoxPlayer;
                    if (!pName) return;
                    closeMatchDetailModal();
                    if (typeof window.jumpToPlayerAcrossDivisions === 'function') {
                        window.jumpToPlayerAcrossDivisions(pName);
                    }
                });
            });
        };

        toggleBtn.addEventListener('click', () => {
            const willOpen = panel.hidden;
            panel.hidden = !willOpen;
            toggleBtn.classList.toggle('is-open', willOpen);
            toggleBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
            if (toggleLabel) {
                toggleLabel.textContent = willOpen ? 'Boxスコアを閉じる' : 'Boxスコアを表示';
            }
            if (willOpen && !rendered) {
                renderSide(activeSide);
                rendered = true;
            }
            if (willOpen) {
                setTimeout(() => {
                    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }, 40);
            }
        });

        if (tabsWrap) {
            tabsWrap.querySelectorAll('.mc-box-team-tab').forEach(btn => {
                btn.addEventListener('click', () => {
                    const side = btn.dataset.boxSide;
                    if (!side || side === activeSide) return;
                    tabsWrap.querySelectorAll('.mc-box-team-tab').forEach(t => {
                        const act = t.dataset.boxSide === side;
                        t.classList.toggle('is-active', act);
                        t.setAttribute('aria-selected', act ? 'true' : 'false');
                    });
                    renderSide(side);
                });
            });
        }
    }

    // -------------------------------------------------------------------------
    // 月間カレンダー日付選択モーダル
    // -------------------------------------------------------------------------
    function ensureCalendarModalEl() {
        let backdrop = document.getElementById('mc-cal-backdrop');
        if (backdrop) return backdrop;

        backdrop = document.createElement('div');
        backdrop.id = 'mc-cal-backdrop';
        backdrop.className = 'mc-cal-backdrop';
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.setAttribute('aria-label', '試合日カレンダー');
        backdrop.hidden = true;
        backdrop.innerHTML = `
            <div class="mc-cal-dialog">
                <div class="mc-cal-stripe"></div>
                <div class="mc-cal-head">
                    <div class="mc-cal-month-nav">
                        <button type="button" id="mc-cal-prev-month" class="mc-cal-nav-btn" aria-label="前の月">
                            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>
                        </button>
                        <span id="mc-cal-month-label" class="mc-cal-month-label"></span>
                        <button type="button" id="mc-cal-next-month" class="mc-cal-nav-btn" aria-label="次の月">
                            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>
                        </button>
                    </div>
                    <button type="button" id="mc-cal-close-btn" class="mc-cal-close-btn" aria-label="カレンダーを閉じる">&times;</button>
                </div>
                <div class="mc-cal-body">
                    <div class="mc-cal-weekdays">
                        <span class="mc-cal-weekday is-sun">日</span>
                        <span class="mc-cal-weekday">月</span>
                        <span class="mc-cal-weekday">火</span>
                        <span class="mc-cal-weekday">水</span>
                        <span class="mc-cal-weekday">木</span>
                        <span class="mc-cal-weekday">金</span>
                        <span class="mc-cal-weekday is-sat">土</span>
                    </div>
                    <div id="mc-cal-grid" class="mc-cal-grid"></div>
                    <div class="mc-cal-foot">
                        <div class="mc-cal-legend">
                            <span class="mc-cal-legend-item"><span class="mc-cal-cell-dot is-final"></span>試合終了</span>
                            <span class="mc-cal-legend-item"><span class="mc-cal-cell-dot is-upcoming"></span>開催予定</span>
                        </div>
                        <button type="button" id="mc-cal-latest-btn" class="mc-cal-latest-btn">直近の試合日へ</button>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(backdrop);

        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) closeCalendarModal();
        });
        document.getElementById('mc-cal-close-btn')?.addEventListener('click', closeCalendarModal);
        document.getElementById('mc-cal-prev-month')?.addEventListener('click', () => shiftCalendarMonth(-1));
        document.getElementById('mc-cal-next-month')?.addEventListener('click', () => shiftCalendarMonth(1));
        document.getElementById('mc-cal-latest-btn')?.addEventListener('click', () => {
            const initDate = pickInitialDate(DATE_GROUPS);
            if (initDate) {
                selectMatchCenterDate(initDate, true);
                closeCalendarModal();
            }
        });

        return backdrop;
    }

    function openCalendarModal() {
        const backdrop = ensureCalendarModalEl();
        const refDate = ACTIVE_DATE || pickInitialDate(DATE_GROUPS) || getTodayYmd();
        const m = String(refDate).match(/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
        if (m) {
            CAL_VIEW_YEAR = parseInt(m[1], 10);
            CAL_VIEW_MONTH = parseInt(m[2], 10) - 1;
        } else {
            const now = new Date();
            CAL_VIEW_YEAR = now.getFullYear();
            CAL_VIEW_MONTH = now.getMonth();
        }
        renderCalendarGrid();
        backdrop.hidden = false;
        document.body.style.overflow = 'hidden';
    }

    function closeCalendarModal() {
        const backdrop = document.getElementById('mc-cal-backdrop');
        if (!backdrop || backdrop.hidden) return;
        backdrop.hidden = true;
        const detailBackdrop = document.getElementById('mc-detail-backdrop');
        const matrixBackdrop = document.getElementById('mc-matrix-backdrop');
        const otherModalOpen = (detailBackdrop && !detailBackdrop.hidden) || (matrixBackdrop && !matrixBackdrop.hidden);
        if (!otherModalOpen) {
            document.body.style.overflow = '';
        }
    }

    // -------------------------------------------------------------------------
    // 星取表（対戦成績マトリクス）モーダル
    // -------------------------------------------------------------------------
    function ensureMatrixModalEl() {
        let backdrop = document.getElementById('mc-matrix-backdrop');
        if (backdrop) return backdrop;

        backdrop = document.createElement('div');
        backdrop.id = 'mc-matrix-backdrop';
        backdrop.className = 'mc-mx-backdrop';
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.setAttribute('aria-labelledby', 'mc-mx-title');
        backdrop.hidden = true;
        backdrop.innerHTML = `
            <div class="mc-mx-dialog">
                <div id="mc-mx-stripe" class="mc-mx-stripe"></div>
                <div class="mc-mx-head">
                    <div class="mc-mx-head-title-wrap">
                        <span class="french-kicker mc-mx-kicker">Season Head-to-Head Matrix</span>
                        <h3 id="mc-mx-title" class="mc-mx-title">星取表（今季対戦成績）</h3>
                    </div>
                    <button type="button" id="mc-mx-close-btn" class="mc-mx-close-btn" aria-label="星取表を閉じる">&times;</button>
                </div>
                <div class="mc-mx-toolbar">
                    <div class="mc-mx-tabs" role="tablist" aria-label="ディビジョン切り替え">
                        <button type="button" class="mc-mx-tab is-active" role="tab" aria-selected="true" data-mx-div="premier">W PREMIER</button>
                        <button type="button" class="mc-mx-tab" role="tab" aria-selected="false" data-mx-div="future">W FUTURE</button>
                    </div>
                    <div class="mc-mx-legend" aria-hidden="true">
                        <span class="mc-mx-legend-item"><span class="mc-mx-mark is-win">○</span>勝</span>
                        <span class="mc-mx-legend-item"><span class="mc-mx-mark is-loss">●</span>負</span>
                        <span class="mc-mx-legend-hint">スコアをタップで試合詳細</span>
                    </div>
                </div>
                <div id="mc-mx-body" class="mc-mx-body"></div>
            </div>
        `;
        document.body.appendChild(backdrop);

        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) closeMatrixModal();
        });
        document.getElementById('mc-mx-close-btn')?.addEventListener('click', closeMatrixModal);

        // ディビジョン切り替えタブ（イベント委譲）
        backdrop.querySelector('.mc-mx-tabs')?.addEventListener('click', (e) => {
            const tabBtn = e.target.closest('[data-mx-div]');
            if (!tabBtn) return;
            const nextDiv = tabBtn.dataset.mxDiv;
            if (nextDiv && nextDiv !== ACTIVE_MATRIX_DIV) {
                ACTIVE_MATRIX_DIV = nextDiv;
                renderMatrixModal();
            }
        });

        // スコアタップで試合詳細モーダルへ連携（イベント委譲でリーク防止）
        document.getElementById('mc-mx-body')?.addEventListener('click', (e) => {
            const gameBtn = e.target.closest('[data-mx-game-idx]');
            if (!gameBtn) return;
            const idx = Number(gameBtn.dataset.mxGameIdx);
            const g = MATRIX_GAMES_REF[idx];
            if (g) {
                openMatchDetailModal(g, { returnToMatrix: true });
            }
        });

        return backdrop;
    }

    function openMatrixModal(initialDiv) {
        const backdrop = ensureMatrixModalEl();
        if (initialDiv === 'premier' || initialDiv === 'future') {
            ACTIVE_MATRIX_DIV = initialDiv;
        }
        renderMatrixModal();
        backdrop.hidden = false;
        document.body.style.overflow = 'hidden';

        if (typeof window.trackGaEvent === 'function') {
            window.trackGaEvent('match_center_matrix_open', {
                league_div: ACTIVE_MATRIX_DIV
            });
        }
    }

    function closeMatrixModal() {
        const backdrop = document.getElementById('mc-matrix-backdrop');
        if (!backdrop || backdrop.hidden) return;
        backdrop.hidden = true;
        const detailBackdrop = document.getElementById('mc-detail-backdrop');
        const calBackdrop = document.getElementById('mc-cal-backdrop');
        const otherModalOpen = (detailBackdrop && !detailBackdrop.hidden) || (calBackdrop && !calBackdrop.hidden);
        if (!otherModalOpen) {
            document.body.style.overflow = '';
        }
    }

    // -------------------------------------------------------------------------
    // 第93回 皇后杯 ファイナルラウンド トーナメント表（隠しタブビュー）
    // -------------------------------------------------------------------------
    const EMPRESS_NICK_MAP = {
        '富士通 レッドウェーブ': 'レッドウェーブ',
        'トヨタ紡織 サンシャインラビッツ': 'サンシャインラビッツ',
        'シャンソン化粧品 シャンソンVマジック': 'Vマジック',
        '東京羽田ヴィッキーズ': 'ヴィッキーズ',
        'トヨタ自動車 アンテロープス': 'アンテロープス',
        'ENEOSサンフラワーズ': 'サンフラワーズ',
        'デンソー アイリス': 'アイリス',
        'アイシン ウィングス': 'ウィングス',
        '日立ハイテク クーガーズ': 'クーガーズ',
        '山梨クィーンビーズ': 'クィーンビーズ'
    };

    const EMPRESS_TEAM_COLOR_MAP = {
        'ENEOSサンフラワーズ': '#C98A1A',
        '富士通 レッドウェーブ': '#C8283B',
        'デンソー アイリス': '#B82E58',
        'トヨタ自動車 アンテロープス': '#2A7B50',
        'シャンソン化粧品 シャンソンVマジック': '#C85A8A',
        'トヨタ紡織 サンシャインラビッツ': '#C95B2B',
        '日立ハイテク クーガーズ': '#2A4E8C',
        'アイシン ウィングス': '#2B7499',
        '東京羽田ヴィッキーズ': '#347A9E',
        '山梨クィーンビーズ': '#6E4B9E'
    };

    function getEmpressTeamColor(fullName) {
        if (window.WLeagueTeamProfile && typeof window.WLeagueTeamProfile.getTeamColor === 'function') {
            const c = window.WLeagueTeamProfile.getTeamColor(fullName);
            if (c) return c;
        }
        return EMPRESS_TEAM_COLOR_MAP[fullName] || '';
    }

    function getEmpressBracketTeamNick(fullName, fallbackShort) {
        if (EMPRESS_NICK_MAP[fullName]) return EMPRESS_NICK_MAP[fullName];
        const normFull = normalizeTeamDisplay(fullName);
        if (EMPRESS_NICK_MAP[normFull]) return EMPRESS_NICK_MAP[normFull];
        if (typeof window.getTeamNickname === 'function' && normFull) {
            const nick = normalizeTeamDisplay(window.getTeamNickname(normFull));
            if (nick && nick !== normFull) return nick;
        }
        return normalizeTeamDisplay(fallbackShort || fullName || 'TBD');
    }

    function ensureEmpressBracketTabEl() {
        let sec = document.getElementById('tab-empress-bracket');
        if (sec) return sec;
        const mainEl = document.querySelector('main') || document.body;
        sec = document.createElement('section');
        sec.id = 'tab-empress-bracket';
        sec.className = 'tab-panel';
        sec.setAttribute('aria-label', '第93回 皇后杯 トーナメント表');
        mainEl.appendChild(sec);
        return sec;
    }

    function renderEmpressBracketView() {
        const sec = ensureEmpressBracketTabEl();
        if (!sec) return;

        const headerHtml = `
            <div class="card-section mc-eb-view">
                <div class="mc-eb-view-head">
                    <button type="button" id="mc-eb-back-btn" class="mc-eb-back-btn">
                        <span aria-hidden="true">←</span>
                        <span>スコアボードに戻る</span>
                    </button>
                    <div class="mc-eb-view-title-wrap">
                        <span class="french-kicker mc-mx-kicker">93rd Empress's Cup Final Round</span>
                        <h2 class="section-title mc-eb-view-title">第93回 皇后杯 トーナメント表（2027.1/4–1/10）</h2>
                    </div>
                </div>
                <div class="mc-eb-legend">
                    <span class="table-scroll-hint-pill">⇄ 横にスクロールできます <span class="table-scroll-hint-arrow">→</span></span>
                    <span class="mc-eb-legend-hint">カードをタップで試合詳細</span>
                </div>
                <div id="mc-eb-scroll-wrap" class="mc-eb-scroll-wrap"></div>
            </div>
        `;
        sec.innerHTML = headerHtml;

        document.getElementById('mc-eb-back-btn')?.addEventListener('click', () => {
            if (typeof window.switchTab === 'function') {
                window.switchTab('tab-home');
            }
            const mc = document.getElementById('home-match-center');
            if (mc) {
                setTimeout(() => mc.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40);
            }
        });

        const scrollWrap = document.getElementById('mc-eb-scroll-wrap');
        if (!scrollWrap) return;

        if (!EMPRESS_BRACKET.length) {
            scrollWrap.innerHTML = '<div class="mc-loading-note">トーナメント表データを読み込んでいます...</div>';
            return;
        }

        const { teamObjMap } = buildTeamMaps();
        const rounds = [
            { id: 'r1', label: '1回戦', date: '1/4(月)' },
            { id: 'r2', label: '2回戦', date: '1/5(火)' },
            { id: 'qf', label: '準々決勝', date: '1/7(木)' },
            { id: 'sf', label: '準決勝', date: '1/8(金)' },
            { id: 'f', label: '決勝', date: '1/10(日)' }
        ];

        const renderTeamRow = (fullName, shortName, tag, isWL, score, isWinner) => {
            const hideSeedTag = isWL || /^W[PF]/.test(tag || '');
            const tagHtml = (!hideSeedTag && tag) ? `<span class="mc-eb-tag is-other">${esc(tag)}</span>` : '';
            const logoHtml = isWL ? `<span class="mc-eb-team-logo">${getTeamLogo(teamObjMap[fullName] || fullName)}</span>` : '';
            const dispName = isWL ? getEmpressBracketTeamNick(fullName, shortName) : (shortName || fullName || 'TBD');
            const scoreStr = (score !== null && score !== undefined && score !== '') ? String(score) : '-';
            return `
                <div class="mc-eb-team-row${isWL ? ' is-wleague' : ''}${isWinner ? ' is-winner' : ''}">
                    <div class="mc-eb-team-left">
                        ${tagHtml}
                        ${logoHtml}
                        <span class="mc-eb-team-name">${esc(dispName)}</span>
                    </div>
                    <span class="mc-eb-team-score">${esc(scoreStr)}</span>
                </div>
            `;
        };

        const colsHtml = rounds.map((r, rIdx) => {
            const items = EMPRESS_BRACKET.filter(g => g.round_id === r.id);
            const prevItems = rIdx > 0 ? EMPRESS_BRACKET.filter(g => g.round_id === rounds[rIdx - 1].id) : [];
            const isWinGame = (game) => Boolean(game && game.status === 'final' && game.winner);

            const slotsHtml = items.map((g, idx) => {
                const shortDt = formatShortDate(g.date);
                const meta = [g.match_code, `${shortDt} ${g.start_time || ''}`.trim(), g.court || g.venue || '']
                    .filter(Boolean)
                    .join('・');
                const isFinal = g.status === 'final';
                const isLive = g.status === 'live';
                const stBadge = isFinal
                    ? '<span class="mc-eb-status is-final">終了</span>'
                    : (isLive ? '<span class="mc-eb-status is-live">試合中</span>' : '');

                const inCls = r.id === 'r1' ? '' : ' has-in';
                let outCls = '';
                if (r.id === 'r1') {
                    outCls = ' has-out-straight';
                } else if (r.id === 'r2' || r.id === 'qf' || r.id === 'sf') {
                    outCls = (idx % 2 === 0) ? ' has-out-top' : ' has-out-bottom';
                }

                const outWinCls = (outCls && isWinGame(g)) ? ' is-out-win is-winner-line' : '';
                let inWin = false;
                if (r.id === 'r2') {
                    inWin = isWinGame(prevItems[idx]);
                } else if (r.id === 'qf' || r.id === 'sf' || r.id === 'f') {
                    inWin = isWinGame(prevItems[idx * 2]) || isWinGame(prevItems[idx * 2 + 1]);
                }
                const inWinCls = (inCls && inWin) ? ' is-in-win is-winner-line' : '';

                const hasWLeague = Boolean(g.home_is_w_league || g.away_is_w_league);
                const hc = g.home_is_w_league ? getEmpressTeamColor(g.home_team) : '';
                const ac = g.away_is_w_league ? getEmpressTeamColor(g.away_team) : '';
                let topBgStyle = '';
                if (hc && ac) {
                    topBgStyle = ` style="--eb-top-bg:linear-gradient(90deg, ${esc(hc)} 0%, ${esc(hc)} 50%, ${esc(ac)} 50%, ${esc(ac)} 100%);"`;
                } else if (hc || ac) {
                    topBgStyle = ` style="--eb-top-bg:${esc(hc || ac)};"`;
                }
                return `
                    <div class="mc-eb-slot${inCls}${outCls}${outWinCls}${inWinCls}">
                        <button type="button" class="mc-eb-match-card is-${esc(r.id)}${hasWLeague ? ' is-wleague-card' : ''}" data-eb-game-id="${esc(g.game_id || '')}"${topBgStyle}
                            aria-label="${esc(g.match_code || '')} ${esc(normalizeTeamDisplay(g.home_team || ''))} 対 ${esc(normalizeTeamDisplay(g.away_team || ''))} の詳細を見る">
                            <div class="mc-eb-card-head">
                                <span class="mc-eb-meta">${esc(meta)}</span>
                                ${stBadge}
                            </div>
                            <div class="mc-eb-teams">
                                ${renderTeamRow(g.home_team, g.home_short, g.home_tag, g.home_is_w_league, g.home_score, g.winner === 'home')}
                                ${renderTeamRow(g.away_team, g.away_short, g.away_tag, g.away_is_w_league, g.away_score, g.winner === 'away')}
                            </div>
                        </button>
                    </div>
                `;
            }).join('');

            return `
                <div class="mc-eb-round-col is-${esc(r.id)}">
                    <div class="mc-eb-round-head">
                        <span class="mc-eb-round-title">${esc(r.label)}</span>
                        <span class="mc-eb-round-date">${esc(r.date)}</span>
                    </div>
                    <div class="mc-eb-round-list">
                        ${slotsHtml}
                    </div>
                </div>
            `;
        }).join('');

        scrollWrap.innerHTML = `<div class="mc-eb-bracket-grid">${colsHtml}</div>`;

        scrollWrap.querySelectorAll('[data-eb-game-id]').forEach(btn => {
            btn.addEventListener('click', () => {
                const gid = btn.dataset.ebGameId;
                if (!gid) return;
                const existing = EMPRESS_GAMES.find(x => x.empress_game_id === gid);
                if (existing) {
                    openMatchDetailModal(existing);
                    return;
                }
                const raw = EMPRESS_BRACKET.find(x => x.game_id === gid);
                if (raw) {
                    openMatchDetailModal(normalizeEmpressGame(raw));
                }
            });
        });
    }

    function openEmpressBracketView() {
        renderEmpressBracketView();
        if (typeof window.switchTab === 'function') {
            window.switchTab('tab-empress-bracket');
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (!EMPRESS_BRACKET.length) {
            loadEmpressCupSchedule(true).then(() => {
                renderEmpressBracketView();
            });
        }
    }

    function buildMatrixData(divKey) {
        const isFut = divKey === 'future';
        const leagueJp = isFut ? 'フューチャー' : 'プレミア';
        const bundle = getBundle();
        const rawTeams = (bundle && bundle[divKey] && Array.isArray(bundle[divKey].teams))
            ? bundle[divKey].teams
            : [];

        // 順位順（勝率降順 → 得失点差降順 → 勝利数降順）
        const teams = [...rawTeams].sort((a, b) => {
            const pctDiff = Number(b['勝率'] || 0) - Number(a['勝率'] || 0);
            if (pctDiff !== 0) return pctDiff;
            const ptDiff = Number(b['得失点差'] || 0) - Number(a['得失点差'] || 0);
            if (ptDiff !== 0) return ptDiff;
            return Number(b['勝利'] || 0) - Number(a['勝利'] || 0);
        });

        const teamNames = teams.map(t => t['チーム名']);
        const teamIndexMap = new Map(teamNames.map((n, i) => [n, i]));

        const matrix = teamNames.map(() => teamNames.map(() => []));
        const records = teamNames.map(() => ({ wins: 0, losses: 0 }));
        const gamesRef = [];

        const finishedGames = getSchedule()
            .filter(g => g && g['実施済'] && g['リーグ'] === leagueJp)
            .sort((a, b) => String(a['試合日'] || '').localeCompare(String(b['試合日'] || '')));

        finishedGames.forEach(g => {
            const hf = g['HOME正式名'] || g['HOME'] || '';
            const af = g['AWAY正式名'] || g['AWAY'] || '';
            const hi = teamIndexMap.get(hf);
            const ai = teamIndexMap.get(af);
            if (hi === undefined || ai === undefined || hi === ai) return;

            const hs = Number(g['HOME得点']);
            const as = Number(g['AWAY得点']);
            if (Number.isNaN(hs) || Number.isNaN(as)) return;

            const refIdx = gamesRef.length;
            gamesRef.push(g);

            const homeWon = hs > as;
            const dateShort = formatShortDate(g['試合日']);

            matrix[hi][ai].push({
                isWin: homeWon,
                score: `${hs}-${as}`,
                dateShort,
                refIdx
            });
            matrix[ai][hi].push({
                isWin: !homeWon,
                score: `${as}-${hs}`,
                dateShort,
                refIdx
            });

            if (homeWon) {
                records[hi].wins += 1;
                records[ai].losses += 1;
            } else if (as > hs) {
                records[ai].wins += 1;
                records[hi].losses += 1;
            }
        });

        return { teams, teamNames, matrix, records, gamesRef };
    }

    function renderMatrixModal() {
        const body = document.getElementById('mc-mx-body');
        const stripe = document.getElementById('mc-mx-stripe');
        const backdrop = document.getElementById('mc-matrix-backdrop');
        if (!body || !backdrop) return;

        const isFut = ACTIVE_MATRIX_DIV === 'future';
        if (stripe) stripe.classList.toggle('is-future', isFut);

        backdrop.querySelectorAll('[data-mx-div]').forEach(btn => {
            const active = btn.dataset.mxDiv === ACTIVE_MATRIX_DIV;
            btn.classList.toggle('is-active', active);
            btn.classList.toggle('is-future', active && isFut);
            btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });

        const { teams, teamNames, matrix, records, gamesRef } = buildMatrixData(ACTIVE_MATRIX_DIV);
        MATRIX_GAMES_REF = gamesRef;

        if (!teams.length) {
            body.innerHTML = '<div class="mc-empty-msg">対戦成績データがありません。</div>';
            return;
        }

        const headerColsHtml = teamNames.map((name, idx) => {
            const nick = getTeamNick(name);
            return `
                <th scope="col" class="mc-mx-col-th" title="${esc(name)}">
                    <span class="mc-mx-col-rank">${idx + 1}</span>
                    <span class="mc-mx-col-name tp-team-trigger" data-tp-team="${esc(name)}" data-tp-div="${esc(ACTIVE_MATRIX_DIV)}" title="${esc(name)} のチーム紹介を見る">${esc(nick)}</span>
                </th>
            `;
        }).join('');

        const bodyRowsHtml = teamNames.map((rowName, rIdx) => {
            const rowNick = getTeamNick(rowName);
            const rec = records[rIdx];

            const cellsHtml = teamNames.map((colName, cIdx) => {
                if (rIdx === cIdx) {
                    return '<td class="mc-mx-cell is-diag" aria-label="同一チーム"></td>';
                }
                const list = matrix[rIdx][cIdx];
                if (!list || list.length === 0) {
                    return '<td class="mc-mx-cell is-empty"><span class="mc-mx-dash" aria-label="未対戦">−</span></td>';
                }
                const itemsHtml = list.map(item => `
                    <button type="button" class="mc-mx-game-btn ${item.isWin ? 'is-win' : 'is-loss'}"
                        data-mx-game-idx="${item.refIdx}"
                        title="${esc(item.dateShort)} ${esc(rowNick)} vs ${esc(getTeamNick(colName))} (${item.score}) 試合詳細を見る">
                        <span class="mc-mx-mark ${item.isWin ? 'is-win' : 'is-loss'}">${item.isWin ? '○' : '●'}</span>
                        <span class="mc-mx-score">${esc(item.score)}</span>
                    </button>
                `).join('');
                return `<td class="mc-mx-cell"><div class="mc-mx-cell-list">${itemsHtml}</div></td>`;
            }).join('');

            return `
                <tr>
                    <th scope="row" class="mc-mx-row-th" title="${esc(rowName)}">
                        <div class="mc-mx-row-top">
                            <span class="mc-mx-row-rank">${rIdx + 1}</span>
                            <span class="mc-mx-row-name tp-team-trigger" data-tp-team="${esc(rowName)}" data-tp-div="${esc(ACTIVE_MATRIX_DIV)}" title="${esc(rowName)} のチーム紹介を見る">${esc(rowNick)}</span>
                        </div>
                        <div class="mc-mx-row-wl">${rec.wins}勝${rec.losses}敗</div>
                    </th>
                    ${cellsHtml}
                </tr>
            `;
        }).join('');

        body.innerHTML = `
            <div class="mc-mx-table-wrap">
                <table class="mc-mx-table${isFut ? ' is-future' : ''}">
                    <thead>
                        <tr>
                            <th scope="col" class="mc-mx-corner-th">チーム</th>
                            ${headerColsHtml}
                        </tr>
                    </thead>
                    <tbody>
                        ${bodyRowsHtml}
                    </tbody>
                </table>
            </div>
        `;
    }

    function shiftCalendarMonth(delta) {
        if (CAL_VIEW_YEAR === null || CAL_VIEW_MONTH === null) return;
        const dt = new Date(CAL_VIEW_YEAR, CAL_VIEW_MONTH + delta, 1);
        CAL_VIEW_YEAR = dt.getFullYear();
        CAL_VIEW_MONTH = dt.getMonth();
        renderCalendarGrid();
    }

    function renderCalendarGrid() {
        const labelEl = document.getElementById('mc-cal-month-label');
        const gridEl = document.getElementById('mc-cal-grid');
        if (!labelEl || !gridEl) return;

        const year = CAL_VIEW_YEAR;
        const month = CAL_VIEW_MONTH;
        labelEl.textContent = `${year}年 ${month + 1}月`;

        const firstDow = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();

        const cells = [];
        for (let i = 0; i < firstDow; i++) {
            cells.push('<span class="mc-cal-cell is-empty" aria-hidden="true"></span>');
        }

        for (let day = 1; day <= daysInMonth; day++) {
            const ymd = `${year}/${String(month + 1).padStart(2, '0')}/${String(day).padStart(2, '0')}`;
            const grp = DATE_MAP.get(ymd);
            if (grp && grp.games.length > 0) {
                const isSel = ymd === ACTIVE_DATE;
                const dotCls = (grp.hasLive || grp.hasPending) ? 'is-live' : (grp.hasScheduled ? 'is-upcoming' : 'is-final');
                cells.push(`
                    <button type="button" class="mc-cal-cell has-games${isSel ? ' is-selected' : ''}"
                        data-cal-ymd="${esc(ymd)}"
                        aria-label="${year}年${month + 1}月${day}日（${grp.games.length}試合）"
                        title="${grp.games.length}試合">
                        <span>${day}</span>
                        <span class="mc-cal-cell-dot ${dotCls}" aria-hidden="true"></span>
                    </button>
                `);
            } else {
                cells.push(`<button type="button" class="mc-cal-cell" disabled aria-disabled="true">${day}</button>`);
            }
        }

        gridEl.innerHTML = cells.join('');
        gridEl.querySelectorAll('[data-cal-ymd]').forEach(btn => {
            btn.addEventListener('click', () => {
                const ymd = btn.dataset.calYmd;
                if (ymd) {
                    selectMatchCenterDate(ymd, true);
                    closeCalendarModal();
                }
            });
        });
    }

    // -------------------------------------------------------------------------
    // モーダル共通イベント & 初期化
    // -------------------------------------------------------------------------
    function setupModalEvents() {
        const backdrop = document.getElementById('mc-detail-backdrop');
        const backBtn = document.getElementById('mc-modal-back-btn');
        const closeBtn = document.getElementById('mc-modal-close-btn');
        if (backBtn) {
            backBtn.addEventListener('click', handleModalBack);
        }
        if (closeBtn) {
            closeBtn.addEventListener('click', closeMatchDetailModal);
        }
        if (backdrop) {
            backdrop.addEventListener('click', (e) => {
                if (e.target === backdrop) closeMatchDetailModal();
            });
        }
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            const wimpactModal = document.getElementById('wimpact-modal');
            if (wimpactModal && wimpactModal.classList.contains('open')) {
                return;
            }
            const calBackdrop = document.getElementById('mc-cal-backdrop');
            if (calBackdrop && !calBackdrop.hidden) {
                closeCalendarModal();
                return;
            }
            if (backdrop && !backdrop.hidden) {
                closeMatchDetailModal();
                return;
            }
            const matrixBackdrop = document.getElementById('mc-matrix-backdrop');
            if (matrixBackdrop && !matrixBackdrop.hidden) {
                closeMatrixModal();
            }
        });
    }

    function setupLifecycleEvents() {
        if (LIFECYCLE_BOUND) return;
        LIFECYCLE_BOUND = true;
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                clearStatusRefreshTimer();
            } else {
                refreshStatusesIfChanged();
            }
        });
        window.addEventListener('pageshow', () => refreshStatusesIfChanged());
        window.addEventListener('focus', () => refreshStatusesIfChanged());
    }

    function bootWhenReady() {
        setupModalEvents();
        setupLifecycleEvents();
        window.addEventListener('wleague:favoritePlayersChanged', () => {
            if (ACTIVE_DATE) renderCardsForActiveDate();
        });
        loadHalftimeScores(false);
        loadEmpressCupSchedule().then(list => {
            if (list.length > 0 && getSchedule().length > 0) {
                renderMatchCenter();
            }
        });
        let tries = 0;
        const tick = () => {
            if (getSchedule().length > 0) {
                renderMatchCenter();
                return;
            }
            if (++tries < 40) {
                setTimeout(tick, 125);
            }
        };
        tick();
    }

    function openMatchDetailByMatch(dateStr, teamA, teamB) {
        const sched = getMergedSchedule();
        if (!sched.length || !dateStr) return false;
        const game = sched.find(g => {
            if (!g || g['試合日'] !== dateStr) return false;
            const gh = g['HOME正式名'] || g['HOME'] || '';
            const ga = g['AWAY正式名'] || g['AWAY'] || '';
            return (gh === teamA && ga === teamB) || (gh === teamB && ga === teamA);
        });
        if (!game) return false;
        openMatchDetailModal(game);
        return true;
    }

    function buildUpcomingH2HSectionHtml(upcomingGames) {
        if (!Array.isArray(upcomingGames) || upcomingGames.length === 0) return '';
        const itemsHtml = upcomingGames.map(g => {
            const gHomeFull = g['HOME正式名'] || g['HOME'] || '';
            const gAwayFull = g['AWAY正式名'] || g['AWAY'] || '';
            const gHomeNick = getTeamNick(gHomeFull);
            const gAwayNick = getTeamNick(gAwayFull);
            const dateHtml = `${esc(g['試合日'])}${fmtDow(g['曜日'])}${g['開始時間'] ? ' | ' + esc(g['開始時間']) : ''}`;
            const venueStr = [g['会場名'], g['開催都市']].filter(Boolean).join(' · ');
            const ticketUrl = safeExtUrl(g['チケットURL']);
            const liveUrl = safeExtUrl(g['ライブ配信URL']);
            const btnsHtml = (ticketUrl || liveUrl) ? `
                <div class="mc-upcoming-actions">
                    ${ticketUrl ? `<a href="${esc(ticketUrl)}" target="_blank" rel="noopener noreferrer" class="mc-detail-ext-btn">観戦チケット ↗</a>` : ''}
                    ${liveUrl ? `<a href="${esc(liveUrl)}" target="_blank" rel="noopener noreferrer" class="mc-detail-ext-btn is-live">バスケットLIVE ↗</a>` : ''}
                </div>
            ` : '';
            return `
                <div class="mc-upcoming-item">
                    <div class="mc-upcoming-meta">
                        <span class="mc-upcoming-date">${dateHtml}</span>
                        ${venueStr ? `<span class="mc-upcoming-venue">${esc(venueStr)}</span>` : ''}
                    </div>
                    <div class="mc-upcoming-main">
                        <span class="mc-upcoming-match">
                            <span class="mc-upcoming-role">HOME</span>
                            <strong>${esc(gHomeNick)}</strong>
                            <span class="mc-upcoming-vs">vs</span>
                            <strong>${esc(gAwayNick)}</strong>
                        </span>
                        ${btnsHtml}
                    </div>
                </div>
            `;
        }).join('');

        return `
            <section class="mc-section-block">
                <div class="mc-block-head">
                    <h3 class="mc-block-title">今後の直接対戦</h3>
                    <span class="mc-block-sub">Upcoming · ${upcomingGames.length}試合</span>
                </div>
                <div class="mc-upcoming-list">
                    ${itemsHtml}
                </div>
            </section>
        `;
    }

    function renderMatchupOverviewHtml({ teamAName, teamBName, divKey = 'premier', teams = null, schedule = null }) {
        const activeDiv = divKey === 'future' ? 'future' : 'premier';
        const schedList = Array.isArray(schedule) ? schedule : getSchedule();
        const bundleOverride = Array.isArray(teams)
            ? { [activeDiv]: { teams } }
            : null;
        const { teamObjMap, rankMap } = buildTeamMaps(bundleOverride);
        const teamAObj = teamObjMap[teamAName] || (Array.isArray(teams) ? teams.find(t => t['チーム名'] === teamAName) : null);
        const teamBObj = teamObjMap[teamBName] || (Array.isArray(teams) ? teams.find(t => t['チーム名'] === teamBName) : null);
        if (!teamAObj || !teamBObj) return '';

        const teamANick = getTeamNick(teamAName);
        const teamBNick = getTeamNick(teamBName);
        const teamALogo = getTeamLogo(teamAObj);
        const teamBLogo = getTeamLogo(teamBObj);
        const teamARank = rankMap[teamAName] || null;
        const teamBRank = rankMap[teamBName] || null;

        const upcomingH2H = schedList
            .filter(g => {
                if (!g || g['実施済']) return false;
                const gh = g['HOME正式名'] || g['HOME'] || '';
                const ga = g['AWAY正式名'] || g['AWAY'] || '';
                return (gh === teamAName && ga === teamBName) || (gh === teamBName && ga === teamAName);
            })
            .sort((a, b) => String(a['試合日'] || '').localeCompare(String(b['試合日'] || '')));

        const nextGame = upcomingH2H.length > 0 ? upcomingH2H[0] : null;
        let leftRole = '';
        let rightRole = '';
        if (nextGame) {
            const nextHome = nextGame['HOME正式名'] || nextGame['HOME'] || '';
            const isAHome = nextHome === teamAName;
            leftRole = isAHome ? 'HOME' : 'AWAY';
            rightRole = isAHome ? 'AWAY' : 'HOME';
        }
        const leftSub = [leftRole, teamARank ? `${teamARank}位` : ''].filter(Boolean).join(' · ');
        const rightSub = [rightRole, teamBRank ? `${teamBRank}位` : ''].filter(Boolean).join(' · ');

        const heroHtml = buildDetailHeroHtml({
            leftFull: teamAName,
            rightFull: teamBName,
            leftNick: teamANick,
            rightNick: teamBNick,
            leftLogo: teamALogo,
            rightLogo: teamBLogo,
            leftSub,
            rightSub,
            leftIsWL: true,
            rightIsWL: true,
            leftDiv: activeDiv,
            rightDiv: activeDiv,
            game: nextGame,
            showJumpBtn: false,
            snsSlotPrefix: 'fz-matchup'
        });

        const h2hRes = buildHeadToHeadSection(nextGame, teamAName, teamBName, teamANick, teamBNick, teamObjMap, {
            schedule: schedList,
            emptyAsSection: true
        });
        const compareHtml = renderPreviewCompareHtml(teamAObj, teamBObj, teamANick, teamBNick);
        const upcomingRestHtml = upcomingH2H.length > 1
            ? buildUpcomingH2HSectionHtml(upcomingH2H.slice(1))
            : '';

        return heroHtml + h2hRes.html + compareHtml + upcomingRestHtml;
    }

    function bindMatchupOverviewEvents(container, { teamAName, teamBName } = {}) {
        if (!container) return;
        container.querySelectorAll('[data-mc-h2h-date]').forEach(btn => {
            btn.addEventListener('click', () => {
                const dateStr = btn.dataset.mcH2hDate;
                const h = btn.dataset.mcH2hHome;
                const a = btn.dataset.mcH2hAway;
                if (dateStr && h && a) {
                    openMatchDetailByMatch(dateStr, h, a);
                }
            });
        });

        if (teamAName && teamBName && window.WLeagueTeamSns && typeof window.WLeagueTeamSns.loadTeamsMaster === 'function') {
            window.WLeagueTeamSns.loadTeamsMaster().then(() => {
                const slotA = document.getElementById('fz-matchup-left-sns');
                const slotB = document.getElementById('fz-matchup-right-sns');
                if (slotA && !slotA.innerHTML) {
                    slotA.innerHTML = window.WLeagueTeamSns.renderTeamSnsLinksHtml(teamAName, { compact: true });
                }
                if (slotB && !slotB.innerHTML) {
                    slotB.innerHTML = window.WLeagueTeamSns.renderTeamSnsLinksHtml(teamBName, { compact: true });
                }
            });
        }
    }

    window.WLeagueMatchCenterPreview = {
        formatScheduledTopLabel,
        buildDetailHeroHtml,
        buildHeadToHeadSection,
        renderPreviewCompareHtml,
        buildUpcomingH2HSectionHtml,
        renderMatchupOverviewHtml,
        bindMatchupOverviewEvents
    };

    window.renderHomeMatchCenter = renderMatchCenter;
    window.refreshMatchCenterStatuses = refreshStatusesIfChanged;
    window.closeMatchCenterModal = closeMatchDetailModal;
    window.openMatchCenterMatrix = openMatrixModal;
    window.openMatchCenterDetailByMatch = openMatchDetailByMatch;
    window.invalidateMatchCenterDetailsCache = invalidateDetailsCache;
    window.invalidateMatchCenterHalftimeCache = () => {
        HALFTIME_LOADED_AT = 0;
        HALFTIME_PROMISE = null;
        return loadHalftimeScores(true);
    };
    window.refreshMatchCenterHalftimeScores = () => loadHalftimeScores(true);
    window.refreshMatchCenterEmpressCup = () => loadEmpressCupSchedule(true).then(() => renderMatchCenter());

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootWhenReady);
    } else {
        bootWhenReady();
    }
})();
