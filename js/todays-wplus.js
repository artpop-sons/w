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
    const COOLDOWN_EPOCH_YMD = '2026-10-01';
    const MAX_EPOCH_STEPS = 4000;
    const GAME_DAY_TRIGGER_LABEL = 'タイムスリップ動画などはこちら';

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

    function getTeamNick(fullName) {
        if (!fullName) return '';
        if (typeof globalScope.getTeamNickname === 'function') {
            return globalScope.getTeamNickname(fullName);
        }
        if (globalScope.WLeagueSpotlight && typeof globalScope.WLeagueSpotlight.getTeamNick === 'function') {
            return globalScope.WLeagueSpotlight.getTeamNick(fullName);
        }
        const parts = String(fullName).trim().split(/\s+/);
        return parts.length > 1 ? parts.slice(1).join(' ') : String(fullName);
    }

    function getTeamLogo(teamFull) {
        if (typeof globalScope.getTeamLogoHtml === 'function') {
            return globalScope.getTeamLogoHtml(teamFull, 'team-logo-inline');
        }
        return '';
    }

    function resolveTeamAccent(teamFull) {
        const map = (typeof globalScope.TEAM_COLORS === 'object' && globalScope.TEAM_COLORS)
            ? globalScope.TEAM_COLORS
            : FALLBACK_TEAM_COLORS;
        return map[teamFull] || '#1B2742';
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
        const facePool = buildPlayerFacePool(videos);
        const faceMemoMap = new Map();
        const playerFaces = selectDailyPlayerFaceVideos(ymdDash, facePool, 2, 7, faceMemoMap);
        const timeMachines = selectDailyTimeMachineVideos(ymdDash, videos, faceMemoMap, 2, 21);

        return {
            ymdDash,
            hasGameToday,
            classic,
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
        videoMap: new Map(),
        todayBirthdayItems: [],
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
            modal.setAttribute('aria-label', "TODAY'S W+");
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
            triggerBtn.addEventListener('click', () => openTodaysModal());
            modal.addEventListener('click', (e) => {
                if (e.target.closest('.twp-modal-close')) {
                    closeTodaysModal();
                    return;
                }
                // 付箋カード・カルーセルドット・横スクロール案内以外の透明余白／バックドロップタップで閉じる
                if (!e.target.closest('.twp-col-card, .twp-carousel-dots, .twp-scroll-hint')) {
                    closeTodaysModal();
                }
            });
            document.addEventListener('keydown', (e) => {
                if (e.key !== 'Escape' || !UI_STATE.isModalOpen) return;
                // 上位モーダル（動画・試合詳細・汎用モーダル）が開いている場合はそちらを優先
                const vtOpen = document.querySelector('.vt-modal:not([hidden])');
                const mcOpen = document.querySelector('.mc-modal-backdrop:not([hidden])');
                const genOpen = document.querySelector('.modal-overlay.open');
                if (vtOpen || mcOpen || genOpen) return;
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
        document.body.classList.add('twp-modal-open');
        if (triggerBtn) triggerBtn.setAttribute('aria-expanded', 'true');
    }

    function closeTodaysModal(options = {}) {
        if (typeof document === 'undefined') return;
        const host = document.getElementById('home-todays-wplus');
        const stack = document.getElementById('home-lead-stack');
        const modal = document.getElementById('twp-modal');
        const triggerBtn = document.getElementById('twp-game-day-trigger');
        if (modal) modal.hidden = true;
        UI_STATE.isModalOpen = false;
        document.body.classList.remove('twp-modal-open');
        if (triggerBtn) triggerBtn.setAttribute('aria-expanded', 'false');
        if (host && stack && host.parentNode !== stack) {
            stack.appendChild(host);
        }
        if (host && options.keepInlineVisible !== true) {
            host.hidden = true;
        }
    }

    function syncLeadStackOrder(hasGameToday) {
        const stack = document.getElementById('home-lead-stack');
        if (!stack) return;
        const isGameDay = Boolean(hasGameToday);
        stack.classList.toggle('has-game-today', isGameDay);

        const host = document.getElementById('home-todays-wplus');
        const { triggerWrap } = ensureGameDayModalNodes();
        if (isGameDay) {
            if (triggerWrap) triggerWrap.hidden = false;
            if (host && !UI_STATE.isModalOpen) {
                if (host.parentNode !== stack) stack.appendChild(host);
                host.hidden = true;
            }
        } else {
            if (triggerWrap) triggerWrap.hidden = true;
            closeTodaysModal({ keepInlineVisible: true });
            if (host && host.innerHTML) {
                host.hidden = false;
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
            ...((st && Array.isArray(st.players)) ? st.players : [])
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
                title="${esc(pName)} (${esc(p['チーム名'] || '')}) の個人詳細を見る">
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
    function renderMiniSpotlightHtml(classic) {
        const sp = classic && classic.spotlight;
        const spApi = globalScope.WLeagueSpotlight;
        if (!sp || !sp.ctx || !spApi || typeof spApi.buildMiniSpotlight !== 'function') return '';

        const picks = [sp.homePick, sp.awayPick].filter(Boolean);
        if (!picks.length) return '';

        const usedEndings = new Set();
        const rowsHtml = picks.map(pick => {
            const mini = spApi.buildMiniSpotlight(
                pick.side,
                pick.teamFull,
                pick.sideData,
                pick.ovSide,
                pick.tmpl,
                sp.ctx,
                pick.player,
                usedEndings
            );
            if (!mini || !mini.player) return '';
            const fullName = mini.player.name || '';
            const surname = extractPlayerSurname(fullName);
            const styleAttr = `--twp-sp-em-light:${esc(mini.emColorLight)};--twp-sp-em-dark:${esc(mini.emColorDark)}`;
            return `
                <div class="twp-mini-sp-row" style="${styleAttr}">
                    <div class="twp-mini-sp-head">
                        <button type="button" class="twp-mini-sp-player" data-sp-player="${esc(fullName)}" aria-label="${esc(fullName)} の選手詳細を見る">
                            <span class="twp-mini-sp-uni">${mini.uniformSvg}</span>
                            <span class="twp-mini-sp-surname">${esc(surname)}</span>
                        </button>
                    </div>
                    <p class="twp-mini-sp-comment">${mini.headlineHtml}</p>
                </div>
            `;
        }).join('');

        if (!rowsHtml) return '';
        return `<div class="twp-mini-sp-list" aria-label="この試合の注目選手">${rowsHtml}</div>`;
    }

    function renderClassicColumnHtml(classic, fallbackHighlight, fallbackGame) {
        if (classic) {
            const g = classic.game;
            const v = classic.video;
            const isFut = g['リーグ'] === 'フューチャー';
            const divLabel = isFut ? 'FUTURE' : 'PREMIER';
            const homeFull = g['HOME正式名'] || g['HOME'] || '';
            const awayFull = g['AWAY正式名'] || g['AWAY'] || '';
            const homeNick = getTeamNick(homeFull);
            const awayNick = getTeamNick(awayFull);
            const hs = Number(g['HOME得点']);
            const as = Number(g['AWAY得点']);
            const hWin = !Number.isNaN(hs) && !Number.isNaN(as) && hs > as;
            const aWin = !Number.isNaN(hs) && !Number.isNaN(as) && as > hs;
            const winnerFull = hWin ? homeFull : (aWin ? awayFull : homeFull);
            const accentColor = resolveTeamAccent(winnerFull);
            const closeLabel = classic.diff <= 3
                ? `${classic.diff}点差の熱戦`
                : (classic.diff <= 8 ? `${classic.diff}点差の接戦` : '注目ハイライト');
            const viewsStr = formatViews(v.view_count);
            const pubStr = formatDateJP(v.published_at);
            const dowStr = g['曜日'] ? `(${g['曜日']})` : '';
            const miniSpHtml = renderMiniSpotlightHtml(classic);

            return `
                <div class="twp-classic-stack">
                    <button type="button" class="twp-video-btn"
                        data-twp-play="${esc(v.video_id)}"
                        data-twp-play-source="classic"
                        aria-label="${esc(v.title || '公式ハイライト')} を再生">
                        <div class="twp-thumb-frame">
                            <img class="twp-thumb-img" src="${esc(getThumbUrl(v.video_id))}" alt="${esc(v.title || '')}" loading="lazy" decoding="async">
                            <span class="twp-play-overlay" aria-hidden="true">${PLAY_SVG}</span>
                            ${v.duration ? `<span class="twp-dur-badge">${esc(v.duration)}</span>` : ''}
                        </div>
                        <div class="twp-video-info">
                            <h4 class="twp-video-title">${esc(v.title || '')}</h4>
                            <div class="twp-video-meta">
                                ${pubStr ? `<span>${esc(pubStr)}</span>` : ''}
                                ${viewsStr ? `<span>${esc(viewsStr)}再生</span>` : ''}
                            </div>
                        </div>
                    </button>

                    <div class="twp-postit-box">
                        <button type="button" class="twp-classic-score-btn"
                            style="--twp-classic-accent:${esc(accentColor)}"
                            data-twp-mc-date="${esc(g['試合日'])}"
                            data-twp-mc-a="${esc(homeFull)}"
                            data-twp-mc-b="${esc(awayFull)}"
                            aria-label="${esc(homeNick)} 対 ${esc(awayNick)} の試合スコア詳細を開く">
                            <div class="twp-classic-score-top">
                                <span class="twp-classic-meta-left">
                                    <span class="twp-div-tag${isFut ? ' is-future' : ''}">${divLabel}</span>
                                    <span>${esc(g['試合日'])}${esc(dowStr)}</span>
                                </span>
                                <span class="twp-close-tag">${esc(closeLabel)}</span>
                            </div>
                            <div class="twp-score-teams">
                                <div class="twp-score-row${hWin ? ' is-winner' : ''}">
                                    <span class="twp-score-team">${getTeamLogo(homeFull)}<span class="twp-score-team-name">${esc(homeNick)}</span></span>
                                    <span class="twp-score-num">${Number.isNaN(hs) ? '-' : hs}</span>
                                </div>
                                <div class="twp-score-row${aWin ? ' is-winner' : ''}">
                                    <span class="twp-score-team">${getTeamLogo(awayFull)}<span class="twp-score-team-name">${esc(awayNick)}</span></span>
                                    <span class="twp-score-num">${Number.isNaN(as) ? '-' : as}</span>
                                </div>
                            </div>
                            <div class="twp-score-cta">スコア・スタッツを見る →</div>
                        </button>

                        ${miniSpHtml}
                    </div>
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
                            ${v.duration ? `<span class="twp-dur-badge">${esc(v.duration)}</span>` : ''}
                        </div>
                        <div class="twp-video-info">
                            <h4 class="twp-video-title">${esc(v.title || '')}</h4>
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
            .map(t => `<button type="button" class="twp-chip-team" data-twp-filter-team="${esc(t)}" title="${esc(t)}の動画で絞り込む">${esc(getTeamNick(t))}</button>`)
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

    function renderTimeMachineHtml(videos, ymdDash) {
        const list = Array.isArray(videos)
            ? videos.filter(v => v && v.video_id)
            : (videos && videos.video_id ? [videos] : []);
        if (!list.length) {
            return '<div class="twp-empty-box">タイムマシン動画を準備中です。</div>';
        }

        const itemsHtml = list.map(video => {
            const thumbUrl = getThumbUrl(video.video_id);
            const yearsStr = calcYearsAgoLabel(video.published_at, ymdDash);
            const pubStr = formatDateJP(video.published_at);
            const viewsStr = formatViews(video.view_count);
            const metaHtml = (yearsStr || pubStr || viewsStr)
                ? `<div class="twp-tm-meta">${yearsStr ? `<span class="twp-tm-years-badge">${esc(yearsStr)}</span>` : ''}${pubStr ? `<span>${esc(pubStr)}</span>` : ''}${viewsStr ? `<span>${esc(viewsStr)}再生</span>` : ''}</div>`
                : '';
            const tagsHtml = buildVideoTagsHtml(video);

            return `
                <div class="twp-tm-item">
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
                }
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
                            <textPath href="#twp-postmark-arc-bot" startOffset="50%" text-anchor="middle">TODAY'S W+</textPath>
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

    function renderTodaysWidget(host, bundle, videosList, scheduleList) {
        if (!host) return;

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

        const classicHtml = renderClassicColumnHtml(bundle.classic, fallbackHighlight, fallbackGame);
        const faceHtml = renderPlayerFaceColumnHtml(faceVideos);
        const timeMachineHtml = renderTimeMachineHtml(tmVideos, bundle.ymdDash);
        const postmarkHtml = renderPostmarkStampHtml(bundle.ymdDash);

        const isGameDay = Boolean(bundle.hasGameToday);
        syncLeadStackOrder(isGameDay);
        if (!isGameDay) {
            host.hidden = false;
        }
        host.innerHTML = `
            <div class="twp-scroll-hint table-scroll-hint" aria-hidden="true">
                <span class="table-scroll-hint-pill">⇄ 横にスクロールできます <span class="table-scroll-hint-arrow">→</span></span>
            </div>
            <div id="twp-grid" class="twp-grid">
                <article class="twp-col-card is-classic" aria-label="今シーズンの名勝負をもう一度 スコアと動画">
                    ${postmarkHtml}
                    <h3 class="twp-col-title"><span class="twp-col-title-text">今シーズンの名勝負をもう一度</span></h3>
                    <div class="twp-col-body">${classicHtml}</div>
                </article>
                <article class="twp-col-card is-face" aria-label="すきま時間に ちょっとひと息 今日の2本">
                    <h3 class="twp-col-title"><span class="twp-col-title-text">すきま時間に<br>ちょっとひと息</span></h3>
                    <div class="twp-col-body">${faceHtml}</div>
                </article>
                <article class="twp-col-card is-timemachine" aria-label="あの頃にタイムスリップ 懐かしの2本">
                    <h3 class="twp-col-title"><span class="twp-col-title-text">あの頃に<br>タイムスリップ</span></h3>
                    <div class="twp-col-body">${timeMachineHtml}</div>
                </article>
            </div>
            <div class="twp-carousel-dots" aria-label="ウィジェット位置">
                <button type="button" class="twp-carousel-dot is-active" aria-label="1列目 今シーズンの名勝負をもう一度" aria-pressed="true"></button>
                <button type="button" class="twp-carousel-dot" aria-label="2列目 すきま時間に ちょっとひと息" aria-pressed="false"></button>
                <button type="button" class="twp-carousel-dot" aria-label="3列目 あの頃にタイムスリップ" aria-pressed="false"></button>
            </div>
        `;

        bindWidgetEvents(host, videoMap);
    }

    // -------------------------------------------------------------------------
    // 7. 起動・データフェッチ
    // -------------------------------------------------------------------------
    async function loadAllAssetsForTodaysWPlus() {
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
                    }
                    return json;
                })
                .catch(() => null);

        const [spAssets, videosJson, empressJson] = await Promise.all([spPromise, videosPromise, empressPromise]);
        return {
            spotlightData: spAssets ? spAssets.data : null,
            overridesData: spAssets ? spAssets.overrides : {},
            videos: (videosJson && Array.isArray(videosJson.videos)) ? videosJson.videos : [],
            empressGames: (empressJson && Array.isArray(empressJson.games)) ? empressJson.games : []
        };
    }

    async function bootTodaysWPlus() {
        if (typeof document === 'undefined') return;
        const host = document.getElementById('home-todays-wplus');
        if (!host) return;

        const seq = ++UI_STATE.bootSeq;
        const info = getJstDateInfo();

        // 1. まず同期利用可能な Wリーグ日程で即座に表示順を確定（ガタつき防止）
        const wSchedule = getWLeagueScheduleFromGlobal();
        syncLeadStackOrder(hasGameOnDate(info.ymdDash, wSchedule, []));
        refreshTodayBirthdayBanner(info.ymdDash);

        // 2. スポットライト・動画・皇后杯データを並列取得
        const assets = await loadAllAssetsForTodaysWPlus();
        if (seq !== UI_STATE.bootSeq) return;
        const latestSchedule = getWLeagueScheduleFromGlobal();
        const bundle = buildDailyBundle(info.ymdDash, {
            schedule: latestSchedule,
            empressGames: assets.empressGames,
            videos: assets.videos,
            spotlightData: assets.spotlightData,
            overridesData: assets.overridesData
        });

        syncLeadStackOrder(bundle.hasGameToday);
        refreshTodayBirthdayBanner(info.ymdDash);
        renderTodaysWidget(host, bundle, assets.videos, latestSchedule);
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
