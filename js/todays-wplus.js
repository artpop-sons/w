/* =========================================================================
   W+ | HOME 日替わり3列ウィジェット「TODAY'S W+」(js/todays-wplus.js)
   - 表示順自動切替（JST 当日に試合あり: スコアボード上 / なし: TODAY'S W+上）
   - ① 今シーズンの名勝負をもう一度（スコアカード × 簡易スポットライト2名 × 公式ハイライト動画）
   - ② すきま時間に ちょっとひと息（企画・Shorts 今日の2本）
   - ③ あの頃にタイムスリップ（730日以上前の懐かし動画 2本）
   ========================================================================= */
(function initTodaysWPlus(globalScope) {
    'use strict';

    const DOW_JP = ['日', '月', '火', '水', '木', '金', '土'];
    const PLAY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="8,5 20,12 8,19" fill="currentColor"></polygon></svg>';
    const VIDEOS_JSON_URL = 'data/w_league_videos.json';
    const EMPRESS_JSON_URL = 'data/empress_cup_93.json';
    const EMPRESS_DATES_CACHE_KEY = 'w_league_empress_dates_v1';
    const RULE45_JSON_URL = 'data/rule45.json';
    const FALLBACK_RULE_QUIZ = {
        id: 'charge-lateral',
        category: '接触ファウル',
        title: 'ディフェンスが横に動きながらぶつかった！判定は？',
        question: '正面で構えたディフェンスが、ドライブに合わせて横へスライド移動。その途中で胸と胸がドンと接触しました。',
        choices: ['チャージング（オフェンスファウル）', 'ブロッキング（ディフェンスファウル）', 'ノーコール（試合続行）'],
        answerIndex: 0,
        summary: 'ディフェンスが動いていても、正しい位置を取ったあとの「横・後ろ」への移動で、胴体（胸）で受けていればチャージングになります。'
    };
    const COOLDOWN_EPOCH_YMD = '2026-10-01';
    const MAX_EPOCH_STEPS = 4000;
    const GAME_DAY_TRIGGER_LABEL = 'オリジナルマガジンや名勝負動画はこちら';

    function runFromCooldownEpoch(ymdDash, cooldownDays, memoMap, pickOneFn) {
        const memo = memoMap || new Map();
        if (memo.has(ymdDash)) return memo.get(ymdDash);

        const cd = Math.max(0, Number(cooldownDays) || 0);
        const startYmd = (cd > 0 && ymdDash >= COOLDOWN_EPOCH_YMD) ? COOLDOWN_EPOCH_YMD : ymdDash;

        let cur = startYmd;
        let steps = 0;
        while (steps < MAX_EPOCH_STEPS) {
            if (!memo.has(cur)) {
                memo.set(cur, pickOneFn(cur, memo, cd));
            }
            if (cur >= ymdDash) break;
            cur = shiftYmdDash(cur, 1);
            steps++;
        }

        if (!memo.has(ymdDash)) {
            memo.set(ymdDash, pickOneFn(ymdDash, memo, cd));
        }
        return memo.get(ymdDash);
    }

    const FALLBACK_TEAM_COLORS = {
        '富士通 レッドウェーブ': '#D63649',
        'デンソー アイリス': '#D93B6A',
        'ENEOSサンフラワーズ': '#F59E0B',
        'トヨタ自動車 アンテロープス': '#991B1B',
        'シャンソン化粧品 シャンソンVマジック': '#EC4899',
        'トヨタ紡織 サンシャインラビッツ': '#EA580C',
        'アイシン ウィングス': '#1D4ED8',
        '日立ハイテク クーガーズ': '#B91C1C',
        '三菱電機 コアラーズ': '#DC2626',
        '東京羽田ヴィッキーズ': '#2563EB',
        '山梨クィーンビーズ': '#7C3AED',
        'プレステージインターナショナル アランマーレ': '#F97316',
        '新潟アルビレックスBBラビッツ': '#EA580C',
        '姫路イーグレッツ': '#4F46E5',
        '広島イーグレッツ': '#4F46E5',
        'SMBC TOKYO SOLUA': '#059669'
    };

    // -------------------------------------------------------------------------
    // 1. 共通ユーティリティ・JST 日付・ハッシュ関数（純粋関数）
    // -------------------------------------------------------------------------
    function esc(str) {
        if (typeof globalScope.escapeHtmlStr === 'function') {
            return globalScope.escapeHtmlStr(str);
        }
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function normText(s) {
        return String(s || '').replace(/[\s\u3000]+/g, '');
    }

    function extractPlayerSurname(fullName) {
        const s = String(fullName || '').trim();
        if (!s) return '';
        const parts = s.split(/[\s\u3000]+/);
        return parts[0] || s;
    }

    function normalizeTeamDisplay(value) {
        if (typeof globalScope.normalizeTeamDisplayText === 'function') {
            return globalScope.normalizeTeamDisplayText(value);
        }
        return String(value ?? '')
            .replace(/[Ａ-Ｚａ-ｚ０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
            .replace(/\u3000+/g, ' ')
            .replace(/ {2,}/g, ' ')
            .trim();
    }

    function getTeamNick(fullName) {
        if (!fullName) return '';
        if (typeof globalScope.getTeamNickname === 'function') {
            return normalizeTeamDisplay(globalScope.getTeamNickname(fullName));
        }
        if (globalScope.WLeagueSpotlight && typeof globalScope.WLeagueSpotlight.getTeamNick === 'function') {
            return normalizeTeamDisplay(globalScope.WLeagueSpotlight.getTeamNick(fullName));
        }
        const norm = normalizeTeamDisplay(fullName);
        const parts = norm.split(/\s+/);
        return parts.length > 1 ? parts.slice(1).join(' ') : norm;
    }

    function getTeamLogo(teamFull) {
        if (typeof globalScope.getTeamLogoHtml === 'function') {
            return globalScope.getTeamLogoHtml(teamFull, 'team-logo-inline');
        }
        return '';
    }

    function getJstDateInfo(dateInput) {
        let y, m, d, dowIdx;
        if (typeof dateInput === 'string' && dateInput.trim()) {
            const match = dateInput.trim().match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
            if (match) {
                y = parseInt(match[1], 10);
                m = parseInt(match[2], 10);
                d = parseInt(match[3], 10);
                dowIdx = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
            }
        }
        if (!y) {
            const baseMs = (dateInput instanceof Date) ? dateInput.getTime() : Date.now();
            const jst = new Date(baseMs + 9 * 3600 * 1000);
            y = jst.getUTCFullYear();
            m = jst.getUTCMonth() + 1;
            d = jst.getUTCDate();
            dowIdx = jst.getUTCDay();
        }
        const mm = String(m).padStart(2, '0');
        const dd = String(d).padStart(2, '0');
        const dow = DOW_JP[dowIdx] || '';
        return {
            ymdDash: `${y}-${mm}-${dd}`,
            ymdSlash: `${y}/${mm}/${dd}`,
            shortDate: `${m}/${d}`,
            dow,
            badgeText: `${m}/${d}(${dow}) 更新`
        };
    }

    function shiftYmdDash(ymdDash, deltaDays) {
        const match = String(ymdDash || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (!match) return ymdDash;
        const ms = Date.UTC(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10) + deltaDays);
        const dt = new Date(ms);
        const y = dt.getUTCFullYear();
        const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
        const d = String(dt.getUTCDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    function fnv1a32(str) {
        const s = String(str || '');
        let h = 2166136261;
        for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return h >>> 0;
    }

    function rankedShuffle(items, seedPrefix, keyFn) {
        return items
            .map(item => ({
                item,
                key: String(keyFn(item)),
                hash: fnv1a32(`${seedPrefix}::${keyFn(item)}`)
            }))
            .sort((a, b) => (a.hash - b.hash) || a.key.localeCompare(b.key))
            .map(entry => entry.item);
    }

    function parseDurationSec(durStr) {
        if (!durStr) return 0;
        const parts = String(durStr).split(':').map(n => parseInt(n, 10));
        if (parts.some(n => Number.isNaN(n))) return 0;
        if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
        if (parts.length === 2) return parts[0] * 60 + parts[1];
        return parts[0] || 0;
    }

    function formatDateJP(isoStr) {
        if (!isoStr) return '';
        const m = String(isoStr).match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
        if (m) return `${m[1]}/${m[2].padStart(2, '0')}/${m[3].padStart(2, '0')}`;
        return String(isoStr).slice(0, 10);
    }

    function formatViews(cnt) {
        if (cnt == null || Number.isNaN(Number(cnt))) return '';
        const n = Number(cnt);
        if (n >= 10000) {
            const man = n / 10000;
            return `${man >= 100 ? Math.round(man) : man.toFixed(1).replace(/\.0$/, '')}万回`;
        }
        return `${n.toLocaleString('ja-JP')}回`;
    }

    function getThumbUrl(videoId) {
        return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
    }

    // -------------------------------------------------------------------------
    // 2. 当日試合の有無判定（Wリーグ＋皇后杯）
    // -------------------------------------------------------------------------
    function hasGameOnDate(ymdDash, wSchedule, empressGames) {
        const info = getJstDateInfo(ymdDash);
        const targetSlash = info.ymdSlash;
        const wList = Array.isArray(wSchedule) ? wSchedule : [];
        for (let i = 0; i < wList.length; i++) {
            const g = wList[i];
            if (!g) continue;
            const d = String(g['試合日'] || '').replace(/-/g, '/');
            if (d === targetSlash) return true;
        }
        const eList = Array.isArray(empressGames) ? empressGames : [];
        for (let i = 0; i < eList.length; i++) {
            const g = eList[i];
            if (!g) continue;
            const d = String(g.date || g['試合日'] || '').replace(/-/g, '/');
            if (d === targetSlash) return true;
        }
        return false;
    }

    // -------------------------------------------------------------------------
    // 3. ① あの名勝負をもう一度（試合スコア × 簡易スポットライト2名 × 公式ハイライト動画）
    // -------------------------------------------------------------------------
    function fallbackAssignTopPick(sideData) {
        const players = Array.isArray(sideData && sideData.players) ? sideData.players : [];
        if (!players.length) return [];
        const p = players[0];
        return [{ player: p, tmpl: p.auto_template || 'shot_seq' }];
    }

    function buildSpotlightLookup(spotlightData) {
        const gamesObj = (spotlightData && spotlightData.games && typeof spotlightData.games === 'object')
            ? spotlightData.games
            : {};
        const normMap = new Map();
        const keys = Object.keys(gamesObj);
        for (let i = 0; i < keys.length; i++) {
            const k = keys[i];
            const parts = k.split('__');
            if (parts.length >= 3) {
                normMap.set(`${parts[0]}__${normText(parts[1])}__${normText(parts[2])}`, gamesObj[k]);
            }
        }
        return { gamesObj, normMap };
    }

    function resolveGameSpotlightPicks(gameKey, game, spotlightData, overridesData, lookup) {
        const lu = lookup || buildSpotlightLookup(spotlightData);
        const parts = String(gameKey || '').split('__');
        const dateStr = parts[0] || String((game && game['試合日']) || '').replace(/-/g, '/');
        const homeFull = parts[1] || (game && (game['HOME正式名'] || game['HOME'])) || '';
        const awayFull = parts[2] || (game && (game['AWAY正式名'] || game['AWAY'])) || '';
        const normKey = `${dateStr}__${normText(homeFull)}__${normText(awayFull)}`;
        const gameData = lu.gamesObj[gameKey] || lu.normMap.get(normKey) || null;
        if (!gameData) {
            return { ctx: null, homePick: null, awayPick: null, hasBothSpotlights: false, hasAnySpotlight: false };
        }

        const overrides = (overridesData && typeof overridesData === 'object') ? overridesData : {};
        const ov = overrides[gameKey] || overrides[normKey] || {};
        const assignFn = (globalScope.WLeagueSpotlight && typeof globalScope.WLeagueSpotlight.assignRanks === 'function')
            ? globalScope.WLeagueSpotlight.assignRanks
            : fallbackAssignTopPick;

        const isFut = game ? game['リーグ'] === 'フューチャー' : false;
        const homeScore = (gameData.home && gameData.home.team_pts != null)
            ? Number(gameData.home.team_pts)
            : Number(game && game['HOME得点']);
        const awayScore = (gameData.away && gameData.away.team_pts != null)
            ? Number(gameData.away.team_pts)
            : Number(game && game['AWAY得点']);

        const ctx = {
            gameKey,
            dateStr,
            dateDot: dateStr.replace(/\//g, '.'),
            dateCompact: dateStr.replace(/\//g, ''),
            divLabel: isFut ? 'FUTURE' : 'PREMIER',
            homeFull,
            awayFull,
            homeNick: getTeamNick(homeFull),
            awayNick: getTeamNick(awayFull),
            homeScore: Number.isNaN(homeScore) ? '-' : String(homeScore),
            awayScore: Number.isNaN(awayScore) ? '-' : String(awayScore)
        };

        const pickSide = (side, teamFull, sideData, ovSide) => {
            if (!sideData || !Array.isArray(sideData.players) || !sideData.players.length) return null;
            const ranks = assignFn(sideData, ovSide);
            const first = (Array.isArray(ranks) && ranks[0]) ? ranks[0] : null;
            const player = (first && first.player) ? first.player : sideData.players[0];
            if (!player || !player.name) return null;
            return {
                side,
                teamFull,
                sideData,
                ovSide: ovSide || null,
                player,
                tmpl: (first && first.tmpl) ? first.tmpl : (player.auto_template || 'shot_seq')
            };
        };

        const homePick = pickSide('home', homeFull, gameData.home, ov.home);
        const awayPick = pickSide('away', awayFull, gameData.away, ov.away);
        return {
            ctx,
            homePick,
            awayPick,
            hasBothSpotlights: Boolean(homePick && awayPick),
            hasAnySpotlight: Boolean(homePick || awayPick)
        };
    }

    function buildGameDatePatterns(dateSlash) {
        const m = String(dateSlash || '').match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
        if (!m) return [];
        const y = m[1];
        const mo = parseInt(m[2], 10);
        const da = parseInt(m[3], 10);
        const mm = String(mo).padStart(2, '0');
        const dd = String(da).padStart(2, '0');
        return [
            `${mo}.${da}.${y}`,
            `${mm}.${dd}.${y}`,
            `${y}.${mo}.${da}`,
            `${y}.${mm}.${dd}`
        ];
    }

    function matchHighlightVideos(scheduleList, videosList, spotlightData, overridesData) {
        const sched = Array.isArray(scheduleList) ? scheduleList : [];
        const videos = Array.isArray(videosList) ? videosList : [];
        const highlights = videos.filter(v => v && v.video_id && v.category === 'highlight');
        const spLookup = spotlightData ? buildSpotlightLookup(spotlightData) : null;

        const matched = [];
        for (let i = 0; i < sched.length; i++) {
            const g = sched[i];
            if (!g || !g['実施済'] || !g['試合日']) continue;
            const dSlash = String(g['試合日']).replace(/-/g, '/');
            const pats = buildGameDatePatterns(dSlash);
            const hFull = g['HOME正式名'] || g['HOME'] || '';
            const aFull = g['AWAY正式名'] || g['AWAY'] || '';
            const hNorm = normText(hFull);
            const aNorm = normText(aFull);
            const hShort = normText(g['HOME'] || getTeamNick(hFull));
            const aShort = normText(g['AWAY'] || getTeamNick(aFull));

            let bestVideo = null;
            let bestScore = -1;
            for (let j = 0; j < highlights.length; j++) {
                const v = highlights[j];
                const tList = Array.isArray(v.teams) ? v.teams.map(normText) : [];
                const titleN = normText(v.title || '');
                const teamsOk = (hNorm && aNorm && tList.includes(hNorm) && tList.includes(aNorm))
                    || (hShort && aShort && titleN.includes(hShort) && titleN.includes(aShort));
                if (!teamsOk) continue;

                const hasTitleDate = pats.some(p => titleN.includes(p));
                const pubSlash = formatDateJP(v.published_at);
                let dayDiff = 99;
                if (pubSlash && dSlash) {
                    const t1 = Date.parse(dSlash.replace(/\//g, '-') + 'T00:00:00Z');
                    const t2 = Date.parse(pubSlash.replace(/\//g, '-') + 'T00:00:00Z');
                    if (!Number.isNaN(t1) && !Number.isNaN(t2)) {
                        dayDiff = Math.round((t2 - t1) / 86400000);
                    }
                }
                if (!hasTitleDate && (dayDiff < 0 || dayDiff > 3)) continue;

                const score = (hasTitleDate ? 10 : 0) + (dayDiff >= 0 && dayDiff <= 2 ? 3 : 0);
                if (score > bestScore) {
                    bestScore = score;
                    bestVideo = v;
                }
            }

            if (bestVideo) {
                const hs = Number(g['HOME得点']);
                const as = Number(g['AWAY得点']);
                const diff = (!Number.isNaN(hs) && !Number.isNaN(as)) ? Math.abs(hs - as) : 99;
                const views = Number(bestVideo.view_count || 0);
                const isClose = diff <= 8 || Boolean(bestVideo.is_close_game);
                const gameKey = `${dSlash}__${hFull}__${aFull}`;
                const spotlight = spLookup
                    ? resolveGameSpotlightPicks(gameKey, g, spotlightData, overridesData, spLookup)
                    : { ctx: null, homePick: null, awayPick: null, hasBothSpotlights: false, hasAnySpotlight: false };
                matched.push({
                    id: `${gameKey}::${bestVideo.video_id}`,
                    gameKey,
                    teamPairKey: [hFull, aFull].sort().join('__'),
                    game: g,
                    video: bestVideo,
                    diff,
                    views,
                    isClose,
                    spotlight,
                    hasBothSpotlights: spotlight.hasBothSpotlights,
                    hasAnySpotlight: spotlight.hasAnySpotlight
                });
            }
        }
        return matched;
    }

    function selectDailyClassicGame(ymdDash, matchedGames, cooldownDays = 5, memoMap) {
        const list = Array.isArray(matchedGames) ? matchedGames : [];
        if (!list.length) return null;

        const closeBoth = list.filter(item => item.isClose && item.hasBothSpotlights);
        const allBoth = list.filter(item => item.hasBothSpotlights);
        const closeAny = list.filter(item => item.isClose && item.hasAnySpotlight);
        const closePool = list.filter(item => item.isClose);

        const basePool =
            closeBoth.length >= 8 ? closeBoth :
            allBoth.length >= 8 ? allBoth :
            closeAny.length >= 8 ? closeAny :
            closePool.length >= 8 ? closePool :
            list;

        return runFromCooldownEpoch(ymdDash, cooldownDays, memoMap, (dateStr, memo, cd) => {
            const cooldownGames = new Set();
            const cooldownPairs = new Set();
            for (let d = 1; d <= cd; d++) {
                const prev = memo.get(shiftYmdDash(dateStr, -d));
                if (prev) {
                    cooldownGames.add(prev.gameKey);
                    cooldownPairs.add(prev.teamPairKey);
                }
            }

            const ordered = rankedShuffle(basePool, `${dateStr}::classic`, item => item.id);

            return (
                ordered.find(item => !cooldownGames.has(item.gameKey) && !cooldownPairs.has(item.teamPairKey)) ||
                ordered.find(item => !cooldownGames.has(item.gameKey)) ||
                ordered[0] ||
                null
            );
        });
    }

    // -------------------------------------------------------------------------
    // 4. ② 選手の素顔（企画・Shorts 今日の2本）
    // -------------------------------------------------------------------------
    function buildPlayerFacePool(videosList) {
        const videos = Array.isArray(videosList) ? videosList : [];
        const nonHighlight = videos.filter(v => v && v.video_id && v.category !== 'highlight');
        if (!nonHighlight.length) return [];

        const tier1 = nonHighlight.filter(v => {
            const pub = String(v.published_at || '');
            const title = String(v.title || '');
            if (pub < '2026-09-01') return false;
            if (title.includes('プレーまとめ')) return false;
            const sec = parseDurationSec(v.duration);
            return (sec > 0 && sec <= 65) || v.category === 'interview';
        });
        if (tier1.length >= 15) return tier1;

        const tier2 = nonHighlight.filter(v => {
            const pub = String(v.published_at || '');
            const title = String(v.title || '');
            return pub >= '2026-09-01' && !title.includes('プレーまとめ');
        });
        if (tier2.length >= 15) return tier2;

        return nonHighlight;
    }

    function getFaceCategoryLabel(v) {
        if (!v) return '企画・その他';
        if (v.category === 'interview') return 'インタビュー';
        if (v.category === 'play_pickup') return '好プレー';
        const sec = parseDurationSec(v.duration);
        if (sec > 0 && sec <= 60) return '1分ショート';
        return '企画・その他';
    }

    function getVideoPlayerNames(v) {
        const fps = Array.isArray(v && v.featured_players) ? v.featured_players : [];
        const names = [];
        for (let i = 0; i < fps.length; i++) {
            if (fps[i] && fps[i].name) names.push(fps[i].name);
        }
        return names;
    }

    function selectDailyPlayerFaceVideos(ymdDash, pool, count = 2, cooldownDays = 7, memoMap) {
        const list = Array.isArray(pool) ? pool : [];
        const targetCount = Math.max(0, Number(count) || 0);
        if (!list.length || targetCount === 0) return [];

        return runFromCooldownEpoch(ymdDash, cooldownDays, memoMap, (dateStr, memo, cd) => {
            const cooldownVideoIds = new Set();
            const cooldownPlayers = new Set();
            for (let d = 1; d <= cd; d++) {
                const prev = memo.get(shiftYmdDash(dateStr, -d));
                const prevList = Array.isArray(prev) ? prev : (prev ? [prev] : []);
                for (let j = 0; j < prevList.length; j++) {
                    const pv = prevList[j];
                    if (!pv || !pv.video_id) continue;
                    cooldownVideoIds.add(pv.video_id);
                    const pNames = getVideoPlayerNames(pv);
                    for (let k = 0; k < pNames.length; k++) {
                        cooldownPlayers.add(pNames[k]);
                    }
                }
            }

            const ordered = rankedShuffle(list, `${dateStr}::face`, v => v.video_id);
            const picked = [];
            const usedIds = new Set();
            const usedPlayers = new Set();

            const passes = [
                (v) => !cooldownVideoIds.has(v.video_id) && !getVideoPlayerNames(v).some(n => usedPlayers.has(n) || cooldownPlayers.has(n)),
                (v) => !cooldownVideoIds.has(v.video_id) && !getVideoPlayerNames(v).some(n => usedPlayers.has(n)),
                (v) => !cooldownVideoIds.has(v.video_id),
                () => true
            ];

            for (let pi = 0; pi < passes.length && picked.length < targetCount; pi++) {
                const allow = passes[pi];
                for (let i = 0; i < ordered.length && picked.length < targetCount; i++) {
                    const v = ordered[i];
                    if (!v || !v.video_id || usedIds.has(v.video_id)) continue;
                    if (!allow(v)) continue;
                    picked.push(v);
                    usedIds.add(v.video_id);
                    const pNames = getVideoPlayerNames(v);
                    for (let k = 0; k < pNames.length; k++) usedPlayers.add(pNames[k]);
                }
            }

            return picked;
        });
    }

    function selectDailyPlayerFaceVideo(ymdDash, pool, cooldownDays = 7, memoMap) {
        const res = selectDailyPlayerFaceVideos(ymdDash, pool, 1, cooldownDays, memoMap);
        return res[0] || null;
    }

    const EXCLUDED_TIME_MACHINE_IDS = ['CdnFtwMj76g'];
    const EXCLUDED_TIME_MACHINE_KEYWORDS = ['真美子', '大谷', 'mamiko'];
    const TIME_MACHINE_MIN_AGE_DAYS = 730;
    // ○年前ラベル（Math.floor(diffDays / 365)）が 2年前〜6年前 になる上限（丸6年以内に絞る場合は 2190 に変更）
    const TIME_MACHINE_MAX_AGE_DAYS = 2554;

    function isExcludedTimeMachineVideo(v) {
        if (!v || !v.video_id) return true;
        if (EXCLUDED_TIME_MACHINE_IDS.includes(v.video_id)) return true;

        const title = String(v.title || '');
        // 長尺フル試合アーカイブ除外（category === 'full_game' および先頭【LIVE】）
        if (v.category === 'full_game') return true;
        if (/^\s*【\s*LIVE\s*】/i.test(title)) return true;

        // キーワード除外（「田中」単体は絶対に除外しない）
        const teamText = Array.isArray(v.teams) ? v.teams.join(' ') : '';
        const playerText = Array.isArray(v.featured_players)
            ? v.featured_players.map(p => (p && p.name) ? p.name : '').join(' ')
            : '';
        const haystack = `${title} ${teamText} ${playerText}`.toLowerCase();
        for (let i = 0; i < EXCLUDED_TIME_MACHINE_KEYWORDS.length; i++) {
            if (haystack.includes(EXCLUDED_TIME_MACHINE_KEYWORDS[i])) return true;
        }
        return false;
    }

    function buildTimeMachinePool(videosList, ymdDash) {
        const videos = Array.isArray(videosList) ? videosList : [];
        const mRef = String(ymdDash || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!mRef) return [];
        const refMs = Date.UTC(parseInt(mRef[1], 10), parseInt(mRef[2], 10) - 1, parseInt(mRef[3], 10));
        return videos.filter(v => {
            if (isExcludedTimeMachineVideo(v)) return false;
            const pubYmd = String(v.published_at || '').slice(0, 10);
            const mPub = pubYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
            if (!mPub) return false;
            const pubMs = Date.UTC(parseInt(mPub[1], 10), parseInt(mPub[2], 10) - 1, parseInt(mPub[3], 10));
            const diffDays = Math.floor((refMs - pubMs) / 86400000);
            return diffDays >= TIME_MACHINE_MIN_AGE_DAYS && diffDays <= TIME_MACHINE_MAX_AGE_DAYS;
        });
    }

    function selectDailyTimeMachineVideos(ymdDash, videosList, faceMemoOrExcludeIds, count = 2, cooldownDays = 21, memoMap) {
        const videos = Array.isArray(videosList) ? videosList : [];
        const targetCount = Math.max(0, Number(count) || 0);
        if (!videos.length || targetCount === 0) return [];

        return runFromCooldownEpoch(ymdDash, cooldownDays, memoMap, (dateStr, memo, cd) => {
            const pool = buildTimeMachinePool(videos, dateStr);
            if (!pool.length) return [];

            const cooldownIds = new Set();
            for (let d = 1; d <= cd; d++) {
                const prev = memo.get(shiftYmdDash(dateStr, -d));
                const prevList = Array.isArray(prev) ? prev : (prev ? [prev] : []);
                for (let j = 0; j < prevList.length; j++) {
                    if (prevList[j] && prevList[j].video_id) cooldownIds.add(prevList[j].video_id);
                }
            }

            const sameDayExcludeIds = new Set();
            if (faceMemoOrExcludeIds instanceof Map) {
                const faceList = faceMemoOrExcludeIds.get(dateStr) || [];
                for (let i = 0; i < faceList.length; i++) {
                    if (faceList[i] && faceList[i].video_id) sameDayExcludeIds.add(faceList[i].video_id);
                }
            } else if (faceMemoOrExcludeIds instanceof Set) {
                faceMemoOrExcludeIds.forEach(id => sameDayExcludeIds.add(id));
            } else if (Array.isArray(faceMemoOrExcludeIds)) {
                faceMemoOrExcludeIds.forEach(id => sameDayExcludeIds.add(id));
            }

            // 特定チーム・選手の重み付けは行わず、FNV-1a シードによる決定論的均等抽選
            const ordered = rankedShuffle(pool, `${dateStr}::timemachine`, v => v.video_id);
            const picked = [];
            const usedIds = new Set();

            // 段階緩和: (view >= 5000 & CD21) -> (view >= 3000 & CD21) -> (all & CD21) -> CD緩和
            const stages = [
                v => (Number(v.view_count) || 0) >= 5000 && !cooldownIds.has(v.video_id) && !sameDayExcludeIds.has(v.video_id),
                v => (Number(v.view_count) || 0) >= 3000 && !cooldownIds.has(v.video_id) && !sameDayExcludeIds.has(v.video_id),
                v => !cooldownIds.has(v.video_id) && !sameDayExcludeIds.has(v.video_id),
                v => (Number(v.view_count) || 0) >= 5000 && !sameDayExcludeIds.has(v.video_id),
                v => (Number(v.view_count) || 0) >= 3000 && !sameDayExcludeIds.has(v.video_id),
                v => !sameDayExcludeIds.has(v.video_id),
                () => true
            ];

            for (let si = 0; si < stages.length && picked.length < targetCount; si++) {
                const allow = stages[si];
                for (let i = 0; i < ordered.length && picked.length < targetCount; i++) {
                    const v = ordered[i];
                    if (!v || !v.video_id || usedIds.has(v.video_id)) continue;
                    if (!allow(v)) continue;
                    picked.push(v);
                    usedIds.add(v.video_id);
                }
            }
            return picked;
        });
    }

    function selectDailyTimeMachineVideo(ymdDash, videosList, faceMemoOrExcludeIds, cooldownDays = 21, memoMap) {
        const res = selectDailyTimeMachineVideos(ymdDash, videosList, faceMemoOrExcludeIds, 1, cooldownDays, memoMap);
        return res[0] || null;
    }

    function buildDailyBundle(ymdDash, inputs) {
        const data = inputs || {};
        const wSchedule = Array.isArray(data.schedule) ? data.schedule : [];
        const empressGames = Array.isArray(data.empressGames) ? data.empressGames : [];
        const videos = Array.isArray(data.videos) ? data.videos : [];
        const spotlightData = data.spotlightData || null;
        const overridesData = data.overridesData || {};

        const hasGameToday = hasGameOnDate(ymdDash, wSchedule, empressGames);
        const matchedClassics = matchHighlightVideos(wSchedule, videos, spotlightData, overridesData);
        const classic = selectDailyClassicGame(ymdDash, matchedClassics, 5);
        const mvpPool = buildMvpCandidatePool(data.awardsData || null, wSchedule);
        const facePool = buildPlayerFacePool(videos);
        const faceMemoMap = new Map();
        const playerFaces = selectDailyPlayerFaceVideos(ymdDash, facePool, 2, 7, faceMemoMap);
        const timeMachines = selectDailyTimeMachineVideos(ymdDash, videos, faceMemoMap, 1, 21);

        return {
            ymdDash,
            hasGameToday,
            classic,
            mvpPool,
            playerFaces,
            playerFace: playerFaces[0] || null,
            timeMachines,
            timeMachine: timeMachines[0] || null,
            counts: {
                matchedClassics: matchedClassics.length,
                matchedBothSpotlights: matchedClassics.filter(m => m.hasBothSpotlights).length,
                facePool: facePool.length,
                timeMachinePool: buildTimeMachinePool(videos, ymdDash).length
            }
        };
    }

    // -------------------------------------------------------------------------
    // 5. DOM 状態・データ取得・描画
    // -------------------------------------------------------------------------
    const UI_STATE = {
        hostClickBound: false,
        bdayClickBound: false,
        bdayMqBound: false,
        modalEventsBound: false,
        isModalOpen: false,
        bdayTickerTimer: null,
        bdayTickerTimeout: null,
        bdayTickerIdx: 0,
        imminentDelayTimer: null,
        imminentTickerTimer: null,
        imminentSwapTimer: null,
        imminentPaused: false,
        imminentHoverWired: false,
        selectedMvpKey: null,
        selectedMvpEntry: null,
        videoMap: new Map(),
        todayBirthdayItems: [],
        dailyQuiz: null,
        bootSeq: 0
    };

    function getWLeagueScheduleFromGlobal() {
        const st = (typeof APP_STATE !== 'undefined' && APP_STATE) ? APP_STATE : globalScope.APP_STATE;
        if (st && Array.isArray(st.schedule) && st.schedule.length) return st.schedule;
        const b = (st && st.bundle) || globalScope.W_LEAGUE_BUNDLE;
        return (b && Array.isArray(b.schedule)) ? b.schedule : [];
    }

    function ensureGameDayModalNodes() {
        if (typeof document === 'undefined') return { triggerWrap: null, triggerBtn: null, modal: null, slot: null };
        const stack = document.getElementById('home-lead-stack');
        let triggerWrap = document.getElementById('twp-game-day-trigger-wrap');
        if (!triggerWrap && stack) {
            triggerWrap = document.createElement('div');
            triggerWrap.id = 'twp-game-day-trigger-wrap';
            triggerWrap.className = 'twp-trigger-wrap';
            triggerWrap.hidden = true;
            triggerWrap.innerHTML = `
                <button type="button" id="twp-game-day-trigger" class="twp-trigger-btn"
                    aria-haspopup="dialog" aria-expanded="false" aria-controls="twp-modal">
                    <span class="twp-trigger-text">${esc(GAME_DAY_TRIGGER_LABEL)}</span>
                    <span class="twp-trigger-arrow" aria-hidden="true">→</span>
                </button>
            `;
            stack.insertBefore(triggerWrap, stack.firstChild);
        }

        let modal = document.getElementById('twp-modal');
        if (!modal && document.body) {
            modal = document.createElement('div');
            modal.id = 'twp-modal';
            modal.className = 'twp-modal';
            modal.setAttribute('role', 'dialog');
            modal.setAttribute('aria-modal', 'true');
            modal.setAttribute('aria-label', 'Fun');
            modal.hidden = true;
            modal.innerHTML = `
                <button type="button" class="twp-modal-close" aria-label="閉じる">×</button>
                <div class="twp-modal-dialog">
                    <div id="twp-modal-slot" class="twp-modal-slot"></div>
                </div>
            `;
            document.body.appendChild(modal);
        }

        const triggerBtn = document.getElementById('twp-game-day-trigger');
        const slot = document.getElementById('twp-modal-slot');
        if (!UI_STATE.modalEventsBound && triggerBtn && modal) {
            UI_STATE.modalEventsBound = true;
            let startedOnBackdrop = false;
            const isBackdropTarget = (target) => {
                if (!target) return false;
                if (typeof target.closest === 'function') {
                    if (target.closest('.twp-modal-close')) return false;
                    return !target.closest('#home-todays-wplus');
                }
                const dialog = modal.querySelector ? modal.querySelector('.twp-modal-dialog') : null;
                return target === modal || (dialog && target === dialog);
            };
            const markBackdropStart = (e) => {
                if (e && e.button != null && e.button !== 0) {
                    startedOnBackdrop = false;
                    return;
                }
                startedOnBackdrop = isBackdropTarget(e && e.target);
            };

            triggerBtn.addEventListener('click', () => openTodaysModal());
            modal.addEventListener('pointerdown', markBackdropStart);
            modal.addEventListener('mousedown', markBackdropStart);
            modal.addEventListener('pointercancel', () => {
                startedOnBackdrop = false;
            });
            modal.addEventListener('click', (e) => {
                if (e.target && typeof e.target.closest === 'function' && e.target.closest('.twp-modal-close')) {
                    startedOnBackdrop = false;
                    closeTodaysModal();
                    return;
                }
                // 背景（#home-todays-wplus 外側）で開始し背景上で離したクリックのみ閉じる
                const shouldClose = startedOnBackdrop && isBackdropTarget(e.target);
                startedOnBackdrop = false;
                if (shouldClose) {
                    closeTodaysModal();
                }
            });
            document.addEventListener('keydown', (e) => {
                if (e.defaultPrevented || e.key !== 'Escape' || !UI_STATE.isModalOpen) return;
                // 上位モーダル（ハイライト新聞・動画・試合詳細・汎用モーダル）が開いている場合はそちらを優先
                const hnOpen = document.querySelector('#wplus-newspaper-modal:not([hidden])');
                const vtOpen = document.querySelector('.vt-modal:not([hidden])');
                const mcOpen = document.querySelector('.mc-modal-backdrop:not([hidden])');
                const genOpen = document.querySelector('.modal-overlay.open');
                if (hnOpen || vtOpen || mcOpen || genOpen) return;
                closeTodaysModal();
            });
        }
        return { triggerWrap, triggerBtn, modal, slot };
    }

    function openTodaysModal() {
        if (typeof document === 'undefined') return;
        const host = document.getElementById('home-todays-wplus');
        const { triggerBtn, modal, slot } = ensureGameDayModalNodes();
        if (!host || !modal || !slot) return;
        if (host.parentNode !== slot) {
            slot.appendChild(host);
        }
        host.hidden = false;
        modal.hidden = false;
        UI_STATE.isModalOpen = true;
        if (document.documentElement && document.documentElement.classList) {
            document.documentElement.classList.add('twp-modal-open');
        }
        if (document.body && document.body.classList) {
            document.body.classList.add('twp-modal-open');
        }
        if (triggerBtn) triggerBtn.setAttribute('aria-expanded', 'true');

        const isBentoLayout = host.getAttribute('data-fun-layout') === 'bento';
        const newspaperTile = host.querySelector('.twp-bento-newspaper-tile');
        if (isBentoLayout && newspaperTile && !newspaperTile.classList.contains('hn-cover-ready')
            && globalScope.WPlusHighlightNewspaper && typeof globalScope.WPlusHighlightNewspaper.mountCover === 'function') {
            globalScope.WPlusHighlightNewspaper.mountCover(newspaperTile);
        }
        const quizBoardHost = document.getElementById('twp-bento-quiz-board-host');
        if (quizBoardHost && UI_STATE.dailyQuiz && globalScope.WLeagueRuleQuiz && typeof globalScope.WLeagueRuleQuiz.renderBoard2D === 'function') {
            const syncBoard = () => globalScope.WLeagueRuleQuiz.renderBoard2D(quizBoardHost, UI_STATE.dailyQuiz, 'twp-bento');
            if (typeof globalScope.requestAnimationFrame === 'function') {
                globalScope.requestAnimationFrame(syncBoard);
            } else {
                syncBoard();
            }
        }
    }

    function closeTodaysModal(options = {}) {
        if (typeof document === 'undefined') return;
        const host = document.getElementById('home-todays-wplus');
        const stack = document.getElementById('home-lead-stack');
        const modal = document.getElementById('twp-modal');
        const triggerBtn = document.getElementById('twp-game-day-trigger');
        if (modal) modal.hidden = true;
        UI_STATE.isModalOpen = false;
        if (document.documentElement && document.documentElement.classList) {
            document.documentElement.classList.remove('twp-modal-open');
        }
        if (document.body && document.body.classList) {
            document.body.classList.remove('twp-modal-open');
        }
        if (triggerBtn) triggerBtn.setAttribute('aria-expanded', 'false');
        if (host && stack && host.parentNode !== stack) {
            stack.appendChild(host);
        }
        if (host && options.keepInlineVisible !== true) {
            host.hidden = true;
        }
    }

    function getSyncKnownEmpressGames() {
        if (globalScope.W_LEAGUE_EMPRESS_DATA && Array.isArray(globalScope.W_LEAGUE_EMPRESS_DATA.games)) {
            return globalScope.W_LEAGUE_EMPRESS_DATA.games;
        }
        try {
            if (globalScope.sessionStorage) {
                const raw = globalScope.sessionStorage.getItem(EMPRESS_DATES_CACHE_KEY);
                if (raw) {
                    const dates = JSON.parse(raw);
                    if (Array.isArray(dates)) {
                        return dates.map(d => ({ date: String(d || '') }));
                    }
                }
            }
        } catch (_) { }
        return [];
    }

    function cacheEmpressGameDates(games) {
        if (!Array.isArray(games)) return;
        try {
            if (globalScope.sessionStorage) {
                const dates = Array.from(new Set(
                    games.map(g => g && String(g.date || g['試合日'] || '').replace(/-/g, '/')).filter(Boolean)
                ));
                globalScope.sessionStorage.setItem(EMPRESS_DATES_CACHE_KEY, JSON.stringify(dates));
            }
        } catch (_) { }
    }

    function syncLeadStackOrder(hasGameToday, options = {}) {
        const stack = document.getElementById('home-lead-stack');
        if (!stack) return;
        const isGameDay = Boolean(hasGameToday);
        stack.setAttribute('data-lead-ready', 'true');
        stack.classList.toggle('has-game-today', isGameDay);

        const host = document.getElementById('home-todays-wplus');
        const { triggerWrap } = ensureGameDayModalNodes();
        if (isGameDay) {
            if (triggerWrap) triggerWrap.hidden = false;
            if (host) {
                host.removeAttribute('data-twp-pending');
                host.removeAttribute('aria-busy');
            }
            if (host && !UI_STATE.isModalOpen) {
                if (host.parentNode !== stack) stack.appendChild(host);
                host.hidden = true;
            }
        } else {
            if (triggerWrap) triggerWrap.hidden = true;
            closeTodaysModal({ keepInlineVisible: true });
            if (host) {
                if (host.innerHTML) {
                    host.removeAttribute('data-twp-pending');
                    host.removeAttribute('aria-busy');
                    host.hidden = false;
                } else if (options.reservePending) {
                    host.setAttribute('data-twp-pending', 'true');
                    host.setAttribute('aria-busy', 'true');
                    host.hidden = false;
                }
            }
        }
    }

    // -------------------------------------------------------------------------
    // 5.5 当日限定 Birthdays コンパクトバナー（JST 当日 diffDays === 0 のみ）
    // -------------------------------------------------------------------------
    function getTodayBirthdayPlayers(ymdDash) {
        if (typeof globalScope.getNearbyBirthdayPlayers !== 'function') return [];
        const st = (typeof APP_STATE !== 'undefined' && APP_STATE) ? APP_STATE : globalScope.APP_STATE;
        const b = (st && st.bundle) || globalScope.W_LEAGUE_BUNDLE;
        const allPlayers = [
            ...((b && b.premier && Array.isArray(b.premier.players)) ? b.premier.players : []),
            ...((b && b.future && Array.isArray(b.future.players)) ? b.future.players : []),
            ...((st && Array.isArray(st.players)) ? st.players : []),
            ...((st && Array.isArray(st.earlyEntryPlayers)) ? st.earlyEntryPlayers : [])
        ];
        if (!allPlayers.length) return [];

        const info = getJstDateInfo(ymdDash);
        const m = info.ymdDash.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        const refDate = m
            ? new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10))
            : new Date();
        const items = globalScope.getNearbyBirthdayPlayers(allPlayers, 0, 0, refDate);
        return Array.isArray(items) ? items.filter(x => x && x.diffDays === 0) : [];
    }

    function isMobileBirthdayLayout() {
        if (typeof globalScope.isMobileLayout === 'function') {
            return globalScope.isMobileLayout(767);
        }
        if (typeof globalScope.matchMedia === 'function') {
            return globalScope.matchMedia('(max-width: 767px)').matches;
        }
        return false;
    }

    function stopTodayBirthdayTicker() {
        if (UI_STATE.bdayTickerTimer) {
            clearInterval(UI_STATE.bdayTickerTimer);
            UI_STATE.bdayTickerTimer = null;
        }
        if (UI_STATE.bdayTickerTimeout) {
            clearTimeout(UI_STATE.bdayTickerTimeout);
            UI_STATE.bdayTickerTimeout = null;
        }
    }

    function buildTodayBirthdayPlayerHtml(item, isTickerItem) {
        const photoFn = typeof globalScope.getPlayerPhotoHtml === 'function'
            ? globalScope.getPlayerPhotoHtml
            : null;
        const p = item.player;
        const pName = p['選手名'] || '';
        const teamNick = getTeamNick(p['チーム名'] || '');
        const avatarHtml = photoFn ? photoFn(p, 'birthday-avatar') : '';
        const extraCls = isTickerItem ? ' twp-bday-ticker-item is-entering' : '';
        return `
            <button type="button" class="twp-bday-player-btn${extraCls}"
                data-twp-bday-player="${esc(pName)}"
                title="${esc(pName)} (${esc(normalizeTeamDisplay(p['チーム名'] || ''))}) の個人詳細を見る">
                ${avatarHtml}
                <span class="twp-bday-player-name">${esc(pName)}</span>
                ${teamNick ? `<span class="twp-bday-player-team">${esc(teamNick)}</span>` : ''}
            </button>
        `;
    }

    function renderTodayBirthdayBannerHtml(todayItems, opts = {}) {
        const list = Array.isArray(todayItems) ? todayItems.filter(x => x && x.player && x.player['選手名']) : [];
        if (!list.length) return '';

        const isMobile = Boolean(opts && opts.isMobile);
        const shown = isMobile ? list.slice(0, 1) : list.slice(0, 2);
        const remain = Math.max(0, list.length - 2);

        const playersHtml = shown
            .map(item => buildTodayBirthdayPlayerHtml(item, isMobile && list.length > 1))
            .join('<span class="twp-bday-player-sep" aria-hidden="true"></span>');

        let moreBtnHtml = '';
        if (isMobile) {
            if (list.length >= 3) {
                moreBtnHtml = `<button type="button" class="twp-bday-more-btn" data-twp-bday-more="1" aria-haspopup="dialog" aria-controls="birthday-list-modal">一覧(${list.length})</button>`;
            }
        } else if (remain > 0) {
            moreBtnHtml = `<button type="button" class="twp-bday-more-btn" data-twp-bday-more="1" aria-haspopup="dialog" aria-controls="birthday-list-modal">ほか${remain}名</button>`;
        }

        return `
            <div class="twp-bday-label">
                <span class="twp-bday-dot" aria-hidden="true"></span>
                <span class="twp-bday-kicker notranslate" translate="no"><span class="twp-bday-kicker-prefix">TODAY'S </span>BIRTHDAY</span>
            </div>
            <span class="twp-bday-sep" aria-hidden="true"></span>
            <div class="twp-bday-players" aria-live="polite">${playersHtml}</div>
            ${moreBtnHtml}
        `;
    }

    function startTodayBirthdayTicker(banner, todayItems) {
        stopTodayBirthdayTicker();
        if (!banner || !banner.isConnected || !isMobileBirthdayLayout()) return;
        if (!Array.isArray(todayItems) || todayItems.length <= 1) return;

        const stage = banner.querySelector('.twp-bday-players');
        if (!stage) return;

        UI_STATE.bdayTickerIdx = 0;
        UI_STATE.bdayTickerTimer = setInterval(() => {
            if (!banner.isConnected || !isMobileBirthdayLayout() || (typeof document !== 'undefined' && document.hidden)) {
                if (!banner.isConnected || !isMobileBirthdayLayout()) {
                    stopTodayBirthdayTicker();
                }
                return;
            }
            const currentEl = stage.querySelector('.twp-bday-player-btn');
            if (currentEl) {
                currentEl.classList.remove('is-entering');
                currentEl.classList.add('is-leaving');
            }
            if (UI_STATE.bdayTickerTimeout) clearTimeout(UI_STATE.bdayTickerTimeout);
            UI_STATE.bdayTickerTimeout = setTimeout(() => {
                UI_STATE.bdayTickerTimeout = null;
                if (!stage.isConnected || !isMobileBirthdayLayout()) return;
                UI_STATE.bdayTickerIdx = (UI_STATE.bdayTickerIdx + 1) % todayItems.length;
                const nextItem = todayItems[UI_STATE.bdayTickerIdx];
                if (!nextItem) return;
                stage.innerHTML = buildTodayBirthdayPlayerHtml(nextItem, true);
            }, 760);
        }, 5200);
    }

    function bindTodayBirthdayBannerEvents(banner) {
        if (!banner) return;
        if (!UI_STATE.bdayClickBound) {
            UI_STATE.bdayClickBound = true;
            banner.addEventListener('click', (e) => {
                const playerBtn = e.target.closest('[data-twp-bday-player]');
                if (playerBtn) {
                    const pName = playerBtn.dataset.twpBdayPlayer;
                    if (pName && typeof globalScope.jumpToPlayerAcrossDivisions === 'function') {
                        globalScope.jumpToPlayerAcrossDivisions(pName);
                    }
                    return;
                }
                const moreBtn = e.target.closest('[data-twp-bday-more]');
                if (moreBtn && typeof globalScope.openBirthdayListModal === 'function') {
                    globalScope.openBirthdayListModal(UI_STATE.todayBirthdayItems);
                }
            });
        }
        if (!UI_STATE.bdayMqBound && typeof globalScope.matchMedia === 'function') {
            UI_STATE.bdayMqBound = true;
            const mq = globalScope.matchMedia('(max-width: 767px)');
            const onLayoutChange = () => refreshTodayBirthdayBanner();
            if (typeof mq.addEventListener === 'function') {
                mq.addEventListener('change', onLayoutChange);
            } else if (typeof mq.addListener === 'function') {
                mq.addListener(onLayoutChange);
            }
        }
    }

    function refreshTodayBirthdayBanner(ymdDash) {
        if (typeof document === 'undefined') return;
        stopTodayBirthdayTicker();
        const banner = document.getElementById('home-today-birthday-banner');
        if (!banner) return;

        const todayItems = getTodayBirthdayPlayers(ymdDash);
        UI_STATE.todayBirthdayItems = todayItems;
        if (!todayItems.length) {
            banner.hidden = true;
            banner.innerHTML = '';
            return;
        }
        const isMobile = isMobileBirthdayLayout();
        banner.hidden = false;
        banner.innerHTML = renderTodayBirthdayBannerHtml(todayItems, { isMobile });
        bindTodayBirthdayBannerEvents(banner);
        if (isMobile && todayItems.length > 1) {
            startTodayBirthdayTicker(banner, todayItems);
        }
    }

    // -------------------------------------------------------------------------
    // 6. HTML レンダリング
    // -------------------------------------------------------------------------
    function pickSpotlightStatRings(mini, pick) {
        const p = mini && mini.player;
        if (!p) return [];
        const sideData = (pick && pick.sideData) || {};
        const tmpl = String((pick && pick.tmpl) || p.auto_template || '');
        const comment = String((mini && mini.headlineRaw) || '');
        const text = `${tmpl} ${comment}`;

        const fgm = Number(p.fgm2 || 0) + Number(p.fgm3 || 0);
        const fga = Number(p.fga2 || 0) + Number(p.fga3 || 0);
        const fgm3 = Number(p.fgm3 || 0);
        const fga3 = Number(p.fga3 || 0);
        const ftm = Number(p.ftm || 0);
        const fta = Number(p.fta || 0);
        const pts = Number(p.pts || 0);
        const teamPts = Number(sideData.team_pts || 0);
        const reb = Number(p.reb || 0);
        const teamReb = Number(sideData.team_reb || 0);
        const ast = Number(p.ast || 0);
        const teamAst = Number(sideData.team_ast || 0);

        const mk = (key, label, num, den, unit) => {
            if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0 || num < 0) return null;
            const pct = Math.max(0, Math.min(100, Math.round((num / den) * 100)));
            return { key, label, num, den, unit, pct, valText: `${num}/${den}${unit}` };
        };

        const cand3p = mk('3p', '3P成功率', fgm3, fga3, '本');
        const candFg = mk('fg', 'FG成功率', fgm, fga, '本');
        const candFt = mk('ft', 'FT成功率', ftm, fta, '本');
        const candPts = mk('pts_share', 'チーム得点シェア', pts, teamPts, '点');
        const candReb = mk('reb_share', 'チームREBシェア', reb, teamReb, '本');
        const candAst = mk('ast_share', 'チームASTシェア', ast, teamAst, '本');

        let first = null;
        if ((/three_pt|3P|スリー/i.test(text)) && cand3p && fga3 >= 2) first = cand3p;
        else if ((/ast|アシスト|司令塔|パス/i.test(text)) && candAst && ast > 0) first = candAst;
        else if ((/reb|リバウンド|ゴール下/i.test(text)) && candReb && reb > 0) first = candReb;
        else if ((/ft|フリースロー/i.test(text)) && candFt && fta >= 2) first = candFt;
        else if (candFg && fga >= 4) first = candFg;
        else first = candPts || candFg || candReb || candAst || cand3p || candFt || null;

        if (!first) return [];

        const secondaryPool = [
            candPts,
            candFg,
            (reb > 0 ? candReb : null),
            (ast > 0 ? candAst : null),
            (fga3 >= 1 ? cand3p : null),
            (fta >= 1 ? candFt : null)
        ].filter(c => c && c.key !== first.key);

        const second = secondaryPool[0] || null;
        return second ? [first, second] : [first];
    }

    function renderSpotlightRingHtml(stat, idx) {
        if (!stat) return '';
        const r = 17;
        const circ = 2 * Math.PI * r;
        const dash = (stat.pct / 100) * circ;
        const cls = idx === 1 ? ' is-secondary' : '';
        return `
            <div class="twp-sp-ring-card${cls}" aria-label="${esc(stat.label)} ${stat.pct}% (${esc(stat.valText)})">
                <svg class="twp-sp-ring-svg" viewBox="0 0 44 44" aria-hidden="true">
                    <circle class="twp-sp-ring-track" cx="22" cy="22" r="${r}" fill="none" stroke-width="5.2" />
                    <circle class="twp-sp-ring-fill" cx="22" cy="22" r="${r}" fill="none" stroke-width="5.2"
                        stroke-dasharray="${dash.toFixed(2)} ${circ.toFixed(2)}"
                        stroke-linecap="round" transform="rotate(-90 22 22)" />
                    <text x="22" y="25.5" text-anchor="middle" class="twp-sp-ring-pct">${stat.pct}%</text>
                </svg>
                <div class="twp-sp-ring-meta">
                    <span class="twp-sp-ring-lbl">${esc(stat.label)}</span>
                    <span class="twp-sp-ring-val">${esc(stat.valText)}</span>
                </div>
            </div>
        `;
    }

    function buildSingleSpotlightRowHtml(ctx, pick, usedEndings, options) {
        const spApi = globalScope.WLeagueSpotlight;
        if (!ctx || !pick || !spApi || typeof spApi.buildMiniSpotlight !== 'function') return '';
        const opts = options || {};
        const mini = spApi.buildMiniSpotlight(
            pick.side,
            pick.teamFull,
            pick.sideData,
            pick.ovSide,
            pick.tmpl,
            ctx,
            pick.player,
            usedEndings || new Set()
        );
        if (!mini || !mini.player) return '';
        const fullName = mini.player.name || '';
        const surname = extractPlayerSurname(fullName);
        const cleanSurname = String(surname || '').replace(/[\s\u3000]+/g, '');
        const isNameGe4 = Array.from(cleanSurname).length >= 4;
        const styleAttr = `--twp-sp-em-light:${esc(mini.emColorLight)};--twp-sp-em-dark:${esc(mini.emColorDark)}`;
        const rings = pickSpotlightStatRings(mini, pick);
        const ringsHtml = rings.length
            ? `<div class="twp-sp-rings">${rings.map((st, idx) => renderSpotlightRingHtml(st, idx)).join('')}</div>`
            : '';
        if (opts.clickableCard) {
            const fullUniformHtml = (typeof globalScope.getPlayerPhotoHtml === 'function')
                ? globalScope.getPlayerPhotoHtml({
                    '選手名': fullName,
                    'チーム名': pick.teamFull,
                    '背番号': mini.player.no
                }, 'hot-avatar')
                : mini.uniformSvg;
            const mcDate = esc(opts.mcDate || ctx.dateStr || '');
            const mcHome = esc(opts.mcHome || ctx.homeFull || '');
            const mcAway = esc(opts.mcAway || ctx.awayFull || '');
            return `
                <div class="twp-mini-sp-row twp-spotlight-card${isNameGe4 ? ' is-name-ge4' : ''}" style="${styleAttr}"
                    role="button" tabindex="0"
                    data-twp-mc-date="${mcDate}"
                    data-twp-mc-a="${mcHome}"
                    data-twp-mc-b="${mcAway}"
                    aria-label="${esc(surname)} の試合スコアボードを開く">
                    <div class="twp-mini-sp-head">
                        <span class="twp-spotlight-tank-uni">${fullUniformHtml}</span>
                        <span class="twp-mini-sp-surname">${esc(surname)}</span>
                        ${ringsHtml}
                    </div>
                    <p class="twp-mini-sp-comment">${mini.headlineHtml}</p>
                </div>
            `;
        }
        return `
            <div class="twp-mini-sp-row${isNameGe4 ? ' is-name-ge4' : ''}" style="${styleAttr}">
                <div class="twp-mini-sp-head">
                    <button type="button" class="twp-mini-sp-player" data-sp-player="${esc(fullName)}" aria-label="${esc(fullName)} の選手詳細を見る">
                        <span class="twp-mini-sp-uni">${mini.uniformSvg}</span>
                        <span class="twp-mini-sp-surname">${esc(surname)}</span>
                    </button>
                    ${ringsHtml}
                </div>
                <p class="twp-mini-sp-comment">${mini.headlineHtml}</p>
            </div>
        `;
    }

    function formatMvpDisplayName(rawName) {
        const trimmed = String(rawName || '').trim().replace(/[\s\u3000]+/g, ' ');
        if (!trimmed) return '';
        const cleanLen = Array.from(trimmed.replace(/[\s\u3000]+/g, '')).length;
        if (cleanLen >= 7) {
            return extractPlayerSurname(trimmed);
        }
        return trimmed;
    }

    function formatMvpFactLine(text) {
        return String(text || '')
            .replace(/[（(]\s*WIA\+\s*[\d.,]+\s*[）)]/gi, '')
            .replace(/。+\s*$/, '')
            .trim();
    }

    function formatMvpDateTag(dateStr) {
        const m = String(dateStr || '').match(/(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
        if (!m) return '';
        const mm = String(Number(m[2])).padStart(2, '0');
        const dd = String(Number(m[3])).padStart(2, '0');
        return `${mm}/${dd} GAME`;
    }

    function buildMvpCandidatePool(awardsData, scheduleList) {
        if (!awardsData || !awardsData.days || typeof awardsData.days !== 'object') return [];
        const dates = Array.isArray(awardsData.dates_order) && awardsData.dates_order.length
            ? awardsData.dates_order
            : Object.keys(awardsData.days);
        const schedList = Array.isArray(scheduleList) ? scheduleList : [];
        const pool = [];
        for (let i = 0; i < dates.length; i++) {
            const d = String(dates[i] || '').replace(/-/g, '/');
            const dayObj = awardsData.days[d] || awardsData.days[dates[i]];
            if (!dayObj) continue;
            if ((awardsData.latest_date === d && awardsData.is_provisional) || dayObj.is_provisional) continue;
            const dayGames = schedList.filter(g => g && String(g['試合日'] || '').replace(/-/g, '/') === d);
            if (dayGames.length > 0 && (dayGames.some(g => !g['実施済']) || dayGames.some(g => Boolean(g['is_provisional'])))) {
                continue;
            }
            ['premier', 'future'].forEach(div => {
                const aw = dayObj[div] && dayObj[div].awards;
                const mvp = aw && aw.mvp;
                if (!mvp || !mvp.player) return;
                const teamKey = normText(mvp.team || mvp.team_short || '');
                const game = dayGames.find(g => {
                    const h = normText(g['HOME正式名'] || g['HOME'] || '');
                    const a = normText(g['AWAY正式名'] || g['AWAY'] || '');
                    return h === teamKey || a === teamKey || (teamKey && (h.includes(teamKey) || a.includes(teamKey)));
                }) || null;
                pool.push({
                    key: `${d}__${div}__${mvp.player}`,
                    dateStr: d,
                    div,
                    mvp,
                    awards: aw,
                    game
                });
            });
        }
        return pool;
    }

    function pickRandomMvpEntry(pool) {
        if (!Array.isArray(pool) || !pool.length) {
            UI_STATE.selectedMvpEntry = null;
            return null;
        }
        if (UI_STATE.selectedMvpKey) {
            const existing = pool.find(item => item.key === UI_STATE.selectedMvpKey);
            if (existing) {
                UI_STATE.selectedMvpEntry = existing;
                return existing;
            }
        }
        const picked = pool[Math.floor(Math.random() * pool.length)] || pool[0];
        UI_STATE.selectedMvpKey = picked.key;
        UI_STATE.selectedMvpEntry = picked;
        return picked;
    }

    function renderMvpTileHtml(entry) {
        if (!entry || !entry.mvp) {
            return `<section id="twp-bento-mvp-tile" class="twp-bento-mvp-tile" aria-label="バックナンバー MVP" hidden></section>`;
        }
        const mvp = entry.mvp;
        const dateTag = formatMvpDateTag(entry.dateStr || (entry.game && entry.game['試合日']) || '');
        const displayName = formatMvpDisplayName(mvp.player);
        const teamFull = mvp.team || mvp.team_short || '';
        const fullUniformHtml = (typeof globalScope.getPlayerPhotoHtml === 'function')
            ? globalScope.getPlayerPhotoHtml({
                '選手名': mvp.player,
                'チーム名': teamFull,
                '背番号': mvp.jersey != null ? String(mvp.jersey) : ''
            }, 'hot-avatar')
            : '';
        const factText = formatMvpFactLine(mvp.fact_line || '');
        const mcDate = (entry.game && entry.game['試合日']) || entry.dateStr || '';
        const mcHome = (entry.game && (entry.game['HOME正式名'] || entry.game['HOME'])) || teamFull;
        const mcAway = (entry.game && (entry.game['AWAY正式名'] || entry.game['AWAY'])) || '';
        const mcAttrs = (mcDate && mcHome && mcAway)
            ? `data-twp-mc-date="${esc(mcDate)}" data-twp-mc-a="${esc(mcHome)}" data-twp-mc-b="${esc(mcAway)}"`
            : '';

        let visualData = null;
        try {
            const maApi = globalScope.MatchdayLeadersAPI;
            if (maApi && typeof maApi.buildMvpVisualData === 'function') {
                visualData = maApi.buildMvpVisualData(mvp, entry.awards || {}, entry.div || 'premier');
            }
        } catch (e) {
            visualData = null;
        }
        const divCls = entry.div === 'future' ? 'is-future' : 'is-premier';
        const roleAttr = visualData && visualData.role ? ` data-mvp-role="${esc(visualData.role)}"` : '';
        const mvpBodyHtml = visualData && visualData.bodyHtml ? visualData.bodyHtml : '';

        return `
            <section id="twp-bento-mvp-tile" class="twp-bento-mvp-tile" aria-label="バックナンバー MVP">
                <div class="twp-bento-mvp-head">
                    <h3 class="twp-col-title"><span class="twp-col-title-text">バックナンバー MVP</span></h3>
                    ${dateTag ? `<span class="twp-mvp-date-tag">${esc(dateTag)}</span>` : ''}
                </div>
                <div class="twp-mvp-card ${divCls}" role="button" tabindex="0" ${mcAttrs}${roleAttr}
                    aria-label="${esc(displayName)} の試合スコアボードを開く">
                    <div class="twp-mvp-card-head">
                        ${fullUniformHtml ? `<span class="twp-mvp-tank-uni">${fullUniformHtml}</span>` : ''}
                        <span class="twp-mvp-surname">${esc(displayName)}</span>
                    </div>
                    ${mvpBodyHtml ? mvpBodyHtml : (factText ? `<p class="twp-mvp-card-fact">${esc(factText)}</p>` : '')}
                </div>
            </section>
        `;
    }

    function renderMiniSpotlightHtml(classic) {
        const sp = classic && classic.spotlight;
        const spApi = globalScope.WLeagueSpotlight;
        if (!sp || !sp.ctx || !spApi || typeof spApi.buildMiniSpotlight !== 'function') return '';

        const picks = [sp.homePick, sp.awayPick].filter(Boolean);
        if (!picks.length) return '';

        const usedEndings = new Set();
        const rowsHtml = picks.map(pick => buildSingleSpotlightRowHtml(sp.ctx, pick, usedEndings)).join('');

        if (!rowsHtml) return '';
        return `<div class="twp-mini-sp-list" aria-label="この試合の注目選手">${rowsHtml}</div>`;
    }

    function renderClassicColumnHtml(classic, fallbackHighlight, fallbackGame, isBentoLayout) {
        if (classic) {
            const g = classic.game;
            const v = classic.video;
            const viewsStr = formatViews(v.view_count);
            const pubStr = formatDateJP(v.published_at);
            const miniSpHtml = isBentoLayout ? '' : renderMiniSpotlightHtml(classic);
            const rawDiff = classic.diff != null
                ? Number(classic.diff)
                : Math.abs(Number(g && g['HOME得点']) - Number(g && g['AWAY得点']));
            const diffBadgeHtml = (Number.isFinite(rawDiff) && rawDiff >= 1)
                ? `<span class="twp-diff-badge is-top-left">${rawDiff}点差</span>`
                : '';

            return `
                <div class="twp-classic-stack">
                    <button type="button" class="twp-video-btn"
                        data-twp-play="${esc(v.video_id)}"
                        data-twp-play-source="classic"
                        aria-label="${esc(v.title || '公式ハイライト')} を再生">
                        <div class="twp-thumb-frame">
                            <img class="twp-thumb-img" src="${esc(getThumbUrl(v.video_id))}" alt="${esc(v.title || '')}" loading="lazy" decoding="async">
                            <span class="twp-play-overlay" aria-hidden="true">${PLAY_SVG}</span>
                            ${diffBadgeHtml}
                            ${v.duration ? `<span class="twp-dur-badge is-top-right">${esc(v.duration)}</span>` : ''}
                            <div class="twp-face-title-overlay">
                                <h4 class="twp-face-title">${esc(v.title || '')}</h4>
                            </div>
                        </div>
                        <div class="twp-video-info">
                            <h4 class="twp-video-title twp-classic-title-pc">${esc(v.title || '')}</h4>
                            <div class="twp-video-meta">
                                ${pubStr ? `<span>${esc(pubStr)}</span>` : ''}
                                ${viewsStr ? `<span>${esc(viewsStr)}再生</span>` : ''}
                            </div>
                        </div>
                    </button>

                    ${miniSpHtml ? `<div class="twp-postit-box">${miniSpHtml}</div>` : ''}
                </div>
            `;
        }

        if (fallbackHighlight) {
            const v = fallbackHighlight;
            const viewsStr = formatViews(v.view_count);
            const pubStr = formatDateJP(v.published_at);
            return `
                <div class="twp-classic-stack">
                    <button type="button" class="twp-video-btn"
                        data-twp-play="${esc(v.video_id)}"
                        data-twp-play-source="classic-fallback"
                        aria-label="${esc(v.title || '公式ハイライト')} を再生">
                        <div class="twp-thumb-frame">
                            <img class="twp-thumb-img" src="${esc(getThumbUrl(v.video_id))}" alt="${esc(v.title || '')}" loading="lazy" decoding="async">
                            <span class="twp-play-overlay" aria-hidden="true">${PLAY_SVG}</span>
                            ${v.duration ? `<span class="twp-dur-badge is-top-right">${esc(v.duration)}</span>` : ''}
                            <div class="twp-face-title-overlay">
                                <h4 class="twp-face-title">${esc(v.title || '')}</h4>
                            </div>
                        </div>
                        <div class="twp-video-info">
                            <h4 class="twp-video-title twp-classic-title-pc">${esc(v.title || '')}</h4>
                            <div class="twp-video-meta">
                                ${pubStr ? `<span>${esc(pubStr)}</span>` : ''}
                                ${viewsStr ? `<span>${esc(viewsStr)}再生</span>` : ''}
                            </div>
                        </div>
                    </button>
                </div>
            `;
        }

        if (fallbackGame) {
            const g = fallbackGame;
            const homeFull = g['HOME正式名'] || g['HOME'] || '';
            const awayFull = g['AWAY正式名'] || g['AWAY'] || '';
            return `
                <div class="twp-classic-stack">
                    <button type="button" class="twp-classic-score-btn"
                        data-twp-mc-date="${esc(g['試合日'])}"
                        data-twp-mc-a="${esc(homeFull)}"
                        data-twp-mc-b="${esc(awayFull)}">
                        <div class="twp-classic-score-top">
                            <span class="twp-classic-meta-left"><span>${esc(g['試合日'])}</span></span>
                            <span class="twp-close-tag">試合結果</span>
                        </div>
                        <div class="twp-score-teams">
                            <div class="twp-score-row">
                                <span class="twp-score-team">${getTeamLogo(homeFull)}<span class="twp-score-team-name">${esc(getTeamNick(homeFull))}</span></span>
                                <span class="twp-score-num">${esc(g['HOME得点'])}</span>
                            </div>
                            <div class="twp-score-row">
                                <span class="twp-score-team">${getTeamLogo(awayFull)}<span class="twp-score-team-name">${esc(getTeamNick(awayFull))}</span></span>
                                <span class="twp-score-num">${esc(g['AWAY得点'])}</span>
                            </div>
                        </div>
                        <div class="twp-score-cta">スコア・スタッツを見る →</div>
                    </button>
                </div>
            `;
        }

        return '<div class="twp-empty-box">名勝負ピックアップを準備中です。</div>';
    }

    function renderPlayerFaceColumnHtml(videos) {
        const list = Array.isArray(videos) ? videos.filter(v => v && v.video_id) : (videos && videos.video_id ? [videos] : []);
        if (!list.length) {
            return '<div class="twp-empty-box">選手動画データを読み込めませんでした。</div>';
        }

        const itemsHtml = list.map(video => {
            const pubStr = formatDateJP(video.published_at);
            const viewsStr = formatViews(video.view_count);
            const thumbUrl = getThumbUrl(video.video_id);
            const metaHtml = (pubStr || viewsStr)
                ? `<div class="twp-video-meta">${pubStr ? `<span>${esc(pubStr)}</span>` : ''}${viewsStr ? `<span>${esc(viewsStr)}再生</span>` : ''}</div>`
                : '';

            const tagsHtml = buildVideoTagsHtml(video);

            return `
                <div class="twp-face-item">
                    <button type="button" class="twp-video-btn"
                        data-twp-play="${esc(video.video_id)}"
                        data-twp-play-source="face"
                        aria-label="${esc(video.title || 'すきま時間に ちょっとひと息 動画')} を再生">
                        <div class="twp-face-thumb-box">
                            <img class="twp-face-thumb-bg" src="${esc(thumbUrl)}" alt="" aria-hidden="true" loading="lazy" decoding="async">
                            <img class="twp-face-thumb-fg" src="${esc(thumbUrl)}" alt="${esc(video.title || '')}" loading="lazy" decoding="async">
                            <span class="twp-play-overlay" aria-hidden="true">${PLAY_SVG}</span>
                            ${video.duration ? `<span class="twp-dur-badge is-top-right">${esc(video.duration)}</span>` : ''}
                            <div class="twp-face-title-overlay">
                                <h4 class="twp-face-title">${esc(video.title || '')}</h4>
                            </div>
                        </div>
                        ${metaHtml}
                    </button>
                    ${tagsHtml}
                </div>
            `;
        }).join('');

        return `<div class="twp-face-list">${itemsHtml}</div>`;
    }

    function buildVideoTagsHtml(video) {
        const teamList = Array.isArray(video && video.teams) ? video.teams : [];
        const playerList = Array.isArray(video && video.featured_players) ? video.featured_players : [];
        const teamChips = teamList
            .slice(0, 3)
            .filter(Boolean)
            .map(t => `<button type="button" class="twp-chip-team" data-twp-filter-team="${esc(t)}" title="${esc(normalizeTeamDisplay(t))}の動画で絞り込む">${esc(getTeamNick(t))}</button>`)
            .join('');
        const playerChips = playerList
            .slice(0, 3)
            .filter(p => p && p.name)
            .map(p => `<button type="button" class="twp-chip-player" data-sp-player="${esc(p.name)}" title="${esc(p.name)}選手のプロフィール＆成績を見る">${esc(p.name)} ↗</button>`)
            .join('');
        const extraPlayers = playerList.length > 3
            ? `<span class="twp-chip-more">+${playerList.length - 3}名</span>`
            : '';
        return (teamChips || playerChips)
            ? `<div class="twp-face-tags">${teamChips}${playerChips}${extraPlayers}</div>`
            : '';
    }

    function calcYearsAgoLabel(publishedAt, ymdDash) {
        const pubYmd = String(publishedAt || '').slice(0, 10);
        const mPub = pubYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        const mRef = String(ymdDash || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!mPub || !mRef) return '';
        const pubMs = Date.UTC(parseInt(mPub[1], 10), parseInt(mPub[2], 10) - 1, parseInt(mPub[3], 10));
        const refMs = Date.UTC(parseInt(mRef[1], 10), parseInt(mRef[2], 10) - 1, parseInt(mRef[3], 10));
        const diffDays = Math.floor((refMs - pubMs) / 86400000);
        const years = Math.max(1, Math.floor(diffDays / 365));
        return `${years}年前`;
    }

    function renderTimeMachineHtml(videos, ymdDash, isBentoLayout) {
        const list = Array.isArray(videos)
            ? videos.filter(v => v && v.video_id)
            : (videos && videos.video_id ? [videos] : []);
        if (!list.length) {
            return '<div class="twp-empty-box">タイムマシン動画を準備中です。</div>';
        }

        const itemsHtml = list.map((video, idx) => {
            const thumbUrl = getThumbUrl(video.video_id);
            const yearsStr = calcYearsAgoLabel(video.published_at, ymdDash);
            const pubStr = formatDateJP(video.published_at);
            const viewsStr = formatViews(video.view_count);
            const metaHtml = (yearsStr || pubStr || viewsStr)
                ? `<div class="twp-tm-meta">${yearsStr ? `<span class="twp-tm-years-badge">${esc(yearsStr)}</span>` : ''}${pubStr ? `<span>${esc(pubStr)}</span>` : ''}${viewsStr ? `<span>${esc(viewsStr)}再生</span>` : ''}</div>`
                : '';
            const tagsHtml = buildVideoTagsHtml(video);
            const extraCls = (isBentoLayout && idx >= 1) ? ' is-timemachine-extra' : '';

            return `
                <div class="twp-tm-item${extraCls}">
                    <button type="button" class="twp-video-btn"
                        data-twp-play="${esc(video.video_id)}"
                        data-twp-play-source="timemachine"
                        aria-label="${esc(video.title || 'あの頃にタイムスリップ動画')} を再生">
                        <div class="twp-crt-bezel">
                            <div class="twp-crt-screen">
                                <img class="twp-crt-img" src="${esc(thumbUrl)}" alt="${esc(video.title || '')}" loading="lazy" decoding="async">
                                <span class="twp-crt-scanlines" aria-hidden="true"></span>
                                <span class="twp-crt-glass" aria-hidden="true"></span>
                                <span class="twp-play-overlay" aria-hidden="true">${PLAY_SVG}</span>
                                ${video.duration ? `<span class="twp-dur-badge is-top-right">${esc(video.duration)}</span>` : ''}
                                <div class="twp-crt-title-overlay">
                                    <h4 class="twp-crt-title">${esc(video.title || '')}</h4>
                                </div>
                            </div>
                            <div class="twp-crt-panel" aria-hidden="true">
                                <span class="twp-crt-dial"></span>
                                <span class="twp-crt-dial is-sub"></span>
                                <span class="twp-crt-led"></span>
                                <span class="twp-crt-speaker"><span></span><span></span><span></span><span></span></span>
                            </div>
                        </div>
                        <h4 class="twp-crt-title-below">${esc(video.title || '')}</h4>
                        ${metaHtml}
                    </button>
                    ${tagsHtml}
                </div>
            `;
        }).join('');

        return `<div class="twp-tm-list">${itemsHtml}</div>`;
    }

    function bindWidgetEvents(host, videoMap) {
        if (!host) return;
        UI_STATE.videoMap = videoMap || new Map();

        if (!UI_STATE.hostClickBound) {
            UI_STATE.hostClickBound = true;
            host.addEventListener('click', (e) => {
                const playerBtn = e.target.closest('[data-sp-player]');
                if (playerBtn) {
                    const pName = playerBtn.dataset.spPlayer;
                    if (UI_STATE.isModalOpen) closeTodaysModal();
                    if (pName && typeof globalScope.jumpToPlayerAcrossDivisions === 'function') {
                        globalScope.jumpToPlayerAcrossDivisions(pName);
                    }
                    return;
                }

                const teamBtn = e.target.closest('[data-twp-filter-team]');
                if (teamBtn) {
                    const tName = teamBtn.dataset.twpFilterTeam;
                    if (tName) {
                        if (UI_STATE.isModalOpen) closeTodaysModal();
                        if (typeof globalScope.switchTab === 'function') {
                            globalScope.switchTab('tab-videos');
                        }
                        const sel = document.getElementById('vt-team-select');
                        if (sel) {
                            sel.value = tName;
                            sel.dispatchEvent(new Event('change', { bubbles: true }));
                        }
                    }
                    return;
                }

                const mcBtn = e.target.closest('[data-twp-mc-date]');
                if (mcBtn) {
                    const d = mcBtn.dataset.twpMcDate;
                    const a = mcBtn.dataset.twpMcA;
                    const b = mcBtn.dataset.twpMcB;
                    if (typeof globalScope.openMatchCenterDetailByMatch === 'function') {
                        globalScope.openMatchCenterDetailByMatch(d, a, b);
                    }
                    return;
                }

                const playBtn = e.target.closest('[data-twp-play]');
                if (playBtn) {
                    const vid = playBtn.dataset.twpPlay;
                    const vObj = UI_STATE.videoMap.get(vid) || null;
                    if (globalScope.WLeagueVideoTheater && typeof globalScope.WLeagueVideoTheater.openVideo === 'function') {
                        globalScope.WLeagueVideoTheater.openVideo(vid, vObj);
                    }
                    return;
                }
                const quizBtn = e.target.closest('[data-twp-quiz-choice]');
                if (quizBtn) {
                    const tile = quizBtn.closest('.twp-bento-quiz-tile');
                    if (!tile || tile.dataset.quizAnswered === '1') return;
                    const chosen = Number(quizBtn.dataset.twpQuizChoice);
                    const ansIdx = Number(tile.dataset.quizAnswerIndex);
                    tile.dataset.quizAnswered = '1';
                    tile.querySelectorAll('[data-twp-quiz-choice]').forEach(btn => {
                        const idx = Number(btn.dataset.twpQuizChoice);
                        btn.disabled = true;
                        btn.setAttribute('aria-pressed', idx === chosen ? 'true' : 'false');
                        if (idx === ansIdx) btn.classList.add('is-correct');
                        else if (idx === chosen) btn.classList.add('is-wrong');
                    });
                    const fb = tile.querySelector('.twp-bento-quiz-feedback');
                    const statusEl = tile.querySelector('.twp-bento-quiz-status');
                    if (statusEl) {
                        const ok = chosen === ansIdx;
                        statusEl.textContent = ok ? '正解！' : '不正解';
                        statusEl.classList.toggle('is-correct', ok);
                        statusEl.classList.toggle('is-wrong', !ok);
                    }
                    if (fb) fb.hidden = false;
                    return;
                }
                const jumpRuleBtn = e.target.closest('[data-twp-jump-rule]');
                if (jumpRuleBtn) {
                    if (UI_STATE.isModalOpen) closeTodaysModal();
                    if (typeof globalScope.switchTab === 'function') {
                        globalScope.switchTab('tab-fanzone');
                    }
                    const reduced = typeof globalScope.matchMedia === 'function'
                        && globalScope.matchMedia('(prefers-reduced-motion: reduce)').matches;
                    setTimeout(() => {
                        const el = document.getElementById('home-rule-teaser');
                        if (el) el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
                    }, 70);
                    return;
                }
                const openRuleModalBtn = e.target.closest('[data-twp-open-rule-modal]');
                if (openRuleModalBtn) {
                    const caseId = openRuleModalBtn.dataset.twpOpenRuleModal || '';
                    if (UI_STATE.isModalOpen) closeTodaysModal();
                    if (globalScope.WLeagueRuleQuiz && typeof globalScope.WLeagueRuleQuiz.openCaseById === 'function') {
                        globalScope.WLeagueRuleQuiz.openCaseById(caseId);
                    }
                    return;
                }
                const imminentPlayerBtn = e.target.closest('[data-twp-imminent-player]');
                if (imminentPlayerBtn) {
                    const pName = imminentPlayerBtn.dataset.twpImminentPlayer;
                    if (UI_STATE.isModalOpen) closeTodaysModal();
                    if (pName && typeof globalScope.jumpToPlayerAcrossDivisions === 'function') {
                        globalScope.jumpToPlayerAcrossDivisions(pName);
                    }
                    return;
                }
                const jumpMsBtn = e.target.closest('[data-twp-jump-milestones]');
                if (jumpMsBtn) {
                    if (UI_STATE.isModalOpen) closeTodaysModal();
                    if (typeof globalScope.switchTab === 'function') {
                        globalScope.switchTab('tab-club');
                    }
                    if (typeof globalScope.renderHomeMilestoneBanner === 'function') {
                        globalScope.renderHomeMilestoneBanner();
                    }
                    const reduced = typeof globalScope.matchMedia === 'function'
                        && globalScope.matchMedia('(prefers-reduced-motion: reduce)').matches;
                    const scrollTarget = () => {
                        const el = document.getElementById('home-milestone-banner');
                        if (el) el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
                    };
                    if (typeof globalScope.requestAnimationFrame === 'function') {
                        globalScope.requestAnimationFrame(() => setTimeout(scrollTarget, 60));
                    } else {
                        setTimeout(scrollTarget, 60);
                    }
                    return;
                }
                const mobileToggleBtn = e.target.closest('[data-twp-mobile-toggle]');
                if (mobileToggleBtn) {
                    const key = mobileToggleBtn.dataset.twpMobileToggle || '';
                    const cur = host.dataset.mobileOpen || '';
                    const next = (cur === key) ? '' : key;
                    host.dataset.mobileOpen = next;
                    host.querySelectorAll('[data-twp-mobile-toggle]').forEach(btn => {
                        const active = btn.dataset.twpMobileToggle === next;
                        btn.setAttribute('aria-expanded', active ? 'true' : 'false');
                        btn.classList.toggle('is-open', active);
                    });
                    if (next === 'quiz' && UI_STATE.dailyQuiz) {
                        const qHost = document.getElementById('twp-bento-quiz-board-host');
                        if (qHost && globalScope.WLeagueRuleQuiz && typeof globalScope.WLeagueRuleQuiz.renderBoard2D === 'function') {
                            const syncBoard = () => globalScope.WLeagueRuleQuiz.renderBoard2D(qHost, UI_STATE.dailyQuiz, 'twp-bento');
                            if (typeof globalScope.requestAnimationFrame === 'function') {
                                globalScope.requestAnimationFrame(syncBoard);
                            } else {
                                syncBoard();
                            }
                        }
                    }
                }
            });

            host.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                const spCard = e.target.closest('.twp-mvp-card[data-twp-mc-date], .twp-spotlight-card[data-twp-mc-date]');
                if (!spCard) return;
                e.preventDefault();
                spCard.click();
            });
        }

        // スマホ横スワイプカルーセル ドット同期
        const grid = document.getElementById('twp-grid');
        const cDots = host.querySelectorAll('.twp-carousel-dot');
        if (grid && cDots.length) {
            cDots.forEach((dot, idx) => {
                dot.addEventListener('click', () => {
                    const cards = grid.querySelectorAll('.twp-col-card');
                    const target = cards[idx];
                    if (target) {
                        grid.scrollTo({
                            left: Math.max(0, target.offsetLeft - grid.offsetLeft),
                            behavior: 'smooth'
                        });
                    }
                });
            });

            let scrollRaf = 0;
            const syncCarouselDots = () => {
                scrollRaf = 0;
                const cards = grid.querySelectorAll('.twp-col-card');
                if (!cards.length) return;
                const gridLeft = grid.scrollLeft;
                let bestIdx = 0;
                let bestDist = Infinity;
                for (let i = 0; i < cards.length; i++) {
                    const dist = Math.abs((cards[i].offsetLeft - grid.offsetLeft) - gridLeft);
                    if (dist < bestDist) {
                        bestDist = dist;
                        bestIdx = i;
                    }
                }
                cDots.forEach((d, idx) => {
                    const active = idx === bestIdx;
                    d.classList.toggle('is-active', active);
                    d.setAttribute('aria-pressed', active ? 'true' : 'false');
                });
                const scrollHint = host.querySelector('.twp-scroll-hint');
                if (scrollHint) {
                    const atEnd = (grid.scrollLeft + grid.clientWidth) >= (grid.scrollWidth - 8);
                    scrollHint.classList.toggle('is-scrolled-end', atEnd);
                }
            };

            grid.addEventListener('scroll', () => {
                if (!scrollRaf) {
                    scrollRaf = requestAnimationFrame(syncCarouselDots);
                }
            }, { passive: true });
        }
    }

    function buildPostmarkMaskPaths(seedKey) {
        let seed = 0;
        const key = String(seedKey || 'twp');
        for (let i = 0; i < key.length; i++) {
            seed = (seed * 31 + key.charCodeAt(i)) >>> 0;
        }
        const rand = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        };
        // 元コード(matchday_leaders.js)の destination-out 抜きを SVG <mask> 用パスとして再現
        // 文字可読性を保つためインク面が約84%残る密度に調整
        let dotsD = '';
        for (let i = 0; i < 240; i++) {
            const x = (rand() * 272).toFixed(1);
            const y = (rand() * 224).toFixed(1);
            const r = (0.75 + rand() * 1.55).toFixed(2);
            dotsD += `M${x},${y}m-${r},0a${r},${r} 0 1,0 ${(r * 2).toFixed(2)},0a${r},${r} 0 1,0 -${(r * 2).toFixed(2)},0`;
        }
        let linesD = '';
        for (let i = 0; i < 18; i++) {
            const sx = rand() * 272;
            const sy = rand() * 224;
            const len = 7 + rand() * 18;
            const ang = (rand() - 0.5) * 0.6;
            const ex = sx + Math.cos(ang) * len;
            const ey = sy + Math.sin(ang) * len;
            linesD += `M${sx.toFixed(1)},${sy.toFixed(1)}L${ex.toFixed(1)},${ey.toFixed(1)}`;
        }
        return { dotsD, linesD };
    }

    function renderPostmarkStampHtml(ymdDash) {
        const info = getJstDateInfo(ymdDash);
        const dotDate = info.ymdSlash.replace(/\//g, '.');
        const m = info.ymdDash.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        const jpDate = m ? `${m[1]}年${parseInt(m[2], 10)}月${parseInt(m[3], 10)}日` : dotDate;
        const grunge = buildPostmarkMaskPaths(info.ymdDash);
        return `
            <div class="twp-postmark" role="img" aria-label="${esc(jpDate)} 毎日更新">
                <svg class="twp-postmark-svg" viewBox="0 0 272 224" width="272" height="224" aria-hidden="true" focusable="false">
                    <defs>
                        <path id="twp-postmark-arc-top" d="M 35,112 A 77,77 0 0,1 189,112" />
                        <path id="twp-postmark-arc-bot" d="M 31,112 A 81,81 0 0,0 193,112" />
                        <mask id="twp-postmark-mask" maskUnits="userSpaceOnUse" x="-20" y="-20" width="312" height="264">
                            <rect x="-20" y="-20" width="312" height="264" fill="#FFFFFF" />
                            <path d="${grunge.dotsD}" fill="#000000" />
                            <path d="${grunge.linesD}" fill="none" stroke="#000000" stroke-width="1.05" stroke-linecap="round" />
                        </mask>
                    </defs>
                    <g mask="url(#twp-postmark-mask)" fill="currentColor" stroke="currentColor">
                        <circle cx="112" cy="112" r="102" fill="none" stroke-width="3.4" />
                        <circle cx="112" cy="112" r="94" fill="none" stroke-width="1.6" />
                        <circle cx="112" cy="112" r="69" fill="none" stroke-width="1.6" />
                        <line x1="47" y1="86" x2="177" y2="86" stroke-width="1.4" />
                        <line x1="47" y1="138" x2="177" y2="138" stroke-width="1.4" />
                        <text font-family="'Zen Kaku Gothic New', sans-serif" font-size="26" font-weight="700" letter-spacing="3" stroke="none">
                            <textPath href="#twp-postmark-arc-top" startOffset="50%" text-anchor="middle">毎日更新</textPath>
                        </text>
                        <text x="112" y="112" dy="0.06em" text-anchor="middle" dominant-baseline="central" font-family="'Josefin Sans', sans-serif" font-size="28" font-weight="700" letter-spacing="0.1" stroke="none">${esc(dotDate)}</text>
                        <text font-family="'Josefin Sans', sans-serif" font-size="12" font-weight="700" letter-spacing="1.4" stroke="none">
                            <textPath href="#twp-postmark-arc-bot" startOffset="50%" text-anchor="middle">W+ FUN</textPath>
                        </text>
                        <g fill="none" stroke-width="2" stroke-linecap="round" opacity="0.72">
                            <path d="M 216 94 C 228 89, 238 99, 250 94 C 258 90, 264 98, 270 94" />
                            <path d="M 216 112 C 228 107, 238 117, 250 112 C 258 108, 264 116, 270 112" />
                            <path d="M 216 130 C 228 125, 238 135, 250 130 C 258 126, 264 134, 270 130" />
                        </g>
                    </g>
                </svg>
            </div>
        `;
    }

    function pickDailyRuleQuiz(ymdDash, ruleCases) {
        const list = Array.isArray(ruleCases) && ruleCases.length
            ? ruleCases.filter(c => c && c.question && Array.isArray(c.choices) && c.choices.length > 0 && Number.isInteger(c.answerIndex))
            : [];
        const pool = list.length ? list : [FALLBACK_RULE_QUIZ];
        const idx = fnv1a32(`twp-rule-quiz-${ymdDash || 'default'}`) % pool.length;
        return pool[idx];
    }

    function renderRuleQuizTileHtml(quiz, isBentoBeige) {
        const q = quiz || FALLBACK_RULE_QUIZ;
        const titleText = String(q.title || q.question || '').trim();
        const bodyText = String(q.question || '').trim();
        const normCmp = (s) => s.replace(/[\s\u3000]+/g, '');
        const showBody = Boolean(bodyText && normCmp(bodyText) !== normCmp(titleText));
        return `
            <section id="twp-bento-quiz-tile" class="twp-bento-quiz-tile${isBentoBeige ? ' is-bento-beige' : ''}" aria-label="今日のルールクイズ" data-quiz-id="${esc(q.id || '')}">
                <div class="twp-bento-quiz-head">
                    <h3 class="twp-col-title"><span class="twp-col-title-text">今日のルールクイズ</span></h3>
                    <button type="button" class="twp-bento-quiz-open-btn" data-twp-open-rule-modal="${esc(q.id || '')}">クイズに挑戦</button>
                </div>
                ${titleText ? `<p class="twp-bento-quiz-title">${esc(titleText)}</p>` : ''}
                ${showBody ? `<p class="twp-bento-quiz-body twp-bento-quiz-q">${esc(bodyText)}</p>` : ''}
                <div class="twp-bento-quiz-board-wrap">
                    <div id="twp-bento-quiz-board-host" class="board-2d-frame twp-bento-quiz-board"></div>
                </div>
            </section>
        `;
    }

    const IMMINENT_INTERVAL_MS = 5200;
    const IMMINENT_OFFSET_MS = Math.floor(IMMINENT_INTERVAL_MS / 2);

    function stopImminentTicker() {
        if (UI_STATE.imminentDelayTimer) {
            clearTimeout(UI_STATE.imminentDelayTimer);
            UI_STATE.imminentDelayTimer = null;
        }
        if (UI_STATE.imminentTickerTimer) {
            clearInterval(UI_STATE.imminentTickerTimer);
            UI_STATE.imminentTickerTimer = null;
        }
        if (UI_STATE.imminentSwapTimer) {
            clearTimeout(UI_STATE.imminentSwapTimer);
            UI_STATE.imminentSwapTimer = null;
        }
    }

    function renderBentoImminentMilestones() {
        stopImminentTicker();
        const tile = document.getElementById('twp-bento-imminent-milestones');
        const divider = document.getElementById('twp-bento-imminent-divider');
        if (!tile) return;

        const st = (typeof APP_STATE !== 'undefined' && APP_STATE) ? APP_STATE : globalScope.APP_STATE;
        const bundle = (st && st.bundle) || globalScope.W_LEAGUE_BUNDLE;
        const allItems = (bundle && Array.isArray(bundle.milestones)) ? bundle.milestones : [];
        const imminentItems = allItems.filter(it => Boolean(it && it.imminent));

        if (!imminentItems.length) {
            tile.hidden = true;
            tile.innerHTML = '';
            if (divider) divider.hidden = true;
            return;
        }

        if (divider) divider.hidden = false;
        tile.hidden = false;
        tile.innerHTML = `
            <div class="twp-imminent-inline-head">
                <span class="twp-imminent-inline-title">もうすぐ記録達成</span>
                <button type="button" class="bday-more-modal-btn twp-imminent-list-btn" data-twp-jump-milestones="true">一覧(${imminentItems.length})</button>
            </div>
            <div class="twp-imminent-ticker-stage" aria-live="polite"></div>
        `;

        const stage = tile.querySelector('.twp-imminent-ticker-stage');
        if (!stage) return;

        const allPlayers = [
            ...((bundle && bundle.premier && Array.isArray(bundle.premier.players)) ? bundle.premier.players : []),
            ...((bundle && bundle.future && Array.isArray(bundle.future.players)) ? bundle.future.players : []),
            ...((st && Array.isArray(st.players)) ? st.players : [])
        ];
        const findPlayerForImminent = (item) => {
            const targetName = normText(item.name);
            const targetTeam = normText(item.team || '');
            let found = allPlayers.find(pl => pl && normText(pl['選手名']) === targetName && (!targetTeam || normText(pl['チーム名']) === targetTeam));
            if (!found) {
                found = allPlayers.find(pl => pl && normText(pl['選手名']) === targetName);
            }
            if (found) {
                return {
                    '選手名': found['選手名'] || item.name || '',
                    'チーム名': found['チーム名'] || item.team || '',
                    '背番号': found['背番号'] != null ? String(found['背番号']) : ''
                };
            }
            return {
                '選手名': item.name || '',
                'チーム名': item.team || '',
                '背番号': ''
            };
        };

        const buildImminentChip = (item) => {
            const targetFmt = Number(item.target).toLocaleString('ja-JP');
            const pNick = getTeamNick(item.team || '');
            const recText = `通算${targetFmt}${item.shortLabel || item.label || ''}`;
            const remText = `あと${item.remaining}${item.unit || ''}`;
            const pObj = findPlayerForImminent(item);
            const avatarHtml = (typeof globalScope.getPlayerPhotoHtml === 'function')
                ? globalScope.getPlayerPhotoHtml(pObj, 'birthday-avatar')
                : '';
            const wrap = document.createElement('div');
            wrap.innerHTML = `
                <button type="button" class="twp-imminent-item twp-imminent-ticker-item is-entering"
                    data-twp-imminent-player="${esc(item.name)}"
                    title="${esc(item.name)}（${esc(item.team || '')}）の選手詳細を見る">
                    ${avatarHtml}
                    <span class="twp-imminent-name">${esc(item.name)}</span>
                    ${pNick ? `<span class="twp-imminent-team">${esc(pNick)}</span>` : ''}
                    <span class="twp-imminent-rec">${esc(recText)}</span>
                    <span class="twp-imminent-rem">${esc(remText)}</span>
                </button>
            `.trim();
            return wrap.firstElementChild;
        };

        let currentIdx = 0;
        const mountImminent = (idx, animate) => {
            const item = imminentItems[idx];
            if (!item || !stage) return;
            const chip = buildImminentChip(item);
            if (!chip) return;
            if (!animate) chip.classList.remove('is-entering');
            stage.innerHTML = '';
            stage.appendChild(chip);
        };

        mountImminent(0, false);

        const reduced = typeof globalScope.matchMedia === 'function'
            && globalScope.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (imminentItems.length <= 1 || reduced) {
            return;
        }

        if (!tile.dataset || tile.dataset.hoverBound !== '1') {
            if (tile.dataset) tile.dataset.hoverBound = '1';
            tile.addEventListener('mouseenter', () => { UI_STATE.imminentPaused = true; });
            tile.addEventListener('mouseleave', () => { UI_STATE.imminentPaused = false; });
            tile.addEventListener('focusin', () => { UI_STATE.imminentPaused = true; });
            tile.addEventListener('focusout', () => { UI_STATE.imminentPaused = false; });
        }

        const advanceImminent = () => {
            if (UI_STATE.imminentPaused || (typeof document !== 'undefined' && document.hidden) || !stage.isConnected) {
                if (!stage.isConnected) stopImminentTicker();
                return;
            }
            const currentEl = stage.querySelector('.twp-imminent-ticker-item');
            if (currentEl) {
                currentEl.classList.remove('is-entering');
                currentEl.classList.add('is-leaving');
            }
            if (UI_STATE.imminentSwapTimer) clearTimeout(UI_STATE.imminentSwapTimer);
            UI_STATE.imminentSwapTimer = setTimeout(() => {
                UI_STATE.imminentSwapTimer = null;
                if (!stage.isConnected || (typeof document !== 'undefined' && document.hidden)) return;
                currentIdx = (currentIdx + 1) % imminentItems.length;
                mountImminent(currentIdx, true);
            }, 760);
        };

        UI_STATE.imminentDelayTimer = setTimeout(() => {
            UI_STATE.imminentDelayTimer = null;
            advanceImminent();
            UI_STATE.imminentTickerTimer = setInterval(advanceImminent, IMMINENT_INTERVAL_MS);
        }, IMMINENT_OFFSET_MS);
    }

    function renderTodaysWidget(host, bundle, videosList, scheduleList, ruleCases, newspaperIssues) {
        if (!host) return;
        host.removeAttribute('data-twp-pending');
        host.removeAttribute('aria-busy');

        const videoMap = new Map();
        if (bundle.classic && bundle.classic.video) {
            videoMap.set(bundle.classic.video.video_id, bundle.classic.video);
        }
        const faceVideos = Array.isArray(bundle.playerFaces) ? bundle.playerFaces : (bundle.playerFace ? [bundle.playerFace] : []);
        faceVideos.forEach(v => {
            if (v && v.video_id) videoMap.set(v.video_id, v);
        });
        const tmVideos = Array.isArray(bundle.timeMachines) ? bundle.timeMachines : (bundle.timeMachine ? [bundle.timeMachine] : []);
        tmVideos.forEach(v => {
            if (v && v.video_id) videoMap.set(v.video_id, v);
        });

        const fallbackHighlight = !bundle.classic
            ? (Array.isArray(videosList) ? videosList.find(v => v && v.video_id && v.category === 'highlight') : null)
            : null;
        if (fallbackHighlight) videoMap.set(fallbackHighlight.video_id, fallbackHighlight);

        const fallbackGame = (!bundle.classic && !fallbackHighlight && Array.isArray(scheduleList))
            ? scheduleList.find(g => g && g['実施済'])
            : null;

        if (!host.hasAttribute('data-fun-frame')) {
            host.setAttribute('data-fun-frame', 'none');
        }
        if (!host.hasAttribute('data-fun-layout')) {
            host.setAttribute('data-fun-layout', 'bento');
        }
        if (!host.hasAttribute('data-fun-header-frame')) {
            host.setAttribute('data-fun-header-frame', 'sticky');
        }

        const isBentoLayout = host.getAttribute('data-fun-layout') === 'bento';
        const isEditorialFunLayout = isBentoLayout && host.getAttribute('data-fun-skin') === 'editorial';
        const classicHtml = renderClassicColumnHtml(bundle.classic, fallbackHighlight, fallbackGame, isBentoLayout);
        const faceListForRender = isEditorialFunLayout ? [] : (isBentoLayout ? faceVideos.slice(0, 1) : faceVideos);
        const tmListForRender = tmVideos.slice(0, 1);
        const faceHtml = isEditorialFunLayout ? '' : renderPlayerFaceColumnHtml(faceListForRender);
        const timeMachineHtml = renderTimeMachineHtml(tmListForRender, bundle.ymdDash, isBentoLayout);
        const postmarkHtml = renderPostmarkStampHtml(bundle.ymdDash);
        const dailyQuiz = pickDailyRuleQuiz(bundle.ymdDash, ruleCases);
        UI_STATE.dailyQuiz = dailyQuiz;
        const quizTileHtml = renderRuleQuizTileHtml(dailyQuiz, isBentoLayout);
        const mvpEntry = isBentoLayout ? pickRandomMvpEntry(bundle.mvpPool || []) : null;
        const mvpTileHtml = isBentoLayout ? renderMvpTileHtml(mvpEntry) : '';
        const newspaperTileHtml = isBentoLayout
            ? `<section class="twp-bento-newspaper-tile is-bento-beige" aria-label="W+ハイライト新聞">
                    <h3 class="twp-col-title"><span class="twp-col-title-text">W+ハイライト新聞</span></h3>
                    <p class="twp-bento-newspaper-body">ただいま準備中です</p>
                </section>`
            : '';
        const mobileAccBarHtml = isBentoLayout
            ? `<div class="twp-mobile-acc-bar" aria-label="スマホ用詳細メニュー">
                    <button type="button" class="twp-mobile-acc-btn" data-twp-mobile-toggle="quiz" aria-expanded="false" aria-controls="twp-bento-quiz-tile">
                        <span class="twp-mobile-acc-label">今日のルールクイズ</span>
                        <span class="twp-mobile-acc-plus" aria-hidden="true">＋</span>
                    </button>
                    <button type="button" class="twp-mobile-acc-btn" data-twp-mobile-toggle="mvp" aria-expanded="false" aria-controls="twp-bento-mvp-tile"${mvpEntry ? '' : ' hidden'}>
                        <span class="twp-mobile-acc-label">バックナンバー MVP</span>
                        <span class="twp-mobile-acc-plus" aria-hidden="true">＋</span>
                    </button>
                </div>`
            : '';
        host.dataset.mobileOpen = '';

        const classicGame = (bundle.classic && bundle.classic.game) || fallbackGame || null;
        const classicScoreBtnHtml = classicGame
            ? `<button type="button" class="twp-bento-quiz-open-btn twp-classic-head-btn"
                    data-twp-mc-date="${esc(classicGame['試合日'])}"
                    data-twp-mc-a="${esc(classicGame['HOME正式名'] || classicGame['HOME'] || '')}"
                    data-twp-mc-b="${esc(classicGame['AWAY正式名'] || classicGame['AWAY'] || '')}"
                    aria-label="この試合のスコアボードを開く">スコアボードを見る→</button>`
            : '';
        const isGameDay = Boolean(bundle.hasGameToday);
        syncLeadStackOrder(isGameDay);
        if (!isGameDay) {
            host.hidden = false;
        }
        const dateInfo = getJstDateInfo(bundle.ymdDash);
        const dotDate = dateInfo.ymdSlash.replace(/\//g, '.');
        const bentoGridInnerHtml = isEditorialFunLayout
            ? `
                <div class="twp-bento-row twp-bento-row-1 twp-editorial-row">
                    <header class="twp-bento-header" aria-label="Fun">
                        <div class="twp-bento-header-top">
                            <span class="twp-bento-kicker">DAILY CLIP</span>
                            <span class="twp-bento-date">毎日更新</span>
                        </div>
                        <hr class="twp-bento-divider" aria-hidden="true">
                        <section id="home-birthday-banner" class="home-birthday-banner bday-ticker-bar twp-bento-bday-inline" aria-label="誕生日が近い選手" hidden></section>
                        <hr id="twp-bento-imminent-divider" class="twp-bento-divider" aria-hidden="true" hidden>
                        <section id="twp-bento-imminent-milestones" class="twp-bento-imminent-inline" aria-label="もうすぐ記録達成" hidden></section>
                    </header>
                    <article class="twp-col-card is-classic" aria-label="今シーズンの名勝負をもう一度 スコアと動画">
                        ${postmarkHtml}
                        <div class="twp-classic-head-row">
                            <h3 class="twp-col-title"><span class="twp-col-title-text">今シーズンの名勝負をもう一度</span></h3>
                            ${classicScoreBtnHtml}
                        </div>
                        <div class="twp-col-body">${classicHtml}</div>
                    </article>
                    ${quizTileHtml}
                </div>
                <div class="twp-bento-row twp-bento-row-2 twp-editorial-row">
                    ${newspaperTileHtml}
                    <article class="twp-col-card is-timemachine" aria-label="あの頃にタイムスリップ">
                        <h3 class="twp-col-title"><span class="twp-col-title-text">あの頃に<br>タイムスリップ</span></h3>
                        <div class="twp-col-body">${timeMachineHtml}</div>
                    </article>
                    ${mvpTileHtml}
                </div>
                ${mobileAccBarHtml}
            `
            : isBentoLayout
            ? `
                <div class="twp-bento-row twp-bento-row-1">
                    <header class="twp-bento-header" aria-label="Fun">
                        <div class="twp-bento-header-top">
                            <span class="twp-bento-kicker">DAILY CLIP</span>
                            <span class="twp-bento-date">毎日更新</span>
                        </div>
                        <p class="twp-bento-sub">オリジナルマガジン・タイムスリップ動画などをお届け</p>
                        <hr class="twp-bento-divider" aria-hidden="true">
                        <section id="home-birthday-banner" class="home-birthday-banner bday-ticker-bar twp-bento-bday-inline" aria-label="誕生日が近い選手" hidden></section>
                        <hr id="twp-bento-imminent-divider" class="twp-bento-divider" aria-hidden="true" hidden>
                        <section id="twp-bento-imminent-milestones" class="twp-bento-imminent-inline" aria-label="もうすぐ記録達成" hidden></section>
                    </header>
                    <div class="twp-bento-video-pair">
                        <article class="twp-col-card is-face" aria-label="すきま時間に ちょっとひと息 今日の2本">
                            <h3 class="twp-col-title"><span class="twp-col-title-text">すきま時間に<br>ちょっとひと息</span></h3>
                            <div class="twp-col-body">${faceHtml}</div>
                        </article>
                        <article class="twp-col-card is-timemachine" aria-label="あの頃にタイムスリップ">
                            <h3 class="twp-col-title"><span class="twp-col-title-text">あの頃に<br>タイムスリップ</span></h3>
                            <div class="twp-col-body">${timeMachineHtml}</div>
                        </article>
                    </div>
                </div>
                <div class="twp-bento-row twp-bento-row-2">
                    <div class="twp-bento-row2-left-stack">
                        ${mvpTileHtml}
                        ${quizTileHtml}
                    </div>
                    <article class="twp-col-card is-classic" aria-label="今シーズンの名勝負をもう一度 スコアと動画">
                        ${postmarkHtml}
                        <div class="twp-classic-head-row">
                            <h3 class="twp-col-title"><span class="twp-col-title-text">今シーズンの名勝負をもう一度</span></h3>
                            ${classicScoreBtnHtml}
                        </div>
                        <div class="twp-col-body">${classicHtml}</div>
                    </article>
                    ${newspaperTileHtml}
                </div>
                ${mobileAccBarHtml}
            `
            : `
                <div class="twp-bento-col is-col-left">
                    <header class="twp-bento-header" aria-label="Fun">
                        <div class="twp-bento-header-top">
                            <span class="twp-bento-kicker">DAILY CLIP</span>
                            <span class="twp-bento-date">毎日更新</span>
                        </div>
                        <p class="twp-bento-sub">オリジナルマガジン・タイムスリップ動画などをお届け</p>
                        <hr class="twp-bento-divider" aria-hidden="true">
                        <section id="home-birthday-banner" class="home-birthday-banner bday-ticker-bar twp-bento-bday-inline" aria-label="誕生日が近い選手" hidden></section>
                    </header>
                    <article class="twp-col-card is-face" aria-label="すきま時間に ちょっとひと息 今日の2本">
                        <h3 class="twp-col-title"><span class="twp-col-title-text">すきま時間に<br>ちょっとひと息</span></h3>
                        <div class="twp-col-body">${faceHtml}</div>
                    </article>
                    ${newspaperTileHtml}
                </div>
                ${mobileAccBarHtml}
                <div class="twp-bento-col is-col-center">
                    <article class="twp-col-card is-classic" aria-label="今シーズンの名勝負をもう一度 スコアと動画">
                        ${postmarkHtml}
                        <div class="twp-classic-head-row">
                            <h3 class="twp-col-title"><span class="twp-col-title-text">今シーズンの名勝負をもう一度</span></h3>
                            ${classicScoreBtnHtml}
                        </div>
                        <div class="twp-col-body">${classicHtml}</div>
                    </article>
                    <section id="twp-bento-imminent-milestones" class="twp-bento-imminent-tile" aria-label="もうすぐ記録達成" hidden></section>
                </div>
                <div class="twp-bento-col is-col-right">
                    ${quizTileHtml}
                    <article class="twp-col-card is-timemachine" aria-label="あの頃にタイムスリップ 懐かしの2本">
                        <h3 class="twp-col-title"><span class="twp-col-title-text">あの頃に<br>タイムスリップ</span></h3>
                        <div class="twp-col-body">${timeMachineHtml}</div>
                    </article>
                </div>
            `;
        host.innerHTML = `
            <div class="twp-scroll-hint table-scroll-hint" aria-hidden="true">
                <span class="table-scroll-hint-pill">⇄ 横にスクロールできます <span class="table-scroll-hint-arrow">→</span></span>
            </div>
            <div id="twp-grid" class="twp-grid">
                ${bentoGridInnerHtml}
            </div>
            <div class="twp-carousel-dots" aria-label="ウィジェット位置">
                <button type="button" class="twp-carousel-dot is-active" aria-label="1列目 今シーズンの名勝負をもう一度" aria-pressed="true"></button>
                <button type="button" class="twp-carousel-dot" aria-label="2列目 すきま時間に ちょっとひと息" aria-pressed="false"></button>
                <button type="button" class="twp-carousel-dot" aria-label="3列目 あの頃にタイムスリップ" aria-pressed="false"></button>
            </div>
        `;

        bindWidgetEvents(host, videoMap);
        if (isBentoLayout && globalScope.WPlusHighlightNewspaper && typeof globalScope.WPlusHighlightNewspaper.mountCover === 'function') {
            const npTile = host.querySelector('.twp-bento-newspaper-tile');
            if (Array.isArray(newspaperIssues)) {
                globalScope.WPlusHighlightNewspaper.mountCover(npTile, newspaperIssues);
            } else {
                globalScope.WPlusHighlightNewspaper.mountCover(npTile);
            }
        }
        const quizBoardHost = document.getElementById('twp-bento-quiz-board-host');
        if (quizBoardHost) {
            const mountBoard = () => {
                if (globalScope.WLeagueRuleQuiz && typeof globalScope.WLeagueRuleQuiz.renderBoard2D === 'function') {
                    globalScope.WLeagueRuleQuiz.renderBoard2D(quizBoardHost, dailyQuiz, 'twp-bento');
                    return true;
                }
                return false;
            };
            if (!mountBoard()) {
                setTimeout(mountBoard, 120);
            }
        }
        renderBentoImminentMilestones();
        if (typeof globalScope.renderHomeBirthdayBanner === 'function') {
            globalScope.renderHomeBirthdayBanner();
        }
    }

    // -------------------------------------------------------------------------
    // 7. 起動・データフェッチ
    // -------------------------------------------------------------------------
    async function loadAllAssetsForTodaysWPlus(options = {}) {
        const preloadNewspaper = Boolean(options && options.preloadNewspaper);
        const spPromise = (globalScope.WLeagueSpotlight && typeof globalScope.WLeagueSpotlight.loadAssets === 'function')
            ? globalScope.WLeagueSpotlight.loadAssets().catch(() => ({ data: null, overrides: {} }))
            : Promise.resolve({ data: null, overrides: {} });

        const videosPromise = globalScope.W_LEAGUE_VIDEOS_DATA
            ? Promise.resolve(globalScope.W_LEAGUE_VIDEOS_DATA)
            : fetch(`${VIDEOS_JSON_URL}?v=${Math.floor(Date.now() / 3600000)}`, { cache: 'no-cache' })
                .then(r => (r.ok ? r.json() : null))
                .then(json => {
                    if (json && Array.isArray(json.videos)) {
                        globalScope.W_LEAGUE_VIDEOS_DATA = json;
                    }
                    return json;
                })
                .catch(() => null);

        const empressPromise = globalScope.W_LEAGUE_EMPRESS_DATA
            ? Promise.resolve(globalScope.W_LEAGUE_EMPRESS_DATA)
            : fetch(`${EMPRESS_JSON_URL}?t=${Date.now()}`, { cache: 'no-store' })
                .then(r => (r.ok ? r.json() : null))
                .then(json => {
                    if (json && Array.isArray(json.games)) {
                        globalScope.W_LEAGUE_EMPRESS_DATA = json;
                        cacheEmpressGameDates(json.games);
                    }
                    return json;
                })
                .catch(() => null);

        const rulePromise = globalScope.W_LEAGUE_RULE45_DATA
            ? Promise.resolve(globalScope.W_LEAGUE_RULE45_DATA)
            : fetch(`${RULE45_JSON_URL}?v=${Math.floor(Date.now() / 3600000)}`, { cache: 'no-cache' })
                .then(r => (r.ok ? r.json() : null))
                .then(json => {
                    if (json) globalScope.W_LEAGUE_RULE45_DATA = json;
                    return json;
                })
                .catch(() => null);

        const awardsPromise = globalScope.W_LEAGUE_AWARDS_DATA
            ? Promise.resolve(globalScope.W_LEAGUE_AWARDS_DATA)
            : fetch(`data/matchday_awards.json?v=${Math.floor(Date.now() / 3600000)}`, { cache: 'no-cache' })
                .then(r => (r.ok ? r.json() : null))
                .then(json => {
                    if (json) globalScope.W_LEAGUE_AWARDS_DATA = json;
                    return json;
                })
                .catch(() => null);

        const newspaperPromise = (preloadNewspaper && globalScope.WPlusHighlightNewspaper && typeof globalScope.WPlusHighlightNewspaper.fetchIssues === 'function')
            ? globalScope.WPlusHighlightNewspaper.fetchIssues().catch(() => null)
            : Promise.resolve(null);

        const [spAssets, videosJson, empressJson, ruleJson, awardsJson, newspaperIssues] = await Promise.all([
            spPromise,
            videosPromise,
            empressPromise,
            rulePromise,
            awardsPromise,
            newspaperPromise
        ]);
        if (empressJson && Array.isArray(empressJson.games)) {
            cacheEmpressGameDates(empressJson.games);
        }
        const ruleCases = Array.isArray(ruleJson)
            ? ruleJson
            : (ruleJson && Array.isArray(ruleJson.cases) ? ruleJson.cases : []);
        return {
            spotlightData: spAssets ? spAssets.data : null,
            overridesData: spAssets ? spAssets.overrides : {},
            videos: (videosJson && Array.isArray(videosJson.videos)) ? videosJson.videos : [],
            empressGames: (empressJson && Array.isArray(empressJson.games)) ? empressJson.games : [],
            ruleCases,
            awardsData: awardsJson || null,
            newspaperIssues: Array.isArray(newspaperIssues) ? newspaperIssues : null
        };
    }

    async function bootTodaysWPlus() {
        if (typeof document === 'undefined') return;
        const host = document.getElementById('home-todays-wplus');
        if (!host) return;

        const seq = ++UI_STATE.bootSeq;
        const info = getJstDateInfo();

        // 1. まず同期利用可能な Wリーグ日程＋既知の皇后杯日程で即座に表示順・予約枠を確定（CLS防止）
        const wSchedule = getWLeagueScheduleFromGlobal();
        const syncEmpressGames = getSyncKnownEmpressGames();
        const initialHasGame = hasGameOnDate(info.ymdDash, wSchedule, syncEmpressGames);
        syncLeadStackOrder(initialHasGame, { reservePending: !initialHasGame });
        refreshTodayBirthdayBanner(info.ymdDash);

        // 2. スポットライト・動画・皇后杯（非試合日はハイライト新聞表紙も）を並列取得
        let assets;
        try {
            assets = await loadAllAssetsForTodaysWPlus({ preloadNewspaper: !initialHasGame });
        } catch (err) {
            if (seq === UI_STATE.bootSeq) {
                host.removeAttribute('data-twp-pending');
                host.removeAttribute('aria-busy');
            }
            throw err;
        }
        if (seq !== UI_STATE.bootSeq) return;
        const latestSchedule = getWLeagueScheduleFromGlobal();
        const bundle = buildDailyBundle(info.ymdDash, {
            schedule: latestSchedule,
            empressGames: assets.empressGames,
            videos: assets.videos,
            spotlightData: assets.spotlightData,
            overridesData: assets.overridesData,
            awardsData: assets.awardsData
        });

        syncLeadStackOrder(bundle.hasGameToday);
        refreshTodayBirthdayBanner(info.ymdDash);
        renderTodaysWidget(host, bundle, assets.videos, latestSchedule, assets.ruleCases, assets.newspaperIssues);
    }

    // -------------------------------------------------------------------------
    // 8. 公開 API（単体テスト・連携用）
    // -------------------------------------------------------------------------
    globalScope.WLeagueTodaysWPlus = {
        getJstDateInfo,
        shiftYmdDash,
        hasGameOnDate,
        extractPlayerSurname,
        resolveGameSpotlightPicks,
        matchHighlightVideos,
        selectDailyClassicGame,
        buildPlayerFacePool,
        selectDailyPlayerFaceVideos,
        selectDailyPlayerFaceVideo,
        isExcludedTimeMachineVideo,
        buildTimeMachinePool,
        selectDailyTimeMachineVideos,
        selectDailyTimeMachineVideo,
        buildDailyBundle,
        getFaceCategoryLabel,
        getTodayBirthdayPlayers,
        renderTodayBirthdayBannerHtml,
        refreshBirthdays: refreshTodayBirthdayBanner,
        openModal: openTodaysModal,
        closeModal: closeTodaysModal,
        boot: bootTodaysWPlus,
        refresh: bootTodaysWPlus
    };

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', bootTodaysWPlus);
        } else {
            bootTodaysWPlus();
        }
    }
})(typeof window !== 'undefined' ? window : globalThis);
