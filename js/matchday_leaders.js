/**
 * W+ MATCHDAY LEADERS（日別アワード＆PNG画像保存） (js/matchday_leaders.js)
 */
(function () {
    'use strict';

    const DATA_URL = 'data/matchday_awards.json';
    const OVERRIDES_URL = 'data/player_overrides.json';
    const WPLUS_LOGO_LIGHT_SRC = 'img/brand-logo-wplus-light.png';
    const WPLUS_LOGO_DARK_SRC = 'img/brand-logo-wplus-256.png';
    const PAPER_TEXTURE_LIGHT_SRC = 'img/paper-texture-light.png?v=2';
    const PAPER_TEXTURE_ALPHA_FRAME = 0.55;
    const PAPER_TEXTURE_ALPHA_CARD = 0.65;
    let paperTextureImg = null;
    let paperTexturePromise = null;
    const FONT_JP = "'Zen Kaku Gothic New', 'Hiragino Sans', sans-serif";
    const FONT_UI = "'Jost', 'Zen Kaku Gothic New', 'Helvetica Neue', sans-serif";
    const FONT_NUM = "'Jost', 'Zen Kaku Gothic New', 'Helvetica Neue', sans-serif";
    const FONT_SERIF = "'Fraunces', Georgia, serif";
    const FONT_CORMORANT = "'Cormorant Garamond', Georgia, serif";
    const POSTMARK_CACHE = new Map();
    const MATCHDAY_FOOTER_LINES = [
        'DEF: STL+BLK合算 | 6TH: 先発以外の得点 | 2ND: 攻撃リバウンド',
        '上限3名（超過時は効率指標・WIA+で調整）',
        'Wリーグ公式の試合記録を基に、W+がオリジナル基準でピックアップ。'
    ];

    // MATCHDAY LEADERS 限定：外国籍／長名選手短縮辞書（data/player_overrides.json から動的読込）
    let MATCHDAY_NAME_OVERRIDES = {};
    let overridesPromise = null;

    function loadPlayerOverrides(forceReload = false) {
        if (!forceReload && overridesPromise) return overridesPromise;
        if (typeof fetch !== 'function') return Promise.resolve(MATCHDAY_NAME_OVERRIDES);
        overridesPromise = fetch(OVERRIDES_URL, { cache: forceReload ? 'reload' : 'no-cache' })
            .then(res => (res && res.ok ? res.json() : null))
            .then(data => {
                const rawMap = (data && typeof data === 'object' && !Array.isArray(data)
                    && data.matchday_short_names && typeof data.matchday_short_names === 'object'
                    && !Array.isArray(data.matchday_short_names))
                    ? data.matchday_short_names
                    : null;
                if (!rawMap) return MATCHDAY_NAME_OVERRIDES;
                const next = {};
                Object.keys(rawMap).forEach(k => {
                    const normKey = normalizeNameKey(k);
                    const val = String(rawMap[k] || '').trim();
                    if (normKey && val) next[normKey] = val;
                });
                MATCHDAY_NAME_OVERRIDES = next;
                return MATCHDAY_NAME_OVERRIDES;
            })
            .catch(() => MATCHDAY_NAME_OVERRIDES);
        return overridesPromise;
    }

    function normalizeTeamDisplay(value) {
        if (typeof window !== 'undefined' && typeof window.normalizeTeamDisplayText === 'function') {
            return window.normalizeTeamDisplayText(value);
        }
        return String(value ?? '')
            .replace(/[Ａ-Ｚａ-ｚ０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
            .replace(/\u3000+/g, ' ')
            .replace(/ {2,}/g, ' ')
            .trim();
    }

    function applyAwardsDataToDom(data, preserveSelected = false) {
        if (!data || !data.days) return false;
        awardsData = data;
        renderLatestGameDateBadge(awardsData);

        if (typeof document === 'undefined') return true;
        const dateSel = document.getElementById('ma-date-select');
        const dates = awardsData.dates_order || [];
        if (dateSel) {
            const prevVal = preserveSelected ? dateSel.value : '';
            dateSel.innerHTML = dates.map(d => {
                const obj = awardsData.days[d];
                const label = `${formatDotDate(d, obj.dow)}${obj.week ? ' ' + obj.week : ''}`;
                return `<option value="${esc(d)}">${esc(label)}</option>`;
            }).join('');

            const nextVal = (prevVal && awardsData.days[prevVal])
                ? prevVal
                : (awardsData.latest_date || dates[0] || '');
            if (nextVal) dateSel.value = nextVal;
            if (dateSel.value) renderDay(dateSel.value);
        }
        return true;
    }

    async function refreshMatchdayLeaders({ reloadAwards = false, reloadOverrides = false } = {}) {
        const tasks = [];
        if (reloadOverrides) {
            overridesPromise = null;
            tasks.push(loadPlayerOverrides(true));
        }
        let nextAwards = null;
        if (reloadAwards && typeof fetch === 'function') {
            const awardsUrl = `${DATA_URL}?t=${Date.now()}`;
            tasks.push(
                fetch(awardsUrl, { cache: 'no-store' })
                    .then(r => (r && r.ok ? r.json() : null))
                    .then(d => {
                        if (d && d.days) nextAwards = d;
                    })
                    .catch(() => null)
            );
        }
        await Promise.all(tasks);
        if (nextAwards) {
            applyAwardsDataToDom(nextAwards, true);
        } else if (awardsData && typeof document !== 'undefined') {
            const dateSel = document.getElementById('ma-date-select');
            if (dateSel && dateSel.value) renderDay(dateSel.value);
        }
        return MATCHDAY_NAME_OVERRIDES;
    }

    function resetPlayerOverridesCache() {
        overridesPromise = null;
        if (!awardsData) return Promise.resolve(MATCHDAY_NAME_OVERRIDES);
        return refreshMatchdayLeaders({ reloadOverrides: true });
    }

    function resetAwardsCache() {
        return refreshMatchdayLeaders({ reloadAwards: true });
    }

    window.resetMatchdayPlayerOverridesCache = resetPlayerOverridesCache;
    window.resetMatchdayAwardsCache = resetAwardsCache;

    function normalizeNameKey(rawName) {
        return String(rawName ?? '')
            .replace(/\u3000/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function getLeaderDisplayName(rawName) {
        const norm = normalizeNameKey(rawName);
        if (!norm) return '';
        return MATCHDAY_NAME_OVERRIDES[norm] || norm;
    }

    function splitLeaderNameTokens(displayName) {
        const str = String(displayName ?? '').trim();
        if (!str) return [];
        const spaceParts = str.split(/[\s\u3000]+/).filter(Boolean);
        const tokens = [];
        spaceParts.forEach((part) => {
            if (part.includes('・')) {
                const sub = part.split('・').filter(Boolean);
                sub.forEach((s, i) => {
                    tokens.push(i < sub.length - 1 ? `${s}・` : s);
                });
            } else {
                tokens.push(part);
            }
        });
        return tokens;
    }

    function renderTokenizedNameHtml(rawName) {
        const disp = getLeaderDisplayName(rawName);
        const tokens = splitLeaderNameTokens(disp);
        if (!tokens.length) return '';
        return tokens.map(t => `<span class="ma-name-tok">${esc(t)}</span>`).join(' ');
    }

    let awardsData = null;
    let awardsPromise = null;
    let activeMobileDiv = 'premier';
    let exportInFlight = false;

    // チーム一覧 (TEAM_COLORS / FALLBACK_TEAM_COLORS) 準拠のチーム代表カラー
    const LEADER_TEAM_COLORS = {
        'サンフラワーズ': '#D1D13E',
        'レッドウェーブ': '#C8283B',
        'アイリス': '#B82E58',
        'アンテロープス': '#2A7B50',
        'Vマジック': '#C85A8A',
        'サンシャインラビッツ': '#FCE068',
        'クーガーズ': '#3A8972',
        'ウィングス': '#2B7499',
        'コアラーズ': '#B93138',
        'ヴィッキーズ': '#347A9E',
        'クィーンビーズ': '#D7CE42',
        'アランマーレ': '#D06332',
        'BBラビッツ': '#B87824',
        'イーグレッツ': '#FA7058',
        'TOKYO SOLUA': '#247A61'
    };

    const TEAM_BAR_COLOR_CACHE = new Map();

    function resolveRawTeamColor(teamKey, fallbackHex) {
        const t = String(teamKey || '');
        if (!t) return fallbackHex;
        if (typeof window !== 'undefined' && window.TEAM_COLORS && window.TEAM_COLORS[t]) {
            return window.TEAM_COLORS[t];
        }
        if (t.includes('トヨタ自動車') || t.includes('アンテロープス')) return LEADER_TEAM_COLORS['アンテロープス'];
        if (t.includes('富士通') || t.includes('レッドウェーブ')) return LEADER_TEAM_COLORS['レッドウェーブ'];
        if (t.includes('ENEOS') || t.includes('ＥＮＥＯＳ') || t.includes('サンフラワーズ')) return LEADER_TEAM_COLORS['サンフラワーズ'];
        if (t.includes('デンソー') || t.includes('アイリス')) return LEADER_TEAM_COLORS['アイリス'];
        if (t.includes('シャンソン') || t.includes('Vマジック') || t.includes('Ｖマジック')) return LEADER_TEAM_COLORS['Vマジック'];
        if (t.includes('トヨタ紡織') || t.includes('サンシャインラビッツ')) return LEADER_TEAM_COLORS['サンシャインラビッツ'];
        if (t.includes('日立ハイテク') || t.includes('クーガーズ')) return LEADER_TEAM_COLORS['クーガーズ'];
        if (t.includes('アイシン') || t.includes('ウィングス')) return LEADER_TEAM_COLORS['ウィングス'];
        if (t.includes('三菱電機') || t.includes('コアラーズ') || t.includes('コアラ－ズ')) return LEADER_TEAM_COLORS['コアラーズ'];
        if (t.includes('東京羽田') || t.includes('ヴィッキーズ')) return LEADER_TEAM_COLORS['ヴィッキーズ'];
        if (t.includes('山梨') || t.includes('クィーンビーズ')) return LEADER_TEAM_COLORS['クィーンビーズ'];
        if (t.includes('アランマーレ')) return LEADER_TEAM_COLORS['アランマーレ'];
        if (t.includes('新潟') || t.includes('BBラビッツ') || t.includes('ＢＢラビッツ')) return LEADER_TEAM_COLORS['BBラビッツ'];
        if (t.includes('広島') || t.includes('イーグレッツ')) return LEADER_TEAM_COLORS['イーグレッツ'];
        if (t.includes('SMBC') || t.includes('SOLUA')) return LEADER_TEAM_COLORS['TOKYO SOLUA'];
        return fallbackHex;
    }

    function hexToRgb(hex) {
        const m = String(hex || '').replace('#', '').trim();
        const full = m.length === 3 ? m.split('').map(ch => ch + ch).join('') : m;
        const num = parseInt(full, 16);
        if (isNaN(num)) return { r: 100, g: 116, b: 139 };
        return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
    }

    function rgbToHex(r, g, b) {
        const to2 = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0').toUpperCase();
        return `#${to2(r)}${to2(g)}${to2(b)}`;
    }

    function rgbToHsl(r, g, b) {
        const rn = r / 255, gn = g / 255, bn = b / 255;
        const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
        let h = 0, s = 0;
        const l = (max + min) / 2;
        if (max !== min) {
            const d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            switch (max) {
                case rn: h = (gn - bn) / d + (gn < bn ? 6 : 0); break;
                case gn: h = (bn - rn) / d + 2; break;
                case bn: h = (rn - gn) / d + 4; break;
            }
            h /= 6;
        }
        return { h, s, l };
    }

    function hslToRgb(h, s, l) {
        if (s === 0) {
            const v = Math.round(l * 255);
            return { r: v, g: v, b: v };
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
        return {
            r: Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
            g: Math.round(hue2rgb(p, q, h) * 255),
            b: Math.round(hue2rgb(p, q, h - 1 / 3) * 255)
        };
    }

    function relLuminance(rgb) {
        const lin = c => {
            const v = c / 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b);
    }

    function contrastRatio(rgb1, rgb2) {
        const l1 = relLuminance(rgb1);
        const l2 = relLuminance(rgb2);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }

    function resolveLeaderTeamBarColors(teamKey, isDark, fallbackHex = '#D63649') {
        const rawHex = resolveRawTeamColor(teamKey, fallbackHex);
        const cacheKey = `${rawHex}|${isDark ? 'D' : 'L'}`;
        if (TEAM_BAR_COLOR_CACHE.has(cacheKey)) {
            return TEAM_BAR_COLOR_CACHE.get(cacheKey);
        }

        const trackRgb = hexToRgb(isDark ? '#262C36' : '#EDE6DD');
        const baseRgb = hexToRgb(rawHex);
        const hsl = rgbToHsl(baseRgb.r, baseRgb.g, baseRgb.b);
        let l1 = hsl.l;
        let s1 = hsl.s;

        if (isDark) {
            // ダークモード: トラック(#262C36)に対してコントラスト比 >= 3.4 を確保
            if (s1 > 0.05) s1 = Math.max(s1, 0.56);
            while (contrastRatio(hslToRgb(hsl.h, s1, l1), trackRgb) < 3.4 && l1 < 0.72) {
                l1 = Math.min(0.72, l1 + 0.02);
            }
            if (l1 > 0.62) l1 = 0.60; // 3段階の明度ステップ余地を確保
            const c1 = hslToRgb(hsl.h, s1, l1);
            const c2 = hslToRgb(hsl.h, Math.max(0.45, s1 * 0.96), Math.min(0.78, l1 + 0.14));
            const c3 = hslToRgb(hsl.h, Math.max(0.38, s1 * 0.92), Math.min(0.89, l1 + 0.26));
            const res = {
                raw: rawHex,
                seg1: rgbToHex(c1.r, c1.g, c1.b),
                seg2: rgbToHex(c2.r, c2.g, c2.b),
                seg3: rgbToHex(c3.r, c3.g, c3.b)
            };
            TEAM_BAR_COLOR_CACHE.set(cacheKey, res);
            return res;
        }

        // ライトモード: トラック(#EDE6DD)に対して薄すぎる色は濃く補正（コントラスト比 >= 2.4、l1 <= 0.48）
        if (s1 > 0.05) s1 = Math.max(s1, 0.50);
        while ((contrastRatio(hslToRgb(hsl.h, s1, l1), trackRgb) < 2.4 || l1 > 0.48) && l1 > 0.26) {
            l1 = Math.max(0.26, l1 - 0.02);
        }
        const c1 = hslToRgb(hsl.h, s1, l1);
        const l2 = Math.min(0.62, l1 + 0.14);
        const l3 = Math.min(0.73, l1 + 0.26);
        const c2 = hslToRgb(hsl.h, Math.max(0.45, s1 * 0.94), l2);
        const c3 = hslToRgb(hsl.h, Math.max(0.40, s1 * 0.88), l3);
        const res = {
            raw: rawHex,
            seg1: rgbToHex(c1.r, c1.g, c1.b),
            seg2: rgbToHex(c2.r, c2.g, c2.b),
            seg3: rgbToHex(c3.r, c3.g, c3.b)
        };
        TEAM_BAR_COLOR_CACHE.set(cacheKey, res);
        return res;
    }

    function esc(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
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
        if (t.includes('新潟') || t.includes('BBラビッツ')) return { main: '#FC8866', sub: '#3363D1', text: '#3363D1' };
        if (t.includes('東京羽田') || t.includes('ヴィッキーズ')) return { main: '#2C58C1', sub: '#252527', text: '#FFFFFF' };
        if (t.includes('山梨') || t.includes('クィーンビーズ')) return { main: '#D7CE42', sub: '#212123', text: '#212123' };
        if (t.includes('アランマーレ')) return { main: '#FB6359', sub: '#3C4989', text: '#FFFFFF' };
        if (t.includes('三菱電機') || t.includes('コアラーズ')) return { main: '#A01D14', sub: '#2E2A2B', text: '#B4935B' };
        if (t.includes('広島') || t.includes('イーグレッツ')) return { main: '#FA7058', sub: '#6DCCEE', text: '#FFFFFF' };
        if (t.includes('SMBC') || t.includes('SOLUA')) return { main: '#2E5543', sub: '#F5E5B7', text: '#FFFFFF' };
        return { main: '#1E3A8A', sub: '#93C5FD', text: '#FFFFFF' };
    }

    function renderTankUniformSvgHtml(teamName, jerseyNo, size = 54) {
        const c = getUniformColors(teamName);
        const num = String(jerseyNo ?? '').trim();
        const isWhiteText = c.text.toUpperCase() === '#FFFFFF';
        const pipeColor = c.pipe || (isWhiteText ? '#000000' : '#FFFFFF');
        const fs = num.length >= 2 ? 24 : 28;
        const outerRing = (c.sub.toUpperCase() === '#FFFFFF' || c.sub.toUpperCase() === c.main.toUpperCase())
            ? `<path d="M18 8 L24 8 C25 14 39 14 40 8 L46 8 L50 22 C44 24 44 30 50 32 L50 55 C50 57 48 58 46 58 L18 58 C16 58 14 57 14 55 L14 32 C20 30 20 24 14 22 Z" fill="none" stroke="rgba(15,23,42,0.22)" stroke-width="4.2" stroke-linejoin="round"/>`
            : '';
        const strokeAttr = pipeColor === 'none'
            ? ''
            : `stroke="${pipeColor}" stroke-width="2.6" stroke-linejoin="round" paint-order="stroke fill"`;
        const numSvg = num
            ? `<text x="32" y="44" text-anchor="middle" fill="${c.text}" ${strokeAttr} font-family="${FONT_NUM}" font-weight="800" font-size="${fs}">${esc(num)}</text>`
            : '';
        return `<span class="ma-uniform-wrap" style="width:${size}px;height:${size}px;" aria-hidden="true">
            <svg viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" xmlns="http://www.w3.org/2000/svg">
                ${outerRing}
                <path d="M18 8 L24 8 C25 14 39 14 40 8 L46 8 L50 22 C44 24 44 30 50 32 L50 55 C50 57 48 58 46 58 L18 58 C16 58 14 57 14 55 L14 32 C20 30 20 24 14 22 Z"
                      fill="${c.main}" stroke="${c.sub}" stroke-width="3" stroke-linejoin="round"/>
                <line x1="17" y1="31" x2="17" y2="57" stroke="${c.sub}" stroke-width="2.2"/>
                <line x1="47" y1="31" x2="47" y2="57" stroke="${c.sub}" stroke-width="2.2"/>
                <path d="M23.5 8.5 C25 15 39 15 40.5 8.5" stroke="${c.sub}" stroke-width="3.2" fill="none" stroke-linecap="round"/>
                ${numSvg}
            </svg>
        </span>`;
    }

    function renderCircleUniformSvgHtml(teamName, jerseyNo, size = 22) {
        const c = getUniformColors(teamName);
        const num = String(jerseyNo ?? '').trim();
        const isWhiteText = c.text.toUpperCase() === '#FFFFFF';
        const pipeColor = c.pipe || (isWhiteText ? '#000000' : '#FFFFFF');
        const fs = num.length >= 2 ? 27 : 31;
        const outerCircle = (c.sub.toUpperCase() === '#FFFFFF' || c.sub.toUpperCase() === c.main.toUpperCase())
            ? `<circle cx="32" cy="32" r="31" fill="none" stroke="rgba(15,23,42,0.25)" stroke-width="1.5"/>`
            : '';
        const strokeAttr = pipeColor === 'none'
            ? ''
            : `stroke="${pipeColor}" stroke-width="3.0" stroke-linejoin="round" paint-order="stroke fill"`;
        const numSvg = num
            ? `<text x="32" y="44" text-anchor="middle" fill="${c.text}" ${strokeAttr} font-family="${FONT_NUM}" font-weight="800" font-size="${fs}">${esc(num)}</text>`
            : '';
        return `<span class="ma-circle-uniform-wrap" style="width:${size}px;height:${size}px;" aria-hidden="true">
            <svg viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" xmlns="http://www.w3.org/2000/svg">
                ${outerCircle}
                <circle cx="32" cy="32" r="29.5" fill="${c.main}" stroke="${c.sub}" stroke-width="4"/>
                <path d="M20 6.5 L32 17 L44 6.5" stroke="${c.sub}" stroke-width="4" fill="none" stroke-linejoin="round"/>
                ${numSvg}
            </svg>
        </span>`;
    }

    function renderDonutSvgHtml(pct, colorCss, size = 44) {
        const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
        const isLarge = size >= 70;
        const r = isLarge ? 35 : 17;
        const strokeW = isLarge ? 8.5 : 5.5;
        const vb = isLarge ? 88 : 44;
        const c = vb / 2;
        const circ = 2 * Math.PI * r;
        const dash = (clamped / 100) * circ;
        const cls = isLarge ? 'ma-donut-svg is-featured' : 'ma-donut-svg';
        const txtCls = isLarge ? 'ma-donut-pct-txt is-featured' : 'ma-donut-pct-txt';
        const ty = isLarge ? (c + 7) : 25.5;
        return `
            <svg class="${cls}" viewBox="0 0 ${vb} ${vb}" aria-hidden="true">
                <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="var(--ma-bar-track)" stroke-width="${strokeW}"/>
                <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${colorCss}" stroke-width="${strokeW}"
                    stroke-dasharray="${dash.toFixed(2)} ${circ.toFixed(2)}"
                    stroke-linecap="round" transform="rotate(-90 ${c} ${c})"/>
                <text x="${c}" y="${ty}" text-anchor="middle" class="${txtCls}">${clamped}%</text>
            </svg>
        `;
    }

    function formatDotDate(dateSlash, dow) {
        const dot = String(dateSlash || '').replace(/\//g, '.');
        return dow ? `${dot}(${dow})` : dot;
    }

    function formatDotDateOnly(dateSlash) {
        return String(dateSlash || '').replace(/\//g, '.');
    }

    function formatDowSpan(dow) {
        if (!dow) return '';
        if (dow === '日') return '<span class="dow-sun">(日)</span>';
        if (dow === '土') return '<span class="dow-sat">(土)</span>';
        return `(${esc(dow)})`;
    }

    function getScheduleList() {
        if (typeof window === 'undefined') return [];
        const appSched = window.APP_STATE && window.APP_STATE.bundle && Array.isArray(window.APP_STATE.bundle.schedule)
            ? window.APP_STATE.bundle.schedule
            : null;
        if (appSched) return appSched;
        const globalSched = window.W_LEAGUE_BUNDLE && Array.isArray(window.W_LEAGUE_BUNDLE.schedule)
            ? window.W_LEAGUE_BUNDLE.schedule
            : null;
        return globalSched || [];
    }

    function getLatestFinishedScheduleDate() {
        const sched = getScheduleList();
        let latest = '';
        for (let i = 0; i < sched.length; i++) {
            const s = sched[i];
            if (!s || !s['実施済']) continue;
            const d = s['試合日'];
            if (d && d > latest) latest = d;
        }
        return latest;
    }

    function getMainLatestGameDayStatus() {
        if (typeof window !== 'undefined' && typeof window.getLatestGameDayStatus === 'function') {
            try {
                return window.getLatestGameDayStatus();
            } catch (_) {}
        }
        return null;
    }

    function isDateProvisional(dateStr, data) {
        const target = String(dateStr || '').trim();
        if (!target) return false;
        const mainStatus = getMainLatestGameDayStatus();
        if (mainStatus && mainStatus.latestDate === target) {
            return Boolean(mainStatus.isProvisional);
        }
        const src = data || awardsData;
        const dayObj = src && src.days ? src.days[target] : null;
        if (src && src.latest_date === target && src.is_provisional) return true;
        if (dayObj && dayObj.is_provisional) return true;

        const sched = getScheduleList();
        if (sched.length > 0) {
            const dayGames = sched.filter(s => s && s['試合日'] === target);
            if (dayGames.length > 0) {
                const finishedCount = dayGames.filter(s => Boolean(s['実施済'])).length;
                if (finishedCount < dayGames.length) return true;
                if (dayGames.some(s => Boolean(s && s['is_provisional']))) return true;
            }
        }
        return false;
    }

    function renderLatestGameDateBadge(data) {
        const el = document.getElementById('ma-latest-game-date');
        if (!el || !data || !data.latest_date) return;
        const schedLatest = getLatestFinishedScheduleDate();
        if (schedLatest && schedLatest > data.latest_date) {
            el.dataset.provisionalPreview = 'false';
            return;
        }
        const latestObj = data.days && data.days[data.latest_date];
        const parts = String(data.latest_date).split('/');
        const mmdd = parts.length === 3 ? `${parseInt(parts[1], 10)}/${parseInt(parts[2], 10)}` : data.latest_date;
        const dow = latestObj ? latestObj.dow : '';
        const isProvisional = isDateProvisional(data.latest_date, data);
        const provisionalHtml = isProvisional
            ? '<span class="wplus-provisional" tabindex="0" role="note" aria-label="暫定データ（公式確定後に更新されます）" data-tooltip="公式確定後に更新されます">(暫定)</span>'
            : '';
        el.dataset.provisionalPreview = isProvisional ? 'true' : 'false';
        el.innerHTML = `<span class="last-updated-label">試合データ：</span><span class="last-updated-val">${esc(mmdd)}${formatDowSpan(dow)}迄${provisionalHtml}</span>`;
        if (typeof window !== 'undefined' && typeof window.syncHomeLeadersPendingState === 'function') {
            window.syncHomeLeadersPendingState();
        }
    }

    function getSingleTeam(winners) {
        if (!winners || !winners.length) return '';
        const teams = Array.from(new Set(winners.map(w => w.team_short).filter(Boolean)));
        return teams.length === 1 ? teams[0] : '';
    }

    function formatNonZeroBreakdown(items, prefix = '') {
        const parts = (Array.isArray(items) ? items : [])
            .filter(it => Number(it && it.value) > 0)
            .map(it => `${it.label} ${Number(it.value)}`);
        if (!parts.length) return '';
        return `${prefix || ''}${parts.join('・')}`;
    }

    function resolveMvpContext(mvp, aw) {
        const ctx = {
            teamAst: null,
            astSharePct: null,
            teamReb: null,
            rebSharePct: null,
            orb: null,
            drb: null,
            to: null,
            pf: null,
            minSec: null,
            isStarter: null,
            oppShort: null,
            teamScore: null,
            oppScore: null,
            won: null
        };
        if (!mvp) return ctx;

        const targetKey = normalizeNameKey(mvp.player);
        const pmItems = (aw && aw.playmaker && Array.isArray(aw.playmaker.items)) ? aw.playmaker.items : [];
        const pmMatch = pmItems.find(it => normalizeNameKey(it && it.player) === targetKey);
        const scWinners = (aw && aw.second_chance && Array.isArray(aw.second_chance.winners)) ? aw.second_chance.winners : [];
        const scMatch = scWinners.find(it => normalizeNameKey(it && it.player) === targetKey);

        const rawTeamAst = mvp.team_ast ?? (pmMatch ? pmMatch.team_ast : null);
        if (Number(rawTeamAst) > 0) ctx.teamAst = Math.round(Number(rawTeamAst));

        const rawAstShare = mvp.ast_share ?? (pmMatch ? pmMatch.ast_share : null);
        if (rawAstShare !== null && rawAstShare !== undefined && Number.isFinite(Number(rawAstShare))) {
            const val = Number(rawAstShare);
            ctx.astSharePct = Math.max(0, Math.min(100, Math.round(val <= 1 ? val * 100 : val)));
        } else if (ctx.teamAst > 0 && Number.isFinite(Number(mvp.ast))) {
            ctx.astSharePct = Math.max(0, Math.min(100, Math.round((Number(mvp.ast) / ctx.teamAst) * 100)));
        }

        const rawTeamReb = mvp.team_reb ?? null;
        if (Number(rawTeamReb) > 0) ctx.teamReb = Math.round(Number(rawTeamReb));

        const rawRebShare = mvp.reb_share ?? null;
        if (rawRebShare !== null && rawRebShare !== undefined && Number.isFinite(Number(rawRebShare))) {
            const val = Number(rawRebShare);
            ctx.rebSharePct = Math.max(0, Math.min(100, Math.round(val <= 1 ? val * 100 : val)));
        } else if (ctx.teamReb > 0 && Number.isFinite(Number(mvp.reb))) {
            ctx.rebSharePct = Math.max(0, Math.min(100, Math.round((Number(mvp.reb) / ctx.teamReb) * 100)));
        }

        const rawOrb = mvp.orb ?? (scMatch ? scMatch.orb : null);
        if (rawOrb !== null && rawOrb !== undefined && Number.isFinite(Number(rawOrb))) {
            ctx.orb = Math.max(0, Math.round(Number(rawOrb)));
        }
        const rawDrb = mvp.drb ?? (scMatch ? scMatch.drb : null);
        if (rawDrb !== null && rawDrb !== undefined && Number.isFinite(Number(rawDrb))) {
            ctx.drb = Math.max(0, Math.round(Number(rawDrb)));
        }
        const rawTo = mvp.to ?? mvp.tov ?? (pmMatch ? pmMatch.to : null);
        if (rawTo !== null && rawTo !== undefined && Number.isFinite(Number(rawTo))) {
            ctx.to = Math.max(0, Math.round(Number(rawTo)));
        }
        if (mvp.pf !== null && mvp.pf !== undefined && Number.isFinite(Number(mvp.pf))) {
            ctx.pf = Math.max(0, Math.round(Number(mvp.pf)));
        }
        const rawMinSec = mvp.min_sec ?? (scMatch ? scMatch.min_sec : null);
        if (rawMinSec !== null && rawMinSec !== undefined && Number.isFinite(Number(rawMinSec)) && Number(rawMinSec) > 0) {
            ctx.minSec = Math.round(Number(rawMinSec));
        }
        if (typeof mvp.is_starter === 'boolean') {
            ctx.isStarter = mvp.is_starter;
        }
        if (mvp.opp_short) {
            ctx.oppShort = String(mvp.opp_short);
        }
        if (mvp.team_score !== null && mvp.team_score !== undefined && Number.isFinite(Number(mvp.team_score))) {
            ctx.teamScore = Math.round(Number(mvp.team_score));
        }
        if (mvp.opp_score !== null && mvp.opp_score !== undefined && Number.isFinite(Number(mvp.opp_score))) {
            ctx.oppScore = Math.round(Number(mvp.opp_score));
        }
        if (typeof mvp.won === 'boolean') {
            ctx.won = mvp.won;
        }
        return ctx;
    }

    function resolveMvpRoleAccent(role, isPremier, isDark) {
        if (role === 'playmaker') {
            return isDark ? '#38BDF8' : '#0284C7';
        }
        if (role === 'rebounder') {
            return isDark ? '#4ADEAA' : '#2E5E4E';
        }
        return isPremier
            ? (isDark ? '#FB7185' : '#D63649')
            : (isDark ? '#4ADEAA' : '#2E5E4E');
    }

    function formatMinSecJa(minSec) {
        const total = Math.max(0, Math.round(Number(minSec) || 0));
        const m = Math.floor(total / 60);
        const s = total % 60;
        return s === 0 ? `${m}分` : `${m}分${String(s).padStart(2, '0')}秒`;
    }

    function resolveMvpFeaturedDonut(mvp, role, ctx, accentCol) {
        if (!mvp) return null;
        const pts = Number(mvp.pts) || 0;
        const reb = Number(mvp.reb) || 0;
        const ast = Number(mvp.ast) || 0;
        const fgm = Number(mvp.fgm) || 0;
        const fga = Number(mvp.fga) || 0;
        const fgRatio = fga > 0 ? (fgm / fga) : null;
        const isLowFg = fga > 0 && fgRatio !== null && fgRatio < 0.45;
        const fgPct = Number(mvp.fg_pct) || 0;
        const ptsShare = Number(mvp.pts_share) || 0;
        const teamPts = Number(mvp.team_pts ?? (ctx ? ctx.teamScore : 0)) || 0;
        const hasPtsShare = teamPts > 0 && ptsShare > 0;

        const fgDonut = () => ({
            kind: 'fg',
            pct: fgPct,
            val: `${mvp.fgm ?? 0} / ${fga}本`,
            lbl: 'FG成功率',
            col: accentCol
        });
        const ptsShareDonut = () => ({
            kind: 'pts_share',
            pct: ptsShare,
            val: `${pts} / ${mvp.team_pts ?? pts}点`,
            lbl: 'チーム得点シェア',
            col: accentCol
        });
        const fallbackDonut = () => (fga > 0 && (!isLowFg || !hasPtsShare) ? fgDonut() : ptsShareDonut());

        if (role === 'playmaker') {
            if (ctx && ctx.teamAst > 0 && ctx.astSharePct !== null && ctx.astSharePct !== undefined) {
                return {
                    kind: 'ast_share',
                    pct: ctx.astSharePct,
                    val: `${ast} / ${ctx.teamAst}本`,
                    lbl: 'チームASTシェア',
                    col: accentCol
                };
            }
            return fallbackDonut();
        }

        if (role === 'rebounder') {
            if (ctx && ctx.teamReb > 0 && ctx.rebSharePct !== null && ctx.rebSharePct !== undefined) {
                return {
                    kind: 'reb_share',
                    pct: ctx.rebSharePct,
                    val: `${reb} / ${ctx.teamReb}本`,
                    lbl: 'チームREBシェア',
                    col: accentCol
                };
            }
            if (ctx && ctx.orb > 0 && reb > 0) {
                return {
                    kind: 'orb_share',
                    pct: Math.max(0, Math.min(100, Math.round((ctx.orb / reb) * 100))),
                    val: `${ctx.orb} / ${reb}本`,
                    lbl: 'OR割合',
                    col: accentCol
                };
            }
            return fallbackDonut();
        }

        if (fgPct >= 60 && fga >= 6) {
            return fgDonut();
        }
        if (ptsShare >= 30 || (isLowFg && hasPtsShare)) {
            return ptsShareDonut();
        }
        return fallbackDonut();
    }

    function buildMvpReasonData(mvp, role, ctx, featuredKind) {
        if (!mvp) {
            return { kicker: 'MVPの決め手', badges: [], headline: '', subline: '', chips: [] };
        }
        const pts = Number(mvp.pts) || 0;
        const reb = Number(mvp.reb) || 0;
        const ast = Number(mvp.ast) || 0;
        const stl = Number(mvp.stl) || 0;
        const blk = Number(mvp.blk) || 0;
        const fgm = Number(mvp.fgm) || 0;
        const fga = Number(mvp.fga) || 0;
        const fgPctRaw = fga > 0 ? (fgm / fga) : null;
        const hasGoodFg = fga >= 4 && fgPctRaw !== null && fgPctRaw >= 0.45;
        const fgPct = Number(mvp.fg_pct) || (fgPctRaw !== null ? Math.round(fgPctRaw * 100) : 0);
        const ptsShare = Number(mvp.pts_share) || 0;
        const isLoss = Boolean(ctx && ctx.won === false);

        const badges = [];
        if (ctx && ctx.isStarter === false) {
            badges.push({ kind: 'bench', text: 'ベンチ出場' });
        }
        if (ctx && ctx.oppShort && ctx.teamScore !== null && ctx.oppScore !== null) {
            const wl = ctx.won === false ? 'L' : 'W';
            badges.push({ kind: 'game', text: `vs ${ctx.oppShort} ${wl} ${ctx.teamScore}-${ctx.oppScore}` });
        }

        const minSec = ctx ? ctx.minSec : null;
        let headline = '';
        if (role === 'playmaker') {
            if (minSec > 0) {
                const per40 = (ast / (minSec / 60) * 40).toFixed(1);
                headline = `${formatMinSecJa(minSec)}で${ast}AST、40分換算${per40}本`;
            } else {
                headline = `${ast}アシストでゲームを牽引`;
            }
        } else if (role === 'rebounder') {
            if (minSec > 0) {
                const per40 = (reb / (minSec / 60) * 40).toFixed(1);
                headline = `${formatMinSecJa(minSec)}で${reb}REB、40分換算${per40}本`;
            } else {
                headline = `${reb}リバウンドでゴール下を支配`;
            }
        } else if (role === 'balanced') {
            if (ast >= 10) {
                headline = `${pts}得点・${ast}アシストのダブルダブル`;
            } else if (reb >= 10) {
                headline = `${pts}得点・${reb}リバウンドのダブルダブル`;
            } else {
                headline = `${pts}得点・${ast}アシストを記録`;
            }
        } else {
            if (hasGoodFg && ptsShare > 0) {
                headline = `FG ${fgm}/${fga}で${pts}得点（チーム得点の${ptsShare}%）`;
            } else if (hasGoodFg) {
                headline = `FG ${fgm}/${fga}で${pts}得点を記録`;
            } else if (stl >= 5) {
                headline = `${pts}得点・${stl}スティールの攻守で躍動`;
            } else if (stl >= 3) {
                headline = `${pts}得点・${stl}スティールで攻守に存在感`;
            } else if (ptsShare > 0) {
                headline = `${pts}得点（チーム得点の${ptsShare}%）`;
            } else {
                headline = `${pts}得点でチームを牽引`;
            }
        }

        let subline = '';
        if (role === 'playmaker') {
            const toVal = ctx ? ctx.to : null;
            const lowTo = toVal !== null && (toVal <= 1 || (toVal > 0 && ast / toVal >= 4));
            if (lowTo && minSec > 0 && minSec <= 24 * 60) {
                const mins = Math.floor(minSec / 60);
                const secs = minSec % 60;
                const minLabel = secs === 0 ? `${mins}分` : `${mins}分強`;
                subline = `少ないミスと${minLabel}の出場で試合を支配`;
            } else if (lowTo) {
                subline = '少ないミスで攻撃を組み立て、チームオフェンスを牽引';
            } else {
                subline = '的確なパスワークで味方の得点を次々と創出';
            }
        } else if (role === 'rebounder') {
            if (ctx && ctx.orb >= 4) {
                subline = `オフェンスリバウンド${ctx.orb}本を含む働きで流れを引き寄せた`;
            } else {
                subline = '粘り強いリバウンドでセカンドチャンスと守備を支えた';
            }
        } else if (role === 'balanced') {
            subline = ast >= 8
                ? '得点とゲームメイクの両面でチームオフェンスを牽引'
                : '得点とリバウンドの両輪で攻守に安定した存在感を発揮';
        } else {
            if (!hasGoodFg && stl >= 3) {
                if (ast >= 4) {
                    subline = isLoss
                        ? `${stl}スティールの激しい守備と${ast}ASTで試合を牽引`
                        : `${stl}スティールの守備と${ast}ASTで勝利に貢献`;
                } else if (reb >= 5) {
                    subline = isLoss
                        ? `${stl}スティールの激しい守備と${reb}REBで攻守に奮闘`
                        : `${stl}スティールの守備と${reb}REBで勝利に貢献`;
                } else if (blk >= 2) {
                    subline = `${stl}スティール・${blk}BLKの堅守で存在感を発揮`;
                } else {
                    subline = isLoss
                        ? `${stl}スティールの激しい守備で流れを引き寄せた`
                        : `${stl}スティールの守備から流れを引き寄せ勝利に貢献`;
                }
            } else if (stl >= 4 && pts >= 20) {
                subline = `${stl}スティールの激しい守備からリズムを作り得点を量産`;
            } else if (stl >= 4) {
                subline = isLoss
                    ? `${stl}スティールの激しい守備と${ast >= 4 ? `${ast}AST` : `${pts}得点`}で試合を牽引`
                    : `${stl}スティールの守備と${ast >= 4 ? `${ast}AST` : `${pts}得点`}で勝利に貢献`;
            } else if (blk >= 3) {
                subline = `${blk}ブロックの守備の要としても機能し攻守で圧倒`;
            } else if (hasGoodFg && fgPct >= 65 && fga >= 6) {
                subline = `高い決定力（FG ${fgPct}%）でチームオフェンスを牽引`;
            } else if (hasGoodFg) {
                subline = isLoss
                    ? '勝負どころでの得点力でチームオフェンスを牽引'
                    : '勝負どころでの確実な得点力でチームの勝利に貢献';
            } else if (ast >= 4) {
                subline = isLoss
                    ? `${ast}アシストのゲームメイクでチームを牽引`
                    : `${ast}アシストのゲームメイクでチームの勝利に貢献`;
            } else if (reb >= 6) {
                subline = isLoss
                    ? `${reb}リバウンドの働きで攻守に粘り強く貢献`
                    : `${reb}リバウンドの働きで攻守にわたり勝利に貢献`;
            } else if (blk >= 2) {
                subline = `${blk}ブロックの守備でも存在感を発揮し攻守で貢献`;
            } else if (ctx && ctx.isStarter === false) {
                subline = isLoss
                    ? 'ベンチからの出場で積極的なプレーを見せ流れを作った'
                    : 'ベンチからの出場で流れを変えチームの勝利に貢献';
            } else if (ctx && ctx.to !== null && ctx.to <= 1) {
                subline = isLoss
                    ? 'ミスの少ない堅実なプレーでチームを支えた'
                    : 'ミスの少ない堅実なプレーでチームの勝利に貢献';
            } else {
                subline = isLoss
                    ? '攻守にわたる積極的なプレーでチームを牽引'
                    : '攻守にわたる積極的なプレーでチームの勝利に貢献';
            }
        }

        const chips = [];
        const pushChip = (text, muted = false) => {
            if (text && chips.length < 4) chips.push({ text, muted });
        };

        if (role === 'playmaker') {
            if (ctx && ctx.to !== null) {
                if (ctx.to === 0) {
                    pushChip('TO 0（ミスなし）');
                } else {
                    pushChip(`TO ${ctx.to}（A/TO ${(ast / ctx.to).toFixed(1)}）`);
                }
            }
            if (ctx && ctx.pf !== null) pushChip(`PF ${ctx.pf}`);
            if (stl >= 1) pushChip(`STL ${stl}`);
            else if (blk >= 1) pushChip(`BLK ${blk}`);
            if (fga > 0) pushChip(`FG ${fgm}/${fga}`, fga <= 5 || fgPct < 45);
        } else if (role === 'rebounder') {
            if (featuredKind !== 'reb_share' && ctx && ctx.rebSharePct !== null) {
                pushChip(`REBシェア ${ctx.rebSharePct}%`);
            } else if (ctx && ctx.orb > 0) {
                pushChip(`ORB ${ctx.orb}`);
            }
            if (ctx && ctx.drb > 0) pushChip(`DRB ${ctx.drb}`);
            if (blk >= 1) pushChip(`BLK ${blk}`);
            else if (stl >= 1) pushChip(`STL ${stl}`);
            if (fga > 0) pushChip(`FG ${fgm}/${fga}`, fga <= 5 || fgPct < 45);
        } else {
            const isLowFg = fga > 0 && fgPctRaw !== null && fgPctRaw < 0.45;
            if (role === 'scorer' && isLowFg && featuredKind === 'pts_share') {
                if (stl >= 1) pushChip(`STL ${stl}`);
                if (blk >= 1) pushChip(`BLK ${blk}`);
                if (minSec > 0) pushChip(`出場 ${formatMinSecJa(minSec)}`);
                if (chips.length < 4 && ctx && ctx.to !== null && ctx.to === 0 && ast >= 5) {
                    pushChip('TO 0（ミスなし）');
                }
                if (chips.length < 4 && ctx && ctx.orb >= 3) {
                    pushChip(`ORB ${ctx.orb}`);
                }
            } else {
                if (featuredKind === 'fg' && ptsShare > 0) {
                    pushChip(`チーム得点シェア ${ptsShare}%`);
                } else if (featuredKind !== 'fg' && fga > 0 && !isLowFg) {
                    pushChip(`FG成功率 ${fgPct}%`);
                }
                if (minSec > 0) pushChip(`出場 ${formatMinSecJa(minSec)}`);
                if (stl >= 1) pushChip(`STL ${stl}`);
                if (blk >= 1) pushChip(`BLK ${blk}`);
                if (chips.length < 4 && ctx && ctx.to !== null && ctx.to === 0 && ast >= 5) {
                    pushChip('TO 0（ミスなし）');
                }
                if (chips.length < 4 && ctx && ctx.orb >= 3) {
                    pushChip(`ORB ${ctx.orb}`);
                }
            }
        }

        return {
            badges,
            headline,
            subline,
            chips: chips.slice(0, 4)
        };
    }

    function classifyMvpRole(mvp, ctx) {
        if (!mvp) return 'scorer';
        const pts = Number(mvp.pts) || 0;
        const reb = Number(mvp.reb) || 0;
        const ast = Number(mvp.ast) || 0;
        const astSharePct = (ctx && ctx.astSharePct !== null && ctx.astSharePct !== undefined) ? ctx.astSharePct : 0;

        if ((ast >= 7 && pts <= 14) || (ast > pts && ast >= 4) || (pts <= 8 && ast >= 6) || (ast >= 7 && astSharePct >= 30 && pts < 16)) {
            return 'playmaker';
        }
        if (reb >= 10 && pts < 14) {
            return 'rebounder';
        }
        if ((pts >= 12 && ast >= 10) || (pts >= 12 && reb >= 10 && pts < 22) || (pts >= 14 && pts < 22 && ast >= 8)) {
            return 'balanced';
        }
        return 'scorer';
    }

    function toMvpStatInt(v) {
        if (v === null || v === undefined || v === '') return null;
        const n = Number(v);
        return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
    }

    function resolveMvpHeroStats(mvp, role = 'scorer') {
        if (!mvp) return [];
        const pts = toMvpStatInt(mvp.pts);
        const reb = toMvpStatInt(mvp.reb);
        const ast = toMvpStatInt(mvp.ast);

        if (role === 'playmaker') {
            return [{ key: 'ast', label: 'アシスト', value: ast ?? 0, emphasis: 'accent' }];
        }
        if (role === 'rebounder') {
            return [{ key: 'reb', label: 'リバウンド', value: reb ?? 0, emphasis: 'accent' }];
        }
        return [{ key: 'pts', label: '得点', value: pts ?? 0, emphasis: 'accent' }];
    }

    function resolveMvpSubStatsLine(mvp, role = 'scorer') {
        if (!mvp) return '';
        const pts = toMvpStatInt(mvp.pts);
        const reb = toMvpStatInt(mvp.reb);
        const ast = toMvpStatInt(mvp.ast);
        const parts = [];
        if (role === 'playmaker') {
            if (pts !== null) parts.push(`${pts}得点`);
            if (reb !== null) parts.push(`${reb}REB`);
        } else if (role === 'rebounder') {
            if (pts !== null) parts.push(`${pts}得点`);
            if (ast !== null) parts.push(`${ast}AST`);
        } else {
            if (reb !== null) parts.push(`${reb}REB`);
            if (ast !== null) parts.push(`${ast}AST`);
        }
        return parts.join('・');
    }

    function formatMvpFactLine(mvp, role, ctx) {
        if (!mvp) return '';
        const pts = Number(mvp.pts) || 0;
        const reb = Number(mvp.reb) || 0;
        const ast = Number(mvp.ast) || 0;
        const fgm = Number(mvp.fgm) || 0;
        const fga = Number(mvp.fga) || 0;

        if (role === 'playmaker') {
            if (ctx && ctx.teamAst > 0 && ctx.astSharePct !== null && ctx.astSharePct !== undefined) {
                return `${ast}アシストでチームASTの${ctx.astSharePct}%を記録`;
            }
            if (reb > 0) {
                return `${ast}アシスト・${reb}リバウンドでゲームを牽引`;
            }
            return `${ast}アシストでゲームを牽引`;
        }

        if (role === 'rebounder') {
            if (ctx && ctx.orb > 0) {
                return `${reb}リバウンド（うちOR ${ctx.orb}本）でゴール下を支配`;
            }
            if (pts > 0) {
                return `${reb}リバウンド・${pts}得点でゴール下を支配`;
            }
            return `${reb}リバウンドでゴール下を支配`;
        }

        if (role === 'balanced') {
            if (ast >= 10) {
                return `${pts}得点・${ast}アシストのダブルダブルを記録`;
            }
            if (reb >= 10) {
                return `${pts}得点・${reb}リバウンドのダブルダブルを記録`;
            }
            return `${pts}得点・${ast}アシストを記録`;
        }

        const rawFact = String(mvp.fact_line || '').replace(/。+\s*$/, '').trim();
        if (rawFact && !(fga === 0 && rawFact.includes('FG 0/0'))) {
            return rawFact;
        }
        return fga > 0 ? `FG ${fgm}/${fga}で${pts}得点を記録` : `${pts}得点を記録`;
    }

    function resolveMvpDonuts(mvp, role, ctx, accentCol, tealCol) {
        if (!mvp) return [];
        const pts = Number(mvp.pts) || 0;
        const reb = Number(mvp.reb) || 0;
        const ast = Number(mvp.ast) || 0;
        const fgDonut = (col) => ({
            kind: 'fg',
            pct: Number(mvp.fg_pct) || 0,
            val: `${mvp.fgm ?? 0} / ${mvp.fga ?? 0}本`,
            lbl: 'FG成功率',
            col
        });
        const ptsShareDonut = (col) => ({
            kind: 'pts_share',
            pct: Number(mvp.pts_share) || 0,
            val: `${pts} / ${mvp.team_pts ?? pts}点`,
            lbl: 'チーム得点シェア',
            col
        });

        if (role === 'playmaker') {
            const first = (ctx && ctx.teamAst > 0 && ctx.astSharePct !== null && ctx.astSharePct !== undefined)
                ? {
                    kind: 'ast_share',
                    pct: ctx.astSharePct,
                    val: `${ast} / ${ctx.teamAst}本`,
                    lbl: 'チームASTシェア',
                    col: accentCol
                }
                : fgDonut(accentCol);

            let second;
            if (ctx && ctx.teamReb > 0 && ctx.rebSharePct !== null && ctx.rebSharePct !== undefined) {
                second = {
                    kind: 'reb_share',
                    pct: ctx.rebSharePct,
                    val: `${reb} / ${ctx.teamReb}本`,
                    lbl: 'チームREBシェア',
                    col: tealCol
                };
            } else {
                second = first.kind === 'fg' ? ptsShareDonut(tealCol) : fgDonut(tealCol);
            }
            return [first, second];
        }

        if (role === 'rebounder') {
            let first;
            if (ctx && ctx.teamReb > 0 && ctx.rebSharePct !== null && ctx.rebSharePct !== undefined) {
                first = {
                    kind: 'reb_share',
                    pct: ctx.rebSharePct,
                    val: `${reb} / ${ctx.teamReb}本`,
                    lbl: 'チームREBシェア',
                    col: accentCol
                };
            } else if (ctx && ctx.orb > 0 && reb > 0) {
                first = {
                    kind: 'orb_share',
                    pct: Math.max(0, Math.min(100, Math.round((ctx.orb / reb) * 100))),
                    val: `${ctx.orb} / ${reb}本`,
                    lbl: 'OR割合',
                    col: accentCol
                };
            } else {
                first = fgDonut(accentCol);
            }
            const second = first.kind === 'fg' ? ptsShareDonut(tealCol) : fgDonut(tealCol);
            return [first, second];
        }

        return [fgDonut(accentCol), ptsShareDonut(tealCol)];
    }

    function shouldStackPair(leftItems, rightItems) {
        const l = Array.isArray(leftItems) ? leftItems : [];
        const r = Array.isArray(rightItems) ? rightItems : [];
        return l.length >= 3 || r.length >= 3 || Math.abs(l.length - r.length) >= 2;
    }

    /**
     * 6部門（SCORER → 3PT → PLAYMAKER → 2ND → DEF → 6TH）を段階に応じて行グループ化する。
     * stage 0: 固定ペア (0,1), (2,3), (4,5) で shouldStackPair により 1列/2列を切替
     * stage 1: 1〜2名部門同士を優先ペアリングし、3名以上は単独1列
     * stage 2: 全3行×2列化（3名部門同士を優先ペアリングし高さを最小化）
     */
    function groupAwardCategories(cats, stage) {
        const list = Array.isArray(cats) ? cats : [];
        const rows = [];
        if (stage === 0) {
            for (let i = 0; i < list.length; i += 2) {
                const a = list[i];
                const b = list[i + 1];
                if (!b) {
                    rows.push({ cells: [a], stacked: true });
                } else if (shouldStackPair(a.items, b.items)) {
                    rows.push({ cells: [a], stacked: true });
                    rows.push({ cells: [b], stacked: true });
                } else {
                    rows.push({ cells: [a, b], stacked: false });
                }
            }
            return rows;
        }
        if (stage === 1) {
            const used = new Set();
            for (let i = 0; i < list.length; i++) {
                if (used.has(i)) continue;
                const a = list[i];
                const aLen = a.items.length;
                if (aLen >= 3) {
                    used.add(i);
                    rows.push({ cells: [a], stacked: true });
                    continue;
                }
                let partnerIdx = -1;
                for (let j = i + 1; j < list.length; j++) {
                    if (used.has(j)) continue;
                    const b = list[j];
                    if (b.items.length < 3 && !shouldStackPair(a.items, b.items)) {
                        partnerIdx = j;
                        break;
                    }
                }
                used.add(i);
                if (partnerIdx >= 0) {
                    used.add(partnerIdx);
                    rows.push({ cells: [a, list[partnerIdx]], stacked: false });
                } else {
                    rows.push({ cells: [a], stacked: true });
                }
            }
            return rows;
        }
        // stage 2: 全3行×2列（3名以上同士を優先ペアリングして高さを抑えつつ元順序を尊重）
        const indexed = list.map((item, idx) => ({ item, idx }));
        const heavy = indexed.filter(x => x.item.items.length >= 3);
        const light = indexed.filter(x => x.item.items.length < 3);
        const pairs = [];
        while (heavy.length >= 2) {
            const p1 = heavy.shift();
            const p2 = heavy.shift();
            pairs.push({ minIdx: Math.min(p1.idx, p2.idx), cells: [p1.item, p2.item], stacked: false });
        }
        if (heavy.length === 1) {
            const p1 = heavy.shift();
            if (light.length > 0) {
                // 元位置に最も近い軽量部門とペアにする
                let bestIdx = 0;
                let bestDist = Math.abs(light[0].idx - p1.idx);
                for (let k = 1; k < light.length; k++) {
                    const d = Math.abs(light[k].idx - p1.idx);
                    if (d < bestDist) {
                        bestDist = d;
                        bestIdx = k;
                    }
                }
                const p2 = light.splice(bestIdx, 1)[0];
                const ordered = p1.idx < p2.idx ? [p1.item, p2.item] : [p2.item, p1.item];
                pairs.push({ minIdx: Math.min(p1.idx, p2.idx), cells: ordered, stacked: false });
            } else {
                pairs.push({ minIdx: p1.idx, cells: [p1.item], stacked: true });
            }
        }
        while (light.length >= 2) {
            const p1 = light.shift();
            const p2 = light.shift();
            pairs.push({ minIdx: Math.min(p1.idx, p2.idx), cells: [p1.item, p2.item], stacked: false });
        }
        if (light.length === 1) {
            const p1 = light.shift();
            pairs.push({ minIdx: p1.idx, cells: [p1.item], stacked: true });
        }
        pairs.sort((a, b) => a.minIdx - b.minIdx);
        return pairs.map(p => ({ cells: p.cells, stacked: p.stacked }));
    }

    /**
     * グルーピング結果から論理高さを概算する（Web側・Canvas初期判定共通）。
     */
    function estimateAwardRowsHeight(rows, compactMode) {
        const lineH = compactMode ? 20 : 23;
        const barH = compactMode ? 21 : 24;
        const rowPad = compactMode ? 28 : 36;
        return rows.reduce((sum, row) => {
            const maxItems = Math.max(...row.cells.map(c => Math.max(1, c.items.length)));
            const maxBars = Math.max(...row.cells.map(c => Math.max(1, c.items.length)));
            return sum + rowPad + maxItems * lineH + maxBars * barH;
        }, 0);
    }

    function determineWebAwardLayout(cats) {
        const baseOverhead = 440; // header + mvp + footer + margins 概算
        const limitH = 906;       // 680px幅における 3:4 上限
        const s0 = groupAwardCategories(cats, 0);
        if (baseOverhead + estimateAwardRowsHeight(s0, false) <= limitH) {
            return { stage: 0, rows: s0 };
        }
        const s1 = groupAwardCategories(cats, 1);
        if (baseOverhead + estimateAwardRowsHeight(s1, false) <= limitH) {
            return { stage: 1, rows: s1 };
        }
        return { stage: 2, rows: groupAwardCategories(cats, 2) };
    }

    function splitRowValParts(val) {
        const s = String(val ?? '');
        const m = s.match(/^([^\d+-]*?(?:3P[^\d+-]*)?)([+-]?\d+(?:\.\d+)?)(.*)$/);
        if (!m) return { matched: false, raw: s, pre: '', num: '', suf: '' };
        return { matched: true, raw: s, pre: m[1] || '', num: m[2] || '', suf: m[3] || '' };
    }

    function formatRowValHtml(val, isEmpty) {
        if (isEmpty) return esc(val);
        const p = splitRowValParts(val);
        if (!p.matched) return esc(p.raw);
        const pre = p.pre ? `<span class="ma-val-unit">${esc(p.pre)}</span>` : '';
        const num = `<span class="ma-val-num">${esc(p.num)}</span>`;
        const suf = p.suf ? `<span class="ma-val-unit">${esc(p.suf)}</span>` : '';
        return `${pre}${num}${suf}`;
    }

    const CAT_TWO_TONE_MAP = {
        'TOP SCORER': [{ text: 'TOP ', accent: false }, { text: 'SCORER', accent: true }],
        '3PT LEADER': [{ text: '3PT', accent: true }, { text: ' LEADER', accent: false }],
        'PLAYMAKER': [{ text: 'PLAY', accent: true }, { text: 'MAKER', accent: false }],
        'SECOND CHANCE': [{ text: 'SECOND', accent: true }, { text: ' CHANCE', accent: false }],
        'BEST DEFENDER': [{ text: 'BEST ', accent: false }, { text: 'DEFENDER', accent: true }],
        'BEST SIXTH PLAYER': [{ text: 'BEST ', accent: false }, { text: 'SIXTH PLAYER', accent: true }]
    };

    function splitCatTwoTone(cat) {
        return CAT_TWO_TONE_MAP[cat] || [{ text: String(cat || ''), accent: true }];
    }

    function buildRowInnerHtml({ cat, bodyHtml, val, isEmpty, isCompact, barsHtml }) {
        const compactCls = isCompact ? ' is-compact-list' : '';
        const catHtml = splitCatTwoTone(cat)
            .map(seg => `<span class="${seg.accent ? 'ma-row-cat-accent' : 'ma-row-cat-base'}">${esc(seg.text)}</span>`)
            .join('');
        return `
            <div class="ma-row-top">
                <span class="ma-row-cat">${catHtml}</span>
            </div>
            <div class="ma-row-bottom">
                <div class="ma-row-winners${compactCls}">${bodyHtml}</div>
                <div class="ma-row-val${isEmpty ? ' is-empty' : ''}">${formatRowValHtml(val, isEmpty)}</div>
            </div>
            ${barsHtml ? `<div class="ma-bars-wrap">${barsHtml}</div>` : ''}
        `;
    }

    function buildMvpVisualData(mvp, aw, divKey, options) {
        if (!mvp) {
            return { role: 'scorer', bodyHtml: '', reasonData: null, featuredDonut: null };
        }
        const isPremier = divKey !== 'future';
        const isDark = (options && options.isDark !== undefined)
            ? Boolean(options.isDark)
            : (typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark');
        const mvpCtx = resolveMvpContext(mvp, aw || {});
        const mvpRole = classifyMvpRole(mvp, mvpCtx);
        const mvpRoleAccentCss = resolveMvpRoleAccent(mvpRole, isPremier, isDark);
        const featuredDonut = resolveMvpFeaturedDonut(mvp, mvpRole, mvpCtx, mvpRoleAccentCss);
        const reasonData = buildMvpReasonData(mvp, mvpRole, mvpCtx, featuredDonut ? featuredDonut.kind : '');

        if (!reasonData || !featuredDonut) {
            return { role: mvpRole, bodyHtml: '', reasonData, featuredDonut };
        }

        const reasonBadgesHtml = reasonData.badges.length
            ? `<div class="ma-mvp-reason-head">${reasonData.badges.map(b => `<span class="ma-mvp-reason-badge is-${esc(b.kind)}">${esc(b.text)}</span>`).join('')}</div>`
            : '';
        const reasonChipsHtml = reasonData.chips.length
            ? `<div class="ma-mvp-chips">${reasonData.chips.map(ch => `<span class="ma-mvp-chip${ch.muted ? ' is-muted' : ''}">${esc(ch.text)}</span>`).join('')}</div>`
            : '';
        const bodyHtml = `
                <div class="ma-mvp-body-grid">
                    <div class="ma-mvp-reason-card">
                        ${reasonBadgesHtml}
                        <div class="ma-mvp-reason-headline">${esc(reasonData.headline)}</div>
                        <div class="ma-mvp-reason-sub">${esc(reasonData.subline)}</div>
                        ${reasonChipsHtml}
                    </div>
                    <div class="ma-mvp-donut-card">
                        ${renderDonutSvgHtml(featuredDonut.pct, featuredDonut.col, 88)}
                        <div class="ma-mvp-donut-meta">
                            <span class="ma-mvp-donut-val">${esc(featuredDonut.val)}</span>
                            <span class="ma-mvp-donut-lbl">${esc(featuredDonut.lbl)}</span>
                        </div>
                    </div>
                </div>`;

        return {
            role: mvpRole,
            bodyHtml,
            reasonData,
            featuredDonut
        };
    }

    function buildDivisionCardHtml(divKey, dayObj) {
        const divData = dayObj[divKey];
        const isPremier = divKey === 'premier';
        const divLabel = isPremier ? 'PREMIER' : 'FUTURE';
        const activeCls = divKey === activeMobileDiv ? ' is-mobile-active' : '';
        const dateDot = formatDotDate(dayObj.date, dayObj.dow);

        if (!divData || !divData.games_count) {
            return `
                <div class="ma-card-shell is-${divKey}${activeCls}" data-div="${divKey}">
                    <div class="ma-empty-card">${divLabel}：この日の試合はありません</div>
                </div>
            `;
        }

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const fallbackAccent = isPremier ? (isDark ? '#FB7185' : '#D63649') : (isDark ? '#4ADEAA' : '#2E5E4E');
        const buildBarSegsHtml = (segs, barCols) => {
            const cols = [barCols.seg1, barCols.seg2, barCols.seg3];
            return segs.map((s, idx) =>
                `<div class="ma-bar-seg" style="flex:${s.pct} 1 0%;background:${cols[idx % cols.length]}"></div>`
            ).join('');
        };

        const aw = divData.awards || {};
        const mvp = aw.mvp;
        const mvpDispName = mvp ? getLeaderDisplayName(mvp.player) : '';
        const mvpLongCls = mvpDispName.length >= 11 ? ' is-long-name' : '';

        const mvpVisual = mvp ? buildMvpVisualData(mvp, aw, divKey, { isDark }) : null;
        const mvpRole = mvpVisual ? mvpVisual.role : 'scorer';
        const heroStats = mvp ? resolveMvpHeroStats(mvp, mvpRole) : [];
        const mvpSubStatsLine = mvp ? resolveMvpSubStatsLine(mvp, mvpRole) : '';
        const heroMetricsHtml = heroStats.map((st) => {
            const roleCls = st.emphasis === 'accent'
                ? 'is-accent'
                : (st.emphasis === 'sub' ? 'is-sub-accent' : 'is-neutral');
            return `
                        <div class="ma-metric-col">
                            <span class="ma-metric-num ${roleCls}">${st.value}</span>
                            <span class="ma-metric-lbl">${esc(st.label)}</span>
                        </div>`;
        }).join('');
        const mvpBodyHtml = mvpVisual ? mvpVisual.bodyHtml : '';

        const heroHtml = mvp ? `
            <div class="ma-mvp-box" data-mvp-role="${mvpRole}">
                <div class="ma-mvp-head">
                    <span class="ma-mvp-tag">★ MATCHDAY MVP</span>
                    <span class="ma-mvp-wia">WIA+ ${Number(mvp.wia_plus).toFixed(1)}</span>
                </div>
                <div class="ma-mvp-top">
                    <div class="ma-mvp-identity">
                        ${renderTankUniformSvgHtml(mvp.team || mvp.team_short, mvp.jersey, 66)}
                        <div class="ma-mvp-left">
                            <div class="ma-mvp-name-row">
                                <div class="ma-mvp-name${mvpLongCls}" data-ma-player="${esc(mvp.player)}">${renderTokenizedNameHtml(mvp.player)}</div>
                                <div class="ma-mvp-team">${esc(normalizeTeamDisplay(mvp.team_short))}</div>
                            </div>
                            ${mvpSubStatsLine ? `<div class="ma-mvp-sub-stats">${esc(mvpSubStatsLine)}</div>` : ''}
                        </div>
                    </div>
                    <div class="ma-mvp-metrics">
                        ${heroMetricsHtml}
                        <div class="ma-metric-col is-wia-mobile">
                            <span class="ma-metric-num is-wia">${Number(mvp.wia_plus).toFixed(1)}</span>
                            <span class="ma-metric-lbl">WIA+</span>
                        </div>
                    </div>
                </div>
                ${mvpBodyHtml}
            </div>
        ` : '';

        const renderWinnerNameHtml = (rawName) => {
            const disp = getLeaderDisplayName(rawName);
            const longCls = disp.length >= 10 ? ' is-long-name' : '';
            return `<span class="ma-winner-name${longCls}" data-ma-player="${esc(rawName)}">${renderTokenizedNameHtml(rawName)}</span>`;
        };

        const renderWinnerItemHtml = (w) =>
            `<div class="ma-winner-item">${renderCircleUniformSvgHtml(w.team_short, w.jersey, 22)}<span class="ma-winner-text">${renderWinnerNameHtml(w.player)}<span class="ma-winner-sub">${esc(normalizeTeamDisplay(w.team_short))}</span></span></div>`;

        // 1. TOP SCORER
        const scorer = aw.scorer;
        const scorerWinners = scorer && Array.isArray(scorer.winners) ? scorer.winners.slice(0, 3) : [];
        const scorerBody = scorerWinners.length ? scorerWinners.map(renderWinnerItemHtml).join('') : '<div class="ma-row-empty">該当なし</div>';
        const scorerBars = scorerWinners.length ? scorerWinners.map(w => {
            const pct = Math.max(0, Math.min(100, Number(w.pts_share) || 0));
            const prefix = scorerWinners.length > 1 ? `${esc(getLeaderDisplayName(w.player).split(/[\s・]/)[0])} ` : '';
            const barCols = resolveLeaderTeamBarColors(w.team_short, isDark, fallbackAccent);
            return `
                <div class="ma-bar-item">
                    <div class="ma-bar-meta">
                        <span>${prefix}チーム得点の ${pct}%</span>
                        <span>${w.pts}/${w.team_pts || w.pts}点</span>
                    </div>
                    <div class="ma-bar-track"><div class="ma-bar-fill" style="width:${pct}%;background:${barCols.seg1}"></div></div>
                </div>
            `;
        }).join('') : '';

        // 2. 3PT LEADER
        const shooter = aw.shooter;
        const shooterWinners = shooter && Array.isArray(shooter.winners) ? shooter.winners.slice(0, 3) : [];
        const shooterBody = shooterWinners.length ? shooterWinners.map(renderWinnerItemHtml).join('') : '<div class="ma-row-empty">該当なし</div>';
        const shooterBars = shooterWinners.length ? shooterWinners.map(w => {
            const pct = Math.max(0, Math.min(100, Number(w.tp_pct) || 0));
            const prefix = shooterWinners.length > 1 ? `${esc(getLeaderDisplayName(w.player).split(/[\s・]/)[0])} ` : '';
            const barCols = resolveLeaderTeamBarColors(w.team_short, isDark, fallbackAccent);
            return `
                <div class="ma-bar-item">
                    <div class="ma-bar-meta">
                        <span>${prefix}3P成功率</span>
                        <span>${w.tpm}/${w.tpa} (${pct}%)</span>
                    </div>
                    <div class="ma-bar-track"><div class="ma-bar-fill" style="width:${pct}%;background:${barCols.seg1}"></div></div>
                </div>
            `;
        }).join('') : '';

        // 6部門を定義順（SCORER → 3PT → PLAYMAKER → 2ND → DEF → 6TH）で構築し共通グルーピングを適用
        const defender = aw.defender;
        const defenderWinners = defender && Array.isArray(defender.winners) ? defender.winners.slice(0, 3) : [];
        const defenderBody = defenderWinners.length ? defenderWinners.map(renderWinnerItemHtml).join('') : '<div class="ma-row-empty">該当なし</div>';
        const defenderBars = defenderWinners.length ? defenderWinners.map(w => {
            const tot = Math.max(1, Number(w.stocks) || (w.stl + w.blk) || 1);
            const stlPct = Math.round((w.stl / tot) * 100);
            const blkPct = 100 - stlPct;
            const prefix = defenderWinners.length > 1 ? `${esc(getLeaderDisplayName(w.player).split(/[\s・]/)[0])} ` : '';
            const bdText = formatNonZeroBreakdown([
                { label: 'STL', value: w.stl },
                { label: 'BLK', value: w.blk }
            ], prefix);
            const barCols = resolveLeaderTeamBarColors(w.team_short, isDark, fallbackAccent);
            const segs = [
                w.stl > 0 ? { pct: stlPct } : null,
                w.blk > 0 ? { pct: blkPct } : null
            ].filter(Boolean);
            return `
                <div class="ma-bar-item">
                    <div class="ma-bar-meta">
                        <span>${bdText}</span>
                        <span>計${w.stocks}本</span>
                    </div>
                    <div class="ma-bar-track">${buildBarSegsHtml(segs, barCols)}</div>
                </div>
            `;
        }).join('') : '';

        const sixth = aw.sixth;
        const sixthWinners = sixth && Array.isArray(sixth.winners) ? sixth.winners.slice(0, 3) : [];
        const sixthBody = sixthWinners.length ? sixthWinners.map(renderWinnerItemHtml).join('') : '<div class="ma-row-empty">該当なし</div>';
        const sixthBars = sixthWinners.length ? sixthWinners.map(w => {
            const tot = Math.max(1, Number(w.pts) || 1);
            const p2 = Number(w.pts_2p) || 0;
            const p3 = Number(w.pts_3p) || 0;
            const pft = Number(w.pts_ft) || 0;
            const w2 = Math.round((p2 / tot) * 100);
            const w3 = Math.round((p3 / tot) * 100);
            const wft = Math.max(0, 100 - w2 - w3);
            const prefix = sixthWinners.length > 1 ? `${esc(getLeaderDisplayName(w.player).split(/[\s・]/)[0])} ` : '';
            const bdText = formatNonZeroBreakdown([
                { label: '2P', value: p2 },
                { label: '3P', value: p3 },
                { label: 'FT', value: pft }
            ], prefix);
            const barCols = resolveLeaderTeamBarColors(w.team_short, isDark, fallbackAccent);
            const segs = [
                p2 > 0 ? { pct: w2 } : null,
                p3 > 0 ? { pct: w3 } : null,
                pft > 0 ? { pct: wft } : null
            ].filter(Boolean);
            return `
                <div class="ma-bar-item">
                    <div class="ma-bar-meta">
                        <span>${bdText}</span>
                        <span>シェア ${w.pts_share ?? 0}%</span>
                    </div>
                    <div class="ma-bar-track">${buildBarSegsHtml(segs, barCols)}</div>
                </div>
            `;
        }).join('') : '';

        const pm = aw.playmaker;
        const pmItems = pm && Array.isArray(pm.items) ? pm.items.slice(0, 3) : [];
        const pmBody = pmItems.length ? pmItems.map(renderWinnerItemHtml).join('') : '<div class="ma-row-empty">該当なし</div>';
        const pmBars = pmItems.length ? pmItems.map(w => {
            const ast = Number(w.ast) || 0;
            const teamAst = Number(w.team_ast) || ast || 1;
            const astPct = Math.max(0, Math.min(100, Math.round((Number(w.ast_share) || 0) * 100)));
            const prefix = pmItems.length > 1 ? `${esc(getLeaderDisplayName(w.player).split(/[\s・]/)[0])} ` : '';
            const noToPill = Number(w.to) === 0 ? '<span class="ma-no-to-pill">ターンオーバーなし</span>' : '';
            const barCols = resolveLeaderTeamBarColors(w.team_short, isDark, fallbackAccent);
            return `
                <div class="ma-bar-item">
                    <div class="ma-bar-meta">
                        <span>${prefix}チームASTの ${astPct}%${noToPill}</span>
                        <span>${ast}/${teamAst}本</span>
                    </div>
                    <div class="ma-bar-track"><div class="ma-bar-fill" style="width:${astPct}%;background:${barCols.seg1}"></div></div>
                </div>
            `;
        }).join('') : '';

        const sc = aw.second_chance;
        const scWinners = sc && Array.isArray(sc.winners) ? sc.winners.slice(0, 3) : [];
        const scBody = scWinners.length ? scWinners.map(renderWinnerItemHtml).join('') : '<div class="ma-row-empty">該当なし</div>';
        const scBars = scWinners.length ? scWinners.map(w => {
            const orb = Number(w.orb) || 0;
            const drb = Number(w.drb) || 0;
            const reb = Number(w.reb) || (orb + drb);
            const tot = Math.max(1, reb);
            const orbPct = Math.round((orb / tot) * 100);
            const drbPct = 100 - orbPct;
            const prefix = scWinners.length > 1 ? `${esc(getLeaderDisplayName(w.player).split(/[\s・]/)[0])} ` : '';
            const bdText = formatNonZeroBreakdown([
                { label: 'ORB', value: orb },
                { label: 'DRB', value: drb }
            ], prefix);
            const barCols = resolveLeaderTeamBarColors(w.team_short, isDark, fallbackAccent);
            const segs = [
                orb > 0 ? { pct: orbPct } : null,
                drb > 0 ? { pct: drbPct } : null
            ].filter(Boolean);
            return `
                <div class="ma-bar-item">
                    <div class="ma-bar-meta">
                        <span>${bdText}</span>
                        <span>計${reb}本</span>
                    </div>
                    <div class="ma-bar-track">${buildBarSegsHtml(segs, barCols)}</div>
                </div>
            `;
        }).join('') : '';

        const webCats = [
            { cat: 'TOP SCORER', items: scorerWinners, bodyHtml: scorerBody, val: scorer ? scorer.value_label : '該当なし', isEmpty: !scorer, barsHtml: scorerBars },
            { cat: '3PT LEADER', items: shooterWinners, bodyHtml: shooterBody, val: shooter ? shooter.value_label : '該当なし', isEmpty: !shooter, barsHtml: shooterBars },
            { cat: 'PLAYMAKER', items: pmItems, bodyHtml: pmBody, val: pm ? pm.value_label : '該当なし', isEmpty: !pm, barsHtml: pmBars },
            { cat: 'SECOND CHANCE', items: scWinners, bodyHtml: scBody, val: sc ? sc.value_label : '該当なし', isEmpty: !sc, barsHtml: scBars },
            { cat: 'BEST DEFENDER', items: defenderWinners, bodyHtml: defenderBody, val: defender ? defender.value_label : '該当なし', isEmpty: !defender, barsHtml: defenderBars },
            { cat: 'BEST SIXTH PLAYER', items: sixthWinners, bodyHtml: sixthBody, val: sixth ? sixth.value_label : '該当なし', isEmpty: !sixth, barsHtml: sixthBars }
        ];
        const webLayout = determineWebAwardLayout(webCats);
        const categoriesHtml = webLayout.rows.map((row, rIdx) => {
            const isLast = rIdx === webLayout.rows.length - 1;
            const stackedCls = row.cells.length === 1 ? ' is-stacked' : '';
            const lastCls = isLast ? ' is-bottom-row' : '';
            const cellsHtml = row.cells.map(cell => `
                <div class="ma-duo-top-cell">
                    ${buildRowInnerHtml({
                        cat: cell.cat,
                        bodyHtml: cell.bodyHtml,
                        val: cell.val,
                        isEmpty: cell.isEmpty,
                        isCompact: cell.items.length >= 3,
                        barsHtml: cell.barsHtml
                    })}
                </div>
            `).join('');
            return `<div class="ma-duo-top-grid${stackedCls}${lastCls}">${cellsHtml}</div>`;
        }).join('');

        return `
            <div class="ma-card-shell is-${divKey}${activeCls}" data-div="${divKey}">
                <div class="ma-capture-area" data-ma-capture="${divKey}">
                    <div class="ma-card-head-top">
                        <div class="ma-card-eyebrow">
                            <span class="ma-card-eyebrow-div">W ${divLabel}</span>
                            <span class="ma-card-eyebrow-title"><span class="ma-card-eyebrow-bar"></span>MATCHDAY LEADERS</span>
                        </div>
                        <span class="ma-card-date">${esc(dateDot)} <span class="ma-card-date-games">全${divData.games_count}試合</span></span>
                    </div>
                    ${heroHtml}
                    ${categoriesHtml}
                    <div class="ma-card-bottom">
                        <div class="ma-card-footer">
                            ${MATCHDAY_FOOTER_LINES.map(line => `<div>${esc(line)}</div>`).join('')}
                        </div>
                        <div class="ma-save-footer" data-html2canvas-ignore="true">
                            <button type="button" class="ma-save-img-btn" data-ma-save-div="${divKey}" data-ma-save-date="${esc(dayObj.date)}" aria-label="${divLabel} マッチデーリーダーズを画像として保存">
                                <svg class="ma-save-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                                    <polyline points="7 10 12 15 17 10"/>
                                    <line x1="12" y1="15" x2="12" y2="3"/>
                                </svg>
                                <span class="ma-save-label">画像として保存</span>
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    function syncHeroBoxHeights() {
        const boxes = Array.from(document.querySelectorAll('#ma-grid .ma-mvp-box'));
        if (!boxes.length) return;
        boxes.forEach(b => { b.style.minHeight = ''; });
        if (window.matchMedia && window.matchMedia('(min-width: 900px)').matches && boxes.length >= 2) {
            const maxH = Math.max(...boxes.map(b => b.getBoundingClientRect().height));
            if (maxH > 0) {
                boxes.forEach(b => { b.style.minHeight = `${Math.ceil(maxH)}px`; });
            }
        }
    }

    function renderPendingCardHtml() {
        return `
            <div class="ma-pending-card" role="status" aria-live="polite">
                <div class="ma-pending-title">公式記録の確定を待っています</div>
                <p class="ma-pending-sub">対象日の全試合の公式記録が確定次第、MATCHDAY LEADERS を公開します。</p>
            </div>
        `;
    }

    function isHomeAwardsPendingForDate(dateStr, data) {
        const mainStatus = getMainLatestGameDayStatus();
        if (mainStatus && mainStatus.isProvisional) {
            const latestAwardsDate = (data && data.latest_date) ? String(data.latest_date) : '';
            if (!dateStr || dateStr === latestAwardsDate || (mainStatus.latestDate && dateStr >= mainStatus.latestDate)) {
                return true;
            }
        }
        return isDateProvisional(dateStr, data);
    }

    function renderDay(dateStr) {
        if (!awardsData || !awardsData.days || !awardsData.days[dateStr]) return;
        const dayObj = awardsData.days[dateStr];
        const gridEl = document.getElementById('ma-grid');
        if (!gridEl) return;

        const mobileTabsEl = document.querySelector('#home-awards-section .ma-mobile-tabs');
        if (isHomeAwardsPendingForDate(dateStr, awardsData)) {
            if (mobileTabsEl) mobileTabsEl.hidden = true;
            gridEl.innerHTML = renderPendingCardHtml();
            return;
        }

        if (mobileTabsEl) mobileTabsEl.hidden = false;
        gridEl.innerHTML = buildDivisionCardHtml('premier', dayObj) + buildDivisionCardHtml('future', dayObj);
        requestAnimationFrame(syncHeroBoxHeights);
    }

    function syncMatchdayLeadersStatus() {
        if (!awardsData) {
            const mainStatus = getMainLatestGameDayStatus();
            if (mainStatus && mainStatus.isProvisional && typeof document !== 'undefined') {
                const mobileTabsEl = document.querySelector('#home-awards-section .ma-mobile-tabs');
                const gridEl = document.getElementById('ma-grid');
                if (mobileTabsEl) mobileTabsEl.hidden = true;
                if (gridEl) gridEl.innerHTML = renderPendingCardHtml();
            }
            return;
        }
        renderLatestGameDateBadge(awardsData);
        const dateSel = typeof document !== 'undefined' ? document.getElementById('ma-date-select') : null;
        if (dateSel && dateSel.value) {
            renderDay(dateSel.value);
        }
    }

    if (typeof window !== 'undefined') {
        window.syncMatchdayLeadersStatus = syncMatchdayLeadersStatus;
    }

    function syncMobileTabs() {
        document.querySelectorAll('.ma-mobile-tab').forEach(btn => {
            btn.classList.toggle('is-active', btn.dataset.div === activeMobileDiv);
        });
        document.querySelectorAll('.ma-card-shell').forEach(card => {
            card.classList.toggle('is-mobile-active', card.dataset.div === activeMobileDiv);
        });
    }

    // -------------------------------------------------------------------------
    // 消印スタンプ生成（spotlight.js 準拠・PNG保存時のみ描画）
    // -------------------------------------------------------------------------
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

    function getPostmarkAsset(divLabel, dateDotOnly, isDark) {
        const key = `${divLabel}__${dateDotOnly}__${isDark ? 'D' : 'L'}`;
        if (POSTMARK_CACHE.has(key)) return POSTMARK_CACHE.get(key);

        const w = 310;
        const h = 230;
        const cx = 115;
        const cy = 115;
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const octx = off.getContext('2d');
        const inkColor = isDark ? '#CBD5E1' : '#475569';

        octx.strokeStyle = inkColor;
        octx.fillStyle = inkColor;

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

        octx.lineWidth = 1.3;
        octx.beginPath();
        octx.moveTo(cx - 52, cy - 16);
        octx.lineTo(cx + 52, cy - 16);
        octx.moveTo(cx - 52, cy + 16);
        octx.lineTo(cx + 52, cy + 16);
        octx.stroke();

        octx.font = `700 16px ${FONT_UI}`;
        drawArcText(octx, 'W League', cx, cy, 70, false);
        octx.font = `700 14.5px ${FONT_UI}`;
        drawArcText(octx, divLabel, cx, cy, 71, true);

        octx.font = `700 18px ${FONT_UI}`;
        octx.textAlign = 'center';
        octx.textBaseline = 'middle';
        octx.fillText(dateDotOnly, cx, cy + 1);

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

        const asset = { canvas: off };
        POSTMARK_CACHE.set(key, asset);
        return asset;
    }

    function loadBrandLogoImage(isDark) {
        return new Promise((resolve) => {
            const img = new Image();
            let settled = false;
            const timer = setTimeout(() => {
                if (!settled) { settled = true; resolve(null); }
            }, 2000);
            img.onload = () => {
                if (!settled) { settled = true; clearTimeout(timer); resolve(img); }
            };
            img.onerror = () => {
                if (!settled) { settled = true; clearTimeout(timer); resolve(null); }
            };
            img.src = isDark ? WPLUS_LOGO_DARK_SRC : WPLUS_LOGO_LIGHT_SRC;
        });
    }

    function loadPaperTextureImage() {
        if (paperTextureImg && paperTextureImg.naturalWidth > 0 && paperTextureImg.naturalHeight > 0) {
            return Promise.resolve(paperTextureImg);
        }
        if (paperTexturePromise) return paperTexturePromise;
        if (typeof Image !== 'function') return Promise.resolve(null);

        paperTexturePromise = new Promise((resolve) => {
            const img = new Image();
            let settled = false;
            const timer = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    paperTexturePromise = null;
                    resolve(null);
                }
            }, 2500);
            img.onload = () => {
                if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                        paperTextureImg = img;
                        resolve(img);
                    } else {
                        paperTexturePromise = null;
                        resolve(null);
                    }
                }
            };
            img.onerror = () => {
                if (!settled) {
                    settled = true;
                    clearTimeout(timer);
                    paperTexturePromise = null;
                    resolve(null);
                }
            };
            img.src = PAPER_TEXTURE_LIGHT_SRC;
        });
        return paperTexturePromise;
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

    function drawJerseyCanvas(c, x, y, w, h, teamFull, no, isDark) {
        const col = getUniformColors(teamFull);
        const num = String(no == null ? '' : no).trim();
        const isWhiteText = col.text.toUpperCase() === '#FFFFFF';
        const pipeColor = col.pipe || (isWhiteText ? '#000000' : '#FFFFFF');
        const needsOuterRing = isDark || (col.sub.toUpperCase() === '#FFFFFF' || col.sub.toUpperCase() === col.main.toUpperCase());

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

        c.beginPath();
        c.moveTo(17, 31);
        c.lineTo(17, 56.5);
        c.moveTo(47, 31);
        c.lineTo(47, 56.5);
        c.strokeStyle = col.sub;
        c.lineWidth = 2.0;
        c.stroke();

        c.beginPath();
        c.moveTo(23.5, 8.5);
        c.bezierCurveTo(25, 15, 39, 15, 40.5, 8.5);
        c.strokeStyle = col.sub;
        c.lineWidth = 3.0;
        c.lineCap = 'round';
        c.stroke();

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

    function drawCircularUniformCanvas(c, cx, cy, r, teamFull, no, isDark) {
        const col = getUniformColors(teamFull);
        const s = r / 32;
        const num = String(no == null ? '' : no).trim();
        const isWhiteText = col.text.toUpperCase() === '#FFFFFF';
        const pipeColor = col.pipe || (isWhiteText ? '#000000' : '#FFFFFF');

        c.save();
        c.translate(cx - 32 * s, cy - 32 * s);
        c.scale(s, s);

        if (isDark || col.sub.toUpperCase() === '#FFFFFF' || col.sub.toUpperCase() === col.main.toUpperCase()) {
            c.beginPath();
            c.arc(32, 32, 31, 0, Math.PI * 2);
            c.strokeStyle = isDark ? 'rgba(230, 237, 243, 0.4)' : 'rgba(15, 23, 42, 0.25)';
            c.lineWidth = 1.8;
            c.stroke();
        }

        c.beginPath();
        c.arc(32, 32, 29.5, 0, Math.PI * 2);
        c.fillStyle = col.main;
        c.fill();
        c.strokeStyle = col.sub;
        c.lineWidth = 4;
        c.stroke();

        c.beginPath();
        c.moveTo(20, 6.5);
        c.lineTo(32, 17);
        c.lineTo(44, 6.5);
        c.strokeStyle = col.sub;
        c.lineWidth = 4;
        c.lineJoin = 'round';
        c.stroke();

        if (num) {
            const fs = num.length >= 2 ? 24 : 28;
            c.font = `800 ${fs}px ${FONT_NUM}`;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.lineJoin = 'round';
            if (pipeColor !== 'none') {
                c.strokeStyle = pipeColor;
                c.lineWidth = 2.8;
                c.strokeText(num, 32, 36);
            }
            c.fillStyle = col.text;
            c.fillText(num, 32, 36);
        }

        c.restore();
    }

    // -------------------------------------------------------------------------
    // PNG 画像生成（ネイティブ Canvas 描画 + 共有/保存）
    // -------------------------------------------------------------------------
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

    function isMobileEnvironment() {
        return Boolean(
            (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
            /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
            window.Capacitor
        );
    }

    function showExportFallbackModal(dataUrl, filename) {
        let backdrop = document.getElementById('ma-export-modal-backdrop');
        if (!backdrop) {
            backdrop = document.createElement('div');
            backdrop.id = 'ma-export-modal-backdrop';
            backdrop.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(1,4,9,0.78);display:flex;align-items:center;justify-content:center;padding:16px;';
            backdrop.innerHTML = `
                <div style="background:var(--fc-bg-card,#FDFAF6);color:var(--fc-ink,#151F33);border-radius:12px;max-width:460px;width:100%;padding:16px;box-shadow:0 12px 32px rgba(0,0,0,0.35);">
                    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
                        <strong style="font-size:calc(15px * var(--w-font-scale, 1));">MATCHDAY LEADERS 画像</strong>
                        <button type="button" id="ma-export-close" style="border:1px solid var(--fc-border,#E5DED6);background:transparent;color:inherit;border-radius:6px;padding:4px 10px;cursor:pointer;font-size:calc(13px * var(--w-font-scale, 1));">閉じる</button>
                    </div>
                    <p style="font-size:calc(12px * var(--w-font-scale, 1));margin:0 0 10px;color:var(--fc-ink-muted,#56637A);">画像を長押し（PCは右クリック）して保存してください。</p>
                    <img id="ma-export-modal-img" alt="W+ Matchday Leaders" style="width:100%;height:auto;border-radius:8px;display:block;" />
                </div>
            `;
            document.body.appendChild(backdrop);
            const close = () => { backdrop.style.display = 'none'; };
            backdrop.querySelector('#ma-export-close').addEventListener('click', close);
            backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
        }
        const img = backdrop.querySelector('#ma-export-modal-img');
        img.src = dataUrl;
        img.setAttribute('data-filename', filename);
        backdrop.style.display = 'flex';
    }

    function drawRoundRect(ctx, x, y, w, h, r) {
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

    function wrapCanvasText(ctx, text, maxWidth) {
        const chars = Array.from(String(text || ''));
        const lines = [];
        let cur = '';
        for (const ch of chars) {
            if (ctx.measureText(cur + ch).width > maxWidth && cur) {
                lines.push(cur);
                cur = ch;
            } else {
                cur += ch;
            }
        }
        if (cur) lines.push(cur);
        return lines;
    }

    function wrapCanvasTokens(ctx, rawName, maxWidth) {
        const disp = getLeaderDisplayName(rawName);
        const tokens = splitLeaderNameTokens(disp);
        if (!tokens.length) return [];
        const lines = [];
        let cur = '';
        for (const tok of tokens) {
            const sep = cur && !cur.endsWith('・') ? ' ' : '';
            const candidate = cur ? `${cur}${sep}${tok}` : tok;
            if (ctx.measureText(candidate).width <= maxWidth) {
                cur = candidate;
            } else if (!cur) {
                // 単一トークン自体が maxWidth を超える場合のみ文字単位フォールバック
                const broken = wrapCanvasText(ctx, tok, maxWidth);
                lines.push(...broken.slice(0, -1));
                cur = broken[broken.length - 1] || '';
            } else {
                lines.push(cur);
                if (ctx.measureText(tok).width <= maxWidth) {
                    cur = tok;
                } else {
                    const broken = wrapCanvasText(ctx, tok, maxWidth);
                    lines.push(...broken.slice(0, -1));
                    cur = broken[broken.length - 1] || '';
                }
            }
        }
        if (cur) lines.push(cur);
        return lines;
    }

    async function renderAwardsCanvas(divKey, dayObj) {
        if (document.fonts && document.fonts.ready) {
            try { await document.fonts.ready; } catch (_) { /* ignore */ }
        }
        const divData = dayObj[divKey];
        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const isPremier = divKey === 'premier';
        const divLabel = isPremier ? 'PREMIER' : 'FUTURE';
        const [logoImg, paperImg] = await Promise.all([
            loadBrandLogoImage(isDark),
            isDark ? Promise.resolve(null) : loadPaperTextureImage()
        ]);

        const pal = isDark ? {
            bg: '#161B22',
            subtle: '#1E242C',
            mvpBg: '#1E242C',
            card: '#161B22',
            border: '#30363D',
            hairlineTop: '#30363D',
            hairlineBottom: 'transparent',
            barTrack: '#262C36',
            ink: '#F0F6FC',
            eyebrow: '#A5B1BF',
            sub: '#C9D1D9',
            muted: '#8F9AA8',
            accent: isPremier ? '#FB7185' : '#4ADEAA',
            gold: '#FBBF24',
            teal: '#A5B1BF',
            amber: '#FBBF24',
            slate: '#64748B',
            vbar: 'rgba(230, 237, 243, 0.35)'
        } : {
            bg: '#FAF9F6',
            subtle: '#F8F7F4',
            mvpBg: '#FBF9F5',
            card: '#FFFFFF',
            border: 'rgba(72, 66, 56, 0.16)',
            hairlineTop: 'rgba(72, 66, 56, 0.18)',
            hairlineBottom: 'rgba(255, 255, 255, 0.72)',
            barTrack: '#ECEAE3',
            ink: '#182936',
            eyebrow: '#263844',
            sub: 'rgba(24, 41, 54, 0.78)',
            muted: '#3E4756',
            accent: isPremier ? '#8C343A' : '#2E5E4E',
            gold: '#182936',
            teal: '#182936',
            amber: '#182936',
            slate: '#3E4756',
            vbar: 'rgba(24, 41, 54, 0.35)'
        };

        const drawDebossHairline = (x1, ly, x2) => {
            c.save();
            c.setLineDash([]);
            c.lineWidth = 1;
            c.strokeStyle = pal.hairlineTop;
            c.beginPath();
            c.moveTo(x1, ly + 0.5);
            c.lineTo(x2, ly + 0.5);
            c.stroke();
            if (pal.hairlineBottom && pal.hairlineBottom !== 'transparent') {
                c.strokeStyle = pal.hairlineBottom;
                c.beginPath();
                c.moveTo(x1, ly + 1.5);
                c.lineTo(x2, ly + 1.5);
                c.stroke();
            }
            c.restore();
        };

        const aw = divData.awards || {};
        const scorerWinners = aw.scorer && Array.isArray(aw.scorer.winners) ? aw.scorer.winners.slice(0, 3) : [];
        const shooterWinners = aw.shooter && Array.isArray(aw.shooter.winners) ? aw.shooter.winners.slice(0, 3) : [];
        const defenderWinners = aw.defender && Array.isArray(aw.defender.winners) ? aw.defender.winners.slice(0, 3) : [];
        const sixthWinners = aw.sixth && Array.isArray(aw.sixth.winners) ? aw.sixth.winners.slice(0, 3) : [];

        const assignStackPalette = (rawSegs, barCols) => {
            const cols = [barCols.seg1, barCols.seg2, barCols.seg3];
            return rawSegs.filter(s => s.pct > 0).map((s, idx) => ({
                pct: s.pct,
                col: cols[idx % cols.length]
            }));
        };

        const pm = aw.playmaker;
        const pmItems = pm && Array.isArray(pm.items) ? pm.items.slice(0, 3) : [];
        const sc = aw.second_chance;
        const scWinners = sc && Array.isArray(sc.winners) ? sc.winners.slice(0, 3) : [];

        const canvasCats = [
            {
                cat: 'TOP SCORER',
                items: scorerWinners,
                compact: false,
                lines: scorerWinners.map(w => ({ name: getLeaderDisplayName(w.player), sub: normalizeTeamDisplay(w.team_short), jersey: w.jersey })),
                bars: scorerWinners.map(w => {
                    const barCols = resolveLeaderTeamBarColors(w.team_short, isDark, pal.accent);
                    return {
                        left: (scorerWinners.length > 1 ? getLeaderDisplayName(w.player).split(/[\s・]/)[0] + ' ' : '') + `チーム得点の ${w.pts_share ?? 0}%`,
                        right: `${w.pts}/${w.team_pts || w.pts}点`,
                        segs: [{ pct: w.pts_share ?? 0, col: barCols.seg1 }]
                    };
                }),
                val: aw.scorer ? aw.scorer.value_label : '該当なし'
            },
            {
                cat: '3PT LEADER',
                items: shooterWinners,
                compact: false,
                lines: shooterWinners.map(w => ({ name: getLeaderDisplayName(w.player), sub: normalizeTeamDisplay(w.team_short), jersey: w.jersey })),
                bars: shooterWinners.map(w => {
                    const barCols = resolveLeaderTeamBarColors(w.team_short, isDark, pal.accent);
                    return {
                        left: (shooterWinners.length > 1 ? getLeaderDisplayName(w.player).split(/[\s・]/)[0] + ' ' : '') + '3P成功率',
                        right: `${w.tpm}/${w.tpa} (${w.tp_pct ?? 0}%)`,
                        segs: [{ pct: w.tp_pct ?? 0, col: barCols.seg1 }]
                    };
                }),
                val: aw.shooter ? aw.shooter.value_label : '該当なし'
            },
            {
                cat: 'PLAYMAKER',
                items: pmItems,
                compact: pmItems.length >= 3,
                lines: pmItems.map(w => ({ name: getLeaderDisplayName(w.player), sub: normalizeTeamDisplay(w.team_short), jersey: w.jersey })),
                bars: pmItems.map(w => {
                    const ast = Number(w.ast) || 0;
                    const teamAst = Number(w.team_ast) || ast || 1;
                    const astPct = Math.max(0, Math.min(100, Math.round((Number(w.ast_share) || 0) * 100)));
                    const pref = pmItems.length > 1 ? getLeaderDisplayName(w.player).split(/[\s・]/)[0] + ' ' : '';
                    const barCols = resolveLeaderTeamBarColors(w.team_short, isDark, pal.accent);
                    return {
                        left: `${pref}チームASTの ${astPct}%`,
                        badge: Number(w.to) === 0 ? 'ターンオーバーなし' : '',
                        right: `${ast}/${teamAst}本`,
                        segs: [{ pct: astPct, col: barCols.seg1 }]
                    };
                }),
                val: pm ? pm.value_label : '該当なし'
            },
            {
                cat: 'SECOND CHANCE',
                items: scWinners,
                compact: scWinners.length >= 3,
                lines: scWinners.map(w => ({ name: getLeaderDisplayName(w.player), sub: normalizeTeamDisplay(w.team_short), jersey: w.jersey })),
                bars: scWinners.map(w => {
                    const orb = Number(w.orb) || 0;
                    const drb = Number(w.drb) || 0;
                    const reb = Number(w.reb) || (orb + drb);
                    const tot = Math.max(1, reb);
                    const orbPct = Math.round((orb / tot) * 100);
                    const pref = scWinners.length > 1 ? getLeaderDisplayName(w.player).split(/[\s・]/)[0] + ' ' : '';
                    const barCols = resolveLeaderTeamBarColors(w.team_short, isDark, pal.accent);
                    return {
                        left: formatNonZeroBreakdown([
                            { label: 'ORB', value: orb },
                            { label: 'DRB', value: drb }
                        ], pref),
                        right: `計${reb}本`,
                        isStacked: true,
                        segs: assignStackPalette([
                            { pct: orb > 0 ? orbPct : 0 },
                            { pct: drb > 0 ? (100 - orbPct) : 0 }
                        ], barCols)
                    };
                }),
                val: sc ? sc.value_label : '該当なし'
            },
            {
                cat: 'BEST DEFENDER',
                items: defenderWinners,
                compact: Boolean(defenderWinners.length >= 3),
                lines: defenderWinners.map(w => ({ name: getLeaderDisplayName(w.player), sub: normalizeTeamDisplay(w.team_short), jersey: w.jersey })),
                bars: defenderWinners.map(w => {
                    const tot = Math.max(1, Number(w.stocks) || (w.stl + w.blk) || 1);
                    const stlPct = Math.round((w.stl / tot) * 100);
                    const barCols = resolveLeaderTeamBarColors(w.team_short, isDark, pal.accent);
                    return {
                        left: formatNonZeroBreakdown([
                            { label: 'STL', value: w.stl },
                            { label: 'BLK', value: w.blk }
                        ], defenderWinners.length > 1 ? getLeaderDisplayName(w.player).split(/[\s・]/)[0] + ' ' : ''),
                        right: `計${w.stocks}本`,
                        isStacked: true,
                        segs: assignStackPalette([
                            { pct: w.stl > 0 ? stlPct : 0 },
                            { pct: w.blk > 0 ? (100 - stlPct) : 0 }
                        ], barCols)
                    };
                }),
                val: aw.defender ? aw.defender.value_label : '該当なし'
            },
            {
                cat: 'BEST SIXTH PLAYER',
                items: sixthWinners,
                compact: false,
                lines: sixthWinners.map(w => ({ name: getLeaderDisplayName(w.player), sub: normalizeTeamDisplay(w.team_short), jersey: w.jersey })),
                bars: sixthWinners.map(w => {
                    const tot = Math.max(1, Number(w.pts) || 1);
                    const p2 = Number(w.pts_2p) || 0;
                    const p3 = Number(w.pts_3p) || 0;
                    const pft = Number(w.pts_ft) || 0;
                    const w2 = Math.round((p2 / tot) * 100);
                    const w3 = Math.round((p3 / tot) * 100);
                    const wft = Math.max(0, 100 - w2 - w3);
                    const barCols = resolveLeaderTeamBarColors(w.team_short, isDark, pal.accent);
                    return {
                        left: formatNonZeroBreakdown([
                            { label: '2P', value: p2 },
                            { label: '3P', value: p3 },
                            { label: 'FT', value: pft }
                        ], sixthWinners.length > 1 ? getLeaderDisplayName(w.player).split(/[\s・]/)[0] + ' ' : ''),
                        right: `シェア ${w.pts_share ?? 0}%`,
                        isStacked: true,
                        segs: assignStackPalette([
                            { pct: p2 > 0 ? w2 : 0 },
                            { pct: p3 > 0 ? w3 : 0 },
                            { pct: pft > 0 ? wft : 0 }
                        ], barCols)
                    };
                }),
                val: aw.sixth ? aw.sixth.value_label : '該当なし'
            }
        ];

        const logicalW = 680;
        const padX = 32;

        const wrapCanvasChars = (ctx, text, maxW) => {
            const s = String(text || '');
            if (!s) return [];
            const lines = [];
            let cur = '';
            for (const ch of s) {
                const next = cur + ch;
                if (cur && ctx.measureText(next).width > maxW) {
                    lines.push(cur);
                    cur = ch;
                } else {
                    cur = next;
                }
            }
            if (cur) lines.push(cur);
            return lines;
        };

        const mvp = aw.mvp;
        const tmpCanvas = document.createElement('canvas');
        const tc = tmpCanvas.getContext('2d');
        const mvpDispName = mvp ? getLeaderDisplayName(mvp.player) : '';
        const mvpIsLong = Boolean(mvpDispName.length >= 11);
        const mvpNameSize = mvpIsLong ? 21 : 26;
        tc.font = `900 ${mvpNameSize}px ${FONT_JP}`;
        const mvpNameLines = mvp ? wrapCanvasTokens(tc, mvp.player, 320) : [];
        const extraMvpH = Math.max(0, mvpNameLines.length - 1) * 26;

        const mvpCtx = mvp ? resolveMvpContext(mvp, aw) : null;
        const mvpRole = mvp ? classifyMvpRole(mvp, mvpCtx) : 'scorer';
        const mvpSubStatsLine = mvp ? resolveMvpSubStatsLine(mvp, mvpRole) : '';
        const mvpTopH = (mvpSubStatsLine ? 124 : 114) + extraMvpH;
        const mvpRoleAccent = isDark
            ? (mvpRole === 'playmaker' ? '#E6EDF3' : (mvpRole === 'rebounder' ? '#4ADEAA' : (isPremier ? '#FB7185' : '#4ADEAA')))
            : (mvpRole === 'playmaker' ? '#182936' : (mvpRole === 'rebounder' ? '#2E5E4E' : (isPremier ? '#8C343A' : '#2E5E4E')));
        const mvpFeaturedDonut = mvp ? resolveMvpFeaturedDonut(mvp, mvpRole, mvpCtx, mvpRoleAccent) : null;
        const mvpReasonData = mvp ? buildMvpReasonData(mvp, mvpRole, mvpCtx, mvpFeaturedDonut ? mvpFeaturedDonut.kind : '') : null;

        const mvpInnerW = logicalW - padX * 2 - 32;
        const mvpColGap = 12;
        const reasonCardW = Math.round(mvpInnerW * 0.635);
        const donutCardW = mvpInnerW - reasonCardW - mvpColGap;
        const reasonTextW = reasonCardW - 24;

        tc.font = `800 15px ${FONT_JP}`;
        const reasonHeadlineLines = mvpReasonData ? wrapCanvasChars(tc, mvpReasonData.headline, reasonTextW) : [];
        tc.font = `600 11.5px ${FONT_JP}`;
        const reasonSubLines = mvpReasonData ? wrapCanvasChars(tc, mvpReasonData.subline, reasonTextW) : [];

        let chipRows = 0;
        if (mvpReasonData && mvpReasonData.chips.length) {
            chipRows = 1;
            let rowW = 0;
            tc.font = `700 10.5px ${FONT_NUM}`;
            mvpReasonData.chips.forEach((ch) => {
                const w = tc.measureText(ch.text).width + 14;
                if (rowW > 0 && rowW + 5 + w > reasonTextW) {
                    chipRows += 1;
                    rowW = w;
                } else {
                    rowW += (rowW > 0 ? 5 : 0) + w;
                }
            });
        }
        const hasReasonBadges = Boolean(mvpReasonData && mvpReasonData.badges.length);
        const reasonNeedH = (hasReasonBadges ? 34 : 16) + reasonHeadlineLines.length * 19 + 4 + reasonSubLines.length * 15 + (chipRows > 0 ? 8 + chipRows * 22 : 0) + 10;
        const mvpBodyH = Math.max(134, reasonNeedH);
        const mvpH = mvpTopH + mvpBodyH + 14;

        const getRowValPartsWidth = (ctx, valStr, isEmpty) => {
            if (isEmpty) {
                ctx.font = `600 13px ${FONT_JP}`;
                return ctx.measureText(String(valStr ?? '')).width;
            }
            const p = splitRowValParts(valStr);
            if (!p.matched) {
                ctx.font = `800 19px ${FONT_NUM}`;
                return ctx.measureText(p.raw).width;
            }
            let w = 0;
            if (p.pre) {
                ctx.font = `700 14px ${FONT_NUM}`;
                w += ctx.measureText(p.pre).width;
            }
            ctx.font = `900 22px ${FONT_NUM}`;
            w += ctx.measureText(p.num).width;
            if (p.suf) {
                ctx.font = `700 14px ${FONT_NUM}`;
                w += ctx.measureText(p.suf).width;
            }
            return w;
        };

        const layoutWinnerItems = (items, baseFs, subFs, zoneWidth, valStr, valFs, lineStep) => {
            if (!items.length) return { drawn: [], totalH: lineStep };
            const valW = getRowValPartsWidth(tc, valStr, !items.length);
            const iconOffset = 25;
            const maxTextW = Math.max(70, zoneWidth - valW - 10 - iconOffset);
            const drawn = [];
            let curYOffset = 0;
            items.forEach((ln) => {
                const nfs = ln.name.length >= 10 ? Math.min(baseFs, 15.5) : baseFs;
                tc.font = `800 ${nfs}px ${FONT_JP}`;
                const nw = tc.measureText(ln.name).width;
                tc.font = `600 ${subFs}px ${FONT_JP}`;
                const sw = ln.sub ? tc.measureText(ln.sub).width : 0;

                if (nw <= maxTextW) {
                    if (ln.sub && nw + 6 + sw <= maxTextW) {
                        drawn.push({ name: ln.name, nfs, maxTextW, subInline: ln.sub, team: ln.sub, jersey: ln.jersey, showIcon: true, yOff: curYOffset, subNextLine: false });
                        curYOffset += lineStep;
                    } else if (ln.sub) {
                        drawn.push({ name: ln.name, nfs, maxTextW, subInline: '', team: ln.sub, jersey: ln.jersey, showIcon: true, yOff: curYOffset, subNextLine: true, subText: ln.sub });
                        curYOffset += lineStep + 14;
                    } else {
                        drawn.push({ name: ln.name, nfs, maxTextW, subInline: '', team: ln.sub, jersey: ln.jersey, showIcon: true, yOff: curYOffset, subNextLine: false });
                        curYOffset += lineStep;
                    }
                } else {
                    tc.font = `800 ${nfs}px ${FONT_JP}`;
                    const wrapped = wrapCanvasTokens(tc, ln.name, maxTextW);
                    wrapped.forEach((wLine, wIdx) => {
                        const isLast = wIdx === wrapped.length - 1;
                        if (isLast && ln.sub) {
                            const lw = tc.measureText(wLine).width;
                            if (lw + 6 + sw <= maxTextW) {
                                drawn.push({ name: wLine, nfs, maxTextW, subInline: ln.sub, team: ln.sub, jersey: ln.jersey, showIcon: wIdx === 0, yOff: curYOffset, subNextLine: false });
                                curYOffset += lineStep;
                            } else {
                                drawn.push({ name: wLine, nfs, maxTextW, subInline: '', team: ln.sub, jersey: ln.jersey, showIcon: wIdx === 0, yOff: curYOffset, subNextLine: true, subText: ln.sub });
                                curYOffset += lineStep + 14;
                            }
                        } else {
                            drawn.push({ name: wLine, nfs, maxTextW, subInline: '', team: ln.sub, jersey: ln.jersey, showIcon: wIdx === 0, yOff: curYOffset, subNextLine: false });
                            curYOffset += lineStep;
                        }
                    });
                }
            });
            return { drawn, totalH: Math.max(lineStep, curYOffset) };
        };

        const duoZoneW = logicalW / 2 - padX - 16;
        const fullZoneW = logicalW - padX * 2 - 4;
        const TARGET_MAX_H = Math.floor(logicalW * 1.25);  // 4:5 (850px)
        const LIMIT_MAX_H = Math.floor(logicalW * 1.333);  // 3:4 (906px)

        const measureCanvasPlan = (stage, tightMode) => {
            const grouped = groupAwardCategories(canvasCats, stage);
            const barStep = tightMode ? 21 : 24;
            const topPad = tightMode ? 23 : 26;
            const rowPadBottom = tightMode ? 7 : 10;
            const headerH = tightMode ? 74 : 78;
            const footerH = tightMode ? 84 : 88;
            const topMargin = tightMode ? 18 : 22;
            const preFooterGap = tightMode ? 8 : 12;
            const bottomMargin = tightMode ? 14 : 18;

            const measuredRows = grouped.map((row) => {
                const isTwoCol = row.cells.length === 2;
                const zoneW = isTwoCol ? duoZoneW : fullZoneW;
                const cells = row.cells.map((orig) => {
                    const cell = Object.assign({}, orig);
                    const isThreeInTwoCol = isTwoCol && cell.lines.length >= 3;
                    const baseFs = isThreeInTwoCol ? (tightMode ? 14.2 : 14.8) : ((isTwoCol && cell.compact) ? 15.5 : 17.5);
                    const subFs = isThreeInTwoCol ? 10.5 : 11.5;
                    const lineStep = isThreeInTwoCol ? (tightMode ? 18 : 20) : (tightMode ? 20 : ((isTwoCol && cell.compact) ? 21 : 23));
                    cell.nameFs = baseFs;
                    cell.subFs = subFs;
                    cell.layout = layoutWinnerItems(cell.lines, baseFs, subFs, zoneW, cell.val, 19, lineStep);
                    return cell;
                });

                const namesH = Math.max(...cells.map(cl => cl.layout.totalH));
                const maxBars = Math.max(1, ...cells.map(cl => cl.bars.length));
                const rowH = topPad + namesH + 8 + maxBars * barStep + rowPadBottom;
                return { cells, isTwoCol, namesH, barStep, topPad, rowH };
            });

            const listH = measuredRows.reduce((acc, r) => acc + r.rowH, 0);
            const logicalH = topMargin + headerH + mvpH + 8 + listH + preFooterGap + footerH + bottomMargin;
            return { stage, tightMode, rows: measuredRows, logicalH, headerH, footerH, preFooterGap };
        };

        let activePlan = measureCanvasPlan(0, false);
        if (activePlan.logicalH > LIMIT_MAX_H) {
            const s1 = measureCanvasPlan(1, false);
            if (s1.logicalH <= LIMIT_MAX_H) {
                activePlan = s1;
            } else {
                const s1Tight = measureCanvasPlan(1, true);
                if (s1Tight.logicalH <= LIMIT_MAX_H) {
                    activePlan = s1Tight;
                } else {
                    const s2 = measureCanvasPlan(2, false);
                    if (s2.logicalH <= TARGET_MAX_H) {
                        activePlan = s2;
                    } else {
                        const s2Tight = measureCanvasPlan(2, true);
                        activePlan = s2Tight.logicalH <= s2.logicalH ? s2Tight : s2;
                    }
                }
            }
        }

        const logicalH = activePlan.logicalH;
        const scale = 2;

        const canvas = document.createElement('canvas');
        canvas.width = logicalW * scale;
        canvas.height = logicalH * scale;
        const c = canvas.getContext('2d');
        c.scale(scale, scale);

        c.fillStyle = pal.bg;
        c.fillRect(0, 0, logicalW, logicalH);
        if (!isDark) {
            drawPaperTextureOverlay(c, paperImg, 0, 0, logicalW, logicalH, PAPER_TEXTURE_ALPHA_FRAME);
        }

        // エディトリアル仕様：上部太線撤去、4辺均一1px細枠
        c.strokeStyle = pal.border;
        c.lineWidth = 1;
        c.strokeRect(0.5, 0.5, logicalW - 1, logicalH - 1);

        const drawDonutCanvas = (cx, cy, r, pct, strokeCol, lineW = 6, fontSize = 12) => {
            const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
            c.beginPath();
            c.arc(cx, cy, r, 0, Math.PI * 2);
            c.strokeStyle = pal.barTrack;
            c.lineWidth = lineW;
            c.stroke();
            if (clamped > 0) {
                c.beginPath();
                c.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * clamped) / 100);
                c.strokeStyle = strokeCol;
                c.lineWidth = lineW;
                c.lineCap = 'round';
                c.stroke();
            }
            c.font = `800 ${fontSize}px ${FONT_NUM}`;
            c.fillStyle = pal.ink;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText(`${clamped}%`, cx, cy + 0.5);
        };

        const drawSlimBar = (bx, by, bw, barItem) => {
            c.textBaseline = 'alphabetic';
            c.font = `700 11px ${FONT_NUM}`;
            const rightW = c.measureText(String(barItem.right || '')).width;
            let bdgW = 0;
            if (barItem.badge) {
                c.font = `700 9.5px ${FONT_JP}`;
                bdgW = c.measureText(barItem.badge).width + 10;
            }
            const leftMaxW = Math.max(40, bw - rightW - 8 - (bdgW ? bdgW + 5 : 0));

            c.font = `700 11px ${FONT_NUM}`;
            c.fillStyle = pal.sub;
            c.textAlign = 'left';
            c.fillText(barItem.left, bx, by + 10, leftMaxW);
            if (barItem.badge) {
                const lw = Math.min(leftMaxW, c.measureText(barItem.left).width);
                c.font = `700 9.5px ${FONT_JP}`;
                const bdgX = bx + lw + 5;
                const bdgY = by - 0.5;
                drawRoundRect(c, bdgX, bdgY, bdgW, 13, 0);
                c.fillStyle = isDark ? 'rgba(230, 237, 243, 0.12)' : 'rgba(46, 94, 78, 0.10)';
                c.fill();
                c.fillStyle = isDark ? '#E6EDF3' : '#2E5E4E';
                c.fillText(barItem.badge, bdgX + 5, by + 9.5);
                c.font = `700 11px ${FONT_NUM}`;
                c.fillStyle = pal.sub;
            }
            c.textAlign = 'right';
            c.fillText(barItem.right, bx + bw, by + 10);

            const ty = by + 14;
            const th = 6;
            drawRoundRect(c, bx, ty, bw, th, 0);
            c.fillStyle = pal.barTrack;
            c.fill();

            const segs = barItem.segs || [];
            if (!segs.length) return;

            if (barItem.isStacked) {
                const gap = segs.length > 1 ? 2 : 0;
                const availW = Math.max(1, bw - gap * (segs.length - 1));
                const totalPct = segs.reduce((acc, s) => acc + Math.max(0, Number(s.pct) || 0), 0) || 100;
                let curX = bx;
                segs.forEach((seg, idx) => {
                    const isLast = idx === segs.length - 1;
                    const sw = isLast
                        ? Math.max(0, (bx + bw) - curX)
                        : Math.max(2, Math.round((availW * (Number(seg.pct) || 0)) / totalPct));
                    if (sw > 0) {
                        c.fillStyle = seg.col;
                        c.fillRect(curX, ty, sw, th);
                        curX += sw + gap;
                    }
                });
            } else {
                const seg = segs[0];
                const sw = Math.max(0, Math.min(bw, Math.round((bw * (Number(seg.pct) || 0)) / 100)));
                if (sw > 0) {
                    drawRoundRect(c, bx, ty, sw, th, 0);
                    c.fillStyle = seg.col;
                    c.fill();
                }
            }
        };

        let y = activePlan.tightMode ? 24 : 28;
        c.textBaseline = 'alphabetic';

        // Eyebrow & Title & Date（エディトリアル仕様：斜体セリフアイブロウ＋単一2px左縦細線）
        c.textAlign = 'left';
        c.textBaseline = 'alphabetic';
        c.fillStyle = pal.eyebrow;
        c.font = `italic 500 15px ${FONT_CORMORANT}`;
        c.fillText(`W ${divLabel}`, padX, y + 12);

        c.fillStyle = pal.vbar;
        c.fillRect(padX, y + 24, 2, 19);
        c.fillStyle = pal.ink;
        c.font = `900 25px ${FONT_SERIF}`;
        c.fillText('MATCHDAY LEADERS', padX + 10, y + 42);

        c.textAlign = 'right';
        c.fillStyle = pal.sub;
        c.font = `700 13.5px ${FONT_NUM}`;
        c.fillText(`${formatDotDate(dayObj.date, dayObj.dow)} 全${divData.games_count}試合`, logicalW - padX, y + 42);

        y += activePlan.tightMode ? 64 : 68;
        const mvpTopY = y;

        // MVP Box（エディトリアル仕様：角丸ゼロ・影なし・4辺均一1px細枠・強調サブ枠 #FBF9F5）
        const mvpBoxW = logicalW - padX * 2;
        c.shadowColor = 'transparent';
        c.shadowBlur = 0;
        c.shadowOffsetY = 0;
        drawRoundRect(c, padX, y, mvpBoxW, mvpH, 0);
        c.fillStyle = pal.mvpBg;
        c.fill();
        if (!isDark) {
            drawPaperTextureOverlay(c, paperImg, padX, y, mvpBoxW, mvpH, PAPER_TEXTURE_ALPHA_FRAME);
        }
        c.strokeStyle = pal.border;
        c.lineWidth = 1;
        c.stroke();

        if (mvp) {
            // タンクトップユニフォーム
            drawJerseyCanvas(c, padX + 16, y + 18, 62, 82, mvp.team || mvp.team_short, mvp.jersey, isDark);

            const idX = padX + 90;
            c.textAlign = 'left';
            c.textBaseline = 'alphabetic';

            c.fillStyle = pal.ink;
            c.font = `900 ${mvpNameSize}px ${FONT_JP}`;
            mvpNameLines.forEach((ln, idx) => {
                c.fillText(ln, idX, y + 48 + idx * 26);
            });

            c.fillStyle = pal.sub;
            c.font = `700 14px ${FONT_NUM}`;
            c.fillText(normalizeTeamDisplay(mvp.team_short), idX, y + 74 + extraMvpH);

            // 右端 WIA+ 正方形枠（角丸ゼロ・1px細枠）
            const wiaSize = 68;
            const wiaX = logicalW - padX - 16 - wiaSize;
            const wiaY = y + 20 + Math.floor(extraMvpH / 2);
            drawRoundRect(c, wiaX, wiaY, wiaSize, wiaSize, 0);
            c.fillStyle = pal.card;
            c.fill();
            c.strokeStyle = pal.border;
            c.lineWidth = 1;
            c.stroke();

            c.textAlign = 'center';
            c.textBaseline = 'alphabetic';
            c.fillStyle = isDark ? '#FBBF24' : pal.ink;
            c.font = `800 17px ${FONT_NUM}`;
            c.fillText(Number(mvp.wia_plus).toFixed(1), wiaX + wiaSize / 2, wiaY + 34);
            c.fillStyle = pal.muted;
            c.font = `700 10.5px ${FONT_UI}`;
            c.fillText('WIA+', wiaX + wiaSize / 2, wiaY + 52);

            const mRight = wiaX - 14;
            const heroStats = resolveMvpHeroStats(mvp, mvpRole);
            const metrics = heroStats.map(st => ({
                val: st.value,
                lbl: st.label,
                color: st.emphasis === 'accent'
                    ? mvpRoleAccent
                    : (st.emphasis === 'sub' ? pal.teal : pal.ink)
            }));
            metrics.slice().reverse().forEach((m, revIdx) => {
                const cx = mRight - revIdx * 70 - 28;
                c.textAlign = 'center';
                c.textBaseline = 'alphabetic';
                c.fillStyle = m.color;
                c.font = `800 34px ${FONT_NUM}`;
                c.fillText(String(m.val), cx, y + 58 + Math.floor(extraMvpH / 2));
                c.fillStyle = pal.muted;
                c.font = `700 11.5px ${FONT_JP}`;
                c.fillText(m.lbl, cx, y + 78 + Math.floor(extraMvpH / 2));
            });

            if (mvpSubStatsLine) {
                const subMaxW = Math.max(120, mRight - 72 - idX);
                c.textAlign = 'left';
                c.textBaseline = 'alphabetic';
                c.fillStyle = pal.muted;
                c.font = `600 12px ${FONT_NUM}`;
                let subDraw = mvpSubStatsLine;
                if (c.measureText(subDraw).width > subMaxW) {
                    while (subDraw.length > 1 && c.measureText(subDraw + '…').width > subMaxW) {
                        subDraw = subDraw.slice(0, -1);
                    }
                    subDraw += '…';
                }
                c.fillText(subDraw, idX, y + 94 + extraMvpH);
            }

            // 上辺またぎ ★ MATCHDAY MVP バッジ（エディトリアル仕様：角丸ゼロ・影なし・回転なし）
            c.save();
            const tagText = '★ MATCHDAY MVP';
            c.font = `800 12px ${FONT_SERIF}`;
            const tagW = c.measureText(tagText).width + 24;
            const tagH = 22;
            const tagX = padX + 16;
            const tagY = y - 11;
            const tagBg = pal.accent;
            const tagColor = isDark ? '#0D1117' : '#FFFFFF';

            c.shadowColor = 'transparent';
            c.shadowBlur = 0;
            c.shadowOffsetY = 0;
            drawRoundRect(c, tagX, tagY, tagW, tagH, 0);
            c.fillStyle = tagBg;
            c.fill();

            c.textAlign = 'left';
            c.textBaseline = 'middle';
            c.fillStyle = tagColor;
            c.fillText(tagText, tagX + 12, tagY + tagH / 2 + 0.5);
            c.restore();

            drawDebossHairline(padX + 16, y + 106 + extraMvpH, logicalW - padX - 16);

            const bodyY = y + mvpTopH;
            const reasonX = padX + 16;
            const donutX = reasonX + reasonCardW + mvpColGap;
            const cardBg = pal.card;
            const cardBorder = pal.border;

            // 左枠：選出理由カード（角丸ゼロ・1px細枠）
            drawRoundRect(c, reasonX, bodyY, reasonCardW, mvpBodyH, 0);
            c.fillStyle = cardBg;
            c.fill();
            if (!isDark) {
                drawPaperTextureOverlay(c, paperImg, reasonX, bodyY, reasonCardW, mvpBodyH, PAPER_TEXTURE_ALPHA_CARD);
            }
            c.strokeStyle = cardBorder;
            c.lineWidth = 1;
            c.stroke();

            if (mvpReasonData) {
                let ry = bodyY + 20;
                c.textAlign = 'left';
                c.textBaseline = 'alphabetic';
                if (mvpReasonData.badges.length) {
                    let rx = reasonX + 12;
                    mvpReasonData.badges.forEach((b) => {
                        c.font = `700 9.5px ${FONT_JP}`;
                        const bw = c.measureText(b.text).width + 12;
                        if (rx + bw <= reasonX + reasonCardW - 10) {
                            drawRoundRect(c, rx, ry - 11, bw, 15, 0);
                            if (b.kind === 'bench') {
                                c.fillStyle = isDark ? 'rgba(230, 237, 243, 0.12)' : 'rgba(24, 41, 54, 0.08)';
                                c.fill();
                                c.fillStyle = isDark ? '#E6EDF3' : '#182936';
                            } else {
                                c.fillStyle = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(24, 41, 54, 0.06)';
                                c.fill();
                                c.fillStyle = pal.sub;
                            }
                            c.fillText(b.text, rx + 6, ry);
                            rx += bw + 5;
                        }
                    });
                    ry += 20;
                } else {
                    ry += 2;
                }
                c.font = `800 15px ${FONT_JP}`;
                c.fillStyle = pal.ink;
                reasonHeadlineLines.forEach((ln) => {
                    c.fillText(ln, reasonX + 12, ry);
                    ry += 19;
                });

                ry += 2;
                c.font = `600 11.5px ${FONT_JP}`;
                c.fillStyle = pal.sub;
                reasonSubLines.forEach((ln) => {
                    c.fillText(ln, reasonX + 12, ry);
                    ry += 15;
                });

                if (mvpReasonData.chips.length) {
                    let cxPos = reasonX + 12;
                    let cyPos = ry + 6;
                    mvpReasonData.chips.forEach((ch) => {
                        c.font = `700 10.5px ${FONT_NUM}`;
                        const cw = c.measureText(ch.text).width + 14;
                        if (cxPos > reasonX + 12 && cxPos + cw > reasonX + reasonCardW - 10) {
                            cxPos = reasonX + 12;
                            cyPos += 22;
                        }
                        drawRoundRect(c, cxPos, cyPos, cw, 18, 0);
                        if (ch.muted) {
                            c.fillStyle = isDark ? 'rgba(255, 255, 255, 0.03)' : '#F8F7F4';
                            c.fill();
                            c.strokeStyle = pal.border;
                            c.lineWidth = 1;
                            c.stroke();
                            c.fillStyle = pal.muted;
                        } else {
                            c.fillStyle = isDark ? 'rgba(255, 255, 255, 0.08)' : '#FBF9F5';
                            c.fill();
                            c.strokeStyle = pal.border;
                            c.lineWidth = 1;
                            c.stroke();
                            c.fillStyle = pal.ink;
                        }
                        c.fillText(ch.text, cxPos + 7, cyPos + 12.5);
                        cxPos += cw + 5;
                    });
                }
            }

            // 右枠：強調円グラフカード（角丸ゼロ・1px細枠）
            drawRoundRect(c, donutX, bodyY, donutCardW, mvpBodyH, 0);
            c.fillStyle = cardBg;
            c.fill();
            if (!isDark) {
                drawPaperTextureOverlay(c, paperImg, donutX, bodyY, donutCardW, mvpBodyH, PAPER_TEXTURE_ALPHA_CARD);
            }
            c.strokeStyle = cardBorder;
            c.lineWidth = 1;
            c.stroke();

            if (mvpFeaturedDonut) {
                const centerX = donutX + donutCardW / 2;
                const ringY = bodyY + Math.round((mvpBodyH - 36) / 2) + 4;
                drawDonutCanvas(centerX, ringY, 34, mvpFeaturedDonut.pct, mvpFeaturedDonut.col, 8, 18);
                c.textAlign = 'center';
                c.textBaseline = 'alphabetic';
                c.font = `800 13.5px ${FONT_NUM}`;
                c.fillStyle = pal.ink;
                c.fillText(mvpFeaturedDonut.val, centerX, bodyY + mvpBodyH - 25);
                c.font = `700 11px ${FONT_JP}`;
                c.fillStyle = pal.muted;
                c.fillText(mvpFeaturedDonut.lbl, centerX, bodyY + mvpBodyH - 10);
            }
        }

        y += mvpH + 8;

        // 6部門描画（共通グルーピング結果に基づく 1行2列 / 1行1列動的描画）
        const midX = logicalW / 2;
        const drawDuoCellAt = (cell, startY, leftX, rightX, namesH, topPad, barStep) => {
            c.textBaseline = 'alphabetic';
            c.textAlign = 'left';
            let catX = leftX;
            splitCatTwoTone(cell.cat).forEach((seg) => {
                c.fillStyle = seg.accent ? pal.teal : pal.ink;
                c.font = `${seg.accent ? 800 : 600} 12px ${FONT_SERIF}`;
                c.fillText(seg.text, catX, startY + 16);
                catX += c.measureText(seg.text).width;
            });

            const nfs = cell.nameFs || 17.5;
            const sfs = cell.subFs || 11.5;
            if (!cell.layout.drawn.length) {
                c.textAlign = 'left';
                c.fillStyle = pal.muted;
                c.font = `600 13.5px ${FONT_JP}`;
                c.fillText('該当なし', leftX, startY + 38);
            } else {
                cell.layout.drawn.forEach((d) => {
                    const ly = startY + 38 + d.yOff;
                    const itemFs = d.nfs || nfs;
                    if (d.showIcon) {
                        drawCircularUniformCanvas(c, leftX + 10, ly - 5, 10, d.team, d.jersey, isDark);
                    }
                    const tx = leftX + 25;
                    const maxW = d.maxTextW || (rightX - tx - 40);
                    c.textAlign = 'left';
                    c.fillStyle = pal.ink;
                    c.font = `800 ${itemFs}px ${FONT_JP}`;
                    c.fillText(d.name, tx, ly, maxW);
                    if (d.subInline) {
                        const nw = Math.min(maxW, c.measureText(d.name).width);
                        const remW = Math.max(20, maxW - nw - 4);
                        c.fillStyle = pal.muted;
                        c.font = `600 ${sfs}px ${FONT_JP}`;
                        c.fillText(` ${d.subInline}`, tx + 4 + nw, ly, remW);
                    } else if (d.subNextLine && d.subText) {
                        c.fillStyle = pal.muted;
                        c.font = `600 ${sfs}px ${FONT_JP}`;
                        c.fillText(d.subText, tx, ly + 13, maxW);
                    }
                });
            }

            const isEmpty = !cell.layout.drawn.length;
            const valColor = isEmpty ? pal.muted : pal.accent;
            if (isEmpty) {
                c.textAlign = 'right';
                c.fillStyle = valColor;
                c.font = `600 13px ${FONT_JP}`;
                c.fillText(cell.val, rightX, startY + 38);
            } else {
                const p = splitRowValParts(cell.val);
                if (!p.matched) {
                    c.textAlign = 'right';
                    c.fillStyle = valColor;
                    c.font = `800 19px ${FONT_NUM}`;
                    c.fillText(p.raw, rightX, startY + 38);
                } else {
                    const totalW = getRowValPartsWidth(c, cell.val, false);
                    let curX = rightX - totalW;
                    c.textAlign = 'left';
                    c.fillStyle = valColor;
                    if (p.pre) {
                        c.font = `700 14px ${FONT_NUM}`;
                        c.fillText(p.pre, curX, startY + 38);
                        curX += c.measureText(p.pre).width;
                    }
                    c.font = `900 22px ${FONT_NUM}`;
                    c.fillText(p.num, curX, startY + 38);
                    curX += c.measureText(p.num).width;
                    if (p.suf) {
                        c.font = `700 14px ${FONT_NUM}`;
                        c.fillText(p.suf, curX, startY + 38);
                    }
                }
            }

            const barStartY = startY + topPad + namesH + 4;
            cell.bars.forEach((b, bIdx) => {
                drawSlimBar(leftX, barStartY + bIdx * barStep, rightX - leftX, b);
            });
        };

        activePlan.rows.forEach((row, rIdx) => {
            const isLast = rIdx === activePlan.rows.length - 1;
            if (row.isTwoCol) {
                drawDuoCellAt(row.cells[0], y, padX + 2, midX - 14, row.namesH, row.topPad, row.barStep);
                drawDuoCellAt(row.cells[1], y, midX + 14, logicalW - padX - 2, row.namesH, row.topPad, row.barStep);
                c.strokeStyle = pal.border;
                c.lineWidth = 1;
                c.beginPath();
                c.moveTo(midX, y + 4);
                c.lineTo(midX, y + row.rowH - 4);
                c.stroke();
                if (!isLast) {
                    drawDebossHairline(padX, y + row.rowH, logicalW - padX);
                }
            } else {
                drawDuoCellAt(row.cells[0], y, padX + 2, logicalW - padX - 2, row.namesH, row.topPad, row.barStep);
                if (!isLast) {
                    drawDebossHairline(padX, y + row.rowH, logicalW - padX);
                }
            }
            y += row.rowH;
        });

        y += activePlan.tightMode ? 4 : 8;
        drawDebossHairline(padX, y, logicalW - padX);

        y += 16;
        c.save();
        c.textBaseline = 'alphabetic';
        c.fillStyle = pal.muted;
        c.globalAlpha = 0.78;
        c.font = `500 9.5px ${FONT_JP}`;
        c.textAlign = 'left';
        MATCHDAY_FOOTER_LINES.forEach((line, idx) => {
            c.fillText(line, padX, y + 6 + idx * 13);
        });
        c.restore();

        // 右下ブランド行（spotlight.js 準拠：[W+ロゴ] ダブリュー・プラス）
        const brandMidY = y + 54;
        const labelText = 'ダブリュー・プラス';
        c.font = `700 9.5px ${FONT_UI}`;
        c.fillStyle = pal.muted;
        c.textAlign = 'right';
        c.textBaseline = 'bottom';
        const labelW = c.measureText(labelText).width;
        const labelX = logicalW - padX;
        c.fillText(labelText, labelX, brandMidY + 8);

        const logoAreaRight = labelX - labelW - 6;
        if (logoImg && logoImg.naturalWidth && logoImg.naturalHeight) {
            const logoH = 21;
            const natW = logoImg.naturalWidth;
            const natH = logoImg.naturalHeight;
            if (isDark && natW >= 225 && natH >= 197) {
                const sx = 39, sy = 55, sw = 186, sh = 142;
                const logoW = Math.round(logoH * (sw / sh));
                c.drawImage(logoImg, sx, sy, sw, sh, logoAreaRight - logoW, brandMidY - logoH / 2, logoW, logoH);
            } else {
                const logoW = Math.round(logoH * (natW / natH));
                c.drawImage(logoImg, logoAreaRight - logoW, brandMidY - logoH / 2, logoW, logoH);
            }
        } else {
            const bw = 28, bh = 18;
            const bx = logoAreaRight - bw;
            const by = brandMidY - bh / 2;
            drawRoundRect(c, bx, by, bw, bh, 0);
            c.fillStyle = pal.accent;
            c.fill();
            c.font = `700 10.5px ${FONT_UI}`;
            c.fillStyle = '#FFFFFF';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText('W+', bx + bw / 2, brandMidY + 0.5);
        }

        // 最前面レイヤー：消印スタンプを ★ MATCHDAY MVP 大枠の右上角に重ねて描画
        const postmark = getPostmarkAsset(divLabel, formatDotDateOnly(dayObj.date), isDark);
        if (postmark && postmark.canvas) {
            c.save();
            const pmW = 114;
            const pmH = 90;
            const rad = (-12 * Math.PI) / 180;
            const cosA = Math.abs(Math.cos(rad));
            const sinA = Math.abs(Math.sin(rad));
            const dxL = pmW * (115 / 290);
            const dxR = pmW - dxL;
            const dyT = pmH * (115 / 230);
            const dyB = pmH - dyT;
            const halfExtR = dxR * cosA + dyB * sinA;
            const halfExtT = dxR * sinA + dyT * cosA;

            const mvpRightX = padX + mvpBoxW;
            const stampCx = Math.min(logicalW - 2 - halfExtR, mvpRightX - 48);
            const stampCy = Math.max(2 + halfExtT, mvpTopY - 8);
            c.translate(stampCx, stampCy);
            c.rotate(rad);
            c.globalAlpha = isDark ? 0.42 : 0.26;
            c.drawImage(postmark.canvas, -dxL, -dyT, pmW, pmH);
            c.restore();
        }

        return canvas;
    }

    async function exportAwardCard(divKey, dateStr, btnEl) {
        if (exportInFlight || !awardsData || !awardsData.days[dateStr]) return;
        const dayObj = awardsData.days[dateStr];
        if (!dayObj[divKey]) return;

        exportInFlight = true;
        const labelEl = btnEl.querySelector('.ma-save-label');
        const setBtnState = (text, cls) => {
            btnEl.classList.remove('is-busy', 'is-done');
            if (cls) btnEl.classList.add(cls);
            if (labelEl) labelEl.textContent = text;
        };

        btnEl.disabled = true;
        setBtnState('保存中…', 'is-busy');

        let resetDelay = 2000;
        try {
            const canvas = await renderAwardsCanvas(divKey, dayObj);
            const blob = await canvasToPngBlob(canvas);
            const dateCompact = String(dateStr).replace(/\//g, '');
            const filename = `wplus_leaders_${divKey}_${dateCompact}.png`;
            const file = typeof File === 'function'
                ? new File([blob], filename, { type: 'image/png' })
                : null;

            const canShare = Boolean(
                file &&
                typeof navigator.canShare === 'function' &&
                typeof navigator.share === 'function' &&
                navigator.canShare({ files: [file] })
            );

            if (canShare) {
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
            console.error('[Matchday Awards Export]', err);
            setBtnState('保存できませんでした', null);
        } finally {
            setTimeout(() => {
                exportInFlight = false;
                btnEl.disabled = false;
                setBtnState('画像として保存', null);
            }, resetDelay);
        }
    }

    const AWARD_CATEGORY_META = [
        { key: 'mvp', label: 'MVP', listProp: null },
        { key: 'scorer', label: '得点王', listProp: 'winners' },
        { key: 'shooter', label: '3P王', listProp: 'winners' },
        { key: 'defender', label: '守備王', listProp: 'winners' },
        { key: 'sixth', label: '6thプレイヤー', listProp: 'winners' },
        { key: 'playmaker', label: 'アシスト', listProp: 'items' },
        { key: 'second_chance', label: 'OR王', listProp: 'winners' }
    ];

    function ensureLoaded() {
        if (awardsData && awardsData.days) {
            return Promise.resolve(awardsData);
        }
        if (awardsPromise) return awardsPromise;
        if (typeof fetch !== 'function') return Promise.resolve(null);
        awardsPromise = Promise.all([
            fetch(`${DATA_URL}?t=${Date.now()}`, { cache: 'no-store' })
                .then(res => (res && res.ok ? res.json() : null))
                .catch(() => null),
            loadPlayerOverrides()
        ]).then(([data]) => {
            if (data && data.days) {
                awardsData = data;
                renderLatestGameDateBadge(awardsData);
            }
            return awardsData;
        }).finally(() => {
            awardsPromise = null;
        });
        return awardsPromise;
    }

    function normalizeTeamKey(rawTeam) {
        return String(rawTeam ?? '')
            .replace(/\u3000/g, ' ')
            .replace(/\s+/g, '')
            .trim()
            .toUpperCase();
    }

    function isSamePlayerAward(item, normPlayerName, normTeamName) {
        if (!item || !item.player) return false;
        if (normalizeNameKey(item.player) !== normPlayerName) return false;
        if (!normTeamName) return true;
        const tFull = normalizeTeamKey(item.team);
        const tShort = normalizeTeamKey(item.team_short);
        if (!tFull && !tShort) return true;
        if (tFull && (normTeamName === tFull || normTeamName.includes(tFull) || tFull.includes(normTeamName))) {
            return true;
        }
        if (tShort && (normTeamName === tShort || normTeamName.includes(tShort) || tShort.includes(normTeamName))) {
            return true;
        }
        return false;
    }

    function formatAwardSummary(catKey, catObj, item) {
        if (catKey === 'mvp') {
            if (Number.isFinite(Number(item.wia_plus))) return `WIA+ ${Number(item.wia_plus).toFixed(1)}`;
            if (Number.isFinite(Number(item.pts))) return `${item.pts}PTS`;
            return '';
        }
        if (catKey === 'scorer' || catKey === 'sixth') {
            if (Number.isFinite(Number(item.pts))) return `${item.pts}得点`;
        } else if (catKey === 'shooter') {
            if (Number.isFinite(Number(item.tpm))) return `3P ${item.tpm}本`;
        } else if (catKey === 'defender') {
            if (Number.isFinite(Number(item.stocks))) return `STL+BLK ${item.stocks}`;
        } else if (catKey === 'playmaker') {
            if (Number.isFinite(Number(item.ast))) return `${item.ast}AST`;
        } else if (catKey === 'second_chance') {
            if (Number.isFinite(Number(item.orb))) return `OR ${item.orb}本`;
        }
        return String(catObj?.value_label || '').trim();
    }

    function getPlayerAwards(playerName, teamName, divKey) {
        if (!awardsData || !awardsData.days) return [];
        const normName = normalizeNameKey(playerName);
        if (!normName) return [];
        const normTeam = normalizeTeamKey(teamName);

        const divOrder = (divKey === 'premier' || divKey === 'future')
            ? [divKey, divKey === 'premier' ? 'future' : 'premier']
            : ['premier', 'future'];

        const dates = Array.isArray(awardsData.dates_order) && awardsData.dates_order.length > 0
            ? [...awardsData.dates_order]
            : Object.keys(awardsData.days);
        dates.sort((a, b) => String(b).localeCompare(String(a)));

        const results = [];
        for (const dt of dates) {
            const dayObj = awardsData.days[dt];
            if (!dayObj) continue;

            for (const dk of divOrder) {
                const divSec = dayObj[dk];
                const awMap = divSec && divSec.awards;
                if (!awMap || typeof awMap !== 'object') continue;

                const matchedAwards = [];
                for (const meta of AWARD_CATEGORY_META) {
                    const catObj = awMap[meta.key];
                    if (!catObj || typeof catObj !== 'object') continue;
                    if (!meta.listProp) {
                        if (isSamePlayerAward(catObj, normName, normTeam)) {
                            matchedAwards.push({
                                key: meta.key,
                                label: meta.label,
                                summary: formatAwardSummary(meta.key, catObj, catObj)
                            });
                        }
                    } else {
                        const arr = Array.isArray(catObj[meta.listProp]) ? catObj[meta.listProp] : [];
                        const hit = arr.find(it => isSamePlayerAward(it, normName, normTeam));
                        if (hit) {
                            matchedAwards.push({
                                key: meta.key,
                                label: meta.label,
                                summary: formatAwardSummary(meta.key, catObj, hit)
                            });
                        }
                    }
                }

                if (matchedAwards.length > 0) {
                    results.push({
                        date: dt,
                        dow: dayObj.dow || '',
                        week: dayObj.week || '',
                        divKey: dk,
                        isProvisional: isDateProvisional(dt, awardsData),
                        awards: matchedAwards
                    });
                    break;
                }
            }
        }
        return results;
    }

    let prevBodyOverflow = '';
    function closeDayModal() {
        const backdrop = document.getElementById('ma-day-modal-backdrop');
        if (!backdrop || backdrop.hidden) return;
        backdrop.hidden = true;
        backdrop.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = prevBodyOverflow;
    }

    async function openDayModal(dateStr, divKey) {
        await ensureLoaded();
        if (!awardsData || !awardsData.days || !awardsData.days[dateStr]) return;

        const dayObj = awardsData.days[dateStr];
        const targetDiv = (divKey === 'premier' || divKey === 'future') ? divKey : 'premier';
        const isProv = isDateProvisional(dateStr, awardsData);

        let backdrop = document.getElementById('ma-day-modal-backdrop');
        if (!backdrop) {
            backdrop = document.createElement('div');
            backdrop.id = 'ma-day-modal-backdrop';
            backdrop.className = 'ma-day-modal-backdrop';
            backdrop.hidden = true;
            backdrop.setAttribute('aria-hidden', 'true');
            backdrop.setAttribute('role', 'dialog');
            backdrop.setAttribute('aria-modal', 'true');
            backdrop.setAttribute('aria-labelledby', 'ma-day-modal-title');
            backdrop.innerHTML = `
                <div class="ma-day-modal-dialog">
                    <div class="ma-day-modal-header">
                        <div class="ma-day-modal-title-group">
                            <div class="ma-day-modal-title-wrap">
                                <span id="ma-day-modal-title" class="ma-day-modal-title"></span>
                                <span id="ma-day-modal-prov" class="ma-day-modal-prov" hidden>暫定</span>
                            </div>
                            <div class="ma-day-modal-sub">W+独自のスタッツ集計による自動選出</div>
                        </div>
                        <button type="button" class="ma-day-modal-close" aria-label="閉じる">×</button>
                    </div>
                    <div id="ma-day-modal-body" class="ma-day-modal-body"></div>
                </div>
            `;
            document.body.appendChild(backdrop);

            backdrop.querySelector('.ma-day-modal-close').addEventListener('click', closeDayModal);
            backdrop.addEventListener('click', (e) => {
                if (e.target === backdrop) {
                    closeDayModal();
                    return;
                }
                const saveBtn = e.target.closest('[data-ma-save-div]');
                if (saveBtn) {
                    exportAwardCard(saveBtn.dataset.maSaveDiv, saveBtn.dataset.maSaveDate, saveBtn);
                    return;
                }
                const playerEl = e.target.closest('[data-jump], [data-ma-player]');
                if (playerEl) {
                    const pName = playerEl.dataset.jump || playerEl.dataset.maPlayer;
                    if (pName) {
                        closeDayModal();
                        if (typeof window.jumpToPlayerAcrossDivisions === 'function') {
                            window.jumpToPlayerAcrossDivisions(pName);
                        }
                    }
                }
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') closeDayModal();
            });
        }

        const titleEl = backdrop.querySelector('#ma-day-modal-title');
        const provEl = backdrop.querySelector('#ma-day-modal-prov');
        const bodyEl = backdrop.querySelector('#ma-day-modal-body');

        if (titleEl) {
            titleEl.textContent = `${formatDotDate(dateStr, dayObj.dow)}${dayObj.week ? ' ' + dayObj.week : ''}`;
        }
        if (provEl) {
            provEl.hidden = !isProv;
        }
        if (bodyEl) {
            if (isProv) {
                bodyEl.innerHTML = `
                    <div class="ma-pending-card" role="status" aria-live="polite">
                        <div class="ma-pending-title">公式記録の確定を待っています</div>
                        <p class="ma-pending-sub">対象日の全試合の公式記録が確定次第、MATCHDAY LEADERS を公開します。</p>
                    </div>
                `;
            } else {
                bodyEl.innerHTML = buildDivisionCardHtml(targetDiv, dayObj);
                const shell = bodyEl.querySelector('.ma-card-shell');
                if (shell) shell.classList.add('is-mobile-active');
            }
        }

        prevBodyOverflow = document.body.style.overflow || '';
        document.body.style.overflow = 'hidden';
        backdrop.hidden = false;
        backdrop.setAttribute('aria-hidden', 'false');

        if (document.documentElement.lang === 'en' && window.W_LEAGUE_EN_I18N && typeof window.W_LEAGUE_EN_I18N.applyToSubtree === 'function') {
            window.W_LEAGUE_EN_I18N.applyToSubtree(backdrop);
        }
    }

    if (typeof window !== 'undefined') {
        window.MatchdayLeadersAPI = {
            ensureLoaded,
            getPlayerAwards,
            openDayModal,
            buildMvpVisualData
        };
    }

    async function init() {
        const host = document.getElementById('home-awards-section');
        if (!host) return;

        const dateSel = document.getElementById('ma-date-select');
        const gridEl = document.getElementById('ma-grid');

        document.querySelectorAll('.ma-mobile-tab').forEach(btn => {
            btn.addEventListener('click', () => {
                activeMobileDiv = btn.dataset.div || 'premier';
                syncMobileTabs();
            });
        });

        host.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-ma-save-div]');
            if (!btn) return;
            exportAwardCard(btn.dataset.maSaveDiv, btn.dataset.maSaveDate, btn);
        });

        let initialAwards = null;
        try {
            initialAwards = await ensureLoaded();
            if (!initialAwards) throw new Error('データの取得に失敗しました');
        } catch (err) {
            const mainStatus = getMainLatestGameDayStatus();
            if (mainStatus && mainStatus.isProvisional) {
                const mobileTabsEl = document.querySelector('#home-awards-section .ma-mobile-tabs');
                if (mobileTabsEl) mobileTabsEl.hidden = true;
                if (gridEl) gridEl.innerHTML = renderPendingCardHtml();
            } else if (gridEl) {
                gridEl.innerHTML = `<div class="ma-empty-card">アワードデータの読み込みに失敗しました: ${esc(err.message)}</div>`;
            }
            return;
        }

        applyAwardsDataToDom(initialAwards, false);
        if (dateSel) {
            dateSel.addEventListener('change', () => renderDay(dateSel.value));
        }

        window.addEventListener('resize', () => {
            requestAnimationFrame(syncHeroBoxHeights);
        });

        if (typeof MutationObserver === 'function') {
            const themeObs = new MutationObserver((mutations) => {
                for (const m of mutations) {
                    if (m.attributeName === 'data-theme' && dateSel && dateSel.value) {
                        renderDay(dateSel.value);
                        break;
                    }
                }
            });
            themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
        }
    }

    document.addEventListener('DOMContentLoaded', init);
})();
