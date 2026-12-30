/**
 * W+ テスト用：試合詳細モーダル「この試合の注目選手 (Player Spotlight)」
 * - 既存の「この試合のチーム別 TOP3」を Boxスコアタブ最上部（個人スタッツ表の直上）へ移動
 * - 元の位置へ HOME/AWAY 各1名の注目選手カード（4種図解テンプレート自動/手動選定）を描画
 * - 共用ファイル（match-center.js等）は無改変のまま MutationObserver で安全にフック
 */
(function initTestSpotlight() {
    'use strict';

    const SPOTLIGHT_JSON_URL = 'data/match_spotlight.json';
    const HIGHLIGHTS_JSON_URL = 'data/match_highlights.json';
    const OVERRIDES_JSON_URL = 'data/match_spotlight_overrides.json';
    const WPLUS_LOGO_LIGHT_SRC = 'img/brand-logo-wplus-light.png';
    const WPLUS_LOGO_DARK_SRC = 'img/brand-logo-wplus-256.png';
    const PAPER_TEXTURE_LIGHT_SRC = 'img/paper-texture-light.png?v=2';
    const PAPER_TEXTURE_ALPHA_FRAME = 0.55;
    const PAPER_TEXTURE_ALPHA_CARD = 0.65;
    const VALID_TEMPLATES = new Set(['shot_seq', 'assist_hotline', 'half_split', 'defense_hustle']);
    const ALL_TEMPLATES = ['shot_seq', 'assist_hotline', 'half_split', 'defense_hustle'];

    let DATA_CACHE = null;
    let HIGHLIGHTS_CACHE = null;
    let OVERRIDES_CACHE = null;
    let LOAD_PROMISE = null;
    let PAPER_TEXTURE_IMG = null;
    let PAPER_TEXTURE_PROMISE = null;
    let RENDER_SEQ = 0;
    let CARD_STATE_SEQ = 0;
    let HL_CARD_STATE_SEQ = 0;
    let ACTIVE_GAME_KEY = '';
    let ACTIVE_RANK = 1;
    let ACTIVE_HL_CAT = 'offense';
    let CURRENT_RENDER_CTX = null;
    let CURRENT_HL_CTX = null;
    let EXPORT_IN_FLIGHT = false;
    const CARD_STATES = new Map();
    const HL_CARD_STATES = new Map();

    function esc(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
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

    function getTeamNick(fullName) {
        if (!fullName) return '';
        if (typeof window.getTeamNickname === 'function') {
            return normalizeTeamDisplay(window.getTeamNickname(fullName));
        }
        const norm = normalizeTeamDisplay(fullName);
        const map = {
            'トヨタ自動車 アンテロープス': 'アンテロープス',
            'トヨタ紡織 サンシャインラビッツ': 'サンシャインラビッツ',
            '富士通 レッドウェーブ': 'レッドウェーブ',
            'ENEOSサンフラワーズ': 'サンフラワーズ',
            'デンソー アイリス': 'アイリス',
            'シャンソン化粧品 シャンソンVマジック': 'Vマジック',
            '日立ハイテク クーガーズ': 'クーガーズ',
            'アイシン ウィングス': 'ウィングス',
            '三菱電機 コアラーズ': 'コアラーズ',
            '東京羽田ヴィッキーズ': 'ヴィッキーズ',
            '山梨クィーンビーズ': 'クィーンビーズ',
            'プレステージインターナショナル アランマーレ': 'アランマーレ',
            '姫路イーグレッツ': 'イーグレッツ',
            '広島イーグレッツ': 'イーグレッツ',
            '新潟アルビレックスBBラビッツ': 'BBラビッツ',
            'SMBC TOKYO SOLUA': 'SOLUA'
        };
        if (map[norm]) return map[norm];
        const parts = norm.split(/\s+/);
        return parts.length > 1 ? parts.slice(1).join(' ') : norm;
    }

    function loadSpotlightAssets() {
        if (DATA_CACHE && OVERRIDES_CACHE !== null && HIGHLIGHTS_CACHE !== null) {
            return Promise.resolve({ data: DATA_CACHE, overrides: OVERRIDES_CACHE, highlights: HIGHLIGHTS_CACHE });
        }
        if (LOAD_PROMISE) return LOAD_PROMISE;

        const ts = Date.now();
        LOAD_PROMISE = Promise.all([
            fetch(`${SPOTLIGHT_JSON_URL}?t=${ts}`, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null),
            fetch(`${OVERRIDES_JSON_URL}?t=${ts}`, { cache: 'no-store' }).then(r => r.ok ? r.json() : {}).catch(() => ({})),
            fetch(`${HIGHLIGHTS_JSON_URL}?t=${ts}`, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null)
        ]).then(([data, overrides, highlights]) => {
            DATA_CACHE = data;
            OVERRIDES_CACHE = (overrides && typeof overrides === 'object') ? overrides : {};
            HIGHLIGHTS_CACHE = highlights;
            return { data: DATA_CACHE, overrides: OVERRIDES_CACHE, highlights: HIGHLIGHTS_CACHE };
        });
        return LOAD_PROMISE;
    }

    function extractGameContext(body) {
        if (!body) return null;
        // 終了試合かつ読み込み完了後のみ対象
        if (body.querySelector('.mc-loading-note')) return null;
        if (!body.querySelector('.mc-detail-score-pair')) return null;

        const dateEl = body.querySelector('.mc-detail-meta-date');
        const dateMatch = dateEl ? dateEl.textContent.match(/(\d{4}\/\d{2}\/\d{2})/) : null;
        if (!dateMatch) return null;
        const dateStr = dateMatch[1];

        const teamEls = body.querySelectorAll('.mc-detail-team .tp-team-trigger[data-tp-team]');
        if (teamEls.length < 2) return null;
        const homeFull = teamEls[0].dataset.tpTeam || '';
        const awayFull = teamEls[1].dataset.tpTeam || '';
        if (!homeFull || !awayFull) return null;

        const isEmpress = Boolean(body.querySelector('.mc-empress-pbp-note'));
        const homeDiv = teamEls[0].dataset.tpDiv || 'premier';
        const divLabel = isEmpress ? 'EMPRESS CUP' : (homeDiv === 'future' ? 'FUTURE' : 'PREMIER');
        const scoreEls = body.querySelectorAll('.mc-detail-score-pair .mc-detail-score-num');
        const homeScore = scoreEls[0] ? scoreEls[0].textContent.trim() : '-';
        const awayScore = scoreEls[1] ? scoreEls[1].textContent.trim() : '-';

        return {
            gameKey: `${dateStr}__${homeFull}__${awayFull}`,
            dateStr,
            dateDot: dateStr.replace(/\//g, '.'),
            dateCompact: dateStr.replace(/\//g, ''),
            divLabel,
            homeFull,
            awayFull,
            homeNick: getTeamNick(homeFull),
            awayNick: getTeamNick(awayFull),
            homeScore,
            awayScore
        };
    }

    function getUniformColors(teamName) {
        if (typeof window.getTeamUniformColors === 'function') {
            return window.getTeamUniformColors(teamName);
        }
        const t = String(teamName || '');
        if (t.includes('トヨタ自動車') || t.includes('アンテロープス')) return { main: '#171A1C', sub: '#E34648', text: '#E34648' };
        if (t.includes('富士通') || t.includes('レッドウェーブ')) return { main: '#F93832', sub: '#F93832', text: '#FFFFFF' };
        if (t.includes('ENEOS') || t.includes('ＥＮＥＯＳ') || t.includes('サンフラワーズ')) return { main: '#D1D13E', sub: '#326C58', text: '#326C58' };
        if (t.includes('デンソー') || t.includes('アイリス')) return { main: '#DE172C', sub: '#FFFFFF', text: '#FFFFFF' };
        if (t.includes('シャンソン') || t.includes('Vマジック')) return { main: '#FA6ABE', sub: '#FFFFFF', text: '#494CB4' };
        if (t.includes('トヨタ紡織') || t.includes('サンシャインラビッツ')) return { main: '#952A3C', sub: '#FCE068', text: '#FCE068', pipe: 'none' };
        if (t.includes('日立ハイテク') || t.includes('クーガーズ')) return { main: '#3A8972', sub: '#5A70C5', text: '#FFFFFF' };
        if (t.includes('アイシン') || t.includes('ウィングス')) return { main: '#25328F', sub: '#595F83', text: '#FFFFFF' };
        if (t.includes('新潟') || t.includes('BBラビッツ') || t.includes('ＢＢラビッツ')) return { main: '#FC8866', sub: '#3363D1', text: '#3363D1' };
        if (t.includes('東京羽田') || t.includes('ヴィッキーズ')) return { main: '#2C58C1', sub: '#252527', text: '#FFFFFF' };
        if (t.includes('山梨') || t.includes('クィーンビーズ')) return { main: '#D7CE42', sub: '#212123', text: '#212123' };
        if (t.includes('アランマーレ')) return { main: '#FB6359', sub: '#3C4989', text: '#FFFFFF' };
        if (t.includes('三菱電機') || t.includes('コアラーズ')) return { main: '#A01D14', sub: '#2E2A2B', text: '#B4935B' };
        if (t.includes('広島') || t.includes('姫路') || t.includes('イーグレッツ')) return { main: '#FA7058', sub: '#6DCCEE', text: '#FFFFFF' };
        if (t.includes('SMBC') || t.includes('SOLUA')) return { main: '#2E5543', sub: '#F5E5B7', text: '#FFFFFF' };
        return { main: '#1E3A8A', sub: '#93C5FD', text: '#FFFFFF' };
    }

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
        'プレステージインターナショナル アランマーレ': '#D06332',
        '新潟アルビレックスBBラビッツ': '#B87824',
        '広島イーグレッツ': '#FA7058',
        'SMBC TOKYO SOLUA': '#247A61'
    };

    function parseHexRgb(hex) {
        const m = String(hex || '').trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
        if (!m) return null;
        let h = m[1];
        if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
        return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }

    function rgbToHex(r, g, b) {
        const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
        return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
    }

    function getRelativeLuminance(hex) {
        const rgb = parseHexRgb(hex);
        if (!rgb) return 0;
        const [r, g, b] = rgb.map((v) => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }

    function getContrastRatio(hex1, hex2) {
        const l1 = getRelativeLuminance(hex1);
        const l2 = getRelativeLuminance(hex2);
        const lighter = Math.max(l1, l2);
        const darker = Math.min(l1, l2);
        return (lighter + 0.05) / (darker + 0.05);
    }

    function parseColorToRgb(color) {
        const hexRgb = parseHexRgb(color);
        if (hexRgb) return hexRgb;
        const m = String(color || '').trim().match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+)?\s*\)$/i);
        if (!m) return null;
        return [
            Math.max(0, Math.min(255, parseInt(m[1], 10))),
            Math.max(0, Math.min(255, parseInt(m[2], 10))),
            Math.max(0, Math.min(255, parseInt(m[3], 10)))
        ];
    }

    function rgbToHsl(r, g, b) {
        const rn = r / 255;
        const gn = g / 255;
        const bn = b / 255;
        const max = Math.max(rn, gn, bn);
        const min = Math.min(rn, gn, bn);
        const l = (max + min) / 2;
        if (max === min) return [0, 0, l];
        const d = max - min;
        const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        let h = 0;
        if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
        else if (max === gn) h = (bn - rn) / d + 2;
        else h = (rn - gn) / d + 4;
        return [h * 60, s, l];
    }

    function hslToRgb(h, s, l) {
        const hn = (((h % 360) + 360) % 360) / 360;
        if (s === 0) {
            const v = Math.round(l * 255);
            return [v, v, v];
        }
        const hue2rgb = (p, q, t) => {
            let tt = t;
            if (tt < 0) tt += 1;
            if (tt > 1) tt -= 1;
            if (tt < 1 / 6) return p + (q - p) * 6 * tt;
            if (tt < 1 / 2) return q;
            if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
            return p;
        };
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        return [
            Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
            Math.round(hue2rgb(p, q, hn) * 255),
            Math.round(hue2rgb(p, q, hn - 1 / 3) * 255)
        ];
    }

    function resolveAccessibleAccentColor(teamHex, bgHex, minRatio = 4.5) {
        const bgRgb = parseColorToRgb(bgHex) || [255, 255, 255];
        const bgNorm = rgbToHex(bgRgb[0], bgRgb[1], bgRgb[2]);
        const bgLum = getRelativeLuminance(bgNorm);
        const isDarkBg = bgLum < 0.25;
        const fallbackHex = isDarkBg ? '#93C5FD' : '#1B2742';

        const teamRgb = parseColorToRgb(teamHex);
        if (!teamRgb) return fallbackHex;
        const teamNorm = rgbToHex(teamRgb[0], teamRgb[1], teamRgb[2]);
        if (getContrastRatio(teamNorm, bgNorm) >= minRatio) {
            return teamNorm;
        }

        const [h, s, curL] = rgbToHsl(teamRgb[0], teamRgb[1], teamRgb[2]);
        let bestHex = null;
        if (isDarkBg) {
            let lo = curL;
            let hi = 0.96;
            for (let step = 0; step < 18; step++) {
                const mid = (lo + hi) / 2;
                const [r, g, b] = hslToRgb(h, s, mid);
                const cand = rgbToHex(r, g, b);
                if (getContrastRatio(cand, bgNorm) >= minRatio) {
                    bestHex = cand;
                    hi = mid;
                } else {
                    lo = mid;
                }
            }
        } else {
            let lo = 0.04;
            let hi = curL;
            for (let step = 0; step < 18; step++) {
                const mid = (lo + hi) / 2;
                const [r, g, b] = hslToRgb(h, s, mid);
                const cand = rgbToHex(r, g, b);
                if (getContrastRatio(cand, bgNorm) >= minRatio) {
                    bestHex = cand;
                    lo = mid;
                } else {
                    hi = mid;
                }
            }
        }

        if (bestHex && getContrastRatio(bestHex, bgNorm) >= minRatio) {
            return bestHex;
        }
        const extremeHex = isDarkBg ? '#FFFFFF' : '#0B1120';
        return getContrastRatio(extremeHex, bgNorm) >= minRatio ? extremeHex : fallbackHex;
    }

    const SPOTLIGHT_TILE_THRESHOLDS = { pts: 15, reb: 8, ast: 5 };

    function isSpotlightStatHighlighted(statKey, rawValue) {
        const key = String(statKey || '').trim().toLowerCase();
        if (!Object.prototype.hasOwnProperty.call(SPOTLIGHT_TILE_THRESHOLDS, key)) return false;
        const num = Number(rawValue);
        if (!Number.isFinite(num)) return false;
        return num >= SPOTLIGHT_TILE_THRESHOLDS[key];
    }

    function buildAccentTintStyle(accentHex, isDark) {
        const rgb = parseColorToRgb(accentHex);
        const [r, g, b] = rgb || (isDark ? [147, 197, 253] : [27, 39, 66]);
        const bgAlpha = isDark ? 0.11 : 0.07;
        const borderAlpha = isDark ? 0.42 : 0.38;
        return {
            bg: `rgba(${r}, ${g}, ${b}, ${bgAlpha})`,
            border: `rgba(${r}, ${g}, ${b}, ${borderAlpha})`
        };
    }

    function adjustForContrast(hex, bgHex, minRatio, isDark, subHex) {
        const rgb = parseHexRgb(hex);
        if (!rgb) return isDark ? '#93C5FD' : '#1B2742';
        if (getContrastRatio(hex, bgHex) >= minRatio) return hex;
        const target = isDark ? [255, 255, 255] : [11, 17, 32];
        for (let step = 1; step <= 24; step++) {
            const t = step / 24;
            const cand = rgbToHex(
                rgb[0] + (target[0] - rgb[0]) * t,
                rgb[1] + (target[1] - rgb[1]) * t,
                rgb[2] + (target[2] - rgb[2]) * t
            );
            if (getContrastRatio(cand, bgHex) >= minRatio) return cand;
        }
        if (subHex && parseHexRgb(subHex) && subHex.toLowerCase() !== hex.toLowerCase()) {
            return adjustForContrast(subHex, bgHex, minRatio, isDark, null);
        }
        return isDark ? '#E2E8F0' : '#1B2742';
    }

    function resolveRawTeamColor(teamName) {
        const map = (typeof window.TEAM_COLORS === 'object' && window.TEAM_COLORS) ? window.TEAM_COLORS : FALLBACK_TEAM_COLORS;
        if (map[teamName]) return { main: map[teamName], sub: null };
        const u = getUniformColors(teamName);
        if (u && u.main) {
            const rgb = parseHexRgb(u.main);
            const yiq = rgb ? (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 1000 : 128;
            if (yiq < 50 && u.sub && parseHexRgb(u.sub)) {
                return { main: u.sub, sub: u.main };
            }
            return { main: u.main, sub: u.sub || null };
        }
        return { main: '#1B2742', sub: null };
    }

    function resolveTeamThemeColors(teamName, isDark) {
        const { main, sub } = resolveRawTeamColor(teamName);
        const bgHex = isDark ? '#161B22' : '#F7F2EC';
        const topLine = adjustForContrast(main, bgHex, 2.2, isDark, sub);
        const kpi = adjustForContrast(main, bgHex, 3.2, isDark, sub);
        const label = adjustForContrast(main, bgHex, 4.5, isDark, sub);
        const pillBg = kpi;
        const pillText = '#FFFFFF';
        return { raw: main, topLine, kpi, label, pillBg, pillText };
    }

    function buildTeamColorStyleAttr(tc) {
        return `--sp-team-top:${tc.topLine};--sp-team-kpi:${tc.kpi};--sp-team-label:${tc.label};--sp-team-pill-bg:${tc.pillBg};--sp-team-pill-text:${tc.pillText};`;
    }

    function renderCircularUniformSvg(teamFull, no, size) {
        const c = getUniformColors(teamFull);
        const s = size || 34;
        const num = String(no == null ? '' : no).trim();
        const isWhiteText = c.text.toUpperCase() === '#FFFFFF';
        const pipeColor = c.pipe || (isWhiteText ? '#000000' : '#FFFFFF');
        const fs = num.length >= 2 ? 26 : 30;
        const outerCircle = (c.sub.toUpperCase() === '#FFFFFF' || c.sub.toUpperCase() === c.main.toUpperCase())
            ? `<circle cx="32" cy="32" r="31" fill="none" stroke="rgba(15,23,42,0.25)" stroke-width="1.5"/>`
            : '';
        const strokeAttr = pipeColor === 'none'
            ? ''
            : `stroke="${pipeColor}" stroke-width="2.8" stroke-linejoin="round" paint-order="stroke fill"`;
        const numSvg = num
            ? `<text x="32" y="43" text-anchor="middle" fill="${c.text}" ${strokeAttr} font-family="'Jost', 'Zen Kaku Gothic New', 'Helvetica Neue', sans-serif" font-weight="700" font-size="${fs}">${esc(num)}</text>`
            : '';
        return `<span class="sp-uniform-wrap" style="width:${s}px;height:${s}px;" aria-hidden="true">
            <svg viewBox="0 0 64 64" width="${s}" height="${s}" fill="none" xmlns="http://www.w3.org/2000/svg">
                ${outerCircle}
                <circle cx="32" cy="32" r="29.5" fill="${c.main}" stroke="${c.sub}" stroke-width="4"/>
                <path d="M20 6.5 L32 17 L44 6.5" stroke="${c.sub}" stroke-width="4" fill="none" stroke-linejoin="round"/>
                <path d="M9 20 L9 44" stroke="${c.sub}" stroke-width="3" stroke-linecap="round" opacity="0.78"/>
                <path d="M55 20 L55 44" stroke="${c.sub}" stroke-width="3" stroke-linecap="round" opacity="0.78"/>
                ${numSvg}
            </svg>
        </span>`;
    }

    function parseMinToSec(minStr) {
        if (!minStr || typeof minStr !== 'string' || !minStr.includes(':')) return 0;
        const parts = minStr.trim().split(':');
        const m = parseInt(parts[0], 10);
        const s = parseInt(parts[1], 10);
        if (Number.isNaN(m) || Number.isNaN(s)) return 0;
        return m * 60 + s;
    }

    function isPrimarySpotlightEligible(p) {
        if (parseMinToSec(p.min) < 600) return false;
        return (
            (p.pts || 0) >= 4 ||
            (p.reb || 0) >= 4 ||
            (p.ast || 0) >= 3 ||
            ((p.stl || 0) + (p.blk || 0)) >= 2
        );
    }

    function calcHighlightScore(p) {
        const pts = p.pts || 0;
        const reb = p.reb || 0;
        const ast = p.ast || 0;
        const stl = p.stl || 0;
        const blk = p.blk || 0;
        const fgm3 = p.fgm3 || 0;
        const fga3 = p.fga3 || 0;
        const fgm2 = p.fgm2 || 0;
        const fga2 = p.fga2 || 0;
        const maxStreak = p.max_streak || 0;
        const astPtsCreated = p.ast_pts_created || 0;
        const qPts = Array.isArray(p.q_pts) ? p.q_pts : [0, 0, 0, 0];

        const sPts = pts * 1.6 + (pts >= 20 ? 8 : (pts >= 15 ? 4 : 0));
        const sReb = reb * 1.2 + (reb >= 10 ? 3 : 0);
        const sAst = ast * 1.8 + (ast >= 5 ? 5 : 0) + astPtsCreated * 0.2;
        const sDef = stl * 2.2 + blk * 2.5 + ((stl + blk) >= 4 ? 5 : 0);
        const sExp = (fgm3 >= 3 ? fgm3 * 2.0 : fgm3 * 0.5) + (maxStreak >= 4 ? maxStreak * 1.5 : 0);
        const ddCnt = [pts, reb, ast, stl, blk].filter(v => v >= 10).length;
        const sDd = ddCnt >= 3 ? 20 : (ddCnt === 2 ? 10 : 0);
        const fh = (qPts[0] || 0) + (qPts[1] || 0);
        const sh = qPts.slice(2).reduce((a, b) => a + b, 0);
        const sSh = (sh - fh >= 6 && sh >= 8) ? 4 : 0;
        const fgm = fgm2 + fgm3;
        const fga = fga2 + fga3;
        const sEff = (fga >= 4 && (fgm / fga) >= 0.70) ? 3 : 0;

        return Math.round((sPts + sReb + sAst + sDef + sExp + sDd + sSh + sEff) * 100) / 100;
    }

    function getHighlightScore(p) {
        return (typeof p.highlight_score === 'number' && !Number.isNaN(p.highlight_score))
            ? p.highlight_score
            : calcHighlightScore(p);
    }

    function calcTemplateScore(p, tmpl) {
        const qPts = Array.isArray(p.q_pts) ? p.q_pts : [0, 0, 0, 0];
        const fh = (qPts[0] || 0) + (qPts[1] || 0);
        const sh = qPts.slice(2).reduce((a, b) => a + b, 0);
        const stocks = (p.stl || 0) + (p.blk || 0);
        let base = 0;
        if (tmpl === 'shot_seq') {
            if ((p.pts || 0) === 0) {
                base = -1000;
            } else {
                base = ((p.max_streak || 0) >= 4 ? 90 : 0) + (p.fgm3 || 0) * 15 + (p.pts || 0);
            }
        } else if (tmpl === 'assist_hotline') {
            base = (p.ast || 0) * 14 + (Array.isArray(p.assists_to) ? p.assists_to.length * 4 : 0);
            if ((p.ast || 0) === 0) {
                base -= 1000;
            } else if ((p.ast || 0) <= 1) {
                base -= 200;
            }
        } else if (tmpl === 'half_split') {
            if (sh === 0 || (p.pts || 0) === 0) {
                base = -1000;
            } else if (sh > fh) {
                base = (sh - fh) * 8 + (p.pts || 0);
            } else {
                base = Math.abs(sh - fh) * 2 + (p.pts || 0);
            }
        } else {
            base = (p.reb || 0) * 6 + stocks * 12;
            if ((p.reb || 0) <= 3 && stocks <= 1) {
                base -= 1000;
            } else if (stocks === 0) {
                base -= 40;
            }
        }
        const skipAutoBonus = (
            (tmpl === 'defense_hustle' && (p.reb || 0) <= 3 && stocks <= 1) ||
            (tmpl === 'half_split' && sh === 0) ||
            (tmpl === 'shot_seq' && (p.pts || 0) === 0) ||
            (tmpl === 'assist_hotline' && (p.ast || 0) <= 1)
        );
        return base + (!skipAutoBonus && p.auto_template === tmpl ? 20 : 0);
    }

    function assignTeamSpotlightRanks(sideData, overrideSide) {
        const players = Array.isArray(sideData?.players) ? sideData.players : [];
        if (!players.length) return [];

        const picked = [];
        const pickedNos = new Set();
        const addPlayer = (p) => {
            if (!p || pickedNos.has(String(p.no))) return;
            picked.push(p);
            pickedNos.add(String(p.no));
        };

        if (overrideSide && overrideSide.player_id != null && overrideSide.player_id !== '') {
            const target = String(overrideSide.player_id).replace(/^#/, '').trim();
            const found = players.find(p =>
                String(p.no) === target || String(p.name) === target
            );
            if (found) addPlayer(found);
        }

        // 第1優先プール：MIN >= 10:00 かつ 最低活動基準
        for (let i = 0; i < players.length && picked.length < 3; i++) {
            if (isPrimarySpotlightEligible(players[i])) {
                addPlayer(players[i]);
            }
        }

        // 案B'：3番手の auto_template が1・2番手と被る場合、別テンプレ次点との差が5.0点以内（または20%以内）なら繰り上げ
        if (picked.length === 3) {
            const t1 = picked[0].auto_template || '';
            const t2 = picked[1].auto_template || '';
            const t3 = picked[2].auto_template || '';
            if (t3 && (t3 === t1 || t3 === t2)) {
                const s3 = getHighlightScore(picked[2]);
                for (let i = 0; i < players.length; i++) {
                    const cand = players[i];
                    if (pickedNos.has(String(cand.no))) continue;
                    if (!isPrimarySpotlightEligible(cand)) continue;
                    const tc = cand.auto_template || '';
                    if (tc && tc !== t1 && tc !== t2) {
                        const sc = getHighlightScore(cand);
                        const diff = s3 - sc;
                        if (diff <= 5.0 || (s3 > 0 && diff <= s3 * 0.20)) {
                            pickedNos.delete(String(picked[2].no));
                            picked[2] = cand;
                            pickedNos.add(String(cand.no));
                        }
                        break;
                    }
                }
            }
        }

        // フォールバック：08:00 -> 05:00 -> 残り全出場選手（活動合計降順）
        if (picked.length < 3) {
            [480, 300].forEach(minTh => {
                for (let i = 0; i < players.length && picked.length < 3; i++) {
                    if (parseMinToSec(players[i].min) >= minTh) {
                        addPlayer(players[i]);
                    }
                }
            });
        }
        if (picked.length < 3) {
            const rem = players
                .filter(p => !pickedNos.has(String(p.no)))
                .slice()
                .sort((a, b) => {
                    const actA = (a.pts || 0) + (a.reb || 0) + (a.ast || 0) + (a.stl || 0) + (a.blk || 0);
                    const actB = (b.pts || 0) + (b.reb || 0) + (b.ast || 0) + (b.stl || 0) + (b.blk || 0);
                    return (actB - actA) || ((b.wia || 0) - (a.wia || 0));
                });
            for (let i = 0; i < rem.length && picked.length < 3; i++) {
                addPlayer(rem[i]);
            }
        }

        const ordered = picked.slice(0, 3);

        const fixedFirstTmpl = (overrideSide && VALID_TEMPLATES.has(overrideSide.template))
            ? overrideSide.template
            : null;

        let bestPerm = null;
        let bestScore = -Infinity;

        function search(idx, used, curPerm, curScore) {
            if (idx === ordered.length) {
                if (curScore > bestScore) {
                    bestScore = curScore;
                    bestPerm = curPerm.slice();
                }
                return;
            }
            const candidates = (idx === 0 && fixedFirstTmpl) ? [fixedFirstTmpl] : ALL_TEMPLATES;
            for (let i = 0; i < candidates.length; i++) {
                const t = candidates[i];
                if (used.has(t)) continue;
                used.add(t);
                curPerm.push(t);
                search(idx + 1, used, curPerm, curScore + calcTemplateScore(ordered[idx], t));
                curPerm.pop();
                used.delete(t);
            }
        }

        search(0, new Set(), [], 0);
        return ordered.map((p, idx) => {
            if (idx === 0 && fixedFirstTmpl) {
                return { player: p, tmpl: fixedFirstTmpl };
            }
            if (VALID_TEMPLATES.has(p.auto_template) && p.sub_hook) {
                return { player: p, tmpl: p.auto_template };
            }
            return {
                player: p,
                tmpl: (bestPerm && bestPerm[idx]) ? bestPerm[idx] : (VALID_TEMPLATES.has(p.auto_template) ? p.auto_template : 'defense_hustle')
            };
        });
    }

    function calcStreakPts(p) {
        if (!Array.isArray(p.shots) || !Array.isArray(p.streak_range)) return 0;
        const [sIdx, eIdx] = p.streak_range;
        let pts = 0;
        for (let i = sIdx; i <= eIdx && i < p.shots.length; i++) {
            const s = p.shots[i];
            if (s && s.m === 1) pts += (s.t === 3 ? 3 : 2);
        }
        return pts;
    }

    function pickFallbackTemplate(p, excludeTmpl) {
        const qPts = Array.isArray(p.q_pts) ? p.q_pts : [0, 0, 0, 0];
        const fh = (qPts[0] || 0) + (qPts[1] || 0);
        const sh = qPts.slice(2).reduce((a, b) => a + b, 0);
        const stocks = (p.stl || 0) + (p.blk || 0);
        const candidates = [
            { tmpl: 'shot_seq', score: (p.pts || 0) === 0 ? -1000 : ((p.max_streak || 0) >= 4 ? 90 : 0) + (p.fgm3 || 0) * 15 + (p.pts || 0) },
            { tmpl: 'assist_hotline', score: (p.ast || 0) === 0 ? -1000 : ((p.ast || 0) === 1 ? -200 : (p.ast || 0) * 14 + (Array.isArray(p.assists_to) ? p.assists_to.length * 4 : 0)) },
            { tmpl: 'half_split', score: (sh === 0 || (p.pts || 0) === 0) ? -1000 : (sh > fh ? (sh - fh) * 8 + (p.pts || 0) : Math.abs(sh - fh) * 2 + (p.pts || 0)) },
            { tmpl: 'defense_hustle', score: (p.reb || 0) * 6 + stocks * 12 - (stocks === 0 ? 40 : 0) }
        ].filter(c => c.tmpl !== excludeTmpl).sort((a, b) => b.score - a.score);
        return candidates[0] ? candidates[0].tmpl : 'defense_hustle';
    }

    function resolveTemplate(p, overrideSide, excludeTmpl) {
        if (overrideSide && VALID_TEMPLATES.has(overrideSide.template)) {
            return overrideSide.template;
        }
        const auto = VALID_TEMPLATES.has(p.auto_template) ? p.auto_template : 'defense_hustle';
        if (excludeTmpl && auto === excludeTmpl) {
            return pickFallbackTemplate(p, excludeTmpl);
        }
        return auto;
    }

    function hashCommentSeed(str) {
        const s = String(str || '');
        let h = 2166136261;
        for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return h >>> 0;
    }

    function stripEmphasisMarkers(str) {
        return String(str || '').replace(/\[\[|\]\]/g, '');
    }

    function tokenizeEmphasis(str) {
        const s = String(str || '');
        if (!s) return [];
        const tokens = [];
        let idx = 0;
        while (idx < s.length) {
            const openIdx = s.indexOf('[[', idx);
            if (openIdx === -1) {
                const tail = s.slice(idx);
                if (tail.indexOf(']]') !== -1) {
                    return [{ text: stripEmphasisMarkers(s), em: false }];
                }
                if (tail) tokens.push({ text: tail, em: false });
                break;
            }
            const before = s.slice(idx, openIdx);
            if (before.indexOf(']]') !== -1) {
                return [{ text: stripEmphasisMarkers(s), em: false }];
            }
            if (before) tokens.push({ text: before, em: false });

            const closeIdx = s.indexOf(']]', openIdx + 2);
            if (closeIdx === -1) {
                return [{ text: stripEmphasisMarkers(s), em: false }];
            }
            const inner = s.slice(openIdx + 2, closeIdx);
            if (inner.indexOf('[[') !== -1) {
                return [{ text: stripEmphasisMarkers(s), em: false }];
            }
            if (inner) tokens.push({ text: inner, em: true });
            idx = closeIdx + 2;
        }
        return tokens;
    }

    function renderHeadlineHtml(rawText, accentColor) {
        const tokens = tokenizeEmphasis(rawText);
        const safeCol = esc(accentColor || '');
        return tokens.map(tk => {
            const txt = esc(tk.text);
            if (!tk.em) return txt;
            const styleAttr = safeCol ? ` style="color:${safeCol}"` : '';
            return `<span class="sp-hl-em"${styleAttr}>${txt}</span>`;
        }).join('');
    }

    const LOSS_NG_COMMENT_RE = /勝利|快勝|大勝|白星|連勝|牽引|主導権を握|流れを引き寄|押し切|突き放|ダメ押し|完勝|逃げ切/;
    const DUP_KEYWORD_RE = /(後半|前半|延長|外角|3P|得点|リバウンド|REB|アシスト|守備|連続).*\1/;

    function fitCommentLength(candidates, maxLen, usedEndings, seed, isLoss) {
        const limit = maxLen || 45;
        const rawList = Array.isArray(candidates) ? candidates : [];
        const filterList = (allowDup) => rawList.filter(item => {
            if (!item || typeof item.text !== 'string') return false;
            const plainTxt = stripEmphasisMarkers(item.text).trim();
            if (!plainTxt || plainTxt.length > limit) return false;
            if (isLoss && LOSS_NG_COMMENT_RE.test(plainTxt)) return false;
            if (!allowDup && DUP_KEYWORD_RE.test(plainTxt)) return false;
            return true;
        });
        let pool = filterList(false);
        if (!pool.length) pool = filterList(true);
        if (!pool.length) {
            const fallback = isLoss
                ? { text: '数字以上の粘りで支えた[[献身のプレー]]', ending: 'プレー' }
                : { text: '攻守のバランスを保った[[堅実なプレー]]', ending: 'プレー' };
            if (usedEndings && typeof usedEndings.add === 'function') {
                usedEndings.add(fallback.ending);
            }
            return fallback.text;
        }
        if (usedEndings && typeof usedEndings.has === 'function') {
            const unused = pool.filter(item => !usedEndings.has(item.ending));
            if (unused.length > 0) {
                pool = unused;
            }
        }
        const idx = (Number(seed) || 0) % pool.length;
        const chosen = pool[idx];
        if (usedEndings && typeof usedEndings.add === 'function' && chosen.ending) {
            usedEndings.add(chosen.ending);
        }
        return chosen.text.trim();
    }

    function resolveMatchContextTag(p, isAway, gameCtx) {
        const hs = Number(gameCtx && gameCtx.homeScore);
        const as = Number(gameCtx && gameCtx.awayScore);
        const isOT = Array.isArray(p && p.q_pts) && p.q_pts.length > 4;
        if (!Number.isFinite(hs) || !Number.isFinite(as) || hs < 0 || as < 0) {
            return { tag: 'neutral', isWin: false, isLoss: false, isClose: false, isBlowout: false, isOT };
        }
        const my = isAway ? as : hs;
        const opp = isAway ? hs : as;
        const diff = my - opp;
        const absDiff = Math.abs(diff);
        let tag = 'neutral';
        if (diff > 0) {
            tag = absDiff <= 7 ? 'win_close' : (absDiff >= 18 ? 'win_blowout' : 'win_normal');
        } else if (diff < 0) {
            tag = absDiff <= 7 ? 'loss_close' : 'loss_normal';
        }
        return {
            tag,
            isWin: tag.startsWith('win_'),
            isLoss: tag.startsWith('loss_'),
            isClose: tag.endsWith('_close'),
            isBlowout: tag === 'win_blowout',
            isOT
        };
    }

    function buildPositiveHeadline(p, tmpl, isAway, gameCtx, usedEndings) {
        const qPts = Array.isArray(p.q_pts) ? p.q_pts : [0, 0, 0, 0];
        const fhPts = (qPts[0] || 0) + (qPts[1] || 0);
        const shPts = qPts.slice(2).reduce((a, b) => a + (b || 0), 0);
        const otPts = qPts.slice(4).reduce((a, b) => a + (b || 0), 0);
        let bestQIdx = 0;
        qPts.forEach((v, i) => { if ((v || 0) > (qPts[bestQIdx] || 0)) bestQIdx = i; });
        const bestQPts = qPts[bestQIdx] || 0;
        const bestQLabel = bestQIdx < 4 ? `${bestQIdx + 1}Q` : `OT${bestQIdx - 3}`;

        const mc = resolveMatchContextTag(p, isAway, gameCtx);
        const isLoss = mc.isLoss;
        const isWin = mc.isWin;
        const isWinCloseOrOt = (mc.tag === 'win_close') || (isWin && mc.isOT);
        const seedStr = `${(gameCtx && gameCtx.gameKey) || ''}|${isAway ? 'away' : 'home'}|${p.no || ''}|${p.name || ''}|${tmpl || ''}`;
        const seed = hashCommentSeed(seedStr);

        const pts = p.pts || 0;
        const reb = p.reb || 0;
        const oreb = p.oreb || 0;
        const dreb = p.dreb || 0;
        const ast = p.ast || 0;
        const stl = p.stl || 0;
        const blk = p.blk || 0;
        const fgm2 = p.fgm2 || 0;
        const fga2 = p.fga2 || 0;
        const fgm3 = p.fgm3 || 0;
        const fga3 = p.fga3 || 0;
        const ftm = p.ftm || 0;
        const fta = p.fta || 0;
        const fgm = fgm2 + fgm3;
        const fga = fga2 + fga3;
        const fgPct = fga > 0 ? Math.round((fgm / fga) * 100) : 0;
        const p3Pct = fga3 > 0 ? Math.round((fgm3 / fga3) * 100) : 0;
        const maxStreak = p.max_streak || 0;
        const streakPts = calcStreakPts(p);
        const shotsArr = Array.isArray(p.shots) ? p.shots : [];
        const streakRange = Array.isArray(p.streak_range) ? p.streak_range : null;
        const isLateStreak = Boolean(
            streakRange && shotsArr.length > 0 &&
            streakRange[1] < shotsArr.length &&
            ((shotsArr[streakRange[1]] && shotsArr[streakRange[1]].q) || 0) >= 4
        );
        const all4QScored = qPts.length >= 4 && qPts.slice(0, 4).every(v => (v || 0) > 0);
        const stocks = stl + blk;

        let candidates = [];

        if (tmpl === 'shot_seq') {
            if (pts === 0) {
                if (reb > 0) {
                    candidates = [
                        { text: `[[REB${reb}本]]を奪いチームに繋いだ献身的なプレー`, ending: 'プレー' },
                        { text: `無得点ながら[[${reb}本のREB]]でチームに貢献`, ending: '貢献' },
                        { text: `献身的な[[${reb}REB]]で攻撃に繋げた働き`, ending: '働き' }
                    ];
                } else if (ast > 0) {
                    candidates = [
                        { text: `[[${ast}アシスト]]で味方を活かしたゲームメイク`, ending: 'ゲームメイク' },
                        { text: `シュートを託す[[${ast}本のパスワーク]]`, ending: 'パスワーク' },
                        { text: `[[${ast}アシスト]]で攻撃を支えた柔軟な配球`, ending: '配球' }
                    ];
                } else {
                    candidates = [
                        { text: '数字以上の役割を果たした[[ハードワーク]]', ending: 'ハードワーク' },
                        { text: '攻守のつなぎ役に徹した[[献身的な動き]]', ending: '動き' },
                        { text: 'コート上でチームを支えた[[堅実なプレー]]', ending: 'プレー' }
                    ];
                }
            } else if (maxStreak >= 4 && streakPts > 0) {
                if (isLoss) {
                    candidates = [
                        { text: `苦しい時間帯を支えた[[${maxStreak}本連続成功]]・${streakPts}得点`, ending: '得点' },
                        { text: `[[${maxStreak}本連続成功]]で${streakPts}得点、粘り強い反撃`, ending: '反撃' },
                        { text: `[[FG${maxStreak}本連続成功]]で${streakPts}点、食い下がった攻撃`, ending: '攻撃' },
                        { text: `[[${maxStreak}本連続FG成功]]で挙げた${streakPts}点のオフェンス`, ending: 'オフェンス' }
                    ];
                } else if (isWinCloseOrOt) {
                    if (isLateStreak) {
                        candidates = [
                            { text: `終盤の接戦を動かした[[${maxStreak}本連続成功]]の${streakPts}得点`, ending: '得点' },
                            { text: `[[${maxStreak}本連続成功]]で${streakPts}点、勝負どころの連打`, ending: '連打' },
                            { text: `勝負所を射抜いた[[FG${maxStreak}本連続成功]]の${streakPts}点`, ending: '点' },
                            { text: `競り合いで光った[[${maxStreak}連続成功]]・${streakPts}点攻勢`, ending: '攻勢' }
                        ];
                    } else {
                        candidates = [
                            { text: `接戦の中で決めた[[${maxStreak}本連続成功]]の${streakPts}得点`, ending: '得点' },
                            { text: `[[${maxStreak}本連続成功]]で${streakPts}点、流れを呼んだ連打`, ending: '連打' },
                            { text: `接戦を引き締めた[[FG${maxStreak}本連続成功]]の${streakPts}点`, ending: '点' },
                            { text: `競り合いで光った[[${maxStreak}連続成功]]・${streakPts}点攻勢`, ending: '攻勢' }
                        ];
                    }
                } else {
                    candidates = [
                        { text: `リズムを掴んだ[[${maxStreak}本連続成功]]・${streakPts}得点`, ending: '得点' },
                        { text: `[[FG${maxStreak}本連続成功]]で一気に${streakPts}点の爆発力`, ending: '爆発力' },
                        { text: `止まらない[[${maxStreak}本連続成功]]、${streakPts}点の固め打ち`, ending: '固め打ち' },
                        { text: `[[${maxStreak}本連続成功]]でシュートを沈めた${streakPts}点の攻撃力`, ending: '攻撃力' }
                    ];
                }
            } else if (fgm3 >= 3) {
                const p3Tag = (fga3 >= 4 && p3Pct >= 45) ? `（成功率${p3Pct}%）` : '';
                if (isLoss) {
                    candidates = [
                        { text: `追撃の狼煙となった[[3Pシュート${fgm3}本]]${p3Tag}`, ending: 'シュート' },
                        { text: `[[3P${fgm3}本成功]]${p3Tag}で計${pts}点を奪った反撃`, ending: '反撃' },
                        { text: `苦境で沈めた[[3P${fgm3}本]]${p3Tag}・計${pts}得点の意地`, ending: '意地' },
                        { text: `[[3P${fgm3}本]]を沈めて計${pts}点、粘りのロングレンジ`, ending: 'レンジ' }
                    ];
                } else if (isWinCloseOrOt) {
                    candidates = [
                        { text: `接戦で光った[[3P${fgm3}本成功]]${p3Tag}の計${pts}得点`, ending: '得点' },
                        { text: `競り合いで決めた[[3P${fgm3}本成功]]の大きな一撃`, ending: '一撃' },
                        { text: `[[3P${fgm3}本]]を沈め計${pts}点、研ぎ澄まされた決定力`, ending: '決定力' },
                        { text: `接戦を動かした[[3P${fgm3}本]]${p3Tag}のロングシュート`, ending: 'シュート' }
                    ];
                } else {
                    candidates = [
                        { text: `[[3P${fgm3}本成功]]${p3Tag}・計${pts}得点のロングレンジ`, ending: 'レンジ' },
                        { text: `[[3P${fgm3}本]]を沈めて${pts}得点、鋭い長距離シュート`, ending: 'シュート' },
                        { text: `[[3P${fgm3}本成功]]でリズムに乗った計${pts}点の攻勢`, ending: '攻勢' },
                        { text: `長距離砲[[3P${fgm3}本]]で積み上げた${pts}点の攻撃力`, ending: '攻撃力' }
                    ];
                }
            } else if (all4QScored && pts >= 12) {
                const allQWithOt = !mc.isOT || qPts.every(v => (v || 0) > 0);
                const qSpanLabel = allQWithOt ? '全クォーター' : '1〜4Qすべて';
                const qShortLabel = allQWithOt ? '全Q' : '1〜4Q';
                if (isLoss) {
                    candidates = [
                        { text: `[[${qSpanLabel}でスコア]]を重ねた計${pts}得点`, ending: '得点' },
                        { text: `[[${qSpanLabel}で得点]]し計${pts}点、途切れない姿勢`, ending: '姿勢' },
                        { text: `各クォーターで得点を重ねた[[${pts}点のスコア]]`, ending: 'スコア' }
                    ];
                } else {
                    candidates = [
                        { text: `[[全4Qで得点]]を重ねた${pts}得点の安定感`, ending: '安定感' },
                        { text: `${qSpanLabel}で得点を重ねた[[計${pts}得点]]`, ending: '得点' },
                        { text: `${qSpanLabel}でネットを揺らした[[${pts}点の働き]]`, ending: '働き' },
                        { text: `${qShortLabel}でスコアを重ねた[[安定した${pts}得点]]`, ending: '点' }
                    ];
                }
            } else if (fga >= 5 && fgPct >= 55 && pts >= 10) {
                if (isLoss) {
                    candidates = [
                        { text: `[[FG${fgm}/${fga}（${fgPct}%）]]の高効率で${pts}得点`, ending: '得点' },
                        { text: `[[確率${fgPct}%]]のシュート精度で重ねた${pts}点の粘り`, ending: '粘り' },
                        { text: `[[FG成功率${fgPct}%]]・${pts}得点の確かな決定力`, ending: '決定力' },
                        { text: `[[高確率${fgPct}%]]のタッチで奪った計${pts}点のスコア`, ending: 'スコア' }
                    ];
                } else if (isWinCloseOrOt) {
                    candidates = [
                        { text: `接戦を支えた[[FG${fgPct}%]]・${pts}得点の決定力`, ending: '決定力' },
                        { text: `[[FG${fgm}/${fga}（${fgPct}%）]]で奪った${pts}得点`, ending: '得点' },
                        { text: `高効率の[[FG${fgPct}%]]で${pts}点、接戦での精度`, ending: '精度' },
                        { text: `高い精度の[[FG${fgPct}%]]で競り合いに応えた${pts}点`, ending: '点' }
                    ];
                } else {
                    candidates = [
                        { text: `[[FG${fgm}/${fga}（${fgPct}%）]]の精度で${pts}得点`, ending: '得点' },
                        { text: `[[確率${fgPct}%]]のシュートタッチで奪った${pts}点の攻撃`, ending: '攻撃' },
                        { text: `高確率の[[FG${fgPct}%]]で示した${pts}得点の決定力`, ending: '決定力' },
                        { text: `高い決定力（[[FG${fgPct}%]]）で重ねた計${pts}点`, ending: '点' }
                    ];
                }
            } else if ((fga >= 6 && fgPct < 35) || pts < 10) {
                if (ftm >= 4 || (ftm > 0 && ftm >= fgm)) {
                    candidates = [
                        { text: `ファウルを誘うアタックで[[FT${ftm}本]]含む${pts}得点`, ending: '得点' },
                        { text: `[[フリースロー${ftm}本]]を沈めて積み上げた${pts}点`, ending: '点' },
                        { text: `積極的な仕掛けで[[FT${ftm}本]]を奪った攻勢`, ending: '攻勢' },
                        { text: `[[FT${ftm}/${fta}]]で加えた${pts}点のスコア`, ending: 'スコア' }
                    ];
                } else if (fgm > 0) {
                    candidates = [
                        { text: `積極的な試投から奪った[[計${pts}得点]]`, ending: '得点' },
                        { text: `[[FG${fgm}本]]を沈めてチームに加えた${pts}点のスコア`, ending: 'スコア' },
                        { text: `ゴールへ積極的に向かった[[${pts}得点のオフェンス]]`, ending: 'オフェンス' },
                        { text: `果敢なアタックで挙げた[[FG${fgm}本・${pts}点]]`, ending: '点' }
                    ];
                } else {
                    candidates = [
                        { text: `[[フリースロー${ftm}本]]を決めて挙げた${pts}得点`, ending: '得点' },
                        { text: `[[FT${ftm}/${fta}]]で積み上げた${pts}点のスコア`, ending: 'スコア' },
                        { text: `ファウルを誘発し[[FTで挙げた${pts}点]]の働き`, ending: '働き' }
                    ];
                }
            } else {
                if (isLoss) {
                    candidates = [
                        { text: `チームを鼓舞した[[計${pts}得点]]のオフェンス`, ending: 'オフェンス' },
                        { text: `[[FG${fgm}本成功]]を含む${pts}得点の粘り強い攻撃`, ending: '攻撃' },
                        { text: `苦しい展開でも重ねた[[計${pts}得点]]のスコア`, ending: 'スコア' },
                        { text: `[[FG${fgm}本]]を決めて意地を見せた${pts}点の奮闘`, ending: '奮闘' }
                    ];
                } else if (isWinCloseOrOt) {
                    candidates = [
                        { text: `接戦の中で価値ある[[FG${fgm}本・計${pts}得点]]`, ending: '得点' },
                        { text: `競り合いの中で重ねた[[FG${fgm}本成功]]の${pts}点攻勢`, ending: '攻勢' },
                        { text: `接戦を支える原動力となった[[${pts}点のスコア]]`, ending: 'スコア' },
                        { text: `緊迫した展開で決めた[[FG${fgm}本]]の決定力`, ending: '決定力' }
                    ];
                } else if (mc.isBlowout) {
                    candidates = [
                        { text: `大差のゲームを彩った[[FG${fgm}本・計${pts}得点]]`, ending: '得点' },
                        { text: `攻撃陣の軸として積み上げた[[${pts}点のスコア]]`, ending: 'スコア' },
                        { text: `[[FG${fgm}本成功]]で得点源の役割を果たした${pts}点`, ending: '点' },
                        { text: `点差を広げる原動力となった[[${pts}点の攻勢]]`, ending: '攻勢' }
                    ];
                } else {
                    candidates = [
                        { text: `[[FG${fgm}本成功]]で積み上げた計${pts}得点`, ending: '得点' },
                        { text: `オフェンスの軸を担った[[${pts}点のスコア]]`, ending: 'スコア' },
                        { text: `安定したショットで奪った[[${pts}点のオフェンス]]`, ending: 'オフェンス' },
                        { text: `[[FG${fgm}本]]を沈めて機能した${pts}点の決定力`, ending: '決定力' }
                    ];
                }
            }
        } else if (tmpl === 'assist_hotline') {
            const list = Array.isArray(p.assists_to) ? p.assists_to : [];
            const created = p.ast_pts_created || (ast * 2);
            const allDiff = list.length > 0 && list.length === ast && ast >= 3;
            const sortedTargets = list.slice().sort((a, b) => (b.count || 0) - (a.count || 0));
            const topTarget = sortedTargets[0] || null;
            const hasTopFocus = topTarget && (topTarget.count || 0) >= 3 && ast >= 4;

            if (ast === 0) {
                if (pts > 0) {
                    candidates = [
                        { text: `自らフィニッシュに徹した[[計${pts}得点]]`, ending: '得点' },
                        { text: `得点面で役割を果たした[[${pts}点のオフェンス]]`, ending: 'オフェンス' },
                        { text: `積極的な仕掛けから挙げた[[${pts}点のスコア]]`, ending: 'スコア' }
                    ];
                } else {
                    candidates = [
                        { text: 'パス回しとオフボールで支えた[[チームプレー]]', ending: 'チームプレー' },
                        { text: 'ボールムーブを止めない[[献身的な繋ぎ役]]', ending: '繋ぎ役' },
                        { text: '攻撃のリズムを整えた[[フロア上の働き]]', ending: '働き' }
                    ];
                }
            } else if (allDiff) {
                candidates = [
                    { text: `[[全${ast}本を異なる味方]]へ繋いだワイドな配球`, ending: '配球' },
                    { text: `[[${ast}人へアシスト]]を散らした視野の広いパスワーク`, ending: 'パスワーク' },
                    { text: `[[味方${ast}人の得点]]を演出した多彩なボール供給`, ending: '供給' },
                    { text: `${ast}人へ繋いで[[${created}得点を演出]]したパス`, ending: 'パス' }
                ];
            } else if (hasTopFocus) {
                const tNo = topTarget.no != null && topTarget.no !== '' ? `#${topTarget.no}` : '味方';
                candidates = [
                    { text: `[[${tNo}への${topTarget.count}本]]を軸に${ast}アシスト・${created}点演出`, ending: '演出' },
                    { text: `ホットライン開通、[[${ast}アシスト]]で${created}得点を創出`, ending: '創出' },
                    { text: `[[${ast}アシスト（${created}点関与）]]で活かした連携プレー`, ending: '連携プレー' },
                    { text: `[[${tNo}との${topTarget.count}本]]を含む計${ast}アシスト`, ending: 'アシスト' }
                ];
            } else if (ast >= 6) {
                if (isLoss) {
                    candidates = [
                        { text: `[[${ast}アシスト]]で${created}得点を生み出した粘り`, ending: '粘り' },
                        { text: `苦しい展開でも[[${ast}アシスト・${created}点創出]]の配球`, ending: '配球' },
                        { text: `[[${ast}本のアシスト]]で攻撃を繋いだパスワーク`, ending: 'パスワーク' },
                        { text: `味方の得点を引き出した[[${ast}アシスト]]の奮闘`, ending: '奮闘' }
                    ];
                } else if (isWinCloseOrOt) {
                    candidates = [
                        { text: `接戦を動かした[[${ast}アシスト・${created}得点]]の演出`, ending: '演出' },
                        { text: `好機を次々と創出した[[${ast}アシスト]]のゲームメイク`, ending: 'ゲームメイク' },
                        { text: `[[${ast}本のパス]]で${created}得点を生んだ連携の働き`, ending: '働き' },
                        { text: `競り合いで味方を活かした[[${ast}本の好配球]]`, ending: '配球' }
                    ];
                } else {
                    candidates = [
                        { text: `[[${ast}アシスト]]で${created}得点を生んだ多彩なパスワーク`, ending: 'パスワーク' },
                        { text: `[[計${created}得点に直結]]した${ast}本のゲームメイク`, ending: 'ゲームメイク' },
                        { text: `味方の決定力を引き出した[[${ast}アシスト]]の演出`, ending: '演出' },
                        { text: `攻撃を牽引した[[${ast}アシスト・${created}点創出]]`, ending: '創出' }
                    ];
                }
            } else {
                if (isLoss) {
                    candidates = [
                        { text: `[[${ast}アシスト]]で${created}得点に絡む粘り強い配球`, ending: '配球' },
                        { text: `反撃の糸口を探った[[${ast}アシスト・${created}点演出]]`, ending: '演出' },
                        { text: `味方の得点機会を整えた[[${ast}本のパスワーク]]`, ending: 'パスワーク' }
                    ];
                } else {
                    candidates = [
                        { text: `[[${ast}アシスト]]で${created}得点に関与した好配球`, ending: '配球' },
                        { text: `攻撃の流れを円滑にした[[${ast}アシスト]]の演出`, ending: '演出' },
                        { text: `味方の得点を引き出した[[${ast}本のパスワーク]]`, ending: 'パスワーク' }
                    ];
                }
            }
        } else if (tmpl === 'half_split') {
            const tot = Math.max(fhPts + shPts, pts, 1);
            const shPct = Math.round((shPts / tot) * 100);
            const shLabel = otPts > 0 ? '後半・延長' : '後半';

            if (pts === 0 && fhPts === 0 && shPts === 0) {
                candidates = [
                    { text: 'コート上でチームを支えた[[地道な動き]]', ending: '動き' },
                    { text: '数字に表れない場面を補った[[堅実なプレー]]', ending: 'プレー' },
                    { text: '攻守のバランスを保った[[ハードワーク]]', ending: 'ハードワーク' }
                ];
            } else if (otPts > 0) {
                if (isLoss) {
                    candidates = [
                        { text: `延長戦でも[[${otPts}点]]を奪うなど計${tot}得点の奮闘`, ending: '奮闘' },
                        { text: `OTの[[${otPts}点]]を含め粘り強く奪った計${tot}得点`, ending: '得点' },
                        { text: `総力戦の延長で[[${otPts}点]]を重ねた不屈の攻勢`, ending: '攻勢' },
                        { text: `延長戦でも力を発揮した[[計${tot}点（OT${otPts}点）]]の粘り`, ending: '粘り' }
                    ];
                } else {
                    candidates = [
                        { text: `延長${otPts}点を含め勝負を動かした[[計${tot}得点]]`, ending: '得点' },
                        { text: `OTでの[[${otPts}点]]が際立った総力戦の${tot}点スコア`, ending: 'スコア' },
                        { text: `最終盤の延長で[[${otPts}得点]]を奪った勝負強さ`, ending: '勝負強さ' },
                        { text: `延長戦の[[${otPts}点]]で決着に迫った計${tot}点の攻勢`, ending: '攻勢' }
                    ];
                }
            } else if (Math.abs(fhPts - shPts) <= 2 && fhPts > 0 && shPts > 0) {
                candidates = [
                    { text: `[[前半${fhPts}点・後半${shPts}点]]と波のない安定スコア`, ending: 'スコア' },
                    { text: `前後半で偏りなく重ねた[[計${tot}得点]]の安定感`, ending: '安定感' },
                    { text: `前後半でペースを保ち奪った[[計${tot}得点]]`, ending: '得点' },
                    { text: `[[前半${fhPts}点・後半${shPts}点]]と安定した得点配分`, ending: '配分' }
                ];
            } else if (shPts > fhPts && shPts >= 6) {
                if (shPct >= 100) {
                    if (isLoss) {
                        candidates = [
                            { text: `[[${shLabel}に${shPts}得点]]を集めた粘りの追い上げ`, ending: '追い上げ' },
                            { text: `[[${shLabel}だけで${shPts}点]]を挙げた粘りの反撃`, ending: '反撃' },
                            { text: `[[${shLabel}に集中した${shPts}得点]]の反撃ペース`, ending: 'ペース' }
                        ];
                    } else {
                        candidates = [
                            { text: `[[${shLabel}に${shPts}得点]]を集中させた攻撃のギア`, ending: 'ギア' },
                            isWinCloseOrOt
                                ? { text: `勝負どころの[[${shLabel}で${shPts}得点]]の爆発`, ending: '爆発' }
                                : { text: `${shLabel}に流れを作った[[${shPts}得点]]の攻撃`, ending: '攻撃' },
                            shPts >= 12
                                ? { text: `[[${shLabel}だけで${shPts}点]]を奪った怒涛の爆発力`, ending: '爆発力' }
                                : { text: `[[${shLabel}だけで${shPts}点]]を奪った終盤の攻勢`, ending: '攻勢' }
                        ];
                    }
                } else {
                    if (isLoss) {
                        candidates = [
                            { text: `得点の[[${shPct}%（${shPts}点）]]を${shLabel}に集めた反撃`, ending: '反撃' },
                            { text: `[[${shLabel}だけで${shPts}点]]を挙げた粘り強い追い上げ`, ending: '追い上げ' },
                            { text: `[[${shLabel}${shPts}得点]]（全体の${shPct}%）の粘り強い攻勢`, ending: '攻勢' }
                        ];
                    } else {
                        candidates = [
                            { text: `${shLabel}に得点の[[${shPct}%（${shPts}点）]]が集中した攻撃力`, ending: '攻撃力' },
                            { text: `[[${shLabel}だけで${shPts}点]]を重ねた攻撃の加速`, ending: '加速' },
                            { text: `${shLabel}に[[${shPts}点（全体の${shPct}%）]]を奪った決定力`, ending: '決定力' }
                        ];
                    }
                }
            } else if (fhPts > shPts && fhPts >= 6) {
                if (isLoss) {
                    candidates = [
                        { text: `前半に[[${fhPts}得点]]を挙げて食らいついた序盤の攻勢`, ending: '攻勢' },
                        { text: `立ち上がりから[[${fhPts}点]]をマークした序盤の勢い`, ending: '勢い' },
                        { text: `[[前半${fhPts}得点]]を奪い試合を作った序盤のスコア`, ending: 'スコア' }
                    ];
                } else {
                    candidates = [
                        { text: `前半に[[${fhPts}得点]]を重ねた立ち上がりの勢い`, ending: '勢い' },
                        { text: `序盤からゲームを作った[[前半${fhPts}得点]]`, ending: '得点' },
                        { text: `前半だけで[[${fhPts}点]]をマークした先制の攻勢`, ending: '攻勢' }
                    ];
                }
            } else if (bestQPts > 0) {
                candidates = [
                    { text: `[[${bestQLabel}に${bestQPts}得点]]を固めた局面の集中力`, ending: '集中力' },
                    { text: `[[${bestQLabel}の${bestQPts}得点]]が光ったタイムリーな攻勢`, ending: '攻勢' },
                    { text: `[[${bestQLabel}に${bestQPts}点]]のビッグクォーター`, ending: 'クォーター' }
                ];
            } else {
                candidates = [
                    { text: '攻守のバランスを保った[[堅実なプレー]]', ending: 'プレー' },
                    { text: 'コート上でチームを支えた[[献身的な動き]]', ending: '動き' },
                    { text: '要所で役割を果たした[[地道なハードワーク]]', ending: 'ハードワーク' }
                ];
            }
        } else {
            // defense_hustle
            const ddMetrics = [
                pts >= 10 ? `${pts}得点` : null,
                reb >= 10 ? `${reb}REB` : null,
                ast >= 10 ? `${ast}AST` : null,
                stl >= 10 ? `${stl}STL` : null,
                blk >= 10 ? `${blk}BLK` : null
            ].filter(Boolean);

            if (ddMetrics.length >= 2) {
                const ddText = ddMetrics.slice(0, 2).join('・');
                candidates = [
                    { text: `[[${ddText}]]のダブルダブル達成`, ending: '達成' },
                    { text: `[[${ddText}]]で記した攻守のダブルダブル`, ending: 'ダブルダブル' },
                    ast >= 4
                        ? { text: `数字を揃えた[[${ddText}]]・オールラウンドな働き`, ending: '働き' }
                        : (reb >= 10
                            ? { text: `[[${ddText}]]でゴール下を支えた大黒柱`, ending: '大黒柱' }
                            : { text: `[[${ddText}]]で攻守を牽引した大黒柱`, ending: '大黒柱' })
                ];
            } else if (reb >= 8) {
                if (oreb >= 3) {
                    candidates = [
                        { text: `OR${oreb}本を含む[[計${reb}REB]]の制空権`, ending: '制空権' },
                        { text: `OR${oreb}本・[[計${reb}REB]]の粘り強いゴール下`, ending: 'ゴール下' },
                        { text: `[[計${reb}REB]]（うちOR${oreb}本）の執念の回収`, ending: '回収' }
                    ];
                } else {
                    candidates = [
                        { text: `[[計${reb}REB]]で支えたゴール下の攻防`, ending: '攻防' },
                        { text: `[[${reb}本のREB]]を奪取したペイント内の強さ`, ending: '強さ' },
                        { text: `リング下で存在感を示した[[${reb}REB]]の働き`, ending: '働き' }
                    ];
                }
            } else if (stocks >= 3) {
                if (stl > 0 && blk > 0) {
                    candidates = [
                        { text: `[[STL${stl}・BLK${blk}]]の守備関与で崩した相手攻撃`, ending: '攻撃' },
                        { text: `[[計${stocks}回の奪取・阻止]]（STL${stl}/BLK${blk}）`, ending: '阻止' },
                        { text: `[[STL${stl}・BLK${blk}]]が示す対人守備の鋭さ`, ending: '鋭さ' }
                    ];
                } else if (stl > 0) {
                    candidates = [
                        { text: `[[${stl}スティール]]で相手の攻撃を断つ守備力`, ending: '守備力' },
                        { text: `好判断の[[${stl}スティール]]で奪った攻撃機会`, ending: '機会' },
                        { text: `[[${stl}度のボール奪取]]で流れを切った守備の要`, ending: '要' }
                    ];
                } else {
                    candidates = [
                        { text: `[[${blk}ブロック]]で相手の得点を阻んだ守備`, ending: '守備' },
                        { text: `シュートを弾き返した[[${blk}ブロック]]の守備壁`, ending: '守備壁' },
                        { text: `[[${blk}本のブロック]]で示したペイントの守り`, ending: '守り' }
                    ];
                }
            } else if (stocks === 0) {
                if (reb > 0) {
                    const rebDetail = (oreb > 0 && dreb > 0) ? `（OR${oreb}・DR${dreb}）` : '';
                    candidates = [
                        { text: `[[計${reb}REB]]${rebDetail}の堅実な働き`, ending: '働き' },
                        { text: `[[${reb}本のREB]]で支えたゴール下の攻防`, ending: '攻防' },
                        { text: `リング下で体を張った[[${reb}REB]]の守り`, ending: '守り' }
                    ];
                } else if (pts > 0) {
                    candidates = [
                        { text: `[[${pts}得点]]と献身的な動きで支えたチームプレー`, ending: 'チームプレー' },
                        { text: `攻守に奔走した[[${pts}得点]]・献身のプレー`, ending: 'プレー' },
                        { text: `数字以上の粘りで加えた[[${pts}得点]]の働き`, ending: '働き' }
                    ];
                } else {
                    candidates = [
                        { text: '体を張った守備でチームを支えた[[献身の動き]]', ending: '動き' },
                        { text: '守備で粘りを見せた[[ハードワーク]]', ending: 'ハードワーク' },
                        { text: '見えない献身で穴を埋めた[[堅実なプレー]]', ending: 'プレー' }
                    ];
                }
            } else if (reb === 0) {
                if (stl > 0 && blk > 0) {
                    candidates = [
                        { text: `[[STL${stl}・BLK${blk}]]の守備網で示した対人能力`, ending: '能力' },
                        { text: `[[計${stocks}回の奪取・阻止]]で示した守備の鋭さ`, ending: '鋭さ' },
                        { text: `[[STL${stl}・BLK${blk}]]で相手を苦しめたハードワーク`, ending: 'ハードワーク' }
                    ];
                } else if (stl > 0) {
                    candidates = [
                        { text: `[[${stl}スティール]]で攻撃の芽を摘んだ守備の勘`, ending: '勘' },
                        { text: `ボールに食らいついた[[${stl}スティール]]のハッスル`, ending: 'ハッスル' },
                        { text: `[[${stl}回のスティール]]で示した粘り強いプレッシャー`, ending: 'プレッシャー' }
                    ];
                } else {
                    candidates = [
                        { text: `[[${blk}ブロック]]で相手の得点を阻んだリム守備`, ending: '守備' },
                        { text: `ペイント内で存在感を示した[[${blk}ブロック]]の守り`, ending: '守り' },
                        { text: `[[${blk}本のブロック]]でゴールを守った跳躍力`, ending: '跳躍力' }
                    ];
                }
            } else {
                const stockText = (stl > 0 && blk > 0)
                    ? `STL${stl}・BLK${blk}`
                    : (stl > 0 ? `STL${stl}回` : `BLK${blk}回`);
                candidates = [
                    { text: `[[${reb}REB]]と${stockText}の堅実な攻守`, ending: '攻守' },
                    { text: `[[${reb}REB・${stockText}]]、泥臭いハッスル`, ending: 'ハッスル' },
                    { text: `[[${stockText}と${reb}REB]]で支えたチームの土台`, ending: '土台' }
                ];
            }
        }

        return fitCommentLength(candidates, 45, usedEndings, seed, isLoss);
    }

    function resolveSpotlightComment(p, tmpl, gameCtx, usedEndings, overrideSide, isRank1, side) {
        if (isRank1 && overrideSide && typeof overrideSide.headline === 'string' && overrideSide.headline.trim()) {
            return overrideSide.headline.trim();
        }
        return buildPositiveHeadline(p, tmpl, side === 'away', gameCtx, usedEndings);
    }

    function buildStructuredKpis(p, sideData, tmpl) {
        if (tmpl === 'shot_seq') {
            if ((p.pts || 0) === 0) {
                const subKpi = (p.reb || 0) >= (p.ast || 0) && (p.reb || 0) > 0
                    ? { label: 'リバウンド', parts: [{ text: String(p.reb), role: 'hero' }, { text: ' REB', role: 'sub' }], accent: true }
                    : ((p.ast || 0) > 0
                        ? { label: 'アシスト', parts: [{ text: String(p.ast), role: 'hero' }, { text: ' AST', role: 'sub' }], accent: true }
                        : { label: '守備関与', parts: [{ text: String((p.stl || 0) + (p.blk || 0)), role: 'hero' }, { text: '回', role: 'sub' }], accent: true });
                return [
                    { label: '出場時間', parts: [{ text: String(p.min || '-'), role: 'hero' }], accent: false },
                    subKpi
                ];
            }
            const fgm = (p.fgm2 || 0) + (p.fgm3 || 0);
            const fga = (p.fga2 || 0) + (p.fga3 || 0);
            const fgm2 = p.fgm2 || 0;
            const fga2 = p.fga2 || 0;
            const fgm3 = p.fgm3 || 0;
            const fga3 = p.fga3 || 0;
            const ftm = p.ftm || 0;
            const fta = p.fta || 0;
            let rightLbl = 'FG内訳';
            let rightParts = [];
            if ((p.max_streak || 0) >= 4) {
                rightLbl = 'FG連続成功';
                rightParts = [
                    { text: String(p.max_streak), role: 'hero' },
                    { text: `本連続 (${calcStreakPts(p)}点)`, role: 'sub' }
                ];
            } else if (fgm3 >= 3 && fga3 > 0) {
                const pct3 = Math.round((fgm3 / fga3) * 100);
                rightLbl = '3P成功 / 試投';
                rightParts = [
                    { text: String(fgm3), role: 'hero' },
                    { text: `/${fga3} (${pct3}%)`, role: 'sub' }
                ];
            } else if (fgm2 > 0 && fgm3 > 0) {
                rightLbl = 'FG内訳';
                rightParts = [
                    { text: '2P ', role: 'sub' },
                    { text: String(fgm2), role: 'hero' },
                    { text: ' / 3P ', role: 'sub' },
                    { text: String(fgm3), role: 'hero' }
                ];
            } else if (fgm2 > 0) {
                rightLbl = '2P 成功';
                rightParts = [
                    { text: String(fgm2), role: 'hero' },
                    { text: fga2 > 0 ? `/${fga2} (${Math.round((fgm2 / fga2) * 100)}%)` : '本', role: 'sub' }
                ];
            } else if (fgm3 > 0) {
                rightLbl = '3P 成功';
                rightParts = [
                    { text: String(fgm3), role: 'hero' },
                    { text: fga3 > 0 ? `/${fga3} (${Math.round((fgm3 / fga3) * 100)}%)` : '本', role: 'sub' }
                ];
            } else if (ftm > 0) {
                rightLbl = 'FT 成功';
                rightParts = [
                    { text: String(ftm), role: 'hero' },
                    { text: fta > 0 ? `/${fta} (${Math.round((ftm / fta) * 100)}%)` : '本', role: 'sub' }
                ];
            } else {
                rightLbl = '出場時間';
                rightParts = [{ text: String(p.min || '-'), role: 'hero' }];
            }
            return [
                {
                    label: `得点 (FG ${fgm}/${fga})`,
                    parts: [{ text: String(p.pts || 0), role: 'hero' }, { text: ' PTS', role: 'sub' }],
                    accent: false
                },
                { label: rightLbl, parts: rightParts, accent: true }
            ];
        }
        if (tmpl === 'assist_hotline') {
            if ((p.ast || 0) === 0) {
                const leftKpi = (p.pts || 0) > 0
                    ? { label: '得点', parts: [{ text: String(p.pts), role: 'hero' }, { text: ' PTS', role: 'sub' }], accent: false }
                    : { label: '出場時間', parts: [{ text: String(p.min || '-'), role: 'hero' }], accent: false };
                const rightKpi = (p.reb || 0) > 0
                    ? { label: 'リバウンド', parts: [{ text: String(p.reb), role: 'hero' }, { text: ' REB', role: 'sub' }], accent: true }
                    : { label: '出場時間', parts: [{ text: String(p.min || '-'), role: 'hero' }], accent: true };
                return [leftKpi, rightKpi];
            }
            const teamAst = Math.max((sideData && sideData.team_ast) || 0, p.ast || 0);
            const created = p.ast_pts_created || 0;
            return [
                {
                    label: 'アシスト / チーム計',
                    parts: [{ text: String(p.ast || 0), role: 'hero' }, { text: ` / ${teamAst}`, role: 'sub' }],
                    accent: false
                },
                {
                    label: 'パスから生まれた得点',
                    parts: [{ text: `+${created}`, role: 'hero' }, { text: ' PTS', role: 'sub' }],
                    accent: true
                }
            ];
        }
        if (tmpl === 'half_split') {
            const qPts = Array.isArray(p.q_pts) ? p.q_pts : [0, 0, 0, 0];
            const fh = (qPts[0] || 0) + (qPts[1] || 0);
            const sh = qPts.slice(2).reduce((a, b) => a + b, 0);
            const hasOtPts = qPts.slice(4).some(v => (v || 0) > 0);
            const shLbl = hasOtPts ? '後半・延長' : '後半';
            const tot = Math.max(fh + sh, p.pts || 0, 1);
            if (fh > sh) {
                let bestQIdx = 0;
                qPts.forEach((v, i) => { if (v > (qPts[bestQIdx] || 0)) bestQIdx = i; });
                const bestQVal = qPts[bestQIdx] || 0;
                const bestQLbl = bestQIdx < 4 ? `${bestQIdx + 1}Q` : `OT${bestQIdx - 3}`;
                return [
                    {
                        label: '前半得点',
                        parts: [{ text: String(fh), role: 'hero' }, { text: ' PTS', role: 'sub' }],
                        accent: false
                    },
                    bestQVal > 0
                        ? { label: `最多Q得点 (${bestQLbl})`, parts: [{ text: String(bestQVal), role: 'hero' }, { text: ' PTS', role: 'sub' }], accent: true }
                        : { label: '出場時間', parts: [{ text: String(p.min || '-'), role: 'hero' }], accent: true }
                ];
            }
            const peakPct = Math.round((sh / tot) * 100);
            return [
                {
                    label: `前半 → ${shLbl} 得点`,
                    parts: [
                        { text: String(fh), role: 'hero' },
                        { text: ' → ', role: 'sub' },
                        { text: String(sh), role: 'hero' }
                    ],
                    accent: false
                },
                {
                    label: `${shLbl}集中シェア`,
                    parts: [{ text: String(peakPct), role: 'hero' }, { text: '%', role: 'sub' }],
                    accent: true
                }
            ];
        }
        const stocks = (p.stl || 0) + (p.blk || 0);
        const defRightKpi = stocks > 0
            ? { label: 'STL + BLK 守備関与', parts: [{ text: String(stocks), role: 'hero' }, { text: '回', role: 'sub' }], accent: true }
            : ((p.pts || 0) > 0
                ? { label: '得点', parts: [{ text: String(p.pts), role: 'hero' }, { text: ' PTS', role: 'sub' }], accent: true }
                : ((p.ast || 0) > 0
                    ? { label: 'アシスト', parts: [{ text: String(p.ast), role: 'hero' }, { text: ' AST', role: 'sub' }], accent: true }
                    : { label: '出場時間', parts: [{ text: String(p.min || '-'), role: 'hero' }], accent: true }));
        return [
            {
                label: 'リバウンド (OR / DR)',
                parts: [
                    { text: String(p.reb || 0), role: 'hero' },
                    { text: ` (${p.oreb || 0}/${p.dreb || 0})`, role: 'sub' }
                ],
                accent: false
            },
            defRightKpi
        ];
    }

    function renderKpisHtml(p, sideData, tmpl) {
        if (Array.isArray(p.kpi_pair) && p.kpi_pair.length >= 2 && (!p.auto_template || p.auto_template === tmpl)) {
            return p.kpi_pair.slice(0, 2).map(item => {
                const toneCls = item.tone === 'accent' ? ' is-accent' : (item.tone === 'positive' ? ' is-positive' : '');
                return `
                    <div class="sp-kpi-item${toneCls}">
                        <span class="sp-kpi-label">${esc(item.label || '')}</span>
                        <span class="sp-kpi-val"><span class="sp-kpi-hero">${esc(item.value || '')}</span></span>
                    </div>
                `;
            }).join('');
        }
        const items = buildStructuredKpis(p, sideData, tmpl);
        return items.map(item => {
            const valHtml = item.parts.map(pt =>
                `<span class="${pt.role === 'hero' ? 'sp-kpi-hero' : 'sp-kpi-sub'}">${esc(pt.text)}</span>`
            ).join('');
            return `
                <div class="sp-kpi-item${item.accent ? ' is-accent' : ''}">
                    <span class="sp-kpi-label">${esc(item.label)}</span>
                    <span class="sp-kpi-val">${valHtml}</span>
                </div>
            `;
        }).join('');
    }

    function buildShootingSplits(p) {
        const rows = [];
        const fga2 = p.fga2 || 0;
        const fgm2 = p.fgm2 || 0;
        const fga3 = p.fga3 || 0;
        const fgm3 = p.fgm3 || 0;
        const fta = p.fta || 0;
        const ftm = p.ftm || 0;
        if (fga2 > 0 && fgm2 > 0) rows.push({ lbl: '2P', m: fgm2, a: fga2, pct: Math.round((fgm2 / fga2) * 100), cls: 'is-2p' });
        if (fga3 > 0 && fgm3 > 0) rows.push({ lbl: '3P', m: fgm3, a: fga3, pct: Math.round((fgm3 / fga3) * 100), cls: 'is-3p' });
        if (fta > 0 && ftm > 0) rows.push({ lbl: 'FT', m: ftm, a: fta, pct: Math.round((ftm / fta) * 100), cls: 'is-ft' });
        return rows;
    }

    function renderDonutSvgHtml(pct, colorVar) {
        const clamped = Math.max(0, Math.min(100, pct));
        const r = 17;
        const circ = 2 * Math.PI * r;
        const dash = (clamped / 100) * circ;
        return `
            <svg class="sp-donut-svg" viewBox="0 0 44 44" aria-hidden="true">
                <circle cx="22" cy="22" r="${r}" fill="none" stroke="var(--sp-bar-track)" stroke-width="5.5"/>
                <circle cx="22" cy="22" r="${r}" fill="none" stroke="${colorVar}" stroke-width="5.5"
                    stroke-dasharray="${dash.toFixed(2)} ${circ.toFixed(2)}"
                    stroke-linecap="round" transform="rotate(-90 22 22)"/>
                <text x="22" y="25" text-anchor="middle" fill="var(--sp-ink)" font-family="var(--sp-font-ui)" font-size="10.5" font-weight="700">${clamped}%</text>
            </svg>
        `;
    }

    function renderVizHtml(p, tmpl, sideData, accentCtx) {
        if (tmpl === 'shot_seq') {
            const shots = Array.isArray(p.shots) ? p.shots : [];
            const qPts = Array.isArray(p.q_pts) ? p.q_pts : [0, 0, 0, 0];
            const visStreakLen = (p.visual && p.visual.kind === 'shot_dots' && p.visual.streak_len) ? p.visual.streak_len : (p.max_streak || 0);
            const hasMajorStreak = Array.isArray(p.streak_range) && visStreakLen >= 3;
            const streakRange = hasMajorStreak ? p.streak_range : null;
            const byQ = new Map();
            shots.forEach((s, idx) => {
                const q = s.q || 1;
                if (!byQ.has(q)) byQ.set(q, []);
                const inStreak = streakRange && idx >= streakRange[0] && idx <= streakRange[1];
                byQ.get(q).push({ ...s, inStreak });
            });
            const qKeys = Array.from(byQ.keys()).sort((a, b) => a - b).filter(q => {
                const ptsVal = qPts[q - 1] != null ? qPts[q - 1] : 0;
                const hasMade = byQ.get(q).some(s => s.m === 1);
                return ptsVal > 0 || hasMade;
            });
            const timelineHtml = qKeys.length
                ? qKeys.map(q => {
                    const lbl = q <= 4 ? `${q}Q` : `OT${q - 4}`;
                    const ptsVal = qPts[q - 1] != null ? qPts[q - 1] : 0;
                    const dots = byQ.get(q).map(s => {
                        const cls = s.m === 1 ? (s.t === 3 ? 'is-3p' : 'is-2p') : 'is-miss';
                        const mark = s.m === 1 ? (s.t === 3 ? '3' : '2') : '×';
                        const stCls = s.inStreak ? ' is-streak' : '';
                        const title = `${lbl} ${s.t}P${s.m === 1 ? '成功' : '失敗'}`;
                        return `<span class="sp-shot-dot ${cls}${stCls}" title="${esc(title)}">${mark}</span>`;
                    }).join('');
                    return `
                        <div class="sp-shot-trow">
                            <span class="sp-shot-trow-q">${esc(lbl)}</span>
                            <div class="sp-shot-dots">${dots}</div>
                            <span class="sp-shot-trow-pts">${ptsVal}点</span>
                        </div>
                    `;
                }).join('')
                : `<span class="sp-viz-legend">出場時間 ${esc(p.min || '-')} でチームに貢献</span>`;

            const streakPtsVal = (p.visual && p.visual.streak_pts != null) ? p.visual.streak_pts : calcStreakPts(p);
            const streakBracket = hasMajorStreak
                ? `<div class="sp-streak-bracket"><span class="sp-streak-bracket-line"></span><span class="sp-streak-bracket-lbl">FG${visStreakLen}連続 +${streakPtsVal}点</span></div>`
                : '';

            const splits = buildShootingSplits(p);
            const splitsHtml = splits.length
                ? `<div class="sp-viz-subblock">
                    <div class="sp-pct-bars">
                        ${splits.map(sp => `
                            <div class="sp-pct-row">
                                <span class="sp-pct-lbl">${sp.lbl}</span>
                                <div class="sp-pct-track"><div class="sp-pct-fill ${sp.cls}" style="width:${Math.max(4, sp.pct)}%"></div></div>
                                <span class="sp-pct-val">${sp.m}/${sp.a} (${sp.pct}%)</span>
                            </div>
                        `).join('')}
                    </div>
                </div>`
                : '';

            return `
                <div class="sp-shot-timeline">${timelineHtml}</div>
                ${streakBracket}
                ${qKeys.length ? `<div class="sp-viz-legend">
                    <span class="sp-leg-item"><span class="sp-shot-dot is-2p is-mini">2</span>2P</span>
                    <span class="sp-leg-item"><span class="sp-shot-dot is-3p is-mini">3</span>3P</span>
                    <span class="sp-leg-item"><span class="sp-shot-dot is-miss is-mini">×</span>失敗</span>
                </div>` : ''}
                ${splitsHtml}
            `;
        }

        if (tmpl === 'assist_hotline') {
            if ((p.ast || 0) === 0) {
                const msg = (p.pts || 0) > 0
                    ? `${p.pts}得点を記録、オフェンスで存在感（出場 ${esc(p.min || '-')}）`
                    : `出場時間 ${esc(p.min || '-')}、献身的なプレーでチームに貢献`;
                return `<div class="sp-viz-legend">${msg}</div>`;
            }
            const list = Array.isArray(p.assists_to) ? p.assists_to : [];
            const teamAst = Math.max((sideData && sideData.team_ast) || 0, p.ast || 0, 1);
            const teamPts = Math.max((sideData && sideData.team_pts) || 0, p.ast_pts_created || 0, 1);
            const astShare = Math.round(((p.ast || 0) / teamAst) * 100);
            const ptsShare = Math.round(((p.ast_pts_created || 0) / teamPts) * 100);

            const donutBlock = `
                <div class="sp-viz-subblock">
                    <div class="sp-donut-row">
                        <div class="sp-donut-item">
                            ${renderDonutSvgHtml(astShare, 'var(--sp-kpi-primary)')}
                            <div class="sp-donut-meta">
                                <span class="sp-donut-val">${p.ast || 0} / ${teamAst}本</span>
                                <span class="sp-donut-lbl">チームAST占有率</span>
                            </div>
                        </div>
                        <div class="sp-donut-item">
                            ${renderDonutSvgHtml(ptsShare, 'var(--sp-kpi-accent)')}
                            <div class="sp-donut-meta">
                                <span class="sp-donut-val">+${p.ast_pts_created || 0} / ${teamPts}点</span>
                                <span class="sp-donut-lbl">創出得点シェア</span>
                            </div>
                        </div>
                    </div>
                </div>
            `;

            if (!list.length) {
                return `<div class="sp-viz-legend">アシスト先明細なし（公式合計 ${p.ast}本）</div>${donutBlock}`;
            }
            const dividerAfter = (p.visual && p.visual.kind === 'assist_table' && p.visual.divider_after) ? Number(p.visual.divider_after) : 0;
            const rowLimit = dividerAfter > 4 ? Math.min(list.length, dividerAfter + 2) : 4;
            const topRows = list.slice(0, rowLimit);
            const maxCnt = Math.max(...topRows.map(r => r.count), 1);
            const rowsHtml = topRows.map((r, rIdx) => {
                const w = Math.max(14, Math.round((r.count / maxCnt) * 100));
                const tot = Math.max((r.p3 || 0) + (r.p2 || 0) + (r.ft || 0), r.count || 1);
                const w3 = Math.round(((r.p3 || 0) / tot) * 100);
                const w2 = Math.round(((r.p2 || 0) / tot) * 100);
                const wf = Math.max(0, 100 - w3 - w2);
                const segs = [
                    w3 > 0 ? `<span class="sp-ast-seg is-3p" style="width:${w3}%" title="3P ${r.p3}本"></span>` : '',
                    w2 > 0 ? `<span class="sp-ast-seg is-2p" style="width:${w2}%" title="2P ${r.p2}本"></span>` : '',
                    wf > 0 ? `<span class="sp-ast-seg is-ft" style="width:${wf}%" title="FT ${r.ft}本"></span>` : ''
                ].join('');
                const dividerHtml = (dividerAfter > 0 && rIdx + 1 === dividerAfter)
                    ? `<div class="sp-ast-divider" aria-hidden="true"></div>`
                    : '';
                return `
                    <div class="sp-ast-row">
                        <span class="sp-ast-targetWrap sp-ast-target-wrap">
                            <span class="sp-ast-no-badge">${esc(r.no)}</span>
                            <span class="sp-ast-target">${esc(r.name)}</span>
                        </span>
                        <div class="sp-ast-bar-track"><div class="sp-ast-bar-fill" style="width:${w}%">${segs}</div></div>
                        <span class="sp-ast-num">${r.count}本 (+${r.pts})</span>
                    </div>
                    ${dividerHtml}
                `;
            }).join('');
            const moreCount = list.length - topRows.length;
            const allDiff = list.length === p.ast && p.ast >= 3;
            const ftNote = (p.ast_ft_count || 0) > 0 ? '<span>※FT含む</span>' : '';
            return `
                <div class="sp-ast-list">${rowsHtml}</div>
                <div class="sp-viz-legend">
                    <span class="sp-leg-item"><span class="sp-ast-chip is-3p"></span>3P</span>
                    <span class="sp-leg-item"><span class="sp-ast-chip is-2p"></span>2P</span>
                    <span class="sp-leg-item"><span class="sp-ast-chip is-ft"></span>FT</span>
                    ${allDiff ? `<span>全員別選手へアシスト</span>` : ''}
                    ${moreCount > 0 ? `<span>他${moreCount}名</span>` : ''}
                    ${ftNote}
                </div>
                ${donutBlock}
            `;
        }

        if (tmpl === 'half_split') {
            const qPts = Array.isArray(p.q_pts) ? p.q_pts : [0, 0, 0, 0];
            const q4 = [qPts[0] || 0, qPts[1] || 0, qPts[2] || 0, qPts[3] || 0];
            const fh = q4[0] + q4[1];
            const sh = qPts.slice(2).reduce((a, b) => a + b, 0);
            const hasOtPts = qPts.slice(4).some(v => (v || 0) > 0);
            const shLbl = hasOtPts ? '後半・延長' : '後半';
            const peakIsSecond = sh >= fh;
            const maxQ = Math.max(...q4, 1);

            const qItems = q4
                .map((val, idx) => ({ val, idx }))
                .filter(item => item.val > 0 || (fh === 0 && sh === 0 && item.idx === 0));
            const qBarsHtml = qItems.map(({ val, idx }) => {
                const isPeak = peakIsSecond ? idx >= 2 : idx < 2;
                const hPct = val > 0 ? Math.max(10, Math.round((val / maxQ) * 100)) : 0;
                return `
                    <div class="sp-q-col${isPeak ? ' is-peak' : ''}">
                        <span class="sp-q-col-val">${val}点</span>
                        <div class="sp-q-col-track"><div class="sp-q-col-fill" style="height:${hPct}%"></div></div>
                        <span class="sp-q-col-lbl">${idx + 1}Q</span>
                    </div>
                `;
            }).join('');

            const maxH = Math.max(fh, sh, 1);
            const unit = maxH <= 14 ? 1 : Math.ceil(maxH / 14);
            const slotMax = Math.max(Math.ceil(maxH / unit), 1);
            const fhDots = unit === 1 ? fh : Math.round(fh / unit);
            const shDots = unit === 1 ? sh : Math.round(sh / unit);
            const makeDots = (activeCount) => {
                let html = '';
                for (let i = 0; i < slotMax; i++) {
                    html += `<span class="sp-half-dot${i < activeCount ? ' is-active' : ''}"></span>`;
                }
                return html;
            };
            const tot = Math.max(fh + sh, 1);
            const peakPct = Math.round(((peakIsSecond ? sh : fh) / tot) * 100);
            const halfRowsHtml = [
                fh > 0 ? `
                    <div class="sp-half-row${!peakIsSecond ? ' is-peak' : ''}">
                        <span class="sp-half-lbl">前半</span>
                        <div class="sp-half-dots">${makeDots(fhDots)}</div>
                        <span class="sp-half-val">${fh}点</span>
                    </div>
                ` : '',
                sh > 0 ? `
                    <div class="sp-half-row${peakIsSecond ? ' is-peak' : ''}">
                        <span class="sp-half-lbl">${shLbl}</span>
                        <div class="sp-half-dots">${makeDots(shDots)}</div>
                        <span class="sp-half-val">${sh}点</span>
                    </div>
                ` : ''
            ].join('');
            const halfNoteText = peakIsSecond
                ? (peakPct >= 100 ? `${shLbl}に全${sh}得点を記録` : `${shLbl}に個人得点の ${peakPct}% が集中`)
                : '前半の得点内訳';
            return `
                <div class="sp-q-bars">${qBarsHtml}</div>
                <div class="sp-viz-subblock">
                    ${halfRowsHtml ? `<div class="sp-half-rows">${halfRowsHtml}</div>` : ''}
                    <div class="sp-half-gauge-wrap">
                        ${peakIsSecond ? `<div class="sp-half-gauge-track">
                            <div class="sp-half-gauge-fill" style="width:${peakPct}%"></div>
                        </div>` : ''}
                        <div class="sp-viz-legend">
                            <span>${halfNoteText}</span>
                            <span>（1■＝${unit}点）</span>
                        </div>
                    </div>
                </div>
            `;
        }

        // defense_hustle
        const metrics = [
            { lbl: 'OREB', val: p.oreb || 0 },
            { lbl: 'DREB', val: p.dreb || 0 },
            { lbl: 'STL', val: p.stl || 0 },
            { lbl: 'BLK', val: p.blk || 0 }
        ].filter(m => m.val > 0);
        const maxVal = metrics.length ? Math.max(...metrics.map(m => m.val), 1) : 1;
        const scaleMax = Math.max(maxVal, 4);
        const vbarsHtml = metrics.length
            ? `<div class="sp-def-vbars">${metrics.map(m => {
                const pct = Math.max(16, Math.min(100, Math.round((m.val / scaleMax) * 100)));
                const hl = m.val === maxVal ? ' is-highlight' : '';
                return `
                    <div class="sp-def-vcol">
                        <span class="sp-def-vval">${m.val}</span>
                        <div class="sp-def-vtrack"><div class="sp-def-vfill${hl}" style="height:${pct}%"></div></div>
                        <span class="sp-def-vlbl">${m.lbl}</span>
                    </div>
                `;
            }).join('')}</div>`
            : `<div class="sp-viz-legend">出場時間 ${esc(p.min || '-')} で献身的な守備に貢献</div>`;
        const safeAccentColor = (accentCtx && accentCtx.accentColor) ? accentCtx.accentColor : '#1B2742';
        const tint = buildAccentTintStyle(safeAccentColor, Boolean(accentCtx && accentCtx.isDark));
        const tiles = [
            { key: 'min', lbl: 'MIN', val: esc(p.min || '-'), rawVal: p.min, show: true },
            { key: 'pts', lbl: 'PTS', val: p.pts || 0, rawVal: p.pts || 0, show: (p.pts || 0) > 0 },
            { key: 'reb', lbl: 'REB', val: p.reb || 0, rawVal: p.reb || 0, show: (p.reb || 0) > 0 },
            { key: 'ast', lbl: 'AST', val: p.ast || 0, rawVal: p.ast || 0, show: (p.ast || 0) > 0 }
        ].filter(t => t.show);
        return `
            ${vbarsHtml}
            <div class="sp-viz-subblock">
                <div class="sp-stat-tiles">
                    ${tiles.map(t => {
                        const isHl = isSpotlightStatHighlighted(t.key, t.rawVal);
                        const cls = isHl ? 'sp-stat-tile is-accent' : 'sp-stat-tile';
                        const styleAttr = isHl
                            ? ` style="--sp-tile-accent:${esc(safeAccentColor)};--sp-tile-accent-bg:${esc(tint.bg)};--sp-tile-accent-border:${esc(tint.border)};"`
                            : '';
                        return `<div class="${cls}"${styleAttr}><span class="sp-stat-tile-lbl">${t.lbl}</span><span class="sp-stat-tile-val">${t.val}</span></div>`;
                    }).join('')}
                </div>
            </div>
        `;
    }

    const POSTMARK_CACHE = new Map();

    function drawArcText(ctx, text, cx, cy, r, isBottom) {
        const chars = String(text || '').split('');
        if (!chars.length) return;
        const stepAngle = isBottom ? -0.155 : 0.165;
        const centerAngle = isBottom ? Math.PI / 2 : -Math.PI / 2;
        const totalAngle = stepAngle * (chars.length - 1);
        let angle = centerAngle - totalAngle / 2;

        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        chars.forEach(ch => {
            ctx.save();
            const x = cx + Math.cos(angle) * r;
            const y = cy + Math.sin(angle) * r;
            ctx.translate(x, y);
            ctx.rotate(angle + (isBottom ? -Math.PI / 2 : Math.PI / 2));
            ctx.fillText(ch, 0, 0);
            ctx.restore();
            angle += stepAngle;
        });
        ctx.restore();
    }

    function buildPostmarkAsset(topText, bottomText, centerText, cacheKey, isDark) {
        const key = `${cacheKey}__${isDark ? 'D' : 'L'}`;
        if (POSTMARK_CACHE.has(key)) return POSTMARK_CACHE.get(key);

        const w = 310;
        const h = 230;
        const cx = 115;
        const cy = 115;
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const octx = off.getContext('2d');
        const inkColor = isDark ? '#94A3B8' : '#475569';

        octx.strokeStyle = inkColor;
        octx.fillStyle = inkColor;

        // 実線の二重外周リング + 内円
        octx.lineWidth = 3.2;
        octx.beginPath();
        octx.arc(cx, cy, 94, 0, Math.PI * 2);
        octx.stroke();

        octx.lineWidth = 1.6;
        octx.beginPath();
        octx.arc(cx, cy, 85, 0, Math.PI * 2);
        octx.stroke();

        octx.lineWidth = 1.5;
        octx.beginPath();
        octx.arc(cx, cy, 56, 0, Math.PI * 2);
        octx.stroke();

        // 中央日付を挟む上下2本の細線
        octx.lineWidth = 1.3;
        octx.beginPath();
        octx.moveTo(cx - 52, cy - 16);
        octx.lineTo(cx + 52, cy - 16);
        octx.moveTo(cx - 52, cy + 16);
        octx.lineTo(cx + 52, cy + 16);
        octx.stroke();

        // 上部アーチ / 下部アーチ
        octx.font = `700 16px 'Jost', 'Zen Kaku Gothic New', sans-serif`;
        drawArcText(octx, topText || 'W League', cx, cy, 70, false);
        octx.font = `700 14.5px 'Jost', 'Zen Kaku Gothic New', sans-serif`;
        drawArcText(octx, bottomText || '', cx, cy, 71, true);

        // 中央: 日付
        octx.font = `700 18px 'Jost', 'Zen Kaku Gothic New', sans-serif`;
        octx.textAlign = 'center';
        octx.textBaseline = 'middle';
        octx.fillText(centerText || '', cx, cy + 1);

        // 右側へ控えめに伸びる3本の波線（キャンセルマーク）
        octx.save();
        octx.globalAlpha = 0.72;
        octx.lineWidth = 2.0;
        octx.lineCap = 'round';
        [-16, 0, 16].forEach(dy => {
            octx.beginPath();
            const sx = cx + 98;
            const sy = cy + dy;
            octx.moveTo(sx, sy);
            octx.bezierCurveTo(sx + 18, sy - 6, sx + 34, sy + 6, sx + 52, sy);
            octx.bezierCurveTo(sx + 68, sy - 5, sx + 82, sy + 5, sx + 96, sy);
            octx.stroke();
        });
        octx.restore();

        // 決定論的疑似乱数による「かすれ」マスク（destination-out）
        let seed = 0;
        for (let i = 0; i < key.length; i++) {
            seed = (seed * 31 + key.charCodeAt(i)) >>> 0;
        }
        const rand = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        };

        octx.save();
        octx.globalCompositeOperation = 'destination-out';
        octx.fillStyle = '#000000';
        for (let i = 0; i < 620; i++) {
            const rx = rand() * w;
            const ry = rand() * h;
            const rr = 0.7 + rand() * 2.1;
            octx.beginPath();
            octx.arc(rx, ry, rr, 0, Math.PI * 2);
            octx.fill();
        }
        octx.lineWidth = 1.1;
        octx.strokeStyle = '#000000';
        for (let i = 0; i < 28; i++) {
            const sx = rand() * w;
            const sy = rand() * h;
            const len = 8 + rand() * 24;
            const ang = (rand() - 0.5) * 0.6;
            octx.beginPath();
            octx.moveTo(sx, sy);
            octx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
            octx.stroke();
        }
        octx.restore();

        let dataUrl = '';
        try {
            dataUrl = off.toDataURL('image/png');
        } catch (_) { /* ignore */ }

        const asset = { canvas: off, dataUrl };
        POSTMARK_CACHE.set(key, asset);
        return asset;
    }

    function getPostmarkAsset(divLabel, dateDot, isAway, isDark) {
        const cacheKey = `${divLabel}__${dateDot}__${isAway ? 'A' : 'H'}`;
        return buildPostmarkAsset('W League', divLabel, dateDot, cacheKey, isDark);
    }

    function renderSpotlightCardHtml(side, teamFull, sideData, overrideSide, tmpl, ctx, forcedPlayer, usedEndings) {
        const p = forcedPlayer || (Array.isArray(sideData?.players) ? sideData.players[0] : null);
        if (!p) return '';

        const teamNick = getTeamNick(teamFull);
        const isAway = side === 'away';
        const isRank1 = !forcedPlayer || (sideData.players && sideData.players[0] === p) || Boolean(overrideSide && overrideSide.player_id);
        const usedEndingsSnapshot = usedEndings ? new Set(usedEndings) : new Set();
        const headline = resolveSpotlightComment(p, tmpl, ctx, usedEndings, overrideSide, isRank1, side);
        const note = (isRank1 && overrideSide && typeof overrideSide.note === 'string' && overrideSide.note.trim())
            ? overrideSide.note.trim()
            : '';

        const postmark = getPostmarkAsset(ctx.divLabel, ctx.dateDot, isAway, false);

        const cardId = `sp-card-${++CARD_STATE_SEQ}`;
        CARD_STATES.set(cardId, {
            side,
            isAway,
            teamFull,
            teamNick,
            sideData,
            p,
            tmpl,
            headline,
            note,
            overrideSide,
            isRank1,
            usedEndingsSnapshot,
            ctx
        });

        const isDarkTheme = document.documentElement.getAttribute('data-theme') === 'dark' || document.body.classList.contains('dark-mode');
        const tc = resolveTeamThemeColors(teamFull, isDarkTheme);
        const cardBgHex = isDarkTheme ? '#161B22' : '#FFFFFF';
        const rawTeamHex = resolveRawTeamColor(teamFull).main;
        const emColor = resolveAccessibleAccentColor(rawTeamHex, cardBgHex, 4.5);

        return `
            <article class="sp-card${isAway ? ' is-away' : ''}" data-sp-card-id="${cardId}" style="${buildTeamColorStyleAttr(tc)}">
                <div class="sp-card-deco-layer" aria-hidden="true">
                    ${postmark.dataUrl ? `<img class="sp-card-postmark" src="${postmark.dataUrl}" alt="" />` : ''}
                </div>
                <div class="sp-card-top">
                    <div class="sp-player-meta">
                        <div class="sp-team-chip">
                            <span class="sp-side-tag">${isAway ? 'AWAY' : 'HOME'}</span>
                            <span>${esc(teamNick)}</span>
                        </div>
                        <button type="button" class="sp-player-btn" data-sp-player="${esc(p.name)}" aria-label="${esc(p.name)} の選手詳細を見る">
                            ${renderCircularUniformSvg(teamFull, p.no, 34)}
                            <span class="sp-player-name">${esc(p.name)}</span>
                            <span class="sp-player-chevron" aria-hidden="true">›</span>
                        </button>
                    </div>
                    <div class="sp-wia-badge" title="独自総合評価指標 WIA+">
                        <span class="sp-wia-val">${Number(p.wia || 0).toFixed(1)}</span>
                        <span class="sp-wia-lbl">WIA+</span>
                    </div>
                </div>
                <p class="sp-headline">${renderHeadlineHtml(headline, emColor)}</p>
                <div class="sp-kpi-row">
                    ${renderKpisHtml(p, sideData, tmpl)}
                </div>
                <div class="sp-viz">
                    ${renderVizHtml(p, tmpl, sideData, { accentColor: emColor, isDark: isDarkTheme })}
                </div>
                ${p.context_note ? `<p class="sp-context-note">${esc(p.context_note)}</p>` : ''}
                ${p.footnote ? `<p class="sp-footnote">${esc(p.footnote)}</p>` : ''}
                ${note ? `<p class="sp-override-note">${esc(note)}</p>` : ''}
                <footer class="sp-card-footer">
                    <button type="button" class="sp-save-img-btn" data-sp-save-id="${cardId}" aria-label="${esc(p.name)} の注目選手カードを画像として保存">
                        <svg class="sp-save-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                            <polyline points="7 10 12 15 17 10"/>
                            <line x1="12" y1="15" x2="12" y2="3"/>
                        </svg>
                        <span class="sp-save-label">画像として保存</span>
                    </button>
                </footer>
            </article>
        `;
    }

    // =========================================================================
    // 純Canvas 注目選手カードPNG書き出し（縦型 4:5 / 540×675px・2x〜3x高解像度）
    // =========================================================================
    const FONT_JP = "'Zen Kaku Gothic New', 'Hiragino Sans', sans-serif";
    const FONT_UI = "'Jost', 'Zen Kaku Gothic New', 'Helvetica Neue', sans-serif";
    const FONT_DISP = "'Jost', 'Zen Kaku Gothic New', 'Helvetica Neue', sans-serif";
    const FONT_NUM = "'Jost', 'Zen Kaku Gothic New', 'Helvetica Neue', sans-serif";
    const FONT_KPI_HERO = "'Barlow Semi Condensed', 'Jost', 'Zen Kaku Gothic New', sans-serif";
    const FONT_SERIF = "'Cormorant Garamond', Georgia, serif";

    async function waitForSpotlightFonts() {
        if (!document.fonts) return;
        const loaders = [
            document.fonts.ready,
            document.fonts.load('500 16px Jost'),
            document.fonts.load('700 26px Jost'),
            document.fonts.load('600 32px "Barlow Semi Condensed"'),
            document.fonts.load('700 42px "Barlow Semi Condensed"'),
            document.fonts.load('500 16px "Zen Kaku Gothic New"'),
            document.fonts.load('700 24px "Zen Kaku Gothic New"')
        ];
        const timeout = new Promise((resolve) => setTimeout(resolve, 1500));
        try {
            await Promise.race([Promise.allSettled(loaders), timeout]);
        } catch (_) { /* ignore */ }
    }

    function isDarkThemeActive() {
        return document.documentElement.getAttribute('data-theme') === 'dark';
    }

    const PALETTE_LIGHT = {
        frameBg: '#FAF9F6',
        cardBg: '#FFFFFF',
        cardSubtle: '#F8F7F4',
        cardAccentSubtle: '#FBF9F5',
        border: 'rgba(72, 66, 56, 0.16)',
        hairlineTop: 'rgba(72, 66, 56, 0.18)',
        hairlineBottom: 'rgba(255, 255, 255, 0.72)',
        ink: '#182936',
        inkEyebrow: '#263844',
        inkSub: 'rgba(24, 41, 54, 0.78)',
        inkMuted: '#3E4756',
        homeTop: '#182936',
        awayTop: '#8C343A',
        kpiPrimary: '#182936',
        kpiAccent: '#8C343A',
        terra: '#8C343A',
        slate: '#182936',
        green: '#2E5E4E',
        miss: '#D6D3CB',
        barTrack: '#ECEAE3',
        wiaBg: '#FBF9F5',
        wiaInk: '#182936',
        gold: '#2E5E4E',
        headingVbar: 'rgba(24, 41, 54, 0.35)',
        dotGrid: null,
        shadow: 'transparent'
    };

    const PALETTE_DARK = {
        frameBg: '#0D1117',
        cardBg: '#161B22',
        cardSubtle: '#1E242C',
        cardAccentSubtle: '#1E242C',
        border: '#30363D',
        hairlineTop: '#30363D',
        hairlineBottom: 'transparent',
        ink: '#E6EDF3',
        inkEyebrow: '#A5B1BF',
        inkSub: '#B1BAC4',
        inkMuted: '#9198A1',
        homeTop: '#3B82F6',
        awayTop: '#FBBF24',
        kpiPrimary: '#FBBF24',
        kpiAccent: '#FBBF24',
        terra: '#FB7185',
        slate: '#64748B',
        green: '#4ADEAA',
        miss: '#30363D',
        barTrack: '#262C36',
        wiaBg: '#1E293B',
        wiaInk: '#93C5FD',
        gold: '#FBBF24',
        headingVbar: 'rgba(230, 237, 243, 0.35)',
        dotGrid: null,
        shadow: 'transparent',
        pill2pBg: '#93C5FD',
        pill2pInk: '#0D1117',
        pill3pBg: '#FDA4AF',
        pill3pInk: '#0D1117',
        pillFtBg: '#FCD34D',
        pillFtInk: '#0D1117'
    };

    function drawDebossHairline(ctx, x1, y, x2, PAL) {
        ctx.save();
        ctx.setLineDash([]);
        ctx.lineWidth = 1;
        ctx.strokeStyle = PAL.hairlineTop || PAL.border;
        ctx.beginPath();
        ctx.moveTo(x1, y + 0.5);
        ctx.lineTo(x2, y + 0.5);
        ctx.stroke();
        if (PAL.hairlineBottom && PAL.hairlineBottom !== 'transparent') {
            ctx.strokeStyle = PAL.hairlineBottom;
            ctx.beginPath();
            ctx.moveTo(x1, y + 1.5);
            ctx.lineTo(x2, y + 1.5);
            ctx.stroke();
        }
        ctx.restore();
    }

    function getCanvasPalette(isDark) {
        return isDark ? PALETTE_DARK : PALETTE_LIGHT;
    }

    function drawFooterBrandCanvas(c, cardX, cardY, cardW, cardH, bottomBarH, logoImg, PAL, isDark) {
        const footerMidY = cardY + cardH + bottomBarH / 2;
        const labelText = 'ダブリュー・プラス';
        c.font = `600 9px ${FONT_UI}`;
        c.fillStyle = PAL.inkMuted;
        c.textAlign = 'right';
        c.textBaseline = 'bottom';
        const labelW = c.measureText(labelText).width;
        const labelX = cardX + cardW - 2;
        c.fillText(labelText, labelX, footerMidY + 11);

        const logoAreaRight = labelX - labelW - 6;
        if (logoImg && logoImg.naturalWidth && logoImg.naturalHeight) {
            const logoH = 22;
            const natW = logoImg.naturalWidth;
            const natH = logoImg.naturalHeight;
            if (isDark && natW >= 225 && natH >= 197) {
                const sx = 39;
                const sy = 55;
                const sw = 186;
                const sh = 142;
                const logoW = Math.round(logoH * (sw / sh));
                const lx = logoAreaRight - logoW;
                const ly = footerMidY - logoH / 2;
                c.drawImage(logoImg, sx, sy, sw, sh, lx, ly, logoW, logoH);
            } else {
                const logoW = Math.round(logoH * (natW / natH));
                const lx = logoAreaRight - logoW;
                const ly = footerMidY - logoH / 2;
                c.drawImage(logoImg, lx, ly, logoW, logoH);
            }
        } else {
            const badgeW2 = 28;
            const badgeH2 = 18;
            const bx = logoAreaRight - badgeW2;
            const by = footerMidY - badgeH2 / 2;
            fillRoundRect(c, bx, by, badgeW2, badgeH2, 0, PAL.homeTop);
            c.font = `700 10.5px ${FONT_UI}`;
            c.fillStyle = '#FFFFFF';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText('W+', bx + badgeW2 / 2, footerMidY + 0.5);
        }
    }

    function loadBrandLogoImage(isDark) {
        return new Promise((resolve) => {
            const img = new Image();
            let settled = false;
            const timer = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    resolve(null);
                }
            }, 2000);
            img.onload = () => {
                if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    resolve(img);
                }
            };
            img.onerror = () => {
                if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    resolve(null);
                }
            };
            img.src = isDark ? WPLUS_LOGO_DARK_SRC : WPLUS_LOGO_LIGHT_SRC;
        });
    }

    function loadPaperTextureImage() {
        if (PAPER_TEXTURE_IMG && PAPER_TEXTURE_IMG.naturalWidth > 0 && PAPER_TEXTURE_IMG.naturalHeight > 0) {
            return Promise.resolve(PAPER_TEXTURE_IMG);
        }
        if (PAPER_TEXTURE_PROMISE) return PAPER_TEXTURE_PROMISE;
        if (typeof Image !== 'function') return Promise.resolve(null);

        PAPER_TEXTURE_PROMISE = new Promise((resolve) => {
            const img = new Image();
            let settled = false;
            const timer = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    PAPER_TEXTURE_PROMISE = null;
                    resolve(null);
                }
            }, 2500);
            img.onload = () => {
                if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                        PAPER_TEXTURE_IMG = img;
                        resolve(img);
                    } else {
                        PAPER_TEXTURE_PROMISE = null;
                        resolve(null);
                    }
                }
            };
            img.onerror = () => {
                if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    PAPER_TEXTURE_PROMISE = null;
                    resolve(null);
                }
            };
            img.src = PAPER_TEXTURE_LIGHT_SRC;
        });
        return PAPER_TEXTURE_PROMISE;
    }

    function drawPaperTextureOverlay(ctx, paperImg, x, y, w, h, alpha) {
        if (!paperImg || !paperImg.naturalWidth || !paperImg.naturalHeight) return;
        ctx.save();
        try {
            const pattern = ctx.createPattern(paperImg, 'repeat');
            if (pattern) {
                ctx.globalAlpha = typeof alpha === 'number' ? alpha : PAPER_TEXTURE_ALPHA_CARD;
                ctx.fillStyle = pattern;
                ctx.fillRect(x, y, w, h);
            }
        } catch (_) {
            // 読み込み・パターン生成失敗時は単色背景へフォールバック
        } finally {
            ctx.restore();
        }
    }

    function pathRoundRect(ctx, x, y, w, h, r) {
        const radius = Math.max(0, Math.min(r, w / 2, h / 2));
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.lineTo(x + w - radius, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
        ctx.lineTo(x + w, y + h - radius);
        ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
        ctx.lineTo(x + radius, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
        ctx.lineTo(x, y + radius);
        ctx.quadraticCurveTo(x, y, x + radius, y);
        ctx.closePath();
    }

    function fillRoundRect(ctx, x, y, w, h, r, fillStyle) {
        pathRoundRect(ctx, x, y, w, h, r);
        ctx.fillStyle = fillStyle;
        ctx.fill();
    }

    function strokeRoundRect(ctx, x, y, w, h, r, strokeStyle, lineWidth) {
        pathRoundRect(ctx, x, y, w, h, r);
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = lineWidth || 1;
        ctx.stroke();
    }

    function truncateText(ctx, text, maxWidth) {
        const str = String(text || '');
        if (ctx.measureText(str).width <= maxWidth) return str;
        const ellipsis = '…';
        let lo = 0;
        let hi = str.length;
        while (lo < hi) {
            const mid = Math.ceil((lo + hi) / 2);
            if (ctx.measureText(str.slice(0, mid) + ellipsis).width <= maxWidth) {
                lo = mid;
            } else {
                hi = mid - 1;
            }
        }
        return str.slice(0, lo) + ellipsis;
    }

    function wrapTextLines(ctx, text, maxWidth, maxLines) {
        const raw = String(text || '').trim();
        if (!raw) return [];
        const kinsokuHead = /^[、。，．・：；？！）」』】〉》〕］｝]/;
        const lines = [];
        let current = '';
        for (let i = 0; i < raw.length; i++) {
            const ch = raw[i];
            const test = current + ch;
            if (ctx.measureText(test).width > maxWidth && current.length > 0) {
                if (kinsokuHead.test(ch) && current.length > 1) {
                    lines.push(current.slice(0, -1));
                    current = current.slice(-1) + ch;
                } else {
                    lines.push(current);
                    current = ch;
                }
                if (maxLines && lines.length >= maxLines) {
                    const rest = current + raw.slice(i + 1);
                    lines[maxLines - 1] = truncateText(ctx, lines[maxLines - 1] + rest, maxWidth);
                    return lines;
                }
            } else {
                current = test;
            }
        }
        if (current) lines.push(current);
        return lines;
    }

    function charsToRichSegments(chars) {
        const segs = [];
        for (let i = 0; i < chars.length; i++) {
            const item = chars[i];
            if (segs.length && segs[segs.length - 1].em === item.em) {
                segs[segs.length - 1].text += item.ch;
            } else {
                segs.push({ text: item.ch, em: item.em });
            }
        }
        return segs;
    }

    function measureRichCharsWidth(ctx, chars, baseFont, emFont) {
        const segs = charsToRichSegments(chars);
        let w = 0;
        for (let i = 0; i < segs.length; i++) {
            ctx.font = segs[i].em ? emFont : baseFont;
            w += ctx.measureText(segs[i].text).width;
        }
        return w;
    }

    function wrapRichTextLines(ctx, tokens, maxWidth, maxLines, baseFont, emFont) {
        const charItems = [];
        (Array.isArray(tokens) ? tokens : []).forEach(tk => {
            if (!tk || !tk.text) return;
            const arr = Array.from(String(tk.text));
            for (let i = 0; i < arr.length; i++) {
                charItems.push({ ch: arr[i], em: Boolean(tk.em) });
            }
        });
        if (!charItems.length) return { lines: [], hasOverflow: false };

        const kinsokuHead = /^[、。，．・：；？！）」』】〉》〕］｝%％]/;
        const lines = [];
        let cur = [];

        for (let i = 0; i < charItems.length; i++) {
            const item = charItems[i];
            const testChars = cur.concat([item]);
            if (measureRichCharsWidth(ctx, testChars, baseFont, emFont) > maxWidth && cur.length > 0) {
                if (kinsokuHead.test(item.ch) && cur.length > 1) {
                    const moved = cur.pop();
                    lines.push(cur);
                    cur = [moved, item];
                } else {
                    lines.push(cur);
                    cur = [item];
                }
                if (maxLines && lines.length >= maxLines) {
                    const rest = cur.concat(charItems.slice(i + 1));
                    let lastLine = lines[maxLines - 1].concat(rest);
                    const ellipsis = { ch: '…', em: false };
                    while (lastLine.length > 0 && measureRichCharsWidth(ctx, lastLine.concat([ellipsis]), baseFont, emFont) > maxWidth) {
                        lastLine.pop();
                    }
                    lastLine.push(ellipsis);
                    lines[maxLines - 1] = lastLine;
                    return {
                        lines: lines.map(charsToRichSegments),
                        hasOverflow: true
                    };
                }
            } else {
                cur = testChars;
            }
        }
        if (cur.length) lines.push(cur);
        return {
            lines: lines.map(charsToRichSegments),
            hasOverflow: false
        };
    }

    function drawRichTextLines(ctx, lines, startX, firstBaselineY, lineHeight, baseFont, emFont, baseColor, emColor, align, maxWidth) {
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        (lines || []).forEach((segs, idx) => {
            let totalW = 0;
            for (let s = 0; s < segs.length; s++) {
                ctx.font = segs[s].em ? emFont : baseFont;
                totalW += ctx.measureText(segs[s].text).width;
            }
            let x = startX;
            if (align === 'center' && maxWidth) {
                x = startX + Math.max(0, (maxWidth - totalW) / 2);
            }
            const y = firstBaselineY + idx * lineHeight;
            for (let s = 0; s < segs.length; s++) {
                const seg = segs[s];
                ctx.font = seg.em ? emFont : baseFont;
                ctx.fillStyle = seg.em ? emColor : baseColor;
                ctx.fillText(seg.text, x, y);
                x += ctx.measureText(seg.text).width;
            }
        });
    }

    function buildCanvasKpis(p, sideData, tmpl) {
        return buildStructuredKpis(p, sideData, tmpl).map(item => ({
            label: item.label,
            val: item.parts.map(pt => pt.text).join(''),
            accent: item.accent
        }));
    }

    function drawTankUniformCanvas(c, x, y, w, h, teamFull, no, isDark) {
        const col = getUniformColors(teamFull);
        const num = String(no == null ? '' : no).trim();
        const isWhiteText = col.text.toUpperCase() === '#FFFFFF';
        const pipeColor = col.pipe || (isWhiteText ? '#000000' : '#FFFFFF');
        const needsOuterRing = isDark || (col.sub.toUpperCase() === '#FFFFFF' || col.sub.toUpperCase() === col.main.toUpperCase());

        // viewBox (12..52 x 6..60 -> 40x54) を (x, y, w, h) へマッピング
        const sx = w / 40;
        const sy = h / 54;
        const sAvg = (sx + sy) / 2;

        c.save();
        c.translate(x - 12 * sx, y - 6 * sy);
        c.scale(sx, sy);

        const traceTankPath = () => {
            c.beginPath();
            c.moveTo(18, 8);
            c.lineTo(24, 8);
            c.bezierCurveTo(25, 14, 39, 14, 40, 8);
            c.lineTo(46, 8);
            c.lineTo(50, 22);
            c.bezierCurveTo(44, 24, 44, 30, 50, 32);
            c.lineTo(50, 55);
            c.quadraticCurveTo(50, 58, 46, 58);
            c.lineTo(18, 58);
            c.quadraticCurveTo(14, 58, 14, 55);
            c.lineTo(14, 32);
            c.bezierCurveTo(20, 30, 20, 24, 14, 22);
            c.closePath();
        };

        if (needsOuterRing) {
            traceTankPath();
            c.strokeStyle = isDark ? 'rgba(230, 237, 243, 0.45)' : 'rgba(15, 23, 42, 0.24)';
            c.lineWidth = isDark ? 3.2 : 4.2;
            c.lineJoin = 'round';
            c.stroke();
        }

        traceTankPath();
        c.fillStyle = col.main;
        c.fill();
        c.strokeStyle = col.sub;
        c.lineWidth = 2.8;
        c.lineJoin = 'round';
        c.stroke();

        // サイドライン
        c.beginPath();
        c.moveTo(17, 31);
        c.lineTo(17, 56.5);
        c.moveTo(47, 31);
        c.lineTo(47, 56.5);
        c.strokeStyle = col.sub;
        c.lineWidth = 2.0;
        c.stroke();

        // 襟ぐりアクセント
        c.beginPath();
        c.moveTo(23.5, 8.5);
        c.bezierCurveTo(25, 15, 39, 15, 40.5, 8.5);
        c.strokeStyle = col.sub;
        c.lineWidth = 3.0;
        c.lineCap = 'round';
        c.stroke();

        // 背番号
        if (num) {
            const fs = num.length >= 2 ? 19.5 : 22.5;
            c.font = `700 ${fs}px ${FONT_NUM}`;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.lineJoin = 'round';
            if (pipeColor !== 'none') {
                c.strokeStyle = pipeColor;
                c.lineWidth = 2.4 / Math.max(0.5, sAvg * 0.6);
                c.strokeText(num, 32, 36.5);
            }
            c.fillStyle = col.text;
            c.fillText(num, 32, 36.5);
        }

        c.restore();
    }

    function drawCircularUniformCanvas(c, cx, cy, r, teamFull, no) {
        const col = getUniformColors(teamFull);
        const s = r / 32; // viewBox 64x64 基準スケーリング
        const num = String(no == null ? '' : no).trim();
        const isWhiteText = col.text.toUpperCase() === '#FFFFFF';
        const pipeColor = col.pipe || (isWhiteText ? '#000000' : '#FFFFFF');

        c.save();
        c.translate(cx - 32 * s, cy - 32 * s);
        c.scale(s, s);

        if (col.sub.toUpperCase() === '#FFFFFF' || col.sub.toUpperCase() === col.main.toUpperCase()) {
            c.beginPath();
            c.arc(32, 32, 31, 0, Math.PI * 2);
            c.strokeStyle = 'rgba(15, 23, 42, 0.25)';
            c.lineWidth = 1.5;
            c.stroke();
        }

        // メイン円
        c.beginPath();
        c.arc(32, 32, 29.5, 0, Math.PI * 2);
        c.fillStyle = col.main;
        c.fill();
        c.strokeStyle = col.sub;
        c.lineWidth = 4;
        c.stroke();

        // 襟Vライン
        c.beginPath();
        c.moveTo(20, 6.5);
        c.lineTo(32, 17);
        c.lineTo(44, 6.5);
        c.strokeStyle = col.sub;
        c.lineWidth = 4;
        c.lineJoin = 'round';
        c.stroke();

        // 両袖サイドライン
        c.save();
        c.globalAlpha = 0.78;
        c.lineCap = 'round';
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(9, 20);
        c.lineTo(9, 44);
        c.moveTo(55, 20);
        c.lineTo(55, 44);
        c.stroke();
        c.restore();

        // 背番号
        if (num) {
            const fs = num.length >= 2 ? 26 : 30;
            c.font = `900 ${fs}px ${FONT_NUM}`;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.lineJoin = 'round';
            if (pipeColor !== 'none') {
                c.strokeStyle = pipeColor;
                c.lineWidth = 3.2;
                c.strokeText(num, 32, 34);
            }
            c.fillStyle = col.text;
            c.fillText(num, 32, 34);
        }

        c.restore();
    }

    function layoutShotSeqRows(shots, maxStreak, streakRange, innerW, dotSize) {
        const byQ = new Map();
        const hasMajorStreak = Array.isArray(streakRange) && (maxStreak || 0) >= 4;
        shots.forEach((s, idx) => {
            const q = s.q || 1;
            if (!byQ.has(q)) byQ.set(q, []);
            const inStreak = hasMajorStreak && idx >= streakRange[0] && idx <= streakRange[1];
            byQ.get(q).push({ ...s, inStreak });
        });
        const qKeys = Array.from(byQ.keys()).sort((a, b) => a - b);
        const ds = dotSize || 23;
        const dotGap = 6;
        const groupGap = 16;
        const rows = [];
        let curRow = [];
        let curX = 0;

        qKeys.forEach(q => {
            const list = byQ.get(q);
            const lbl = q <= 4 ? `${q}Q` : `OT${q - 4}`;
            const dotsW = list.length * ds + Math.max(0, list.length - 1) * dotGap;
            const groupW = Math.max(26, dotsW);
            if (curRow.length > 0 && curX + groupW > innerW) {
                rows.push(curRow);
                curRow = [];
                curX = 0;
            }
            curRow.push({ q, lbl, list, width: groupW });
            curX += groupW + groupGap;
        });
        if (curRow.length) rows.push(curRow);
        return { rows, hasMajorStreak, dotSize: ds, dotGap, groupGap };
    }

    function estimateSpotlightLayout(c, state, innerW, availH, noteH) {
        const { p, tmpl, headline } = state;
        const trials = [
            { fScale: 1.08, gScale: 1.22 },
            { fScale: 1.08, gScale: 1.02 },
            { fScale: 1.04, gScale: 0.88 },
            { fScale: 0.96, gScale: 0.78 },
            { fScale: 0.88, gScale: 0.70 }
        ];

        const effectiveAvail = availH - (noteH > 0 ? noteH + 10 : 0);

        for (let ti = 0; ti < trials.length; ti++) {
            const { fScale, gScale } = trials[ti];
            const heroH = Math.round(92 * (0.94 + (fScale - 1) * 0.4));
            const gapHero = Math.round(14 * gScale);

            let hlFs = +(17 * fScale).toFixed(1);
            const hlTokens = tokenizeEmphasis(headline);
            let hlBaseFont = `500 ${hlFs}px ${FONT_JP}`;
            let hlEmFont = `700 ${+(hlFs + 1).toFixed(1)}px ${FONT_JP}`;
            let richWrap = wrapRichTextLines(c, hlTokens, innerW, 2, hlBaseFont, hlEmFont);
            if (richWrap.hasOverflow) {
                let shrunkFs = hlFs;
                while (richWrap.hasOverflow && shrunkFs > 14.5) {
                    shrunkFs = +(Math.max(14.5, shrunkFs - 0.5)).toFixed(1);
                    const bFont = `500 ${shrunkFs}px ${FONT_JP}`;
                    const eFont = `700 ${+(shrunkFs + 1).toFixed(1)}px ${FONT_JP}`;
                    const candWrap = wrapRichTextLines(c, hlTokens, innerW, 2, bFont, eFont);
                    richWrap = candWrap;
                    hlFs = shrunkFs;
                    hlBaseFont = bFont;
                    hlEmFont = eFont;
                    if (!candWrap.hasOverflow) break;
                }
            }
            const hlLh = Math.round(24 * (hlFs / 17));
            const hlLines = richWrap.lines;
            const hlH = hlLines.length * hlLh;
            const gapHl = Math.round(16 * gScale);

            const kpiH = Math.round(76 * (0.96 + (fScale - 1) * 0.5));
            const gapKpi = Math.round(20 * gScale);

            let vizH = 0;
            if (tmpl === 'shot_seq') {
                const shots = Array.isArray(p.shots) ? p.shots : [];
                const byQ = new Map();
                shots.forEach(s => {
                    const q = s.q || 1;
                    if (!byQ.has(q)) byQ.set(q, 0);
                    byQ.set(q, byQ.get(q) + 1);
                });
                const qKeys = Array.from(byQ.keys());
                const dotSize = Math.round(20.5 * fScale);
                const dotGap = 5;
                const dotsMaxW = innerW - 38 - 44;
                const maxPerRow = Math.max(1, Math.floor((dotsMaxW + dotGap) / (dotSize + dotGap)));
                let qBlockH = 0;
                if (!qKeys.length) {
                    qBlockH = 32;
                } else {
                    qKeys.forEach(q => {
                        const cnt = byQ.get(q);
                        const rows = Math.ceil(cnt / maxPerRow);
                        qBlockH += rows * (dotSize + 4) + Math.round(5 * gScale);
                    });
                    if (Array.isArray(p.streak_range) && (p.max_streak || 0) >= 4) {
                        qBlockH += Math.round(20 * gScale);
                    }
                    qBlockH += Math.round(22 * gScale);
                }
                const splits = buildShootingSplits(p);
                const splitH = splits.length ? (Math.round(18 * gScale) + splits.length * Math.round(24 * fScale)) : 0;
                vizH = qBlockH + splitH;
            } else if (tmpl === 'assist_hotline') {
                if ((p.ast || 0) === 0) {
                    vizH = 44;
                } else {
                    const list = Array.isArray(p.assists_to) ? p.assists_to : [];
                    const rowCnt = Math.min(list.length, 4);
                    const listH = rowCnt > 0 ? (rowCnt * Math.round(33 * fScale) + Math.round(28 * gScale)) : 36;
                    const donutH = Math.round(6 * gScale) + Math.round(68 * fScale);
                    vizH = listH + donutH;
                }
            } else if (tmpl === 'half_split') {
                vizH = Math.round(126 * fScale) + Math.round(16 * gScale) + Math.round(68 * fScale) + Math.round(22 * gScale);
            } else {
                vizH = Math.round(148 * fScale) + Math.round(14 * gScale) + Math.round(58 * fScale);
            }

            const total = heroH + gapHero + hlH + gapHl + kpiH + gapKpi + vizH;
            if (total <= effectiveAvail || ti === trials.length - 1) {
                const extraSpace = Math.max(0, effectiveAvail - total);
                const addHero = Math.min(20, Math.round(extraSpace * 0.16));
                const addHl = Math.min(22, Math.round(extraSpace * 0.18));
                const addKpi = Math.min(24, Math.round(extraSpace * 0.20));
                const addViz = Math.max(0, extraSpace - addHero - addHl - addKpi);
                return {
                    fScale,
                    gScale,
                    heroH,
                    gapHero: gapHero + addHero,
                    hlFs,
                    hlBaseFont,
                    hlEmFont,
                    hlLh,
                    hlLines,
                    gapHl: gapHl + addHl,
                    kpiH,
                    gapKpi: gapKpi + addKpi,
                    addViz
                };
            }
        }
        return { ...trials[0], addViz: 0 };
    }

    async function renderSpotlightCardCanvas(state) {
        await waitForSpotlightFonts();
        const isDark = isDarkThemeActive();
        const [logoImg, paperImg] = await Promise.all([
            loadBrandLogoImage(isDark),
            isDark ? Promise.resolve(null) : loadPaperTextureImage()
        ]);
        const PALETTE = getCanvasPalette(isDark);

        // 縦型 4:5 (論理 540×675px、2xで 1080×1350px)
        const logicalW = 540;
        const logicalH = 675;
        const outerPadX = 24;
        const topBarH = 38;
        const bottomBarH = 38;
        const cardX = outerPadX;
        const cardY = topBarH;
        const cardW = logicalW - outerPadX * 2; // 492
        const cardH = logicalH - topBarH - bottomBarH; // 599
        const cardPadX = 24;
        const cardPadTop = 20;
        const cardPadBottom = 46;
        const innerX = cardX + cardPadX;
        const innerW = cardW - cardPadX * 2; // 444
        const availH = cardH - cardPadTop - cardPadBottom; // 533
        const scale = Math.min(3, Math.max(2, Math.round(window.devicePixelRatio || 2)));

        const canvas = document.createElement('canvas');
        canvas.width = logicalW * scale;
        canvas.height = logicalH * scale;
        const c = canvas.getContext('2d');
        c.scale(scale, scale);

        const { p, sideData, tmpl, note, isAway, side, teamFull, teamNick, overrideSide, isRank1, usedEndingsSnapshot, ctx: gameCtx } = state;
        const headline = resolveSpotlightComment(
            p,
            tmpl,
            gameCtx,
            usedEndingsSnapshot ? new Set(usedEndingsSnapshot) : new Set(),
            overrideSide,
            isRank1 !== undefined ? isRank1 : true,
            side || (isAway ? 'away' : 'home')
        );
        const tc = resolveTeamThemeColors(teamFull, isDark);
        const topAccent = tc.topLine;

        // 補足ノート計測
        let noteLines = [];
        let noteBoxH = 0;
        if (note) {
            c.font = `500 12px ${FONT_JP}`;
            noteLines = wrapTextLines(c, note, innerW - 22, 2);
            noteBoxH = 12 + noteLines.length * 16;
        }

        const lay = estimateSpotlightLayout(c, { ...state, headline }, innerW, availH, noteBoxH);
        const { fScale, gScale, heroH, gapHero, hlFs, hlBaseFont, hlEmFont, hlLh, hlLines, gapHl, kpiH, gapKpi, addViz } = lay;

        // 1. 額縁背景（クリーム）
        c.fillStyle = PALETTE.frameBg;
        c.fillRect(0, 0, logicalW, logicalH);
        if (!isDark) {
            drawPaperTextureOverlay(c, paperImg, 0, 0, logicalW, logicalH, PAPER_TEXTURE_ALPHA_FRAME);
        }

        // 2. 上部メタ行（種別・日付 | チーム愛称 スコア 相手愛称）
        const metaText = `${gameCtx.divLabel}・${gameCtx.dateDot}  |  ${gameCtx.homeNick} ${gameCtx.homeScore} - ${gameCtx.awayScore} ${gameCtx.awayNick}`;
        c.fillStyle = PALETTE.inkMuted;
        c.textBaseline = 'middle';
        c.textAlign = 'left';
        let metaFs = 12.5;
        c.font = `700 ${metaFs}px ${FONT_JP}`;
        if (c.measureText(metaText).width > cardW) {
            metaFs = 11;
            c.font = `700 ${metaFs}px ${FONT_JP}`;
        }
        c.fillText(truncateText(c, metaText, cardW), cardX + 2, topBarH / 2 + 1);

        // 3. カード本体（エディトリアル仕様：角丸ゼロ・影なし・4辺均一1px細枠）
        c.shadowColor = 'transparent';
        c.shadowBlur = 0;
        c.shadowOffsetY = 0;
        fillRoundRect(c, cardX, cardY, cardW, cardH, 0, PALETTE.cardBg);
        if (!isDark) {
            drawPaperTextureOverlay(c, paperImg, cardX, cardY, cardW, cardH, PAPER_TEXTURE_ALPHA_CARD);
        }
        strokeRoundRect(c, cardX + 0.5, cardY + 0.5, cardW - 1, cardH - 1, 0, PALETTE.border, 1);

        // クリップ内に背景ドット方眼（無効時は非描画）
        if (PALETTE.dotGrid) {
            c.save();
            pathRoundRect(c, cardX, cardY, cardW, cardH, 0);
            c.clip();
            c.fillStyle = PALETTE.dotGrid;
            for (let gx = cardX + 14; gx < cardX + cardW; gx += 14) {
                for (let gy = cardY + 14; gy < cardY + cardH; gy += 14) {
                    c.fillRect(gx, gy, 1.2, 1.2);
                }
            }
            c.restore();
        }

        // 3.5 左下：かすれ円形ポストマーク風スタンプ（カード左下ラインに軽く跨ぎ、下段要素と重なりすぎない位置）
        const postmark = getPostmarkAsset(gameCtx.divLabel, gameCtx.dateDot, isAway, isDark);
        if (postmark && postmark.canvas) {
            c.save();
            const pmW = 144;
            const pmH = 108;
            c.translate(cardX + 38, cardY + cardH - 18);
            c.rotate((-12 * Math.PI) / 180);
            c.globalAlpha = isDark ? 0.34 : 0.21;
            c.drawImage(postmark.canvas, -pmW * 0.37, -pmH / 2, pmW, pmH);
            c.restore();
        }

        let curY = cardY + cardPadTop;

        // 4-1. 上段：フルサイズ・タンクトップ型ユニフォーム ＋ 大きめ選手名 ＋ WIA+ バッジ
        const badgeW = 80;
        const badgeH = 48;
        const badgeX = innerX + innerW - badgeW;
        const badgeY = curY;
        fillRoundRect(c, badgeX, badgeY, badgeW, badgeH, 0, PALETTE.wiaBg);
        strokeRoundRect(c, badgeX + 0.5, badgeY + 0.5, badgeW - 1, badgeH - 1, 0, PALETTE.border, 1);

        c.textAlign = 'right';
        c.textBaseline = 'alphabetic';
        c.fillStyle = PALETTE.wiaInk;
        c.font = `700 ${Math.round(21 * fScale)}px ${FONT_NUM}`;
        c.fillText(Number(p.wia || 0).toFixed(1), badgeX + badgeW - 10, badgeY + 25);
        c.font = `600 ${Math.round(9.5 * fScale)}px ${FONT_UI}`;
        c.fillText('WIA+', badgeX + badgeW - 10, badgeY + 40);

        const tankW = 66;
        const tankH = 74;
        drawTankUniformCanvas(c, innerX, curY + 2, tankW, tankH, teamFull, p.no, isDark);

        const infoX = innerX + tankW + 14;
        c.textAlign = 'left';
        c.textBaseline = 'alphabetic';
        const sideLbl = isAway ? 'AWAY' : 'HOME';
        c.font = `italic 600 ${Math.round(13.5 * fScale)}px ${FONT_SERIF}`;
        c.fillStyle = PALETTE.inkEyebrow;
        c.fillText(sideLbl, infoX, curY + 14);
        const sideW = c.measureText(sideLbl).width;
        c.font = `500 ${Math.round(13 * fScale)}px ${FONT_JP}`;
        c.fillStyle = PALETTE.inkMuted;
        c.fillText(truncateText(c, teamNick, innerX + innerW - badgeW - infoX - sideW - 16), infoX + sideW + 8, curY + 14);

        const nameMaxW = innerX + innerW - infoX - 6;
        const nameRightTightW = innerX + innerW - badgeW - infoX - 10;
        let nameFs = Math.round(29 * Math.min(1.06, fScale));
        c.font = `700 ${nameFs}px ${FONT_JP}`;
        if (c.measureText(p.name).width > nameRightTightW) {
            nameFs = Math.round(25 * Math.min(1.05, fScale));
            c.font = `700 ${nameFs}px ${FONT_JP}`;
            if (c.measureText(p.name).width > nameMaxW) {
                nameFs = Math.round(21 * Math.min(1.04, fScale));
                c.font = `700 ${nameFs}px ${FONT_JP}`;
            }
        }
        const nameLines = wrapTextLines(c, p.name, nameLinesFirstWidth(nameFs, nameRightTightW, nameMaxW), 2);
        c.fillStyle = PALETTE.ink;
        c.textAlign = 'left';
        c.textBaseline = 'alphabetic';
        if (nameLines.length <= 1) {
            c.fillText(nameLines[0] || p.name, infoX, curY + 54);
        } else {
            const lineH = Math.round(nameFs * 1.16);
            nameLines.forEach((ln, idx) => {
                c.fillText(ln, infoX, curY + 43 + idx * lineH);
            });
        }

        function nameLinesFirstWidth(fs, tightW) {
            c.font = `700 ${fs}px ${FONT_JP}`;
            return tightW;
        }

        curY += heroH + gapHero;

        // 4-2. キャッチコピー
        const hlEmColor = resolveAccessibleAccentColor(resolveRawTeamColor(teamFull).main, PALETTE.cardBg, 4.5);
        drawRichTextLines(
            c,
            hlLines,
            innerX,
            curY + Math.round(hlFs * 1.05),
            hlLh,
            hlBaseFont || `500 ${hlFs}px ${FONT_JP}`,
            hlEmFont || `700 ${+(hlFs + 1).toFixed(1)}px ${FONT_JP}`,
            PALETTE.ink,
            hlEmColor,
            'left',
            innerW
        );
        curY += hlLines.length * hlLh + gapHl;

        // 4-3. KPI 2点（主役数値：角丸ゼロ・4辺均一1px細枠）
        fillRoundRect(c, innerX, curY, innerW, kpiH, 0, PALETTE.cardSubtle);
        strokeRoundRect(c, innerX + 0.5, curY + 0.5, innerW - 1, kpiH - 1, 0, PALETTE.border, 1);
        const kpis = buildStructuredKpis(p, sideData, tmpl);
        const colW = (innerW - 32) / 2;
        kpis.forEach((k, idx) => {
            const kx = innerX + 16 + idx * (colW + 16);
            c.font = `500 ${Math.round(12 * fScale)}px ${FONT_JP}`;
            c.fillStyle = PALETTE.inkMuted;
            c.textAlign = 'left';
            c.textBaseline = 'alphabetic';
            c.fillText(truncateText(c, k.label, colW), kx, curY + 21);

            const valColor = k.accent ? PALETTE.kpiAccent : PALETTE.kpiPrimary;
            c.fillStyle = valColor;

            let heroFs = Math.round(42 * Math.min(1.06, fScale));
            const subFs = Math.round(14.5 * fScale);
            const measureTotal = (hFs) => itemWidth(c, k.parts, hFs, subFs);
            while (heroFs > 24 && measureTotal(heroFs) > colW) {
                heroFs -= 2;
            }
            let px = kx;
            const baseY = curY + kpiH - 12;
            k.parts.forEach(pt => {
                c.font = pt.role === 'hero'
                    ? `700 ${heroFs}px ${FONT_KPI_HERO}`
                    : `600 ${subFs}px ${FONT_UI}`;
                c.fillText(pt.text, px, baseY);
                px += c.measureText(pt.text).width + 1;
            });
        });
        curY += kpiH + gapKpi;

        function itemWidth(ctx2, parts, hFs, sFs) {
            let w = 0;
            parts.forEach(pt => {
                ctx2.font = pt.role === 'hero'
                    ? `700 ${hFs}px ${FONT_KPI_HERO}`
                    : `600 ${sFs}px ${FONT_UI}`;
                w += ctx2.measureText(pt.text).width + 1;
            });
            return w;
        }

        // 4-5. 図解エリア（4:5 縦型 2段構成）
        const drawDonutCanvas = (cx, cy, r, pct, strokeCol) => {
            const clamped = Math.max(0, Math.min(100, pct));
            c.beginPath();
            c.arc(cx, cy, r, 0, Math.PI * 2);
            c.strokeStyle = PALETTE.barTrack;
            c.lineWidth = 6;
            c.stroke();
            if (clamped > 0) {
                c.beginPath();
                c.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * clamped) / 100);
                c.strokeStyle = strokeCol;
                c.lineWidth = 6;
                c.lineCap = 'round';
                c.stroke();
            }
            c.font = `800 12px ${FONT_NUM}`;
            c.fillStyle = PALETTE.ink;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText(`${clamped}%`, cx, cy + 0.5);
        };

        if (tmpl === 'shot_seq') {
            const shots = Array.isArray(p.shots) ? p.shots : [];
            const qPts = Array.isArray(p.q_pts) ? p.q_pts : [0, 0, 0, 0];
            const visStreakLen = (p.visual && p.visual.kind === 'shot_dots' && p.visual.streak_len) ? p.visual.streak_len : (p.max_streak || 0);
            const hasMajorStreak = Array.isArray(p.streak_range) && visStreakLen >= 3;
            const streakRange = hasMajorStreak ? p.streak_range : null;
            const byQ = new Map();
            shots.forEach((s, idx) => {
                const q = s.q || 1;
                if (!byQ.has(q)) byQ.set(q, []);
                const inStreak = streakRange && idx >= streakRange[0] && idx <= streakRange[1];
                byQ.get(q).push({ ...s, inStreak });
            });
            const qKeys = Array.from(byQ.keys()).sort((a, b) => a - b).filter(q => {
                const ptsVal = qPts[q - 1] != null ? qPts[q - 1] : 0;
                const hasMade = byQ.get(q).some(s => s.m === 1);
                return ptsVal > 0 || hasMade;
            });

            if (!qKeys.length) {
                c.font = `500 13px ${FONT_JP}`;
                c.fillStyle = PALETTE.inkMuted;
                c.textAlign = 'left';
                c.textBaseline = 'alphabetic';
                c.fillText(`出場時間 ${p.min || '-'} でチームに貢献`, innerX, curY + 20);
                curY += 32;
            } else {
                const dotSize = 20;
                const dotGap = 5;
                const dotsStartX = innerX + 36;
                const dotsMaxW = innerW - 36 - 42;
                const maxDotsPerRow = Math.max(1, Math.floor((dotsMaxW + dotGap) / (dotSize + dotGap)));

                qKeys.forEach(q => {
                    const list = byQ.get(q);
                    const lbl = q <= 4 ? `${q}Q` : `OT${q - 4}`;
                    const ptsVal = qPts[q - 1] != null ? qPts[q - 1] : 0;

                    c.font = `800 12px ${FONT_NUM}`;
                    c.fillStyle = PALETTE.inkMuted;
                    c.textAlign = 'left';
                    c.textBaseline = 'middle';
                    c.fillText(lbl, innerX, curY + dotSize / 2);

                    list.forEach((s, di) => {
                        const rowIdx = Math.floor(di / maxDotsPerRow);
                        const colIdx = di % maxDotsPerRow;
                        const cx = dotsStartX + colIdx * (dotSize + dotGap) + dotSize / 2;
                        const cy = curY + rowIdx * (dotSize + 4) + dotSize / 2;
                        const r = dotSize / 2;
                        c.beginPath();
                        c.arc(cx, cy, r, 0, Math.PI * 2);
                        c.fillStyle = s.m === 1 ? (s.t === 3 ? PALETTE.terra : PALETTE.slate) : PALETTE.miss;
                        c.fill();
                        if (s.inStreak) {
                            c.beginPath();
                            c.arc(cx, cy, r + 2, 0, Math.PI * 2);
                            c.strokeStyle = PALETTE.gold;
                            c.lineWidth = 2;
                            c.stroke();
                        }
                        c.font = `800 11px ${FONT_NUM}`;
                        c.fillStyle = s.m === 1 ? '#FFFFFF' : PALETTE.inkMuted;
                        c.textAlign = 'center';
                        c.textBaseline = 'middle';
                        c.fillText(s.m === 1 ? (s.t === 3 ? '3' : '2') : '×', cx, cy + 0.5);
                    });

                    c.font = `700 12px ${FONT_NUM}`;
                    c.fillStyle = PALETTE.inkSub;
                    c.textAlign = 'right';
                    c.textBaseline = 'middle';
                    c.fillText(`${ptsVal}点`, innerX + innerW, curY + dotSize / 2);

                    const rowCount = Math.ceil(list.length / maxDotsPerRow);
                    curY += rowCount * (dotSize + 4) + 5;
                });

                if (hasMajorStreak) {
                    curY += 2;
                    c.strokeStyle = PALETTE.gold;
                    c.lineWidth = 1.8;
                    c.beginPath();
                    c.moveTo(innerX, curY + 2);
                    c.lineTo(innerX, curY + 8);
                    c.lineTo(innerX + 24, curY + 8);
                    c.lineTo(innerX + 24, curY + 2);
                    c.stroke();

                    c.font = `700 12px ${FONT_JP}`;
                    c.fillStyle = PALETTE.gold;
                    c.textAlign = 'left';
                    c.textBaseline = 'middle';
                    c.fillText(`${p.max_streak}本連続（${calcStreakPts(p)}得点）`, innerX + 32, curY + 6);
                    curY += 20;
                }

                // 凡例
                curY += 6;
                const legItems = [
                    { color: PALETTE.slate, mark: '2', text: '2P', isMiss: false },
                    { color: PALETTE.terra, mark: '3', text: '3P', isMiss: false },
                    { color: PALETTE.miss, mark: '×', text: '失敗', isMiss: true }
                ];
                let lx = innerX;
                const ly = curY + 7;
                legItems.forEach(item => {
                    c.beginPath();
                    c.arc(lx + 7, ly, 7, 0, Math.PI * 2);
                    c.fillStyle = item.color;
                    c.fill();
                    c.font = `800 9px ${FONT_NUM}`;
                    c.fillStyle = item.isMiss ? PALETTE.inkMuted : '#FFFFFF';
                    c.textAlign = 'center';
                    c.textBaseline = 'middle';
                    c.fillText(item.mark, lx + 7, ly + 0.5);

                    c.font = `600 11.5px ${FONT_JP}`;
                    c.fillStyle = PALETTE.inkMuted;
                    c.textAlign = 'left';
                    c.fillText(item.text, lx + 18, ly + 0.5);
                    lx += 18 + c.measureText(item.text).width + 14;
                });
                curY += 20;
            }

            // 下段補助：2P / 3P / FT 成功率横バー
            const splits = buildShootingSplits(p);
            if (splits.length) {
                const subAdd = Math.min(26, Math.round((addViz || 0) * 0.55));
                curY += 6 + Math.round(subAdd * 0.45);
                drawDebossHairline(c, innerX, curY, innerX + innerW, PALETTE);
                curY += 14 + Math.round(subAdd * 0.55);

                const sTrackX = innerX + 34;
                const sTrackW = innerW - 34 - 84;
                const rowStep = 24 + Math.min(6, Math.floor((addViz || 0) / 16));
                splits.forEach((sp, idx) => {
                    const sy = curY + idx * rowStep;
                    c.font = `800 11.5px ${FONT_NUM}`;
                    c.fillStyle = PALETTE.inkSub;
                    c.textAlign = 'left';
                    c.textBaseline = 'middle';
                    c.fillText(sp.lbl, innerX, sy + 8);

                    fillRoundRect(c, sTrackX, sy + 4, sTrackW, 8, 0, PALETTE.barTrack);
                    const fw = Math.max(8, Math.round((sp.pct / 100) * sTrackW));
                    const fcol = sp.cls === 'is-3p' ? PALETTE.terra : (sp.cls === 'is-ft' ? PALETTE.gold : PALETTE.slate);
                    fillRoundRect(c, sTrackX, sy + 4, fw, 8, 0, fcol);

                    c.font = `700 11.5px ${FONT_NUM}`;
                    c.fillStyle = PALETTE.inkSub;
                    c.textAlign = 'right';
                    c.fillText(`${sp.m}/${sp.a} (${sp.pct}%)`, innerX + innerW, sy + 8);
                });
            }
        } else if (tmpl === 'assist_hotline') {
            if ((p.ast || 0) === 0) {
                const msg = (p.pts || 0) > 0
                    ? `${p.pts}得点を記録、オフェンスで存在感（出場 ${p.min || '-'}）`
                    : `出場時間 ${p.min || '-'}、献身的なプレーでチームに貢献`;
                c.font = `500 13px ${FONT_JP}`;
                c.fillStyle = PALETTE.inkMuted;
                c.textAlign = 'left';
                c.textBaseline = 'alphabetic';
                c.fillText(truncateText(c, msg, innerW), innerX, curY + 22);
            } else {
            const list = Array.isArray(p.assists_to) ? p.assists_to : [];
            if (!list.length) {
                c.font = `500 13px ${FONT_JP}`;
                c.fillStyle = PALETTE.inkMuted;
                c.textAlign = 'left';
                c.textBaseline = 'alphabetic';
                c.fillText(`アシスト先明細なし（公式合計 ${p.ast}本）`, innerX, curY + 20);
                curY += 36;
            } else {
                const topRows = list.slice(0, 4);
                const maxCnt = Math.max(...topRows.map(r => r.count), 1);
                const trackW = 132;
                const numColW = 72;
                const nameColW = innerW - trackW - numColW - 20;
                const trackX = innerX + nameColW + 10;

                topRows.forEach((r, idx) => {
                    const ry = curY + idx * 34;
                    // 背番号ミニ丸バッジ
                    fillRoundRect(c, innerX, ry + 3, 22, 20, 10, topAccent);
                    c.font = `800 10.5px ${FONT_NUM}`;
                    c.fillStyle = '#FFFFFF';
                    c.textAlign = 'center';
                    c.textBaseline = 'middle';
                    c.fillText(String(r.no), innerX + 11, ry + 13);

                    c.font = `600 13px ${FONT_JP}`;
                    c.fillStyle = PALETTE.ink;
                    c.textAlign = 'left';
                    c.fillText(truncateText(c, r.name, nameColW - 28), innerX + 28, ry + 13);

                    fillRoundRect(c, trackX, ry + 8, trackW, 9, 0, PALETTE.barTrack);
                    const barW = Math.max(16, Math.round((r.count / maxCnt) * trackW));
                    const tot = Math.max((r.p3 || 0) + (r.p2 || 0) + (r.ft || 0), r.count || 1);
                    const w3 = Math.round(((r.p3 || 0) / tot) * barW);
                    const w2 = Math.round(((r.p2 || 0) / tot) * barW);
                    const wf = Math.max(0, barW - w3 - w2);

                    let sx = trackX;
                    if (w3 > 0) { c.fillStyle = PALETTE.terra; c.fillRect(sx, ry + 8, w3, 9); sx += w3; }
                    if (w2 > 0) { c.fillStyle = PALETTE.slate; c.fillRect(sx, ry + 8, w2, 9); sx += w2; }
                    if (wf > 0) { c.fillStyle = PALETTE.gold; c.fillRect(sx, ry + 8, wf, 9); }

                    c.font = `700 12.5px ${FONT_NUM}`;
                    c.fillStyle = PALETTE.inkSub;
                    c.textAlign = 'right';
                    c.fillText(`${r.count}本 (+${r.pts})`, innerX + innerW, ry + 13);
                });
                curY += topRows.length * 34 + 6;

                const moreCount = list.length - topRows.length;
                const allDiff = list.length === p.ast && p.ast >= 3;
                const leg = [
                    { color: PALETTE.terra, text: '3P' },
                    { color: PALETTE.slate, text: '2P' },
                    { color: PALETTE.gold, text: 'FT' }
                ];
                let lx = innerX;
                const ly = curY + 8;
                leg.forEach(item => {
                    fillRoundRect(c, lx, ly - 4, 9, 9, 0, item.color);
                    c.font = `600 11.5px ${FONT_JP}`;
                    c.fillStyle = PALETTE.inkMuted;
                    c.textAlign = 'left';
                    c.textBaseline = 'middle';
                    c.fillText(item.text, lx + 13, ly);
                    lx += 13 + c.measureText(item.text).width + 12;
                });
                const notes = [];
                if (allDiff) notes.push('全員別選手へアシスト');
                if (moreCount > 0) notes.push(`他${moreCount}名`);
                if ((p.ast_ft_count || 0) > 0) notes.push('※FT含む');
                if (notes.length) {
                    c.font = `600 11.5px ${FONT_JP}`;
                    c.fillStyle = PALETTE.inkMuted;
                    c.textAlign = 'left';
                    c.fillText(notes.join(' · '), lx, ly);
                }
                curY += 24;
            }

            // 下段補助：分割リングゲージ 2つ
            const donutAdd = Math.min(14, Math.round((addViz || 0) * 0.45));
            curY += 6 + Math.round(donutAdd * 0.55);
            const teamAst = Math.max((sideData && sideData.team_ast) || 0, p.ast || 0, 1);
            const teamPts = Math.max((sideData && sideData.team_pts) || 0, p.ast_pts_created || 0, 1);
            const astShare = Math.round(((p.ast || 0) / teamAst) * 100);
            const ptsShare = Math.round(((p.ast_pts_created || 0) / teamPts) * 100);
            const boxW = (innerW - 12) / 2;
            const boxH = 66 + Math.min(6, Math.round(donutAdd * 0.35));
            const donuts = [
                { pct: astShare, val: `${p.ast || 0} / ${teamAst}本`, lbl: 'チームAST占有率', col: PALETTE.kpiPrimary },
                { pct: ptsShare, val: `+${p.ast_pts_created || 0} / ${teamPts}点`, lbl: '創出得点シェア', col: PALETTE.kpiAccent }
            ];
            donuts.forEach((d, idx) => {
                const bx = innerX + idx * (boxW + 12);
                fillRoundRect(c, bx, curY, boxW, boxH, 0, PALETTE.cardSubtle);
                strokeRoundRect(c, bx + 0.5, curY + 0.5, boxW - 1, boxH - 1, 0, PALETTE.border, 1);
                drawDonutCanvas(bx + 32, curY + boxH / 2, 20, d.pct, d.col);
                c.font = `800 14px ${FONT_NUM}`;
                c.fillStyle = PALETTE.ink;
                c.textAlign = 'left';
                c.textBaseline = 'alphabetic';
                c.fillText(d.val, bx + 62, curY + 30);
                c.font = `600 11px ${FONT_JP}`;
                c.fillStyle = PALETTE.inkMuted;
                c.fillText(d.lbl, bx + 62, curY + 48);
            });
            }
        } else if (tmpl === 'half_split') {
            const qPts = Array.isArray(p.q_pts) ? p.q_pts : [0, 0, 0, 0];
            const q4 = [qPts[0] || 0, qPts[1] || 0, qPts[2] || 0, qPts[3] || 0];
            const fh = q4[0] + q4[1];
            const sh = qPts.slice(2).reduce((a, b) => a + b, 0);
            const hasOtPts = qPts.slice(4).some(v => (v || 0) > 0);
            const shLbl = hasOtPts ? '後半・延長' : '後半';
            const peakIsSecond = sh >= fh;
            const maxQ = Math.max(...q4, 1);

            // 上段：得点のあるQのみ縦棒グラフ
            const qItems = q4
                .map((val, idx) => ({ val, idx }))
                .filter(item => item.val > 0 || (fh === 0 && sh === 0 && item.idx === 0));
            const halfAdd = Math.min(34, Math.round((addViz || 0) * 0.7));
            const colSpace = innerW / Math.max(qItems.length, 1);
            const barW = Math.min(48, Math.max(34, Math.round(colSpace * 0.42)));
            const barAreaH = 78 + Math.round(halfAdd * 0.45);
            qItems.forEach(({ val, idx }, posIdx) => {
                const cx = innerX + posIdx * colSpace + colSpace / 2;
                const isPeak = peakIsSecond ? idx >= 2 : idx < 2;
                c.font = `800 12.5px ${FONT_NUM}`;
                c.fillStyle = PALETTE.ink;
                c.textAlign = 'center';
                c.textBaseline = 'alphabetic';
                c.fillText(`${val}点`, cx, curY + 12);

                const trackY = curY + 20;
                fillRoundRect(c, cx - barW / 2, trackY, barW, barAreaH, 0, PALETTE.barTrack);
                if (val > 0) {
                    const fh2 = Math.max(10, Math.round((val / maxQ) * barAreaH));
                    fillRoundRect(c, cx - barW / 2, trackY + barAreaH - fh2, barW, fh2, 0, isPeak ? PALETTE.kpiAccent : PALETTE.kpiPrimary);
                }

                c.font = `700 12px ${FONT_NUM}`;
                c.fillStyle = PALETTE.inkMuted;
                c.fillText(`${idx + 1}Q`, cx, trackY + barAreaH + 18);
            });
            curY += barAreaH + 54;

            // 区切り線（デボス 2 段ヘアライン）
            drawDebossHairline(c, innerX, curY, innerX + innerW, PALETTE);
            curY += 14 + Math.round(halfAdd * 0.4);

            // 下段：前半 vs 後半 ドット + 割合バー
            const maxH = Math.max(fh, sh, 1);
            const unit = maxH <= 14 ? 1 : Math.ceil(maxH / 14);
            const slotMax = Math.max(Math.ceil(maxH / unit), 1);
            const fhDots = unit === 1 ? fh : Math.round(fh / unit);
            const shDots = unit === 1 ? sh : Math.round(sh / unit);
            const tot = Math.max(fh + sh, 1);
            const peakPct = Math.round(((peakIsSecond ? sh : fh) / tot) * 100);

            const rows = [];
            if (fh > 0) rows.push({ lbl: '前半', dots: fhDots, val: `${fh}点`, isPeak: !peakIsSecond });
            if (sh > 0) rows.push({ lbl: shLbl, dots: shDots, val: `${sh}点`, isPeak: peakIsSecond });
            const dotSize = 12;
            const dotGap = 4;
            const dotsStartX = innerX + 48;
            rows.forEach((r, idx) => {
                const ry = curY + idx * 30;
                c.font = `700 13px ${FONT_JP}`;
                c.fillStyle = PALETTE.inkSub;
                c.textAlign = 'left';
                c.textBaseline = 'middle';
                c.fillText(r.lbl, innerX, ry + 10);

                for (let di = 0; di < slotMax; di++) {
                    const dx = dotsStartX + di * (dotSize + dotGap);
                    if (dx + dotSize > innerX + innerW - 56) break;
                    const active = di < r.dots;
                    const col = active ? (r.isPeak ? PALETTE.kpiAccent : PALETTE.kpiPrimary) : PALETTE.barTrack;
                    fillRoundRect(c, dx, ry + 4, dotSize, dotSize, 0, col);
                }

                c.font = `700 13.5px ${FONT_NUM}`;
                c.fillStyle = PALETTE.ink;
                c.textAlign = 'right';
                c.fillText(r.val, innerX + innerW, ry + 10);
            });
            curY += rows.length * 30 + 8;

            if (peakIsSecond) {
                fillRoundRect(c, innerX, curY, innerW, 8, 0, PALETTE.barTrack);
                const fillW = Math.max(8, Math.round((peakPct / 100) * innerW));
                fillRoundRect(c, innerX, curY, fillW, 8, 0, PALETTE.kpiAccent);
                curY += 20;
            }

            const halfNoteCanvas = peakIsSecond
                ? (peakPct >= 100 ? `${shLbl}に全${sh}得点を記録（1■＝${unit}点）` : `${shLbl}に個人得点の ${peakPct}% が集中（1■＝${unit}点）`)
                : `前半の得点内訳（1■＝${unit}点）`;
            c.font = `600 12px ${FONT_JP}`;
            c.fillStyle = PALETTE.inkMuted;
            c.textAlign = 'left';
            c.textBaseline = 'middle';
            c.fillText(halfNoteCanvas, innerX, curY + 2);
        } else {
            // defense_hustle：上段 正の値の縦ミニバー + 下段 正の値のスタッツタイル
            const metrics = [
                { lbl: 'OREB', val: p.oreb || 0 },
                { lbl: 'DREB', val: p.dreb || 0 },
                { lbl: 'STL', val: p.stl || 0 },
                { lbl: 'BLK', val: p.blk || 0 }
            ].filter(m => m.val > 0);
            const maxVal = metrics.length ? Math.max(...metrics.map(m => m.val), 1) : 1;
            const scaleMax = Math.max(maxVal, 4);
            const defAdd = Math.min(28, addViz || 0);
            const barAreaH = 92 + Math.round(defAdd * 0.45);

            if (metrics.length) {
                const colSpace = innerW / metrics.length;
                const barW = Math.min(54, Math.max(38, Math.round(colSpace * 0.42)));
                metrics.forEach((m, idx) => {
                    const cx = innerX + idx * colSpace + colSpace / 2;
                    c.font = `800 16px ${FONT_NUM}`;
                    c.fillStyle = PALETTE.ink;
                    c.textAlign = 'center';
                    c.textBaseline = 'alphabetic';
                    c.fillText(String(m.val), cx, curY + 14);

                    const trackY = curY + 22;
                    fillRoundRect(c, cx - barW / 2, trackY, barW, barAreaH, 0, PALETTE.barTrack);
                    const pct = Math.max(0.16, Math.min(1, m.val / scaleMax));
                    const fh2 = Math.round(barAreaH * pct);
                    const hl = m.val === maxVal;
                    fillRoundRect(c, cx - barW / 2, trackY + barAreaH - fh2, barW, fh2, 0, hl ? PALETTE.kpiAccent : PALETTE.slate);

                    c.font = `700 12px ${FONT_UI}`;
                    c.fillStyle = PALETTE.inkMuted;
                    c.fillText(m.lbl, cx, trackY + barAreaH + 20);
                });
                curY += barAreaH + 58 + Math.round(defAdd * 0.25);
            } else {
                c.font = `500 13px ${FONT_JP}`;
                c.fillStyle = PALETTE.inkMuted;
                c.textAlign = 'left';
                c.textBaseline = 'alphabetic';
                c.fillText(`出場時間 ${p.min || '-'} で献身的な守備に貢献`, innerX, curY + 24);
                curY += 48;
            }

            // 下段：正の値のスタッツタイル
            const tileAccentColor = resolveAccessibleAccentColor(resolveRawTeamColor(teamFull).main, PALETTE.cardBg, 4.5);
            const tileTint = buildAccentTintStyle(tileAccentColor, isDark);
            const tiles = [
                { key: 'min', lbl: 'MIN', val: String(p.min || '-'), rawVal: p.min, show: true },
                { key: 'pts', lbl: 'PTS', val: String(p.pts || 0), rawVal: p.pts || 0, show: (p.pts || 0) > 0 },
                { key: 'reb', lbl: 'REB', val: String(p.reb || 0), rawVal: p.reb || 0, show: (p.reb || 0) > 0 },
                { key: 'ast', lbl: 'AST', val: String(p.ast || 0), rawVal: p.ast || 0, show: (p.ast || 0) > 0 }
            ].filter(t => t.show);
            const tileGap = 10;
            const tileW = (innerW - tileGap * (tiles.length - 1)) / tiles.length;
            const tileH = 56 + Math.min(6, Math.round(defAdd * 0.15));
            tiles.forEach((t, idx) => {
                const tx = innerX + idx * (tileW + tileGap);
                const isHl = isSpotlightStatHighlighted(t.key, t.rawVal);
                if (isHl) {
                    fillRoundRect(c, tx, curY, tileW, tileH, 0, tileTint.bg);
                    strokeRoundRect(c, tx + 0.5, curY + 0.5, tileW - 1, tileH - 1, 0, tileTint.border, 1);
                } else {
                    fillRoundRect(c, tx, curY, tileW, tileH, 0, PALETTE.cardSubtle);
                    strokeRoundRect(c, tx + 0.5, curY + 0.5, tileW - 1, tileH - 1, 0, PALETTE.border, 1);
                }
                c.font = `700 10.5px ${FONT_UI}`;
                c.fillStyle = PALETTE.inkMuted;
                c.textAlign = 'center';
                c.textBaseline = 'alphabetic';
                c.fillText(t.lbl, tx + tileW / 2, curY + Math.round(tileH * 0.36));
                c.font = `800 16px ${FONT_NUM}`;
                c.fillStyle = isHl ? tileAccentColor : PALETTE.ink;
                c.fillText(t.val, tx + tileW / 2, curY + Math.round(tileH * 0.78));
            });
        }

        // 4-6. 補足ノート（ある場合のみ下端付近に配置）
        if (note) {
            c.font = `500 11.5px ${FONT_JP}`;
            const noteLines = wrapTextLines(c, note, innerW - 22, 2);
            const noteBoxH = 12 + noteLines.length * 16;
            const noteY = cardY + cardH - noteBoxH - 18;
            fillRoundRect(c, innerX, noteY, innerW, noteBoxH, 0, PALETTE.cardAccentSubtle);
            strokeRoundRect(c, innerX + 0.5, noteY + 0.5, innerW - 1, noteBoxH - 1, 0, PALETTE.border, 1);
            c.fillStyle = PALETTE.inkSub;
            c.textAlign = 'left';
            c.textBaseline = 'alphabetic';
            noteLines.forEach((line, idx) => {
                c.fillText(line, innerX + 12, noteY + 17 + idx * 16);
            });
        }

        // 5. 下部ブランド行（右寄せ：[W+ロゴ] ダブリュー・プラス）
        drawFooterBrandCanvas(c, cardX, cardY, cardW, cardH, bottomBarH, logoImg, PALETTE, isDark);

        return canvas;
    }

    function canvasToPngBlob(canvas) {
        return new Promise((resolve, reject) => {
            if (canvas.toBlob) {
                canvas.toBlob((blob) => {
                    if (blob) resolve(blob);
                    else reject(new Error('PNG生成に失敗しました'));
                }, 'image/png');
            } else {
                try {
                    const dataUrl = canvas.toDataURL('image/png');
                    const bin = atob(dataUrl.split(',')[1]);
                    const arr = new Uint8Array(bin.length);
                    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
                    resolve(new Blob([arr], { type: 'image/png' }));
                } catch (e) {
                    reject(e);
                }
            }
        });
    }

    function showExportFallbackModal(dataUrl, filename) {
        let backdrop = document.getElementById('sp-export-modal-backdrop');
        if (!backdrop) {
            backdrop = document.createElement('div');
            backdrop.id = 'sp-export-modal-backdrop';
            backdrop.className = 'sp-export-modal-backdrop';
            backdrop.hidden = true;
            backdrop.innerHTML = `
                <div class="sp-export-modal" role="dialog" aria-modal="true" aria-labelledby="sp-export-modal-title">
                    <div class="sp-export-modal-head">
                        <h4 id="sp-export-modal-title" class="sp-export-modal-title">注目選手カード画像</h4>
                        <button type="button" class="sp-export-modal-close">閉じる</button>
                    </div>
                    <p class="sp-export-modal-hint">画像を長押し（PCは右クリック）して保存してください。</p>
                    <div class="sp-export-modal-preview">
                        <img id="sp-export-modal-img" alt="W+ 注目選手カード" />
                    </div>
                </div>
            `;
            document.body.appendChild(backdrop);

            const close = () => { backdrop.hidden = true; };
            backdrop.querySelector('.sp-export-modal-close').addEventListener('click', close);
            backdrop.addEventListener('click', (e) => {
                if (e.target === backdrop) close();
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && !backdrop.hidden) close();
            });
        }
        const img = backdrop.querySelector('#sp-export-modal-img');
        img.src = dataUrl;
        img.setAttribute('data-filename', filename);
        backdrop.hidden = false;
    }

    function isMobileEnvironment() {
        return Boolean(
            (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
            /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
            window.Capacitor
        );
    }

    async function exportSpotlightCard(cardId, btnEl) {
        const state = CARD_STATES.get(cardId);
        if (!state || !btnEl || btnEl.disabled || EXPORT_IN_FLIGHT) return;

        EXPORT_IN_FLIGHT = true;
        const labelEl = btnEl.querySelector('.sp-save-label');
        const setBtnState = (text, cls) => {
            btnEl.classList.remove('is-busy', 'is-done');
            if (cls) btnEl.classList.add(cls);
            if (labelEl) labelEl.textContent = text;
        };

        btnEl.disabled = true;
        setBtnState('保存中…', 'is-busy');

        let resetDelay = 2000;
        try {
            const canvas = await renderSpotlightCardCanvas(state);
            const blob = await canvasToPngBlob(canvas);
            const safeName = String(state.p.name || 'player').replace(/[\\/:*?"<>|\s]+/g, '_');
            const filename = `wplus_${state.ctx.dateCompact}_${safeName}.png`;
            const file = typeof File === 'function'
                ? new File([blob], filename, { type: 'image/png' })
                : null;

            const canWebShareFiles = Boolean(
                file &&
                typeof navigator.canShare === 'function' &&
                typeof navigator.share === 'function' &&
                navigator.canShare({ files: [file] })
            );

            if (canWebShareFiles) {
                try {
                    // コピー二重化防止のため files のみ渡す
                    await navigator.share({ files: [file] });
                    setBtnState('共有しました', 'is-done');
                    return;
                } catch (err) {
                    if (err && err.name === 'AbortError') {
                        resetDelay = 0;
                        return;
                    }
                    showExportFallbackModal(canvas.toDataURL('image/png'), filename);
                    setBtnState('画像を表示しました', 'is-done');
                    return;
                }
            }

            if (isMobileEnvironment()) {
                showExportFallbackModal(canvas.toDataURL('image/png'), filename);
                setBtnState('画像を表示しました', 'is-done');
                return;
            }

            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            setBtnState('保存しました', 'is-done');
        } catch (err) {
            console.error('[Spotlight Export]', err);
            setBtnState('保存できませんでした', null);
        } finally {
            setTimeout(() => {
                EXPORT_IN_FLIGHT = false;
                btnEl.disabled = false;
                setBtnState('画像として保存', null);
            }, resetDelay);
        }
    }

    function applyScoreboardTeamAccents(sectionEl, ctx) {
        if (!sectionEl || !ctx) return;
        const modalRoot = sectionEl.closest('.mc-modal-body, .mc-detail-modal, #mc-detail-modal') || document;
        const isDarkTheme = document.documentElement.getAttribute('data-theme') === 'dark' || document.body.classList.contains('dark-mode');
        const homeColor = resolveTeamThemeColors(ctx.homeFull, isDarkTheme).topLine;
        const awayColor = resolveTeamThemeColors(ctx.awayFull, isDarkTheme).topLine;
        const teamNames = modalRoot.querySelectorAll('.mc-team-name');
        if (teamNames.length >= 2) {
            teamNames[0].style.setProperty('--mc-team-accent', homeColor);
            teamNames[1].style.setProperty('--mc-team-accent', awayColor);
        }
        const qRows = modalRoot.querySelectorAll('.mc-q-table tbody tr');
        if (qRows.length >= 2) {
            qRows[0].style.setProperty('--mc-team-accent', homeColor);
            qRows[1].style.setProperty('--mc-team-accent', awayColor);
        }
    }

    function collectPriorUsedEndings(ranks, targetIdx, side, overrideSide, ctx) {
        const used = new Set();
        for (let i = 0; i < targetIdx && i < ranks.length; i++) {
            const entry = ranks[i];
            if (!entry || !entry.player) continue;
            const isR1 = (i === 0) || Boolean(overrideSide && overrideSide.player_id && String(entry.player.no) === String(overrideSide.player_id).replace(/^#/, '').trim());
            resolveSpotlightComment(entry.player, entry.tmpl, ctx, used, overrideSide, isR1, side);
        }
        return used;
    }

    function renderSpotlightGridForRank(sectionEl, rank) {
        if (!sectionEl || !CURRENT_RENDER_CTX) return;
        const { ctx, gameData, ov, homeRanks, awayRanks } = CURRENT_RENDER_CTX;
        applyScoreboardTeamAccents(sectionEl, ctx);
        const idx = Math.max(0, Math.min(2, rank - 1));
        const homeEntry = homeRanks[idx] || null;
        const awayEntry = awayRanks[idx] || null;

        const homeUsed = homeEntry ? collectPriorUsedEndings(homeRanks, idx, 'home', ov.home, ctx) : null;
        const awayUsed = awayEntry ? collectPriorUsedEndings(awayRanks, idx, 'away', ov.away, ctx) : null;

        const homeCard = homeEntry
            ? renderSpotlightCardHtml('home', ctx.homeFull, gameData.home, ov.home, homeEntry.tmpl, ctx, homeEntry.player, homeUsed)
            : '';
        const awayCard = awayEntry
            ? renderSpotlightCardHtml('away', ctx.awayFull, gameData.away, ov.away, awayEntry.tmpl, ctx, awayEntry.player, awayUsed)
            : '';

        const gridEl = sectionEl.querySelector('.sp-grid');
        if (gridEl) {
            gridEl.innerHTML = `${homeCard}${awayCard}`;
        }

        sectionEl.querySelectorAll('.sp-rank-btn').forEach(btn => {
            const r = Number(btn.dataset.spRank);
            const isActive = r === rank;
            btn.classList.toggle('is-active', isActive);
            btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });
    }

    function getTeamInitials(teamFull, teamNick) {
        if (typeof window.getTeamBadgeCode === 'function') {
            return window.getTeamBadgeCode(teamFull);
        }
        const t = String(teamFull || teamNick || '');
        if (t.includes('トヨタ自動車') || t.includes('アンテロープス')) return 'ANT';
        if (t.includes('富士通') || t.includes('レッドウェーブ')) return 'RW';
        if (t.includes('デンソー') || t.includes('アイリス')) return 'IRI';
        if (t.includes('ENEOS') || t.includes('ＥＮＥＯＳ') || t.includes('サンフラワーズ')) return 'SF';
        if (t.includes('シャンソン') || t.includes('Vマジック') || t.includes('Ｖマジック')) return 'VM';
        if (t.includes('アイシン') || t.includes('ウィングス')) return 'WNG';
        if (t.includes('トヨタ紡織') || t.includes('サンシャインラビッツ')) return 'SR';
        if (t.includes('日立ハイテク') || t.includes('クーガーズ')) return 'CGR';
        if (t.includes('三菱電機') || t.includes('コアラーズ') || t.includes('コアラ－ズ')) return 'KOA';
        if (t.includes('東京羽田') || t.includes('ヴィッキーズ')) return 'VIC';
        if (t.includes('山梨') || t.includes('クィーンビーズ')) return 'QB';
        if (t.includes('アランマーレ')) return 'ARM';
        if (t.includes('新潟') || t.includes('BBラビッツ') || t.includes('ＢＢラビッツ')) return 'BBR';
        if (t.includes('広島') || t.includes('姫路') || t.includes('イーグレッツ')) return 'EGR';
        if (t.includes('SMBC') || t.includes('SOLUA')) return 'SOL';
        return t.slice(0, 2).toUpperCase() || 'W';
    }

    function renderTeamShieldHtml(teamFull, teamNick) {
        if (typeof window.getTeamLogoHtml === 'function') {
            const html = window.getTeamLogoHtml(teamFull, 'sp-hl-team-logo');
            if (html) return html;
        }
        const col = getUniformColors(teamFull);
        const init = getTeamInitials(teamFull, teamNick);
        return `<span class="sp-hl-shield-fallback" style="background:${esc(col.main)};border-color:${esc(col.sub)};color:${esc(col.text)}">${esc(init)}</span>`;
    }

    function drawTeamShieldCanvas(c, x, y, size, teamFull, teamNick, isDark) {
        const col = getUniformColors(teamFull);
        const init = getTeamInitials(teamFull, teamNick);
        const w = size;
        const h = Math.round(size * 1.12);
        c.save();
        c.beginPath();
        c.moveTo(x + w * 0.5, y);
        c.lineTo(x + w, y + h * 0.16);
        c.lineTo(x + w * 0.92, y + h * 0.62);
        c.quadraticCurveTo(x + w * 0.5, y + h * 0.98, x + w * 0.5, y + h);
        c.quadraticCurveTo(x + w * 0.5, y + h * 0.98, x + w * 0.08, y + h * 0.62);
        c.lineTo(x, y + h * 0.16);
        c.closePath();
        c.fillStyle = col.main;
        c.fill();
        c.lineWidth = 1.6;
        c.strokeStyle = isDark ? 'rgba(230, 237, 243, 0.55)' : (col.sub || '#FFFFFF');
        c.stroke();

        c.font = `800 ${Math.round(size * (init.length >= 3 ? 0.34 : 0.40))}px ${FONT_UI}`;
        c.fillStyle = col.text || '#FFFFFF';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(init, x + w * 0.5, y + h * 0.50);
        c.restore();
    }

    function parseScoreFlow(metaFlow) {
        const m = String(metaFlow || '').match(/(\d+)\s*-\s*(\d+)\s*→\s*(\d+)\s*-\s*(\d+)/);
        if (!m) return null;
        const s0 = Number(m[1]), o0 = Number(m[2]), s1 = Number(m[3]), o1 = Number(m[4]);
        return { s0, o0, s1, o1, d0: s0 - o0, d1: s1 - o1 };
    }

    function fmtSigned(n) {
        return n > 0 ? `+${n}` : String(n);
    }

    function buildNeutralHighlightHeadline(cat, item, ctx, side, usedEndings) {
        if (!item) return '';
        if (typeof item.override === 'string' && item.override.trim()) {
            return item.override.trim();
        }
        if (item.override && typeof item.override === 'object' && typeof item.override.headline === 'string' && item.override.headline.trim()) {
            return item.override.headline.trim();
        }
        if (typeof item.headline === 'string' && item.headline.trim()) {
            return item.headline.trim();
        }

        const flow = parseScoreFlow(item.meta_flow);
        const qTop = item.badge_top || '';
        const seedStr = `${(ctx && ctx.gameKey) || ''}|${side || ''}|${cat || ''}|${qTop}|${item.meta_flow || ''}|${item.main_num || ''}`;
        const seed = hashCommentSeed(seedStr);
        let candidates = [];

        if (cat === 'offense') {
            if (flow) {
                if (flow.d0 < 0 && flow.d1 > 0) {
                    const deficit = Math.abs(flow.d0);
                    candidates = [
                        { text: `${qTop}、[[${deficit}点差を覆した]]連続得点`, ending: '連続得点' },
                        { text: `${qTop}に${deficit}点差を覆した[[逆転ラン]]`, ending: 'ラン' },
                        { text: `劣勢[[${deficit}点差]]をひっくり返した${qTop}の攻勢`, ending: '攻勢' }
                    ];
                } else if (flow.d0 < 0 && flow.d1 === 0) {
                    const deficit = Math.abs(flow.d0);
                    candidates = [
                        { text: `${qTop}、${deficit}点差から[[同点へ追いつく]]連続得点`, ending: '連続得点' },
                        { text: `[[${deficit}点のビハインド]]を戻した${qTop}の反撃`, ending: '反撃' },
                        { text: `${qTop}に試合を振り出しへ戻した[[一連のスコア]]`, ending: 'スコア' }
                    ];
                } else if (flow.d0 < 0 && flow.d1 > flow.d0) {
                    const d0Abs = Math.abs(flow.d0);
                    const d1Abs = Math.abs(flow.d1);
                    if (d1Abs <= 10) {
                        candidates = [
                            { text: `${qTop}、[[${d0Abs}点差から${d1Abs}点差]]への急接近`, ending: '急接近' },
                            { text: `[[${d0Abs}点差を${d1Abs}点差]]まで詰めた${qTop}の反撃`, ending: '反撃' },
                            { text: `${qTop}に[[${d1Abs}点差へ迫った]]連続スコア`, ending: 'スコア' }
                        ];
                    } else {
                        candidates = [
                            { text: `${qTop}、[[${d0Abs}点差から${d1Abs}点差]]への点差縮小`, ending: '縮小' },
                            { text: `${qTop}に粘りを見せ[[${d1Abs}点差]]へ迫る連続得点`, ending: '連続得点' },
                            { text: `点差を[[${d0Abs}から${d1Abs}へ]]縮めた${qTop}の攻勢`, ending: '攻勢' }
                        ];
                    }
                } else if (flow.d0 === 0 && flow.d1 > 0) {
                    if (flow.s0 === 0 && flow.o0 === 0) {
                        candidates = [
                            { text: `${qTop}立ち上がりからの[[先制連続得点]]`, ending: '連続得点' },
                            { text: `開始直後に先行した[[${qTop}序盤のラン]]`, ending: 'ラン' },
                            { text: `${qTop}ティップオフ直後からの[[連続スコア]]`, ending: 'スコア' }
                        ];
                    } else {
                        candidates = [
                            { text: `${qTop}、同点から[[${flow.d1}点リード]]を奪う連続得点`, ending: '連続得点' },
                            { text: `均衡を破り一気に[[${flow.d1}点差]]へ抜けた${qTop}のラン`, ending: 'ラン' },
                            { text: `${qTop}に均衡を崩した[[${flow.d1}点差の攻勢]]`, ending: '攻勢' }
                        ];
                    }
                } else if (flow.d0 > 0 && flow.d1 > flow.d0) {
                    candidates = [
                        { text: `${qTop}、リードを[[${flow.d0}点差から${flow.d1}点差]]へ拡大`, ending: '拡大' },
                        { text: `[[${flow.d0}点差から${flow.d1}点差]]へ広げた${qTop}の連続得点`, ending: '連続得点' },
                        { text: `${qTop}に[[点差を${flow.d1}点]]とした攻撃の連打`, ending: '連打' }
                    ];
                }
            }
            if (!candidates.length) {
                if (item.is_fallback) {
                    candidates = [
                        { text: `${qTop ? `${qTop}に` : ''}[[チーム最多得点]]を重ねた時間帯`, ending: '時間帯' },
                        { text: `${qTop ? `${qTop}で` : ''}最も得点が伸びた[[攻撃セクション]]`, ending: 'セクション' },
                        { text: `${qTop ? `${qTop}が` : ''}最大の得点源となった[[オフェンス]]`, ending: 'オフェンス' }
                    ];
                } else {
                    const runStr = item.main_num ? `${item.main_num}連続得点` : '連続得点';
                    const runScoreStr = item.main_num ? `${item.main_num}点の連続スコア` : '連続スコア';
                    candidates = [
                        { text: `${qTop ? `${qTop}に` : ''}集中した[[${runStr}]]`, ending: '連続得点' },
                        { text: `テンポよく重ねた${qTop ? `${qTop}の` : ''}[[${runScoreStr}]]`, ending: 'スコア' },
                        { text: `攻撃が噛み合った${qTop ? `${qTop}の` : ''}[[${runStr}ラン]]`, ending: 'ラン' }
                    ];
                }
            }
        } else if (cat === 'defense') {
            if (item.mode === 'run') {
                if (flow && flow.d0 < 0 && flow.d1 > 0) {
                    candidates = [
                        { text: `${qTop}、[[堅守から逆転]]へ繋げた連続得点`, ending: '連続得点' },
                        { text: `[[守備の奪取]]を逆転スコアに直結させた${qTop}`, ending: 'Q' },
                        { text: `${qTop}、ディフェンスから流れを返した[[ラン]]`, ending: 'ラン' }
                    ];
                } else {
                    candidates = [
                        { text: `${qTop}、[[守備からリズム]]を作った連続得点`, ending: '連続得点' },
                        { text: `${qTop}の[[連続得点ラン]]を生んだチームの守り`, ending: '守り' },
                        { text: `${qTop}、守備から攻撃へ転じた[[連続スコア]]`, ending: '連続スコア' }
                    ];
                }
            } else if (item.mode === 'shutout') {
                candidates = [
                    { text: `${qTop}、相手の得点を封じた[[無失点区間]]`, ending: '区間' },
                    { text: `相手スコアを止めた[[${qTop}のディフェンス]]`, ending: 'ディフェンス' },
                    { text: `${qTop}に[[無失点の時間]]を作った守備の集中`, ending: '集中' }
                ];
            } else {
                candidates = [
                    { text: `${qTop ? `${qTop}の` : ''}主な[[ディフェンスプレー]]`, ending: 'プレー' },
                    { text: `${qTop ? `${qTop}に` : ''}見せた[[堅実なチーム守備]]`, ending: '守備' },
                    { text: `相手の攻撃に立ち向かった${qTop ? `${qTop}の` : ''}[[守り]]`, ending: '守り' }
                ];
            }
        } else {
            const spCat = item.cat || item.badge_top || '';
            if (spCat === 'クラッチ') {
                candidates = [
                    { text: '5点差以内の終盤に奪った[[クラッチ得点]]', ending: '得点' },
                    { text: '[[緊迫した終盤]]の競り合いで奪ったスコア', ending: 'スコア' },
                    { text: '勝負どころの[[クラッチタイム]]に決めた一撃', ending: '一撃' }
                ];
            } else if (spCat === '2nd') {
                candidates = [
                    { text: 'OR直後の[[セカンドチャンス得点]]', ending: '得点' },
                    { text: '[[OR奪取]]からの二次攻撃で奪ったスコア', ending: 'スコア' },
                    { text: 'ゴール下の執念が実った[[OR直後の連続攻撃]]', ending: '攻撃' }
                ];
            } else if (spCat === 'TO得点') {
                candidates = [
                    { text: '[[相手のミス・スティール]]直後からの得点', ending: '得点' },
                    { text: '守備での奪取を即座に繋げた[[トランジション]]', ending: 'トランジション' },
                    { text: '[[相手のターンオーバー]]から繋いだスコア', ending: 'スコア' }
                ];
            } else if (spCat === '3P') {
                const q3pM = String(item.meta_flow || '').match(/^(OT\d+|[1-4]Q)/);
                const q3p = q3pM ? q3pM[1] : '';
                const qp = q3p ? `${q3p}、` : '';
                if (item.main_num) {
                    candidates = [
                        { text: `${qp}[[3Pシュート${item.main_num}本]]が集中した時間帯`, ending: '時間帯' },
                        { text: `${qp}[[3Pシュート${item.main_num}本]]を沈めて流れを作った攻勢`, ending: '攻勢' },
                        { text: `${qp}好調な外角からの[[3P${item.main_num}本成功]]`, ending: '成功' }
                    ];
                } else {
                    candidates = [
                        { text: `${qp}[[3Pシュート]]が集中して決まった時間帯`, ending: '時間帯' },
                        { text: `${qp}[[アーク外からのショット]]が光った攻撃`, ending: '攻撃' },
                        { text: `${qp}アウトサイドからリズムを作った[[長距離攻勢]]`, ending: '攻勢' }
                    ];
                }
            } else if (spCat === 'ベンチ') {
                candidates = [
                    { text: 'スターター以外の[[控え選手による得点]]', ending: '得点' },
                    { text: '[[セカンドユニット]]が厚みを見せたベンチスコア', ending: 'スコア' },
                    { text: '途中出場メンバーが勢いを加えた[[控え陣の攻撃]]', ending: '攻撃' }
                ];
            } else if (spCat === 'アシスト') {
                candidates = [
                    { text: '[[パスワーク]]で守備を崩し繋いだ連続得点', ending: '連続得点' },
                    { text: 'チームの連動から生まれた[[アシスト連発]]の得点', ending: '得点' },
                    { text: '好パスが次々と結びついた[[連携オフェンス]]', ending: 'オフェンス' }
                ];
            } else {
                const rawFb = String(item.summary || item.kicker || '').trim();
                candidates = rawFb
                    ? [{ text: rawFb, ending: '概要' }, { text: 'チームの特徴が表れた[[好プレー]]', ending: 'プレー' }]
                    : [{ text: 'チームの特徴が表れた[[好プレー]]', ending: 'プレー' }];
            }
        }

        return fitCommentLength(candidates, 45, usedEndings, seed, false);
    }

    function buildHighlightKpiData(cat, item) {
        const flow = parseScoreFlow(item.meta_flow);
        const left = {
            label: item.kicker || (cat === 'defense' ? '守備ハイライト' : 'ハイライト数値'),
            num: String(item.main_num || '0'),
            unit: String(item.main_unit || '')
        };
        if (flow) {
            const tot0 = Math.max(flow.s0 + flow.o0, 1);
            const tot1 = Math.max(flow.s1 + flow.o1, 1);
            return {
                left,
                right: {
                    label: `スコア推移 (${item.badge_top || ''})`,
                    val: `${flow.s0}-${flow.o0} → ${flow.s1}-${flow.o1}`,
                    sub: `点差 ${fmtSigned(flow.d0)} → ${fmtSigned(flow.d1)}`,
                    r0: Math.round((flow.s0 / tot0) * 100),
                    r1: Math.round((flow.s1 / tot1) * 100)
                }
            };
        }
        return {
            left,
            right: {
                label: item.badge_top ? `${item.badge_top} 対象区間` : 'ハイライト要点',
                val: item.meta_flow || (item.badge_sub || ''),
                sub: item.summary || '',
                r0: null,
                r1: null
            }
        };
    }

    function buildHighlightSubSummary(cat, item) {
        const rows = Array.isArray(item.rows) ? item.rows : [];
        if (cat === 'defense') {
            const sum = String(item.summary || '');
            const stlM = sum.match(/(\d+)スティール|スティール(\d+)回/);
            const blkM = sum.match(/(\d+)ブロック|ブロック(\d+)回/);
            const drebM = sum.match(/(\d+)Dリバウンド|Dリバウンド(\d+)本/);
            const stl = stlM ? Number(stlM[1] || stlM[2]) : rows.filter(r => r.action === 'スティール').length;
            const blk = blkM ? Number(blkM[1] || blkM[2]) : rows.filter(r => r.action === 'ブロック').length;
            const dreb = drebM ? Number(drebM[1] || drebM[2]) : rows.filter(r => r.action === 'Dリバウンド').length;
            return {
                kind: 'tiles',
                items: [
                    { lbl: 'STL', val: stl, role: 'navy' },
                    { lbl: 'BLK', val: blk, role: 'terra' },
                    { lbl: 'DREB', val: dreb, role: 'gold' }
                ]
            };
        }
        if (item.row_mode === 'assist_pair' && rows.length) {
            const totalAst = rows.reduce((a, r) => a + (r.count || 0), 0);
            const p3 = rows.reduce((a, r) => a + (r.p3 || 0) * 3, 0);
            const p2 = rows.reduce((a, r) => a + (r.p2 || 0) * 2, 0);
            const ft = rows.reduce((a, r) => a + (r.ft || 0), 0);
            const totPts = Math.max(p3 + p2 + ft, 1);
            return {
                kind: 'stack',
                title: `アシスト内訳 (${totalAst}本)`,
                p2, p3, ft, totPts
            };
        }
        let p3 = 0, p2 = 0, ft = 0;
        if (item.row_mode === 'timeline') {
            rows.forEach(r => {
                if (r.type === '3P') p3 += 3;
                else if (r.type === '2P') p2 += 2;
                else ft += 1;
            });
        } else {
            rows.forEach(r => {
                const det = String(r.detail || '');
                const m3 = det.match(/3P×(\d+)/);
                const m2 = det.match(/2P×(\d+)/);
                const mf = det.match(/FT×(\d+)/);
                if (m3) p3 += Number(m3[1]) * 3;
                if (m2) p2 += Number(m2[1]) * 2;
                if (mf) ft += Number(mf[1]);
            });
        }
        const totPts = p3 + p2 + ft;
        if (totPts > 0) {
            return {
                kind: 'stack',
                title: '得点内訳比率',
                p2, p3, ft, totPts
            };
        }
        return null;
    }

    function renderHighlightBadgeHtml(teamFull, no, isAway) {
        const c = getUniformColors(teamFull);
        const bg = c.main || (isAway ? 'var(--sp-away-top)' : 'var(--sp-home-top)');
        const fg = c.text || '#FFFFFF';
        return `<span class="sp-hl-no-badge" style="background:${esc(bg)};color:${esc(fg)}">${esc(no)}</span>`;
    }

    function renderHighlightCardHtml(side, teamFull, cat, sideHl, ctx, usedEndings) {
        const item = sideHl && sideHl[cat];
        if (!item) return '';

        const isAway = side === 'away';
        const teamNick = getTeamNick(teamFull);
        const postmark = getPostmarkAsset(ctx.divLabel, ctx.dateDot, isAway, false);
        const usedEndingsSnapshot = usedEndings ? new Set(usedEndings) : new Set();
        const headline = buildNeutralHighlightHeadline(cat, item, ctx, side, usedEndings);
        const kpi = buildHighlightKpiData(cat, item);
        const subSum = buildHighlightSubSummary(cat, item);

        const cardId = `sp-hl-card-${++HL_CARD_STATE_SEQ}`;
        HL_CARD_STATES.set(cardId, {
            side,
            isAway,
            teamFull,
            teamNick,
            cat,
            item,
            headline,
            usedEndingsSnapshot,
            kpi,
            subSum,
            ctx
        });

        let rowsHtml = '';
        const rows = Array.isArray(item.rows) ? item.rows : [];
        if (cat === 'defense') {
            rowsHtml = rows.map(r => {
                const dotCls = r.action === 'ブロック' ? 'is-3p' : (r.action === 'スティール' ? 'is-2p' : 'is-ft');
                return `
                    <div class="sp-hl-trow is-def">
                        <span class="sp-hl-tl-dot ${dotCls}" aria-hidden="true"></span>
                        <span class="sp-hl-player-cell">
                            ${renderHighlightBadgeHtml(teamFull, r.no, isAway)}
                            <span class="sp-hl-pname">${esc(r.name)}</span>
                        </span>
                        <span class="sp-hl-pill ${dotCls}">${esc(r.action || '')}</span>
                        <span class="sp-hl-time">${esc(r.time || '')}</span>
                    </div>
                `;
            }).join('');
        } else if (item.row_mode === 'assist_pair') {
            rowsHtml = rows.map(r => {
                const det = [];
                if (r.p3) det.push(`3P×${r.p3}`);
                if (r.p2) det.push(`2P×${r.p2}`);
                if (r.ft) det.push(`FT×${r.ft}`);
                return `
                    <div class="sp-hl-trow is-ast">
                        <span class="sp-hl-tl-dot is-2p" aria-hidden="true"></span>
                        <span class="sp-hl-pair-cell">
                            ${renderHighlightBadgeHtml(teamFull, r.p_no, isAway)}
                            <span class="sp-hl-pname">${esc(r.p_name)}</span>
                            <span class="sp-hl-arrow" aria-hidden="true">→</span>
                            ${renderHighlightBadgeHtml(teamFull, r.s_no, isAway)}
                            <span class="sp-hl-pname">${esc(r.s_name)}</span>
                        </span>
                        <span class="sp-hl-pill is-2p">${r.count}本${det.length ? ` <small>${esc(det.join('/'))}</small>` : ''}</span>
                    </div>
                `;
            }).join('');
        } else if (item.row_mode === 'timeline') {
            rowsHtml = rows.map(r => {
                const dotCls = r.type === '3P' ? 'is-3p' : (r.type === '2P' ? 'is-2p' : 'is-ft');
                return `
                    <div class="sp-hl-trow is-off-tl">
                        <span class="sp-hl-tl-dot ${dotCls}" aria-hidden="true"></span>
                        <span class="sp-hl-time">${esc(r.time || '')}</span>
                        <span class="sp-hl-player-cell">
                            ${renderHighlightBadgeHtml(teamFull, r.no, isAway)}
                            <span class="sp-hl-pname">${esc(r.name)}</span>
                        </span>
                        <span class="sp-hl-pill ${dotCls}">+${r.pts}</span>
                    </div>
                `;
            }).join('');
        } else {
            rowsHtml = rows.map(r => {
                const has3 = String(r.detail || '').includes('3P');
                const dotCls = has3 ? 'is-3p' : 'is-2p';
                return `
                    <div class="sp-hl-trow is-off-agg">
                        <span class="sp-hl-tl-dot ${dotCls}" aria-hidden="true"></span>
                        <span class="sp-hl-player-cell">
                            ${renderHighlightBadgeHtml(teamFull, r.no, isAway)}
                            <span class="sp-hl-pname">${esc(r.name)}</span>
                        </span>
                        <span class="sp-hl-sub">${esc(r.detail || '')}</span>
                        <span class="sp-hl-pill ${dotCls}">+${r.pts}</span>
                    </div>
                `;
            }).join('');
        }

        const moreHtml = (item.more_count || 0) > 0
            ? `<div class="sp-hl-more-row">ほか ${item.more_count} 件</div>`
            : '';

        const kpiRightHtml = kpi.right.r0 != null
            ? `
                <div class="sp-hl-kpi-val">${esc(kpi.right.val)}</div>
                <div class="sp-hl-kpi-sub">${esc(kpi.right.sub)}</div>
                <div class="sp-hl-ratio-mini" aria-hidden="true">
                    <span class="sp-hl-ratio-bar"><i style="width:${kpi.right.r0}%"></i></span>
                    <span class="sp-hl-ratio-bar is-after"><i style="width:${kpi.right.r1}%"></i></span>
                </div>
            `
            : `
                <div class="sp-hl-kpi-val is-text">${esc(kpi.right.val)}</div>
                <div class="sp-hl-kpi-sub">${esc(kpi.right.sub)}</div>
            `;

        let subSumHtml = '';
        if (subSum && subSum.kind === 'stack') {
            const w3 = Math.round((subSum.p3 / subSum.totPts) * 100);
            const w2 = Math.round((subSum.p2 / subSum.totPts) * 100);
            const wf = Math.max(0, 100 - w3 - w2);
            subSumHtml = `
                <div class="sp-hl-subblock">
                    <div class="sp-hl-stack-track">
                        ${w3 > 0 ? `<span class="sp-ast-seg is-3p" style="width:${w3}%"></span>` : ''}
                        ${w2 > 0 ? `<span class="sp-ast-seg is-2p" style="width:${w2}%"></span>` : ''}
                        ${wf > 0 ? `<span class="sp-ast-seg is-ft" style="width:${wf}%"></span>` : ''}
                    </div>
                    <div class="sp-viz-legend">
                        ${subSum.p3 > 0 ? `<span class="sp-leg-item"><span class="sp-ast-chip is-3p"></span>3P ${subSum.p3}点</span>` : ''}
                        ${subSum.p2 > 0 ? `<span class="sp-leg-item"><span class="sp-ast-chip is-2p"></span>2P ${subSum.p2}点</span>` : ''}
                        ${subSum.ft > 0 ? `<span class="sp-leg-item"><span class="sp-ast-chip is-ft"></span>FT ${subSum.ft}点</span>` : ''}
                    </div>
                </div>
            `;
        } else if (subSum && subSum.kind === 'tiles') {
            subSumHtml = `
                <div class="sp-hl-subblock">
                    <div class="sp-hl-def-tiles">
                        ${subSum.items.map(t => `
                            <div class="sp-stat-tile">
                                <span class="sp-stat-tile-lbl">${esc(t.lbl)}</span>
                                <span class="sp-stat-tile-val">${t.val}</span>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }

        const rightHead = item.table_right || '';
        const badgeTop = item.badge_top || '';
        const rawSub = item.badge_sub || '';
        const badgeSub = (cat === 'special' || rawSub.toUpperCase() === 'SPECIAL') ? '' : rawSub;

        const isDarkTheme = document.documentElement.getAttribute('data-theme') === 'dark' || document.body.classList.contains('dark-mode');
        const tc = resolveTeamThemeColors(teamFull, isDarkTheme);
        const cardBgHex = isDarkTheme ? '#161B22' : '#FFFFFF';
        const emColor = resolveAccessibleAccentColor(resolveRawTeamColor(teamFull).main, cardBgHex, 4.5);

        return `
            <article class="sp-card sp-hl-card${isAway ? ' is-away' : ''}" data-sp-hl-card-id="${cardId}" style="${buildTeamColorStyleAttr(tc)}">
                <div class="sp-card-deco-layer" aria-hidden="true">
                    ${postmark.dataUrl ? `<img class="sp-card-postmark" src="${postmark.dataUrl}" alt="" />` : ''}
                </div>
                <div class="sp-card-top">
                    <div class="sp-player-meta">
                        <div class="sp-team-chip">
                            <span class="sp-side-tag">${isAway ? 'AWAY' : 'HOME'}</span>
                        </div>
                        <div class="sp-hl-team-hero">
                            ${renderTeamShieldHtml(teamFull, teamNick)}
                            <span class="sp-hl-team-title">${esc(teamNick)}</span>
                        </div>
                    </div>
                    <div class="sp-wia-badge sp-hl-cat-badge${badgeSub ? '' : ' is-single'}">
                        <span class="sp-wia-val sp-hl-badge-top">${esc(badgeTop)}</span>
                        ${badgeSub ? `<span class="sp-wia-lbl">${esc(badgeSub)}</span>` : ''}
                    </div>
                </div>
                <p class="sp-headline">${renderHeadlineHtml(headline, emColor)}</p>
                <div class="sp-kpi-row">
                    <div class="sp-kpi-item${isAway ? ' is-accent' : ''}">
                        <span class="sp-kpi-label">${esc(kpi.left.label)}</span>
                        <div class="sp-kpi-val">
                            <span class="sp-kpi-hero">${esc(kpi.left.num)}</span>
                            <span class="sp-kpi-sub">${esc(kpi.left.unit)}</span>
                        </div>
                    </div>
                    <div class="sp-kpi-item">
                        <span class="sp-kpi-label">${esc(kpi.right.label)}</span>
                        ${kpiRightHtml}
                    </div>
                </div>
                <div class="sp-hl-table-box">
                    <div class="sp-hl-table-head">
                        <span>${esc(teamNick)} ｜ ${esc(item.table_title || '')}</span>
                        ${rightHead ? `<span>${esc(rightHead)}</span>` : ''}
                    </div>
                    <div class="sp-hl-table-body">
                        ${rowsHtml || '<div class="sp-hl-empty">記録なし</div>'}
                        ${moreHtml}
                    </div>
                </div>
                ${subSumHtml}
                <footer class="sp-card-footer">
                    <button type="button" class="sp-save-img-btn" data-sp-hl-save-id="${cardId}" aria-label="${esc(teamNick)} のチームハイライトカードを画像として保存">
                        <svg class="sp-save-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                            <polyline points="7 10 12 15 17 10"/>
                            <line x1="12" y1="15" x2="12" y2="3"/>
                        </svg>
                        <span class="sp-save-label">画像として保存</span>
                    </button>
                </footer>
            </article>
        `;
    }

    function renderHighlightsGridForCat(sectionEl, cat) {
        if (!sectionEl || !CURRENT_HL_CTX) return;
        const { ctx, hlData } = CURRENT_HL_CTX;
        const usedEndings = new Set();
        const homeCard = renderHighlightCardHtml('home', ctx.homeFull, cat, hlData.home, ctx, usedEndings);
        const awayCard = renderHighlightCardHtml('away', ctx.awayFull, cat, hlData.away, ctx, usedEndings);
        const gridEl = sectionEl.querySelector('.sp-grid');
        if (gridEl) {
            gridEl.innerHTML = `${homeCard}${awayCard}`;
        }
        sectionEl.querySelectorAll('.sp-hl-cat-btn').forEach(btn => {
            const c = btn.dataset.spHlCat;
            const isActive = c === cat;
            btn.classList.toggle('is-active', isActive);
            btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });
    }

    async function renderHighlightCardCanvas(state) {
        await waitForSpotlightFonts();
        const isDark = isDarkThemeActive();
        const [logoImg, paperImg] = await Promise.all([
            loadBrandLogoImage(isDark),
            isDark ? Promise.resolve(null) : loadPaperTextureImage()
        ]);
        const PALETTE = getCanvasPalette(isDark);

        const logicalW = 540;
        const logicalH = 675;
        const outerPadX = 24;
        const topBarH = 38;
        const bottomBarH = 38;
        const cardX = outerPadX;
        const cardY = topBarH;
        const cardW = logicalW - outerPadX * 2;
        const cardH = logicalH - topBarH - bottomBarH;
        const cardPadX = 24;
        const cardPadTop = 20;
        const cardPadBottom = 46;
        const innerX = cardX + cardPadX;
        const innerW = cardW - cardPadX * 2;
        const availH = cardH - cardPadTop - cardPadBottom;
        const scale = Math.min(3, Math.max(2, Math.round(window.devicePixelRatio || 2)));

        const canvas = document.createElement('canvas');
        canvas.width = logicalW * scale;
        canvas.height = logicalH * scale;
        const c = canvas.getContext('2d');
        c.scale(scale, scale);

        const { isAway, side, teamFull, teamNick, cat, item, usedEndingsSnapshot, kpi, subSum, ctx: gameCtx } = state;
        const headline = buildNeutralHighlightHeadline(
            cat,
            item,
            gameCtx,
            side || (isAway ? 'away' : 'home'),
            usedEndingsSnapshot ? new Set(usedEndingsSnapshot) : new Set()
        );
        const tc = resolveTeamThemeColors(teamFull, isDark);
        const topAccent = tc.topLine;
        const teamColors = getUniformColors(teamFull);
        const rows = Array.isArray(item.rows) ? item.rows : [];
        const hasMore = (item.more_count || 0) > 0;

        c.fillStyle = PALETTE.frameBg;
        c.fillRect(0, 0, logicalW, logicalH);
        if (!isDark) {
            drawPaperTextureOverlay(c, paperImg, 0, 0, logicalW, logicalH, PAPER_TEXTURE_ALPHA_FRAME);
        }

        const metaText = `${gameCtx.divLabel}・${gameCtx.dateDot}  |  ${gameCtx.homeNick} ${gameCtx.homeScore} - ${gameCtx.awayScore} ${gameCtx.awayNick}`;
        c.fillStyle = PALETTE.inkMuted;
        c.textBaseline = 'middle';
        c.textAlign = 'left';
        let metaFs = 12.5;
        c.font = `700 ${metaFs}px ${FONT_JP}`;
        if (c.measureText(metaText).width > cardW) {
            metaFs = 11;
            c.font = `700 ${metaFs}px ${FONT_JP}`;
        }
        c.fillText(truncateText(c, metaText, cardW), cardX + 2, topBarH / 2 + 1);

        c.shadowColor = 'transparent';
        c.shadowBlur = 0;
        c.shadowOffsetY = 0;
        fillRoundRect(c, cardX, cardY, cardW, cardH, 0, PALETTE.cardBg);
        if (!isDark) {
            drawPaperTextureOverlay(c, paperImg, cardX, cardY, cardW, cardH, PAPER_TEXTURE_ALPHA_CARD);
        }
        strokeRoundRect(c, cardX + 0.5, cardY + 0.5, cardW - 1, cardH - 1, 0, PALETTE.border, 1);

        if (PALETTE.dotGrid) {
            c.save();
            pathRoundRect(c, cardX, cardY, cardW, cardH, 0);
            c.clip();
            c.fillStyle = PALETTE.dotGrid;
            for (let gx = cardX + 14; gx < cardX + cardW; gx += 14) {
                for (let gy = cardY + 14; gy < cardY + cardH; gy += 14) {
                    c.fillRect(gx, gy, 1.2, 1.2);
                }
            }
            c.restore();
        }

        const postmark = getPostmarkAsset(gameCtx.divLabel, gameCtx.dateDot, isAway, isDark);
        if (postmark && postmark.canvas) {
            c.save();
            const pmW = 144;
            const pmH = 108;
            c.translate(cardX + 38, cardY + cardH - 18);
            c.rotate((-12 * Math.PI) / 180);
            c.globalAlpha = isDark ? 0.34 : 0.21;
            c.drawImage(postmark.canvas, -pmW * 0.37, -pmH / 2, pmW, pmH);
            c.restore();
        }

        const hlTokens = tokenizeEmphasis(headline || '');
        let hlFs = 16;
        let hlBaseFont = `500 ${hlFs}px ${FONT_JP}`;
        let hlEmFont = `700 ${+(hlFs + 1).toFixed(1)}px ${FONT_JP}`;
        let richHlWrap = wrapRichTextLines(c, hlTokens, innerW, 2, hlBaseFont, hlEmFont);
        while (richHlWrap.hasOverflow && hlFs > 14.5) {
            hlFs = +(Math.max(14.5, hlFs - 0.5)).toFixed(1);
            hlBaseFont = `500 ${hlFs}px ${FONT_JP}`;
            hlEmFont = `700 ${+(hlFs + 1).toFixed(1)}px ${FONT_JP}`;
            richHlWrap = wrapRichTextLines(c, hlTokens, innerW, 2, hlBaseFont, hlEmFont);
        }
        const hlLines = richHlWrap.lines;
        const heroH = 54;
        const hlLh = Math.round(22 * (hlFs / 16));
        const hlH = hlLines.length * hlLh;
        const kpiH = 82;
        const tblHeadH = 30;
        const rowCnt = Math.max(rows.length, 1);
        const moreH = hasMore ? 22 : 0;
        const subH = subSum ? (subSum.kind === 'tiles' ? 62 : 42) : 0;
        const baseRowH = 34;
        const baseTotal = heroH + 12 + hlH + 12 + kpiH + 14 + tblHeadH + rowCnt * baseRowH + moreH + (subH ? 12 + subH : 0);
        const extra = Math.max(0, availH - baseTotal);

        const gapHero = 12 + Math.min(10, Math.round(extra * 0.14));
        const gapHl = 12 + Math.min(12, Math.round(extra * 0.16));
        const gapKpi = 14 + Math.min(14, Math.round(extra * 0.20));
        const rowAdd = Math.min(9, Math.floor((extra * 0.36) / rowCnt));
        const rowH = baseRowH + rowAdd;
        const tblBoxH = tblHeadH + rowCnt * rowH + moreH;

        let curY = cardY + cardPadTop;

        const badgeW = 86;
        const badgeH = 48;
        const badgeX = innerX + innerW - badgeW;
        fillRoundRect(c, badgeX, curY, badgeW, badgeH, 0, PALETTE.wiaBg);
        strokeRoundRect(c, badgeX + 0.5, curY + 0.5, badgeW - 1, badgeH - 1, 0, PALETTE.border, 1);

        const bTop = String(item.badge_top || '');
        const rawBSub = String(item.badge_sub || '');
        const bSub = (cat === 'special' || rawBSub.toUpperCase() === 'SPECIAL') ? '' : rawBSub;
        c.textAlign = 'right';
        c.fillStyle = PALETTE.wiaInk;
        c.font = `700 ${bTop.length >= 4 ? 16 : 19}px ${FONT_JP}`;
        if (bSub) {
            c.textBaseline = 'alphabetic';
            c.fillText(truncateText(c, bTop, badgeW - 16), badgeX + badgeW - 10, curY + 24);
            c.font = `600 9.5px ${FONT_UI}`;
            c.fillStyle = PALETTE.inkMuted;
            c.fillText(bSub, badgeX + badgeW - 10, curY + 40);
        } else {
            c.textBaseline = 'middle';
            c.fillText(truncateText(c, bTop, badgeW - 16), badgeX + badgeW - 10, curY + badgeH / 2);
        }

        const sideLbl = isAway ? 'AWAY' : 'HOME';
        c.font = `italic 600 13.5px ${FONT_SERIF}`;
        c.fillStyle = PALETTE.inkEyebrow;
        c.textAlign = 'left';
        c.textBaseline = 'alphabetic';
        c.fillText(sideLbl, innerX, curY + 13);

        drawTeamShieldCanvas(c, innerX, curY + 20, 26, teamFull, teamNick, isDark);
        c.font = `700 20px ${FONT_JP}`;
        c.fillStyle = PALETTE.ink;
        c.fillText(truncateText(c, teamNick, badgeX - (innerX + 36) - 10), innerX + 34, curY + 42);

        curY += heroH + gapHero;

        const hlEmColor = resolveAccessibleAccentColor(resolveRawTeamColor(teamFull).main, PALETTE.cardBg, 4.5);
        drawRichTextLines(
            c,
            hlLines,
            innerX,
            curY + Math.round(hlFs),
            hlLh,
            hlBaseFont,
            hlEmFont,
            PALETTE.ink,
            hlEmColor,
            'left',
            innerW
        );
        curY += hlH + gapHl;

        fillRoundRect(c, innerX, curY, innerW, kpiH, 0, PALETTE.cardSubtle);
        strokeRoundRect(c, innerX + 0.5, curY + 0.5, innerW - 1, kpiH - 1, 0, PALETTE.border, 1);
        const colW = (innerW - 36) / 2;

        c.font = `500 11.5px ${FONT_JP}`;
        c.fillStyle = PALETTE.inkMuted;
        c.fillText(truncateText(c, kpi.left.label, colW), innerX + 14, curY + 20);
        c.fillStyle = isAway ? PALETTE.kpiAccent : PALETTE.kpiPrimary;
        c.font = `700 40px ${FONT_KPI_HERO}`;
        c.fillText(kpi.left.num, innerX + 14, curY + 62);
        const nW = c.measureText(kpi.left.num).width;
        c.font = `700 14.5px ${FONT_JP}`;
        c.fillText(kpi.left.unit, innerX + 14 + nW + 6, curY + 59);

        const rx = innerX + 14 + colW + 18;
        c.font = `500 11.5px ${FONT_JP}`;
        c.fillStyle = PALETTE.inkMuted;
        c.fillText(truncateText(c, kpi.right.label, colW), rx, curY + 20);
        c.font = `700 ${kpi.right.r0 != null ? 18 : 13.5}px ${FONT_NUM}`;
        c.fillStyle = PALETTE.ink;
        c.fillText(truncateText(c, kpi.right.val, colW), rx, curY + 42);
        c.font = `600 10.5px ${FONT_JP}`;
        c.fillStyle = PALETTE.inkSub;
        const subLines = wrapTextLines(c, kpi.right.sub || '', colW, 2);
        subLines.forEach((sln, sidx) => {
            c.fillText(sln, rx, curY + 58 + sidx * 14);
        });
        if (kpi.right.r0 != null) {
            const barW2 = (colW - 6) / 2;
            fillRoundRect(c, rx, curY + 68, barW2, 4, 0, PALETTE.barTrack);
            fillRoundRect(c, rx, curY + 68, Math.max(4, Math.round((kpi.right.r0 / 100) * barW2)), 4, 0, PALETTE.slate);
            const rx2 = rx + barW2 + 6;
            fillRoundRect(c, rx2, curY + 68, barW2, 4, 0, PALETTE.barTrack);
            fillRoundRect(c, rx2, curY + 68, Math.max(4, Math.round((kpi.right.r1 / 100) * barW2)), 4, 0, isAway ? PALETTE.kpiAccent : PALETTE.kpiPrimary);
        }

        curY += kpiH + gapKpi;

        fillRoundRect(c, innerX, curY, innerW, tblBoxH, 0, PALETTE.cardSubtle);
        strokeRoundRect(c, innerX + 0.5, curY + 0.5, innerW - 1, tblBoxH - 1, 0, PALETTE.border, 1);

        c.font = `700 11.5px ${FONT_JP}`;
        c.fillStyle = PALETTE.inkMuted;
        c.textAlign = 'left';
        c.textBaseline = 'middle';
        c.fillText(`${teamNick} ｜ ${item.table_title || ''}`, innerX + 14, curY + tblHeadH / 2);
        if (item.table_right) {
            c.textAlign = 'right';
            c.fillText(item.table_right, innerX + innerW - 14, curY + tblHeadH / 2);
        }
        drawDebossHairline(c, innerX + 1, curY + tblHeadH - 0.5, innerX + innerW - 1, PALETTE);

        const drawMiniBadge = (bx, cy, noStr) => {
            const bw = 23;
            const bh = 18;
            fillRoundRect(c, bx, cy - bh / 2, bw, bh, 9, teamColors.main || topAccent);
            if (isDark) {
                strokeRoundRect(c, bx, cy - bh / 2, bw, bh, 9, 'rgba(230,237,243,0.45)', 1);
            }
            c.font = `800 10px ${FONT_NUM}`;
            c.fillStyle = teamColors.text || '#FFFFFF';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText(String(noStr || ''), bx + bw / 2, cy + 0.5);
        };

        const drawPill = (rightX, cy, text, pillKind) => {
            c.font = `700 11.5px ${FONT_NUM}`;
            const pw = Math.max(32, c.measureText(text).width + 14);
            const ph = 20;
            let bgCol = PALETTE.kpiPrimary;
            let fgCol = '#FFFFFF';
            if (isDark) {
                if (pillKind === '3p') { bgCol = PALETTE.pill3pBg; fgCol = PALETTE.pill3pInk; }
                else if (pillKind === 'ft') { bgCol = PALETTE.pillFtBg; fgCol = PALETTE.pillFtInk; }
                else { bgCol = PALETTE.pill2pBg; fgCol = PALETTE.pill2pInk; }
            } else {
                if (pillKind === '3p') bgCol = PALETTE.terra;
                else if (pillKind === 'ft') bgCol = PALETTE.gold;
                else bgCol = PALETTE.homeTop;
            }
            fillRoundRect(c, rightX - pw, cy - ph / 2, pw, ph, 0, bgCol);
            c.fillStyle = fgCol;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText(text, rightX - pw / 2, cy + 0.5);
        };

        const tlX = innerX + 16;
        if (rows.length > 1) {
            c.strokeStyle = PALETTE.border;
            c.lineWidth = 1.5;
            c.beginPath();
            c.moveTo(tlX, curY + tblHeadH + rowH / 2);
            c.lineTo(tlX, curY + tblHeadH + (rows.length - 0.5) * rowH);
            c.stroke();
        }

        let ry = curY + tblHeadH;
        if (!rows.length) {
            c.font = `500 13px ${FONT_JP}`;
            c.fillStyle = PALETTE.inkMuted;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText('記録なし', innerX + innerW / 2, ry + rowH / 2);
        } else {
            rows.forEach((r, idx) => {
                if (idx > 0) {
                    drawDebossHairline(c, innerX + 26, ry - 0.5, innerX + innerW - 12, PALETTE);
                }
                const midY = ry + rowH / 2;
                let dotColor = PALETTE.kpiPrimary;
                let pillKind = '2p';
                if (cat === 'defense') {
                    if (r.action === 'ブロック') { dotColor = PALETTE.terra; pillKind = '3p'; }
                    else if (r.action === 'スティール') { dotColor = PALETTE.kpiPrimary; pillKind = '2p'; }
                    else { dotColor = PALETTE.gold; pillKind = 'ft'; }
                } else if (r.type === '3P' || String(r.detail || '').includes('3P')) {
                    dotColor = PALETTE.terra;
                    pillKind = '3p';
                } else if (r.type === 'FT') {
                    dotColor = PALETTE.gold;
                    pillKind = 'ft';
                }
                c.beginPath();
                c.arc(tlX, midY, 4, 0, Math.PI * 2);
                c.fillStyle = dotColor;
                c.fill();

                const contentX = innerX + 28;
                if (cat === 'defense') {
                    drawMiniBadge(contentX, midY, r.no);
                    c.font = `700 13px ${FONT_JP}`;
                    c.fillStyle = PALETTE.ink;
                    c.textAlign = 'left';
                    c.textBaseline = 'middle';
                    c.fillText(truncateText(c, r.name || '', 160), contentX + 28, midY);

                    drawPill(innerX + innerW - 62, midY, r.action || '', pillKind);

                    c.font = `700 12px ${FONT_NUM}`;
                    c.fillStyle = PALETTE.inkMuted;
                    c.textAlign = 'right';
                    c.fillText(r.time || '', innerX + innerW - 12, midY);
                } else if (item.row_mode === 'assist_pair') {
                    drawMiniBadge(contentX, midY, r.p_no);
                    c.font = `700 12.5px ${FONT_JP}`;
                    c.fillStyle = PALETTE.ink;
                    c.textAlign = 'left';
                    c.textBaseline = 'middle';
                    const pName = truncateText(c, r.p_name || '', 108);
                    c.fillText(pName, contentX + 28, midY);
                    const pw = c.measureText(pName).width;

                    c.fillStyle = PALETTE.inkMuted;
                    c.fillText('→', contentX + 32 + pw, midY);
                    const arrowEnd = contentX + 48 + pw;
                    drawMiniBadge(arrowEnd, midY, r.s_no);

                    c.font = `700 12.5px ${FONT_JP}`;
                    c.fillStyle = PALETTE.ink;
                    const maxSNameW = Math.max(54, innerX + innerW - 70 - (arrowEnd + 28));
                    c.fillText(truncateText(c, r.s_name || '', maxSNameW), arrowEnd + 28, midY);

                    drawPill(innerX + innerW - 12, midY, `${r.count}本`, '2p');
                } else if (item.row_mode === 'timeline') {
                    c.font = `700 12px ${FONT_NUM}`;
                    c.fillStyle = PALETTE.inkMuted;
                    c.textAlign = 'left';
                    c.textBaseline = 'middle';
                    c.fillText(r.time || '', contentX, midY);

                    drawMiniBadge(contentX + 46, midY, r.no);
                    c.font = `700 13px ${FONT_JP}`;
                    c.fillStyle = PALETTE.ink;
                    c.textAlign = 'left';
                    c.fillText(truncateText(c, r.name || '', innerW - 165), contentX + 74, midY);

                    drawPill(innerX + innerW - 12, midY, `+${r.pts}`, pillKind);
                } else {
                    drawMiniBadge(contentX, midY, r.no);
                    c.font = `700 13px ${FONT_JP}`;
                    c.fillStyle = PALETTE.ink;
                    c.textAlign = 'left';
                    c.textBaseline = 'middle';
                    c.fillText(truncateText(c, r.name || '', 155), contentX + 28, midY);

                    c.font = `600 11px ${FONT_JP}`;
                    c.fillStyle = PALETTE.inkMuted;
                    c.textAlign = 'right';
                    c.fillText(r.detail || '', innerX + innerW - 58, midY);

                    drawPill(innerX + innerW - 12, midY, `+${r.pts}`, pillKind);
                }
                ry += rowH;
            });
        }

        if (hasMore) {
            drawDebossHairline(c, innerX + 12, ry - 0.5, innerX + innerW - 12, PALETTE);
            c.font = `600 11px ${FONT_JP}`;
            c.fillStyle = PALETTE.inkMuted;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText(`ほか ${item.more_count} 件`, innerX + innerW / 2, ry + moreH / 2);
        }

        curY += tblBoxH + 12;

        if (subSum && subSum.kind === 'stack') {
            fillRoundRect(c, innerX, curY, innerW, 10, 0, PALETTE.barTrack);
            const w3 = Math.round((subSum.p3 / subSum.totPts) * innerW);
            const w2 = Math.round((subSum.p2 / subSum.totPts) * innerW);
            const wf = Math.max(0, innerW - w3 - w2);
            let sx = innerX;
            if (w3 > 0) { c.fillStyle = PALETTE.terra; c.fillRect(sx, curY, w3, 10); sx += w3; }
            if (w2 > 0) { c.fillStyle = PALETTE.kpiPrimary; c.fillRect(sx, curY, w2, 10); sx += w2; }
            if (wf > 0) { c.fillStyle = PALETTE.gold; c.fillRect(sx, curY, wf, 10); }

            let lx = innerX;
            const ly = curY + 24;
            const legItems = [];
            if (subSum.p3 > 0) legItems.push({ col: PALETTE.terra, txt: `3P ${subSum.p3}点` });
            if (subSum.p2 > 0) legItems.push({ col: PALETTE.kpiPrimary, txt: `2P ${subSum.p2}点` });
            if (subSum.ft > 0) legItems.push({ col: PALETTE.gold, txt: `FT ${subSum.ft}点` });
            legItems.forEach(it => {
                fillRoundRect(c, lx, ly - 4, 9, 9, 0, it.col);
                c.font = `600 11.5px ${FONT_JP}`;
                c.fillStyle = PALETTE.inkMuted;
                c.textAlign = 'left';
                c.textBaseline = 'middle';
                c.fillText(it.txt, lx + 13, ly);
                lx += 13 + c.measureText(it.txt).width + 14;
            });
        } else if (subSum && subSum.kind === 'tiles') {
            const tileGap = 10;
            const tileW = (innerW - tileGap * 2) / 3;
            const tileH = 54;
            subSum.items.forEach((t, idx) => {
                const tx = innerX + idx * (tileW + tileGap);
                fillRoundRect(c, tx, curY, tileW, tileH, 0, PALETTE.cardSubtle);
                strokeRoundRect(c, tx + 0.5, curY + 0.5, tileW - 1, tileH - 1, 0, PALETTE.border, 1);
                c.font = `700 10.5px ${FONT_UI}`;
                c.fillStyle = PALETTE.inkMuted;
                c.textAlign = 'center';
                c.textBaseline = 'alphabetic';
                c.fillText(t.lbl, tx + tileW / 2, curY + 20);
                c.font = `800 17px ${FONT_NUM}`;
                c.fillStyle = PALETTE.ink;
                c.fillText(String(t.val), tx + tileW / 2, curY + 44);
            });
        }

        drawFooterBrandCanvas(c, cardX, cardY, cardW, cardH, bottomBarH, logoImg, PALETTE, isDark);

        return canvas;
    }

    async function exportHighlightCard(cardId, btnEl) {
        const state = HL_CARD_STATES.get(cardId);
        if (!state || !btnEl || btnEl.disabled || EXPORT_IN_FLIGHT) return;

        EXPORT_IN_FLIGHT = true;
        const labelEl = btnEl.querySelector('.sp-save-label');
        const setBtnState = (text, cls) => {
            btnEl.classList.remove('is-busy', 'is-done');
            if (cls) btnEl.classList.add(cls);
            if (labelEl) labelEl.textContent = text;
        };

        btnEl.disabled = true;
        setBtnState('保存中…', 'is-busy');

        let resetDelay = 2000;
        try {
            const canvas = await renderHighlightCardCanvas(state);
            const blob = await canvasToPngBlob(canvas);
            const safeTeam = String(state.teamNick || 'team').replace(/[\\/:*?"<>|\s]+/g, '_');
            const filename = `wplus_${state.ctx.dateCompact}_${safeTeam}_${state.cat}.png`;
            const file = typeof File === 'function'
                ? new File([blob], filename, { type: 'image/png' })
                : null;

            const canWebShareFiles = Boolean(
                file &&
                typeof navigator.canShare === 'function' &&
                typeof navigator.share === 'function' &&
                navigator.canShare({ files: [file] })
            );

            if (canWebShareFiles) {
                try {
                    await navigator.share({ files: [file] });
                    setBtnState('共有しました', 'is-done');
                    return;
                } catch (err) {
                    if (err && err.name === 'AbortError') {
                        resetDelay = 0;
                        return;
                    }
                    showExportFallbackModal(canvas.toDataURL('image/png'), filename);
                    setBtnState('画像を表示しました', 'is-done');
                    return;
                }
            }

            if (isMobileEnvironment()) {
                showExportFallbackModal(canvas.toDataURL('image/png'), filename);
                setBtnState('画像を表示しました', 'is-done');
                return;
            }

            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            setBtnState('保存しました', 'is-done');
        } catch (err) {
            console.error('[Highlight Export]', err);
            setBtnState('保存できませんでした', null);
        } finally {
            setTimeout(() => {
                EXPORT_IN_FLIGHT = false;
                btnEl.disabled = false;
                setBtnState('画像として保存', null);
            }, resetDelay);
        }
    }

    function isMobileViewport() {
        if (typeof window.isMobileLayout === 'function') {
            return window.isMobileLayout(639);
        }
        return window.matchMedia ? window.matchMedia('(max-width: 639px)').matches : false;
    }

    function syncHeroSnsAndQuarterTable(body) {
        const hero = body.querySelector('.mc-detail-hero');
        if (!hero) return;
        const isScheduled = !body.querySelector('.mc-detail-score-pair');

        // 対戦予習ボタンは「開催予定（scheduled）」のみ表示（live / pending は非表示）
        const statusBadge = document.querySelector('#mc-modal-topbar-badges .mc-status-badge')
            || body.querySelector('.mc-status-badge');
        const isPreviewVisible = statusBadge
            ? statusBadge.classList.contains('is-scheduled')
            : isScheduled;
        const previewBtn = body.querySelector('#mc-jump-preview-btn');
        if (previewBtn) {
            previewBtn.style.display = isPreviewVisible ? '' : 'none';
        }

        if (isScheduled) {
            hero.classList.remove('sp-hide-sns');
            return;
        }

        // 開催予定以外：3ボタン非表示、クォーター別見出し削除＆Tableをスコアボード枠内へ移動
        hero.classList.add('sp-hide-sns');

        // スマホ以外：「試合結果」の下へアクションボタンを小さく移動（スマホ時は元の位置へ）
        const actionsEl = hero.querySelector('.mc-detail-actions');
        const centerEl = hero.querySelector('.mc-detail-center');
        if (actionsEl && centerEl) {
            if (!isMobileViewport()) {
                if (!centerEl.contains(actionsEl)) {
                    centerEl.appendChild(actionsEl);
                }
                actionsEl.classList.add('sp-actions-in-center');
            } else {
                if (centerEl.contains(actionsEl)) {
                    hero.appendChild(actionsEl);
                }
                actionsEl.classList.remove('sp-actions-in-center');
            }
        }

        const qWrap = body.querySelector('.mc-quarter-table-wrap');
        if (qWrap && !hero.contains(qWrap)) {
            const origSec = qWrap.closest('.mc-section-block');
            if (origSec) {
                const head = origSec.querySelector('.mc-block-head');
                if (head) head.remove();
                origSec.classList.add('sp-empty-quarter-sec');
            }
            qWrap.classList.add('sp-moved-quarter');
            if (actionsEl && hero.contains(actionsEl) && !centerEl?.contains(actionsEl)) {
                hero.insertBefore(qWrap, actionsEl);
            } else {
                hero.appendChild(qWrap);
            }
        }
    }

    function enhanceMatchDetailBody(body) {
        if (!body) return;

        // 0. 3ボタンステータス制御＆クォーター別Table移設
        syncHeroSnsAndQuarterTable(body);

        // 1. 注目選手セクションを元の位置（Boxスコアセクション直前）へ描画
        const boxSection = body.querySelector('.mc-boxscore-section');
        if (!boxSection || body.querySelector('.sp-section')) return;
        const ctx = extractGameContext(body);
        if (!ctx) return;

        if (ACTIVE_GAME_KEY !== ctx.gameKey) {
            ACTIVE_GAME_KEY = ctx.gameKey;
            ACTIVE_RANK = 1;
            ACTIVE_HL_CAT = 'offense';
        }

        const seq = ++RENDER_SEQ;
        loadSpotlightAssets().then(({ data, overrides, highlights }) => {
            if (seq !== RENDER_SEQ) return;
            if (!document.body.contains(body) || body.querySelector('.sp-section')) return;
            const gameData = data && data.games ? data.games[ctx.gameKey] : null;
            if (!gameData || !gameData.home || !gameData.away) return;
            if (ctx.homeScore === '-' && gameData.home.team_pts != null) ctx.homeScore = String(gameData.home.team_pts);
            if (ctx.awayScore === '-' && gameData.away.team_pts != null) ctx.awayScore = String(gameData.away.team_pts);

            // 収録試合が確認できた場合のみ「この試合のチーム別 TOP3」を Boxスコアタブ最上部へ移動
            const top3Grid = body.querySelector('#mc-top3-grid');
            const top3Section = top3Grid ? top3Grid.closest('.mc-section-block') : null;
            const boxPanel = body.querySelector('#mc-boxscore-panel');
            if (top3Section && boxPanel && !boxPanel.contains(top3Section)) {
                top3Section.classList.add('sp-moved-top3');
                boxPanel.insertBefore(top3Section, boxPanel.firstChild);
            }

            const ov = (overrides && overrides[ctx.gameKey]) ? overrides[ctx.gameKey] : {};
            const homeRanks = assignTeamSpotlightRanks(gameData.home, ov.home);
            const awayRanks = assignTeamSpotlightRanks(gameData.away, ov.away);
            const maxRanks = Math.max(homeRanks.length, awayRanks.length);
            if (!maxRanks) return;

            CURRENT_RENDER_CTX = { ctx, gameData, ov, homeRanks, awayRanks };
            CARD_STATES.clear();

            const rankButtonsHtml = [1, 2, 3].map(r => {
                const disabled = r > maxRanks ? ' disabled' : '';
                const active = r === ACTIVE_RANK ? ' is-active' : '';
                const pressed = r === ACTIVE_RANK ? 'true' : 'false';
                return `<button type="button" class="sp-rank-btn${active}" data-sp-rank="${r}" aria-pressed="${pressed}"${disabled}>Pick ${r}</button>`;
            }).join('');

            const spProvHtml = gameData.is_provisional === true
                ? '<p class="sp-provisional-note">※暫定記録のため、確定後に内容が変わる場合があります</p>'
                : '';
            const sectionEl = document.createElement('section');
            sectionEl.className = 'mc-section-block sp-section';
            sectionEl.setAttribute('aria-label', 'スポットライト');
            sectionEl.innerHTML = `
                <div class="sp-head-row">
                    <div class="sp-head-left">
                        <h3 class="sp-title">スポットライト</h3>
                        ${spProvHtml}
                        <div class="sp-rank-tabs" role="group" aria-label="スポットライト選手切替">
                            ${rankButtonsHtml}
                        </div>
                    </div>
                    <div class="sp-head-right">
                        <button type="button" class="sp-wia-help-btn" data-sp-open-wia="true">WIA+とは？</button>
                    </div>
                </div>
                <div class="sp-grid"></div>
            `;

            const targetBoxSec = body.querySelector('.mc-boxscore-section');
            if (targetBoxSec && targetBoxSec.parentNode) {
                targetBoxSec.parentNode.insertBefore(sectionEl, targetBoxSec);
                renderSpotlightGridForRank(sectionEl, ACTIVE_RANK);

                const hlData = highlights && highlights.games ? highlights.games[ctx.gameKey] : null;
                if (hlData && hlData.home && hlData.away && !body.querySelector('.sp-hl-section')) {
                    CURRENT_HL_CTX = { ctx, hlData };
                    HL_CARD_STATES.clear();
                    const hlCats = [
                        { key: 'offense', label: 'オフェンス' },
                        { key: 'defense', label: 'ディフェンス' },
                        { key: 'special', label: 'Special' }
                    ];
                    const hlBtnsHtml = hlCats.map(c => {
                        const active = c.key === ACTIVE_HL_CAT ? ' is-active' : '';
                        const pressed = c.key === ACTIVE_HL_CAT ? 'true' : 'false';
                        return `<button type="button" class="sp-hl-cat-btn${active}" data-sp-hl-cat="${c.key}" aria-pressed="${pressed}">${c.label}</button>`;
                    }).join('');
                    const hlProvHtml = hlData.is_provisional === true
                        ? '<p class="sp-provisional-note">※暫定記録のため、確定後に内容が変わる場合があります</p>'
                        : '';
                    const hlSectionEl = document.createElement('section');
                    hlSectionEl.className = 'mc-section-block sp-hl-section';
                    hlSectionEl.setAttribute('aria-label', 'チームハイライト');
                    hlSectionEl.innerHTML = `
                        <div class="sp-head-row">
                            <div class="sp-head-left">
                                <h3 class="sp-title">チームハイライト</h3>
                                ${hlProvHtml}
                                <div class="sp-hl-cat-tabs" role="group" aria-label="ハイライト種別切替">
                                    ${hlBtnsHtml}
                                </div>
                            </div>
                        </div>
                        <div class="sp-grid"></div>
                    `;
                    targetBoxSec.parentNode.insertBefore(hlSectionEl, targetBoxSec);
                    renderHighlightsGridForCat(hlSectionEl, ACTIVE_HL_CAT);
                }
            }
        });
    }

    function bindDelegatedEvents(body) {
        if (!body || body.dataset.spDelegated === '1') return;
        body.dataset.spDelegated = '1';

        body.addEventListener('click', (e) => {
            const wiaBtn = e.target.closest('[data-sp-open-wia]');
            if (wiaBtn) {
                e.stopPropagation();
                if (typeof window.openWimpactDetailModal === 'function') {
                    window.openWimpactDetailModal();
                }
                return;
            }

            const rankBtn = e.target.closest('[data-sp-rank]');
            if (rankBtn && !rankBtn.disabled) {
                const nextRank = Number(rankBtn.dataset.spRank);
                if (nextRank >= 1 && nextRank <= 3 && nextRank !== ACTIVE_RANK) {
                    ACTIVE_RANK = nextRank;
                    const sec = rankBtn.closest('.sp-section');
                    renderSpotlightGridForRank(sec, ACTIVE_RANK);
                }
                return;
            }

            const hlCatBtn = e.target.closest('[data-sp-hl-cat]');
            if (hlCatBtn) {
                const nextCat = hlCatBtn.dataset.spHlCat;
                if (nextCat && nextCat !== ACTIVE_HL_CAT) {
                    ACTIVE_HL_CAT = nextCat;
                    const sec = hlCatBtn.closest('.sp-hl-section');
                    renderHighlightsGridForCat(sec, ACTIVE_HL_CAT);
                }
                return;
            }

            const hlSaveBtn = e.target.closest('[data-sp-hl-save-id]');
            if (hlSaveBtn) {
                e.preventDefault();
                e.stopPropagation();
                exportHighlightCard(hlSaveBtn.dataset.spHlSaveId, hlSaveBtn);
                return;
            }

            const saveBtn = e.target.closest('[data-sp-save-id]');
            if (saveBtn) {
                e.preventDefault();
                e.stopPropagation();
                exportSpotlightCard(saveBtn.dataset.spSaveId, saveBtn);
                return;
            }

            const playerBtn = e.target.closest('[data-sp-player]');
            if (playerBtn) {
                const pName = playerBtn.dataset.spPlayer;
                if (!pName) return;
                const closeBtn = document.getElementById('mc-modal-close-btn');
                if (closeBtn) closeBtn.click();
                if (typeof window.jumpToPlayerAcrossDivisions === 'function') {
                    window.jumpToPlayerAcrossDivisions(pName);
                }
            }
        });
    }

    function boot() {
        const body = document.getElementById('mc-detail-body');
        if (!body) return;

        bindDelegatedEvents(body);
        const observer = new MutationObserver(() => {
            enhanceMatchDetailBody(body);
        });
        observer.observe(body, { childList: true });
        window.addEventListener('resize', () => syncHeroSnsAndQuarterTable(body));
        window.addEventListener('pageshow', () => syncHeroSnsAndQuarterTable(body));
        enhanceMatchDetailBody(body);
    }

    window.resetSpotlightCache = function () {
        DATA_CACHE = null;
        HIGHLIGHTS_CACHE = null;
        OVERRIDES_CACHE = null;
        LOAD_PROMISE = null;
    };

    window.WLeagueSpotlight = {
        loadAssets: loadSpotlightAssets,
        assignRanks: assignTeamSpotlightRanks,
        getTeamNick: getTeamNick,
        getPostmarkDataUrl: function (topText, bottomText, centerText, isDark) {
            const cacheKey = `twp__${topText || ''}__${bottomText || ''}__${centerText || ''}`;
            const asset = buildPostmarkAsset(topText, bottomText, centerText, cacheKey, Boolean(isDark));
            return (asset && asset.dataUrl) ? asset.dataUrl : '';
        },
        buildMiniSpotlight: function (side, teamFull, sideData, overrideSide, tmpl, ctx, forcedPlayer, usedEndings) {
            const p = forcedPlayer || (Array.isArray(sideData && sideData.players) ? sideData.players[0] : null);
            if (!p) return null;
            const isRank1 = !forcedPlayer || (sideData && Array.isArray(sideData.players) && sideData.players[0] === p) || Boolean(overrideSide && overrideSide.player_id);
            const headline = resolveSpotlightComment(p, tmpl, ctx, usedEndings, overrideSide, isRank1, side);
            const rawTeamHex = resolveRawTeamColor(teamFull).main;
            const emColorLight = resolveAccessibleAccentColor(rawTeamHex, '#FDFAF6', 4.5);
            const emColorDark = resolveAccessibleAccentColor(rawTeamHex, '#161B22', 4.5);
            return {
                player: p,
                uniformSvg: renderCircularUniformSvg(teamFull, p.no, 24),
                headlineRaw: headline,
                headlineHtml: renderHeadlineHtml(headline, ''),
                emColorLight,
                emColorDark
            };
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
