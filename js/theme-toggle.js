/**
 * W+ | いつもの女子バスケ観戦に、ささやかなワクワクを+ — ライト / ダーク テーマ切替コントローラ
 *
 * - 初回アクセス時（localStorage未保存時）:
 *     window.matchMedia('(prefers-color-scheme: dark)') で端末のOS設定を自動反映
 *     （html に data-default-theme="dark" が明示されているテスト画面ではダーク優先）
 * - 手動切替: ヘッダーの「☀️ / 🌙」切替ボタンで即時反映＆ localStorage ('w_league_theme') へ保存
 * - OS設定変更時: 未保存（自動モード）ならOS側の変更にリアルタイム追従
 * - Plotly グラフもミッドナイトスレート配色へ自動変換＆切替時にリアルタイム再描画
 */
(function initThemeToggle() {
    'use strict';

    const THEME_KEY = 'w_league_theme';
    const DARK_VARIANT_KEY = 'w_league_dark_variant';
    /**
     * ダークモードのデフォルト配色バリアント（1行変更で全体ロールバック可能）
     * - 'carbon' : 新ダークカラー（背景 #0D1117 / カード #161B22 / アクセント #1F4EA3）
     * - 'navy'   : 旧ダークカラー（背景 #0B1120 / カード #162033 / アクセント #2563EB）
     */
    const DEFAULT_DARK_VARIANT = 'carbon';
    const LIGHT_THEME_COLOR = '#1B2742';

    const DARK_VARIANT_TOKENS = {
        carbon: {
            themeColor: '#0D1117',
            base: '#0D1117',
            surface: '#161B22',
            elevated: '#1E242C',
            text: '#E6EDF3',
            subtext: '#C9D1D9',
            muted: '#8B949E',
            accent: '#9198A1',
            grid: 'rgba(240,246,252,0.10)',
            axis: 'rgba(240,246,252,0.22)',
            heatmapScale: [
                [0.0, '#16356B'],
                [0.25, '#1F4EA3'],
                [0.5, '#1E242C'],
                [0.75, '#C83453'],
                [1.0, '#FB7185']
            ]
        },
        navy: {
            themeColor: '#0B1120',
            base: '#0B1120',
            surface: '#162033',
            elevated: '#1F2D47',
            text: '#F1F5F9',
            subtext: '#CBD5E1',
            muted: '#94A3B8',
            accent: '#60A5FA',
            grid: 'rgba(255,255,255,0.10)',
            axis: 'rgba(255,255,255,0.22)',
            heatmapScale: [
                [0.0, '#1E3A8A'],
                [0.25, '#2563EB'],
                [0.5, '#1F2D47'],
                [0.75, '#E11D48'],
                [1.0, '#FB7185']
            ]
        }
    };

    function normalizeDarkVariant(v) {
        return (v === 'navy' || v === 'legacy-navy') ? 'navy' : 'carbon';
    }

    function getCurrentDarkVariant() {
        const attr = document.documentElement.getAttribute('data-dark-variant');
        if (attr === 'navy' || attr === 'carbon') return attr;
        return DEFAULT_DARK_VARIANT;
    }

    function getActiveDarkTokens() {
        return DARK_VARIANT_TOKENS[getCurrentDarkVariant()] || DARK_VARIANT_TOKENS.carbon;
    }

    // 共通アクセント・チームカラー用 Plotly 配色マップ（ベース/サーフェスはバリアント連動）
    const DARK_COLOR_MAP_COMMON = {
        '#d5cfc3': '#334155',
        '#b8b0a2': '#475569',
        '#8e887b': '#64748B',
        '#d63649': '#FB7185',
        '#c92a3e': '#FB7185',
        '#2e5e4e': '#5FA68E',
        '#9e7e45': '#E8C57B',
        '#8a6d3b': '#E8C57B',
        // チームカラー（文字・ライン用：ダーク背景で視認性の高い明度）
        '#2a4e8c': '#7EB4FF',
        '#6e4b9e': '#C4A1FF',
        '#2a7b50': '#4ADE80',
        '#247a61': '#5FA68E',
        '#2b7499': '#67C6F0',
        '#347a9e': '#7DD3FC',
        '#b93138': '#F87171',
        '#c8283b': '#FB7185',
        '#b82e58': '#F472B6',
        '#c98a1a': '#FBBF24'
    };

    // 棒グラフ (type: 'bar') 専用の落ち着いた中明度パレット（面積が大きくても眩しくならないトーン）
    const DARK_BAR_COLOR_MAP = {
        '#1b2742': '#3B6CB7',   // 落ち着いたスレートブルー（主系列・2P等）
        '#d63649': '#B84556',   // 落ち着いたディープローズ（3P・強調）
        '#c92a3e': '#B84556',
        '#9e7e45': '#B5924C',   // 落ち着いたアンティークゴールド（WIA+・FT等）
        '#8a6d3b': '#B5924C',
        '#2e5e4e': '#2F7D63',   // 落ち着いたフォレストセージ
        '#4f6d8a': '#4B6F94',   // スレート
        '#c26a4a': '#B06148',   // テラコッタ
        '#7a4461': '#8A5474',   // プラム
        '#3b7a75': '#3A7A75',   // ティール
        '#6b5b8a': '#746399',
        '#b58b52': '#B5924C',
        '#d5cfc3': '#334155',   // 未決・オフコート等の控えめスレート
        '#b8b0a2': '#475569',
        '#8e887b': '#64748B',
        // チームカラーが棒グラフに使われる場合（対戦相手別など）も落ち着いたトーンに統一
        '#2a4e8c': '#4673B8',   // クーガーズ
        '#c8283b': '#B84050',   // 富士通
        '#b82e58': '#A84266',   // デンソー
        '#2a7b50': '#348259',   // トヨタ自動車
        '#c85a8a': '#B55B84',   // シャンソン
        '#c95b2b': '#BA5E36',   // トヨタ紡織
        '#2b7499': '#3A7DA0',   // アイシン
        '#b93138': '#B34046',   // 三菱電機
        '#347a9e': '#4283A6',   // 羽田
        '#6e4b9e': '#7E5CAD',   // 山梨
        '#d06332': '#BD633A',   // アランマーレ
        '#b87824': '#B88336',   // 新潟
        '#c93b5b': '#B84862',   // 広島
        '#247a61': '#2E8269',   // SMBC
        '#c98a1a': '#BA892F'    // ENEOS
    };

    function getCurrentTheme() {
        return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    }

    function deepCloneSafe(obj) {
        if (obj === null || typeof obj !== 'object') return obj;
        if (Array.isArray(obj)) return obj.map(deepCloneSafe);
        if (ArrayBuffer.isView(obj)) return new obj.constructor(obj);
        const out = {};
        for (const k of Object.keys(obj)) {
            out[k] = deepCloneSafe(obj[k]);
        }
        return out;
    }

    function mapColorForDark(val, isBar) {
        if (typeof val !== 'string') return val;
        const lower = val.trim().toLowerCase();
        if (isBar && DARK_BAR_COLOR_MAP[lower]) return DARK_BAR_COLOR_MAP[lower];
        const tk = getActiveDarkTokens();
        if (lower === '#fdfaf6' || lower === '#ffffff' || lower === '#fff') return tk.surface;
        if (lower === '#f3efea') return tk.base;
        if (lower === '#f7f2ec' || lower === '#faf8f4') return tk.elevated;
        if (lower === '#ede8df' || lower === '#e5ded6') return tk.grid;
        if (lower === '#cfc8bc') return tk.axis;
        if (lower === '#1c2230' || lower === '#151f33' || lower === '#0f172a') return tk.text;
        if (lower === '#1b2742') return tk.accent;
        if (lower === '#6e7484' || lower === '#64748b') return tk.muted;
        if (lower === '#4b5870' || lower === '#475569') return tk.subtext;
        if (DARK_COLOR_MAP_COMMON[lower]) return DARK_COLOR_MAP_COMMON[lower];
        return val;
    }

    function transformLayoutForDark(layout) {
        const cloned = deepCloneSafe(layout || {});
        const tk = getActiveDarkTokens();
        const walk = (node, keyName) => {
            if (!node || typeof node !== 'object') return;
            if (Array.isArray(node)) {
                node.forEach(item => walk(item, keyName));
                return;
            }
            for (const k of Object.keys(node)) {
                const v = node[k];
                if (typeof v === 'string') {
                    if (
                        k === 'paper_bgcolor' ||
                        k === 'plot_bgcolor' ||
                        k === 'bgcolor' ||
                        k === 'gridcolor' ||
                        k === 'zerolinecolor' ||
                        k === 'linecolor' ||
                        k === 'bordercolor' ||
                        k === 'color'
                    ) {
                        if (keyName === 'hoverlabel') {
                            if (k === 'bgcolor') node[k] = tk.base;
                            else if (k === 'bordercolor') node[k] = tk.accent;
                            else if (k === 'color') node[k] = tk.text;
                        } else {
                            node[k] = mapColorForDark(v);
                        }
                    }
                } else if (v && typeof v === 'object') {
                    walk(v, k);
                }
            }
        };
        walk(cloned, '');
        cloned.paper_bgcolor = tk.surface;
        cloned.plot_bgcolor = tk.surface;
        if (!cloned.font) cloned.font = {};
        cloned.font.color = tk.text;
        return cloned;
    }

    function transformDataForDark(data) {
        const cloned = deepCloneSafe(data || []);
        if (!Array.isArray(cloned)) return cloned;
        const tk = getActiveDarkTokens();
        cloned.forEach(trace => {
            if (!trace || typeof trace !== 'object') return;
            const isBar = trace.type === 'bar';
            if (trace.type === 'heatmap' && Array.isArray(trace.colorscale)) {
                trace.colorscale = tk.heatmapScale;
            }
            if (trace.marker && typeof trace.marker === 'object') {
                if (typeof trace.marker.color === 'string') {
                    trace.marker.color = mapColorForDark(trace.marker.color, isBar);
                } else if (Array.isArray(trace.marker.color)) {
                    trace.marker.color = trace.marker.color.map(c =>
                        typeof c === 'string' ? mapColorForDark(c, isBar) : c
                    );
                }
                if (trace.marker.line && typeof trace.marker.line.color === 'string') {
                    const lc = trace.marker.line.color.toLowerCase();
                    if (lc === '#ffffff' || lc === '#fff' || lc === '#fdfaf6') {
                        trace.marker.line.color = tk.surface;
                    } else {
                        trace.marker.line.color = mapColorForDark(trace.marker.line.color, isBar);
                    }
                }
            }
            if (trace.line && typeof trace.line.color === 'string') {
                trace.line.color = mapColorForDark(trace.line.color, false);
            }
            if (trace.textfont && typeof trace.textfont.color === 'string') {
                trace.textfont.color = mapColorForDark(trace.textfont.color, false);
            } else if (isBar && trace.text) {
                trace.textfont = { ...(trace.textfont || {}), color: tk.text };
            }
        });
        return cloned;
    }

    // 描画済み Plotly グラフの元データ（ライト用）を保持し、テーマ切替時に再描画
    const trackedPlots = new Map();

    function wrapPlotly() {
        const P = window.Plotly;
        if (!P || P.__themeWrapped) return;
        const origNewPlot = P.newPlot.bind(P);
        const origPurge = typeof P.purge === 'function' ? P.purge.bind(P) : null;

        P.newPlot = function themedNewPlot(elOrId, data, layout, config) {
            const el = typeof elOrId === 'string' ? document.getElementById(elOrId) : elOrId;
            if (el) {
                trackedPlots.set(el, {
                    data: deepCloneSafe(data),
                    layout: deepCloneSafe(layout),
                    config: config ? deepCloneSafe(config) : undefined
                });
            }
            if (getCurrentTheme() === 'dark') {
                return origNewPlot(
                    elOrId,
                    transformDataForDark(data),
                    transformLayoutForDark(layout),
                    config
                );
            }
            return origNewPlot(elOrId, data, layout, config);
        };

        if (origPurge) {
            P.purge = function themedPurge(elOrId) {
                const el = typeof elOrId === 'string' ? document.getElementById(elOrId) : elOrId;
                if (el) trackedPlots.delete(el);
                return origPurge(elOrId);
            };
        }

        P.__origNewPlotForTheme = origNewPlot;
        P.__themeWrapped = true;
    }

    function refreshTrackedPlots() {
        const P = window.Plotly;
        if (!P || typeof P.__origNewPlotForTheme !== 'function') return;
        const isDark = getCurrentTheme() === 'dark';
        trackedPlots.forEach((spec, el) => {
            if (!el || !document.body.contains(el)) {
                trackedPlots.delete(el);
                return;
            }
            try {
                const nextData = isDark ? transformDataForDark(spec.data) : deepCloneSafe(spec.data);
                const nextLayout = isDark ? transformLayoutForDark(spec.layout) : deepCloneSafe(spec.layout);
                P.__origNewPlotForTheme(el, nextData, nextLayout, spec.config);
            } catch (_) {
                // 非表示タブや未ロード時は無視
            }
        });
    }

    function updateThemeMeta(isDark) {
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) {
            meta.setAttribute('content', isDark ? getActiveDarkTokens().themeColor : LIGHT_THEME_COLOR);
        }
    }

    function applyDarkVariant(variant, persist) {
        const normalized = normalizeDarkVariant(variant);
        document.documentElement.setAttribute('data-dark-variant', normalized);
        if (persist) {
            try {
                localStorage.setItem(DARK_VARIANT_KEY, normalized);
            } catch (_) { }
        }
        const isDark = getCurrentTheme() === 'dark';
        updateThemeMeta(isDark);
        if (isDark) {
            refreshTrackedPlots();
        }
    }

    function getUrlDarkVariantOverride() {
        try {
            const params = new URLSearchParams(window.location.search);
            const raw = (params.get('darkVariant') || params.get('theme') || '').trim().toLowerCase();
            if (raw === 'navy' || raw === 'legacy-navy') return { variant: 'navy', forceDark: params.has('theme') };
            if (raw === 'carbon' || raw === 'carbon-dark') return { variant: 'carbon', forceDark: params.has('theme') };
        } catch (_) { }
        return null;
    }

    function resolveInitialDarkVariant() {
        const urlOverride = getUrlDarkVariantOverride();
        if (urlOverride) return urlOverride.variant;
        try {
            const saved = localStorage.getItem(DARK_VARIANT_KEY);
            if (saved === 'navy' || saved === 'carbon') return saved;
        } catch (_) { }
        return DEFAULT_DARK_VARIANT;
    }

    function syncRadios(theme) {
        document.querySelectorAll('input[name="site_theme"]').forEach(r => {
            r.checked = (r.value === theme);
        });
    }

    function applyTheme(theme, persist) {
        const normalized = theme === 'dark' ? 'dark' : 'light';
        const isDark = normalized === 'dark';

        if (isDark) {
            document.documentElement.setAttribute('data-theme', 'dark');
            document.body.classList.add('dark-theme');
        } else {
            document.documentElement.removeAttribute('data-theme');
            document.body.classList.remove('dark-theme');
        }

        updateThemeMeta(isDark);
        syncRadios(normalized);

        if (persist) {
            try {
                localStorage.setItem(THEME_KEY, normalized);
            } catch (_) { }
            if (typeof window.trackGaEvent === 'function') {
                window.trackGaEvent('theme_change', { theme: normalized });
            }
        }

        refreshTrackedPlots();
    }

    function getSavedTheme() {
        try {
            const saved = localStorage.getItem(THEME_KEY);
            if (saved === 'dark' || saved === 'light') return saved;
        } catch (_) { }
        return null;
    }

    function resolveInitialTheme() {
        const saved = getSavedTheme();
        if (saved) return saved;
        if (document.documentElement.getAttribute('data-default-theme') === 'dark') {
            return 'dark';
        }
        if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
            return 'dark';
        }
        return 'light';
    }

    // Plotly ラップを即時設定
    wrapPlotly();

    // 初回ダークバリアント適用（URLパラメータ > localStorage > DEFAULT_DARK_VARIANT）
    const urlVariantOverride = getUrlDarkVariantOverride();
    applyDarkVariant(resolveInitialDarkVariant(), Boolean(urlVariantOverride));

    // 初回テーマ適用（URL ?theme=navy|carbon > 保存済み > data-default-theme > OS設定 > light）
    applyTheme(urlVariantOverride && urlVariantOverride.forceDark ? 'dark' : resolveInitialTheme(), false);

    // OS設定変更時のリアルタイム自動追従（手動設定が未保存のときのみ）
    if (window.matchMedia) {
        const darkMq = window.matchMedia('(prefers-color-scheme: dark)');
        const onOsThemeChange = (e) => {
            if (!getSavedTheme() && document.documentElement.getAttribute('data-default-theme') !== 'dark') {
                applyTheme(e.matches ? 'dark' : 'light', false);
            }
        };
        if (typeof darkMq.addEventListener === 'function') {
            darkMq.addEventListener('change', onOsThemeChange);
        } else if (typeof darkMq.addListener === 'function') {
            darkMq.addListener(onOsThemeChange);
        }
    }

    // ラジオボタンのイベント登録（手動切替）
    document.querySelectorAll('input[name="site_theme"]').forEach(radio => {
        radio.addEventListener('change', (e) => {
            const nextTheme = e.target.value === 'dark' ? 'dark' : 'light';
            applyTheme(nextTheme, true);
            try {
                const plugins = window.Capacitor && window.Capacitor.Plugins;
                if (plugins && plugins.AppState && typeof plugins.AppState.sync === 'function') {
                    plugins.AppState.sync({ appearanceMode: nextTheme }).catch(function () { });
                }
            } catch (_) { }
        });
    });

    // デバッグ・外部参照・ロールバック比較用API
    window.W_LEAGUE_THEME = {
        get: getCurrentTheme,
        set: (t) => applyTheme(t, true),
        toggle: () => applyTheme(getCurrentTheme() === 'dark' ? 'light' : 'dark', true),
        resetToSystem: () => {
            try { localStorage.removeItem(THEME_KEY); } catch (_) { }
            applyTheme(resolveInitialTheme(), false);
        },
        // ダーク配色バリアント切替（'carbon' ⇔ 'navy'）
        getDarkVariant: getCurrentDarkVariant,
        setDarkVariant: (v) => applyDarkVariant(v, true),
        toggleDarkVariant: () => applyDarkVariant(getCurrentDarkVariant() === 'navy' ? 'carbon' : 'navy', true),
        resetDarkVariant: () => {
            try { localStorage.removeItem(DARK_VARIANT_KEY); } catch (_) { }
            applyDarkVariant(DEFAULT_DARK_VARIANT, false);
        }
    };
})();
