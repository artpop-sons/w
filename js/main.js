// =========================================================================
// Wリーグ プレミア 選手・チーム総合分析ダッシュボード メインスクリプト
// =========================================================================

// 共通レスポンシブ幅判定ヘルパー（WKWebView起動直後の仮想幅980px誤判定を防止）
// NOTE: JSで画面幅を判定する際は window.innerWidth を初期値でキャッシュせず、必ず本ヘルパーを使用すること
window.isMobileLayout = function isMobileLayout(maxWidth = 767) {
    if (typeof window.matchMedia === 'function') {
        return window.matchMedia(`(max-width: ${maxWidth}px)`).matches;
    }
    return (window.innerWidth || document.documentElement.clientWidth || 0) <= maxWidth;
};

// Plotly.js オンデマンド遅延ロード + 非表示グラフ描画スキップ（初回通信量約1MB削減）
(function setupLazyPlotly() {
    if (window.Plotly && !window.Plotly.__isLazyProxy) return;

    const PLOTLY_CDN_URL = 'https://cdn.plot.ly/plotly-2.27.0.min.js';
    const pendingPlots = new Map();
    let realPlotly = null;
    let loadingPromise = null;

    function resolveEl(idOrEl) {
        return typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
    }

    function isElVisible(el) {
        if (!el || !el.isConnected) return false;
        if (el.closest('[hidden]')) return false;
        const tabPanel = el.closest('.tab-panel');
        if (tabPanel && !tabPanel.classList.contains('active')) return false;
        return true;
    }

    function loadRealPlotly() {
        if (realPlotly) return Promise.resolve(realPlotly);
        if (loadingPromise) return loadingPromise;

        loadingPromise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = PLOTLY_CDN_URL;
            script.async = true;
            script.onload = () => {
                if (window.Plotly && !window.Plotly.__isLazyProxy) {
                    realPlotly = window.Plotly;
                    window.Plotly = lazyPlotlyProxy;
                    resolve(realPlotly);
                } else {
                    loadingPromise = null;
                    reject(new Error('Plotly failed to initialize'));
                }
            };
            script.onerror = () => {
                loadingPromise = null;
                reject(new Error('Plotly script load failed'));
            };
            document.head.appendChild(script);
        });
        return loadingPromise;
    }

    function flushVisiblePlots(scopeEl) {
        const toRender = [];
        pendingPlots.forEach((job, key) => {
            const el = resolveEl(job.target);
            if (!el) return;
            if (scopeEl && !scopeEl.contains(el)) return;
            if (isElVisible(el)) {
                toRender.push({ key, el, job });
            }
        });
        if (toRender.length === 0) return;

        loadRealPlotly().then(P => {
            toRender.forEach(({ key, el, job }) => {
                const latest = pendingPlots.get(key);
                if (!latest || latest !== job) return;
                if (!isElVisible(el)) return;
                pendingPlots.delete(key);
                try {
                    P.newPlot(el, job.data, job.layout, job.config);
                } catch (_) { }
            });
        }).catch(() => { });
    }

    const lazyPlotlyProxy = {
        __isLazyProxy: true,
        newPlot(target, data, layout, config) {
            const key = typeof target === 'string' ? target : (target && target.id) || target;
            const el = resolveEl(target);
            if (!el) return;
            const job = { target, data, layout, config };
            if (isElVisible(el)) {
                if (realPlotly) {
                    pendingPlots.delete(key);
                    return realPlotly.newPlot(el, data, layout, config);
                }
                pendingPlots.set(key, job);
                flushVisiblePlots(el.parentElement || null);
            } else {
                pendingPlots.set(key, job);
            }
        },
        purge(target) {
            const key = typeof target === 'string' ? target : (target && target.id) || target;
            pendingPlots.delete(key);
            if (realPlotly) {
                const el = resolveEl(target);
                if (el) {
                    try { realPlotly.purge(el); } catch (_) { }
                }
            }
        },
        Plots: {
            resize(el) {
                if (!realPlotly || !el) return;
                try { realPlotly.Plots.resize(el); } catch (_) { }
            }
        },
        flushVisiblePlots
    };

    window.Plotly = lazyPlotlyProxy;
})();

// フレンチカジュアル・チャートカラーシステム（全Plotlyグラフ共通）
const FC_CHART = {
    navy: '#1B2742',       // マリンネイビー（主系列・自チーム・成功・スタメン・2P）
    rouge: '#D63649',      // トリコロール・ルージュ（強調・3P・NBA補正・重要ライン）
    gold: '#9E7E45',       // シャンパンゴールド（独自指標WIA+・ベンチ・FT・ヒーブ）
    sage: '#2E5E4E',       // フレンチセージ（リバウンド・攻撃権創出・好調指標）
    steel: '#4F6D8A',      // スレートブルー（補助系列）
    terracotta: '#C26A4A', // テラコッタ（補助系列）
    plum: '#7A4461',       // ボルドー・プラム（補助系列）
    teal: '#3B7A75',       // ミュートティール（補助系列）
    muted: '#D5CFC3',      // ウォームグレージュ（失敗・失点・Off-Court・ベンチ層）
    mutedDark: '#B8B0A2',  // ウォームストーン（非選択・相手チーム）
    mutedLine: '#8E887B',  // ウォームグレー線（平均点線・参考ライン）
    grid: '#EDE8DF',       // ウォームリネン・グリッド線
    zeroLine: '#CFC8BC',   // 基準線・軸線
    ink: '#1C2230',        // 本文インク
    inkMuted: '#6E7484',   // サブタイトル・軸目盛り
    fontFamily: "'Zen Kaku Gothic New', 'Josefin Sans', -apple-system, BlinkMacSystemFont, sans-serif",
    // トリコロール発散スケール（低=マリンネイビー ⇔ 平均=アイボリー ⇔ 高=ルージュ）
    heatmapScale: [
        [0.0, '#1B2742'],
        [0.25, '#5A7696'],
        [0.5, '#FAF8F4'],
        [0.75, '#E48A94'],
        [1.0, '#C92A3E']
    ]
};

function fcLayout(layout = {}) {
    const merged = {
        paper_bgcolor: '#FDFAF6',
        plot_bgcolor: '#FDFAF6',
        font: {
            family: FC_CHART.fontFamily,
            color: FC_CHART.ink,
            size: 12
        },
        hoverlabel: {
            bgcolor: '#1B2742',
            bordercolor: '#1B2742',
            font: {
                family: FC_CHART.fontFamily,
                color: '#FAF8F4',
                size: 12
            }
        },
        ...layout
    };
    if (merged.title && typeof merged.title === 'object') {
        merged.title = {
            ...merged.title,
            font: {
                family: FC_CHART.fontFamily,
                color: FC_CHART.navy,
                size: 15,
                ...(merged.title.font || {})
            }
        };
    }
    if (merged.xaxis) {
        merged.xaxis = {
            gridcolor: FC_CHART.grid,
            zerolinecolor: FC_CHART.zeroLine,
            linecolor: FC_CHART.zeroLine,
            tickfont: { color: FC_CHART.inkMuted, size: 11 },
            titlefont: { color: FC_CHART.inkMuted, size: 12 },
            ...merged.xaxis
        };
    }
    if (merged.yaxis) {
        merged.yaxis = {
            gridcolor: FC_CHART.grid,
            zerolinecolor: FC_CHART.zeroLine,
            linecolor: FC_CHART.zeroLine,
            tickfont: { color: FC_CHART.inkMuted, size: 11 },
            titlefont: { color: FC_CHART.inkMuted, size: 12 },
            ...merged.yaxis
        };
    }
    if (merged.yaxis2) {
        merged.yaxis2 = {
            tickfont: { color: FC_CHART.inkMuted, size: 11 },
            titlefont: { color: FC_CHART.inkMuted, size: 12 },
            ...merged.yaxis2
        };
    }
    if (merged.polar) {
        merged.polar = {
            bgcolor: '#F7F2EC',
            ...merged.polar,
            angularaxis: {
                gridcolor: FC_CHART.grid,
                linecolor: FC_CHART.zeroLine,
                tickfont: { color: FC_CHART.ink, size: 11 },
                ...(merged.polar.angularaxis || {})
            },
            radialaxis: {
                gridcolor: FC_CHART.grid,
                linecolor: FC_CHART.zeroLine,
                tickfont: { color: FC_CHART.inkMuted, size: 10 },
                ...(merged.polar.radialaxis || {})
            }
        };
    }
    return merged;
}

const PALETTE = [
    '#1B2742', '#D63649', '#9E7E45', '#2E5E4E',
    '#4F6D8A', '#C26A4A', '#7A4461', '#3B7A75',
    '#6B5B8A', '#B58B52'
];

const TEAM_COLORS = {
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

let APP_STATE = {
    bundle: null,
    league: 'premier',    // 'premier' | 'future'
    players: [],
    earlyEntryRaw: [],
    earlyEntryPlayers: [],
    teams: [],
    heaveEvents: [],
    selectedPlayers: [],
    rule: 'normal',       // 'normal' | 'nba'
    statMode: 'avg',      // 'avg' | 'total' | 'per40'
    minMinutes: 0,
    radarNorm: 'filtered_max',
    teamFilter: 'all',
    cohortFilter: 'all',
    schoolFilter: 'all',
    searchQuery: '',
    rankingSortKey: 'W_IMPACT',
    rankingSortAsc: false,
    highlightsRankingSortKey: 'W_IMPACT',
    highlightsRankingSortAsc: false,
    highlightsRankingMode: 'avg',
    teamSortKey: '勝率',
    teamSortAsc: false,
    detailPlayerName: null,
    activeTab: 'tab-home'
};

const CAREER_CLUB_STATE = {
    cat: 'pts',
    scope: 'premier',
    bound: false
};

function syncCareerClubScopeButtons() {
    const section = document.getElementById('career-club-section');
    if (!section) return;
    const hasSplitDivBtns = Boolean(section.querySelector('.career-club-scope-btn[data-club-scope="premier"]'));
    const activeScope = CAREER_CLUB_STATE.scope || (APP_STATE.league || 'premier');
    const curDivLabel = APP_STATE.league === 'future' ? 'フューチャーのみ' : 'プレミアのみ';

    section.querySelectorAll('.career-club-scope-btn').forEach(btn => {
        const sc = btn.dataset.clubScope;
        if (sc === 'current') btn.textContent = curDivLabel;
        const isAct = hasSplitDivBtns
            ? (sc === activeScope)
            : (sc === activeScope || (sc === 'current' && activeScope !== 'all'));
        btn.classList.toggle('is-active', isAct);
        btn.classList.toggle('active', isAct);
        btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
    });
}

document.addEventListener('DOMContentLoaded', () => {
    initTableScrollHints();
    initCollapsibleCharts();
    loadInitialData();
    loadWLeagueNewsData();
    bindGlobalEvents();
    initFrenchCasualEmojiCleaner();
});

function initCollapsibleCharts() {
    document.querySelectorAll('.btn-toggle-charts').forEach(btn => {
        if (btn.dataset.boundChartToggle === '1') return;
        btn.dataset.boundChartToggle = '1';
        btn.addEventListener('click', () => {
            const targetId = btn.getAttribute('data-charts-target');
            const target = targetId ? document.getElementById(targetId) : null;
            if (!target) return;
            const willOpen = target.hidden;
            target.hidden = !willOpen;
            btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
            btn.textContent = willOpen
                ? (btn.getAttribute('data-label-close') || '分析グラフを閉じる')
                : (btn.getAttribute('data-label-open') || '分析グラフを表示する');
            if (willOpen) {
                requestAnimationFrame(() => {
                    if (window.Plotly) {
                        if (typeof Plotly.flushVisiblePlots === 'function') {
                            Plotly.flushVisiblePlots(target);
                        }
                        if (Plotly.Plots && typeof Plotly.Plots.resize === 'function') {
                            target.querySelectorAll('.js-plotly-plot').forEach(plotEl => {
                                try { Plotly.Plots.resize(plotEl); } catch (_) { }
                            });
                        }
                    }
                    window.dispatchEvent(new Event('resize'));
                });
            }
        });
    });
}

function initFrenchCasualEmojiCleaner() {
    if (!document.body || !document.body.classList.contains('french-casual-theme')) return;
    const ALL_EMOJI_RE = /(?:[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u26A0-\u26FF\u2702-\u27B0][\uFE0E\uFE0F\u200D\u{1F3FB}-\u{1F3FF}]*)+[ \t]*/gu;
    const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT']);
    function cleanTextNode(node) {
        if (!node || !node.nodeValue) return;
        const p = node.parentElement;
        if (!p || SKIP_TAGS.has(p.tagName)) return;
        ALL_EMOJI_RE.lastIndex = 0;
        if (ALL_EMOJI_RE.test(node.nodeValue)) {
            ALL_EMOJI_RE.lastIndex = 0;
            const cleaned = node.nodeValue.replace(ALL_EMOJI_RE, '');
            if (cleaned !== node.nodeValue) {
                node.nodeValue = cleaned;
            }
        }
    }
    function stripAllEmojis(root) {
        if (!root) return;
        if (root.nodeType === Node.TEXT_NODE) {
            cleanTextNode(root);
            return;
        }
        if (root.nodeType !== Node.ELEMENT_NODE || SKIP_TAGS.has(root.tagName)) return;
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                const p = node.parentElement;
                if (!p || SKIP_TAGS.has(p.tagName)) return NodeFilter.FILTER_REJECT;
                return NodeFilter.FILTER_ACCEPT;
            }
        });
        let n;
        while ((n = walker.nextNode())) {
            cleanTextNode(n);
        }
    }
    let scheduled = false;
    const pendingRoots = new Set();
    const pendingTextNodes = new Set();
    function scheduleStrip() {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(() => {
            scheduled = false;
            const roots = Array.from(pendingRoots);
            const texts = Array.from(pendingTextNodes);
            pendingRoots.clear();
            pendingTextNodes.clear();
            roots.forEach(node => {
                if (node && node.isConnected) stripAllEmojis(node);
            });
            texts.forEach(node => {
                if (node && node.isConnected) cleanTextNode(node);
            });
        });
    }
    stripAllEmojis(document.body);
    if (typeof MutationObserver !== 'undefined') {
        const obs = new MutationObserver((mutations) => {
            let hasWork = false;
            for (let i = 0; i < mutations.length; i++) {
                const m = mutations[i];
                if (m.type === 'characterData') {
                    if (m.target && m.target.nodeType === Node.TEXT_NODE) {
                        pendingTextNodes.add(m.target);
                        hasWork = true;
                    }
                } else if (m.type === 'childList' && m.addedNodes && m.addedNodes.length) {
                    for (let j = 0; j < m.addedNodes.length; j++) {
                        const added = m.addedNodes[j];
                        if (added.nodeType === Node.ELEMENT_NODE) {
                            if (!SKIP_TAGS.has(added.tagName)) {
                                pendingRoots.add(added);
                                hasWork = true;
                            }
                        } else if (added.nodeType === Node.TEXT_NODE) {
                            pendingTextNodes.add(added);
                            hasWork = true;
                        }
                    }
                }
            }
            if (hasWork) scheduleStrip();
        });
        obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
}

// -------------------------------------------------------------------------
// 1. データ読み込み (JSバンドル即時利用 + fetchフォールバック)
// -------------------------------------------------------------------------
function loadInitialData() {
    if (window.W_LEAGUE_BUNDLE) {
        hydrateBundle(window.W_LEAGUE_BUNDLE, window.W_LEAGUE_BUNDLE.source_file || 'W_League_Stats_Premire.csv');
        return;
    }
    const cacheBuster = Date.now();
    fetch(`data/w_premire_full_data.json?t=${cacheBuster}`, { cache: 'no-store' })
        .then(res => {
            if (!res.ok) throw new Error('HTTP status ' + res.status);
            return res.json();
        })
        .then(bundle => {
            hydrateBundle(bundle, bundle.source_file || 'W_League_Stats_Premire.csv');
        })
        .catch(() => {
            alert('データの読み込みに失敗しました。w_player_data.py を実行するか、画面右上の「CSV直接読込」からCSVファイルを選択してください。');
        });
}

function hydrateBundle(bundle, sourceLabel) {
    APP_STATE.bundle = bundle;
    APP_STATE.schedule = bundle.schedule || [];

    applyLeagueDivision(APP_STATE.league || 'premier');
    syncEarlyEntryPlayersWithBundle();
    renderEarlyEntryQuickBanners();
    if (typeof window.invalidateMatchCenterDetailsCache === 'function') {
        window.invalidateMatchCenterDetailsCache();
    }
    if (typeof window.renderHomeMatchCenter === 'function') {
        window.renderHomeMatchCenter();
    }
    initHomeQuickSearch();
    applyInitialUrlParams();
    loadEarlyEntryProfiles();
}

let _initialUrlApplied = false;
function applyInitialUrlParams() {
    if (_initialUrlApplied) return;
    _initialUrlApplied = true;
    try {
        const params = new URLSearchParams(location.search);
        const reqDiv = (params.get('div') || '').toLowerCase();
        if ((reqDiv === 'premier' || reqDiv === 'future') && reqDiv !== APP_STATE.league) {
            applyLeagueDivision(reqDiv);
        }
        const reqPlayer = (params.get('player') || '').trim();
        if (reqPlayer && APP_STATE.bundle) {
            const norm = (s) => String(s || '').replace(/[\s\u3000]+/g, '');
            const targetNorm = norm(reqPlayer);
            const allPools = [
                ...(APP_STATE.bundle.premier?.players || []),
                ...(APP_STATE.bundle.future?.players || []),
                ...(APP_STATE.earlyEntryPlayers || [])
            ];
            const hit = allPools.find(p => p['選手名'] === reqPlayer || norm(p['選手名']) === targetNorm);
            if (hit) {
                jumpToPlayerAcrossDivisions(hit['選手名']);
                return;
            }
        }
        // 分析タブ（tab-compare / tab-pbp）のボタンが存在する場合（index-local.html 等）のみ直リンクを許可
        const hasPbpTabBtn = !!document.querySelector('.tab-btn[data-tab="tab-pbp"]');
        const reqPbp = (params.get('pbp') || '').trim().toLowerCase();
        if (hasPbpTabBtn && reqPbp) {
            switchTab('tab-pbp');
            selectPbpTeam(reqPbp);
            return;
        }
        const reqTab = (params.get('tab') || '').trim().toLowerCase();
        if (reqTab) {
            const fullId = reqTab.startsWith('tab-') ? reqTab : `tab-${reqTab}`;
            const isHiddenPublicTab = ['tab-compare', 'tab-pbp'].includes(fullId)
                && !document.querySelector(`.tab-btn[data-tab="${fullId}"]`);
            if (!isHiddenPublicTab && document.getElementById(fullId)) {
                switchTab(fullId);
            }
        }
        const wantsAdminMsg = params.has('message')
            || params.has('msg')
            || location.hash.toLowerCase() === '#message';
        if (wantsAdminMsg) {
            setTimeout(() => {
                if (typeof window.openAdminMsgModal === 'function') {
                    window.openAdminMsgModal();
                }
            }, 60);
        }
        const wantsNotice = params.has('notice')
            || location.hash.toLowerCase() === '#notice';
        if (wantsNotice) {
            setTimeout(() => {
                if (typeof window.openNoticeModal === 'function') {
                    window.openNoticeModal();
                }
            }, 60);
        }
        updateSeoMetadata();
    } catch (_) { }
}

function buildPlayerShareUrl(playerName) {
    const origin = (location.origin && location.origin !== 'null') ? location.origin : '';
    const cleanPath = (location.protocol === 'http:' || location.protocol === 'https:')
        ? location.pathname.replace(/\/index\.html$/i, '/')
        : location.pathname;
    const base = `${origin}${cleanPath}`;
    const q = new URLSearchParams();
    q.set('player', playerName);
    return `${base}?${q.toString()}`;
}

const SEO_SITE_ORIGIN = 'https://artpop-sons.github.io/w/';
const SEO_BASE_TITLE = 'W+ | いつもの女子バスケ観戦に、ささやかなワクワクを+';
const SEO_BASE_DESC = 'Wリーグ（プレミア・フューチャー）2026-27シーズンの最新ニュース・試合日程＆見どころ・チーム順位・選手プロフィール＆公式戦通算 記録達成クラブをまとめた Wリーグ 応援ファンサイト。';

function updateSeoMetadata() {
    const tab = APP_STATE.activeTab || 'tab-home';
    const divJp = APP_STATE.league === 'future' ? 'フューチャー' : 'プレミア';
    let title = SEO_BASE_TITLE;
    let desc = SEO_BASE_DESC;
    let canonical = SEO_SITE_ORIGIN;

    if (tab === 'tab-player' && APP_STATE.detailPlayerName) {
        const p = findPlayerForDetail(APP_STATE.detailPlayerName);
        const pName = APP_STATE.detailPlayerName;
        const teamName = p ? p['チーム名'] : '';
        const pos = p && p['ポジション'] && p['ポジション'] !== '-' ? p['ポジション'] : '';
        if (isEarlyEntryPlayer(p)) {
            const safeNum = getSafePlayerNum(p);
            title = `${pName}｜2026-27 アーリーエントリー特別プロフィール｜${SEO_BASE_TITLE}`;
            desc = `${pName}（${teamName}${safeNum ? ` #${safeNum}` : ''}${pos ? `・${pos}` : ''}）の2026-27 アーリーエントリー特別プロフィール、高校・世代別国際大会スタッツ、加入先在籍選手との比較データを掲載。`;
        } else {
            const pts = p ? Number(p['ポイント'] || 0).toFixed(1) : '';
            const reb = p ? Number(p['トータルリバウンド数'] || 0).toFixed(1) : '';
            const ast = p ? Number(p['アシスト数'] || 0).toFixed(1) : '';
            title = `${pName}｜スタッツ・分析｜${SEO_BASE_TITLE}`;
            desc = p
                ? `${pName}（${teamName}${pos ? `・${pos}` : ''}）の2026-27シーズン成績（平均${pts}得点・${reb}リバウンド・${ast}アシスト）、公式戦通算 記録達成クラブ、試合別ログ、類似タイプ選手を掲載。`
                : `${pName}のWリーグ 2026-27シーズン個人成績・プロフィール・通算記録。`;
        }
        const q = new URLSearchParams();
        q.set('player', pName);
        canonical = `${SEO_SITE_ORIGIN}?${q.toString()}`;
    } else if (tab === 'tab-fanzone') {
        title = `Wリーグ 試合日程・見どころ・対戦カード予習｜${SEO_BASE_TITLE}`;
        desc = `Wリーグ 2026-27シーズンの試合日程、対戦カード予習、週間ベスト5＆好調選手、出身校別ランキングをまとめた観戦ガイド。`;
        canonical = `${SEO_SITE_ORIGIN}?tab=fanzone`;
    } else if (tab === 'tab-highlights') {
        title = `Wリーグ ${divJp} チーム順位・個人成績｜${SEO_BASE_TITLE}`;
        desc = `Wリーグ ${divJp} のチーム順位表、6thプレイヤー・クラッチ・ホットライン・ポジション別TOPランキング、チーム攻守マトリクス＆特性ヒートマップを掲載。`;
        canonical = `${SEO_SITE_ORIGIN}?tab=highlights${APP_STATE.league === 'future' ? '&div=future' : ''}`;
    } else if (tab === 'tab-compare') {
        title = `Wリーグ ${divJp} 選手比較・6軸レーダー＆散布図分析｜${SEO_BASE_TITLE}`;
        desc = `Wリーグ ${divJp} の複数選手を6軸レーダーチャート・ボリューム比較・散布図で徹底比較できるインタラクティブ分析ツール。`;
        canonical = `${SEO_SITE_ORIGIN}?tab=compare${APP_STATE.league === 'future' ? '&div=future' : ''}`;
    } else if (tab === 'tab-pbp') {
        const meta = PBP_STATE.activeSlug ? getPbpTeamMeta(PBP_STATE.activeSlug) : null;
        if (meta) {
            title = `${meta.name} Play-by-Play 6軸高度分析｜${SEO_BASE_TITLE}`;
            desc = `${meta.name} の全試合 Play-by-Play から復元した On/Off 得失点差、ラインナップ傾向、アシストホットライン、出場区間ローテーション、ATO展開を可視化。`;
            canonical = `${SEO_SITE_ORIGIN}?tab=pbp&pbp=${encodeURIComponent(PBP_STATE.activeSlug)}`;
        } else {
            title = `Wリーグ 全15チーム Play-by-Play 6軸高度分析｜${SEO_BASE_TITLE}`;
            desc = `Wリーグ全15チームの試合全40分を1秒単位で復元した Play-by-Play 高度分析（On/Off得失点差・ホットライン・ローテーション・ATO展開）。`;
            canonical = `${SEO_SITE_ORIGIN}?tab=pbp`;
        }
    } else if (tab === 'tab-club') {
        title = `Wリーグ 公式戦通算 記録達成クラブ一覧｜${SEO_BASE_TITLE}`;
        desc = `公式戦通算（プレーオフ含む）で得点・アシスト・リバウンド・出場試合・3P・スティール・ブロックの各マイルストーンを達成したWリーグ現役選手の記録達成クラブ一覧。`;
        canonical = `${SEO_SITE_ORIGIN}?tab=club`;
    } else if (tab === 'tab-videos') {
        title = `Wリーグ 動画シアター（ハイライト・公式動画）｜${SEO_BASE_TITLE}`;
        desc = `Wリーグ（プレミア・フューチャー）の公式ハイライト動画・注目プレー・関連チャンネル動画をまとめて視聴できる動画シアター。`;
        canonical = `${SEO_SITE_ORIGIN}?tab=videos`;
    } else if (tab === 'tab-links') {
        title = `Wリーグ 観戦・公式リンク集｜${SEO_BASE_TITLE}`;
        desc = `Wリーグ公式サイト・全15チーム公式サイト・SNS・チケット購入・配信視聴など、Wリーグ観戦に役立つ公式リンク集。`;
        canonical = `${SEO_SITE_ORIGIN}?tab=links`;
    } else if (tab === 'tab-nba') {
        title = `Wリーグ NBAヒーブ・ルール補正分析｜${SEO_BASE_TITLE}`;
        desc = `クォーター終了間際のロングシュート（ヒーブ）試投を除外した場合のWリーグ選手・チーム別3P%・eFG%・TS%の変化を可視化。`;
        canonical = `${SEO_SITE_ORIGIN}?tab=nba`;
    }

    document.title = title;
    const descEl = document.querySelector('meta[name="description"]');
    if (descEl) descEl.setAttribute('content', desc);
    const canonEl = document.querySelector('link[rel="canonical"]');
    if (canonEl) canonEl.setAttribute('href', canonical);
}

function syncUrlQuery() {
    updateSeoMetadata();
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    try {
        const q = new URLSearchParams();
        const tab = APP_STATE.activeTab || 'tab-home';
        if (tab === 'tab-player' && APP_STATE.detailPlayerName) {
            q.set('player', APP_STATE.detailPlayerName);
        } else if (tab === 'tab-pbp') {
            q.set('tab', 'pbp');
            if (PBP_STATE.activeSlug) q.set('pbp', PBP_STATE.activeSlug);
        } else if (tab !== 'tab-home') {
            q.set('tab', tab.replace(/^tab-/, ''));
        }
        if (APP_STATE.league === 'future' && tab !== 'tab-player') {
            q.set('div', 'future');
        }
        const qs = q.toString();
        const cleanPath = location.pathname.replace(/\/index\.html$/i, '/');
        const nextUrl = qs ? `${cleanPath}?${qs}` : cleanPath;
        history.replaceState(null, '', nextUrl);
    } catch (_) { }
}

function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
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
            document.execCommand('copy');
            document.body.removeChild(ta);
            resolve();
        } catch (err) {
            reject(err);
        }
    });
}

let _homeQuickSearchBound = false;
function initHomeQuickSearch() {
    if (_homeQuickSearchBound) return;
    const form = document.getElementById('home-quick-search');
    const input = document.getElementById('home-quick-search-input');
    const clearBtn = document.getElementById('home-quick-search-clear');
    const dropdown = document.getElementById('home-quick-search-results');
    if (!form || !input || !dropdown) return;
    _homeQuickSearchBound = true;

    const normText = (s) => String(s || '').toLowerCase().replace(/[\s\u3000・]+/g, '');
    const normEn = (s) => String(s || '').toLowerCase().replace(/[\s\u3000・･-]+/g, '');
    const QUICK_SEARCH_PLAYER_EN_OVERRIDES = {
        'ブライディー・ケネディー ハポアーティ': 'Bride Kennedy-Hopoate',
        '吉田 眞子': 'Mako Yoshida',
        'サーシャ グッドレット': 'Sasha Goodlett',
        'エミリー マデリーン カタリナ ポッター': 'Emily Madeleine Catharina Potter',
        'オシュリン シャリー ブラウン': 'Oshlynn Sharee Brown',
        'ニコル マーガレット フランソン': 'Nicole Margaret Fransson',
        'プレッチェル レイン アシュテン': 'Ashten Layne Prechtel'
    };
    const getTeamEnSearchText = (teamName) => {
        const t = String(teamName || '');
        if (!t) return '';
        if (t.includes('トヨタ紡織')) return 'Toyota Boshoku Sunshine Rabbits';
        if (t.includes('トヨタ自動車')) return 'Toyota Antelopes';
        if (t.includes('ENEOS') || t.includes('ＥＮＥＯＳ')) return 'ENEOS Sunflowers';
        if (t.includes('シャンソン')) return 'Chanson V-Magic';
        if (t.includes('富士通')) return 'Fujitsu Red Wave';
        if (t.includes('デンソー')) return 'Denso Iris';
        if (t.includes('日立ハイテク')) return 'Hitachi High-Tech Cougars';
        if (t.includes('アイシン')) return 'Aisin Wings';
        if (t.includes('SMBC')) return 'SMBC Tokyo Solua';
        if (t.includes('東京羽田')) return 'Tokyo Haneda Vickies';
        if (t.includes('山梨')) return 'Yamanashi Queenbees Yamanashi QB';
        if (t.includes('アランマーレ')) return 'Aranmare Akita Prestige International';
        if (t.includes('広島')) return 'Hiroshima Eaglets';
        if (t.includes('三菱電機')) return 'Mitsubishi Electric Koalas';
        if (t.includes('新潟')) return 'Niigata Albirex BB Rabbits';
        return '';
    };
    const getPlayerEnSearchVariants = (p) => {
        const jpNorm = String(p['選手名'] || '').trim().replace(/[\s\u3000]+/g, ' ');
        const rawEn = String(p['英語名'] || '').trim().replace(/\s+/g, ' ');
        const variants = [];
        if (rawEn) variants.push(rawEn);
        let firstLast = QUICK_SEARCH_PLAYER_EN_OVERRIDES[jpNorm] || '';
        if (!firstLast && window.W_LEAGUE_EN_I18N && typeof window.W_LEAGUE_EN_I18N.formatPlayerEnName === 'function') {
            firstLast = window.W_LEAGUE_EN_I18N.formatPlayerEnName(jpNorm, rawEn) || '';
        }
        if (!firstLast && rawEn) {
            const parts = rawEn.split(' ');
            firstLast = (parts.length >= 2 && !/[・･]/.test(jpNorm))
                ? [...parts.slice(1), parts[0]].join(' ')
                : rawEn;
        }
        if (firstLast) {
            variants.push(firstLast);
            const words = firstLast.split(/\s+/).filter(Boolean);
            if (words.length > 2) {
                variants.push(`${words[0]} ${words[words.length - 1]}`);
            }
        }
        return variants.map(normEn).filter(Boolean);
    };
    let currentMatches = [];

    const getAllDivisionPlayers = () => {
        if (!APP_STATE.bundle) return [];
        const prem = (APP_STATE.bundle.premier?.players || []).map(p => ({ p, div: 'P', divLabel: 'プレミア' }));
        const fut = (APP_STATE.bundle.future?.players || []).map(p => ({ p, div: 'F', divLabel: 'フューチャー' }));
        const ee = (APP_STATE.earlyEntryPlayers || []).map(p => ({
            p,
            div: p.division === 'future' ? 'F' : 'P',
            divLabel: p.division === 'future' ? 'フューチャー' : 'プレミア'
        }));
        return [...prem, ...fut, ...ee];
    };

    const closeDropdown = () => {
        dropdown.hidden = true;
    };

    const selectPlayer = (playerName) => {
        if (!playerName) return;
        closeDropdown();
        input.value = '';
        if (clearBtn) clearBtn.hidden = true;
        if (typeof closeMobileNavAccordion === 'function') {
            closeMobileNavAccordion();
        }
        if (typeof window.trackGaEvent === 'function') {
            window.trackGaEvent('quick_search_select', { player_name: playerName });
        }
        jumpToPlayerAcrossDivisions(playerName);
    };

    const renderMatches = (rawQuery) => {
        const q = normText(rawQuery);
        const qEn = normEn(rawQuery);
        if (clearBtn) clearBtn.hidden = rawQuery.length === 0;
        if (!q && !qEn) {
            currentMatches = [];
            closeDropdown();
            return;
        }
        const all = getAllDivisionPlayers();
        const scored = [];
        all.forEach(item => {
            const p = item.p;
            const nameN = normText(p['選手名']);
            const kanaN = normText(p['ふりがな'] || '');
            const enVariants = getPlayerEnSearchVariants(p);
            const courtN = normText(p['コートネーム']);
            const dispTeam = getPlayerDisplayTeam(p);
            const teamN = normText(dispTeam) + ' ' + normText(getTeamNickname(dispTeam));
            const teamEnN = normEn(getTeamEnSearchText(dispTeam));
            const careerN = normText(p['プレイ歴']) + ' ' + normText(p['出身高校'] || '');
            let score = 0;
            if (q && (nameN.startsWith(q) || (kanaN && kanaN.startsWith(q)))) score = 100;
            else if (q && (nameN.includes(q) || (kanaN && kanaN.includes(q)))) score = 85;
            else if (q && courtN && courtN !== '-' && courtN.includes(q)) score = 75;
            else if (qEn && enVariants.some(v => v.includes(qEn))) score = 70;
            else if ((q && teamN.includes(q)) || (qEn && teamEnN && teamEnN.includes(qEn))) score = 50;
            else if (q && careerN.includes(q)) score = 35;
            if (score > 0) {
                scored.push({ ...item, score });
            }
        });
        scored.sort((a, b) => b.score - a.score || (b.p['ポイント'] || 0) - (a.p['ポイント'] || 0));
        currentMatches = scored.slice(0, 10);

        if (currentMatches.length === 0) {
            const isEn = Boolean(document.body && document.body.classList.contains('lang-en'));
            const emptyMsg = isEn
                ? `No players found for "${escapeHtmlStr(rawQuery)}"`
                : `「${escapeHtmlStr(rawQuery)}」に一致する選手が見つかりませんでした`;
            dropdown.innerHTML = `<div class="hqs-empty${isEn ? ' notranslate' : ''}"${isEn ? ' translate="no"' : ''}>${emptyMsg}</div>`;
            dropdown.hidden = false;
            return;
        }

        dropdown.innerHTML = currentMatches.map(({ p, div, divLabel }) => {
            const teamNick = getTeamNickname(getPlayerDisplayTeam(p));
            const pos = p['ポジション'] && p['ポジション'] !== '-' ? p['ポジション'] : '';
            const court = p['コートネーム'] && p['コートネーム'] !== '-' ? `(${p['コートネーム']})` : '';
            const isEe = isEarlyEntryPlayer(p);
            const ppg = isEe ? '' : Number(p['ポイント'] || 0).toFixed(1);
            const statusBadge = getPlayerStatusBadgeHtml(p, true);
            const eePill = getEarlyEntryPillHtml(p, true);
            const rightStatHtml = isEe
                ? `<div class="hqs-item-stat is-ee">${escapeHtmlStr(pos || 'EE')}<small>${p.height_cm ? `${escapeHtmlStr(p.height_cm)}cm` : '26-27'}</small></div>`
                : `<div class="hqs-item-stat">${ppg}<small>PPG</small></div>`;
            return `
                <button type="button" class="hqs-item" role="option" data-hqs-player="${escapeHtmlStr(p['選手名'])}">
                    ${getPlayerPhotoHtml(p, 'table-avatar')}
                    <div class="hqs-item-main">
                        <div class="hqs-item-name">
                            <span>${formatPlayerNumPrefix(p)}${escapeHtmlStr(p['選手名'])}</span>
                            ${eePill}
                            ${statusBadge}
                            ${court ? `<span class="hqs-item-court">${escapeHtmlStr(court)}</span>` : ''}
                            ${pos ? `<span class="hqs-item-court">${escapeHtmlStr(pos)}</span>` : ''}
                        </div>
                        <div class="hqs-item-sub">
                            <span class="hqs-div-pill is-${div.toLowerCase()}">${divLabel}</span>
                            <span>${escapeHtmlStr(teamNick)}</span>
                        </div>
                    </div>
                    ${rightStatHtml}
                </button>
            `;
        }).join('');
        dropdown.hidden = false;

        dropdown.querySelectorAll('[data-hqs-player]').forEach(btn => {
            btn.addEventListener('click', () => selectPlayer(btn.dataset.hqsPlayer));
        });
    };

    input.addEventListener('input', () => renderMatches(input.value));
    window.__refreshHomeQuickSearchIfOpen = () => {
        if (!dropdown.hidden && input.value.trim()) {
            renderMatches(input.value);
        }
    };
    input.addEventListener('focus', () => {
        if (input.value.trim()) renderMatches(input.value);
    });
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (e.isComposing) return;
        if (currentMatches.length > 0) {
            selectPlayer(currentMatches[0].p['選手名']);
        }
    });
    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            input.value = '';
            clearBtn.hidden = true;
            currentMatches = [];
            closeDropdown();
            input.focus();
        });
    }
    document.addEventListener('click', (e) => {
        if (!form.contains(e.target)) closeDropdown();
    });
    input.addEventListener('keydown', (e) => {
        if (e.isComposing) return;
        if (e.key === 'Escape') {
            closeDropdown();
            input.blur();
        }
    });
}

function applyLeagueDivision(leagueKey) {
    if (!APP_STATE.bundle) return;
    APP_STATE.league = leagueKey;

    const divData = APP_STATE.bundle[leagueKey] || APP_STATE.bundle;
    APP_STATE.players = divData.players || APP_STATE.bundle.players || [];
    APP_STATE.teams = divData.teams || APP_STATE.bundle.teams || [];
    APP_STATE.heaveEvents = divData.heave_events || APP_STATE.bundle.heave_events || [];
    APP_STATE.clutchPlayers = divData.clutch_players || [];
    APP_STATE.clutchTeams = divData.clutch_teams || [];
    APP_STATE.hotlines = divData.hotlines || [];

    APP_STATE.teamFilter = 'all';
    APP_STATE.cohortFilter = 'all';
    APP_STATE.schoolFilter = 'all';
    APP_STATE.searchQuery = '';
    const searchInput = document.getElementById('player-search-input');
    if (searchInput) searchInput.value = '';

    // 最終更新データバッジ・タブ3タイトル・スケジュール初期フィルタ更新
    const isFuture = leagueKey === 'future';
    updateHeaderLastUpdatedBadge();
    const tab3Title = document.getElementById('tab3-league-title');
    if (tab3Title) {
        tab3Title.textContent = `Wリーグ ${isFuture ? 'フューチャー' : 'プレミア'} 全${APP_STATE.teams.length}チーム 総合スタッツ一覧`;
    }
    const schedLeagueSel = document.getElementById('fanzone-sched-league');
    if (schedLeagueSel) {
        schedLeagueSel.value = isFuture ? 'フューチャー' : 'プレミア';
    }

    // ラジオボタン・セクション内ピルタブの同期
    document.querySelectorAll('input[name="league_div"]').forEach(r => {
        r.checked = (r.value === leagueKey);
    });
    document.querySelectorAll('.leaders-div-tab[data-leaders-div]').forEach(btn => {
        const isAct = btn.dataset.leadersDiv === leagueKey;
        btn.classList.toggle('is-active', isAct);
        btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
    });
    if (CAREER_CLUB_STATE.scope !== 'all') {
        CAREER_CLUB_STATE.scope = leagueKey;
    }
    syncCareerClubScopeButtons();
    if (typeof window.syncTeamDirectoryDivision === 'function') {
        window.syncTeamDirectoryDivision(leagueKey);
    }

    // 初期選択: 平均10分以上の得点上位4名
    const eligible = APP_STATE.players
        .filter(p => p['出場時間_分'] >= 10)
        .sort((a, b) => b['ポイント'] - a['ポイント']);

    if (eligible.length >= 4) {
        APP_STATE.selectedPlayers = eligible.slice(0, 4).map(p => p['選手名']);
    } else {
        APP_STATE.selectedPlayers = APP_STATE.players.slice(0, 3).map(p => p['選手名']);
    }

    if (eligible.length > 0) {
        APP_STATE.detailPlayerName = eligible[0]['選手名'];
    } else if (APP_STATE.players.length > 0) {
        APP_STATE.detailPlayerName = APP_STATE.players[0]['選手名'];
    }

    populateSelectMenus();
    renderAll();

    const tpSearchLb = document.getElementById('tp-player-search-listbox');
    if (tpSearchLb && !tpSearchLb.hidden && typeof renderTpPlayerSearchResults === 'function') {
        renderTpPlayerSearchResults();
    }

    // 表示中タブのPlotlyリサイズ
    setTimeout(() => {
        resizeActiveTabPlots();
    }, 50);
}

function resizeActiveTabPlots() {
    const activePanel = document.getElementById(APP_STATE.activeTab);
    if (!activePanel || typeof Plotly === 'undefined') return;
    if (typeof Plotly.flushVisiblePlots === 'function') {
        Plotly.flushVisiblePlots(activePanel);
    }
    activePanel.querySelectorAll('.js-plotly-plot').forEach(plotDiv => {
        try {
            Plotly.Plots.resize(plotDiv);
        } catch (e) {
            // ignore hidden plot resize error
        }
    });
}

function getLatestGameDayStatus() {
    let latestDate = '';
    let latestDow = '';
    let totalGames = 0;
    let finishedGames = 0;
    let isProvisionalDay = false;

    const allSchedule = (APP_STATE.bundle && Array.isArray(APP_STATE.bundle.schedule))
        ? APP_STATE.bundle.schedule
        : [];

    // スケジュールデータ全体から完了済み試合の最新日を特定
    allSchedule.forEach(s => {
        if (!s || !s['実施済']) return;
        const d = s['試合日'];
        if (d && d >= latestDate) {
            if (d > latestDate) {
                latestDate = d;
                latestDow = s['曜日'] || '';
            } else if (!latestDow && s['曜日']) {
                latestDow = s['曜日'];
            }
        }
    });

    // スケジュールから最新日が取得できなかった場合のフォールバック（選手ログ）
    if (!latestDate) {
        (APP_STATE.players || []).forEach(p => {
            (p['試合ログ'] || []).forEach(g => {
                const d = g['試合日'];
                if (d && d >= latestDate) {
                    if (d > latestDate) {
                        latestDate = d;
                        latestDow = g['曜日'] || '';
                    } else if (!latestDow && g['曜日']) {
                        latestDow = g['曜日'];
                    }
                }
            });
        });
    }

    if (latestDate && allSchedule.length > 0) {
        const dayGames = allSchedule.filter(s => s && s['試合日'] === latestDate);
        totalGames = dayGames.length;
        finishedGames = dayGames.filter(s => Boolean(s['実施済'])).length;
        isProvisionalDay = dayGames.some(s => Boolean(s && s['is_provisional']));
        if (!latestDow && dayGames.length > 0 && dayGames[0]['曜日']) {
            latestDow = dayGames[0]['曜日'];
        }
    }

    const isInProgress = totalGames > 0 && finishedGames > 0 && finishedGames < totalGames;
    const hasUnfinishedGames = totalGames > 0 && finishedGames < totalGames;
    const isProvisional = isProvisionalDay || hasUnfinishedGames;

    return {
        latestDate,
        latestDow,
        totalGames,
        finishedGames,
        isInProgress,
        hasUnfinishedGames,
        isProvisionalDay,
        isProvisional
    };
}
window.getLatestGameDayStatus = getLatestGameDayStatus;

function isLatestGameDayProvisional() {
    if (getLatestGameDayStatus().isProvisional) return true;
    const maBadge = typeof document !== 'undefined' ? document.getElementById('ma-latest-game-date') : null;
    return Boolean(maBadge && maBadge.dataset && maBadge.dataset.provisionalPreview === 'true');
}

function syncHomeLeadersPendingState() {
    const isProv = isLatestGameDayProvisional();
    const section = typeof document !== 'undefined' ? document.querySelector('.home-leaders-section') : null;
    if (!section) return isProv;

    const divTabs = section.querySelector('.leaders-div-tabs');
    if (divTabs) {
        divTabs.hidden = isProv;
        divTabs.style.display = isProv ? 'none' : '';
    }

    const bar = document.getElementById('kpi-summary-bar');
    if (bar) {
        if (isProv) bar.innerHTML = '';
        bar.hidden = isProv;
        bar.style.display = isProv ? 'none' : '';
    }

    const top5Grid = section.querySelector('.home-top5-grid');
    if (top5Grid) {
        top5Grid.hidden = isProv;
        top5Grid.style.display = isProv ? 'none' : '';
    }

    let pendingEl = document.getElementById('home-leaders-pending');
    if (!pendingEl) {
        pendingEl = document.createElement('div');
        pendingEl.id = 'home-leaders-pending';
        pendingEl.className = 'ma-pending-card';
        pendingEl.setAttribute('role', 'status');
        pendingEl.setAttribute('aria-live', 'polite');
        pendingEl.innerHTML =
            '<div class="ma-pending-title">公式記録の確定を待っています</div>' +
            '<p class="ma-pending-sub">対象日の全試合の公式記録が確定次第、部門リーダー TOP 5 を公開します。</p>';
        const header = section.querySelector('.section-header');
        if (header && header.parentNode === section) {
            header.insertAdjacentElement('afterend', pendingEl);
        } else {
            section.prepend(pendingEl);
        }
    }
    pendingEl.hidden = !isProv;
    pendingEl.style.display = isProv ? '' : 'none';

    return isProv;
}
window.syncHomeLeadersPendingState = syncHomeLeadersPendingState;

function updateHeaderLastUpdatedBadge() {
    const el = document.getElementById('header-last-updated');
    const latestGameDateEls = Array.from(document.querySelectorAll('#leaders-latest-game-date, .js-latest-game-date'));
    const mcDateEl = document.getElementById('mc-latest-game-date');
    if (!el && latestGameDateEls.length === 0 && !mcDateEl) return;

    const isHistoryHeader = Boolean(el && el.dataset.historyHeader === 'true');

    // テスト環境・更新情報モード: 既に読み込み済みの bundle.updated_at のみを使い追加通信なしでヘッダー描画
    if (isHistoryHeader) {
        const rawUpd = (APP_STATE.bundle && APP_STATE.bundle.updated_at) ? String(APP_STATE.bundle.updated_at) : '';
        const m = rawUpd.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
        if (m) {
            const yy = Number(m[1]);
            const mm = parseInt(m[2], 10);
            const dd = parseInt(m[3], 10);
            const dt = new Date(yy, mm - 1, dd);
            const dow = isNaN(dt.getTime()) ? '' : ['日', '月', '火', '水', '木', '金', '土'][dt.getDay()];
            const dowPart = formatDowHtml(dow);
            el.innerHTML =
                `<span class="last-updated-label">更新情報：</span>` +
                `<span class="last-updated-val">${mm}/${dd}${dowPart}</span>` +
                `<svg class="uh-header-info-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
                `<circle cx="12" cy="12" r="9.5"></circle><line x1="12" y1="10.5" x2="12" y2="16"></line><circle cx="12" cy="7.5" r="0.6" fill="currentColor"></circle></svg>`;
        }
        if (latestGameDateEls.length === 0 && !mcDateEl) return;
    }

    const status = getLatestGameDayStatus();
    let { latestDate, latestDow, totalGames, finishedGames, isInProgress, isProvisional } = status;

    if (!latestDate) return;

    const parts = latestDate.split('/');
    let mmdd = latestDate;
    if (parts.length === 3) {
        const mm = parseInt(parts[1], 10);
        const dd = parseInt(parts[2], 10);
        mmdd = `${mm}/${dd}`;
        if (!latestDow) {
            const dt = new Date(Number(parts[0]), mm - 1, dd);
            if (!isNaN(dt.getTime())) {
                latestDow = ['日', '月', '火', '水', '木', '金', '土'][dt.getDay()];
            }
        }
    }

    const dowPart = formatDowHtml(latestDow);
    const suffixHtml = isInProgress
        ? `<span class="last-updated-progress">(${finishedGames}/${totalGames}試合)</span>`
        : '迄';
    const provisionalHtml = isProvisional
        ? '<span class="wplus-provisional" tabindex="0" role="note" aria-label="暫定データ（公式確定後に更新されます）" data-tooltip="公式確定後に更新されます">(暫定)</span>'
        : '';

    const gameDataHtml = `<span class="last-updated-label">試合データ：</span><span class="last-updated-val">${mmdd}${dowPart}${suffixHtml}${provisionalHtml}</span>`;

    if (el && !isHistoryHeader) {
        el.classList.toggle('is-in-progress', isInProgress);
        el.innerHTML = gameDataHtml;
    }
    if (latestGameDateEls.length > 0) {
        latestGameDateEls.forEach(node => {
            if (node.dataset && node.dataset.provisionalPreview === 'true') return;
            node.classList.toggle('is-in-progress', isInProgress);
            node.innerHTML = gameDataHtml;
        });
    }
    if (mcDateEl) {
        mcDateEl.classList.toggle('is-in-progress', isInProgress);
        mcDateEl.innerHTML = gameDataHtml.replace('試合データ：', 'スコアデータ：');
    }
    syncHomeLeadersPendingState();
    if (typeof window.syncMatchdayLeadersStatus === 'function') {
        window.syncMatchdayLeadersStatus();
    }
}
window.updateHeaderLastUpdatedBadge = updateHeaderLastUpdatedBadge;

// -------------------------------------------------------------------------
// 2. イベントバインディング
// -------------------------------------------------------------------------
function updateNavAccordionToggleState(toggleBtn, isOpen) {
    if (!toggleBtn) return;
    toggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    const closedLabel = toggleBtn.dataset.labelClosed;
    const openLabel = toggleBtn.dataset.labelOpen;
    if (!closedLabel || !openLabel) return; // 旧マークアップ (index.html) 互換ガード
    const isEn = Boolean(document.body && document.body.classList.contains('lang-en'));
    const nextLabel = isOpen
        ? (isEn ? 'Close' : openLabel)
        : (isEn ? 'Menu' : closedLabel);
    const labelEl = toggleBtn.querySelector('.nav-accordion-label');
    if (labelEl) labelEl.textContent = nextLabel;
    toggleBtn.setAttribute(
        'aria-label',
        isOpen
            ? (isEn ? 'Close menu' : 'メニューを閉じる')
            : (isEn ? 'Open menu' : 'メニューを開く')
    );
}

function syncMobileNavBackdrop(isOpen) {
    const backdrop = document.getElementById('mobile-nav-backdrop');
    if (backdrop) {
        backdrop.classList.toggle('is-open', Boolean(isOpen));
    }
}

function closeMobileNavAccordion() {
    const acc = document.getElementById('mobile-nav-accordion');
    const toggleBtn = document.getElementById('nav-accordion-toggle');
    if (acc) acc.classList.remove('is-open');
    syncMobileNavBackdrop(false);
    updateNavAccordionToggleState(toggleBtn, false);
}

// =========================================================================
// 誕生日が近い選手 抽出＆描画 (HOME: 前2日〜後7日 / 対戦予習: 前後7日)
// =========================================================================
function getNearbyBirthdayPlayers(playersList, minDays = -2, maxDays = 7, refDate = new Date()) {
    const today = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
    const results = [];
    const seen = new Set();

    (playersList || []).forEach(p => {
        const name = p['選手名'];
        if (!name || seen.has(name)) return;
        const bdayStr = p['生年月日'];
        if (!bdayStr || bdayStr === '-' || !bdayStr.includes('/')) return;
        const parts = bdayStr.split('/').map(Number);
        if (parts.length < 3 || !parts[1] || !parts[2]) return;
        const [, m, d] = parts;

        let bestDiff = 9999;
        for (const yr of [today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1]) {
            // 2/29生まれは平年の2/28として扱う
            let cand = new Date(yr, m - 1, d);
            if (m === 2 && d === 29 && cand.getMonth() !== 1) {
                cand = new Date(yr, 1, 28);
            }
            const diff = Math.round((cand.getTime() - today.getTime()) / 86400000);
            if (Math.abs(diff) < Math.abs(bestDiff)) {
                bestDiff = diff;
            }
        }

        if (bestDiff >= minDays && bestDiff <= maxDays) {
            seen.add(name);
            let statusLabel = '';
            if (bestDiff === 0) statusLabel = 'TODAY';
            else if (bestDiff === 1) statusLabel = '明日';
            else if (bestDiff > 1) statusLabel = `あと${bestDiff}日`;
            else if (bestDiff === -1) statusLabel = '昨日';
            else statusLabel = `${Math.abs(bestDiff)}日前`;

            results.push({
                player: p,
                diffDays: bestDiff,
                isToday: bestDiff === 0,
                dateLabel: `${m}/${d}`,
                statusLabel
            });
        }
    });

    // 並び順: 当日(0) -> これから迎える(+1, +2...) -> 直近迎えた(-1, -2...)
    results.sort((a, b) => {
        const group = (d) => (d === 0 ? 0 : (d > 0 ? 1 : 2));
        const ga = group(a.diffDays);
        const gb = group(b.diffDays);
        if (ga !== gb) return ga - gb;
        if (ga === 1) return a.diffDays - b.diffDays;
        if (ga === 2) return b.diffDays - a.diffDays;
        return a.player['選手名'].localeCompare(b.player['選手名'], 'ja');
    });

    return results;
}

function renderBirthdayChipsHtml(items, extraSet, opts = {}) {
    const isCompact = Boolean(opts && opts.compact);
    return items.map(item => {
        const p = item.player;
        const nick = getTeamNickname(p['チーム名']);
        const badgeCls = item.isToday
            ? 'bday-status-badge is-today'
            : (item.diffDays > 0 ? 'bday-status-badge is-upcoming' : 'bday-status-badge is-recent');
        const extraCls = extraSet && extraSet.has(item) ? ' is-bday-extra' : '';
        const miniRibbon = (!isCompact && item.isToday)
            ? '<span class="bday-today-mini-ribbon notranslate" translate="no">Happy Birthday</span>'
            : '';
        const statusText = item.isToday
            ? `${isCompact ? '★ ' : ''}<span class="bday-today-date">${item.dateLabel} </span>TODAY`
            : `${item.dateLabel}<span class="bday-status-sub"> (${item.statusLabel})</span>`;
        return `
            <button type="button" class="bday-chip ${item.isToday ? 'is-today' : ''}${extraCls}" data-bday-player="${escapeHtmlStr(p['選手名'])}" title="${escapeHtmlStr(p['選手名'])} (${escapeHtmlStr(p['チーム名'])}) の個人詳細を見る">
                ${miniRibbon}
                ${getPlayerPhotoHtml(p, 'birthday-avatar')}
                <span class="bday-chip-name">${escapeHtmlStr(p['選手名'])}${getEarlyEntryPillHtml(p, true)}</span>
                <span class="bday-chip-team">${escapeHtmlStr(nick)}</span>
                <span class="${badgeCls}">${statusText}</span>
            </button>
        `;
    }).join('');
}

let BIRTHDAY_TICKER_TIMER = null;
let BIRTHDAY_TICKER_PAUSED = false;
let BIRTHDAY_TICKER_HOVER_WIRED = false;
let BIRTHDAY_ALL_ITEMS = [];
let BIRTHDAY_MODAL_WIRED = false;

function closeBirthdayListModal() {
    const modal = document.getElementById('birthday-list-modal');
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
}

function wireBirthdayListModalOnce() {
    if (BIRTHDAY_MODAL_WIRED) return;
    const modal = document.getElementById('birthday-list-modal');
    const closeBtn = document.getElementById('close-bday-modal-btn');
    if (!modal) return;
    BIRTHDAY_MODAL_WIRED = true;

    if (closeBtn) {
        closeBtn.addEventListener('click', closeBirthdayListModal);
    }
    modal.addEventListener('click', (e) => {
        if (e.target === modal) closeBirthdayListModal();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal.classList.contains('open')) {
            closeBirthdayListModal();
        }
    });
}

function openBirthdayListModal(items) {
    wireBirthdayListModalOnce();
    const modal = document.getElementById('birthday-list-modal');
    const body = document.getElementById('bday-modal-body');
    if (!modal || !body) return;

    const list = Array.isArray(items) && items.length > 0 ? items : BIRTHDAY_ALL_ITEMS;
    const todayItems = list.filter(x => x.isToday);
    const nearItems = list.filter(x => !x.isToday && Math.abs(x.diffDays) <= 3);
    const otherItems = list.filter(x => Math.abs(x.diffDays) > 3);

    const modalKicker = modal.querySelector('.french-kicker');
    if (modalKicker) {
        modalKicker.textContent = todayItems.length > 0 ? 'Happy Birthday' : 'Birthdays';
    }

    const renderGroup = (title, groupItems, isTodayGroup = false) => {
        if (!groupItems.length) return '';
        const cards = groupItems.map(item => {
            const p = item.player;
            const nick = getTeamNickname(p['チーム名']);
            const badgeCls = item.isToday
                ? 'bday-status-badge is-today'
                : (item.diffDays > 0 ? 'bday-status-badge is-upcoming' : 'bday-status-badge is-recent');
            const statusText = item.isToday
                ? `★ <span class="bday-today-date">${item.dateLabel} </span>TODAY`
                : `${item.dateLabel} (${item.statusLabel})`;
            return `
                <button type="button" class="bday-modal-card${item.isToday ? ' is-today' : ''}" data-bday-player="${escapeHtmlStr(p['選手名'])}">
                    ${getPlayerPhotoHtml(p, 'birthday-avatar')}
                    <span class="bday-modal-card-info">
                        <span class="bday-modal-card-name">${escapeHtmlStr(p['選手名'])}${getEarlyEntryPillHtml(p, true)}</span>
                        <span class="bday-modal-card-team">${escapeHtmlStr(nick)}</span>
                    </span>
                    <span class="${badgeCls}">${statusText}</span>
                </button>
            `;
        }).join('');
        return `
            <div class="bday-modal-group${isTodayGroup ? ' is-today-group' : ''}">
                <div class="bday-modal-group-head">
                    <span class="bday-modal-group-title">${title}</span>
                    <span class="bday-modal-group-count">${groupItems.length}名</span>
                </div>
                <div class="bday-modal-grid">${cards}</div>
            </div>
        `;
    };

    body.innerHTML = `
        ${renderGroup('本日お誕生日', todayItems, true)}
        ${renderGroup('直近3日以内', nearItems)}
        ${renderGroup('今週のバースデー（4〜7日後）', otherItems)}
    `;

    body.querySelectorAll('[data-bday-player]').forEach(btn => {
        btn.addEventListener('click', () => {
            closeBirthdayListModal();
            jumpToPlayerAcrossDivisions(btn.dataset.bdayPlayer);
        });
    });

    closeMobileNavAccordion();
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
}

function renderHomeBirthdayBanner() {
    const banner = document.getElementById('home-birthday-banner');
    if (!banner) {
        if (window.WLeagueTodaysWPlus && typeof window.WLeagueTodaysWPlus.refreshBirthdays === 'function') {
            window.WLeagueTodaysWPlus.refreshBirthdays();
        }
        return;
    }

    if (BIRTHDAY_TICKER_TIMER) {
        clearInterval(BIRTHDAY_TICKER_TIMER);
        BIRTHDAY_TICKER_TIMER = null;
    }

    const allPlayers = [
        ...(APP_STATE.bundle?.premier?.players || []),
        ...(APP_STATE.bundle?.future?.players || []),
        ...APP_STATE.players,
        ...(APP_STATE.earlyEntryPlayers || [])
    ];
    const items = getNearbyBirthdayPlayers(allPlayers, -2, 7);
    BIRTHDAY_ALL_ITEMS = items;

    if (items.length === 0) {
        banner.hidden = true;
        banner.classList.remove('has-today-celebration');
        banner.innerHTML = '';
        syncHomeTopHighlightsLayout();
        return;
    }

    const hasToday = items.some(x => x.isToday);
    banner.hidden = false;
    banner.classList.toggle('has-today-celebration', hasToday);

    // アニメーションティッカー対象：直近3日以内（前2日〜当日〜後3日）。該当0名時は最も近い1名を表示
    const near3Days = items.filter(x => Math.abs(x.diffDays) <= 3);
    const tickerItems = near3Days.length > 0 ? near3Days : items.slice(0, 1);

    // モーダルボタン（「一覧(○)」）：対象が2名以上いる場合に全対象人数を表示
    const moreBtnHtml = items.length > 1
        ? `<button type="button" id="bday-open-modal-btn" class="bday-more-modal-btn" aria-haspopup="dialog" aria-controls="birthday-list-modal">一覧(${items.length})</button>`
        : '';

    const kickerHtml = hasToday
        ? '<span class="bday-kicker-prefix">Happy </span>Birthday'
        : 'Birthdays';

    banner.innerHTML = `
        <div class="bday-bar-label">
            <span class="bday-bar-kicker notranslate" translate="no">${kickerHtml}</span>
            <span class="bday-bar-sep" aria-hidden="true"></span>
        </div>
        <div class="bday-ticker-stage" aria-live="polite"></div>
        ${moreBtnHtml}
    `;

    const stage = banner.querySelector('.bday-ticker-stage');
    const buildTickerChip = (item) => {
        const wrap = document.createElement('div');
        wrap.innerHTML = renderBirthdayChipsHtml([item], null, { compact: true }).trim();
        const chip = wrap.firstElementChild;
        if (chip) {
            chip.classList.add('bday-ticker-item', 'is-entering');
            chip.addEventListener('click', () => jumpToPlayerAcrossDivisions(item.player['選手名']));
        }
        return chip;
    };

    let currentIdx = 0;
    let tickerTimeoutId = null;
    const mountItem = (idx) => {
        if (!stage) return;
        const item = tickerItems[idx];
        if (!item) return;
        const chip = buildTickerChip(item);
        if (!chip) return;
        stage.innerHTML = '';
        stage.appendChild(chip);
    };

    const stopBirthdayTicker = () => {
        if (BIRTHDAY_TICKER_TIMER) {
            clearInterval(BIRTHDAY_TICKER_TIMER);
            BIRTHDAY_TICKER_TIMER = null;
        }
        if (tickerTimeoutId) {
            clearTimeout(tickerTimeoutId);
            tickerTimeoutId = null;
        }
    };

    const startBirthdayTicker = () => {
        if (tickerItems.length <= 1 || !stage || !stage.isConnected) return;
        if (document.hidden || APP_STATE.isBackground || APP_STATE.activeTab !== 'tab-home') return;
        if (BIRTHDAY_TICKER_TIMER) return;

        BIRTHDAY_TICKER_TIMER = setInterval(() => {
            if (BIRTHDAY_TICKER_PAUSED || document.hidden || APP_STATE.isBackground || APP_STATE.activeTab !== 'tab-home' || !stage.isConnected) {
                if (document.hidden || APP_STATE.isBackground || APP_STATE.activeTab !== 'tab-home' || !stage.isConnected) {
                    stopBirthdayTicker();
                }
                return;
            }
            const currentEl = stage.querySelector('.bday-ticker-item');
            if (currentEl) {
                currentEl.classList.remove('is-entering');
                currentEl.classList.add('is-leaving');
            }
            if (tickerTimeoutId) clearTimeout(tickerTimeoutId);
            tickerTimeoutId = setTimeout(() => {
                tickerTimeoutId = null;
                if (!stage.isConnected || document.hidden || APP_STATE.isBackground) return;
                currentIdx = (currentIdx + 1) % tickerItems.length;
                mountItem(currentIdx);
            }, 760);
        }, 5200);
    };

    window.__wleagueBirthdayTickerControl = {
        stop: stopBirthdayTicker,
        sync: () => {
            if (document.hidden || APP_STATE.isBackground || APP_STATE.activeTab !== 'tab-home') {
                stopBirthdayTicker();
            } else {
                startBirthdayTicker();
            }
        }
    };

    mountItem(0);

    if (tickerItems.length > 1 && stage) {
        if (!BIRTHDAY_TICKER_HOVER_WIRED) {
            BIRTHDAY_TICKER_HOVER_WIRED = true;
            banner.addEventListener('mouseenter', () => { BIRTHDAY_TICKER_PAUSED = true; });
            banner.addEventListener('mouseleave', () => { BIRTHDAY_TICKER_PAUSED = false; });
            banner.addEventListener('focusin', () => { BIRTHDAY_TICKER_PAUSED = true; });
            banner.addEventListener('focusout', () => { BIRTHDAY_TICKER_PAUSED = false; });
        }
        startBirthdayTicker();
    }

    const openModalBtn = document.getElementById('bday-open-modal-btn');
    if (openModalBtn) {
        openModalBtn.addEventListener('click', () => openBirthdayListModal(items));
    }

    syncHomeTopHighlightsLayout();
}

function renderHomeMatchupsBanner() {
    const banner = document.getElementById('home-matchups-banner');
    if (!banner) return;

    const allSched = (APP_STATE.schedule && APP_STATE.schedule.length > 0)
        ? APP_STATE.schedule
        : (APP_STATE.bundle?.schedule || []);

    const unplayed = allSched.filter(s => s && !s['実施済'] && (s['リーグ'] === 'プレミア' || s['リーグ'] === 'フューチャー'));
    if (unplayed.length === 0) {
        banner.hidden = true;
        banner.innerHTML = '';
        syncHomeTopHighlightsLayout();
        return;
    }

    const now = new Date();
    const todayStr = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}`;
    const futureOrToday = unplayed.filter(s => String(s['試合日'] || '') >= todayStr);
    const pool = futureOrToday.length > 0 ? futureOrToday : unplayed;

    const sortGames = (arr) => [...arr].sort((a, b) => {
        const ka = `${a['試合日'] || ''} ${a['開始時間'] || ''}`;
        const kb = `${b['試合日'] || ''} ${b['開始時間'] || ''}`;
        return ka.localeCompare(kb);
    });

    const sortedPool = sortGames(pool);
    const targetWeek = sortedPool[0]['週'];
    const weekGames = sortGames(unplayed.filter(s => s['週'] === targetWeek));

    // ディビジョン関係なく同節の全対戦カード（土日2連戦など）を1カードに集約（プレミア→フューチャー順）
    const seriesMap = new Map();
    weekGames.forEach(g => {
        const leagueJp = g['リーグ'] === 'フューチャー' ? 'フューチャー' : 'プレミア';
        const divKey = leagueJp === 'フューチャー' ? 'future' : 'premier';
        const homeFull = g['HOME正式名'] || g['HOME'] || '';
        const awayFull = g['AWAY正式名'] || g['AWAY'] || '';
        const key = `${divKey}||${homeFull}||${awayFull}`;
        if (!seriesMap.has(key)) {
            seriesMap.set(key, {
                divKey,
                leagueJp,
                homeFull,
                awayFull,
                homeShort: g['HOME'] || homeFull,
                awayShort: g['AWAY'] || awayFull,
                games: []
            });
        }
        seriesMap.get(key).games.push(g);
    });

    const seriesList = Array.from(seriesMap.values()).sort((a, b) => {
        if (a.divKey !== b.divKey) return a.divKey === 'premier' ? -1 : 1;
        const ga = `${a.games[0]?.['試合日'] || ''} ${a.games[0]?.['開始時間'] || ''}`;
        const gb = `${b.games[0]?.['試合日'] || ''} ${b.games[0]?.['開始時間'] || ''}`;
        return ga.localeCompare(gb);
    });
    if (seriesList.length === 0) {
        banner.hidden = true;
        banner.innerHTML = '';
        syncHomeTopHighlightsLayout();
        return;
    }

    // プレミア・フューチャー両ディビジョンのチーム順位マップとオブジェクトマップを作成
    const teamObjMap = {};
    const rankMap = {};
    const bundle = APP_STATE.bundle || window.W_LEAGUE_BUNDLE;
    ['premier', 'future'].forEach(dk => {
        const list = (bundle && bundle[dk]?.teams) ? bundle[dk].teams : (dk === APP_STATE.league ? (APP_STATE.teams || []) : []);
        list.forEach(t => { teamObjMap[t['チーム名']] = t; });
        const sorted = [...list].sort((a, b) => {
            const wa = Number(a['勝率'] || 0);
            const wb = Number(b['勝率'] || 0);
            if (wb !== wa) return wb - wa;
            return Number(b['得失点差'] || 0) - Number(a['得失点差'] || 0);
        });
        sorted.forEach((t, idx) => { rankMap[t['チーム名']] = idx + 1; });
    });

    const fmtShortDate = (ymd) => {
        const m = String(ymd || '').match(/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
        if (!m) return String(ymd || '');
        return `${parseInt(m[2], 10)}/${parseInt(m[3], 10)}`;
    };

    const allDates = weekGames.map(g => ({ d: fmtShortDate(g['試合日']), dow: g['曜日'] || '' }));
    const firstDt = allDates[0];
    const lastDt = allDates[allDates.length - 1];
    const weekDateSpan = firstDt.d === lastDt.d
        ? `${firstDt.d}(${firstDt.dow})`
        : `${firstDt.d}(${firstDt.dow})〜${lastDt.d}(${lastDt.dow})`;

    const cardsHtml = seriesList.map(s => {
        const homeObj = teamObjMap[s.homeFull];
        const awayObj = teamObjMap[s.awayFull];
        const homeLogo = getTeamLogoHtml(homeObj || s.homeFull || s.homeShort, 'team-logo-inline home-mu-logo');
        const awayLogo = getTeamLogoHtml(awayObj || s.awayFull || s.awayShort, 'team-logo-inline home-mu-logo');
        const homeNick = getTeamNickname(s.homeFull || s.homeShort);
        const awayNick = getTeamNickname(s.awayFull || s.awayShort);
        const homeRank = rankMap[s.homeFull];
        const awayRank = rankMap[s.awayFull];
        const isFut = s.divKey === 'future';

        const gList = s.games;
        let dateTimeText = '';
        if (gList.length === 1) {
            dateTimeText = `${fmtShortDate(gList[0]['試合日'])}(${gList[0]['曜日']}) ${gList[0]['開始時間'] || ''}`;
        } else {
            const times = [...new Set(gList.map(g => g['開始時間'] || '').filter(Boolean))];
            if (times.length === 1) {
                const datePart = gList.map(g => `${fmtShortDate(g['試合日'])}(${g['曜日']})`).join('・');
                dateTimeText = `${datePart} ${times[0]}`;
            } else {
                dateTimeText = gList.map(g => `${fmtShortDate(g['試合日'])}(${g['曜日']}) ${g['開始時間'] || ''}`).join(' / ');
            }
        }

        const venues = [...new Set(gList.map(g => g['会場名']).filter(Boolean))];
        const cities = [...new Set(gList.map(g => g['開催都市']).filter(Boolean))];
        const placeText = venues.length === 1
            ? venues[0].replace(/（.*?）$/, '')
            : (cities.length > 0 ? cities.join(' / ') : (venues[0] || ''));

        const ticketUrl = safeHttpUrl((gList.find(g => g['チケットURL']) || {})['チケットURL'] || '');
        const liveUrl = safeHttpUrl((gList.find(g => g['ライブ配信URL']) || {})['ライブ配信URL'] || '');
        const extLinksHtml = (ticketUrl || liveUrl) ? `
            <div class="home-mu-ext-links">
                ${ticketUrl ? `<a href="${escapeHtmlStr(ticketUrl)}" target="_blank" rel="noopener noreferrer" class="home-mu-ext-btn is-ticket" title="この試合のチケット販売ページを開く">観戦チケットはこちら ↗</a>` : ''}
                ${liveUrl ? `<a href="${escapeHtmlStr(liveUrl)}" target="_blank" rel="noopener noreferrer" class="home-mu-ext-btn is-live" title="バスケットLIVEでライブ配信を見る">バスケットLIVEで観る ↗</a>` : ''}
            </div>
        ` : '';

        const tip = `[${s.leagueJp}] ${homeNick} vs ${awayNick}（${dateTimeText}）の対戦予習を見る`;
        return `
            <div class="home-matchup-card${isFut ? ' is-future' : ''}" role="button" tabindex="0" data-mu-div="${s.divKey}" data-mu-home="${escapeHtmlStr(s.homeFull)}" data-mu-away="${escapeHtmlStr(s.awayFull)}" title="${escapeHtmlStr(tip)}">
                <div class="home-mu-main">
                    <span class="home-mu-div-badge ${isFut ? 'is-future' : 'is-premier'}">${escapeHtmlStr(s.leagueJp)}</span>
                    <span class="home-mu-team">
                        ${homeLogo}
                        <span class="home-mu-name">${escapeHtmlStr(homeNick)}</span>
                        ${homeRank ? `<span class="home-mu-rank">${homeRank}位</span>` : ''}
                    </span>
                    <span class="home-mu-vs">vs</span>
                    <span class="home-mu-team">
                        ${awayLogo}
                        <span class="home-mu-name">${escapeHtmlStr(awayNick)}</span>
                        ${awayRank ? `<span class="home-mu-rank">${awayRank}位</span>` : ''}
                    </span>
                </div>
                <div class="home-mu-bottom">
                    <div class="home-mu-meta">
                        <span class="home-mu-date">${highlightSundayHtml(escapeHtmlStr(dateTimeText))}</span>
                        ${placeText ? `<span class="home-mu-place">${escapeHtmlStr(placeText)}</span>` : ''}
                    </div>
                    <span class="home-mu-cta" aria-hidden="true">予習 →</span>
                </div>
                ${extLinksHtml}
            </div>
        `;
    }).join('');

    banner.hidden = false;
    banner.innerHTML = `
        <div class="matchups-banner-head">
            <span class="matchups-banner-title">おすすめの対戦カード</span>
            <span class="matchups-banner-sub">全15チーム ${escapeHtmlStr(targetWeek)}・${highlightSundayHtml(escapeHtmlStr(weekDateSpan))} (${seriesList.length}カード)</span>
            <button type="button" class="home-matchups-all-btn" id="home-matchups-all-sched-btn">全試合日程・会場を見る →</button>
        </div>
        <div class="home-matchups-list">
            ${cardsHtml}
        </div>
    `;

    banner.querySelectorAll('.home-matchup-card').forEach(btn => {
        const openMatchup = () => {
            const targetDiv = btn.dataset.muDiv;
            const h = btn.dataset.muHome;
            const a = btn.dataset.muAway;
            if (targetDiv && targetDiv !== APP_STATE.league) {
                applyLeagueDivision(targetDiv);
            }
            switchTab('tab-fanzone');
            const selA = document.getElementById('matchup-team-a');
            const selB = document.getElementById('matchup-team-b');
            if (selA && selB && h && a) {
                selA.value = h;
                selB.value = a;
                renderFanZoneMatchup();
            }
            if (typeof window.trackGaEvent === 'function') {
                window.trackGaEvent('home_matchup_click', {
                    league_div: targetDiv || APP_STATE.league,
                    matchup: `${h} vs ${a}`
                });
            }
            setTimeout(() => {
                const sec = document.getElementById('fanzone-matchup-section');
                if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 60);
        };
        btn.addEventListener('click', (e) => {
            if (e.target.closest('a.home-mu-ext-btn')) return;
            openMatchup();
        });
        btn.addEventListener('keydown', (e) => {
            if (e.target.closest('a.home-mu-ext-btn')) return;
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openMatchup();
            }
        });
    });

    const allSchedBtn = document.getElementById('home-matchups-all-sched-btn');
    if (allSchedBtn) {
        allSchedBtn.addEventListener('click', () => {
            switchTab('tab-fanzone');
            const leagueSel = document.getElementById('fanzone-sched-league');
            if (leagueSel) {
                leagueSel.value = 'all';
                populateFanZoneSchedTeamSelect();
                renderFanZoneSchedule();
            }
            setTimeout(() => {
                const tbl = document.getElementById('fanzone-schedule-table');
                const card = tbl ? tbl.closest('.card-section') : null;
                if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 80);
        });
    }

    syncHomeTopHighlightsLayout();
}

let MILESTONE_EXPANDED = false;
let MILESTONE_ACHIEVED_EXPANDED = false;

function syncHomeTopHighlightsLayout() {
    const row = document.getElementById('home-top-highlights-row');
    const matchups = document.getElementById('home-matchups-banner');
    const ms = document.getElementById('home-milestone-banner');
    if (!row) return;
    const matchupsVisible = Boolean(matchups && !matchups.hidden && matchups.innerHTML.trim() !== '');
    const msVisible = Boolean(ms && !ms.hidden && ms.innerHTML.trim() !== '');
    row.hidden = !(matchupsVisible || msVisible);
    row.classList.toggle('is-single-col', !(matchupsVisible && msVisible));
}

function findPlayerObjAcrossDivisions(name) {
    const b = APP_STATE.bundle || window.W_LEAGUE_BUNDLE;
    if (!b) return null;
    for (const div of ['premier', 'future']) {
        const list = b[div]?.players || [];
        const hit = list.find(p => p['選手名'] === name);
        if (hit) return hit;
    }
    return null;
}

function renderMilestoneChipHtml(item) {
    const pObj = findPlayerObjAcrossDivisions(item.name);
    const avatarHtml = pObj ? getPlayerPhotoHtml(pObj, 'birthday-avatar') : '';
    const nick = getTeamNickname(item.team);
    const targetFmt = Number(item.target).toLocaleString('ja-JP');
    const currentFmt = Number(item.current).toLocaleString('ja-JP');
    const chipCls = item.imminent ? 'ms-chip is-imminent' : 'ms-chip';
    const badgeCls = item.imminent ? 'ms-status-badge is-imminent' : 'ms-status-badge is-upcoming';
    const tip = `${item.name}（${item.team}）公式戦通算 ${currentFmt}${item.unit} → 通算${targetFmt}${item.label}まであと${item.remaining}${item.unit}`;

    return `
        <button type="button" class="${chipCls}" data-ms-player="${escapeHtmlStr(item.name)}" title="${escapeHtmlStr(tip)}">
            ${avatarHtml}
            <span class="ms-chip-name">${escapeHtmlStr(item.name)}</span>
            <span class="ms-chip-team">${escapeHtmlStr(nick)}</span>
            <span class="ms-chip-record">通算${targetFmt}${escapeHtmlStr(item.shortLabel)}</span>
            <span class="${badgeCls}">あと${item.remaining}${escapeHtmlStr(item.unit)}</span>
        </button>
    `;
}

const MILESTONE_ACHIEVED_WINDOW_DAYS = 8; // Wリーグ週末開催サイクルに合わせ、前節(金〜日)の達成を翌週末まで表示
const MILESTONE_ACHIEVED_INITIAL_DAYS = 6; // 初期表示は直近6日間（今節分）とし、7〜8日前は「他◯件を見る」で展開
const MILESTONE_ACHIEVED_RULES = [
    { key: 'pts', label: '得点', shortLabel: '得点', unit: '点', logKey: 'ポイント', targets: [500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000] },
    { key: 'tot', label: 'リバウンド', shortLabel: 'REB', unit: '本', logKey: 'トータルリバウンド数', targets: [300, 500, 1000, 1500, 2000, 2500] },
    { key: 'ast', label: 'アシスト', shortLabel: 'AST', unit: '本', logKey: 'アシスト数', targets: [200, 300, 500, 1000, 1500, 2000] },
    { key: 'p3m', label: '3P成功', shortLabel: '3P', unit: '本', logKey: '3P_成功', targets: [100, 200, 300, 400, 500] },
    { key: 'stl', label: 'スティール', shortLabel: 'STL', unit: '本', logKey: 'スティール数', targets: [100, 200, 300, 400, 500] },
    { key: 'blk', label: 'ブロック', shortLabel: 'BLK', unit: '本', logKey: 'ブロック数', targets: [100, 200, 300] },
    { key: 'g', label: '試合出場', shortLabel: '試合', unit: '試合', logKey: null, targets: [100, 150, 200, 250, 300, 350, 400] }
];

function extractRecentAchievedMilestones(windowDays = MILESTONE_ACHIEVED_WINDOW_DAYS) {
    const bundle = APP_STATE.bundle || window.W_LEAGUE_BUNDLE;
    if (!bundle) return [];

    const now = new Date();
    const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const parseYmd = (s) => {
        const m = String(s || '').match(/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
        if (!m) return null;
        return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
    };

    const grouped = new Map();
    ['premier', 'future'].forEach(divKey => {
        const players = bundle[divKey]?.players || [];
        players.forEach(p => {
            const career = p['キャリア通算'];
            const rawLogs = p['試合ログ'] || [];
            if (!career || rawLogs.length === 0) return;

            const logs = rawLogs
                .filter(g => Number(g['出場時間_分'] || 0) > 0)
                .sort((a, b) => String(a['試合日'] || '').localeCompare(String(b['試合日'] || '')));
            if (logs.length === 0) return;

            MILESTONE_ACHIEVED_RULES.forEach(rule => {
                const cur = Number(career[rule.key] || 0);
                if (cur <= 0) return;
                const getVal = (g) => rule.logKey ? Number(g[rule.logKey] || 0) : 1;
                const seasonAdd = logs.reduce((acc, g) => acc + getVal(g), 0);
                const prev = cur - seasonAdd;

                rule.targets.forEach(tgt => {
                    if (prev < tgt && tgt <= cur) {
                        let running = prev;
                        let crossGame = null;
                        for (let i = 0; i < logs.length; i++) {
                            running += getVal(logs[i]);
                            if (running >= tgt) {
                                crossGame = logs[i];
                                break;
                            }
                        }
                        if (!crossGame) return;
                        const dtObj = parseYmd(crossGame['試合日']);
                        if (!dtObj) return;
                        const diffDays = Math.floor((todayMid - dtObj.getTime()) / 86400000);
                        if (diffDays < 0 || diffDays > windowDays) return;

                        const dateIso = String(crossGame['試合日'] || '');
                        const shortDate = `${dtObj.getMonth() + 1}/${dtObj.getDate()}`;
                        const dow = crossGame['曜日'] || '';
                        const opp = crossGame['対戦相手'] || '';
                        const gKey = `${p['選手名']}||${dateIso}`;
                        if (!grouped.has(gKey)) {
                            grouped.set(gKey, {
                                name: p['選手名'],
                                team: p['チーム名'],
                                div: divKey,
                                dateIso,
                                shortDate,
                                dow,
                                opp,
                                diffDays,
                                records: []
                            });
                        }
                        grouped.get(gKey).records.push({
                            key: rule.key,
                            target: tgt,
                            label: rule.label,
                            shortLabel: rule.shortLabel,
                            unit: rule.unit
                        });
                    }
                });
            });
        });
    });

    const list = Array.from(grouped.values());
    list.sort((a, b) => {
        if (b.dateIso !== a.dateIso) return b.dateIso.localeCompare(a.dateIso);
        const maxA = Math.max(...a.records.map(r => r.target));
        const maxB = Math.max(...b.records.map(r => r.target));
        return maxB - maxA;
    });
    return list;
}

function renderAchievedMilestoneChipHtml(item) {
    const pObj = findPlayerObjAcrossDivisions(item.name);
    const avatarHtml = pObj ? getPlayerPhotoHtml(pObj, 'birthday-avatar') : '';
    const nick = getTeamNickname(item.team);
    const recText = item.records
        .map(r => {
            const num = Number(r.target).toLocaleString('ja-JP');
            return r.key === 'p3m' ? `3P ${num}本` : `${num}${r.label}`;
        })
        .join('・');
    const oppShort = item.opp ? ` vs ${getTeamNickname(item.opp)}` : '';
    const dowText = item.dow ? `(${item.dow})` : '';
    const tip = `${item.shortDate}${dowText}${oppShort} にて ${item.name}（${item.team}）が公式戦通算${recText}を達成`;

    return `
        <button type="button" class="ms-achieved-chip" data-ms-player="${escapeHtmlStr(item.name)}" title="${escapeHtmlStr(tip)}">
            <span class="ms-ach-date">${escapeHtmlStr(item.shortDate)}</span>
            ${avatarHtml}
            <span class="ms-chip-name">${escapeHtmlStr(item.name)}</span>
            <span class="ms-chip-team">${escapeHtmlStr(nick)}</span>
            <span class="ms-ach-record">通算${escapeHtmlStr(recText)} 達成</span>
        </button>
    `;
}

window.renderHomeBirthdayBanner = renderHomeBirthdayBanner;
window.renderHomeMilestoneBanner = renderHomeMilestoneBanner;

function renderHomeMilestoneBanner() {
    const banner = document.getElementById('home-milestone-banner');
    if (!banner) return;

    const isCompactBento = banner.dataset.msCompactMode === 'imminent-2';
    const achievedItems = isCompactBento ? [] : extractRecentAchievedMilestones(MILESTONE_ACHIEVED_WINDOW_DAYS);
    const items = APP_STATE.bundle?.milestones || [];

    if (isCompactBento) {
        const imminentItems = items.filter(it => Boolean(it && it.imminent));
        if (!imminentItems.length) {
            banner.hidden = true;
            banner.innerHTML = '';
            syncHomeTopHighlightsLayout();
            return;
        }
        const visibleImminent = imminentItems.slice(0, 2);
        banner.hidden = false;
        banner.innerHTML = `
            <div class="ms-banner-head">
                <span class="ms-banner-title">記録達成カウントダウン</span>
                <span class="ms-banner-sub">まもなく達成 (${visibleImminent.length} / ${imminentItems.length}名)</span>
            </div>
            <div class="ms-chips-row">
                ${visibleImminent.map(renderMilestoneChipHtml).join('')}
            </div>
            <div class="ms-footer-row">
                <button type="button" class="ms-club-jump-btn" id="ms-jump-club-btn">記録達成クラブはこちら →</button>
            </div>
        `;
        banner.querySelectorAll('[data-ms-player]').forEach(btn => {
            btn.addEventListener('click', () => jumpToPlayerAcrossDivisions(btn.dataset.msPlayer));
        });
        const clubJumpBtn = document.getElementById('ms-jump-club-btn');
        if (clubJumpBtn) {
            clubJumpBtn.addEventListener('click', () => {
                switchTab('tab-club');
                if (typeof window.trackGaEvent === 'function') {
                    window.trackGaEvent('career_club_jump_from_home');
                }
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
        }
        syncHomeTopHighlightsLayout();
        return;
    }

    if (!items.length && !achievedItems.length) {
        banner.hidden = true;
        banner.innerHTML = '';
        syncHomeTopHighlightsLayout();
        return;
    }

    const INITIAL_LIMIT = 6;
    const visibleItems = MILESTONE_EXPANDED ? items : items.slice(0, INITIAL_LIMIT);
    const hiddenCount = Math.max(0, items.length - INITIAL_LIMIT);
    const moreBtnHtml = hiddenCount > 0
        ? `<button type="button" class="ms-toggle-btn" id="ms-toggle-more-btn">${MILESTONE_EXPANDED ? '折りたたむ' : `他 ${hiddenCount}名を見る →`}</button>`
        : '';

    const recentAchievedItems = achievedItems.filter(it => it.diffDays <= MILESTONE_ACHIEVED_INITIAL_DAYS);
    const olderAchievedCount = achievedItems.length - recentAchievedItems.length;
    const visibleAchievedItems = MILESTONE_ACHIEVED_EXPANDED ? achievedItems : recentAchievedItems;
    const achievedMoreBtnHtml = olderAchievedCount > 0
        ? `<div class="ms-achieved-footer"><button type="button" class="ms-achieved-toggle-btn" id="ms-achieved-toggle-more-btn">${MILESTONE_ACHIEVED_EXPANDED ? '折りたたむ' : `他 ${olderAchievedCount}件を見る →`}</button></div>`
        : '';

    const achievedZoneHtml = achievedItems.length > 0 ? `
        <div class="ms-achieved-zone">
            <div class="ms-achieved-head">
                <span class="ms-achieved-head-left">
                    <span class="ms-achieved-script notranslate" translate="no">Congratulations</span>
                    <span class="ms-achieved-jp">記録達成おめでとう</span>
                </span>
                <span class="ms-achieved-period">直近${MILESTONE_ACHIEVED_WINDOW_DAYS}日間 (${achievedItems.length}件)</span>
            </div>
            ${visibleAchievedItems.length > 0 ? `<div class="ms-chips-row">${visibleAchievedItems.map(renderAchievedMilestoneChipHtml).join('')}</div>` : ''}
            ${achievedMoreBtnHtml}
        </div>
        ${items.length > 0 ? '<div class="ms-countdown-divider">まもなく達成</div>' : ''}
    ` : '';

    const countdownHtml = items.length > 0 ? `
        <div class="ms-chips-row">
            ${visibleItems.map(renderMilestoneChipHtml).join('')}
        </div>
    ` : '';

    banner.hidden = false;
    banner.innerHTML = `
        <div class="ms-banner-head">
            <span class="ms-banner-title">記録達成カウントダウン</span>
            <span class="ms-banner-sub">全15チーム・公式戦通算 (${items.length}名)</span>
        </div>
        ${achievedZoneHtml}
        ${countdownHtml}
        <div class="ms-footer-row">
            <button type="button" class="ms-club-jump-btn" id="ms-jump-club-btn">記録達成クラブはこちら →</button>
            ${moreBtnHtml}
        </div>
    `;

    banner.querySelectorAll('[data-ms-player]').forEach(btn => {
        btn.addEventListener('click', () => jumpToPlayerAcrossDivisions(btn.dataset.msPlayer));
    });

    const clubJumpBtn = document.getElementById('ms-jump-club-btn');
    if (clubJumpBtn) {
        clubJumpBtn.addEventListener('click', () => {
            switchTab('tab-club');
            if (typeof window.trackGaEvent === 'function') {
                window.trackGaEvent('career_club_jump_from_home');
            }
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }

    const achievedToggleBtn = document.getElementById('ms-achieved-toggle-more-btn');
    if (achievedToggleBtn) {
        achievedToggleBtn.addEventListener('click', () => {
            MILESTONE_ACHIEVED_EXPANDED = !MILESTONE_ACHIEVED_EXPANDED;
            renderHomeMilestoneBanner();
        });
    }

    const toggleBtn = document.getElementById('ms-toggle-more-btn');
    if (toggleBtn) {
        toggleBtn.addEventListener('click', () => {
            MILESTONE_EXPANDED = !MILESTONE_EXPANDED;
            renderHomeMilestoneBanner();
        });
    }

    syncHomeTopHighlightsLayout();
}

// =========================================================================
// HOME 最上部: Wリーグ・女子バスケ 最新ニュースフィード (動的読込)
// =========================================================================
let NEWS_STATE = {
    bundle: null,
    category: 'all',
    expanded: false
};

window.__registerWLeagueNews = function (bundle) {
    NEWS_STATE.bundle = bundle;
    renderHomeNewsSection();
};

function loadWLeagueNewsData() {
    if (NEWS_STATE.bundle) {
        renderHomeNewsSection();
        return;
    }
    const ver = Math.floor(Date.now() / 600000); // 10分刻みキャッシュバスター
    const script = document.createElement('script');
    script.src = `js/news_data.js?v=${ver}`;
    script.async = true;
    script.onerror = () => {
        renderHomeNewsSection();
    };
    document.body.appendChild(script);
}

function jumpToPlayerAcrossDivisions(playerName) {
    const eeHit = findEarlyEntryPlayer(playerName);
    if (eeHit) {
        const targetDiv = eeHit.division === 'future' ? 'future' : 'premier';
        if (APP_STATE.league !== targetDiv && APP_STATE.bundle) {
            const radio = document.querySelector(`input[name="league_div"][value="${targetDiv}"]`);
            if (radio) radio.checked = true;
            applyLeagueDivision(targetDiv);
        }
        jumpToPlayerDetail(eeHit['選手名']);
        return;
    }
    const inCurrent = APP_STATE.players.some(p => p['選手名'] === playerName);
    if (!inCurrent && APP_STATE.bundle) {
        const otherDiv = APP_STATE.league === 'premier' ? 'future' : 'premier';
        const inOther = (APP_STATE.bundle[otherDiv]?.players || []).some(p => p['選手名'] === playerName);
        if (inOther) {
            const radio = document.querySelector(`input[name="league_div"][value="${otherDiv}"]`);
            if (radio) radio.checked = true;
            applyLeagueDivision(otherDiv);
        }
    }
    jumpToPlayerDetail(playerName);
}

if (typeof window !== 'undefined') {
    window.jumpToPlayerAcrossDivisions = jumpToPlayerAcrossDivisions;
}

function escapeHtmlStr(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function safeHttpUrl(raw) {
    const cleaned = String(raw == null ? '' : raw).replace(/[\x00-\x1F\x7F]+/g, '').trim();
    if (!cleaned || !/^https?:\/\//i.test(cleaned)) return '';
    if (typeof URL === 'function') {
        try {
            const parsed = new URL(cleaned);
            if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
        } catch (_) {
            return '';
        }
    }
    return cleaned;
}
window.safeHttpUrl = safeHttpUrl;

function formatDowHtml(dow) {
    if (!dow) return '';
    if (dow === '日') return '<span class="dow-sun">(日)</span>';
    return `(${escapeHtmlStr(dow)})`;
}

function highlightSundayHtml(escapedText) {
    return String(escapedText || '').replace(/([\(（]日[\)）])/g, '<span class="dow-sun">$1</span>');
}

function renderHomeNewsSection() {
    const listEl = document.getElementById('home-news-list');
    const updatedEl = document.getElementById('home-news-updated');
    const moreWrap = document.getElementById('home-news-more-wrap');
    if (!listEl) return;

    const bundle = NEWS_STATE.bundle;
    const allItems = bundle?.items || [];
    const officialItems = bundle?.official_items || [];

    if (updatedEl) {
        updatedEl.textContent = bundle?.updated_short
            ? `最終更新: ${bundle.updated_short}`
            : 'ニュース準備中';
    }

    const cat = NEWS_STATE.category || 'all';
    const isOfficialTab = cat === 'wjbl_official';
    const filtered = isOfficialTab
        ? officialItems
        : allItems.filter(it => {
            if (cat === 'all') return true;
            if (cat === 'players') return (it.players || []).length > 0;
            return it.category === cat;
        });

    if (filtered.length === 0) {
        const hasAny = allItems.length > 0 || officialItems.length > 0;
        listEl.innerHTML = `<div class="home-news-empty">${!hasAny ? '最新ニュースを取得中です。しばらくお待ちください。' : '該当カテゴリのニュースはありません。'}</div>`;
        if (moreWrap) {
            moreWrap.innerHTML = isOfficialTab
                ? `<a href="https://www.wjbl.org/topics/" target="_blank" rel="noopener noreferrer" class="news-official-all-link">Wリーグ公式トピックス一覧 ↗</a>`
                : '';
        }
        return;
    }

    const initialCount = 3;
    const displayLimit = NEWS_STATE.expanded ? Math.min(filtered.length, 20) : initialCount;
    const visible = filtered.slice(0, displayLimit);
    const nowSec = Math.floor(Date.now() / 1000);

    const catLabelMap = {
        wleague: { text: 'Wリーグ', cls: 'cat-wleague' },
        fiba: { text: '代表・FIBA', cls: 'cat-fiba' },
        women_bball: { text: '女子バスケ', cls: 'cat-women' },
        wjbl_official: { text: '公式', cls: 'cat-official' }
    };

    const officialCatClassMap = {
        press: 'cat-official-press',
        game: 'cat-official-game',
        feature: 'cat-official-feature',
        event: 'cat-official-event',
        news: 'cat-official-news'
    };

    listEl.innerHTML = visible.map(it => {
        const isNew = it.published_ts && (nowSec - it.published_ts) < 86400;
        const newBadge = isNew ? `<span class="news-new-badge">NEW</span>` : '';
        let cInfo;
        if (it.category === 'wjbl_official') {
            const slug = (it.official_cat || 'news').toLowerCase();
            cInfo = {
                text: it.official_cat_label || '公式',
                cls: officialCatClassMap[slug] || 'cat-official'
            };
        } else {
            cInfo = catLabelMap[it.category] || catLabelMap.women_bball;
        }
        const teamBadges = (it.teams || []).slice(0, 2).map(tn => getTeamLogoHtml(tn, 'team-logo-inline')).join('');
        const playerPills = (it.players || []).slice(0, 2).map(pn =>
            `<button type="button" class="news-player-pill" data-news-player="${escapeHtmlStr(pn)}" title="${escapeHtmlStr(pn)} 選手の個人詳細スタッツを開く">⛹️‍♀️ ${escapeHtmlStr(pn)}</button>`
        ).join('');

        const safeNewsUrl = safeHttpUrl(it.url);
        const newsLinkInner = `${teamBadges}<span class="home-news-headline">${escapeHtmlStr(it.title)}</span>`;
        const newsHeadlineHtml = safeNewsUrl
            ? `<a href="${escapeHtmlStr(safeNewsUrl)}" target="_blank" rel="noopener noreferrer" class="home-news-link">${newsLinkInner}</a>`
            : `<span class="home-news-link">${newsLinkInner}</span>`;

        return `
            <article class="home-news-item">
                <div class="home-news-meta">
                    <span class="news-date">${escapeHtmlStr(it.published_short || it.published_at || '')}</span>
                    ${newBadge}
                    <span class="news-cat-pill ${cInfo.cls}">${escapeHtmlStr(cInfo.text)}</span>
                </div>
                <div class="home-news-body">
                    ${newsHeadlineHtml}
                    <div class="home-news-sub">
                        <span class="news-source">${escapeHtmlStr(it.source || '')}</span>
                        ${playerPills}
                    </div>
                </div>
            </article>
        `;
    }).join('');

    listEl.querySelectorAll('[data-news-player]').forEach(btn => {
        btn.addEventListener('click', () => jumpToPlayerAcrossDivisions(btn.dataset.newsPlayer));
    });

    if (moreWrap) {
        const remaining = Math.min(filtered.length, 20) - initialCount;
        const moreBtnHtml = remaining > 0
            ? `<button type="button" id="home-news-toggle-more" class="matchup-more-btn">
                    ${NEWS_STATE.expanded ? '折りたたむ ▲' : `さらに表示（残り${remaining}件） ▼`}
               </button>`
            : '';
        const officialLinkHtml = isOfficialTab
            ? `<a href="https://www.wjbl.org/topics/" target="_blank" rel="noopener noreferrer" class="news-official-all-link">Wリーグ公式トピックス一覧 ↗</a>`
            : '';

        if (moreBtnHtml || officialLinkHtml) {
            moreWrap.innerHTML = `<div class="home-news-more-actions">${moreBtnHtml}${officialLinkHtml}</div>`;
            const btn = document.getElementById('home-news-toggle-more');
            if (btn) {
                btn.addEventListener('click', () => {
                    NEWS_STATE.expanded = !NEWS_STATE.expanded;
                    renderHomeNewsSection();
                });
            }
        } else {
            moreWrap.innerHTML = '';
        }
    }
}

function bindGlobalEvents() {
    // HOME 最新ニュース カテゴリ切替
    document.querySelectorAll('#home-news-filters .news-filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            NEWS_STATE.category = btn.dataset.newsCat || 'all';
            NEWS_STATE.expanded = false;
            document.querySelectorAll('#home-news-filters .news-filter-btn').forEach(b => {
                b.classList.toggle('active', b === btn);
            });
            renderHomeNewsSection();
        });
    });

    // アコーディオンメニュー開閉（全画面サイズ統一：外側クリック・Escape対応、Quick Search操作中は閉じない）
    const navAccordion = document.getElementById('mobile-nav-accordion');
    const navAccordionToggle = document.getElementById('nav-accordion-toggle');
    if (navAccordion && navAccordionToggle) {
        const navBackdrop = document.getElementById('mobile-nav-backdrop');
        navAccordionToggle.addEventListener('click', () => {
            const isOpen = navAccordion.classList.toggle('is-open');
            syncMobileNavBackdrop(isOpen);
            updateNavAccordionToggleState(navAccordionToggle, isOpen);
        });
        if (navBackdrop) {
            navBackdrop.addEventListener('click', () => {
                if (navAccordion.classList.contains('is-open')) {
                    closeMobileNavAccordion();
                }
            });
        }
        document.addEventListener('click', (e) => {
            if (!navAccordion.classList.contains('is-open')) return;
            if (navAccordion.contains(e.target) || navAccordionToggle.contains(e.target)) return;
            closeMobileNavAccordion();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape' || e.isComposing) return;
            if (!navAccordion.classList.contains('is-open')) return;
            const qsDrop = document.getElementById('home-quick-search-results');
            if (qsDrop && !qsDrop.hidden) return;
            closeMobileNavAccordion();
        });
    }

    // タブ切替 (ナビゲーションバー + ヘッダーのNBAヒーブ・ルール特化分析ボタン + アコーディオン内)
    document.querySelectorAll('.tab-btn, #open-nba-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            if (btn.dataset.tab) {
                // 「チーム＆選手」タブはメニュークリック時に常に「チーム一覧」を初期表示
                if (btn.dataset.tab === 'tab-player' && typeof window.setTeamPlayerHubMode === 'function') {
                    window.setTeamPlayerHubMode('teams');
                }
                switchTab(btn.dataset.tab);
            }
        });
    });

    // HOME の TOP5 カード「6位以降のランキングはこちら」ボタン・メニューからのセクションジャンプ
    document.querySelectorAll('[data-jump-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
            const targetTab = btn.dataset.jumpTab;
            const targetSec = btn.dataset.jumpSection;
            if (!targetTab) return;
            closeMobileNavAccordion();
            switchTab(targetTab);
            if (targetSec) {
                const reduced = typeof window.matchMedia === 'function'
                    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                requestAnimationFrame(() => {
                    setTimeout(() => {
                        const el = document.getElementById(targetSec);
                        if (el) el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
                    }, 60);
                });
            } else {
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
        });
    });

    // ディビジョン切替 (プレミア vs フューチャー)
    const handleDivisionSwitch = (nextDiv) => {
        if (nextDiv !== 'premier' && nextDiv !== 'future') return;
        applyLeagueDivision(nextDiv);
        syncUrlQuery();
        if (typeof window.trackGaEvent === 'function') {
            window.trackGaEvent('division_switch', { league_div: nextDiv });
        }
    };

    document.querySelectorAll('input[name="league_div"]').forEach(radio => {
        radio.addEventListener('change', (e) => {
            handleDivisionSwitch(e.target.value);
        });
    });

    document.querySelectorAll('.leaders-div-tab[data-leaders-div]').forEach(btn => {
        btn.addEventListener('click', () => {
            const nextDiv = btn.dataset.leadersDiv;
            if (nextDiv && nextDiv !== APP_STATE.league) {
                handleDivisionSwitch(nextDiv);
            }
        });
    });

    // ルール切替 (公式 vs NBAルール)
    document.querySelectorAll('input[name="rule"]').forEach(radio => {
        radio.addEventListener('change', (e) => {
            APP_STATE.rule = e.target.value;
            renderAll();
        });
    });

    // 文字サイズ切替 (S / M / L・localStorage保存)
    const FONT_SIZE_KEY = 'w_league_font_size';
    const applyFontSize = (size, persist = false) => {
        const normalized = size === 'small'
            ? 'small'
            : (size === 'large' || size === 'xlarge')
                ? 'large'
                : 'medium';
        document.body.classList.toggle('font-size-small', normalized === 'small');
        document.body.classList.toggle('font-size-large', normalized === 'large');
        document.body.classList.remove('font-size-xlarge');
        document.querySelectorAll('input[name="font_size"]').forEach(r => {
            r.checked = (r.value === normalized);
        });
        if (persist) {
            try { localStorage.setItem(FONT_SIZE_KEY, normalized); } catch (_) { }
            if (typeof window.trackGaEvent === 'function') {
                window.trackGaEvent('font_size_change', { font_size: normalized });
            }
        }
        setTimeout(() => {
            resizeActiveTabPlots();
            scheduleTableScrollHintsUpdate();
        }, 60);
    };
    try {
        const savedSize = localStorage.getItem(FONT_SIZE_KEY);
        if (savedSize === 'small' || savedSize === 'medium' || savedSize === 'large' || savedSize === 'xlarge') {
            applyFontSize(savedSize, false);
        }
    } catch (_) { }
    document.querySelectorAll('input[name="font_size"]').forEach(radio => {
        radio.addEventListener('change', (e) => {
            applyFontSize(e.target.value, true);
        });
    });

    // 言語切替 (JP / EN・EN押下時のみ辞書＆Google翻訳をオンデマンド読込)
    const LANG_KEY = 'w_league_lang';
    const I18N_SCRIPT_VER = '7f49d980';
    window.APP_STATE = APP_STATE;
    const syncLangRadios = (lang) => {
        document.querySelectorAll('input[name="site_lang"]').forEach(r => {
            r.checked = (r.value === lang);
        });
    };
    const loadAndEnableEn = () => {
        if (window.W_LEAGUE_EN_I18N) {
            window.W_LEAGUE_EN_I18N.enable();
            return;
        }
        let sc = document.getElementById('w-i18n-en-script');
        if (sc) return;
        sc = document.createElement('script');
        sc.id = 'w-i18n-en-script';
        sc.src = `js/i18n_en.js?v=${I18N_SCRIPT_VER}`;
        sc.onload = () => {
            if (window.W_LEAGUE_EN_I18N) window.W_LEAGUE_EN_I18N.enable();
        };
        document.head.appendChild(sc);
    };
    const applySiteLang = (lang, persist = false) => {
        const normalized = lang === 'en' ? 'en' : 'ja';
        document.documentElement.lang = normalized;
        syncLangRadios(normalized);
        if (persist) {
            try { localStorage.setItem(LANG_KEY, normalized); } catch (_) { }
            if (typeof window.trackGaEvent === 'function') {
                window.trackGaEvent('lang_switch', { lang: normalized });
            }
        }
        if (normalized === 'en') {
            loadAndEnableEn();
        } else if (window.W_LEAGUE_EN_I18N) {
            window.W_LEAGUE_EN_I18N.disable();
        }
    };
    document.querySelectorAll('input[name="site_lang"]').forEach(radio => {
        radio.addEventListener('change', (e) => {
            applySiteLang(e.target.value, true);
        });
    });
    try {
        const urlLang = new URLSearchParams(location.search).get('lang');
        const savedLang = localStorage.getItem(LANG_KEY);
        if (urlLang === 'en' || (!urlLang && savedLang === 'en')) {
            setTimeout(() => applySiteLang('en', urlLang === 'en'), 120);
        }
    } catch (_) { }

    // CSV直接アップロード
    const csvInput = document.getElementById('csv-file-input');
    if (csvInput) {
        csvInput.addEventListener('change', handleCsvUpload);
    }

    // 用語集ポップアップモーダル開閉
    const glossaryModal = document.getElementById('glossary-modal');
    const openGlossaryBtn = document.getElementById('open-glossary-btn');
    const closeGlossaryBtn = document.getElementById('close-glossary-btn');
    const wimpactModal = document.getElementById('wimpact-modal');
    const closeWimpactBtn = document.getElementById('close-wimpact-btn');
    const adminMsgModal = document.getElementById('admin-msg-modal');
    const openAdminMsgBtn = document.getElementById('open-admin-msg-btn');
    const closeAdminMsgBtn = document.getElementById('close-admin-msg-btn');
    const noticeModal = document.getElementById('notice-modal');
    const closeNoticeBtn = document.getElementById('close-notice-btn');

    // ページトップへ戻るボタン（rAFスロットリングでスクロール負荷を最小化）
    const backToTopBtn = document.getElementById('back-to-top-btn');
    if (backToTopBtn) {
        let bttTicking = false;
        let bttVisible = false;
        const updateBackToTop = () => {
            bttTicking = false;
            const shouldShow = (window.scrollY || 0) > 250;
            if (shouldShow !== bttVisible) {
                bttVisible = shouldShow;
                backToTopBtn.classList.toggle('visible', shouldShow);
            }
        };
        const scheduleBackToTop = () => {
            if (!bttTicking) {
                bttTicking = true;
                window.requestAnimationFrame(updateBackToTop);
            }
        };
        window.addEventListener('scroll', scheduleBackToTop, { passive: true });
        updateBackToTop();

        backToTopBtn.addEventListener('click', () => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }

    // タブメニュー表示時（1033px以上）のスマートヘッダー自動非表示
    // ある程度下へスクロールするとヘッダーを隠し、上へスクロールまたは最上部付近で再表示
    const appHeader = document.querySelector('.app-header');
    if (appHeader) {
        let lastScrollY = window.scrollY || 0;
        let ticking = false;
        const HIDE_THRESHOLD = 180;
        const SHOW_NEAR_TOP = 120;
        const DELTA_MIN = 8;

        const updateHeaderVisibility = () => {
            ticking = false;
            const curY = Math.max(0, window.scrollY || 0);
            const navAcc = document.getElementById('mobile-nav-accordion');
            const isAccOpen = Boolean(navAcc && navAcc.classList.contains('is-open'));

            if (window.isMobileLayout(1032) || isAccOpen || curY <= SHOW_NEAR_TOP) {
                appHeader.classList.remove('is-header-hidden');
                lastScrollY = curY;
                return;
            }

            const delta = curY - lastScrollY;
            if (delta > DELTA_MIN && curY > HIDE_THRESHOLD) {
                appHeader.classList.add('is-header-hidden');
                lastScrollY = curY;
            } else if (delta < -DELTA_MIN) {
                appHeader.classList.remove('is-header-hidden');
                lastScrollY = curY;
            }
        };

        window.addEventListener('scroll', () => {
            if (!ticking) {
                ticking = true;
                window.requestAnimationFrame(updateHeaderVisibility);
            }
        }, { passive: true });

        const syncHeaderStickyState = () => {
            if (window.isMobileLayout(1032)) {
                appHeader.classList.remove('is-header-hidden');
            }
        };
        window.addEventListener('resize', syncHeaderStickyState, { passive: true });
        window.addEventListener('pageshow', syncHeaderStickyState);
        window.addEventListener('load', syncHeaderStickyState);
    }

    // ウィンドウリサイズ・画面回転時にアクティブタブ内の全Plotlyグラフとテーブルスクロール表示を再計算
    let resizeTimer = null;
    window.addEventListener('resize', () => {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            resizeActiveTabPlots();
            scheduleTableScrollHintsUpdate();
        }, 120);
    }, { passive: true });

    // グローバル バックグラウンド／フォアグラウンド監視（Web版・iOSアプリ版共通）
    // バックグラウンド移行は即時適用、復帰時はデバウンス＋遅延実行でタップ受付を妨げない
    let appResumeTimer = null;
    const applyAppBackgroundState = (isBg) => {
        const nextBg = Boolean(isBg);
        if (nextBg) {
            if (appResumeTimer) {
                clearTimeout(appResumeTimer);
                appResumeTimer = null;
            }
            if (APP_STATE.isBackground) return;
            APP_STATE.isBackground = true;
            document.documentElement.classList.add('is-app-background');
            if (window.__wleagueBirthdayTickerControl) {
                window.__wleagueBirthdayTickerControl.sync();
            }
            return;
        }

        if (!APP_STATE.isBackground && !appResumeTimer) return;
        if (appResumeTimer) clearTimeout(appResumeTimer);
        appResumeTimer = setTimeout(() => {
            appResumeTimer = null;
            if (document.hidden) return;
            APP_STATE.isBackground = false;
            document.documentElement.classList.remove('is-app-background');
            if (window.__wleagueBirthdayTickerControl) {
                window.__wleagueBirthdayTickerControl.sync();
            }
        }, 600);
    };
    document.addEventListener('visibilitychange', () => applyAppBackgroundState(document.hidden));
    window.addEventListener('wleague:appStateChange', (ev) => {
        const isActive = ev && ev.detail ? Boolean(ev.detail.isActive) : !document.hidden;
        applyAppBackgroundState(!isActive);
    });
    window.addEventListener('pagehide', () => applyAppBackgroundState(true));

    const openGlossaryModal = () => {
        if (!glossaryModal) return;
        if (wimpactModal && wimpactModal.classList.contains('open')) {
            wimpactModal.classList.remove('open');
            wimpactModal.setAttribute('aria-hidden', 'true');
        }
        if (adminMsgModal && adminMsgModal.classList.contains('open')) {
            adminMsgModal.classList.remove('open');
            adminMsgModal.setAttribute('aria-hidden', 'true');
        }
        if (noticeModal && noticeModal.classList.contains('open')) {
            noticeModal.classList.remove('open');
            noticeModal.setAttribute('aria-hidden', 'true');
        }
        glossaryModal.classList.add('open');
        glossaryModal.setAttribute('aria-hidden', 'false');
        closeMobileNavAccordion();
        setTimeout(() => scheduleTableScrollHintsUpdate(), 60);
    };

    const openAdminMsgModal = () => {
        if (!adminMsgModal) return;
        if (glossaryModal && glossaryModal.classList.contains('open')) {
            glossaryModal.classList.remove('open');
            glossaryModal.setAttribute('aria-hidden', 'true');
        }
        if (wimpactModal && wimpactModal.classList.contains('open')) {
            wimpactModal.classList.remove('open');
            wimpactModal.setAttribute('aria-hidden', 'true');
        }
        if (noticeModal && noticeModal.classList.contains('open')) {
            noticeModal.classList.remove('open');
            noticeModal.setAttribute('aria-hidden', 'true');
        }
        adminMsgModal.classList.add('open');
        adminMsgModal.setAttribute('aria-hidden', 'false');
        closeMobileNavAccordion();
        if (typeof window.trackGaEvent === 'function') {
            window.trackGaEvent('admin_message_open');
        }
    };

    const closeAdminMsgModal = () => {
        if (!adminMsgModal) return;
        adminMsgModal.classList.remove('open');
        adminMsgModal.setAttribute('aria-hidden', 'true');
        syncUrlQuery();
    };
    window.openAdminMsgModal = openAdminMsgModal;

    const openNoticeModal = () => {
        if (!noticeModal) return;
        if (glossaryModal && glossaryModal.classList.contains('open')) {
            glossaryModal.classList.remove('open');
            glossaryModal.setAttribute('aria-hidden', 'true');
        }
        if (wimpactModal && wimpactModal.classList.contains('open')) {
            wimpactModal.classList.remove('open');
            wimpactModal.setAttribute('aria-hidden', 'true');
        }
        if (adminMsgModal && adminMsgModal.classList.contains('open')) {
            adminMsgModal.classList.remove('open');
            adminMsgModal.setAttribute('aria-hidden', 'true');
        }
        noticeModal.classList.add('open');
        noticeModal.setAttribute('aria-hidden', 'false');
        closeMobileNavAccordion();
        if (typeof window.trackGaEvent === 'function') {
            window.trackGaEvent('notice_modal_open');
        }
    };

    const closeNoticeModal = () => {
        if (!noticeModal) return;
        noticeModal.classList.remove('open');
        noticeModal.setAttribute('aria-hidden', 'true');
        syncUrlQuery();
    };
    window.openNoticeModal = openNoticeModal;

    if (noticeModal) {
        document.querySelectorAll('[data-open-notice]').forEach(btn => {
            btn.addEventListener('click', openNoticeModal);
        });
        if (closeNoticeBtn) {
            closeNoticeBtn.addEventListener('click', closeNoticeModal);
        }
        noticeModal.addEventListener('click', (e) => {
            if (e.target === noticeModal) closeNoticeModal();
        });
    }

    // ご利用ガイド内 Formspree お問い合わせフォーム（Ajax / 非同期JSON送信）
    const noticeContactForm = document.getElementById('notice-contact-form');
    if (noticeContactForm) {
        const submitBtn = document.getElementById('notice-contact-submit');
        const statusEl = document.getElementById('notice-contact-status');
        const defaultBtnLabel = submitBtn ? submitBtn.textContent : '送信する';
        let isSubmitting = false;

        const setContactStatus = (message, type) => {
            if (!statusEl) return;
            statusEl.textContent = message;
            statusEl.classList.remove('is-success', 'is-error');
            if (type) statusEl.classList.add(type);
            statusEl.hidden = !message;
        };

        noticeContactForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (isSubmitting) return;

            const nameInput = noticeContactForm.querySelector('[name="name"]');
            const emailInput = noticeContactForm.querySelector('[name="email"]');
            const messageInput = noticeContactForm.querySelector('[name="message"]');
            const gotchaInput = noticeContactForm.querySelector('[name="_gotcha"]');

            const messageVal = (messageInput && messageInput.value || '').trim();
            if (!messageVal) {
                if (messageInput) messageInput.focus();
                return;
            }

            isSubmitting = true;
            setContactStatus('', '');
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.textContent = '送信中...';
            }

            try {
                const endpoint = noticeContactForm.getAttribute('action') || 'https://formspree.io/f/mgaykvzj';
                const payload = {
                    name: (nameInput && nameInput.value || '').trim(),
                    email: (emailInput && emailInput.value || '').trim(),
                    message: messageVal,
                    _gotcha: (gotchaInput && gotchaInput.value) || ''
                };

                const res = await fetch(endpoint, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json'
                    },
                    body: JSON.stringify(payload)
                });

                if (res.ok) {
                    noticeContactForm.reset();
                    setContactStatus('送信しました。ご連絡ありがとうございます。', 'is-success');
                } else {
                    setContactStatus('送信に失敗しました。時間をおいて再度お試しください。', 'is-error');
                }
            } catch (_err) {
                setContactStatus('送信に失敗しました。時間をおいて再度お試しください。', 'is-error');
            } finally {
                isSubmitting = false;
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = defaultBtnLabel;
                }
            }
        });
    }

    const brandHomeLink = document.getElementById('header-brand-home-link');
    if (brandHomeLink) {
        brandHomeLink.addEventListener('click', (e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            switchTab('tab-home');
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }

    if (openAdminMsgBtn && adminMsgModal) {
        openAdminMsgBtn.addEventListener('click', openAdminMsgModal);
    }
    if (closeAdminMsgBtn && adminMsgModal) {
        closeAdminMsgBtn.addEventListener('click', closeAdminMsgModal);
    }
    if (adminMsgModal) {
        adminMsgModal.addEventListener('click', (e) => {
            if (e.target === adminMsgModal) closeAdminMsgModal();
        });
    }

    if (openGlossaryBtn && glossaryModal) {
        openGlossaryBtn.addEventListener('click', openGlossaryModal);
    }
    const openGlossaryBtnMobile = document.getElementById('open-glossary-btn-mobile');
    if (openGlossaryBtnMobile && glossaryModal) {
        openGlossaryBtnMobile.addEventListener('click', openGlossaryModal);
    }
    if (glossaryModal) {
        document.querySelectorAll('[data-open-glossary]').forEach(btn => {
            btn.addEventListener('click', openGlossaryModal);
        });
    }
    if (closeGlossaryBtn && glossaryModal) {
        closeGlossaryBtn.addEventListener('click', () => {
            glossaryModal.classList.remove('open');
            glossaryModal.setAttribute('aria-hidden', 'true');
        });
    }
    if (glossaryModal) {
        glossaryModal.addEventListener('click', (e) => {
            if (e.target === glossaryModal) {
                glossaryModal.classList.remove('open');
                glossaryModal.setAttribute('aria-hidden', 'true');
            }
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && glossaryModal.classList.contains('open')) {
                glossaryModal.classList.remove('open');
                glossaryModal.setAttribute('aria-hidden', 'true');
            }
            if (e.key === 'Escape' && wimpactModal && wimpactModal.classList.contains('open')) {
                wimpactModal.classList.remove('open');
                wimpactModal.setAttribute('aria-hidden', 'true');
            }
            if (e.key === 'Escape' && adminMsgModal && adminMsgModal.classList.contains('open')) {
                closeAdminMsgModal();
            }
            if (e.key === 'Escape' && noticeModal && noticeModal.classList.contains('open')) {
                closeNoticeModal();
            }
        });
    }

    if (wimpactModal) {
        document.querySelectorAll('[data-open-wimpact]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                openWimpactDetailModal();
            });
        });
        if (closeWimpactBtn) {
            closeWimpactBtn.addEventListener('click', () => {
                wimpactModal.classList.remove('open');
                wimpactModal.setAttribute('aria-hidden', 'true');
            });
        }
        wimpactModal.addEventListener('click', (e) => {
            if (e.target === wimpactModal) {
                wimpactModal.classList.remove('open');
                wimpactModal.setAttribute('aria-hidden', 'true');
            }
        });
    }

    // Tab 1 コントロール
    document.getElementById('stat-mode-select').addEventListener('change', (e) => {
        APP_STATE.statMode = e.target.value;
        updateTab1();
    });

    document.getElementById('min-filter-select').addEventListener('change', (e) => {
        APP_STATE.minMinutes = parseFloat(e.target.value) || 0;
        renderPlayerCheckboxList();
        updateTab1();
    });

    document.getElementById('radar-norm-select').addEventListener('change', (e) => {
        APP_STATE.radarNorm = e.target.value;
        updateTab1();
    });

    document.getElementById('team-select').addEventListener('change', (e) => {
        APP_STATE.teamFilter = e.target.value;
        renderPlayerCheckboxList();
        renderLeagueRankingTable();
        renderScatterPlot();
    });

    const cohortSelect = document.getElementById('cohort-select');
    if (cohortSelect) {
        cohortSelect.addEventListener('change', (e) => {
            APP_STATE.cohortFilter = e.target.value;
            renderPlayerCheckboxList();
            renderLeagueRankingTable();
            renderScatterPlot();
        });
    }

    const schoolSelect = document.getElementById('school-select');
    if (schoolSelect) {
        schoolSelect.addEventListener('change', (e) => {
            APP_STATE.schoolFilter = e.target.value;
            renderPlayerCheckboxList();
            renderLeagueRankingTable();
            renderScatterPlot();
        });
    }

    document.getElementById('player-search-input').addEventListener('input', (e) => {
        APP_STATE.searchQuery = e.target.value.trim().toLowerCase();
        renderPlayerCheckboxList();
        renderLeagueRankingTable();
    });

    document.getElementById('deselect-all-btn').addEventListener('click', () => {
        APP_STATE.selectedPlayers = [];
        renderPlayerCheckboxList();
        updateTab1();
    });

    // プリセットボタン
    document.querySelectorAll('.btn-preset').forEach(btn => {
        btn.addEventListener('click', () => {
            applyPresetSelection(btn.dataset.preset);
        });
    });

    // 散布図セレクト
    ['scatter-x-select', 'scatter-y-select', 'scatter-size-select'].forEach(id => {
        document.getElementById(id).addEventListener('change', () => renderScatterPlot());
    });

    // ランキングハイライト指標セレクト
    const rankMetricSel = document.getElementById('ranking-metric-select');
    rankMetricSel.addEventListener('change', (e) => {
        APP_STATE.rankingSortKey = e.target.value;
        APP_STATE.rankingSortAsc = false;
        renderLeagueRankingTable();
    });

    // ランキングテーブルの列ソート
    document.querySelectorAll('#league-ranking-table th[data-sort]').forEach(th => {
        th.addEventListener('click', () => {
            const key = th.dataset.sort;
            if (key === 'rank') return;
            if (APP_STATE.rankingSortKey === key) {
                APP_STATE.rankingSortAsc = !APP_STATE.rankingSortAsc;
            } else {
                APP_STATE.rankingSortKey = key;
                APP_STATE.rankingSortAsc = (key === '選手名' || key === 'チーム名');
            }
            if (rankMetricSel && Array.from(rankMetricSel.options).some(opt => opt.value === key)) {
                rankMetricSel.value = key;
            }
            renderLeagueRankingTable();
        });
    });

    // 個人＆チーム スタッツ内：リーグ全体 選手ランキング＆フルスタッツ一覧コントロール
    const hlRankTeamSel = document.getElementById('highlights-ranking-team-filter');
    if (hlRankTeamSel) {
        hlRankTeamSel.addEventListener('change', () => renderHighlightsPlayerRankingTable());
    }
    const hlRankModeSel = document.getElementById('highlights-ranking-mode-select');
    if (hlRankModeSel) {
        hlRankModeSel.addEventListener('change', (e) => {
            APP_STATE.highlightsRankingMode = e.target.value;
            renderHighlightsPlayerRankingTable();
        });
    }
    const hlRankMetricSel = document.getElementById('highlights-ranking-metric-select');
    if (hlRankMetricSel) {
        hlRankMetricSel.addEventListener('change', (e) => {
            APP_STATE.highlightsRankingSortKey = e.target.value;
            APP_STATE.highlightsRankingSortAsc = false;
            renderHighlightsPlayerRankingTable();
        });
    }
    document.querySelectorAll('#highlights-ranking-table th[data-sort]').forEach(th => {
        th.addEventListener('click', () => {
            const key = th.dataset.sort;
            if (key === 'rank') return;
            if (APP_STATE.highlightsRankingSortKey === key) {
                APP_STATE.highlightsRankingSortAsc = !APP_STATE.highlightsRankingSortAsc;
            } else {
                APP_STATE.highlightsRankingSortKey = key;
                APP_STATE.highlightsRankingSortAsc = (key === '選手名' || key === 'チーム名');
            }
            if (hlRankMetricSel && Array.from(hlRankMetricSel.options).some(opt => opt.value === key)) {
                hlRankMetricSel.value = key;
            }
            renderHighlightsPlayerRankingTable();
        });
    });

    // Tab 2: 選手個人詳細（チーム絞り込み＋インクリメンタル検索）
    document.getElementById('detail-team-filter').addEventListener('change', () => {
        populateDetailPlayerSelect();
        const lb = document.getElementById('tp-player-search-listbox');
        if (lb && !lb.hidden) {
            renderTpPlayerSearchResults();
        }
    });

    initTpPlayerIncrementalSearch();

    document.getElementById('detail-player-select').addEventListener('change', (e) => {
        APP_STATE.detailPlayerName = e.target.value;
        renderTab2PlayerDetail();
        syncUrlQuery();
        if (typeof window.trackGaEvent === 'function' && e.target.value) {
            const pObj = APP_STATE.players.find(p => p['選手名'] === e.target.value);
            window.trackGaEvent('player_view', {
                player_name: e.target.value,
                team_name: pObj ? getTeamNickname(pObj['チーム名']) : '',
                league_div: APP_STATE.league
            });
        }
    });

    document.getElementById('player-trend-metric').addEventListener('change', () => {
        renderTab2PlayerDetail();
    });

    const addCompareBtn = document.getElementById('add-current-to-compare-btn');
    if (addCompareBtn) {
        addCompareBtn.addEventListener('click', () => {
            const name = APP_STATE.detailPlayerName;
            if (name && !APP_STATE.selectedPlayers.includes(name)) {
                APP_STATE.selectedPlayers.push(name);
                renderPlayerCheckboxList();
                updateTab1();
            }
            switchTab('tab-compare');
        });
    }

    // Tab 3: チーム傾向
    document.querySelectorAll('#team-stats-table th[data-sort]').forEach(th => {
        th.addEventListener('click', () => {
            const key = th.dataset.sort;
            if (key === 'rank') return;
            if (APP_STATE.teamSortKey === key) {
                APP_STATE.teamSortAsc = !APP_STATE.teamSortAsc;
            } else {
                APP_STATE.teamSortKey = key;
                // チーム名は昇順、失点・ターンオーバーは少ない方が上位になりやすいが直感的にクリック初回は降順（チーム名のみ昇順）
                APP_STATE.teamSortAsc = (key === 'チーム名');
            }
            renderTeamStatsTable();
        });
    });

    document.getElementById('team-share-metric').addEventListener('change', () => {
        renderTeamPlayerShareChart();
    });

    document.getElementById('team-game-log-select').addEventListener('change', () => {
        renderTeamGameTrendChart();
    });

    // Tab 4: NBAルール比較
    document.getElementById('nba-impact-metric').addEventListener('change', () => {
        renderNbaTab();
    });

    // Tab 4: ファンゾーン
    const fzDateSelect = document.getElementById('fanzone-date-select');
    if (fzDateSelect) {
        fzDateSelect.addEventListener('change', () => renderFanZoneBest5AndHot());
    }
    const matchupA = document.getElementById('matchup-team-a');
    const matchupB = document.getElementById('matchup-team-b');
    if (matchupA && matchupB) {
        matchupA.addEventListener('change', () => renderFanZoneMatchup());
        matchupB.addEventListener('change', () => renderFanZoneMatchup());
    }
    ['fanzone-sched-league', 'fanzone-sched-week', 'fanzone-sched-team', 'fanzone-sched-status'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('change', () => {
                if (id === 'fanzone-sched-league') {
                    populateFanZoneSchedTeamSelect();
                }
                renderFanZoneSchedule();
            });
        }
    });
    const fzSchoolType = document.getElementById('fanzone-school-type');
    if (fzSchoolType) {
        fzSchoolType.addEventListener('change', () => renderFanZoneSchoolRanking());
    }

    // Tab 1 追加コンテンツ: クラッチ・ホットライン・ポジション別フィルタ
    const clutchTeamFilter = document.getElementById('clutch-team-filter');
    if (clutchTeamFilter) {
        clutchTeamFilter.addEventListener('change', () => renderClutchSection());
    }
    const hotlineTeamFilter = document.getElementById('hotline-team-filter');
    if (hotlineTeamFilter) {
        hotlineTeamFilter.addEventListener('change', () => renderLeagueHotlineSection());
    }
    const posLeaderSelect = document.getElementById('pos-leader-select');
    if (posLeaderSelect) {
        posLeaderSelect.addEventListener('change', () => renderPositionAndSizeSection());
    }
}

function switchTab(tabId) {
    APP_STATE.activeTab = tabId;
    let activeLabel = '';
    document.querySelectorAll('.tab-btn').forEach(b => {
        const isActive = b.dataset.tab === tabId;
        b.classList.toggle('active', isActive);
        if (isActive) {
            b.setAttribute('aria-current', 'page');
            if (!activeLabel) activeLabel = b.textContent.trim();
        } else {
            b.removeAttribute('aria-current');
        }
    });
    const nbaHeaderBtn = document.getElementById('open-nba-tab-btn');
    if (nbaHeaderBtn) {
        nbaHeaderBtn.classList.toggle('active', tabId === 'tab-nba');
        if (tabId === 'tab-nba' && !activeLabel) {
            activeLabel = nbaHeaderBtn.textContent.trim();
        }
    }
    const accToggle = document.getElementById('nav-accordion-toggle');
    if (accToggle) {
        accToggle.dataset.activeTab = tabId;
    }
    closeMobileNavAccordion();

    document.querySelectorAll('.tab-panel').forEach(panel => {
        panel.classList.toggle('active', panel.id === tabId);
    });

    // 遅延描画: まだ最新データで描画されていないタブのみオンデマンド描画
    renderTabIfDirty(tabId);

    updateBreadcrumb();
    syncUrlQuery();

    if (window.__wleagueBirthdayTickerControl) {
        window.__wleagueBirthdayTickerControl.sync();
    }
    try {
        window.dispatchEvent(new CustomEvent('wleague:tabChange', { detail: { tabId } }));
    } catch (_) {}

    if (typeof window.trackGaEvent === 'function') {
        window.trackGaEvent('tab_view', {
            tab_id: tabId,
            tab_name: activeLabel || tabId,
            league_div: APP_STATE.league
        });
    }

    // 表示されたタブ内のPlotlyチャートリサイズ & テーブル横スクロール判定更新
    setTimeout(() => {
        resizeActiveTabPlots();
        scheduleTableScrollHintsUpdate();
    }, 50);
}

function getTabDisplayLabel(tabId) {
    const btn = document.querySelector(`.tab-btn[data-tab="${tabId}"]`)
        || document.querySelector(`#open-nba-tab-btn[data-tab="${tabId}"]`);
    if (btn) return btn.textContent.trim();
    const fallback = {
        'tab-home': '🏠 HOME',
        'tab-highlights': '🏆 チーム順位＆個人成績',
        'tab-fanzone': '🌟 試合日程＆見どころ',
        'tab-player': '⛹️‍♀️ チーム＆選手プロフィール',
        'tab-club': '記録達成クラブ',
        'tab-compare': '📊 分析：選手比較',
        'tab-pbp': '⚡ 分析：起用・戦術',
        'tab-nba': '🎯 NBAルール特化分析',
        'tab-empress-bracket': '皇后杯トーナメント表'
    };
    return fallback[tabId] || '';
}

function updateBreadcrumb() {
    const nav = document.getElementById('site-breadcrumb');
    if (!nav) return;

    const tabId = APP_STATE.activeTab || 'tab-home';
    if (tabId === 'tab-home') {
        nav.hidden = true;
        nav.innerHTML = '';
        return;
    }

    const tabLabel = getTabDisplayLabel(tabId);
    const items = [
        `<li class="breadcrumb-item"><button type="button" class="breadcrumb-link" data-bc-action="home">🏠 HOMEに戻る</button></li>`
    ];

    if (tabId === 'tab-player' && APP_STATE.detailPlayerName) {
        const p = findPlayerForDetail(APP_STATE.detailPlayerName);
        const pLabel = p ? `${formatPlayerNumPrefix(p)}${p['選手名']}` : APP_STATE.detailPlayerName;
        items.push(`<li class="breadcrumb-sep" aria-hidden="true">›</li>`);
        items.push(`<li class="breadcrumb-item"><button type="button" class="breadcrumb-link" data-bc-action="player-top">${escapeHtmlStr(tabLabel)}</button></li>`);
        items.push(`<li class="breadcrumb-sep" aria-hidden="true">›</li>`);
        items.push(`<li class="breadcrumb-item breadcrumb-current" aria-current="page">${escapeHtmlStr(pLabel)}${getEarlyEntryPillHtml(p, true)}</li>`);
    } else if (tabId === 'tab-pbp' && PBP_STATE.activeSlug) {
        const meta = getPbpTeamMeta(PBP_STATE.activeSlug);
        const tLabel = meta ? meta.name : PBP_STATE.activeSlug;
        items.push(`<li class="breadcrumb-sep" aria-hidden="true">›</li>`);
        items.push(`<li class="breadcrumb-item"><button type="button" class="breadcrumb-link" data-bc-action="pbp-launcher">${escapeHtmlStr(tabLabel)}</button></li>`);
        items.push(`<li class="breadcrumb-sep" aria-hidden="true">›</li>`);
        items.push(`<li class="breadcrumb-item breadcrumb-current" aria-current="page">${escapeHtmlStr(tLabel)}</li>`);
    } else {
        items.push(`<li class="breadcrumb-sep" aria-hidden="true">›</li>`);
        items.push(`<li class="breadcrumb-item breadcrumb-current" aria-current="page">${escapeHtmlStr(tabLabel)}</li>`);
    }

    nav.innerHTML = `<ol class="breadcrumb-list">${items.join('')}</ol>`;
    nav.hidden = false;

    nav.querySelectorAll('[data-bc-action]').forEach(btn => {
        btn.addEventListener('click', () => {
            const act = btn.dataset.bcAction;
            if (act === 'home') {
                switchTab('tab-home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
            } else if (act === 'pbp-launcher') {
                showPbpLauncher();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            } else if (act === 'player-top') {
                const bar = document.querySelector('#tab-player .player-selector-bar');
                if (bar) bar.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        });
    });
}

// =========================================================================
// テーブル横スクロール可能インジケーター（右側に隠れた列がある場合のみ自動表示）
// =========================================================================
let _tableScrollRafId = null;

function updateSingleTableScrollHint(container) {
    const wrapper = container.closest('.table-scroll-wrapper');
    if (!wrapper) return;
    // 非表示タブ内の要素は幅が 0 のためスキップ
    if (container.clientWidth === 0) return;

    const overflowX = container.scrollWidth - container.clientWidth;
    const isScrollable = overflowX > 6;
    wrapper.classList.toggle('has-scroll-right', isScrollable);
    if (isScrollable) {
        const atEnd = (container.scrollLeft + container.clientWidth) >= (container.scrollWidth - 6);
        wrapper.classList.toggle('is-scrolled-end', atEnd);
    } else {
        wrapper.classList.remove('is-scrolled-end');
    }
}

function updateEarlyEntryScrollArrows(grid) {
    if (!grid) return;
    const container = grid.closest('.ee-scroll-container');
    if (!container) return;
    const prevBtn = container.querySelector('.ee-nav-btn.is-prev');
    const nextBtn = container.querySelector('.ee-nav-btn.is-next');
    if (!prevBtn || !nextBtn) return;
    if (grid.clientWidth === 0) return;

    const isScrollable = grid.scrollWidth > grid.clientWidth + 1;
    if (!isScrollable) {
        prevBtn.classList.add('is-hidden');
        nextBtn.classList.add('is-hidden');
        prevBtn.disabled = true;
        nextBtn.disabled = true;
        prevBtn.setAttribute('aria-hidden', 'true');
        nextBtn.setAttribute('aria-hidden', 'true');
        return;
    }

    const hidePrev = grid.scrollLeft <= 1;
    const hideNext = (grid.scrollLeft + grid.clientWidth) >= (grid.scrollWidth - 1);

    prevBtn.classList.toggle('is-hidden', hidePrev);
    prevBtn.disabled = hidePrev;
    prevBtn.setAttribute('aria-hidden', hidePrev ? 'true' : 'false');

    nextBtn.classList.toggle('is-hidden', hideNext);
    nextBtn.disabled = hideNext;
    nextBtn.setAttribute('aria-hidden', hideNext ? 'true' : 'false');
}

function updateAllEarlyEntryScrollArrows() {
    document.querySelectorAll('#home-early-entry-banner .ee-quick-grid, #tp-early-entry-banner .ee-quick-grid').forEach(grid => {
        updateEarlyEntryScrollArrows(grid);
    });
}

function updateAllTableScrollHints() {
    document.querySelectorAll('.stats-table-container, .glossary-table-wrap').forEach(el => {
        updateSingleTableScrollHint(el);
    });
    updateAllEarlyEntryScrollArrows();
}

function scheduleTableScrollHintsUpdate() {
    if (_tableScrollRafId) cancelAnimationFrame(_tableScrollRafId);
    _tableScrollRafId = requestAnimationFrame(() => {
        _tableScrollRafId = null;
        updateAllTableScrollHints();
    });
}

function initTableScrollHints() {
    const containers = document.querySelectorAll('.stats-table-container, .glossary-table-wrap');
    containers.forEach(container => {
        if (container.closest('.table-scroll-wrapper')) return;
        const parent = container.parentNode;
        if (!parent) return;

        const wrapper = document.createElement('div');
        wrapper.className = 'table-scroll-wrapper';

        const hint = document.createElement('div');
        hint.className = 'table-scroll-hint';
        hint.setAttribute('aria-hidden', 'true');
        hint.innerHTML = `<span class="table-scroll-hint-pill">⇄ 横にスクロールできます <span class="table-scroll-hint-arrow">→</span></span>`;

        const inner = document.createElement('div');
        inner.className = 'table-scroll-inner';

        parent.insertBefore(wrapper, container);
        inner.appendChild(container);
        wrapper.appendChild(hint);
        wrapper.appendChild(inner);

        let scrollRaf = 0;
        container.addEventListener('scroll', () => {
            if (scrollRaf) return;
            scrollRaf = requestAnimationFrame(() => {
                scrollRaf = 0;
                updateSingleTableScrollHint(container);
            });
        }, { passive: true });
    });

    // テーブル内容や幅が変わった際も自動追従
    if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => scheduleTableScrollHintsUpdate());
        document.querySelectorAll('.table-scroll-inner').forEach(el => ro.observe(el));
    }
    if (typeof MutationObserver !== 'undefined') {
        const mo = new MutationObserver(() => scheduleTableScrollHintsUpdate());
        document.querySelectorAll('.stats-table-container tbody').forEach(tb => {
            mo.observe(tb, { childList: true });
        });
    }
    scheduleTableScrollHintsUpdate();
}

function jumpToPlayerDetail(playerName) {
    if (typeof window.setTeamPlayerHubMode === 'function') {
        window.setTeamPlayerHubMode('players');
    }
    APP_STATE.detailPlayerName = playerName;
    const teamFilter = document.getElementById('detail-team-filter');
    if (teamFilter) teamFilter.value = 'all';
    populateDetailPlayerSelect();
    const sel = document.getElementById('detail-player-select');
    if (sel) sel.value = playerName;
    renderTab2PlayerDetail();
    renderTeamPhysicalBenchTable();
    _dirtyTabs.delete('tab-player');
    switchTab('tab-player');
    if (typeof window.trackGaEvent === 'function' && playerName) {
        const pObj = findPlayerForDetail(playerName);
        window.trackGaEvent('player_view', {
            player_name: playerName,
            team_name: pObj ? getTeamNickname(pObj['チーム名']) : '',
            league_div: APP_STATE.league,
            is_early_entry: isEarlyEntryPlayer(pObj) ? '1' : '0'
        });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// -------------------------------------------------------------------------
// 3. セレクトメニュー・チェックボックス初期化
// -------------------------------------------------------------------------
function populateSelectMenus() {
    const teams = APP_STATE.teams.map(t => t['チーム名']);

    // Tab 1 チーム選択
    const teamSelect = document.getElementById('team-select');
    teamSelect.innerHTML = `<option value="all">すべてのチーム (${teams.length}チーム)</option>`;
    teams.forEach(t => {
        const opt = document.createElement('option');
        opt.value = t;
        opt.textContent = getTeamNickname(t);
        teamSelect.appendChild(opt);
    });

    // Tab 1 学年別（4/2〜翌4/1生まれ）選択
    const cohortSelect = document.getElementById('cohort-select');
    if (cohortSelect) {
        const cohortCounts = {};
        APP_STATE.players.forEach(p => {
            const cy = getPlayerCohortYear(p);
            if (cy) {
                cohortCounts[cy] = (cohortCounts[cy] || 0) + 1;
            }
        });
        const sortedYears = Object.keys(cohortCounts).map(Number).sort((a, b) => b - a);
        cohortSelect.innerHTML = `<option value="all">すべての学年 (全世代)</option>`;
        sortedYears.forEach(yr => {
            const opt = document.createElement('option');
            opt.value = String(yr);
            opt.textContent = `${yr}年度世代 (${yr}/4/2〜${yr + 1}/4/1生) [${cohortCounts[yr]}名]`;
            cohortSelect.appendChild(opt);
        });
    }

    // Tab 1 出身校別（高校・大学）選択
    const schoolSelect = document.getElementById('school-select');
    if (schoolSelect) {
        const hsCounts = {};
        const univCounts = {};
        const addSchool = (bucket, raw, type) => {
            const k = normalizeSchoolKey(raw, type);
            if (!k) return;
            (bucket[k] = bucket[k] || { raws: [], cnt: 0 });
            bucket[k].raws.push(String(raw).trim());
            bucket[k].cnt++;
        };
        APP_STATE.players.forEach(p => {
            addSchool(hsCounts, p['出身高校'], 'hs');
            addSchool(univCounts, p['出身大学'], 'univ');
        });
        schoolSelect.innerHTML = `<option value="all">すべての出身校 (高校・大学)</option>`;
        const hsGroup = document.createElement('optgroup');
        hsGroup.label = '🏫 出身高校';
        Object.entries(hsCounts).sort((a, b) => b[1].cnt - a[1].cnt).forEach(([key, v]) => {
            const opt = document.createElement('option');
            opt.value = key;
            opt.textContent = `${pickSchoolLabel(v.raws)} (${v.cnt}名)`;
            hsGroup.appendChild(opt);
        });
        schoolSelect.appendChild(hsGroup);

        const univGroup = document.createElement('optgroup');
        univGroup.label = '🎓 出身大学';
        Object.entries(univCounts).sort((a, b) => b[1].cnt - a[1].cnt).forEach(([key, v]) => {
            const opt = document.createElement('option');
            opt.value = key;
            opt.textContent = `${pickSchoolLabel(v.raws)} (${v.cnt}名)`;
            univGroup.appendChild(opt);
        });
        schoolSelect.appendChild(univGroup);
    }

    // Tab 2 チーム選択
    const detailTeamFilter = document.getElementById('detail-team-filter');
    detailTeamFilter.innerHTML = `<option value="all">全チーム (${teams.length})</option>`;
    teams.forEach(t => {
        const opt = document.createElement('option');
        opt.value = t;
        opt.textContent = getTeamNickname(t);
        detailTeamFilter.appendChild(opt);
    });

    populateDetailPlayerSelect();

    // Tab 3 チーム試合推移セレクト
    const teamLogSelect = document.getElementById('team-game-log-select');
    teamLogSelect.innerHTML = '';
    teams.forEach(t => {
        const opt = document.createElement('option');
        opt.value = t;
        opt.textContent = getTeamNickname(t);
        teamLogSelect.appendChild(opt);
    });

    // 個人＆チーム スタッツ内（選手ランキング・クラッチ・ホットライン）のチーム絞込セレクト初期化
    ['highlights-ranking-team-filter', 'clutch-team-filter', 'hotline-team-filter'].forEach(selId => {
        const sel = document.getElementById(selId);
        if (sel) {
            sel.innerHTML = `<option value="all">すべてのチーム (${teams.length}チーム)</option>`;
            teams.forEach(t => {
                const opt = document.createElement('option');
                opt.value = t;
                opt.textContent = getTeamNickname(t);
                sel.appendChild(opt);
            });
        }
    });

    // Tab 6 ファンゾーンのセレクト初期化
    initFanZoneSelects();
}

function normalizeTeamDisplayText(value) {
    return String(value ?? '')
        .replace(/[Ａ-Ｚａ-ｚ０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
        .replace(/\u3000+/g, ' ')
        .replace(/ {2,}/g, ' ')
        .trim();
}
window.normalizeTeamDisplayText = normalizeTeamDisplayText;

function getTeamNickname(teamName) {
    const t = normalizeTeamDisplayText(teamName);
    if (t.includes('SMBC') || t.includes('SOLUA')) return 'SOLUA';
    if (t.includes('イーグレッツ') || t.includes('広島') || t.includes('姫路')) return 'イーグレッツ';
    if (t.includes('新潟') || t.includes('BBラビッツ')) return 'BBラビッツ';
    if (t.includes('三菱電機') || t.includes('コアラーズ') || t.includes('コアラ－ズ')) return 'コアラーズ';
    if (t.includes('アランマーレ')) return 'アランマーレ';
    if (t.includes('山梨') || t.includes('クィーンビーズ')) return 'クィーンビーズ';
    if (t.includes('東京羽田') || t.includes('ヴィッキーズ')) return 'ヴィッキーズ';
    if (t.includes('日立ハイテク') || t.includes('クーガーズ')) return 'クーガーズ';
    if (t.includes('アイシン') || t.includes('ウィングス')) return 'ウィングス';
    if (t.includes('シャンソン') || t.includes('Vマジック')) return 'Vマジック';
    if (t.includes('ENEOS') || t.includes('サンフラワーズ')) return 'サンフラワーズ';
    if (t.includes('トヨタ紡織') || t.includes('サンシャインラビッツ')) return 'サンシャインラビッツ';
    if (t.includes('富士通') || t.includes('レッドウェーブ')) return 'レッドウェーブ';
    if (t.includes('トヨタ自動車') || t.includes('アンテロープス')) return 'アンテロープス';
    if (t.includes('デンソー') || t.includes('アイリス')) return 'アイリス';
    return t;
}
window.getTeamNickname = getTeamNickname;

function populateDetailPlayerSelect() {
    const teamFilterEl = document.getElementById('detail-team-filter');
    const teamVal = teamFilterEl ? teamFilterEl.value : 'all';
    const select = document.getElementById('detail-player-select');
    if (!select) return;
    const activePlayers = APP_STATE.players
        .filter(p => teamVal === 'all' || getPlayerDisplayTeam(p) === teamVal)
        .sort((a, b) => (b['ポイント'] || 0) - (a['ポイント'] || 0));
    const eePlayers = getDivisionEarlyEntryPlayers()
        .filter(p => teamVal === 'all' || getPlayerDisplayTeam(p) === teamVal);
    const filtered = [...activePlayers, ...eePlayers];

    select.innerHTML = '';
    filtered.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p['選手名'];
        const teamNick = getTeamNickname(getPlayerDisplayTeam(p));
        const status = getPlayerStatus(p);
        const numPrefix = formatPlayerNumPrefix(p);
        const eeSuffix = isEarlyEntryPlayer(p) ? ' [EE]' : '';
        opt.textContent = isFreeAgentPlayer(p)
            ? `[${teamNick}・${status}] ${p['選手名']}`
            : `[${teamNick}]${numPrefix}${p['選手名']}${eeSuffix}`;
        select.appendChild(opt);
    });

    if (APP_STATE.detailPlayerName && filtered.some(p => p['選手名'] === APP_STATE.detailPlayerName)) {
        select.value = APP_STATE.detailPlayerName;
    } else if (filtered.length > 0) {
        if (!APP_STATE.detailPlayerName || !findPlayerForDetail(APP_STATE.detailPlayerName)) {
            APP_STATE.detailPlayerName = filtered[0]['選手名'];
        }
        select.value = APP_STATE.detailPlayerName;
    }
}

function normalizeTpSearchStr(str) {
    return String(str || '')
        .replace(/[Ａ-Ｚａ-ｚ０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
        .replace(/\u3000/g, ' ')
        .trim()
        .toLowerCase();
}

function filterPlayersForSelector(players, query, teamFilterVal) {
    const list = Array.isArray(players) ? players : [];
    const byTeam = list.filter(p => !teamFilterVal || teamFilterVal === 'all' || getPlayerDisplayTeam(p) === teamFilterVal);
    const qFull = normalizeTpSearchStr(query);
    const qNoSpace = qFull.replace(/\s+/g, '');
    const qNum = qNoSpace.replace(/^#/, '');

    const matched = !qNoSpace ? byTeam : byTeam.filter(p => {
        const nameFull = normalizeTpSearchStr(p['選手名']);
        const nameNoSpace = nameFull.replace(/\s+/g, '');
        const enName = normalizeTpSearchStr(p['英語名']);
        const yomi = normalizeTpSearchStr(p['ふりがな'] || p['読み'] || '');
        const court = normalizeTpSearchStr(p['コートネーム']);
        const num = normalizeTpSearchStr(p['背番号']);
        const dispTeam = getPlayerDisplayTeam(p);
        const teamFull = normalizeTpSearchStr(dispTeam).replace(/\s+/g, '');
        const teamNick = normalizeTpSearchStr(getTeamNickname(dispTeam)).replace(/\s+/g, '');

        if (nameFull.includes(qFull) || nameNoSpace.includes(qNoSpace)) return true;
        if (enName && enName.includes(qFull)) return true;
        if (yomi && yomi.replace(/\s+/g, '').includes(qNoSpace)) return true;
        if (court && court.replace(/\s+/g, '').includes(qNoSpace)) return true;
        if (num && qNum && (num === qNum || num.includes(qNum))) return true;
        if (teamFull.includes(qNoSpace) || teamNick.includes(qNoSpace)) return true;
        return false;
    });

    return [...matched].sort((a, b) => {
        const aEe = isEarlyEntryPlayer(a) ? 1 : 0;
        const bEe = isEarlyEntryPlayer(b) ? 1 : 0;
        if (aEe !== bEe) return aEe - bEe;
        return (b['ポイント'] || 0) - (a['ポイント'] || 0);
    });
}

let _tpSearchActiveIdx = -1;

function renderTpPlayerSearchResults() {
    const input = document.getElementById('tp-player-search-input');
    const listbox = document.getElementById('tp-player-search-listbox');
    const teamSel = document.getElementById('detail-team-filter');
    if (!input || !listbox) return;

    const teamVal = teamSel ? teamSel.value : 'all';
    const hits = filterPlayersForSelector(getSelectableDivisionPlayers(), input.value, teamVal);
    _tpSearchActiveIdx = -1;

    if (hits.length === 0) {
        listbox.innerHTML = `<div class="tp-search-empty">該当する選手が見つかりません</div>`;
        listbox.hidden = false;
        input.setAttribute('aria-expanded', 'true');
        return;
    }

    const showTeamPill = teamVal === 'all';
    listbox.innerHTML = hits.map((p, idx) => {
        const isCur = p['選手名'] === APP_STATE.detailPlayerName;
        const dispTeam = getPlayerDisplayTeam(p);
        const teamNick = getTeamNickname(dispTeam);
        const safeNum = getSafePlayerNum(p);
        const numLabel = isFreeAgentPlayer(p)
            ? getPlayerStatus(p)
            : (safeNum ? `#${safeNum}` : (isEarlyEntryPlayer(p) ? 'EE' : '-'));
        const subMeta = [p['ポジション'] && p['ポジション'] !== '-' ? p['ポジション'] : '', p['英語名'] || ''].filter(Boolean).join(' · ');

        return `
            <button type="button" class="tp-search-opt${isCur ? ' is-current' : ''}" role="option" data-idx="${idx}" data-player-name="${escapeHtmlStr(p['選手名'])}" aria-selected="${isCur ? 'true' : 'false'}">
                <span class="tpso-num">${escapeHtmlStr(numLabel)}</span>
                <span class="tpso-main">
                    <span class="tpso-name">${escapeHtmlStr(p['選手名'])}${getEarlyEntryPillHtml(p, true)}</span>
                    ${subMeta ? `<span class="tpso-sub">${escapeHtmlStr(subMeta)}</span>` : ''}
                </span>
                <span class="tpso-right">
                    ${isCur ? `<span class="tpso-current">表示中</span>` : ''}
                    ${showTeamPill ? `<span class="tpso-team">${escapeHtmlStr(teamNick)}</span>` : ''}
                </span>
            </button>
        `;
    }).join('');

    listbox.hidden = false;
    input.setAttribute('aria-expanded', 'true');
}

function closeTpPlayerSearchDropdown() {
    const input = document.getElementById('tp-player-search-input');
    const listbox = document.getElementById('tp-player-search-listbox');
    if (listbox) listbox.hidden = true;
    if (input) input.setAttribute('aria-expanded', 'false');
    _tpSearchActiveIdx = -1;
}

function selectPlayerFromTpSearch(playerName) {
    if (!playerName) return;
    const input = document.getElementById('tp-player-search-input');
    const clearBtn = document.getElementById('tp-player-search-clear');
    const teamSel = document.getElementById('detail-team-filter');
    const pObj = findPlayerForDetail(playerName);

    if (teamSel && teamSel.value !== 'all' && pObj && getPlayerDisplayTeam(pObj) !== teamSel.value) {
        teamSel.value = 'all';
    }
    if (input) input.value = '';
    if (clearBtn) clearBtn.hidden = true;
    closeTpPlayerSearchDropdown();

    if (typeof window.setTeamPlayerHubMode === 'function') {
        window.setTeamPlayerHubMode('players');
    }
    APP_STATE.detailPlayerName = playerName;
    populateDetailPlayerSelect();
    const sel = document.getElementById('detail-player-select');
    if (sel) sel.value = playerName;
    renderTab2PlayerDetail();
    syncUrlQuery();
    if (typeof window.trackGaEvent === 'function') {
        window.trackGaEvent('player_view', {
            player_name: playerName,
            team_name: pObj ? getTeamNickname(pObj['チーム名']) : '',
            league_div: APP_STATE.league
        });
    }
}

function initTpPlayerIncrementalSearch() {
    const input = document.getElementById('tp-player-search-input');
    const clearBtn = document.getElementById('tp-player-search-clear');
    const listbox = document.getElementById('tp-player-search-listbox');
    const wrap = input ? input.closest('.tp-player-search-wrap') : null;
    if (!input || !listbox || !wrap) return;

    const updateClear = () => {
        if (clearBtn) clearBtn.hidden = !input.value;
    };

    input.addEventListener('focus', () => {
        renderTpPlayerSearchResults();
    });

    input.addEventListener('input', () => {
        updateClear();
        renderTpPlayerSearchResults();
    });

    input.addEventListener('keydown', (e) => {
        const opts = Array.from(listbox.querySelectorAll('.tp-search-opt'));
        if (e.key === 'ArrowDown') {
            if (listbox.hidden) renderTpPlayerSearchResults();
            const list = Array.from(listbox.querySelectorAll('.tp-search-opt'));
            if (!list.length) return;
            e.preventDefault();
            _tpSearchActiveIdx = (_tpSearchActiveIdx + 1) % list.length;
            list.forEach((el, i) => el.classList.toggle('is-active', i === _tpSearchActiveIdx));
            list[_tpSearchActiveIdx].scrollIntoView({ block: 'nearest' });
        } else if (e.key === 'ArrowUp') {
            if (listbox.hidden) return;
            if (!opts.length) return;
            e.preventDefault();
            _tpSearchActiveIdx = _tpSearchActiveIdx <= 0 ? opts.length - 1 : _tpSearchActiveIdx - 1;
            opts.forEach((el, i) => el.classList.toggle('is-active', i === _tpSearchActiveIdx));
            opts[_tpSearchActiveIdx].scrollIntoView({ block: 'nearest' });
        } else if (e.key === 'Enter') {
            if (listbox.hidden) return;
            const target = _tpSearchActiveIdx >= 0 ? opts[_tpSearchActiveIdx] : opts[0];
            if (target && target.dataset.playerName) {
                e.preventDefault();
                selectPlayerFromTpSearch(target.dataset.playerName);
            }
        } else if (e.key === 'Escape') {
            closeTpPlayerSearchDropdown();
            input.blur();
        }
    });

    listbox.addEventListener('click', (e) => {
        const opt = e.target.closest('.tp-search-opt');
        if (opt && opt.dataset.playerName) {
            selectPlayerFromTpSearch(opt.dataset.playerName);
        }
    });

    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            input.value = '';
            updateClear();
            input.focus();
            renderTpPlayerSearchResults();
        });
    }

    document.addEventListener('click', (e) => {
        if (!wrap.contains(e.target)) {
            closeTpPlayerSearchDropdown();
        }
    });
}

function renderPlayerCheckboxList() {
    const container = document.getElementById('player-checkbox-list');
    container.innerHTML = '';

    const sorted = [...APP_STATE.players].sort((a, b) => b['ポイント'] - a['ポイント']);
    sorted.forEach(player => {
        const dispTeam = getPlayerDisplayTeam(player);
        const matchTeam = APP_STATE.teamFilter === 'all' || dispTeam === APP_STATE.teamFilter;
        const matchCohort = APP_STATE.cohortFilter === 'all' || String(getPlayerCohortYear(player)) === APP_STATE.cohortFilter;
        const matchSchool = matchesSchoolFilter(player);
        const matchMin = player['出場時間_分'] >= APP_STATE.minMinutes;
        const matchSearch = !APP_STATE.searchQuery ||
            player['選手名'].toLowerCase().includes(APP_STATE.searchQuery) ||
            dispTeam.toLowerCase().includes(APP_STATE.searchQuery);

        const isChecked = APP_STATE.selectedPlayers.includes(player['選手名']);
        if (!matchTeam || !matchCohort || !matchSchool || (!matchMin && !isChecked) || !matchSearch) {
            return;
        }

        const label = document.createElement('label');
        if (isChecked) label.classList.add('checked-item');

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = player['選手名'];
        cb.checked = isChecked;

        cb.addEventListener('change', () => {
            if (cb.checked) {
                if (!APP_STATE.selectedPlayers.includes(cb.value)) {
                    APP_STATE.selectedPlayers.push(cb.value);
                }
            } else {
                APP_STATE.selectedPlayers = APP_STATE.selectedPlayers.filter(n => n !== cb.value);
            }
            renderPlayerCheckboxList();
            updateTab1();
        });

        const nameSpan = document.createElement('span');
        const shortTeam = getTeamNickname(getPlayerDisplayTeam(player));
        const statusBadgeHtml = getPlayerStatusBadgeHtml(player, true);
        if (statusBadgeHtml) {
            nameSpan.innerHTML = `${escapeHtmlStr(player['選手名'])} (${escapeHtmlStr(shortTeam)}) ${statusBadgeHtml}`;
        } else {
            nameSpan.textContent = `${player['選手名']} (${shortTeam})`;
        }

        const metaSpan = document.createElement('span');
        metaSpan.className = 'player-meta-pill';
        metaSpan.textContent = `${player['ポイント'].toFixed(1)}P`;

        label.appendChild(cb);
        label.appendChild(nameSpan);
        label.appendChild(metaSpan);
        container.appendChild(label);
    });

    const badge = document.getElementById('selected-count-badge');
    if (badge) badge.textContent = `${APP_STATE.selectedPlayers.length}名選択中`;
}

function applyPresetSelection(presetType) {
    const pool = APP_STATE.players.filter(p =>
        p['出場時間_分'] >= APP_STATE.minMinutes &&
        (APP_STATE.teamFilter === 'all' || getPlayerDisplayTeam(p) === APP_STATE.teamFilter) &&
        (APP_STATE.cohortFilter === 'all' || String(getPlayerCohortYear(p)) === APP_STATE.cohortFilter) &&
        matchesSchoolFilter(p)
    );

    let sorted = [];
    const efgKey = getRuleKey('eFG%');
    if (presetType === 'pts') {
        sorted = [...pool].sort((a, b) => b['ポイント'] - a['ポイント']);
    } else if (presetType === 'reb') {
        sorted = [...pool].sort((a, b) => b['トータルリバウンド数'] - a['トータルリバウンド数']);
    } else if (presetType === 'ast') {
        sorted = [...pool].sort((a, b) => b['アシスト数'] - a['アシスト数']);
    } else if (presetType === 'efg') {
        sorted = [...pool].filter(p => (p['通算']?.FGA || 0) >= 15).sort((a, b) => b[efgKey] - a[efgKey]);
    } else if (presetType === 'def') {
        sorted = [...pool].sort((a, b) => b['守備的圧力'] - a['守備的圧力']);
    } else if (presetType === 'heave') {
        sorted = [...APP_STATE.players].filter(p => (p['通算']?.['ヒーブ除外数'] || 0) > 0)
            .sort((a, b) => b['3P%_diff'] - a['3P%_diff']);
    }

    APP_STATE.selectedPlayers = sorted.slice(0, 5).map(p => p['選手名']);
    renderPlayerCheckboxList();
    updateTab1();
}

// -------------------------------------------------------------------------
// 4. ヘルパー関数 (ルール別キー取得・表示モード換算)
// -------------------------------------------------------------------------
function getRuleKey(baseKey) {
    if (APP_STATE.rule === 'nba') {
        if (baseKey === 'eFG%') return 'eFG%_NBA';
        if (baseKey === '3P%') return '3P%_NBA';
        if (baseKey === 'TS%') return 'TS%_NBA';
        if (baseKey === 'FG%') return 'FG%_NBA';
    }
    return baseKey;
}

function getTeamUniformColors(teamName) {
    const t = String(teamName || '');
    if (t.includes('トヨタ自動車') || t.includes('アンテロープス')) {
        return { main: '#171A1C', sub: '#E34648', text: '#E34648' };
    }
    if (t.includes('富士通') || t.includes('レッドウェーブ')) {
        return { main: '#F93832', sub: '#F93832', text: '#FFFFFF' };
    }
    if (t.includes('ENEOS') || t.includes('ＥＮＥＯＳ') || t.includes('サンフラワーズ')) {
        return { main: '#D1D13E', sub: '#326C58', text: '#326C58' };
    }
    if (t.includes('デンソー') || t.includes('アイリス')) {
        return { main: '#DE172C', sub: '#FFFFFF', text: '#FFFFFF' };
    }
    if (t.includes('シャンソン') || t.includes('Vマジック')) {
        return { main: '#FA6ABE', sub: '#FFFFFF', text: '#494CB4' };
    }
    if (t.includes('トヨタ紡織') || t.includes('サンシャインラビッツ')) {
        return { main: '#952A3C', sub: '#FCE068', text: '#FCE068', pipe: 'none' };
    }
    if (t.includes('日立ハイテク') || t.includes('クーガーズ')) {
        return { main: '#3A8972', sub: '#5A70C5', text: '#FFFFFF' };
    }
    if (t.includes('アイシン') || t.includes('ウィングス')) {
        return { main: '#25328F', sub: '#595F83', text: '#FFFFFF' };
    }
    if (t.includes('新潟') || t.includes('BBラビッツ') || t.includes('ＢＢラビッツ')) {
        return { main: '#FC8866', sub: '#3363D1', text: '#3363D1' };
    }
    if (t.includes('東京羽田') || t.includes('ヴィッキーズ')) {
        return { main: '#2C58C1', sub: '#252527', text: '#FFFFFF' };
    }
    if (t.includes('山梨') || t.includes('クィーンビーズ')) {
        return { main: '#D7CE42', sub: '#212123', text: '#212123' };
    }
    if (t.includes('アランマーレ')) {
        return { main: '#FB6359', sub: '#3C4989', text: '#FFFFFF' };
    }
    if (t.includes('三菱電機') || t.includes('コアラーズ')) {
        return { main: '#A01D14', sub: '#2E2A2B', text: '#B4935B' };
    }
    if (t.includes('広島') || t.includes('姫路') || t.includes('イーグレッツ')) {
        return { main: '#FA7058', sub: '#6DCCEE', text: '#FFFFFF' };
    }
    if (t.includes('SMBC') || t.includes('SOLUA')) {
        return { main: '#2E5543', sub: '#F5E5B7', text: '#FFFFFF' };
    }
    return { main: '#1E3A8A', sub: '#93C5FD', text: '#FFFFFF' };
}

function getPlayerDisplayTeam(player) {
    const cur = String(player?.['現所属'] || '').trim();
    return cur || String(player?.['チーム名'] || '');
}

function getPlayerStatus(player) {
    return String(player?.['在籍ステータス'] || '').trim();
}

function isFreeAgentPlayer(player) {
    return getPlayerStatus(player) === '自由契約';
}

function getPlayerStatusBadgeHtml(player, compact = false) {
    const status = getPlayerStatus(player);
    if (!status) return '';
    return `<span class="player-status-badge${compact ? ' is-compact' : ''}">${escapeHtmlStr(status)}</span>`;
}

function isEarlyEntryPlayer(player) {
    return Boolean(player && player.is_early_entry);
}

function getSafePlayerNum(player) {
    if (!player || isFreeAgentPlayer(player)) return '';
    const raw = player['背番号'];
    if (raw === null || raw === undefined) return '';
    const num = String(raw).trim();
    if (!num || num === '-' || num.toLowerCase() === 'null' || num.toLowerCase() === 'undefined') return '';
    return num;
}

function getEarlyEntryPillHtml(player, compact = false) {
    if (!isEarlyEntryPlayer(player)) return '';
    return `<span class="ee-pill${compact ? ' is-compact' : ''} notranslate" translate="no" title="2026-27 アーリーエントリー">EE</span>`;
}

function formatPlayerNumPrefix(player) {
    const num = getSafePlayerNum(player);
    return num ? `#${num} ` : '';
}

function getPlayerPhotoHtml(player, cssClass = 'table-avatar') {
    const isFA = isFreeAgentPlayer(player);
    const c = isFA
        ? { main: '#FFFFFF', sub: '#000000', text: '#000000' }
        : getTeamUniformColors(player['チーム名']);
    const num = isFA ? '' : getSafePlayerNum(player);
    const dispTeam = getPlayerDisplayTeam(player);
    const numTitlePart = num ? ` #${num}` : '';
    const eeTitlePart = isEarlyEntryPlayer(player) ? ' [EE]' : '';
    const titleText = isFA
        ? `${getPlayerStatus(player)} ${player['選手名']} (${dispTeam})`
        : `${dispTeam}${numTitlePart} ${player['選手名']}${eeTitlePart}`;
    const isTank = ['profile-photo', 'best5-avatar', 'hot-avatar', 'kpi-leader-avatar', 'leaders-hero-avatar'].includes(cssClass);

    let size = 28;
    if (cssClass === 'profile-photo') size = 80;
    else if (cssClass === 'best5-avatar') size = 66;
    else if (cssClass === 'hot-avatar') size = 48;
    else if (cssClass === 'kpi-leader-avatar' || cssClass === 'leaders-hero-avatar') size = 50;
    else if (cssClass === '' || cssClass === 'alumni-avatar') size = 22;
    else if (cssClass === 'birthday-avatar') size = 24;

    const isWhiteText = c.text.toUpperCase() === '#FFFFFF';
    const pipeColor = c.pipe || (isWhiteText ? '#000000' : '#FFFFFF');

    if (isTank) {
        const fs = num.length >= 2 ? 25 : 29;
        // サブ色が白(#FFFFFF)やメイン色と同色の場合は外周に薄い輪郭を付与して白背景でもくっきり見せる
        const outerRing = (c.sub.toUpperCase() === '#FFFFFF' || c.sub.toUpperCase() === c.main.toUpperCase())
            ? `<path d="M18 8 L24 8 C25 14 39 14 40 8 L46 8 L50 22 C44 24 44 30 50 32 L50 55 C50 57 48 58 46 58 L18 58 C16 58 14 57 14 55 L14 32 C20 30 20 24 14 22 Z" fill="none" stroke="rgba(15,23,42,0.22)" stroke-width="4.2" stroke-linejoin="round"/>`
            : '';
        const numSvg = num
            ? `<text x="32" y="44" text-anchor="middle" fill="${c.text}" stroke="${pipeColor}" stroke-width="2.6" stroke-linejoin="round" paint-order="stroke fill" font-family="Impact, 'Arial Black', sans-serif" font-weight="900" font-size="${fs}" letter-spacing="-0.5">${num}</text>`
            : '';
        return `<span class="uniform-badge uniform-tank ${cssClass}" title="${titleText}" style="width:${size}px;height:${size}px;">
            <svg viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                ${outerRing}
                <path d="M18 8 L24 8 C25 14 39 14 40 8 L46 8 L50 22 C44 24 44 30 50 32 L50 55 C50 57 48 58 46 58 L18 58 C16 58 14 57 14 55 L14 32 C20 30 20 24 14 22 Z"
                      fill="${c.main}" stroke="${c.sub}" stroke-width="3" stroke-linejoin="round"/>
                <line x1="17" y1="31" x2="17" y2="57" stroke="${c.sub}" stroke-width="2.2"/>
                <line x1="47" y1="31" x2="47" y2="57" stroke="${c.sub}" stroke-width="2.2"/>
                <path d="M23.5 8.5 C25 15 39 15 40.5 8.5" stroke="${c.sub}" stroke-width="3.2" fill="none" stroke-linecap="round"/>
                ${numSvg}
            </svg>
        </span>`;
    } else {
        const fs = num.length >= 2 ? 27 : 31;
        const outerCircle = (c.sub.toUpperCase() === '#FFFFFF' || c.sub.toUpperCase() === c.main.toUpperCase())
            ? `<circle cx="32" cy="32" r="31" fill="none" stroke="rgba(15,23,42,0.25)" stroke-width="1.5"/>`
            : '';
        const numSvg = num
            ? `<text x="32" y="44" text-anchor="middle" fill="${c.text}" stroke="${pipeColor}" stroke-width="3.0" stroke-linejoin="round" paint-order="stroke fill" font-family="Impact, 'Arial Black', sans-serif" font-weight="900" font-size="${fs}">${num}</text>`
            : '';
        return `<span class="uniform-badge uniform-circle ${cssClass}" title="${titleText}" style="width:${size}px;height:${size}px;">
            <svg viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                ${outerCircle}
                <circle cx="32" cy="32" r="29.5" fill="${c.main}" stroke="${c.sub}" stroke-width="4"/>
                <path d="M20 6.5 L32 17 L44 6.5" stroke="${c.sub}" stroke-width="4" fill="none" stroke-linejoin="round"/>
                <path d="M9 20 L9 44" stroke="${c.sub}" stroke-width="3" stroke-linecap="round" opacity="0.78"/>
                <path d="M55 20 L55 44" stroke="${c.sub}" stroke-width="3" stroke-linecap="round" opacity="0.78"/>
                ${numSvg}
            </svg>
        </span>`;
    }
}

let _teamShieldClipSeq = 0;

function getTeamBadgeCode(teamName) {
    const t = String(teamName || '');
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
    return t.slice(0, 2).toUpperCase();
}

function getTeamLogoHtml(objOrName, cssClass = 'team-logo-inline') {
    const teamName = typeof objOrName === 'string' ? objOrName : getPlayerDisplayTeam(objOrName);
    if (!teamName || teamName === '無所属') return '';
    const c = getTeamUniformColors(teamName);
    const code = getTeamBadgeCode(teamName);
    let size = 22;
    if (cssClass === 'team-logo-matchup') size = 48;
    else if (cssClass === 'team-logo-launcher') size = 34;
    else if (cssClass === 'team-logo-hero') size = 32;
    else if (cssClass === 'team-logo-profile') size = 24;

    const fs = code.length >= 3 ? 19 : 23;
    const clipId = `team-shield-clip-${++_teamShieldClipSeq}`;
    const needsBorder = c.sub.toUpperCase() === '#FFFFFF' || c.sub.toUpperCase() === c.main.toUpperCase();
    const strokeCol = needsBorder ? 'rgba(15,23,42,0.28)' : c.sub;
    const bandCol = c.sub.toUpperCase() === c.main.toUpperCase() ? 'rgba(255,255,255,0.22)' : c.sub;
    const textStroke = c.text.toUpperCase() === '#FFFFFF' ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.55)';

    return `<span class="uniform-badge team-shield-badge ${cssClass}" title="${teamName}" style="width:${size}px;height:${size}px;">
        <svg viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <defs>
                <clipPath id="${clipId}">
                    <path d="M10 9 L32 4 L54 9 L54 33 C54 47 43 55.5 32 60 C21 55.5 10 47 10 33 Z"/>
                </clipPath>
            </defs>
            <path d="M10 9 L32 4 L54 9 L54 33 C54 47 43 55.5 32 60 C21 55.5 10 47 10 33 Z" fill="${c.main}"/>
            <g clip-path="url(#${clipId})">
                <path d="M-4 48 L68 18 L68 30 L-4 60 Z" fill="${bandCol}" opacity="0.28"/>
                <path d="M10 13 L54 13" stroke="${bandCol}" stroke-width="3.5" opacity="0.85"/>
            </g>
            <path d="M10 9 L32 4 L54 9 L54 33 C54 47 43 55.5 32 60 C21 55.5 10 47 10 33 Z"
                  fill="none" stroke="${strokeCol}" stroke-width="3.5" stroke-linejoin="round"/>
            <text x="32" y="40" text-anchor="middle" fill="${c.text}" stroke="${textStroke}" stroke-width="2"
                  paint-order="stroke fill" font-family="Impact, 'Arial Black', sans-serif" font-weight="900" font-size="${fs}" letter-spacing="-0.3">${code}</text>
        </svg>
    </span>`;
}

if (typeof window !== 'undefined') {
    window.getTeamLogoHtml = getTeamLogoHtml;
    window.getPlayerPhotoHtml = getPlayerPhotoHtml;
}

function getPlayerAgeNumber(player) {
    const bdayStr = player && player['生年月日'];
    if (!bdayStr || bdayStr === '-' || !bdayStr.includes('/')) return null;
    const parts = bdayStr.split('/').map(Number);
    if (parts.length < 3 || !parts[0]) return null;
    const today = new Date();
    let age = today.getFullYear() - parts[0];
    const m = today.getMonth() + 1 - parts[1];
    if (m < 0 || (m === 0 && today.getDate() < parts[2])) {
        age--;
    }
    return age > 0 ? age : null;
}

function calcAgeFromBirthday(bdayStr) {
    const age = getPlayerAgeNumber({ '生年月日': bdayStr });
    return age !== null ? ` (${age}歳)` : '';
}

function getPlayerCohortYear(player) {
    const bdayStr = player['生年月日'];
    if (!bdayStr || bdayStr === '-' || !bdayStr.includes('/')) return null;
    const parts = bdayStr.split('/').map(Number);
    if (parts.length < 3 || !parts[0]) return null;
    const [y, m, d] = parts;
    // 4月2日〜翌年4月1日生まれを同一学年（年度世代）とする
    if (m < 4 || (m === 4 && d === 1)) {
        return y - 1;
    }
    return y;
}

function matchesSchoolFilter(player) {
    const sf = APP_STATE.schoolFilter;
    if (!sf || sf === 'all') return true;
    if (sf.startsWith('hs:')) {
        return normalizeSchoolKey(player['出身高校'], 'hs') === sf;
    }
    if (sf.startsWith('univ:')) {
        return normalizeSchoolKey(player['出身大学'], 'univ') === sf;
    }
    return true;
}

function getStatVal(player, key, modeOverride = null) {
    const actualKey = getRuleKey(key);
    // パーセンテージ・比率・独自総合指標はモードによらずそのまま返す
    const pctKeys = ['2P%', '3P%', '3P%_NBA', 'FT%', 'eFG%', 'eFG%_NBA', 'TS%', 'TS%_NBA', 'FG%', 'FG%_NBA', '堅実性', 'AST_TO', 'W_IMPACT'];
    if (pctKeys.includes(actualKey)) {
        return Number(player[actualKey] || 0);
    }

    const mode = modeOverride || APP_STATE.statMode;
    if (mode === 'total' && player['通算'] && player['通算'][actualKey] !== undefined) {
        return Number(player['通算'][actualKey] || 0);
    }
    if (mode === 'per40') {
        const totMin = player['通算']?.['出場時間_分'] || 0;
        if (actualKey === '出場時間_分') return Number(player['出場時間_分'] || 0);
        if (totMin > 0 && player['通算'] && player['通算'][actualKey] !== undefined) {
            return Number(((player['通算'][actualKey] / totMin) * 40.0).toFixed(2));
        }
    }
    return Number(player[actualKey] || 0);
}

// -------------------------------------------------------------------------
// 5. 全体描画 (遅延タブ描画 / Lazy Tab Rendering)
// 起動時・データ更新時は現在アクティブなタブのみ即時描画し、
// 非表示タブはユーザーが切り替えたタイミングで初回描画することで初期CPU/メモリ負荷を大幅削減
// -------------------------------------------------------------------------
const ALL_LAZY_TABS = [
    'tab-home',
    'tab-highlights',
    'tab-fanzone',
    'tab-player',
    'tab-club',
    'tab-compare',
    'tab-nba',
    'tab-pbp',
    'tab-links'
];
const _dirtyTabs = new Set(ALL_LAZY_TABS);

function renderTabIfDirty(tabId) {
    if (!tabId || !_dirtyTabs.has(tabId)) return;
    _dirtyTabs.delete(tabId);

    if (tabId === 'tab-home') {
        renderHomeMatchupsBanner();
        renderHomeBirthdayBanner();
        renderHomeMilestoneBanner();
        renderKpiSummaryBar();
        renderFanZoneBest5AndHot();
        renderClutchSection();
        renderLeagueHotlineSection();
    } else if (tabId === 'tab-highlights') {
        renderHighlightsPlayerRankingTable();
        renderTab3TeamTrends();
        renderClutchSection();
        renderLeagueHotlineSection();
        renderSixthManSection();
        renderPositionAndSizeSection();
    } else if (tabId === 'tab-fanzone') {
        renderFanZoneTab();
    } else if (tabId === 'tab-player') {
        renderTeamPhysicalBenchTable();
        renderTab2PlayerDetail();
    } else if (tabId === 'tab-club') {
        renderCareerClubRoster();
        renderHomeMilestoneBanner();
    } else if (tabId === 'tab-compare') {
        renderPlayerCheckboxList();
        updateTab1();
    } else if (tabId === 'tab-nba') {
        renderNbaTab();
    } else if (tabId === 'tab-pbp') {
        renderPbpTeamLauncher();
    } else if (tabId === 'tab-links') {
        injectOfficialLinksTeamLogos();
    }
}

function renderAll() {
    ALL_LAZY_TABS.forEach(t => _dirtyTabs.add(t));
    const currentTab = APP_STATE.activeTab || 'tab-home';
    renderTabIfDirty(currentTab);
    updateBreadcrumb();
    scheduleTableScrollHintsUpdate();
}

function openWimpactDetailModal() {
    const modal = document.getElementById('wimpact-modal');
    if (!modal) return;
    const glossaryModal = document.getElementById('glossary-modal');
    if (glossaryModal && glossaryModal.classList.contains('open')) {
        glossaryModal.classList.remove('open');
        glossaryModal.setAttribute('aria-hidden', 'true');
    }
    const adminMsgModal = document.getElementById('admin-msg-modal');
    if (adminMsgModal && adminMsgModal.classList.contains('open')) {
        adminMsgModal.classList.remove('open');
        adminMsgModal.setAttribute('aria-hidden', 'true');
    }
    const noticeModal = document.getElementById('notice-modal');
    if (noticeModal && noticeModal.classList.contains('open')) {
        noticeModal.classList.remove('open');
        noticeModal.setAttribute('aria-hidden', 'true');
    }
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    closeMobileNavAccordion();
    setTimeout(() => scheduleTableScrollHintsUpdate(), 60);
}

function renderKpiSummaryBar() {
    const bar = document.getElementById('kpi-summary-bar');
    if (!bar) return;
    if (syncHomeLeadersPendingState()) return;
    const activePlayers = APP_STATE.players.filter(p => p['出場試合数'] > 0);
    const isNba = APP_STATE.rule === 'nba';

    const teamGamesMap = {};
    (APP_STATE.teams || []).forEach(t => {
        teamGamesMap[t['チーム名']] = Number(t['試合数'] || 0);
    });
    const getTeamGames = (p) => Math.max(teamGamesMap[p['チーム名']] || p['出場試合数'] || 1, 1);

    const get3pmAvg = (p) => {
        const madeKey = isNba ? '3P_NBA_成功' : '3P_成功';
        return (p['通算']?.[madeKey] || 0) / Math.max(p['出場試合数'], 1);
    };

    // Wリーグ公式リーダーズ エントリー最低条件準拠
    // 平均5部門: チーム試合数 × (得点 10.0 / リバウンド 5.0 / アシスト 2.0 / スティール 1.5 / ブロック 0.5) 以上
    const getAvgRankedList = (statKey, perTeamGameRate) => {
        const qualified = activePlayers.filter(p => {
            const tot = Number(p['通算']?.[statKey] || 0);
            const minTot = Math.ceil(getTeamGames(p) * perTeamGameRate);
            return tot >= minTot;
        });
        const pool = qualified.length > 0 ? qualified : activePlayers;
        return [...pool].sort((a, b) => {
            const avgDiff = Number(b[statKey] || 0) - Number(a[statKey] || 0);
            if (avgDiff !== 0) return avgDiff;
            return Number(b['通算']?.[statKey] || 0) - Number(a['通算']?.[statKey] || 0);
        });
    };

    const scorerSorted = getAvgRankedList('ポイント', 10.0);
    const rebSorted = getAvgRankedList('トータルリバウンド数', 5.0);
    const astSorted = getAvgRankedList('アシスト数', 2.0);
    const stlSorted = getAvgRankedList('スティール数', 1.5);
    const blkSorted = getAvgRankedList('ブロック数', 0.5);
    const p3mSorted = [...activePlayers].sort((a, b) => {
        const bAvg = get3pmAvg(b);
        const aAvg = get3pmAvg(a);
        if (bAvg !== aAvg) return bAvg - aAvg;
        const madeKey = isNba ? '3P_NBA_成功' : '3P_成功';
        return (b['通算']?.[madeKey] || 0) - (a['通算']?.[madeKey] || 0);
    });

    // Wリーグ公式規定準拠（28試合で FG 112本 / 3P 28本 / FT 42本 → チーム試合数× 4.0 / 1.0 / 1.5 本以上成功）
    const getPctRankedList = (pctKey, madeKey, attKey, perTeamGameRate) => {
        const qualified = activePlayers.filter(p => {
            const made = Number(p['通算']?.[madeKey] || 0);
            const att = Number(p['通算']?.[attKey] || 0);
            const minMade = Math.ceil(getTeamGames(p) * perTeamGameRate);
            return att > 0 && made >= minMade;
        });
        const pool = qualified.length > 0
            ? qualified
            : activePlayers.filter(p => Number(p['通算']?.[attKey] || 0) > 0);
        return [...pool].sort((a, b) => {
            const pctDiff = Number(b[pctKey] || 0) - Number(a[pctKey] || 0);
            if (pctDiff !== 0) return pctDiff;
            return Number(b['通算']?.[madeKey] || 0) - Number(a['通算']?.[madeKey] || 0);
        });
    };

    const fgPctKey = isNba ? 'FG%_NBA' : 'FG%';
    const fgMadeKey = isNba ? 'FGM_NBA' : 'FGM';
    const fgAttKey = isNba ? 'FGA_NBA' : 'FGA';
    const p3PctKey = isNba ? '3P%_NBA' : '3P%';
    const p3MadeKey = isNba ? '3P_NBA_成功' : '3P_成功';
    const p3AttKey = isNba ? '3P_NBA_試投' : '3P_試投';

    const fgPctSorted = getPctRankedList(fgPctKey, fgMadeKey, fgAttKey, 4.0);
    const p3PctSorted = getPctRankedList(p3PctKey, p3MadeKey, p3AttKey, 1.0);
    const ftPctSorted = getPctRankedList('FT%', 'FT_成功', 'FT_試投', 1.5);
    const wImpactQual = activePlayers.filter(p => p['W_IMPACT_対象'] && p['W_IMPACT'] !== null && p['W_IMPACT'] !== undefined);
    const wImpactPool = wImpactQual.length > 0
        ? wImpactQual
        : activePlayers.filter(p => p['W_IMPACT'] !== null && p['W_IMPACT'] !== undefined);
    const wImpactSorted = [...wImpactPool].sort((a, b) => {
        const diff = Number(b['W_IMPACT'] ?? -999) - Number(a['W_IMPACT'] ?? -999);
        if (diff !== 0) return diff;
        return Number(b['ポイント'] || 0) - Number(a['ポイント'] || 0);
    });
    const isU25Player = (p) => {
        const age = getPlayerAgeNumber(p);
        return age !== null && age <= 25;
    };
    const wImpactU25Qual = wImpactQual.filter(isU25Player);
    const wImpactU25Pool = wImpactU25Qual.length > 0 ? wImpactU25Qual : wImpactPool.filter(isU25Player);
    const wImpactU25Sorted = [...wImpactU25Pool].sort((a, b) => {
        const diff = Number(b['W_IMPACT'] ?? -999) - Number(a['W_IMPACT'] ?? -999);
        if (diff !== 0) return diff;
        return Number(b['ポイント'] || 0) - Number(a['ポイント'] || 0);
    });

    const rookieWImpactSorted = activePlayers
        .filter(p => p['ルーキー'] && p['W_IMPACT_対象'] && p['W_IMPACT'] !== null && p['W_IMPACT'] !== undefined && !Number.isNaN(Number(p['W_IMPACT'])))
        .sort((a, b) => {
            const diff = Number(b['W_IMPACT']) - Number(a['W_IMPACT']);
            if (diff !== 0) return diff;
            return Number(b['ポイント'] || 0) - Number(a['ポイント'] || 0);
        });

    const maxTeamGames = Math.max(
        ...(APP_STATE.teams || []).map(t => Number(t['試合数'] || 0)),
        ...activePlayers.map(p => Number(p['出場試合数'] || 0)),
        1
    );
    const sixthManMinGames = Math.ceil(maxTeamGames * 0.5);
    const sixthManBenchMap = {};
    const sixthManSorted = [];
    APP_STATE.players.forEach(p => {
        const bs = getBenchStatsForPlayer(p);
        if (bs && bs.isSixthManQualified) {
            sixthManBenchMap[p['選手名']] = bs;
            sixthManSorted.push(p);
        }
    });
    sixthManSorted.sort((a, b) => {
        const ba = sixthManBenchMap[a['選手名']];
        const bb = sixthManBenchMap[b['選手名']];
        if (bb.avgWImpact !== ba.avgWImpact) return bb.avgWImpact - ba.avgWImpact;
        if (bb.totPts !== ba.totPts) return bb.totPts - ba.totPts;
        return bb.avgPts - ba.avgPts;
    });

    const crownSvg = `<svg class="kpi-crown-icon" viewBox="0 0 24 24" width="16" height="16" fill="#f59e0b" stroke="#b45309" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4L3 18z"/><line x1="4" y1="21" x2="20" y2="21" stroke="#b45309" stroke-width="2" stroke-linecap="round"/></svg>`;
    const originalBadgeMarkup = `<span class="leader-original-wrap" aria-label="ここだけのオリジナルRanking"><span class="leader-original-badge"><span class="orig-sub">ここだけの</span><span class="orig-main">オリジナル</span><span class="orig-main">Ranking</span></span></span>`;
    const originalMetricBadgeMarkup = `<span class="leader-original-wrap is-metric-badge" aria-label="ここだけのオリジナル指標"><span class="leader-original-badge"><span class="orig-sub">ここだけの</span><span class="orig-main">オリジナル</span><span class="orig-main">指標</span></span></span>`;
    const fmtSigned2 = (v) => Number(v || 0).toFixed(1);

    const featuredCategories = [
        {
            title: '👑 WIA+ TOP5',
            sub: 'BPM×PBP総合貢献度（規定到達）',
            tagline: '👑 リーグ最強の総合貢献度',
            taglineCls: '',
            accent: '#9E7E45',
            isMetricOriginal: true,
            cardTheme: 'warm',
            footerHtml: `<div class="home-top5-footer"><button type="button" class="home-top5-more-btn is-warm-more" data-open-wimpact="true">📘 WIA+ の詳細・計算方法はこちら</button></div>`,
            list: wImpactSorted.slice(0, 5),
            fmt: (p) => {
                const wi = Number(p['W_IMPACT'] || 0);
                return {
                    val: wi.toFixed(1),
                    unit: 'WIA+',
                    primary: wi.toFixed(1),
                    secondary: '',
                    heroSub: ''
                };
            }
        },
        {
            title: '🌟 WIA+ U-25 TOP5',
            sub: '満25歳以下・BPM×PBP総合貢献度',
            tagline: '🌟 25歳以下の次世代エース',
            taglineCls: ' is-wimpact',
            accent: '#9E7E45',
            isMetricOriginal: true,
            showAge: true,
            cardTheme: 'blue',
            footerHtml: ``,
            list: wImpactU25Sorted.slice(0, 5),
            fmt: (p) => {
                const wi = Number(p['W_IMPACT'] || 0);
                return {
                    val: wi.toFixed(1),
                    unit: 'WIA+',
                    primary: wi.toFixed(1),
                    secondary: '',
                    heroSub: ''
                };
            }
        },
        {
            title: '🌱 ルーキー WIA+ TOP5',
            sub: '26-27 新人選手（規定出場時間到達）',
            tagline: '🌱 新人選手の注目株',
            taglineCls: ' is-rookie',
            accent: '#2E5E4E',
            isMetricOriginal: true,
            isRookie: true,
            showAge: true,
            cardTheme: 'emerald',
            footerHtml: ``,
            list: rookieWImpactSorted.slice(0, 5),
            fmt: (p) => {
                const wi = Number(p['W_IMPACT'] || 0);
                const wiStr = wi.toFixed(1);
                return {
                    val: wiStr,
                    unit: 'WIA+',
                    primary: wiStr,
                    secondary: '',
                    heroSub: '',
                    muted: false
                };
            }
        }
    ];

    const standardCategories = [
        {
            title: '⚡ 6thプレイヤー ランキング TOP5',
            sub: `ベンチWIA+（ベンチ率50%超・チーム試合数50%以上/${sixthManMinGames}試合〜）`,
            accent: '#9E7E45',
            isOriginal: true,
            cardTheme: 'warm',
            footerHtml: `<div class="home-top5-footer"><button type="button" class="home-top5-more-btn is-amber-more" data-jump-tab="tab-highlights" data-jump-section="stats-sixth-man-section">6位以降のランキングはこちら →</button></div>`,
            list: sixthManSorted.slice(0, 5),
            metaSuffix: (p) => {
                const bs = sixthManBenchMap[p['選手名']];
                return bs ? `ベンチ${bs.benchGames}試合` : `${p['出場試合数']}試合`;
            },
            fmt: (p) => {
                const bs = sixthManBenchMap[p['選手名']] || { avgPts: 0, totPts: 0, benchGames: 0, avgWImpact: 0 };
                const wiStr = fmtSigned2(bs.avgWImpact);
                return {
                    val: wiStr,
                    unit: 'WIA+',
                    primary: wiStr,
                    secondary: '',
                    heroSub: ''
                };
            }
        },
        {
            title: '🔥 得点 TOP5',
            sub: '1試合平均 (PPG)',
            accent: '#D63649',
            list: scorerSorted.slice(0, 5),
            fmt: (p) => ({
                val: Number(p['ポイント'] || 0).toFixed(1),
                unit: 'PPG',
                primary: `${Number(p['ポイント'] || 0).toFixed(1)}<small class="top5-unit">PPG</small>`,
                secondary: `計 ${p['通算']?.['ポイント'] || 0}点`,
                heroSub: `通算 ${p['通算']?.['ポイント'] || 0}点 / WIA+ ${fmtSigned2(p['W_IMPACT'])}`
            })
        },
        {
            title: '💪 リバウンド TOP5',
            sub: '1試合平均 (RPG)',
            accent: '#2E5E4E',
            list: rebSorted.slice(0, 5),
            fmt: (p) => ({
                val: Number(p['トータルリバウンド数'] || 0).toFixed(1),
                unit: 'RPG',
                primary: `${Number(p['トータルリバウンド数'] || 0).toFixed(1)}<small class="top5-unit">RPG</small>`,
                secondary: `計 ${p['通算']?.['トータルリバウンド数'] || 0}本`,
                heroSub: `通算 ${p['通算']?.['トータルリバウンド数'] || 0}本 / WIA+ ${fmtSigned2(p['W_IMPACT'])}`
            })
        },
        {
            title: '🪄 アシスト TOP5',
            sub: '1試合平均 (APG)',
            accent: '#1B2742',
            list: astSorted.slice(0, 5),
            fmt: (p) => ({
                val: Number(p['アシスト数'] || 0).toFixed(1),
                unit: 'APG',
                primary: `${Number(p['アシスト数'] || 0).toFixed(1)}<small class="top5-unit">APG</small>`,
                secondary: `計 ${p['通算']?.['アシスト数'] || 0}本`,
                heroSub: `通算 ${p['通算']?.['アシスト数'] || 0}本 / WIA+ ${fmtSigned2(p['W_IMPACT'])}`
            })
        },
        {
            title: '⚡ スティール TOP5',
            sub: '1試合平均 (SPG)',
            accent: '#9E7E45',
            list: stlSorted.slice(0, 5),
            fmt: (p) => ({
                val: Number(p['スティール数'] || 0).toFixed(1),
                unit: 'SPG',
                primary: `${Number(p['スティール数'] || 0).toFixed(1)}<small class="top5-unit">SPG</small>`,
                secondary: `計 ${p['通算']?.['スティール数'] || 0}本`,
                heroSub: `通算 ${p['通算']?.['スティール数'] || 0}本 / WIA+ ${fmtSigned2(p['W_IMPACT'])}`
            })
        },
        {
            title: '🛡️ ブロック TOP5',
            sub: '1試合平均 (BPG)',
            accent: '#4F6D8A',
            list: blkSorted.slice(0, 5),
            fmt: (p) => ({
                val: Number(p['ブロック数'] || 0).toFixed(1),
                unit: 'BPG',
                primary: `${Number(p['ブロック数'] || 0).toFixed(1)}<small class="top5-unit">BPG</small>`,
                secondary: `計 ${p['通算']?.['ブロック数'] || 0}本`,
                heroSub: `通算 ${p['通算']?.['ブロック数'] || 0}本 / WIA+ ${fmtSigned2(p['W_IMPACT'])}`
            })
        },
        {
            title: '🎯 FG成功率 TOP5',
            sub: 'Wリーグ規定基準',
            accent: '#3B7A75',
            list: fgPctSorted.slice(0, 5),
            fmt: (p) => ({
                val: `${Number(p[fgPctKey] || 0).toFixed(1)}%`,
                unit: 'FG%',
                primary: `${Number(p[fgPctKey] || 0).toFixed(1)}%`,
                secondary: `${p['通算']?.[fgMadeKey] || 0}/${p['通算']?.[fgAttKey] || 0}`,
                heroSub: `成功/試投 ${p['通算']?.[fgMadeKey] || 0}/${p['通算']?.[fgAttKey] || 0}`
            })
        },
        {
            title: '🏹 3P成功率 TOP5',
            sub: 'Wリーグ規定基準',
            accent: '#7A4461',
            list: p3PctSorted.slice(0, 5),
            fmt: (p) => ({
                val: `${Number(p[p3PctKey] || 0).toFixed(1)}%`,
                unit: '3P%',
                primary: `${Number(p[p3PctKey] || 0).toFixed(1)}%`,
                secondary: `${p['通算']?.[p3MadeKey] || 0}/${p['通算']?.[p3AttKey] || 0}`,
                heroSub: `成功/試投 ${p['通算']?.[p3MadeKey] || 0}/${p['通算']?.[p3AttKey] || 0}`
            })
        },
        {
            title: '🧊 FT成功率 TOP5',
            sub: 'Wリーグ規定基準',
            accent: '#4F6D8A',
            list: ftPctSorted.slice(0, 5),
            fmt: (p) => ({
                val: `${Number(p['FT%'] || 0).toFixed(1)}%`,
                unit: 'FT%',
                primary: `${Number(p['FT%'] || 0).toFixed(1)}%`,
                secondary: `${p['通算']?.['FT_成功'] || 0}/${p['通算']?.['FT_試投'] || 0}`,
                heroSub: `成功/試投 ${p['通算']?.['FT_成功'] || 0}/${p['通算']?.['FT_試投'] || 0}`
            })
        }
    ];

    const renderLeaderTop5Card = (cat, isFeatured) => {
        const hasRibbon = Boolean(cat.isMetricOriginal || cat.isOriginal);
        const extraCardCls = (cat.cardTheme === 'warm'
            ? ' is-original'
            : (cat.cardTheme === 'blue'
                ? ' is-metric-original'
                : (cat.cardTheme === 'emerald' ? ' is-emerald-original' : '')))
            + (hasRibbon ? ' has-orig-ribbon' : '')
            + (isFeatured ? ' is-featured-top5' : '');

        const ribbonHtml = cat.isMetricOriginal
            ? originalMetricBadgeMarkup
            : (cat.isOriginal ? originalBadgeMarkup : '');
        const taglineHtml = cat.tagline
            ? `<div class="leader-top5-tagline leader-mvp-badge${cat.taglineCls || ''}">${cat.tagline}</div>`
            : '';

        let listHtml = cat.isRookie
            ? `<div class="home-top5-empty">現在、規定出場時間に達した選手はまだいません</div>`
            : `<div class="home-top5-empty">データがありません</div>`;
        if (cat.list.length > 0) {
            const hero = cat.list[0];
            const heroVal = cat.fmt(hero);
            const heroAge = cat.showAge ? getPlayerAgeNumber(hero) : null;
            const heroAgeTxt = heroAge !== null ? ` (${heroAge}歳)` : '';
            const heroGamesTxt = cat.metaSuffix ? cat.metaSuffix(hero) : `${hero['出場試合数']}試合`;
            const heroValColor = heroVal.muted ? '#64748b' : cat.accent;
            const heroHtml = `
                <div class="leaders-hero-row" data-jump="${escapeHtmlStr(hero['選手名'])}">
                    <div class="leaders-hero-left">
                        <span class="top5-rank-badge rank-1 leaders-hero-rank">1</span>
                        ${getPlayerPhotoHtml(hero, 'leaders-hero-avatar')}
                        <div class="leaders-hero-info">
                            <div class="leaders-hero-identity">
                                <span class="leaders-hero-num" style="color:${cat.accent};">#${escapeHtmlStr(hero['背番号'])}</span>
                                <span class="leaders-hero-name">${escapeHtmlStr(hero['選手名'])}</span>
                            </div>
                            <div class="leaders-hero-team">
                                ${getTeamLogoHtml(hero, 'team-logo-inline')}${escapeHtmlStr(getTeamNickname(hero['チーム名']))}・${heroGamesTxt}${heroAgeTxt}
                            </div>
                        </div>
                    </div>
                    <div class="leaders-hero-stat">
                        <div class="leaders-hero-val" style="color:${heroValColor};">${crownSvg}<span>${heroVal.val}</span><small>${heroVal.unit}</small></div>
                        ${heroVal.heroSub ? `<div class="leaders-hero-sub">${heroVal.heroSub}</div>` : ''}
                    </div>
                </div>
            `;

            const restHtml = cat.list.slice(1).map((p, i) => {
                const rank = i + 2;
                const rankCls = rank <= 3 ? `rank-${rank}` : 'rank-other';
                const val = cat.fmt(p);
                const gamesTxt = cat.metaSuffix ? cat.metaSuffix(p) : `${p['出場試合数']}試合`;
                const age = cat.showAge ? getPlayerAgeNumber(p) : null;
                const ageTxt = (cat.showAge && age !== null) ? ` (${age}歳)` : '';
                const isQual = !cat.isRookie || Boolean(p['W_IMPACT_対象']);
                const valColor = val.muted ? '#64748b' : cat.accent;
                return `
                    <div class="home-top5-row" data-jump="${escapeHtmlStr(p['選手名'])}"${isQual ? '' : ' title="規定出場時間未満のため参考順位"'}>
                        <span class="top5-rank-badge ${rankCls}">${rank}</span>
                        ${getPlayerPhotoHtml(p, 'table-avatar')}
                        <div class="home-top5-meta">
                            <div class="home-top5-name"><span class="top5-mini-num">#${escapeHtmlStr(p['背番号'])}</span> ${escapeHtmlStr(p['選手名'])}</div>
                            <div class="home-top5-team">${escapeHtmlStr(getTeamNickname(p['チーム名']))}・${gamesTxt}${ageTxt}</div>
                        </div>
                        <div class="home-top5-val">
                            <div class="home-top5-primary" style="color:${valColor};">${val.primary}</div>
                            ${val.secondary ? `<div class="home-top5-secondary">${val.secondary}</div>` : ''}
                        </div>
                    </div>
                `;
            }).join('');

            const missingSlotsHtml = (cat.isRookie && cat.list.length < 5)
                ? `<div class="leaders-empty-slots-note">${cat.list.length + 1}位以降：現在、規定出場時間に達した選手はまだいません</div>`
                : '';

            listHtml = `${heroHtml}<div class="leaders-rest-list">${restHtml}${missingSlotsHtml}</div>`;
        }

        return `
            <div class="leaders-top5-card${extraCardCls}" style="--cat-accent:${cat.accent};">
                ${ribbonHtml}
                <div class="home-top5-header">
                    <h3 class="home-top5-title">${cat.title}</h3>
                    <span class="home-top5-sub">${cat.sub}</span>
                    ${taglineHtml}
                </div>
                <div class="home-top5-list">
                    ${listHtml}
                </div>
                ${cat.footerHtml || ''}
            </div>
        `;
    };

    const allCategories = [
        ...featuredCategories.map(c => ({ ...c, _featured: true })),
        ...standardCategories.map(c => ({ ...c, _featured: false }))
    ];

    bar.innerHTML = `
        <div class="leaders-top5-grid leaders-top5-all">
            ${allCategories.map(c => renderLeaderTop5Card(c, c._featured)).join('')}
        </div>
    `;

    bar.querySelectorAll('[data-open-wimpact]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            openWimpactDetailModal();
        });
    });

    bar.querySelectorAll('[data-jump-tab]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const targetTab = btn.dataset.jumpTab;
            const targetSec = btn.dataset.jumpSection;
            if (!targetTab) return;
            switchTab(targetTab);
            if (targetSec) {
                setTimeout(() => {
                    const secEl = document.getElementById(targetSec);
                    if (secEl) secEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 100);
            }
        });
    });

    bar.querySelectorAll('[data-jump]').forEach(el => {
        el.addEventListener('click', () => jumpToPlayerDetail(el.dataset.jump));
    });
}

// -------------------------------------------------------------------------
// 6. TAB 1: 選手比較・リーグ俯瞰
// -------------------------------------------------------------------------
function updateTab1() {
    renderComparisonTable();
    renderComparisonCharts();
    renderScatterPlot();
    renderLeagueRankingTable();
    renderClutchSection();
    renderLeagueHotlineSection();
    renderSixthManSection();
    renderPositionAndSizeSection();
}

function renderComparisonTable() {
    const tbody = document.querySelector('#stats-table tbody');
    tbody.innerHTML = '';

    const selectedData = APP_STATE.players
        .filter(p => APP_STATE.selectedPlayers.includes(p['選手名']))
        .sort((a, b) => getStatVal(b, 'ポイント') - getStatVal(a, 'ポイント'));

    if (selectedData.length === 0) {
        tbody.innerHTML = `<tr><td colspan="20" style="text-align:center; padding:24px; color:#64748b;">比較する選手が選択されていません。上のリストまたはプリセットボタンから選択してください。</td></tr>`;
        return;
    }

    const digits = APP_STATE.statMode === 'total' ? 0 : 1;

    selectedData.forEach((player, i) => {
        const color = PALETTE[i % PALETTE.length];
        const tr = document.createElement('tr');
        tr.style.borderLeft = `5px solid ${color}`;

        const p3Val = getStatVal(player, '3P%');
        const efgVal = getStatVal(player, 'eFG%');
        const tsVal = getStatVal(player, 'TS%');
        const heaveCount = player['通算']?.['ヒーブ除外数'] || 0;
        const heaveBadge = (APP_STATE.rule === 'nba' && heaveCount > 0)
            ? ` <span class="heave-tag" title="ヒーブ除外 ${heaveCount}本 (+${player['eFG%_diff'].toFixed(1)}%)">⚡+${player['eFG%_diff'].toFixed(1)}</span>`
            : '';

        tr.innerHTML = `
            <td>
                <div class="table-player-cell">
                    ${getPlayerPhotoHtml(player, 'table-avatar')}
                    <div>
                        <a class="player-link" data-player="${player['選手名']}">${player['選手名']}</a>${getPlayerStatusBadgeHtml(player, true)}
                        <span class="team-sub">${getTeamLogoHtml(player, 'team-logo-inline')}${formatPlayerNumPrefix(player)}${getTeamNickname(getPlayerDisplayTeam(player))}</span>
                    </div>
                </div>
            </td>
            <td style="text-align:center;">${player['出場試合数']}(${player['先発試合数']})</td>
            <td>${getStatVal(player, '出場時間_分').toFixed(1)}</td>
            <td style="font-weight:800;">${getStatVal(player, 'ポイント').toFixed(digits)}</td>
            <td>${player['2P%'].toFixed(1)}%</td>
            <td>${p3Val.toFixed(1)}%</td>
            <td>${player['FT%'].toFixed(1)}%</td>
            <td class="highlight-col">${efgVal.toFixed(1)}%${heaveBadge}</td>
            <td>${tsVal.toFixed(1)}%</td>
            <td>${getStatVal(player, 'オフェンスリバウンド数').toFixed(digits)}</td>
            <td>${getStatVal(player, 'ディフェンスリバウンド数').toFixed(digits)}</td>
            <td style="font-weight:700;">${getStatVal(player, 'トータルリバウンド数').toFixed(digits)}</td>
            <td style="font-weight:700;">${getStatVal(player, 'アシスト数').toFixed(digits)}</td>
            <td>${getStatVal(player, 'スティール数').toFixed(digits)}</td>
            <td>${getStatVal(player, 'ブロック数').toFixed(digits)}</td>
            <td>${getStatVal(player, 'ターンオーバー数').toFixed(digits)}</td>
            <td>${getStatVal(player, '攻撃権創出').toFixed(digits)}</td>
            <td>${getStatVal(player, '守備的圧力').toFixed(digits)}</td>
            <td>${player['堅実性'].toFixed(2)}</td>
            <td style="font-weight:700;">${(() => { const w = Number(player['W_IMPACT']); return Number.isFinite(w) ? w.toFixed(1) : '-'; })()}</td>
        `;

        tr.querySelector('.player-link').addEventListener('click', () => {
            jumpToPlayerDetail(player['選手名']);
        });
        tbody.appendChild(tr);
    });
}

function renderComparisonCharts() {
    const selectedData = APP_STATE.players
        .filter(p => APP_STATE.selectedPlayers.includes(p['選手名']))
        .sort((a, b) => getStatVal(b, 'ポイント') - getStatVal(a, 'ポイント'));

    if (selectedData.length === 0) {
        Plotly.purge('radar-chart');
        Plotly.purge('bar-chart');
        return;
    }

    // 正規化基準プールの決定（出場0分や1試投のみの150%外れ値を防ぐため、デフォルトはフィルタ内選手）
    let refPool = APP_STATE.players.filter(p => p['出場時間_分'] >= APP_STATE.minMinutes);
    if (APP_STATE.radarNorm === 'league_max' || refPool.length === 0) {
        refPool = APP_STATE.players.filter(p => p['出場試合数'] > 0);
    }

    const wiaVals = refPool.map(d => Number(d['W_IMPACT'] || 0));
    const minWia = wiaVals.length ? Math.min(...wiaVals) : -4;
    const maxWia = wiaVals.length ? Math.max(...wiaVals) : 6;
    const wiaSpan = Math.max(maxWia - minWia, 0.5);
    const normWia = (v) => Math.min(100, Math.max(0, ((v - minWia) / wiaSpan) * 100));

    const maxValues = {
        pts: Math.max(...refPool.map(d => getStatVal(d, 'ポイント')), 1),
        efg: Math.max(...refPool.filter(d => (d['通算']?.FGA || 0) >= 5).map(d => getStatVal(d, 'eFG%')), 60),
        rel: Math.max(...refPool.map(d => d['堅実性'] || 1), 1),
        extra: Math.max(...refPool.map(d => getStatVal(d, '攻撃権創出')), 1),
        def: Math.max(...refPool.map(d => getStatVal(d, '守備的圧力')), 1)
    };

    const radarLabels = [
        'スコアリング (PTS)',
        'シュート効率 (eFG%)',
        '堅実性 (貢献/TO)',
        '攻撃権創出 (OR+STL)',
        '守備的圧力 (DR+2×Stocks)',
        '総合貢献度 (WIA+)'
    ];

    const radarTraces = selectedData.map((player, i) => {
        const pts = getStatVal(player, 'ポイント');
        const efg = getStatVal(player, 'eFG%');
        const rel = player['堅実性'];
        const extra = getStatVal(player, '攻撃権創出');
        const def = getStatVal(player, '守備的圧力');
        const wia = getStatVal(player, 'W_IMPACT');

        const rVals = [
            Math.min((pts / maxValues.pts) * 100, 100),
            Math.min((efg / maxValues.efg) * 100, 100),
            Math.min((rel / maxValues.rel) * 100, 100),
            Math.min((extra / maxValues.extra) * 100, 100),
            Math.min((def / maxValues.def) * 100, 100),
            normWia(wia)
        ];

        return {
            type: 'scatterpolar',
            r: [...rVals, rVals[0]],
            theta: [...radarLabels, radarLabels[0]],
            fill: 'toself',
            name: player['選手名'],
            line: { color: PALETTE[i % PALETTE.length], width: 2 },
            customdata: [pts, efg, rel, extra, def, wia, pts],
            hovertemplate: '<b>%{fullData.name}</b><br>%{theta}<br>実数値: %{customdata:.2f} (スコア: %{r:.1f})<extra></extra>'
        };
    });

    const ruleBadgeText = APP_STATE.rule === 'nba' ? 'NBA ヒーブ・ルール (Heave Rule)' : 'Wリーグ公式ルール';
    Plotly.newPlot('radar-chart', radarTraces, fcLayout({
        title: {
            text: `<b>ポジションレス・6軸レーダーチャート</b><br><span style="font-size:11px;color:#6E7484;">[${ruleBadgeText}] 基準最大値=100として正規化</span>`,
            font: { size: 15 }
        },
        polar: {
            radialaxis: { visible: true, range: [0, 100], ticksuffix: '', gridcolor: FC_CHART.grid }
        },
        legend: { orientation: 'h', y: -0.15, x: 0.5, xanchor: 'center' },
        margin: { t: 65, l: 55, r: 55, b: 60 }
    }), { responsive: true, displayModeBar: false });

    // 棒グラフ
    const barTraces = selectedData.map((player, i) => ({
        x: ['得点 (PTS)', '総合貢献度 (WIA+)', '攻撃権創出<br>(OR+STL)', '守備的圧力<br>(DR+2×Stocks)', '堅実性<br>((P+R+A)/TO)'],
        y: [
            getStatVal(player, 'ポイント'),
            getStatVal(player, 'W_IMPACT'),
            getStatVal(player, '攻撃権創出'),
            getStatVal(player, '守備的圧力'),
            player['堅実性']
        ],
        name: player['選手名'],
        type: 'bar',
        marker: { color: PALETTE[i % PALETTE.length] },
        hovertemplate: '<b>%{fullData.name}</b><br>%{x}: %{y:.2f}<extra></extra>'
    }));

    const modeLabel = APP_STATE.statMode === 'total' ? 'シーズン通算' : (APP_STATE.statMode === 'per40' ? '40分換算' : '1試合平均');
    Plotly.newPlot('bar-chart', barTraces, fcLayout({
        title: {
            text: `<b>主要・独自指標 ボリューム比較 (${modeLabel})</b>`,
            font: { size: 15 }
        },
        barmode: 'group',
        legend: { orientation: 'h', y: -0.18, x: 0.5, xanchor: 'center' },
        margin: { t: 55, l: 45, r: 20, b: 70 },
        yaxis: { gridcolor: FC_CHART.grid }
    }), { responsive: true, displayModeBar: false });
}

function renderScatterPlot() {
    const xKey = document.getElementById('scatter-x-select').value;
    const yKey = document.getElementById('scatter-y-select').value;
    const sizeKey = document.getElementById('scatter-size-select').value;

    const xLabel = document.getElementById('scatter-x-select').selectedOptions[0].text;
    const yLabel = document.getElementById('scatter-y-select').selectedOptions[0].text;
    const sizeLabel = document.getElementById('scatter-size-select').selectedOptions[0].text;

    const pool = APP_STATE.players.filter(p =>
        p['出場時間_分'] >= APP_STATE.minMinutes &&
        (APP_STATE.teamFilter === 'all' || p['チーム名'] === APP_STATE.teamFilter) &&
        (APP_STATE.cohortFilter === 'all' || String(getPlayerCohortYear(p)) === APP_STATE.cohortFilter) &&
        matchesSchoolFilter(p)
    );

    if (pool.length === 0) {
        Plotly.purge('scatter-chart');
        return;
    }

    const unselected = pool.filter(p => !APP_STATE.selectedPlayers.includes(p['選手名']));
    const selected = pool.filter(p => APP_STATE.selectedPlayers.includes(p['選手名']));

    const sizeVals = pool.map(p => getStatVal(p, sizeKey));
    const minSizeVal = Math.min(...sizeVals);
    const maxSizeVal = Math.max(...sizeVals);
    const sizeSpan = Math.max(maxSizeVal - minSizeVal, 0.5);

    const calcSize = (p) => {
        if (sizeKey === 'W_IMPACT') {
            const ratio = (getStatVal(p, sizeKey) - minSizeVal) / sizeSpan;
            return Math.max(9, Math.min(34, 10 + ratio * 24));
        }
        const v = Math.max(getStatVal(p, sizeKey), 1);
        return Math.max(Math.min(Math.sqrt(v) * 6.5, 36), 9);
    };

    const traceOthers = {
        x: unselected.map(p => getStatVal(p, xKey)),
        y: unselected.map(p => getStatVal(p, yKey)),
        text: unselected.map(p => `${p['選手名']} (${getTeamNickname(p['チーム名'])})`),
        customdata: unselected.map(p => [p['選手名'], getStatVal(p, sizeKey)]),
        mode: 'markers',
        name: 'その他の選手',
        marker: {
            size: unselected.map(calcSize),
            color: FC_CHART.mutedDark,
            opacity: 0.52,
            line: { width: 1, color: FC_CHART.mutedLine }
        },
        hovertemplate: '<b>%{text}</b><br>' + xLabel + ': %{x:.2f}<br>' + yLabel + ': %{y:.2f}<br>' + sizeLabel + ': %{customdata[1]:.2f}<extra></extra>'
    };

    const traceSelected = {
        x: selected.map(p => getStatVal(p, xKey)),
        y: selected.map(p => getStatVal(p, yKey)),
        text: selected.map(p => p['選手名']),
        customdata: selected.map(p => [p['チーム名'], getStatVal(p, sizeKey)]),
        mode: 'markers+text',
        textposition: 'top center',
        textfont: { size: 11, color: FC_CHART.navy, weight: 'bold' },
        name: '比較選択中の選手',
        marker: {
            size: selected.map(p => calcSize(p) + 4),
            color: selected.map((_, i) => PALETTE[i % PALETTE.length]),
            opacity: 0.95,
            line: { width: 2, color: '#ffffff' }
        },
        hovertemplate: '<b>%{text} (%{customdata[0]})</b><br>' + xLabel + ': %{x:.2f}<br>' + yLabel + ': %{y:.2f}<br>' + sizeLabel + ': %{customdata[1]:.2f}<extra></extra>'
    };

    // リーグ平均ライン
    const avgX = pool.reduce((s, p) => s + getStatVal(p, xKey), 0) / pool.length;
    const avgY = pool.reduce((s, p) => s + getStatVal(p, yKey), 0) / pool.length;

    Plotly.newPlot('scatter-chart', [traceOthers, traceSelected], fcLayout({
        title: {
            text: `<b>${xLabel} × ${yLabel}</b> (バブルサイズ: ${sizeLabel} / 破線: フィルタ内平均)`,
            font: { size: 15 }
        },
        xaxis: { title: xLabel, gridcolor: FC_CHART.grid, zeroline: false },
        yaxis: { title: yLabel, gridcolor: FC_CHART.grid, zeroline: false },
        shapes: [
            { type: 'line', x0: avgX, x1: avgX, y0: 0, y1: 1, yref: 'paper', line: { color: FC_CHART.mutedLine, width: 1.4, dash: 'dash' } },
            { type: 'line', x0: 0, x1: 1, xref: 'paper', y0: avgY, y1: avgY, line: { color: FC_CHART.mutedLine, width: 1.4, dash: 'dash' } }
        ],
        legend: { orientation: 'h', y: 1.1, x: 1, xanchor: 'right' },
        margin: { t: 55, l: 55, r: 30, b: 50 },
        hovermode: 'closest'
    }), { responsive: true, displayModeBar: false });
}

function compareRankingPlayers(a, b, sortKey, asc, modeOverride = null) {
    if (sortKey === '選手名' || sortKey === 'チーム名') {
        return asc ? a[sortKey].localeCompare(b[sortKey], 'ja') : b[sortKey].localeCompare(a[sortKey], 'ja');
    }
    if (sortKey === 'W_IMPACT') {
        const aNull = a['W_IMPACT'] === null || a['W_IMPACT'] === undefined || Number.isNaN(Number(a['W_IMPACT']));
        const bNull = b['W_IMPACT'] === null || b['W_IMPACT'] === undefined || Number.isNaN(Number(b['W_IMPACT']));
        if (aNull && bNull) return 0;
        if (aNull) return 1;
        if (bNull) return -1;
        const va = Number(a['W_IMPACT']);
        const vb = Number(b['W_IMPACT']);
        return asc ? va - vb : vb - va;
    }
    const va = getStatVal(a, sortKey, modeOverride);
    const vb = getStatVal(b, sortKey, modeOverride);
    return asc ? va - vb : vb - va;
}

function formatWImpactTableCell(p, isHighlight) {
    const cls = isHighlight ? ' class="highlight-col"' : '';
    const raw = p['W_IMPACT'];
    if (raw === null || raw === undefined || Number.isNaN(Number(raw))) {
        return `<td${cls} style="color:#94a3b8;" title="出場データなし">-</td>`;
    }
    const val = Number(raw);
    const qualified = Boolean(p['W_IMPACT_対象']);
    const parts = [];
    if (!qualified) parts.push('規定出場時間未満（参考値）');
    if (p['BPM'] !== null && p['BPM'] !== undefined) {
        const bpm = Number(p['BPM']);
        parts.push(`BPM ${bpm >= 0 ? '+' : ''}${bpm.toFixed(2)}`);
    }
    if (p['PBP_Net10'] !== null && p['PBP_Net10'] !== undefined) {
        const net = Number(p['PBP_Net10']);
        parts.push(`On/Off ${net >= 0 ? '+' : ''}${net.toFixed(2)}`);
    }
    if (p['PBP_得点関与'] !== null && p['PBP_得点関与'] !== undefined) {
        parts.push(`得点関与 ${Number(p['PBP_得点関与']).toFixed(1)}%`);
    }
    const titleAttr = parts.length ? ` title="${parts.join(' / ')}"` : '';
    let style = 'font-weight:600; color:#475569;';
    if (!qualified) {
        style = 'color:#94a3b8;';
    } else if (val >= 100) {
        style = 'font-weight:700; color:#9E7E45;';
    } else {
        style = 'font-weight:600; color:#64748b;';
    }
    return `<td${cls} style="${style}"${titleAttr}>${val.toFixed(1)}</td>`;
}

function renderLeagueRankingTable() {
    const tbody = document.querySelector('#league-ranking-table tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!tbody.dataset.delegated) {
        tbody.dataset.delegated = '1';
        tbody.addEventListener('change', (e) => {
            const cb = e.target.closest('.rank-cb');
            if (!cb) return;
            const name = cb.value;
            if (cb.checked) {
                if (!APP_STATE.selectedPlayers.includes(name)) APP_STATE.selectedPlayers.push(name);
            } else {
                APP_STATE.selectedPlayers = APP_STATE.selectedPlayers.filter(n => n !== name);
            }
            renderPlayerCheckboxList();
            updateTab1();
        });
        tbody.addEventListener('click', (e) => {
            const link = e.target.closest('.player-link');
            if (!link) return;
            jumpToPlayerDetail(link.dataset.player);
        });
    }

    const sortKey = APP_STATE.rankingSortKey || 'W_IMPACT';
    const asc = APP_STATE.rankingSortAsc;

    const filtered = APP_STATE.players.filter(p => {
        const dispTeam = getPlayerDisplayTeam(p);
        const matchMin = p['出場時間_分'] >= APP_STATE.minMinutes;
        const matchTeam = APP_STATE.teamFilter === 'all' || dispTeam === APP_STATE.teamFilter;
        const matchCohort = APP_STATE.cohortFilter === 'all' || String(getPlayerCohortYear(p)) === APP_STATE.cohortFilter;
        const matchSchool = matchesSchoolFilter(p);
        const matchSearch = !APP_STATE.searchQuery ||
            p['選手名'].toLowerCase().includes(APP_STATE.searchQuery) ||
            dispTeam.toLowerCase().includes(APP_STATE.searchQuery);
        return matchMin && matchTeam && matchCohort && matchSchool && matchSearch;
    });

    filtered.sort((a, b) => compareRankingPlayers(a, b, sortKey, asc));

    const digits = APP_STATE.statMode === 'total' ? 0 : 1;
    const frag = document.createDocumentFragment();

    filtered.forEach((p, idx) => {
        const isSelected = APP_STATE.selectedPlayers.includes(p['選手名']);
        const tr = document.createElement('tr');
        if (isSelected) tr.style.backgroundColor = '#FAF5EB';

        const cellClass = (k) => (sortKey === k ? ' class="highlight-col"' : '');

        tr.innerHTML = `
            <td style="text-align:center;">
                <input type="checkbox" class="rank-cb" value="${p['選手名']}" ${isSelected ? 'checked' : ''}>
            </td>
            <td style="text-align:center; font-weight:700; color:#64748b;">${idx + 1}</td>
            <td>
                <div class="table-player-cell">
                    ${getPlayerPhotoHtml(p, 'table-avatar')}
                    <a class="player-link" data-player="${p['選手名']}">${formatPlayerNumPrefix(p)}${p['選手名']}</a>${getPlayerStatusBadgeHtml(p, true)}
                </div>
            </td>
            <td style="text-align:left;">${getTeamLogoHtml(p, 'team-logo-inline')}${getTeamNickname(getPlayerDisplayTeam(p))}</td>
            <td style="text-align:center;"${cellClass('出場試合数')}>${p['出場試合数']}</td>
            <td style="text-align:center;"${cellClass('先発試合数')}>${p['先発試合数']}</td>
            <td${cellClass('出場時間_分')}>${getStatVal(p, '出場時間_分').toFixed(1)}</td>
            <td${cellClass('ポイント')}><b>${getStatVal(p, 'ポイント').toFixed(digits)}</b></td>
            ${formatWImpactTableCell(p, sortKey === 'W_IMPACT')}
            <td${cellClass('EFF')}>${getStatVal(p, 'EFF').toFixed(digits)}</td>
            <td${cellClass('eFG%')}>${getStatVal(p, 'eFG%').toFixed(1)}%</td>
            <td${cellClass('TS%')}>${getStatVal(p, 'TS%').toFixed(1)}%</td>
            <td${cellClass('2P%')}>${p['2P%'].toFixed(1)}%</td>
            <td${cellClass('3P%')}>${getStatVal(p, '3P%').toFixed(1)}%</td>
            <td${cellClass('FT%')}>${p['FT%'].toFixed(1)}%</td>
            <td${cellClass('トータルリバウンド数')}>${getStatVal(p, 'トータルリバウンド数').toFixed(digits)}</td>
            <td${cellClass('アシスト数')}>${getStatVal(p, 'アシスト数').toFixed(digits)}</td>
            <td${cellClass('スティール数')}>${getStatVal(p, 'スティール数').toFixed(digits)}</td>
            <td${cellClass('ブロック数')}>${getStatVal(p, 'ブロック数').toFixed(digits)}</td>
            <td${cellClass('ターンオーバー数')}>${getStatVal(p, 'ターンオーバー数').toFixed(digits)}</td>
            <td${cellClass('攻撃権創出')}>${getStatVal(p, '攻撃権創出').toFixed(digits)}</td>
            <td${cellClass('守備的圧力')}>${getStatVal(p, '守備的圧力').toFixed(digits)}</td>
            <td${cellClass('堅実性')}>${p['堅実性'].toFixed(2)}</td>
        `;

        frag.appendChild(tr);
    });
    tbody.appendChild(frag);
}

function renderHighlightsPlayerRankingTable() {
    const tbody = document.querySelector('#highlights-ranking-table tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!tbody.dataset.delegated) {
        tbody.dataset.delegated = '1';
        tbody.addEventListener('click', (e) => {
            const link = e.target.closest('.player-link');
            if (!link) return;
            jumpToPlayerDetail(link.dataset.player);
        });
    }

    const sortKey = APP_STATE.highlightsRankingSortKey || 'W_IMPACT';
    const asc = !!APP_STATE.highlightsRankingSortAsc;
    const mode = APP_STATE.highlightsRankingMode || 'avg';
    const teamSel = document.getElementById('highlights-ranking-team-filter');
    const teamFilter = teamSel ? teamSel.value : 'all';

    const filtered = APP_STATE.players.filter(p => {
        return teamFilter === 'all' || getPlayerDisplayTeam(p) === teamFilter;
    });

    filtered.sort((a, b) => compareRankingPlayers(a, b, sortKey, asc, mode));

    const digits = mode === 'total' ? 0 : 1;
    const frag = document.createDocumentFragment();

    filtered.forEach((p, idx) => {
        const tr = document.createElement('tr');
        const cellClass = (k) => (sortKey === k ? ' class="highlight-col"' : '');

        tr.innerHTML = `
            <td style="text-align:center; font-weight:700; color:#64748b;">${idx + 1}</td>
            <td>
                <div class="table-player-cell">
                    ${getPlayerPhotoHtml(p, 'table-avatar')}
                    <a class="player-link" data-player="${p['選手名']}">${formatPlayerNumPrefix(p)}${p['選手名']}</a>${getPlayerStatusBadgeHtml(p, true)}
                </div>
            </td>
            <td style="text-align:left;">${getTeamLogoHtml(p, 'team-logo-inline')}${getTeamNickname(getPlayerDisplayTeam(p))}</td>
            <td style="text-align:center;"${cellClass('出場試合数')}>${p['出場試合数']}</td>
            <td style="text-align:center;"${cellClass('先発試合数')}>${p['先発試合数']}</td>
            <td${cellClass('出場時間_分')}>${getStatVal(p, '出場時間_分', mode).toFixed(1)}</td>
            <td${cellClass('ポイント')}><b>${getStatVal(p, 'ポイント', mode).toFixed(digits)}</b></td>
            ${formatWImpactTableCell(p, sortKey === 'W_IMPACT')}
            <td${cellClass('EFF')}>${getStatVal(p, 'EFF', mode).toFixed(digits)}</td>
            <td${cellClass('eFG%')}>${getStatVal(p, 'eFG%', mode).toFixed(1)}%</td>
            <td${cellClass('TS%')}>${getStatVal(p, 'TS%', mode).toFixed(1)}%</td>
            <td${cellClass('2P%')}>${p['2P%'].toFixed(1)}%</td>
            <td${cellClass('3P%')}>${getStatVal(p, '3P%', mode).toFixed(1)}%</td>
            <td${cellClass('FT%')}>${p['FT%'].toFixed(1)}%</td>
            <td${cellClass('トータルリバウンド数')}>${getStatVal(p, 'トータルリバウンド数', mode).toFixed(digits)}</td>
            <td${cellClass('アシスト数')}>${getStatVal(p, 'アシスト数', mode).toFixed(digits)}</td>
            <td${cellClass('スティール数')}>${getStatVal(p, 'スティール数', mode).toFixed(digits)}</td>
            <td${cellClass('ブロック数')}>${getStatVal(p, 'ブロック数', mode).toFixed(digits)}</td>
            <td${cellClass('ターンオーバー数')}>${getStatVal(p, 'ターンオーバー数', mode).toFixed(digits)}</td>
            <td${cellClass('攻撃権創出')}>${getStatVal(p, '攻撃権創出', mode).toFixed(digits)}</td>
            <td${cellClass('守備的圧力')}>${getStatVal(p, '守備的圧力', mode).toFixed(digits)}</td>
            <td${cellClass('堅実性')}>${p['堅実性'].toFixed(2)}</td>
        `;

        frag.appendChild(tr);
    });
    tbody.appendChild(frag);
}

// -------------------------------------------------------------------------
// 7. TAB 2: 選手個人 詳細分析ページ
// -------------------------------------------------------------------------
function renderTab2PlayerDetail() {
    const player = findPlayerForDetail(APP_STATE.detailPlayerName);
    if (!player) return;

    updateBreadcrumb();
    if (isEarlyEntryPlayer(player)) {
        toggleStandardPlayerDetailSections(false);
        renderEarlyEntryPlayerDetail(player);
        renderPlayerConnectionsCard(player);
        return;
    }

    toggleStandardPlayerDetailSections(true);
    renderPlayerProfileCard(player);
    renderPlayerCareerClubCard(player);
    renderPlayerCareerMilestones(player);
    syncPlayerCareerPairLayout();
    renderPlayerConnectionsCard(player);
    renderPlayerDetailRadar(player);
    renderPlayerShotBreakdown(player);
    renderPlayerGameTrend(player);
    renderPlayerOpponentChart(player);
    renderPlayerGameLogTable(player);
}

const _playerDivisionRankCache = new Map();

function getDivisionTop10Ranks(playerName) {
    const players = Array.isArray(APP_STATE.players) ? APP_STATE.players : [];
    const cacheKey = `${APP_STATE.league || 'premier'}:${APP_STATE.rule || 'official'}:${players.length}`;
    let rankMapByPlayer = _playerDivisionRankCache.get(cacheKey);

    if (!rankMapByPlayer) {
        rankMapByPlayer = new Map();
        const isNba = APP_STATE.rule === 'nba';
        const efgKey = getRuleKey('eFG%');
        const p3Key = getRuleKey('3P%');
        const fgMadeKey = isNba ? 'FGM_NBA' : 'FGM';
        const fgAttKey = isNba ? 'FGA_NBA' : 'FGA';
        const p3MadeKey = isNba ? '3P_NBA_成功' : '3P_成功';
        const p3AttKey = isNba ? '3P_NBA_試投' : '3P_試投';

        const active = players.filter(p => Number(p['出場試合数'] || 0) > 0);
        const teamGamesMap = {};
        (APP_STATE.teams || []).forEach(t => {
            teamGamesMap[t['チーム名']] = Number(t['試合数'] || 0);
        });
        const getTeamGames = (p) => Math.max(teamGamesMap[p['チーム名']] || p['出場試合数'] || 1, 1);

        // Wリーグ公式規定準拠: 得点10.0 / リバウンド5.0 / アシスト2.0 / スティール1.5 / ブロック0.5 / FG成功4.0 / 3P成功1.0
        // 公式規定がない項目（MPG / 守備的圧力 / 攻撃権創出）はチーム試合数の50%以上出場を母数保護条件とする
        const metricSpecs = [
            {
                id: 'pts',
                qualify: (p) => Number(p['通算']?.['ポイント'] || 0) >= Math.ceil(getTeamGames(p) * 10.0),
                val: (p) => Number(p['ポイント'])
            },
            {
                id: 'reb',
                qualify: (p) => Number(p['通算']?.['トータルリバウンド数'] || 0) >= Math.ceil(getTeamGames(p) * 5.0),
                val: (p) => Number(p['トータルリバウンド数'])
            },
            {
                id: 'ast',
                qualify: (p) => Number(p['通算']?.['アシスト数'] || 0) >= Math.ceil(getTeamGames(p) * 2.0),
                val: (p) => Number(p['アシスト数'])
            },
            {
                id: 'min',
                qualify: (p) => Number(p['出場試合数'] || 0) >= Math.ceil(getTeamGames(p) * 0.5),
                val: (p) => Number(p['出場時間_分'])
            },
            {
                id: 'efg',
                qualify: (p) => Number(p['通算']?.[fgAttKey] || 0) > 0 && Number(p['通算']?.[fgMadeKey] || 0) >= Math.ceil(getTeamGames(p) * 4.0),
                val: (p) => Number(p[efgKey])
            },
            {
                id: 'p3',
                qualify: (p) => Number(p['通算']?.[p3AttKey] || 0) > 0 && Number(p['通算']?.[p3MadeKey] || 0) >= Math.ceil(getTeamGames(p) * 1.0),
                val: (p) => Number(p[p3Key])
            },
            {
                id: 'def',
                qualify: (p) => Number(p['出場試合数'] || 0) >= Math.ceil(getTeamGames(p) * 0.5),
                val: (p) => Number(p['守備的圧力'])
            },
            {
                id: 'extra',
                qualify: (p) => Number(p['出場試合数'] || 0) >= Math.ceil(getTeamGames(p) * 0.5),
                val: (p) => Number(p['攻撃権創出'])
            },
            {
                id: 'stl',
                qualify: (p) => Number(p['通算']?.['スティール数'] || 0) >= Math.ceil(getTeamGames(p) * 1.5),
                val: (p) => Number(p['スティール数'])
            },
            {
                id: 'blk',
                qualify: (p) => Number(p['通算']?.['ブロック数'] || 0) >= Math.ceil(getTeamGames(p) * 0.5),
                val: (p) => Number(p['ブロック数'])
            }
        ];

        for (const spec of metricSpecs) {
            const qualified = active
                .filter(p => spec.qualify(p) && Number.isFinite(spec.val(p)))
                .map(p => ({ name: p['選手名'], v: spec.val(p) }))
                .sort((a, b) => b.v - a.v);

            let prevVal = null;
            let prevRank = 0;
            qualified.forEach((item, idx) => {
                const rank = (prevVal !== null && item.v === prevVal) ? prevRank : (idx + 1);
                prevVal = item.v;
                prevRank = rank;
                if (rank <= 10) {
                    if (!rankMapByPlayer.has(item.name)) rankMapByPlayer.set(item.name, {});
                    rankMapByPlayer.get(item.name)[spec.id] = rank;
                }
            });
        }
        _playerDivisionRankCache.set(cacheKey, rankMapByPlayer);
    }

    return rankMapByPlayer.get(playerName) || {};
}

function makeTop10RankBadgeHtml(rank, prefix = '') {
    if (!Number.isFinite(rank) || rank < 1 || rank > 10) return '';
    const tierCls = rank <= 3 ? ' is-top3' : ' is-top10';
    const prefixHtml = prefix ? `<span class="stat-rank-prefix">${prefix}</span>` : '';
    return `<span class="stat-rank-badge${tierCls}">${prefixHtml}<span class="stat-rank-num">リーグ${rank}位</span></span>`;
}

function renderPlayerProfileCard(player) {
    const container = document.getElementById('player-profile-card');
    const efgVal = player[getRuleKey('eFG%')];
    const p3Val = player[getRuleKey('3P%')];
    const tsVal = player[getRuleKey('TS%')];
    const ranks = getDivisionTop10Ranks(player['選手名']);

    const avatarHtml = `<div class="profile-avatar-wrap">
        ${getPlayerPhotoHtml(player, 'profile-photo')}
    </div>`;

    const pos = player['ポジション'] && player['ポジション'] !== '-' ? player['ポジション'] : '-';
    const enName = player['英語名'] || '';
    const height = player['身長'] || '-';
    const blood = player['血液型'] && player['血液型'] !== '-' ? `${player['血液型']}型` : '-';
    const courtName = player['コートネーム'] || '-';
    const bday = player['生年月日'] || '-';
    const ageStr = calcAgeFromBirthday(bday);
    const cohortYr = getPlayerCohortYear(player);
    const cohortBadge = cohortYr ? ` / ${cohortYr}年度学年` : '';
    const hometown = player['出身地'] || '-';
    const career = player['プレイ歴'] || '-';
    const styleBadgesHtml = getPlayerStyleBadges(player);

    const posBadgeHtml = pos !== '-' ? `<span class="profile-pos-badge">${pos}</span>` : '';
    const enNameHtml = enName ? `<span class="profile-name-en">${enName}</span>` : '';
    const wYearsNum = Number(player['Wリーグ年数'] || 0);
    const wRawSeasons = Number(player['Wリーグ登録シーズン数'] || wYearsNum);
    const wFirstSeason = player['Wリーグ初登録'] || '';
    const wYearsTitle = wYearsNum > 0
        ? (wRawSeasons > wYearsNum
            ? `Wリーグ ${wYearsNum}年目（アーリーエントリー含む${wRawSeasons}シーズン目／初登録：${wFirstSeason}）`
            : `Wリーグ ${wYearsNum}年目（初登録：${wFirstSeason}シーズン）`)
        : '';
    const wYearsHtml = wYearsNum > 0
        ? `<span class="profile-w-years${wYearsNum === 1 ? ' is-first-yr' : ''}" title="${escapeHtmlStr(wYearsTitle)}">Wリーグ <span class="wy-num">${wYearsNum}</span>年目</span>`
        : '';

    container.innerHTML = `
        <div class="profile-top">
            <div class="profile-identity">
                ${avatarHtml}
                <div class="profile-info-col">
                    <div class="profile-head-info">
                        <div class="profile-name-row">
                            <div class="profile-name-primary">
                                <h2 class="profile-name">${player['選手名']}</h2>
                                ${posBadgeHtml}
                                ${getPlayerStatusBadgeHtml(player)}
                                ${enNameHtml}
                            </div>
                            <div class="profile-name-actions">
                                <button type="button" class="profile-bio-toggle-btn" aria-expanded="false" aria-controls="player-bio-panel">
                                    <span class="pbt-label">プロフィールを表示</span>
                                    <span class="pbt-icon" aria-hidden="true">+</span>
                                </button>
                                ${wYearsHtml}
                                <button type="button" class="btn-copy-player-url" data-copy-player="${escapeHtmlStr(player['選手名'])}" title="この選手のプロフィールURLをコピー">
                                    <svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                                    <span>URLをコピー</span>
                                </button>
                            </div>
                        </div>
                        <div class="profile-team">
                            ${getTeamLogoHtml(player, 'team-logo-profile')}<span class="tp-team-trigger" data-tp-team="${escapeHtmlStr(player['チーム名'])}" data-tp-div="${escapeHtmlStr(APP_STATE.league)}" title="${escapeHtmlStr(normalizeTeamDisplayText(player['チーム名']))} のチーム紹介を見る">${escapeHtmlStr(normalizeTeamDisplayText(getPlayerDisplayTeam(player)))}</span> | 出場: ${player['出場試合数']}試合 (先発 ${player['先発試合数']}試合 / ベンチ入り ${player['ベンチ入り試合数']}試合)
                        </div>
                        ${styleBadgesHtml}
                    </div>
                    <div id="player-bio-panel" class="profile-bio-panel" hidden>
                        <div class="profile-bio-grid">
                            <div class="profile-bio-item">
                                <span class="profile-bio-label">ポジション</span>
                                <span>${pos}</span>
                            </div>
                            <div class="profile-bio-item">
                                <span class="profile-bio-label">身長</span>
                                <span>${height}</span>
                            </div>
                            <div class="profile-bio-item">
                                <span class="profile-bio-label">コートネーム</span>
                                <span>${courtName}</span>
                            </div>
                            <div class="profile-bio-item">
                                <span class="profile-bio-label">血液型</span>
                                <span>${blood}</span>
                            </div>
                            <div class="profile-bio-item">
                                <span class="profile-bio-label">生年月日</span>
                                <span>${bday}${ageStr}${cohortBadge}</span>
                            </div>
                            <div class="profile-bio-item">
                                <span class="profile-bio-label">出身地</span>
                                <span>${hometown}</span>
                            </div>
                            <div class="profile-bio-item" style="flex-basis: 100%;">
                                <span class="profile-bio-label">プレイ歴</span>
                                <span>${career}</span>
                            </div>
                        </div>
                    </div>
                    <div id="player-profile-details-row" class="profile-details-row is-single-col" hidden>
                        <div id="player-team-highlights" class="profile-team-highlights" hidden></div>
                    </div>
                </div>
            </div>
        </div>
        <div id="player-matchday-awards" class="player-ma-awards" hidden></div>
        <div class="stat-pill-grid">
            <div class="stat-pill">
                <div class="s-label-row"><div class="s-label">平均得点 (PPG)</div>${makeTop10RankBadgeHtml(ranks.pts)}</div>
                <div class="s-val">${player['ポイント'].toFixed(1)}<span class="stat-pill-unit">点</span></div>
                <div class="s-rank">通算 ${player['通算']['ポイント']}点</div>
            </div>
            <div class="stat-pill">
                <div class="s-label-row"><div class="s-label">リバウンド (RPG)</div>${makeTop10RankBadgeHtml(ranks.reb)}</div>
                <div class="s-val">${player['トータルリバウンド数'].toFixed(1)}<span class="stat-pill-unit notranslate" data-unit-hide-en="1">本</span></div>
                <div class="s-rank">OR ${player['オフェンスリバウンド数'].toFixed(1)} / DR ${player['ディフェンスリバウンド数'].toFixed(1)}</div>
            </div>
            <div class="stat-pill">
                <div class="s-label-row"><div class="s-label">アシスト (APG)</div>${makeTop10RankBadgeHtml(ranks.ast)}</div>
                <div class="s-val">${player['アシスト数'].toFixed(1)}<span class="stat-pill-unit notranslate" data-unit-hide-en="1">本</span></div>
                <div class="s-rank">AST/TO ${player['AST_TO'].toFixed(2)}</div>
            </div>
            <div class="stat-pill">
                <div class="s-label-row"><div class="s-label">出場時間 (MPG)</div>${makeTop10RankBadgeHtml(ranks.min)}</div>
                <div class="s-val">${player['出場時間_分'].toFixed(1)}<span class="stat-pill-unit">分</span></div>
                <div class="s-rank">40分換算 ${player['PTS_per40'].toFixed(1)}点</div>
            </div>
            <div class="stat-pill">
                <div class="s-label-row"><div class="s-label">有効FG率 (eFG%)</div>${makeTop10RankBadgeHtml(ranks.efg)}</div>
                <div class="s-val">${efgVal.toFixed(1)}<span class="stat-pill-unit">%</span></div>
                <div class="s-rank">TS% ${tsVal.toFixed(1)}%</div>
            </div>
            <div class="stat-pill">
                <div class="s-label-row"><div class="s-label">3P成功率</div>${makeTop10RankBadgeHtml(ranks.p3)}</div>
                <div class="s-val">${p3Val.toFixed(1)}<span class="stat-pill-unit">%</span></div>
                <div class="s-rank">2P% ${player['2P%'].toFixed(1)}% / FT% ${player['FT%'].toFixed(1)}%</div>
            </div>
            <div class="stat-pill">
                <div class="s-label-row"><div class="s-label">守備的圧力 / 攻撃権創出</div><div class="s-rank-badges">${makeTop10RankBadgeHtml(ranks.def, '守備')}${makeTop10RankBadgeHtml(ranks.extra, '創出')}</div></div>
                <div class="s-val">${player['守備的圧力'].toFixed(1)}<span class="stat-val-sep"> / </span>${player['攻撃権創出'].toFixed(1)}</div>
                <div class="s-rank">堅実性 ${player['堅実性'].toFixed(2)}</div>
            </div>
            <div class="stat-pill">
                <div class="s-label-row"><div class="s-label">スティール / ブロック</div><div class="s-rank-badges">${makeTop10RankBadgeHtml(ranks.stl, 'STL')}${makeTop10RankBadgeHtml(ranks.blk, 'BLK')}</div></div>
                <div class="s-val">${player['スティール数'].toFixed(1)}<span class="stat-val-sep"> / </span>${player['ブロック数'].toFixed(1)}</div>
                <div class="s-rank">通算 STL ${player['通算']['スティール数']} / BLK ${player['通算']['ブロック数']}</div>
            </div>
        </div>
    `;

    const copyBtn = container.querySelector('.btn-copy-player-url');
    if (copyBtn) {
        copyBtn.addEventListener('click', () => {
            const pName = copyBtn.dataset.copyPlayer || player['選手名'];
            const url = buildPlayerShareUrl(pName);
            const labelEl = copyBtn.querySelector('span');
            copyTextToClipboard(url).then(() => {
                copyBtn.classList.add('is-copied');
                if (labelEl) labelEl.textContent = 'コピーしました';
                if (typeof window.trackGaEvent === 'function') {
                    window.trackGaEvent('player_url_copy', { player_name: pName });
                }
                setTimeout(() => {
                    copyBtn.classList.remove('is-copied');
                    if (labelEl) labelEl.textContent = 'URLをコピー';
                }, 2000);
            }).catch(() => {
                window.prompt('こちらのURLをコピーしてください:', url);
            });
        });
    }

    const bioToggleBtn = container.querySelector('.profile-bio-toggle-btn');
    const bioPanel = container.querySelector('#player-bio-panel');
    if (bioToggleBtn && bioPanel) {
        bioToggleBtn.addEventListener('click', () => {
            const nextExpanded = bioToggleBtn.getAttribute('aria-expanded') !== 'true';
            bioToggleBtn.setAttribute('aria-expanded', String(nextExpanded));
            bioPanel.hidden = !nextExpanded;
            const labelEl = bioToggleBtn.querySelector('.pbt-label');
            const iconEl = bioToggleBtn.querySelector('.pbt-icon');
            const isEn = document.documentElement.lang === 'en' || document.body.classList.contains('lang-en');
            if (labelEl) {
                labelEl.textContent = nextExpanded
                    ? (isEn ? 'Hide profile' : 'プロフィールを閉じる')
                    : (isEn ? 'Show profile' : 'プロフィールを表示');
            }
            if (iconEl) {
                iconEl.textContent = nextExpanded ? '−' : '+';
            }
        });
    }

    renderPlayerMatchdayAwards(player);
    renderPlayerTeamHighlights(player);
}

let _playerHighlightsRenderToken = 0;

function normalizeTeamNameForVideo(name) {
    const clean = String(name || '')
        .replace(/\u3000/g, ' ')
        .replace(/\s+/g, '')
        .trim()
        .toUpperCase();
    if (clean === '姫路イーグレッツ') return '広島イーグレッツ';
    return clean;
}

function parseHighlightGameDate(title) {
    const t = String(title || '');
    let m = t.match(/(\d{1,2})\.(\d{1,2})\.(20\d{2})/);
    if (m) {
        return `${m[3]}/${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}`;
    }
    m = t.match(/(20\d{2})\.(\d{1,2})\.(\d{1,2})/);
    if (m) {
        return `${m[1]}/${m[2].padStart(2, '0')}/${m[3].padStart(2, '0')}`;
    }
    return '';
}

function extractTeamHighlights(videos, teamName, limit = 2) {
    const list = Array.isArray(videos) ? videos : [];
    const targetNorm = normalizeTeamNameForVideo(teamName);
    if (!targetNorm) return [];

    const matched = list.filter(v => {
        if (!v || v.category !== 'highlight' || !v.video_id) return false;
        const teams = Array.isArray(v.teams) ? v.teams : [];
        if (teams.some(t => normalizeTeamNameForVideo(t) === targetNorm)) return true;
        const normTitle = normalizeTeamNameForVideo(v.title);
        return normTitle.includes(targetNorm);
    });

    const withDate = matched.map(v => ({
        video: v,
        gameDate: parseHighlightGameDate(v.title),
        pubDate: String(v.published_at || '')
    }));

    withDate.sort((a, b) => {
        if (a.gameDate && b.gameDate && a.gameDate !== b.gameDate) {
            return b.gameDate.localeCompare(a.gameDate);
        }
        return b.pubDate.localeCompare(a.pubDate);
    });

    return withDate.slice(0, limit);
}

function formatHighlightMeta(video, gameDate, myTeamName) {
    const title = String(video.title || '');
    const myNorm = normalizeTeamNameForVideo(myTeamName);
    let oppFull = '';
    const vsMatch = title.match(/【ハイライト】(.+?)vs(.+?)(?:｜|\|)/i);
    if (vsMatch) {
        const t1 = vsMatch[1].trim();
        const t2 = vsMatch[2].trim();
        if (normalizeTeamNameForVideo(t1) === myNorm) oppFull = t2;
        else if (normalizeTeamNameForVideo(t2) === myNorm) oppFull = t1;
    }

    let dateDisp = '';
    if (gameDate) {
        const parts = gameDate.split('/');
        dateDisp = `${Number(parts[1])}/${Number(parts[2])}`;
    } else if (video.published_at) {
        const d = new Date(video.published_at);
        if (!isNaN(d.getTime())) dateDisp = `${d.getMonth() + 1}/${d.getDate()}`;
    }

    let scoreBadge = '';
    if (oppFull && gameDate && APP_STATE.bundle && Array.isArray(APP_STATE.bundle.schedule)) {
        const oppNorm = normalizeTeamNameForVideo(oppFull);
        const game = APP_STATE.bundle.schedule.find(g => {
            if (!g || !g['実施済'] || g['試合日'] !== gameDate) return false;
            const hNorm = normalizeTeamNameForVideo(g['HOME正式名'] || g['HOME']);
            const aNorm = normalizeTeamNameForVideo(g['AWAY正式名'] || g['AWAY']);
            return (hNorm === myNorm && aNorm === oppNorm) || (aNorm === myNorm && hNorm === oppNorm);
        });
        if (game && Number.isFinite(Number(game['HOME得点'])) && Number.isFinite(Number(game['AWAY得点']))) {
            const hNorm = normalizeTeamNameForVideo(game['HOME正式名'] || game['HOME']);
            const isHome = hNorm === myNorm;
            const myPts = Number(isHome ? game['HOME得点'] : game['AWAY得点']);
            const oppPts = Number(isHome ? game['AWAY得点'] : game['HOME得点']);
            const wl = myPts > oppPts ? 'W' : (myPts < oppPts ? 'L' : 'D');
            scoreBadge = `<span class="pth-score-chip is-${wl.toLowerCase()}">${wl} ${myPts}-${oppPts}</span>`;
        }
    }

    const oppDisp = oppFull ? `vs ${getTeamNickname(oppFull)}` : '';
    return { oppDisp, dateDisp, scoreBadge, fallbackTitle: title };
}

async function renderPlayerTeamHighlights(player) {
    const container = document.getElementById('player-team-highlights');
    const rowEl = document.getElementById('player-profile-details-row');
    if (!container || !rowEl || !player) return;

    const vt = typeof window !== 'undefined' ? window.WLeagueVideoTheater : null;
    if (!vt || typeof vt.ensureAllVideosLoaded !== 'function') return;

    const token = ++_playerHighlightsRenderToken;
    const targetName = player['選手名'];
    const videos = await vt.ensureAllVideosLoaded();

    if (token !== _playerHighlightsRenderToken || APP_STATE.detailPlayerName !== targetName) {
        return;
    }

    const items = extractTeamHighlights(videos, player['チーム名'], 3);

    if (!items || items.length === 0) {
        container.hidden = true;
        container.innerHTML = '';
        rowEl.classList.add('is-single-col');
        rowEl.hidden = true;
        return;
    }

    const countBadgeHtml = items.length >= 3
        ? `<span class="pth-count-badge is-count-3">最新3試合</span><span class="pth-count-badge is-count-2">最新2試合</span>`
        : `<span class="pth-count-badge">最新${items.length}試合</span>`;

    const cardsHtml = items.map(({ video, gameDate }) => {
        const thumbUrl = typeof vt.getThumbUrl === 'function'
            ? vt.getThumbUrl(video.video_id)
            : `https://i.ytimg.com/vi/${encodeURIComponent(video.video_id)}/hqdefault.jpg`;
        const meta = formatHighlightMeta(video, gameDate, player['チーム名']);
        const headlineHtml = meta.oppDisp
            ? `<div class="pth-opp">${escapeHtmlStr(meta.oppDisp)}</div>`
            : `<div class="pth-title-fallback notranslate">${escapeHtmlStr(meta.fallbackTitle)}</div>`;

        return `
            <button type="button" class="pth-card" data-pth-vid="${escapeHtmlStr(video.video_id)}" data-pth-url="${escapeHtmlStr(video.url || '')}">
                <div class="pth-thumb-wrap">
                    <img src="${escapeHtmlStr(thumbUrl)}" alt="${escapeHtmlStr(video.title || '')}" loading="lazy" decoding="async" class="pth-thumb" />
                    <span class="pth-play-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><polygon points="8,5 19,12 8,19"/></svg>
                    </span>
                    ${video.duration ? `<span class="pth-duration">${escapeHtmlStr(video.duration)}</span>` : ''}
                </div>
                <div class="pth-meta">
                    <div class="pth-meta-top">
                        ${meta.dateDisp ? `<span class="pth-date">${escapeHtmlStr(meta.dateDisp)}</span>` : ''}
                        ${meta.scoreBadge}
                    </div>
                    ${headlineHtml}
                </div>
            </button>
        `;
    }).join('');

    rowEl.hidden = false;
    rowEl.classList.add('is-single-col');
    container.classList.add('is-full-width');
    container.hidden = false;
    container.innerHTML = `
        <div class="pth-head">
            <div class="pth-head-left">
                <span class="pth-kicker">Team Highlights</span>
                <span class="pth-title">チームハイライト</span>
                ${countBadgeHtml}
            </div>
            <a href="https://www.youtube.com/@WLEAGUE_official" target="_blank" rel="noopener noreferrer" class="pth-yt-link">公式YouTube ↗</a>
        </div>
        <div class="pth-grid">
            ${cardsHtml}
        </div>
    `;

    container.querySelectorAll('.pth-card').forEach(btn => {
        btn.addEventListener('click', () => {
            const vid = btn.dataset.pthVid;
            const hit = items.find(x => x.video.video_id === vid);
            if (vt && typeof vt.openVideo === 'function' && vid) {
                vt.openVideo(vid, hit ? hit.video : null);
            } else if (btn.dataset.pthUrl) {
                window.open(btn.dataset.pthUrl, '_blank', 'noopener,noreferrer');
            }
        });
    });
}

let _playerAwardsRenderToken = 0;

function formatMatchdayAwardShortDate(dateStr, dow) {
    const parts = String(dateStr || '').split('/');
    const mmdd = parts.length === 3 ? `${Number(parts[1])}/${Number(parts[2])}` : String(dateStr || '');
    return dow ? `${mmdd}（${dow}）` : mmdd;
}

async function renderPlayerMatchdayAwards(player) {
    const container = document.getElementById('player-matchday-awards');
    if (!container || !player) return;

    const api = typeof window !== 'undefined' ? window.MatchdayLeadersAPI : null;
    if (!api || typeof api.ensureLoaded !== 'function' || typeof api.getPlayerAwards !== 'function') {
        container.hidden = true;
        container.innerHTML = '';
        return;
    }

    const token = ++_playerAwardsRenderToken;
    const targetName = player['選手名'];
    await api.ensureLoaded();

    if (token !== _playerAwardsRenderToken || APP_STATE.detailPlayerName !== targetName) {
        return;
    }

    const entries = api.getPlayerAwards(targetName, player['チーム名'], APP_STATE.league);
    if (!entries || entries.length === 0) {
        container.hidden = true;
        container.innerHTML = '';
        return;
    }

    const formatSummaryRichHtml = (summary) => {
        const s = String(summary || '').trim();
        if (!s) return '';
        let m;
        if ((m = s.match(/^(WIA\+|STL\+BLK|3P|OR)\s+([\d.]+)(.*)$/))) {
            return `<span class="pma-stat-item"><span class="pma-stat-lbl">${escapeHtmlStr(m[1])}</span><strong class="pma-stat-num">${escapeHtmlStr(m[2])}</strong>${m[3] ? `<span class="pma-stat-lbl">${escapeHtmlStr(m[3])}</span>` : ''}</span>`;
        }
        if ((m = s.match(/^(\d+(?:\.\d+)?)(得点|PTS|AST)$/))) {
            return `<span class="pma-stat-item"><strong class="pma-stat-num">${escapeHtmlStr(m[1])}</strong><span class="pma-stat-lbl">${escapeHtmlStr(m[2])}</span></span>`;
        }
        return `<span class="pma-stat-item"><strong class="pma-stat-num">${escapeHtmlStr(s)}</strong></span>`;
    };

    const cardsHtml = entries.map(entry => {
        const dateLabel = formatMatchdayAwardShortDate(entry.date, entry.dow);
        const provHtml = entry.isProvisional ? `<span class="player-ma-prov">暫定</span>` : '';
        const hasMvp = entry.awards.some(aw => aw.key === 'mvp');
        const primaryCat = entry.awards[0] ? entry.awards[0].key : 'mvp';
        const tagsHtml = entry.awards.map(aw => {
            const catCls = aw.key === 'mvp' ? ' is-mvp' : ` is-cat-${aw.key}`;
            return `<span class="player-ma-tag${catCls}">${escapeHtmlStr(aw.label)}</span>`;
        }).join('');
        const summaryHtml = entry.awards
            .map(aw => formatSummaryRichHtml(aw.summary))
            .filter(Boolean)
            .slice(0, 2)
            .join('<span class="pma-stat-sep">/</span>');

        return `
            <button type="button" class="player-ma-card${hasMvp ? ' is-mvp' : ''}" data-primary-cat="${escapeHtmlStr(primaryCat)}" data-ma-date="${escapeHtmlStr(entry.date)}" data-ma-div="${escapeHtmlStr(entry.divKey)}">
                <div class="player-ma-card-top">
                    <span class="player-ma-date">${escapeHtmlStr(dateLabel)}</span>
                    <span class="player-ma-top-right">${provHtml}<span class="player-ma-chevron" aria-hidden="true">›</span></span>
                </div>
                <div class="player-ma-tags">${tagsHtml}</div>
                ${summaryHtml ? `<div class="player-ma-summary">${summaryHtml}</div>` : ''}
            </button>
        `;
    }).join('');

    container.hidden = false;
    container.innerHTML = `
        <div class="player-ma-head">
            <div class="player-ma-head-left">
                <div class="player-ma-title-wrap">
                    <span class="player-ma-title">MATCHDAY LEADERS 受賞歴</span>
                    <span class="player-ma-count">${entries.length}日</span>
                </div>
                <div class="player-ma-note">※ W+独自のスタッツ集計による自動選出</div>
            </div>
            <span class="player-ma-hint">カードをタップで当日を表示</span>
        </div>
        <div class="player-ma-strip" role="list">
            ${cardsHtml}
        </div>
    `;

    container.querySelectorAll('.player-ma-card').forEach(btn => {
        btn.addEventListener('click', () => {
            if (typeof api.openDayModal === 'function') {
                api.openDayModal(btn.dataset.maDate, btn.dataset.maDiv);
            }
        });
    });
}

// 公式戦通算 達成クラブ定義（選手プロフィールバッジ＆チーム順位タブ一覧で共通使用）
// rank: 0=レジェンド(シャンパンゴールド), 1=エリート(ルージュ), 2=主力(マリン紺), 3=到達(淡紺)
const CAREER_CLUB_RANK_LABELS = {
    0: 'レジェンド',
    1: 'エリート',
    2: '主力',
    3: '到達'
};

const CAREER_CLUB_SPECS = [
    {
        key: 'pts', cat: 'PTS', jp: '得点', unit: '得点', shortUnit: '点',
        tiers: [
            { min: 8000, cls: 't-legend', rank: 0 },
            { min: 7000, cls: 't-legend', rank: 0 },
            { min: 5000, cls: 't-legend', rank: 0 },
            { min: 4000, cls: 't-elite', rank: 1 },
            { min: 3000, cls: 't-elite', rank: 1 },
            { min: 2000, cls: 't-elite', rank: 1 },
            { min: 1000, cls: 't-major', rank: 2 }
        ]
    },
    {
        key: 'ast', cat: 'AST', jp: 'アシスト', unit: 'アシスト', shortUnit: 'AST',
        tiers: [
            { min: 3000, cls: 't-legend', rank: 0 },
            { min: 2000, cls: 't-elite', rank: 1 },
            { min: 1000, cls: 't-elite', rank: 1 },
            { min: 500, cls: 't-major', rank: 2 },
            { min: 300, cls: 't-std', rank: 3 }
        ]
    },
    {
        key: 'tot', cat: 'REB', jp: 'リバウンド', unit: 'リバウンド', shortUnit: 'REB',
        tiers: [
            { min: 4000, cls: 't-legend', rank: 0 },
            { min: 3000, cls: 't-legend', rank: 0 },
            { min: 2000, cls: 't-elite', rank: 1 },
            { min: 1500, cls: 't-elite', rank: 1 },
            { min: 1000, cls: 't-elite', rank: 1 },
            { min: 500, cls: 't-std', rank: 3 }
        ]
    },
    {
        key: 'g', cat: 'GP', jp: '試合', unit: '試合出場', shortUnit: '試合',
        tiers: [
            { min: 500, cls: 't-legend', rank: 0 },
            { min: 400, cls: 't-elite', rank: 1 },
            { min: 300, cls: 't-elite', rank: 1 },
            { min: 200, cls: 't-major', rank: 2 },
            { min: 100, cls: 't-std', rank: 3 }
        ]
    },
    {
        key: 'p3m', cat: '3PM', jp: '3P成功', unit: '3P成功', shortUnit: '本',
        tiers: [
            { min: 500, cls: 't-legend', rank: 0 },
            { min: 300, cls: 't-elite', rank: 1 },
            { min: 200, cls: 't-major', rank: 2 },
            { min: 100, cls: 't-std', rank: 3 }
        ]
    },
    {
        key: 'stl', cat: 'STL', jp: 'スティール', unit: 'スティール', shortUnit: 'STL',
        tiers: [
            { min: 500, cls: 't-legend', rank: 0 },
            { min: 300, cls: 't-elite', rank: 1 },
            { min: 200, cls: 't-major', rank: 2 },
            { min: 100, cls: 't-std', rank: 3 }
        ]
    },
    {
        key: 'blk', cat: 'BLK', jp: 'ブロック', unit: 'ブロック', shortUnit: 'BLK',
        tiers: [
            { min: 500, cls: 't-legend', rank: 0 },
            { min: 300, cls: 't-elite', rank: 1 },
            { min: 200, cls: 't-major', rank: 2 },
            { min: 100, cls: 't-std', rank: 3 }
        ]
    }
];

function getPlayerCareerTotals(player) {
    return player['キャリア通算'] || {
        pts: Number(player['通算']?.['ポイント'] || 0),
        tot: Number(player['通算']?.['トータルリバウンド数'] || 0),
        ast: Number(player['通算']?.['アシスト数'] || 0),
        p3m: Number(player['通算']?.['3P_成功'] || 0),
        stl: Number(player['通算']?.['スティール数'] || 0),
        blk: Number(player['通算']?.['ブロック数'] || 0),
        g: Number(player['出場試合数'] || 0)
    };
}

function getPlayerCareerBadgesHtml(player) {
    const c = getPlayerCareerTotals(player);

    const earned = [];
    CAREER_CLUB_SPECS.forEach((sp, orderIdx) => {
        const val = Number(c[sp.key] || 0);
        const hit = sp.tiers.find(t => val >= t.min);
        if (hit) {
            earned.push({
                cat: sp.cat,
                valText: `${hit.min.toLocaleString('ja-JP')}+`,
                jp: sp.jp,
                cls: hit.cls,
                rank: hit.rank,
                orderIdx,
                title: `公式戦通算 ${val.toLocaleString('ja-JP')}${sp.unit}（${hit.min.toLocaleString('ja-JP')}+達成）`
            });
        }
    });

    earned.sort((a, b) => a.rank - b.rank || a.orderIdx - b.orderIdx);
    const hasMilestones = earned.length > 0;

    if (player['ルーキー']) {
        earned.push({
            cat: 'ROOKIE',
            valText: '新人選手',
            jp: '',
            cls: 't-sage',
            rank: 4,
            orderIdx: 99,
            title: '2026-27 シーズン新人選手（新卒・前季アーリー組）'
        });
    }

    if (earned.length === 0) return '';

    const headHtml = hasMilestones
        ? `<div class="profile-career-badges-head">
                <span class="pcb-kicker">Career Club</span>
                <span class="pcb-title">公式戦通算 記録達成クラブ</span>
                <span class="pcb-note">プレーオフ含む</span>
           </div>`
        : `<div class="profile-career-badges-head">
                <span class="pcb-kicker">Player Status</span>
                <span class="pcb-title">シーズン登録</span>
           </div>`;

    return `
        <div class="profile-career-badges${hasMilestones ? '' : ' is-status-only'}" aria-label="${hasMilestones ? '公式戦通算 記録達成クラブ' : 'シーズン登録'}">
            ${headHtml}
            <div class="profile-career-badges-list">
                ${earned.map(b => `
                    <span class="career-ticket-badge ${b.cls}" title="${escapeHtmlStr(b.title)}">
                        <span class="ct-cat">${b.cat}</span>
                        <span class="ct-val">${b.valText}${b.jp ? ` <small>${b.jp}</small>` : ''}</span>
                    </span>
                `).join('')}
            </div>
        </div>
    `;
}

function renderPlayerCareerClubCard(player) {
    const container = document.getElementById('player-career-club');
    if (!container) return;
    const html = getPlayerCareerBadgesHtml(player);
    if (!html) {
        container.hidden = true;
        container.innerHTML = '';
        return;
    }
    container.hidden = false;
    container.innerHTML = html;
}

function syncPlayerCareerPairLayout() {
    const pairEl = document.getElementById('player-career-pair');
    const clubEl = document.getElementById('player-career-club');
    const msEl = document.getElementById('player-career-milestones');
    if (!pairEl) return;

    const hasClub = Boolean(clubEl && !clubEl.hidden && clubEl.innerHTML.trim());
    const hasMs = Boolean(msEl && !msEl.hidden && msEl.innerHTML.trim());
    if (!hasClub && !hasMs) {
        pairEl.hidden = true;
        pairEl.classList.remove('is-single-col');
        return;
    }
    pairEl.hidden = false;
    pairEl.classList.toggle('is-single-col', hasClub !== hasMs);
}

function renderPlayerCareerMilestones(player) {
    const container = document.getElementById('player-career-milestones');
    if (!container) return;

    const career = player['キャリア通算'] || {
        pts: Number(player['通算']?.['ポイント'] || 0),
        tot: Number(player['通算']?.['トータルリバウンド数'] || 0),
        ast: Number(player['通算']?.['アシスト数'] || 0),
        g: Number(player['出場試合数'] || 0)
    };

    const nextMilestone = (val, ladder, step) => {
        for (const t of ladder) {
            if (t > val) return t;
        }
        return (Math.floor(val / step) + 1) * step;
    };

    const defs = [
        {
            key: 'pts',
            label: '通算得点',
            en: 'PTS',
            unit: '点',
            val: Number(career.pts || 0),
            avg: Number(player['ポイント'] || 0),
            ladder: [100, 200, 300, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000, 5500, 6000],
            step: 500,
            barCls: 'is-pts'
        },
        {
            key: 'tot',
            label: '通算リバウンド',
            en: 'REB',
            unit: '本',
            val: Number(career.tot || 0),
            avg: Number(player['トータルリバウンド数'] || 0),
            ladder: [50, 100, 200, 300, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000],
            step: 500,
            barCls: 'is-reb'
        },
        {
            key: 'ast',
            label: '通算アシスト',
            en: 'AST',
            unit: '本',
            val: Number(career.ast || 0),
            avg: Number(player['アシスト数'] || 0),
            ladder: [50, 100, 200, 300, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000],
            step: 500,
            barCls: 'is-ast'
        },
        {
            key: 'g',
            label: '通算出場試合',
            en: 'GP',
            unit: '試合',
            val: Number(career.g || 0),
            avg: 1.0,
            ladder: [50, 100, 150, 200, 250, 300, 350, 400, 450, 500],
            step: 50,
            barCls: 'is-gp'
        }
    ];

    const DONUT_R = 40;
    const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_R;

    const rowsHtml = defs.map(d => {
        const target = nextMilestone(d.val, d.ladder, d.step);
        const rem = Math.max(target - d.val, 0);
        const pct = Math.min(100, Math.max(0, (d.val / target) * 100));
        const dashOffset = DONUT_CIRCUMFERENCE * (1 - pct / 100);
        const estGames = d.avg > 0 ? (rem / d.avg) : Infinity;
        const isImminent = rem > 0 && (estGames <= 2.0 || rem === 1);
        const valFmt = d.val.toLocaleString('ja-JP');
        const targetFmt = target.toLocaleString('ja-JP');
        const remFmt = rem.toLocaleString('ja-JP');
        const pctStr = pct.toFixed(1);

        return `
            <div class="career-ms-item career-ms-donut-item ${isImminent ? 'is-imminent' : ''}">
                <div class="career-donut-wrap" role="progressbar" aria-valuenow="${pctStr}" aria-valuemin="0" aria-valuemax="100" aria-label="${d.label} ${targetFmt}${d.unit}までの達成率 ${pctStr}%">
                    <svg class="career-donut-svg" viewBox="0 0 96 96" aria-hidden="true">
                        <circle class="career-donut-track" cx="48" cy="48" r="${DONUT_R}" fill="none" stroke-width="6" />
                        <circle class="career-donut-fill ${d.barCls} ${isImminent ? 'is-imminent' : ''}" cx="48" cy="48" r="${DONUT_R}" fill="none" stroke-width="6" stroke-linecap="round" stroke-dasharray="${DONUT_CIRCUMFERENCE.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}" transform="rotate(-90 48 48)" />
                    </svg>
                    <div class="career-donut-center">
                        <span class="career-donut-pct">${pctStr}<small>%</small></span>
                    </div>
                </div>
                <div class="career-ms-title">${d.label} <small>${d.en}</small></div>
                <div class="career-ms-rem ${isImminent ? 'is-imminent' : ''}">あと<b>${remFmt}</b>${d.unit}</div>
                <div class="career-ms-ratio">${valFmt} / ${targetFmt}${d.unit}</div>
            </div>
        `;
    }).join('');

    container.hidden = false;
    container.innerHTML = `
        <div class="section-header career-ms-header">
            <div>
                <span class="french-kicker">Career Milestones</span>
                <h2 class="section-title">公式戦通算 記録達成カウントダウン</h2>
            </div>
            <span class="career-ms-note-pill">レギュラー＋プレーオフ通算</span>
        </div>
        <div class="career-ms-grid">
            ${rowsHtml}
        </div>
    `;
}

function renderPlayerDetailRadar(player) {
    const pool = APP_STATE.players.filter(p => p['出場時間_分'] >= 10);
    const efgKey = getRuleKey('eFG%');
    const wiaVals = pool.map(d => Number(d['W_IMPACT'] || 0));
    const minWia = wiaVals.length ? Math.min(...wiaVals) : -4;
    const maxWia = wiaVals.length ? Math.max(...wiaVals) : 6;
    const wiaSpan = Math.max(maxWia - minWia, 0.5);
    const normWia = (v) => Math.min(100, Math.max(0, ((v - minWia) / wiaSpan) * 100));

    const maxV = {
        pts: Math.max(...pool.map(d => d['ポイント']), 1),
        efg: Math.max(...pool.filter(d => (d['通算']?.FGA || 0) >= 5).map(d => d[efgKey]), 60),
        rel: Math.max(...pool.map(d => d['堅実性']), 1),
        extra: Math.max(...pool.map(d => d['攻撃権創出']), 1),
        def: Math.max(...pool.map(d => d['守備的圧力']), 1)
    };

    const avgStat = (arr, k) => arr.reduce((s, d) => s + (d[k] || 0), 0) / Math.max(arr.length, 1);
    const lgPts = avgStat(pool, 'ポイント');
    const lgEfg = avgStat(pool, efgKey);
    const lgRel = avgStat(pool, '堅実性');
    const lgExtra = avgStat(pool, '攻撃権創出');
    const lgDef = avgStat(pool, '守備的圧力');
    const lgWia = avgStat(pool, 'W_IMPACT');
    const pWia = Number(player['W_IMPACT'] || 0);

    const labels = ['スコアリング (PTS)', 'シュート効率 (eFG%)', '堅実性', '攻撃権創出', '守備的圧力', '総合貢献度 (WIA+)'];
    const pNorm = [
        Math.min((player['ポイント'] / maxV.pts) * 100, 100),
        Math.min((player[efgKey] / maxV.efg) * 100, 100),
        Math.min((player['堅実性'] / maxV.rel) * 100, 100),
        Math.min((player['攻撃権創出'] / maxV.extra) * 100, 100),
        Math.min((player['守備的圧力'] / maxV.def) * 100, 100),
        normWia(pWia)
    ];
    const lgNorm = [
        (lgPts / maxV.pts) * 100,
        (lgEfg / maxV.efg) * 100,
        (lgRel / maxV.rel) * 100,
        (lgExtra / maxV.extra) * 100,
        (lgDef / maxV.def) * 100,
        normWia(lgWia)
    ];

    Plotly.newPlot('player-detail-radar', [
        {
            type: 'scatterpolar',
            r: [...lgNorm, lgNorm[0]],
            theta: [...labels, labels[0]],
            fill: 'toself',
            name: 'リーグ平均 (10分以上)',
            line: { color: FC_CHART.mutedLine, dash: 'dot' },
            fillcolor: 'rgba(156, 148, 136, 0.16)',
            customdata: [lgPts, lgEfg, lgRel, lgExtra, lgDef, lgWia, lgPts],
            hovertemplate: '<b>%{fullData.name}</b><br>%{theta}<br>実数値: %{customdata:.2f} (スコア: %{r:.1f})<extra></extra>'
        },
        {
            type: 'scatterpolar',
            r: [...pNorm, pNorm[0]],
            theta: [...labels, labels[0]],
            fill: 'toself',
            name: player['選手名'],
            line: { color: FC_CHART.navy, width: 2.5 },
            fillcolor: 'rgba(27, 39, 66, 0.20)',
            customdata: [player['ポイント'], player[efgKey], player['堅実性'], player['攻撃権創出'], player['守備的圧力'], pWia, player['ポイント']],
            hovertemplate: '<b>%{fullData.name}</b><br>%{theta}<br>実数値: %{customdata:.2f} (スコア: %{r:.1f})<extra></extra>'
        }
    ], fcLayout({
        title: { text: `<b>個人スキルプロファイル (対リーグ平均比較)</b>`, font: { size: 15 } },
        polar: { radialaxis: { visible: true, range: [0, 100] } },
        legend: { orientation: 'h', y: -0.15, x: 0.5, xanchor: 'center' },
        margin: { t: 55, l: 55, r: 55, b: 55 }
    }), { responsive: true, displayModeBar: false });
}

function renderPlayerShotBreakdown(player) {
    const t = player['通算'];
    const p2Pts = t['2P_成功'] * 2;
    const p3Pts = t['3P_成功'] * 3;
    const ftPts = t['FT_成功'] * 1;
    const p3Att = APP_STATE.rule === 'nba' ? t['3P_NBA_試投'] : t['3P_試投'];
    const p3Pct = APP_STATE.rule === 'nba' ? player['3P%_NBA'] : player['3P%'];

    const traceMade = {
        x: ['2ポイント', '3ポイント', 'フリースロー'],
        y: [t['2P_成功'], t['3P_成功'], t['FT_成功']],
        name: '成功数 (Made)',
        type: 'bar',
        marker: { color: FC_CHART.navy },
        text: [
            `${t['2P_成功']}成功 (${player['2P%'].toFixed(1)}%)<br>計${p2Pts}点`,
            `${t['3P_成功']}成功 (${p3Pct.toFixed(1)}%)<br>計${p3Pts}点`,
            `${t['FT_成功']}成功 (${player['FT%'].toFixed(1)}%)<br>計${ftPts}点`
        ],
        textposition: 'auto'
    };

    const traceMiss = {
        x: ['2ポイント', '3ポイント', 'フリースロー'],
        y: [t['2P_試投'] - t['2P_成功'], p3Att - t['3P_成功'], t['FT_試投'] - t['FT_成功']],
        name: '未決 (Missed)',
        type: 'bar',
        marker: { color: FC_CHART.muted }
    };

    Plotly.newPlot('player-shot-breakdown', [traceMade, traceMiss], fcLayout({
        title: {
            text: `<b>シーズン通算 シュート試投・成功内訳 (総得点: ${t['ポイント']}点)</b><br><span style="font-size:11px;color:#6E7484;">2P得点: ${p2Pts}点 / 3P得点: ${p3Pts}点 / FT得点: ${ftPts}点</span>`,
            font: { size: 15 }
        },
        barmode: 'stack',
        yaxis: { title: '試投本数 (Attempts)', gridcolor: FC_CHART.grid },
        legend: { orientation: 'h', y: -0.15, x: 0.5, xanchor: 'center' },
        margin: { t: 65, l: 50, r: 25, b: 55 }
    }), { responsive: true, displayModeBar: false });
}

function renderPlayerGameTrend(player) {
    const mode = document.getElementById('player-trend-metric').value;
    const logs = player['試合ログ'].filter(g => g['出場フラグ']);

    if (logs.length === 0) {
        Plotly.purge('player-game-trend-chart');
        return;
    }

    const xLabels = logs.map(g => `${g['試合日'].slice(5)}<br>vs ${getTeamNickname(g['対戦相手'])}(${g['勝敗']})`);
    let traces = [];
    let yTitle = '';

    if (mode === 'main') {
        yTitle = 'スタッツ値';
        traces = [
            { x: xLabels, y: logs.map(g => g['ポイント']), name: '得点 (PTS)', type: 'bar', marker: { color: FC_CHART.navy } },
            { x: xLabels, y: logs.map(g => g['トータルリバウンド数']), name: 'リバウンド (TR)', type: 'scatter', mode: 'lines+markers', line: { color: FC_CHART.sage, width: 2.5 } },
            { x: xLabels, y: logs.map(g => g['アシスト数']), name: 'アシスト (AST)', type: 'scatter', mode: 'lines+markers', line: { color: FC_CHART.gold, width: 2.5 } }
        ];
    } else if (mode === 'shooting') {
        yTitle = '成功率 (%)';
        traces = [
            { x: xLabels, y: logs.map(g => g['eFG%']), name: '公式 eFG%', type: 'scatter', mode: 'lines+markers', line: { color: FC_CHART.mutedLine, dash: 'dot', width: 2 } },
            { x: xLabels, y: logs.map(g => g['eFG%_NBA']), name: 'NBAルール eFG%', type: 'scatter', mode: 'lines+markers', line: { color: FC_CHART.rouge, width: 2.5 } },
            { x: xLabels, y: logs.map(g => g['TS%_NBA']), name: 'TS% (NBA)', type: 'scatter', mode: 'lines+markers', line: { color: FC_CHART.navy, width: 2 } }
        ];
    } else {
        yTitle = '指数スコア';
        traces = [
            { x: xLabels, y: logs.map(g => Number(g['W_IMPACT'] || 0)), name: '単試合 WIA+', type: 'bar', marker: { color: FC_CHART.gold } },
            { x: xLabels, y: logs.map(g => g['守備的圧力']), name: '守備的圧力', type: 'scatter', mode: 'lines+markers', line: { color: FC_CHART.navy, width: 2.5 } },
            { x: xLabels, y: logs.map(g => g['攻撃権創出']), name: '攻撃権創出', type: 'scatter', mode: 'lines+markers', line: { color: FC_CHART.sage, width: 2.5 } }
        ];
    }

    Plotly.newPlot('player-game-trend-chart', traces, fcLayout({
        title: { text: `<b>試合別 パフォーマンス推移 (${logs.length}試合)</b>`, font: { size: 15 } },
        yaxis: { title: yTitle, gridcolor: FC_CHART.grid },
        legend: { orientation: 'h', y: -0.22, x: 0.5, xanchor: 'center' },
        margin: { t: 45, l: 50, r: 20, b: 75 }
    }), { responsive: true, displayModeBar: false });
}

function renderPlayerOpponentChart(player) {
    const logs = player['試合ログ'].filter(g => g['出場フラグ']);
    const oppMap = {};
    logs.forEach(g => {
        const opp = getTeamNickname(g['対戦相手']);
        if (!oppMap[opp]) oppMap[opp] = { count: 0, pts: 0, reb: 0, ast: 0, wia: 0 };
        oppMap[opp].count += 1;
        oppMap[opp].pts += g['ポイント'];
        oppMap[opp].reb += g['トータルリバウンド数'];
        oppMap[opp].ast += g['アシスト数'];
        oppMap[opp].wia += Number(g['W_IMPACT'] || 0);
    });

    const opps = Object.keys(oppMap);
    const traces = [
        {
            x: opps,
            y: opps.map(o => oppMap[o].pts / oppMap[o].count),
            name: '平均得点 (PPG)',
            type: 'bar',
            marker: { color: FC_CHART.navy }
        },
        {
            x: opps,
            y: opps.map(o => oppMap[o].wia / oppMap[o].count),
            name: '平均 WIA+',
            type: 'bar',
            marker: { color: FC_CHART.gold }
        },
        {
            x: opps,
            y: opps.map(o => oppMap[o].reb / oppMap[o].count),
            name: '平均リバウンド (RPG)',
            type: 'bar',
            marker: { color: FC_CHART.sage }
        }
    ];

    Plotly.newPlot('player-opponent-chart', traces, fcLayout({
        title: { text: `<b>対戦相手別 平均スタッツ比較</b>`, font: { size: 15 } },
        barmode: 'group',
        yaxis: { gridcolor: FC_CHART.grid },
        legend: { orientation: 'h', y: -0.2, x: 0.5, xanchor: 'center' },
        margin: { t: 55, l: 45, r: 20, b: 65 }
    }), { responsive: true, displayModeBar: false });
}

function sortPlayerGameLogsDesc(logs) {
    const arr = Array.isArray(logs) ? logs : [];
    const toDateKey = (s) => String(s || '').replace(/-/g, '/').trim();
    return arr
        .map((g, idx) => ({ g, idx, dk: toDateKey(g['試合日']) }))
        .sort((a, b) => {
            if (b.dk !== a.dk) return b.dk.localeCompare(a.dk);
            return b.idx - a.idx;
        })
        .map(item => item.g);
}

function renderPlayerGameLogTable(player) {
    const tbody = document.querySelector('#player-gamelog-table tbody');
    tbody.innerHTML = '';

    sortPlayerGameLogsDesc(player['試合ログ']).forEach(g => {
        const tr = document.createElement('tr');
        if (!g['出場フラグ']) {
            tr.style.opacity = '0.5';
        }
        const wlClass = g['勝敗'] === 'W' ? 'wl-w' : 'wl-l';
        const heaveMark = g['ヒーブ除外数'] > 0
            ? `<span class="heave-tag">⚡${g['3ポイント_NBA']} (-${g['ヒーブ除外数']})</span>`
            : g['3ポイント_NBA'];
        const efgVal = APP_STATE.rule === 'nba' ? g['eFG%_NBA'] : g['eFG%'];
        const tsVal = APP_STATE.rule === 'nba' ? g['TS%_NBA'] : g['TS%'];

        const dowInWeek = g['曜日'] ? (g['曜日'] === '日' ? '・<span class="dow-sun">日</span>' : '・' + g['曜日']) : '';
        const weekLabel = g['週'] ? `<small style="color:#64748b; margin-left:4px;">(${g['週']}${dowInWeek})</small>` : '';
        const venueLabel = g['会場名']
            ? `<span class="venue-tag">📍${g['会場名']}${g['開催都市'] ? ` <small style="color:#64748b;">(${g['開催都市']})</small>` : ''}</span>`
            : '<span style="color:#94a3b8;">-</span>';
        const haBadge = g['ホームアウェイ']
            ? `<span class="ha-badge ${g['ホームアウェイ'] === 'HOME' ? 'is-home' : 'is-away'}">${g['ホームアウェイ']}</span>`
            : '';

        tr.innerHTML = `
            <td>${g['試合日']}${weekLabel}</td>
            <td style="text-align:left;">${haBadge}${g['対戦相手']}</td>
            <td style="text-align:center;"><span class="wl-badge ${wlClass}">${g['勝敗']} ${g['スコア']}</span></td>
            <td style="text-align:center;">${g['先発'] ? '★先発' : (g['出場フラグ'] ? '途中出場' : 'ベンチ入り')}</td>
            <td>${g['出場時間']}</td>
            <td style="font-weight:800;">${g['ポイント']}</td>
            <td>${g['2ポイント']} (${g['2P%'].toFixed(0)}%)</td>
            <td>${g['3ポイント']} (${g['3P%'].toFixed(0)}%)</td>
            <td>${heaveMark}</td>
            <td>${g['フリースロー']}</td>
            <td class="highlight-col">${efgVal.toFixed(1)}%</td>
            <td>${tsVal.toFixed(1)}%</td>
            <td>${g['オフェンスリバウンド数']}</td>
            <td>${g['ディフェンスリバウンド数']}</td>
            <td style="font-weight:700;">${g['トータルリバウンド数']}</td>
            <td style="font-weight:700;">${g['アシスト数']}</td>
            <td>${g['スティール数']}</td>
            <td>${g['ブロック数']}</td>
            <td>${g['ターンオーバー数']}</td>
            <td>${g['ファウル数']}</td>
            <td style="font-weight:700;">${g['EFF']}</td>
            <td style="text-align:left;">${venueLabel}</td>
        `;
        tbody.appendChild(tr);
    });
}

// -------------------------------------------------------------------------
// 8. TAB 3: チーム別・リーグ全体の傾向分析
// -------------------------------------------------------------------------
function renderTab3TeamTrends() {
    renderTeamStatsTable();
    renderTeamOffDefChart();
    renderTeamHeatmapChart();
    renderTeamPlayerShareChart();
    renderTeamGameTrendChart();
    renderTeamStarterBenchAndPhysicalSection();
    renderCareerClubRoster();
}

function renderCareerClubRoster() {
    const section = document.getElementById('career-club-section');
    const tabsEl = document.getElementById('career-club-tabs');
    const gridEl = document.getElementById('career-club-grid');
    if (!section || !tabsEl || !gridEl) return;

    if (!CAREER_CLUB_STATE.bound) {
        CAREER_CLUB_STATE.bound = true;
        section.querySelectorAll('.career-club-scope-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const nextScope = btn.dataset.clubScope || 'premier';
                if (CAREER_CLUB_STATE.scope === nextScope) return;
                CAREER_CLUB_STATE.scope = nextScope;
                if ((nextScope === 'premier' || nextScope === 'future') && nextScope !== APP_STATE.league) {
                    applyLeagueDivision(nextScope);
                    syncUrlQuery();
                    if (typeof window.trackGaEvent === 'function') {
                        window.trackGaEvent('division_switch', { league_div: nextScope });
                    }
                    return;
                }
                renderCareerClubRoster();
            });
        });
    }

    // スコープボタンのラベル・状態更新
    syncCareerClubScopeButtons();

    // 対象選手リストの構築
    let pool = [];
    if (CAREER_CLUB_STATE.scope === 'all' && APP_STATE.bundle) {
        const prem = (APP_STATE.bundle.premier?.players || []).map(p => ({ player: p, div: 'P' }));
        const fut = (APP_STATE.bundle.future?.players || []).map(p => ({ player: p, div: 'F' }));
        pool = [...prem, ...fut];
    } else if ((CAREER_CLUB_STATE.scope === 'premier' || CAREER_CLUB_STATE.scope === 'future') && APP_STATE.bundle?.[CAREER_CLUB_STATE.scope]) {
        const tag = CAREER_CLUB_STATE.scope === 'future' ? 'F' : 'P';
        pool = (APP_STATE.bundle[CAREER_CLUB_STATE.scope].players || []).map(p => ({ player: p, div: tag }));
    } else {
        const curTag = APP_STATE.league === 'future' ? 'F' : 'P';
        pool = (APP_STATE.players || []).map(p => ({ player: p, div: curTag }));
    }

    // 各部門・各ティアの該当選手を集計（各選手は最高到達ティアのみ）
    const groupedBySpec = {};
    let legendEntriesCount = 0;
    const legendGroups = [];

    CAREER_CLUB_SPECS.forEach(sp => {
        const tierBuckets = sp.tiers.map(t => ({ tier: t, members: [] }));
        pool.forEach(({ player, div }) => {
            const c = getPlayerCareerTotals(player);
            const val = Number(c[sp.key] || 0);
            const idx = sp.tiers.findIndex(t => val >= t.min);
            if (idx >= 0) {
                tierBuckets[idx].members.push({ player, div, val });
            }
        });
        tierBuckets.forEach(b => {
            b.members.sort((a, b2) => b2.val - a.val || a.player['選手名'].localeCompare(b2.player['選手名'], 'ja'));
        });
        const nonEmpty = tierBuckets.filter(b => b.members.length > 0);
        const totalMembers = nonEmpty.reduce((acc, b) => acc + b.members.length, 0);
        groupedBySpec[sp.key] = { spec: sp, buckets: nonEmpty, totalMembers };

        nonEmpty.forEach(b => {
            if (b.tier.rank === 0) {
                legendEntriesCount += b.members.length;
                legendGroups.push({ spec: sp, tier: b.tier, members: b.members });
            }
        });
    });

    // カテゴリタブ描画
    const tabItems = [
        ...CAREER_CLUB_SPECS.map(sp => ({
            key: sp.key,
            code: sp.cat,
            label: sp.jp,
            count: groupedBySpec[sp.key].totalMembers,
            isLegend: false
        })),
        {
            key: 'legend',
            code: 'LEGEND',
            label: '全部門最高峰',
            count: legendEntriesCount,
            isLegend: true
        }
    ];

    tabsEl.innerHTML = tabItems.map(item => `
        <button type="button"
            class="career-club-tab${CAREER_CLUB_STATE.cat === item.key ? ' active' : ''}${item.isLegend ? ' is-legend-tab' : ''}"
            data-club-cat="${item.key}"
            role="tab"
            aria-selected="${CAREER_CLUB_STATE.cat === item.key ? 'true' : 'false'}">
            <span class="cct-code">${item.code}</span>
            <span class="cct-jp">${item.label}</span>
            <span class="cct-count">${item.count}</span>
        </button>
    `).join('');

    tabsEl.querySelectorAll('.career-club-tab').forEach(btn => {
        btn.addEventListener('click', () => {
            CAREER_CLUB_STATE.cat = btn.dataset.clubCat;
            if (typeof window.trackGaEvent === 'function') {
                window.trackGaEvent('career_club_view', {
                    club_cat: CAREER_CLUB_STATE.cat,
                    club_scope: CAREER_CLUB_STATE.scope
                });
            }
            renderCareerClubRoster();
        });
    });

    // メンバーチップ生成ヘルパー
    const showDivTag = CAREER_CLUB_STATE.scope === 'all';
    const renderMemberChip = (sp, m) => {
        const p = m.player;
        const name = p['選手名'];
        const teamNick = getTeamNickname(p['チーム名']);
        const logo = getTeamLogoHtml(p, 'team-logo-mini');
        const divBadge = showDivTag ? `<span class="cc-div-tag is-${m.div.toLowerCase()}">${m.div}</span>` : '';
        return `
            <button type="button" class="career-club-member-chip" data-club-player="${escapeHtmlStr(name)}" title="${escapeHtmlStr(name)}（${escapeHtmlStr(p['チーム名'])}）公式戦通算 ${m.val.toLocaleString('ja-JP')}${sp.unit}">
                ${logo}
                <span class="cc-m-name">${escapeHtmlStr(name)}</span>
                <span class="cc-m-team">${escapeHtmlStr(teamNick)}</span>
                ${divBadge}
                <span class="cc-m-val">${m.val.toLocaleString('ja-JP')}<small>${sp.shortUnit}</small></span>
            </button>
        `;
    };

    const renderTierCard = (sp, tier, members) => {
        const rankLabel = CAREER_CLUB_RANK_LABELS[tier.rank] || '';
        return `
            <div class="career-club-tier-card ${tier.cls}">
                <div class="career-club-tier-head">
                    <span class="career-ticket-badge ${tier.cls}">
                        <span class="ct-cat">${sp.cat}</span>
                        <span class="ct-val">${tier.min.toLocaleString('ja-JP')}+ <small>${sp.jp}</small></span>
                    </span>
                    <span class="cc-tier-rank">${rankLabel}</span>
                    <span class="cc-tier-count">${members.length}名</span>
                </div>
                <div class="career-club-members">
                    ${members.map(m => renderMemberChip(sp, m)).join('')}
                </div>
            </div>
        `;
    };

    // グリッド本体描画
    if (CAREER_CLUB_STATE.cat === 'legend') {
        if (legendGroups.length === 0) {
            gridEl.innerHTML = `<div class="career-club-empty">該当するレジェンド級達成選手はいません。</div>`;
        } else {
            gridEl.innerHTML = legendGroups.map(g => renderTierCard(g.spec, g.tier, g.members)).join('');
        }
    } else {
        const entry = groupedBySpec[CAREER_CLUB_STATE.cat] || groupedBySpec.pts;
        if (!entry || entry.buckets.length === 0) {
            gridEl.innerHTML = `<div class="career-club-empty">該当する達成選手はいません。</div>`;
        } else {
            gridEl.innerHTML = entry.buckets.map(b => renderTierCard(entry.spec, b.tier, b.members)).join('');
        }
    }

    gridEl.querySelectorAll('.career-club-member-chip').forEach(btn => {
        btn.addEventListener('click', () => {
            const pName = btn.dataset.clubPlayer;
            if (pName) jumpToPlayerAcrossDivisions(pName);
        });
    });
}

function renderTeamStatsTable() {
    const tbody = document.querySelector('#team-stats-table tbody');
    tbody.innerHTML = '';

    const sortKey = APP_STATE.teamSortKey || '勝率';
    const asc = APP_STATE.teamSortAsc;

    const getTeamSortVal = (t, key) => {
        if (key === 'eFG%') return APP_STATE.rule === 'nba' ? t['eFG%_NBA'] : t['eFG%'];
        if (key === 'TS%') return APP_STATE.rule === 'nba' ? t['TS%_NBA'] : t['TS%'];
        return Number(t[key] || 0);
    };

    const sortedTeams = [...APP_STATE.teams].sort((a, b) => {
        if (sortKey === 'チーム名') {
            return asc
                ? a['チーム名'].localeCompare(b['チーム名'], 'ja')
                : b['チーム名'].localeCompare(a['チーム名'], 'ja');
        }
        const va = getTeamSortVal(a, sortKey);
        const vb = getTeamSortVal(b, sortKey);
        if (va !== vb) {
            return asc ? va - vb : vb - va;
        }
        // 同値の場合は得失点差でタイブレーク
        return b['得失点差'] - a['得失点差'];
    });

    const cellClass = (k) => (sortKey === k ? ' class="highlight-col"' : '');

    sortedTeams.forEach((t, i) => {
        const tr = document.createElement('tr');
        const diffSign = t['得失点差'] > 0 ? `+${t['得失点差'].toFixed(1)}` : t['得失点差'].toFixed(1);
        const diffClass = t['得失点差'] >= 0 ? 'diff-pos' : 'diff-neg';
        const diffHighlight = sortKey === '得失点差' ? ' highlight-col' : '';
        const efgVal = APP_STATE.rule === 'nba' ? t['eFG%_NBA'] : t['eFG%'];
        const tsVal = APP_STATE.rule === 'nba' ? t['TS%_NBA'] : t['TS%'];

        tr.innerHTML = `
            <td style="text-align:center; font-weight:800;">${i + 1}</td>
            <td style="text-align:left; font-weight:700;"${cellClass('チーム名')}>${getTeamLogoHtml(t, 'team-logo-inline')}<span class="tp-team-trigger" data-tp-team="${escapeHtmlStr(t['チーム名'])}" data-tp-div="${escapeHtmlStr(APP_STATE.league)}" title="${escapeHtmlStr(normalizeTeamDisplayText(t['チーム名']))} のチーム紹介を見る">${escapeHtmlStr(normalizeTeamDisplayText(t['チーム名']))}</span></td>
            <td style="text-align:center;"${cellClass('試合数')}>${t['試合数']}</td>
            <td style="text-align:center; font-weight:700;"${cellClass('勝利')}>${t['勝利']}勝 ${t['敗戦']}敗</td>
            <td${cellClass('勝率')}>${t['勝率'].toFixed(1)}%</td>
            <td style="font-weight:700;"${cellClass('得点')}>${t['得点'].toFixed(1)}</td>
            <td${cellClass('失点')}>${t['失点'].toFixed(1)}</td>
            <td class="${diffClass}${diffHighlight}">${diffSign}</td>
            <td${cellClass('2P%')}>${t['2P%'].toFixed(1)}%</td>
            <td${cellClass('3P%')}>${t['3P%'].toFixed(1)}%</td>
            <td${cellClass('3P%_NBA')}>${t['3P%_NBA'].toFixed(1)}% <small>(+${t['3P%_diff'].toFixed(2)}%)</small></td>
            <td${cellClass('FT%')}>${t['FT%'].toFixed(1)}%</td>
            <td${cellClass('eFG%')}>${efgVal.toFixed(1)}%</td>
            <td${cellClass('TS%')}>${tsVal.toFixed(1)}%</td>
            <td${cellClass('オフェンスリバウンド数')}>${t['オフェンスリバウンド数'].toFixed(1)}</td>
            <td${cellClass('ディフェンスリバウンド数')}>${t['ディフェンスリバウンド数'].toFixed(1)}</td>
            <td${cellClass('トータルリバウンド数')}>${t['トータルリバウンド数'].toFixed(1)}</td>
            <td${cellClass('アシスト数')}>${t['アシスト数'].toFixed(1)}</td>
            <td${cellClass('スティール数')}>${t['スティール数'].toFixed(1)}</td>
            <td${cellClass('ブロック数')}>${t['ブロック数'].toFixed(1)}</td>
            <td${cellClass('ターンオーバー数')}>${t['ターンオーバー数'].toFixed(1)}</td>
            <td${cellClass('攻撃権創出')}>${t['攻撃権創出'].toFixed(1)}</td>
            <td${cellClass('守備的圧力')}>${t['守備的圧力'].toFixed(1)}</td>
            <td${cellClass('堅実性')}>${t['堅実性'].toFixed(2)}</td>
        `;
        tbody.appendChild(tr);
    });
}

function renderTeamOffDefChart() {
    const teams = APP_STATE.teams;
    if (teams.length === 0) return;

    const avgOff = teams.reduce((s, t) => s + t['得点'], 0) / teams.length;
    const avgDef = teams.reduce((s, t) => s + t['失点'], 0) / teams.length;

    const trace = {
        x: teams.map(t => t['得点']),
        y: teams.map(t => t['失点']),
        text: teams.map(t => `${getTeamNickname(t['チーム名'])}<br>(${t['勝利']}勝${t['敗戦']}敗)`),
        mode: 'markers+text',
        textposition: 'top center',
        marker: {
            size: teams.map(t => 14 + t['勝利'] * 3.5),
            color: teams.map(t => TEAM_COLORS[t['チーム名']] || FC_CHART.navy),
            line: { width: 2, color: '#ffffff' }
        },
        hovertemplate: '<b>%{text}</b><br>平均得点: %{x:.1f}点<br>平均失点: %{y:.1f}点<extra></extra>'
    };

    Plotly.newPlot('team-off-def-chart', [trace], fcLayout({
        title: {
            text: `<b>チーム攻守マトリクス (平均得点 × 平均失点)</b><br><span style="font-size:11px;color:#6E7484;">※Y軸は上が少失点（高守備力）、右上が攻守ともに優れたチーム</span>`,
            font: { size: 15 }
        },
        xaxis: { title: '平均得点 (PPG) → 高いほど攻撃力◎', gridcolor: FC_CHART.grid },
        yaxis: { title: '平均失点 (OPP PPG) → 上に行くほど守備力◎', autorange: 'reversed', gridcolor: FC_CHART.grid },
        shapes: [
            { type: 'line', x0: avgOff, x1: avgOff, y0: 0, y1: 1, yref: 'paper', line: { color: FC_CHART.mutedLine, dash: 'dash' } },
            { type: 'line', x0: 0, x1: 1, xref: 'paper', y0: avgDef, y1: avgDef, line: { color: FC_CHART.mutedLine, dash: 'dash' } }
        ],
        margin: { t: 65, l: 60, r: 30, b: 50 }
    }), { responsive: true, displayModeBar: false });
}

function renderTeamHeatmapChart() {
    const teams = APP_STATE.teams;
    if (teams.length === 0) return;

    const metrics = [
        { key: '得点', label: '得点', invert: false },
        { key: '失点', label: '少失点(守備)', invert: true },
        { key: getRuleKey('eFG%'), label: 'eFG%', invert: false },
        { key: getRuleKey('3P%'), label: '3P%', invert: false },
        { key: '2P%', label: '2P%', invert: false },
        { key: 'トータルリバウンド数', label: 'リバウンド', invert: false },
        { key: 'アシスト数', label: 'アシスト', invert: false },
        { key: '攻撃権創出', label: '攻撃権創出', invert: false },
        { key: '守備的圧力', label: '守備的圧力', invert: false },
        { key: '堅実性', label: '堅実性', invert: false }
    ];

    const yLabels = teams.map(t => getTeamNickname(t['チーム名']));
    const xLabels = metrics.map(m => m.label);

    // Zスコア計算
    const zMatrix = teams.map(() => []);
    const textMatrix = teams.map(() => []);

    metrics.forEach((m) => {
        const vals = teams.map(t => Number(t[m.key] || 0));
        const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
        const std = Math.sqrt(vals.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / vals.length) || 1;

        teams.forEach((t, tIdx) => {
            const raw = Number(t[m.key] || 0);
            let z = (raw - mean) / std;
            if (m.invert) z = -z;
            zMatrix[tIdx].push(Number(z.toFixed(2)));
            textMatrix[tIdx].push(raw.toFixed(1));
        });
    });

    Plotly.newPlot('team-heatmap-chart', [{
        z: zMatrix,
        x: xLabels,
        y: yLabels,
        text: textMatrix,
        texttemplate: '%{text}',
        type: 'heatmap',
        colorscale: FC_CHART.heatmapScale,
        zmid: 0,
        colorbar: { title: '偏差(Z)', tickfont: { color: FC_CHART.inkMuted, size: 10 } },
        hovertemplate: '<b>%{y}</b> - %{x}<br>実数値: %{text} (Zスコア: %{z})<extra></extra>'
    }], fcLayout({
        title: {
            text: `<b>チーム特性ヒートマップ (リーグ内相対評価 Zスコア)</b><br><span style="font-size:11px;color:#6E7484;">ルージュが濃いほどリーグ平均より高い傾向、マリン紺は控えめな傾向（チーム戦術の違いを含みます）</span>`,
            font: { size: 15 }
        },
        margin: { t: 65, l: 130, r: 20, b: 60 }
    }), { responsive: true, displayModeBar: false });
}

function renderTeamPlayerShareChart() {
    const metricKey = document.getElementById('team-share-metric').value;
    const metricLabel = document.getElementById('team-share-metric').selectedOptions[0].text;
    const teams = APP_STATE.teams.map(t => t['チーム名']);

    // 各チームの上位5名＋「その他」に分類してスタックバーを作成
    const ranks = [0, 1, 2, 3, 4];
    const traces = ranks.map(rIdx => {
        const yVals = [];
        const texts = [];
        teams.forEach(teamName => {
            const tPlayers = APP_STATE.players
                .filter(p => p['チーム名'] === teamName)
                .sort((a, b) => (b['通算'][metricKey] || 0) - (a['通算'][metricKey] || 0));
            const p = tPlayers[rIdx];
            if (p) {
                yVals.push(p['通算'][metricKey] || 0);
                texts.push(`${p['選手名']} (${Math.round(p['通算'][metricKey] || 0)})`);
            } else {
                yVals.push(0);
                texts.push('');
            }
        });
        return {
            x: teams.map(t => getTeamNickname(t)),
            y: yVals,
            text: texts,
            textposition: 'inside',
            name: `チーム内 ${rIdx + 1}位`,
            type: 'bar',
            marker: { color: PALETTE[rIdx] },
            hovertemplate: '<b>%{x}</b><br>%{text}<extra></extra>'
        };
    });

    // 6位以下合計
    const otherY = [];
    teams.forEach(teamName => {
        const tPlayers = APP_STATE.players
            .filter(p => p['チーム名'] === teamName)
            .sort((a, b) => (b['通算'][metricKey] || 0) - (a['通算'][metricKey] || 0));
        const restSum = tPlayers.slice(5).reduce((s, p) => s + (p['通算'][metricKey] || 0), 0);
        otherY.push(Math.round(restSum));
    });
    traces.push({
        x: teams.map(t => getTeamNickname(t)),
        y: otherY,
        name: '6位以下合計 (ベンチ層)',
        type: 'bar',
        marker: { color: FC_CHART.muted }
    });

    Plotly.newPlot('team-player-share-chart', traces, fcLayout({
        title: { text: `<b>チーム別 主力選手シェア比較: ${metricLabel}</b>`, font: { size: 15 } },
        barmode: 'stack',
        yaxis: { title: 'シーズン通算値', gridcolor: FC_CHART.grid },
        legend: { orientation: 'h', y: -0.2, x: 0.5, xanchor: 'center' },
        margin: { t: 50, l: 55, r: 20, b: 65 }
    }), { responsive: true, displayModeBar: false });
}

function renderTeamGameTrendChart() {
    const teamName = document.getElementById('team-game-log-select').value;
    const teamObj = APP_STATE.teams.find(t => t['チーム名'] === teamName);
    if (!teamObj) return;

    const logs = teamObj['試合ログ'];
    const xLabels = logs.map(g => `${g['試合日'].slice(5)}<br>vs ${getTeamNickname(g['対戦相手'])}(${g['勝敗']})`);

    const traces = [
        {
            x: xLabels,
            y: logs.map(g => g['得点']),
            name: '自チーム得点',
            type: 'bar',
            marker: { color: FC_CHART.navy }
        },
        {
            x: xLabels,
            y: logs.map(g => g['失点']),
            name: '相手得点(失点)',
            type: 'bar',
            marker: { color: FC_CHART.muted }
        },
        {
            x: xLabels,
            y: logs.map(g => APP_STATE.rule === 'nba' ? g['eFG%_NBA'] : g['eFG%']),
            name: 'チーム eFG%',
            yaxis: 'y2',
            type: 'scatter',
            mode: 'lines+markers',
            line: { color: FC_CHART.rouge, width: 2.5 }
        }
    ];

    Plotly.newPlot('team-game-trend-chart', traces, fcLayout({
        title: { text: `<b>${getTeamNickname(teamName)} 試合別スコア＆シュート効率推移</b>`, font: { size: 15 } },
        barmode: 'group',
        yaxis: { title: '得点', gridcolor: FC_CHART.grid },
        yaxis2: { title: 'eFG% (%)', overlaying: 'y', side: 'right', range: [20, 80], showgrid: false },
        legend: { orientation: 'h', y: -0.22, x: 0.5, xanchor: 'center' },
        margin: { t: 50, l: 50, r: 50, b: 75 }
    }), { responsive: true, displayModeBar: false });
}

// -------------------------------------------------------------------------
// 9. TAB 4: NBAルール（ヒーブ除外）特化分析
// -------------------------------------------------------------------------
function renderNbaTab() {
    const heavePlayers = APP_STATE.players
        .filter(p => (p['通算']?.['ヒーブ除外数'] || 0) > 0)
        .sort((a, b) => b['3P%_diff'] - a['3P%_diff']);

    const totalHeaves = heavePlayers.reduce((s, p) => s + p['通算']['ヒーブ除外数'], 0);
    const avg3PBoost = heavePlayers.length > 0
        ? (heavePlayers.reduce((s, p) => s + p['3P%_diff'], 0) / heavePlayers.length).toFixed(2)
        : '0.00';
    const maxBoostPlayer = heavePlayers[0];

    // サマリーKPI
    const kpiBox = document.getElementById('nba-summary-stats');
    kpiBox.innerHTML = `
        <div class="nba-mini-box">
            <div class="nm-label">ヒーブ除外 発生件数</div>
            <div class="nm-val">${APP_STATE.heaveEvents.length}試合 / 計${totalHeaves}本</div>
        </div>
        <div class="nba-mini-box">
            <div class="nm-label">対象選手数</div>
            <div class="nm-val">${heavePlayers.length}名</div>
        </div>
        <div class="nba-mini-box">
            <div class="nm-label">対象選手の平均3P%改善幅</div>
            <div class="nm-val">+${avg3PBoost}%</div>
        </div>
        <div class="nba-mini-box">
            <div class="nm-label">最大3P%上昇選手</div>
            <div class="nm-val">${maxBoostPlayer ? `${maxBoostPlayer['選手名']} (+${maxBoostPlayer['3P%_diff'].toFixed(1)}%)` : '-'}</div>
        </div>
    `;

    // 1. 選手別 Before/After チャート
    const metric = document.getElementById('nba-impact-metric').value;
    const nbaKey = `${metric}_NBA`;
    const diffKey = `${metric}_diff`;

    const sortedForChart = [...heavePlayers].sort((a, b) => b[diffKey] - a[diffKey]);
    const names = sortedForChart.map(p => p['選手名']);

    Plotly.newPlot('nba-player-impact-chart', [
        {
            x: names,
            y: sortedForChart.map(p => p[metric]),
            name: `Wリーグ公式 (${metric})`,
            type: 'bar',
            marker: { color: FC_CHART.muted }
        },
        {
            x: names,
            y: sortedForChart.map(p => p[nbaKey]),
            name: `NBAルール適用 (${metric})`,
            type: 'bar',
            marker: { color: FC_CHART.rouge },
            text: sortedForChart.map(p => `+${p[diffKey].toFixed(1)}%`),
            textposition: 'outside'
        }
    ], fcLayout({
        title: { text: `<b>ヒーブ試投選手の ${metric} 変化 (公式 vs NBAルール)</b>`, font: { size: 15 } },
        barmode: 'group',
        yaxis: { title: `${metric} (%)`, gridcolor: FC_CHART.grid },
        legend: { orientation: 'h', y: -0.25, x: 0.5, xanchor: 'center' },
        margin: { t: 55, l: 50, r: 20, b: 85 }
    }), { responsive: true, displayModeBar: false });

    // 2. チーム別 ヒーブ本数 & 3P%上昇幅チャート
    const sortedTeams = [...APP_STATE.teams].sort((a, b) => b['ヒーブ除外数_合計'] - a['ヒーブ除外数_合計']);
    Plotly.newPlot('nba-team-impact-chart', [
        {
            x: sortedTeams.map(t => getTeamNickname(t['チーム名'])),
            y: sortedTeams.map(t => t['ヒーブ除外数_合計']),
            name: 'ヒーブ除外本数 (計)',
            type: 'bar',
            marker: { color: FC_CHART.gold }
        },
        {
            x: sortedTeams.map(t => getTeamNickname(t['チーム名'])),
            y: sortedTeams.map(t => t['3P%_diff']),
            name: 'チーム3P% 上昇幅 (%)',
            yaxis: 'y2',
            type: 'scatter',
            mode: 'lines+markers',
            line: { color: FC_CHART.navy, width: 2.5 }
        }
    ], fcLayout({
        title: { text: `<b>チーム別 ヒーブ試投数とチーム3P%への影響</b>`, font: { size: 15 } },
        yaxis: { title: 'ヒーブ除外本数 (本)', gridcolor: FC_CHART.grid },
        yaxis2: { title: '3P% 上昇幅 (+%)', overlaying: 'y', side: 'right', showgrid: false },
        legend: { orientation: 'h', y: -0.25, x: 0.5, xanchor: 'center' },
        margin: { t: 55, l: 50, r: 50, b: 85 }
    }), { responsive: true, displayModeBar: false });

    // 3. 選手別 シーズン通算ヒーブ比較テーブル（ヒーブ除外本数が多い順、同数は3P%上昇幅順）
    const summaryTbody = document.querySelector('#nba-player-summary-table tbody');
    summaryTbody.innerHTML = '';
    const sortedForTable = [...heavePlayers].sort((a, b) => {
        const diffCount = (b['通算']?.['ヒーブ除外数'] || 0) - (a['通算']?.['ヒーブ除外数'] || 0);
        if (diffCount !== 0) return diffCount;
        return b['3P%_diff'] - a['3P%_diff'];
    });
    sortedForTable.forEach(p => {
        const t = p['通算'];
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><a class="player-link" data-player="${p['選手名']}">#${p['背番号']} ${p['選手名']}</a></td>
            <td style="text-align:left;">${normalizeTeamDisplayText(p['チーム名'])}</td>
            <td style="text-align:center;">${p['出場試合数']}</td>
            <td style="text-align:center;"><span class="heave-tag">-${t['ヒーブ除外数']}本</span></td>
            <td style="text-align:center;">${t['3P_成功']}-${t['3P_試投']}</td>
            <td style="text-align:center; font-weight:700;">${t['3P_NBA_成功']}-${t['3P_NBA_試投']}</td>
            <td>${p['3P%'].toFixed(1)}%</td>
            <td style="font-weight:700;">${p['3P%_NBA'].toFixed(1)}%</td>
            <td class="diff-pos">+${p['3P%_diff'].toFixed(2)}%</td>
            <td>${p['eFG%'].toFixed(1)}%</td>
            <td style="font-weight:700;">${p['eFG%_NBA'].toFixed(1)}%</td>
            <td class="diff-pos">+${p['eFG%_diff'].toFixed(2)}%</td>
            <td class="diff-pos">+${p['TS%_diff'].toFixed(2)}%</td>
        `;
        tr.querySelector('.player-link').addEventListener('click', () => jumpToPlayerDetail(p['選手名']));
        summaryTbody.appendChild(tr);
    });

    // 4. 全19件のヒーブ発生試合レコードテーブル
    const eventsTbody = document.querySelector('#nba-heave-events-table tbody');
    eventsTbody.innerHTML = '';
    APP_STATE.heaveEvents.forEach(ev => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${ev['試合日']}</td>
            <td style="text-align:left;">${normalizeTeamDisplayText(ev['チーム名'])}</td>
            <td style="text-align:left;">${normalizeTeamDisplayText(ev['対戦相手'])}</td>
            <td style="text-align:center;">#${ev['背番号']}</td>
            <td style="text-align:left;"><a class="player-link" data-player="${ev['選手名']}">${ev['選手名']}</a></td>
            <td>${ev['出場時間']}</td>
            <td>${ev['ポイント']}</td>
            <td style="text-align:center;">${ev['3ポイント_通常']}</td>
            <td style="text-align:center; font-weight:700;">${ev['3ポイント_NBA']}</td>
            <td style="text-align:center;"><span class="heave-tag">-${ev['ヒーブ除外数']}本</span></td>
            <td>${ev['3P%_通常'].toFixed(1)}% → <b class="diff-pos">${ev['3P%_NBA'].toFixed(1)}%</b></td>
            <td>${ev['eFG%_通常'].toFixed(1)}% → <b class="diff-pos">${ev['eFG%_NBA'].toFixed(1)}%</b></td>
        `;
        tr.querySelector('.player-link').addEventListener('click', () => jumpToPlayerDetail(ev['選手名']));
        eventsTbody.appendChild(tr);
    });
}

// -------------------------------------------------------------------------
// 10. ブラウザ上でのCSV直接読込・再集計機能 (Python不要で任意のCSVを即分析)
// -------------------------------------------------------------------------
function handleCsvUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const text = e.target.result;
            const bundle = parseAndAggregateCsvInBrowser(text, file.name);
            hydrateBundle(bundle, file.name);
        } catch (err) {
            console.error(err);
            alert('CSVの解析中にエラーが発生しました: ' + err.message);
        }
    };
    reader.readAsText(file, 'utf-8');
}

function parseAndAggregateCsvInBrowser(csvText, fileName) {
    const lines = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter(l => l.trim().length > 0);
    if (lines.length < 2) throw new Error('CSVデータが空です');

    const headers = lines[0].split(',').map(h => h.trim());
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',');
        if (cols.length < headers.length) continue;
        const obj = {};
        headers.forEach((h, idx) => { obj[h] = (cols[idx] || '').trim(); });
        if (!obj['選手名'] || obj['選手名'] === '0' || obj['選手名'].includes('例:')) continue;
        rows.push(obj);
    }

    const parseMin = (s) => {
        if (!s || !s.includes(':')) return 0;
        const [m, sec] = s.split(':').map(Number);
        return (m || 0) + (sec || 0) / 60.0;
    };
    const parseMA = (s) => {
        if (!s || !s.includes('-')) return [0, 0];
        const [m, a] = s.split('-').map(Number);
        return [m || 0, a || 0];
    };
    const pct = (m, a) => a > 0 ? Number(((m / a) * 100).toFixed(2)) : 0;
    const efg = (fgm, fg3m, fga) => fga > 0 ? Number((((fgm + 0.5 * fg3m) / fga) * 100).toFixed(2)) : 0;
    const ts = (pts, fga, fta) => (fga + 0.44 * fta) > 0 ? Number(((pts / (2 * (fga + 0.44 * fta))) * 100).toFixed(2)) : 0;

    // チーム試合得点マップ
    const gameTeamPts = {};
    rows.forEach(r => {
        const key = `${r['試合日']}__${r['チーム名']}`;
        gameTeamPts[key] = (gameTeamPts[key] || 0) + (parseInt(r['ポイント'], 10) || 0);
    });

    const playerGroups = {};
    const teamGroups = {};
    const heaveEvents = [];

    rows.forEach(r => {
        const pKey = `${r['チーム名']}__${r['選手名']}`;
        if (!playerGroups[pKey]) playerGroups[pKey] = [];
        playerGroups[pKey].push(r);

        if (!teamGroups[r['チーム名']]) teamGroups[r['チーム名']] = [];
        teamGroups[r['チーム名']].push(r);
    });

    const playersList = Object.values(playerGroups).map(group => {
        group.sort((a, b) => a['試合日'].localeCompare(b['試合日']));
        const last = group[group.length - 1];
        const teamName = last['チーム名'];
        const playerName = last['選手名'];
        const numberStr = last['背番号'].replace('*', '');

        let gp = 0, gs = 0;
        let totPts = 0, totMin = 0, totOr = 0, totDr = 0, totTr = 0, totAst = 0, totStl = 0, totBlk = 0, totTo = 0, totPf = 0, totEff = 0;
        let tot2pm = 0, tot2pa = 0, tot3pm = 0, tot3pa = 0, tot3pmNba = 0, tot3paNba = 0, totFtm = 0, totFta = 0, totHeaves = 0;

        const gameLogs = group.map(r => {
            const minVal = parseMin(r['出場時間']);
            const played = minVal > 0;
            const starter = r['背番号'].startsWith('*');
            const [m2, a2] = parseMA(r['2ポイント']);
            const [m3, a3] = parseMA(r['3ポイント']);
            const [m3n, a3n] = r['3ポイント(NBAルール)'] ? parseMA(r['3ポイント(NBAルール)']) : [m3, a3];
            const [mft, aft] = parseMA(r['フリースロー']);
            const pts = parseInt(r['ポイント'], 10) || 0;
            const or = parseInt(r['オフェンスリバウンド数'], 10) || 0;
            const dr = parseInt(r['ディフェンスリバウンド数'], 10) || 0;
            const tr = parseInt(r['トータルリバウンド数'], 10) || 0;
            const ast = parseInt(r['アシスト数'], 10) || 0;
            const stl = parseInt(r['スティール数'], 10) || 0;
            const blk = parseInt(r['ブロック数'], 10) || 0;
            const to = parseInt(r['ターンオーバー数'], 10) || 0;
            const pf = parseInt(r['ファウル数'], 10) || 0;
            const fga = a2 + a3, fgm = m2 + m3;
            const fgaNba = a2 + a3n, fgmNba = m2 + m3n;
            const heave = Math.max(a3 - a3n, 0);
            const effVal = pts + tr + ast + stl + blk - (fga - fgm) - (aft - mft) - to;

            const tPts = gameTeamPts[`${r['試合日']}__${r['チーム名']}`] || 0;
            const oPts = gameTeamPts[`${r['試合日']}__${r['対戦相手']}`] || 0;
            const wl = tPts > oPts ? 'W' : (tPts < oPts ? 'L' : 'D');

            if (heave > 0) {
                heaveEvents.push({
                    '試合日': r['試合日'], 'チーム名': teamName, '対戦相手': r['対戦相手'],
                    '背番号': numberStr, '選手名': playerName, 'ポイント': pts, '出場時間': r['出場時間'],
                    '3ポイント_通常': r['3ポイント'], '3ポイント_NBA': r['3ポイント(NBAルール)'],
                    'ヒーブ除外数': heave,
                    '3P%_通常': pct(m3, a3), '3P%_NBA': pct(m3n, a3n),
                    'eFG%_通常': efg(fgm, m3, fga), 'eFG%_NBA': efg(fgmNba, m3n, fgaNba)
                });
            }

            if (played) {
                gp++;
                if (starter) gs++;
                totPts += pts; totMin += minVal; totOr += or; totDr += dr; totTr += tr;
                totAst += ast; totStl += stl; totBlk += blk; totTo += to; totPf += pf; totEff += effVal;
                tot2pm += m2; tot2pa += a2; tot3pm += m3; tot3pa += a3;
                tot3pmNba += m3n; tot3paNba += a3n; totFtm += mft; totFta += aft; totHeaves += heave;
            }

            return {
                '試合日': r['試合日'], '対戦相手': r['対戦相手'], '勝敗': wl, 'スコア': `${tPts}-${oPts}`,
                '先発': starter, '出場フラグ': played, '出場時間': r['出場時間'], '出場時間_分': Number(minVal.toFixed(2)),
                'ポイント': pts, '2ポイント': r['2ポイント'], '3ポイント': r['3ポイント'],
                '3ポイント_NBA': r['3ポイント(NBAルール)'] || r['3ポイント'], 'フリースロー': r['フリースロー'],
                '2P%': pct(m2, a2), '3P%': pct(m3, a3), '3P%_NBA': pct(m3n, a3n), 'FT%': pct(mft, aft),
                'eFG%': efg(fgm, m3, fga), 'eFG%_NBA': efg(fgmNba, m3n, fgaNba),
                'TS%': ts(pts, fga, aft), 'TS%_NBA': ts(pts, fgaNba, aft), 'ヒーブ除外数': heave,
                'オフェンスリバウンド数': or, 'ディフェンスリバウンド数': dr, 'トータルリバウンド数': tr,
                'アシスト数': ast, 'スティール数': stl, 'ブロック数': blk, 'Stocks': stl + blk,
                'ターンオーバー数': to, 'ファウル数': pf,
                '攻撃権創出': or + stl, '守備的圧力': dr + 2 * (stl + blk),
                '堅実性': Number(((pts + tr + ast) / Math.max(to, 1)).toFixed(2)), 'EFF': effVal
            };
        });

        const d = gp > 0 ? gp : 1;
        const totFga = tot2pa + tot3pa, totFgm = tot2pm + tot3pm;
        const totFgaNba = tot2pa + tot3paNba, totFgmNba = tot2pm + tot3pmNba;
        const totStocks = totStl + totBlk;
        const p3 = pct(tot3pm, tot3pa), p3n = pct(tot3pmNba, tot3paNba);
        const ef = efg(totFgm, tot3pm, totFga), efn = efg(totFgmNba, tot3pmNba, totFgaNba);
        const tsv = ts(totPts, totFga, totFta), tsn = ts(totPts, totFgaNba, totFta);

        return {
            '選手名': playerName, 'チーム名': teamName, '背番号': numberStr,
            '出場試合数': gp, '先発試合数': gs, 'ベンチ入り試合数': group.length,
            'ポイント': gp ? Number((totPts / d).toFixed(2)) : 0,
            '出場時間_分': gp ? Number((totMin / d).toFixed(2)) : 0,
            'オフェンスリバウンド数': gp ? Number((totOr / d).toFixed(2)) : 0,
            'ディフェンスリバウンド数': gp ? Number((totDr / d).toFixed(2)) : 0,
            'トータルリバウンド数': gp ? Number((totTr / d).toFixed(2)) : 0,
            'アシスト数': gp ? Number((totAst / d).toFixed(2)) : 0,
            'スティール数': gp ? Number((totStl / d).toFixed(2)) : 0,
            'ブロック数': gp ? Number((totBlk / d).toFixed(2)) : 0,
            'Stocks': gp ? Number((totStocks / d).toFixed(2)) : 0,
            'ターンオーバー数': gp ? Number((totTo / d).toFixed(2)) : 0,
            'ファウル数': gp ? Number((totPf / d).toFixed(2)) : 0,
            'EFF': gp ? Number((totEff / d).toFixed(2)) : 0,
            'PTS_per40': totMin > 0 ? Number(((totPts / totMin) * 40).toFixed(2)) : 0,
            'AST_TO': gp ? Number((totAst / Math.max(totTo, 1)).toFixed(2)) : 0,
            '2P%': pct(tot2pm, tot2pa), '3P%': p3, '3P%_NBA': p3n, '3P%_diff': Number((p3n - p3).toFixed(2)),
            'FT%': pct(totFtm, totFta), 'FG%': pct(totFgm, totFga), 'FG%_NBA': pct(totFgmNba, totFgaNba),
            'eFG%': ef, 'eFG%_NBA': efn, 'eFG%_diff': Number((efn - ef).toFixed(2)),
            'TS%': tsv, 'TS%_NBA': tsn, 'TS%_diff': Number((tsn - tsv).toFixed(2)),
            '攻撃権創出': gp ? Number(((totOr + totStl) / d).toFixed(2)) : 0,
            '守備的圧力': gp ? Number(((totDr + 2 * totStocks) / d).toFixed(2)) : 0,
            '堅実性': gp ? Number(((totPts + totTr + totAst) / Math.max(totTo, 1)).toFixed(2)) : 0,
            '通算': {
                'ポイント': totPts, '出場時間_分': Number(totMin.toFixed(2)),
                'オフェンスリバウンド数': totOr, 'ディフェンスリバウンド数': totDr, 'トータルリバウンド数': totTr,
                'アシスト数': totAst, 'スティール数': totStl, 'ブロック数': totBlk, 'Stocks': totStocks,
                'ターンオーバー数': totTo, 'ファウル数': totPf, 'EFF': totEff,
                '2P_成功': tot2pm, '2P_試投': tot2pa, '3P_成功': tot3pm, '3P_試投': tot3pa,
                '3P_NBA_成功': tot3pmNba, '3P_NBA_試投': tot3paNba, 'FT_成功': totFtm, 'FT_試投': totFta,
                'FGA': totFga, 'FGM': totFgm, 'FGA_NBA': totFgaNba, 'FGM_NBA': totFgmNba,
                'ヒーブ除外数': totHeaves, '攻撃権創出': totOr + totStl, '守備的圧力': totDr + 2 * totStocks
            },
            '試合ログ': gameLogs
        };
    });

    // チーム集計
    const teamsList = Object.entries(teamGroups).map(([teamName, tRows]) => {
        const dates = [...new Set(tRows.map(r => r['試合日']))].sort();
        const tGames = dates.length;
        let wins = 0, losses = 0, oppPtsTotal = 0;
        let totPts = 0, totOr = 0, totDr = 0, totTr = 0, totAst = 0, totStl = 0, totBlk = 0, totTo = 0, totPf = 0;
        let tot2pm = 0, tot2pa = 0, tot3pm = 0, tot3pa = 0, tot3pmNba = 0, tot3paNba = 0, totFtm = 0, totFta = 0, totHeaves = 0;

        const teamGameLogs = dates.map(d => {
            const gRows = tRows.filter(r => r['試合日'] === d);
            const oppName = gRows[0]['対戦相手'];
            const tPts = gameTeamPts[`${d}__${teamName}`] || 0;
            const oPts = gameTeamPts[`${d}__${oppName}`] || 0;
            oppPtsTotal += oPts;
            if (tPts > oPts) wins++; else if (tPts < oPts) losses++;

            let g2m = 0, g2a = 0, g3m = 0, g3a = 0, g3mn = 0, g3an = 0, gftm = 0, gfta = 0, gh = 0;
            gRows.forEach(r => {
                const [m2, a2] = parseMA(r['2ポイント']);
                const [m3, a3] = parseMA(r['3ポイント']);
                const [m3n, a3n] = r['3ポイント(NBAルール)'] ? parseMA(r['3ポイント(NBAルール)']) : [m3, a3];
                const [mft, aft] = parseMA(r['フリースロー']);
                g2m += m2; g2a += a2; g3m += m3; g3a += a3; g3mn += m3n; g3an += a3n; gftm += mft; gfta += aft;
                gh += Math.max(a3 - a3n, 0);
                totPts += parseInt(r['ポイント'], 10) || 0;
                totOr += parseInt(r['オフェンスリバウンド数'], 10) || 0;
                totDr += parseInt(r['ディフェンスリバウンド数'], 10) || 0;
                totTr += parseInt(r['トータルリバウンド数'], 10) || 0;
                totAst += parseInt(r['アシスト数'], 10) || 0;
                totStl += parseInt(r['スティール数'], 10) || 0;
                totBlk += parseInt(r['ブロック数'], 10) || 0;
                totTo += parseInt(r['ターンオーバー数'], 10) || 0;
                totPf += parseInt(r['ファウル数'], 10) || 0;
            });
            tot2pm += g2m; tot2pa += g2a; tot3pm += g3m; tot3pa += g3a;
            tot3pmNba += g3mn; tot3paNba += g3an; totFtm += gftm; totFta += gfta; totHeaves += gh;

            return {
                '試合日': d, '対戦相手': oppName, '勝敗': tPts > oPts ? 'W' : 'L',
                '得点': tPts, '失点': oPts, '得失点差': tPts - oPts,
                'eFG%': efg(g2m + g3m, g3m, g2a + g3a),
                'eFG%_NBA': efg(g2m + g3mn, g3mn, g2a + g3an)
            };
        });

        const totFga = tot2pa + tot3pa, totFgm = tot2pm + tot3pm;
        const totFgaNba = tot2pa + tot3paNba, totFgmNba = tot2pm + tot3pmNba;
        const p3 = pct(tot3pm, tot3pa), p3n = pct(tot3pmNba, tot3paNba);
        const ef = efg(totFgm, tot3pm, totFga), efn = efg(totFgmNba, tot3pmNba, totFgaNba);

        return {
            'チーム名': teamName, '試合数': tGames, '勝利': wins, '敗戦': losses,
            '勝率': Number(((wins / tGames) * 100).toFixed(1)),
            '得点': Number((totPts / tGames).toFixed(2)), '失点': Number((oppPtsTotal / tGames).toFixed(2)),
            '得失点差': Number(((totPts - oppPtsTotal) / tGames).toFixed(2)),
            '2P%': pct(tot2pm, tot2pa), '3P%': p3, '3P%_NBA': p3n, '3P%_diff': Number((p3n - p3).toFixed(2)),
            'FT%': pct(totFtm, totFta), 'eFG%': ef, 'eFG%_NBA': efn, 'eFG%_diff': Number((efn - ef).toFixed(2)),
            'TS%': ts(totPts, totFga, totFta), 'TS%_NBA': ts(totPts, totFgaNba, totFta),
            'オフェンスリバウンド数': Number((totOr / tGames).toFixed(2)),
            'ディフェンスリバウンド数': Number((totDr / tGames).toFixed(2)),
            'トータルリバウンド数': Number((totTr / tGames).toFixed(2)),
            'アシスト数': Number((totAst / tGames).toFixed(2)),
            'スティール数': Number((totStl / tGames).toFixed(2)),
            'ブロック数': Number((totBlk / tGames).toFixed(2)),
            'ターンオーバー数': Number((totTo / tGames).toFixed(2)),
            'ファウル数': Number((totPf / tGames).toFixed(2)),
            '攻撃権創出': Number(((totOr + totStl) / tGames).toFixed(2)),
            '守備的圧力': Number(((totDr + 2 * (totStl + totBlk)) / tGames).toFixed(2)),
            '堅実性': Number(((totPts + totTr + totAst) / Math.max(totTo, 1)).toFixed(2)),
            'ヒーブ除外数_合計': totHeaves, '3P_試投_合計': tot3pa, '3P_NBA_試投_合計': tot3paNba, '3P_成功_合計': tot3pm,
            '試合ログ': teamGameLogs
        };
    });

    return { source_file: fileName, players: playersList, teams: teamsList, heave_events: heaveEvents };
}

// =========================================================================
// 11. TAB 5: 全チーム Play-by-Play 6軸高度分析エンジン (オンデマンド読込)
// =========================================================================
const PBP_TEAM_CATALOG = [
    // Wリーグ プレミア (8チーム)
    { slug: 'toyota', name: 'トヨタ自動車 アンテロープス', nickname: 'アンテロープス', division: 'premier' },
    { slug: 'fujitsu', name: '富士通 レッドウェーブ', nickname: 'レッドウェーブ', division: 'premier' },
    { slug: 'denso', name: 'デンソー アイリス', nickname: 'アイリス', division: 'premier' },
    { slug: 'eneos', name: 'ENEOSサンフラワーズ', nickname: 'サンフラワーズ', division: 'premier' },
    { slug: 'chanson', name: 'シャンソン化粧品 シャンソンVマジック', nickname: 'Vマジック', division: 'premier' },
    { slug: 'aisin', name: 'アイシン ウィングス', nickname: 'ウィングス', division: 'premier' },
    { slug: 'boshoku', name: 'トヨタ紡織 サンシャインラビッツ', nickname: 'サンシャインラビッツ', division: 'premier' },
    { slug: 'hitachi', name: '日立ハイテク クーガーズ', nickname: 'クーガーズ', division: 'premier' },
    // Wリーグ フューチャー (7チーム)
    { slug: 'mitsubishi', name: '三菱電機 コアラーズ', nickname: 'コアラーズ', division: 'future' },
    { slug: 'haneda', name: '東京羽田ヴィッキーズ', nickname: 'ヴィッキーズ', division: 'future' },
    { slug: 'yamanashi', name: '山梨クィーンビーズ', nickname: 'クィーンビーズ', division: 'future' },
    { slug: 'aranmare', name: 'プレステージインターナショナル アランマーレ', nickname: 'アランマーレ', division: 'future' },
    { slug: 'niigata', name: '新潟アルビレックスBBラビッツ', nickname: 'BBラビッツ', division: 'future' },
    { slug: 'hiroshima', name: '広島イーグレッツ', nickname: 'イーグレッツ', division: 'future' },
    { slug: 'smbc', name: 'SMBC TOKYO SOLUA', nickname: 'SOLUA', division: 'future' }
];

let PBP_STATE = {
    cache: {},              // slug -> bundle (ブラウザタブ内のメモリキャッシュ)
    pendingResolvers: {},   // slug -> [{ resolve, reject }]
    activeSlug: null,       // 選択中のチームslug (未選択時はランチャー表示)
    bundle: null,
    selectedGameId: 'season_all',
    focusP1: null,
    focusP2: null,
    season5ManSortKey: 'avg_sec',
    season5ManSortAsc: false,
    eventsBound: false
};

// 動的 <script src="js/pbp/pbp_<slug>.js"> から呼ばれる登録コールバック
window.__registerPbpTeamData = function (slug, bundle) {
    PBP_STATE.cache[slug] = bundle;
    const waiting = PBP_STATE.pendingResolvers[slug] || [];
    delete PBP_STATE.pendingResolvers[slug];
    waiting.forEach(({ resolve }) => resolve(bundle));
};

function getPbpCacheVersion() {
    const parts = [];
    const mainScript = document.querySelector('script[src*="js/main.js"]');
    if (mainScript) {
        const m = mainScript.src.match(/[?&]v=([^&]+)/);
        if (m) parts.push(m[1]);
    }
    const updated = APP_STATE.bundle?.updated_at;
    if (updated) {
        parts.push(String(updated).replace(/[^0-9]/g, ''));
    }
    return parts.length > 0 ? parts.join('_') : String(Date.now());
}

function loadTeamPbpBundle(slug) {
    if (PBP_STATE.cache[slug]) {
        return Promise.resolve(PBP_STATE.cache[slug]);
    }
    if (PBP_STATE.pendingResolvers[slug]) {
        return new Promise((resolve, reject) => {
            PBP_STATE.pendingResolvers[slug].push({ resolve, reject });
        });
    }

    return new Promise((resolve, reject) => {
        PBP_STATE.pendingResolvers[slug] = [{ resolve, reject }];
        const ver = getPbpCacheVersion();
        const script = document.createElement('script');
        script.src = `js/pbp/pbp_${slug}.js?v=${encodeURIComponent(ver)}`;
        script.async = true;
        script.dataset.pbpSlug = slug;
        script.onload = () => {
            if (!PBP_STATE.cache[slug]) {
                const waiting = PBP_STATE.pendingResolvers[slug] || [];
                delete PBP_STATE.pendingResolvers[slug];
                waiting.forEach(({ reject: rej }) => rej(new Error('PBPデータの登録に失敗しました')));
            }
            script.remove();
        };
        script.onerror = () => {
            const waiting = PBP_STATE.pendingResolvers[slug] || [];
            delete PBP_STATE.pendingResolvers[slug];
            waiting.forEach(({ reject: rej }) => rej(new Error(`js/pbp/pbp_${slug}.js の読み込みに失敗しました`)));
            script.remove();
        };
        document.body.appendChild(script);
    });
}

function getPbpTeamMeta(slug) {
    return PBP_TEAM_CATALOG.find(t => t.slug === slug) || null;
}

function getTeamRecordForLauncher(teamName, division) {
    const divBundle = APP_STATE.bundle?.[division];
    const teamsList = divBundle?.teams || [];
    const targetNick = getTeamNickname(teamName);
    return teamsList.find(t => t['チーム名'] === teamName || getTeamNickname(t['チーム名']) === targetNick) || null;
}

function renderPbpTeamLauncher() {
    const container = document.getElementById('pbp-team-launcher');
    if (!container) return;

    const currentDiv = APP_STATE.league === 'future' ? 'future' : 'premier';
    const groups = currentDiv === 'premier'
        ? [
            { div: 'premier', title: 'Wリーグ プレミア (8チーム)', pill: 'PREMIER' },
            { div: 'future', title: 'Wリーグ フューチャー (7チーム)', pill: 'FUTURE' }
        ]
        : [
            { div: 'future', title: 'Wリーグ フューチャー (7チーム)', pill: 'FUTURE' },
            { div: 'premier', title: 'Wリーグ プレミア (8チーム)', pill: 'PREMIER' }
        ];

    const groupsHtml = groups.map(grp => {
        const items = PBP_TEAM_CATALOG.filter(t => t.division === grp.div);
        const btnsHtml = items.map(team => {
            const accent = TEAM_COLORS[team.name] || getTeamUniformColors(team.name).main || '#1B2742';
            const rec = getTeamRecordForLauncher(team.name, team.division);
            const recordText = rec
                ? `${rec['試合数']}試合 (${rec['勝利']}勝${rec['敗戦']}敗)`
                : '全試合Play-by-Play対応';
            const cachedBadge = PBP_STATE.cache[team.slug]
                ? `<span class="pbp-cached-pill">⚡読込済</span>`
                : '';
            return `
                <button type="button" class="pbp-team-btn" data-pbp-slug="${team.slug}" style="--team-accent:${accent};">
                    ${getTeamLogoHtml(team.name, 'team-logo-launcher')}
                    <div class="pbp-team-btn-body">
                        <div class="pbp-team-btn-cta">${team.nickname} 高度分析はこちら</div>
                        <div class="pbp-team-btn-sub">
                            <span>${team.name}</span>
                            <span>・${recordText}</span>
                            ${cachedBadge}
                        </div>
                    </div>
                    <span class="pbp-team-btn-arrow" aria-hidden="true">→</span>
                </button>
            `;
        }).join('');

        return `
            <div class="pbp-launcher-group">
                <div class="pbp-launcher-group-header">
                    <h3 class="pbp-launcher-group-title">
                        <span class="pbp-launcher-div-pill ${grp.div}">${grp.pill}</span>
                        ${grp.title}
                    </h3>
                </div>
                <div class="pbp-launcher-grid">
                    ${btnsHtml}
                </div>
            </div>
        `;
    }).join('');

    container.innerHTML = `
        <div class="pbp-launcher-hero">
            <span class="french-kicker">Play-by-Play Engine</span>
            <h2>⚡ 全チーム 6軸高度解析エンジン（Play-by-Play オンデマンド分析）</h2>
            <p>
                <strong>全15チームのOn/Off得失点差・ラインナップ組み合わせ傾向・得点関与率・出場区間ローテーション・被ファウル獲得・TO直後の攻防・タイムアウト明け展開</strong>を1秒単位で振り返れます。
            </p>
        </div>
        ${groupsHtml}
    `;

    container.querySelectorAll('.pbp-team-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            selectPbpTeam(btn.dataset.pbpSlug);
        });
    });

    populatePbpQuickSwitchSelect();
}

function populatePbpQuickSwitchSelect() {
    const sel = document.getElementById('pbp-quick-team-select');
    if (!sel) return;
    sel.innerHTML = '';
    const divGroups = [
        { div: 'premier', label: 'Wリーグ プレミア' },
        { div: 'future', label: 'Wリーグ フューチャー' }
    ];
    divGroups.forEach(g => {
        const optgroup = document.createElement('optgroup');
        optgroup.label = g.label;
        PBP_TEAM_CATALOG.filter(t => t.division === g.div).forEach(team => {
            const opt = document.createElement('option');
            opt.value = team.slug;
            opt.textContent = team.nickname;
            optgroup.appendChild(opt);
        });
        sel.appendChild(optgroup);
    });
    if (PBP_STATE.activeSlug) {
        sel.value = PBP_STATE.activeSlug;
    }
}

function showPbpLauncher() {
    PBP_STATE.activeSlug = null;
    PBP_STATE.bundle = null;
    const launcher = document.getElementById('pbp-team-launcher');
    const loadingBox = document.getElementById('pbp-loading-box');
    const content = document.getElementById('pbp-analysis-content');
    if (loadingBox) loadingBox.hidden = true;
    if (content) content.hidden = true;
    if (launcher) launcher.hidden = false;
    renderPbpTeamLauncher();
    updateBreadcrumb();
}

function selectPbpTeam(slug) {
    const meta = getPbpTeamMeta(slug);
    if (!meta) return;

    const launcher = document.getElementById('pbp-team-launcher');
    const loadingBox = document.getElementById('pbp-loading-box');
    const loadingText = document.getElementById('pbp-loading-text');
    const content = document.getElementById('pbp-analysis-content');

    PBP_STATE.activeSlug = slug;
    updateBreadcrumb();
    syncUrlQuery();
    if (typeof window.trackGaEvent === 'function') {
        window.trackGaEvent('pbp_team_view', {
            team_slug: slug,
            team_name: meta.nickname || meta.name
        });
    }
    if (launcher) launcher.hidden = true;

    const alreadyCached = Boolean(PBP_STATE.cache[slug]);
    if (!alreadyCached) {
        if (content) content.hidden = true;
        if (loadingText) {
            loadingText.textContent = `${meta.nickname}（${meta.name}）の Play-by-Play データを読み込み中...`;
        }
        if (loadingBox) loadingBox.hidden = false;
    }

    loadTeamPbpBundle(slug)
        .then(bundle => {
            // 読み込み途中で別チーム選択や戻る操作が行われた場合は無視
            if (PBP_STATE.activeSlug !== slug) return;
            if (loadingBox) loadingBox.hidden = true;
            if (content) content.hidden = false;
            initPbpTab(bundle);
            const quickSel = document.getElementById('pbp-quick-team-select');
            if (quickSel) quickSel.value = slug;
            setTimeout(() => {
                resizeActiveTabPlots();
            }, 50);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        })
        .catch(err => {
            if (PBP_STATE.activeSlug !== slug) return;
            if (loadingBox) loadingBox.hidden = true;
            alert(`${meta.name} の PBP データの読み込みに失敗しました。\n${err.message || ''}`);
            showPbpLauncher();
        });
}

function bindPbpEventsOnce() {
    if (PBP_STATE.eventsBound) return;
    PBP_STATE.eventsBound = true;

    const gameSelect = document.getElementById('pbp-game-select');
    const p1Select = document.getElementById('pbp-focus-p1');
    const p2Select = document.getElementById('pbp-focus-p2');
    const backBtn = document.getElementById('pbp-back-to-launcher-btn');
    const quickSel = document.getElementById('pbp-quick-team-select');

    if (gameSelect) {
        gameSelect.addEventListener('change', (e) => {
            PBP_STATE.selectedGameId = e.target.value;
            populatePbpPlayerSelects();
            renderPbpTab();
        });
    }
    if (p1Select) {
        p1Select.addEventListener('change', (e) => {
            PBP_STATE.focusP1 = e.target.value;
            renderPbpTab();
        });
    }
    if (p2Select) {
        p2Select.addEventListener('change', (e) => {
            PBP_STATE.focusP2 = e.target.value;
            renderPbpTab();
        });
    }
    if (backBtn) {
        backBtn.addEventListener('click', () => {
            showPbpLauncher();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }
    if (quickSel) {
        quickSel.addEventListener('change', (e) => {
            if (e.target.value) {
                selectPbpTeam(e.target.value);
            }
        });
    }

    document.querySelectorAll('#pbp-season-5man-table th[data-sort]').forEach(th => {
        th.addEventListener('click', () => {
            const key = th.dataset.sort;
            if (PBP_STATE.season5ManSortKey === key) {
                PBP_STATE.season5ManSortAsc = !PBP_STATE.season5ManSortAsc;
            } else {
                PBP_STATE.season5ManSortKey = key;
                PBP_STATE.season5ManSortAsc = (key === 'label');
            }
            renderSeason5ManTable();
        });
    });
}

function initPbpTab(bundle) {
    PBP_STATE.bundle = bundle;
    PBP_STATE.focusP1 = null;
    PBP_STATE.focusP2 = null;
    bindPbpEventsOnce();

    const gameSelect = document.getElementById('pbp-game-select');
    const p1Select = document.getElementById('pbp-focus-p1');
    const p2Select = document.getElementById('pbp-focus-p2');
    if (!gameSelect || !p1Select || !p2Select) return;

    const teamName = bundle.team_name || bundle.season?.team_name || bundle.season?.eneos_name || '';
    const teamNick = normalizeTeamDisplayText(bundle.team_nickname || getTeamNickname(teamName));

    const heroTitle = document.getElementById('pbp-hero-title');
    if (heroTitle) {
        heroTitle.innerHTML = `${getTeamLogoHtml(teamName, 'team-logo-hero')}⚡ ${normalizeTeamDisplayText(teamName)} 6軸高度解析エンジン`;
    }
    const sitTh = document.getElementById('pbp-situation-score-th');
    if (sitTh) sitTh.textContent = `平均スコア (${teamNick} - 相手)`;
    const quadTh = document.getElementById('pbp-quad-score-th');
    if (quadTh) quadTh.textContent = `スコア (${teamNick} - 相手)`;

    // 試合リスト作成（シーズン通算をデフォルト選択＋各試合選択可）
    gameSelect.innerHTML = '';
    const seasonOpt = document.createElement('option');
    seasonOpt.value = 'season_all';
    seasonOpt.textContent = `🏆 ${bundle.season.date} (シーズン通算)`;
    gameSelect.appendChild(seasonOpt);

    const gamesReversed = [...(bundle.games || [])].reverse();
    gamesReversed.forEach(g => {
        const opt = document.createElement('option');
        const tScore = g.team_score ?? g.eneos_score;
        opt.value = g.game_id;
        opt.textContent = `${g.date} vs ${getTeamNickname(g.opponent)} (${g.result} ${tScore}-${g.opp_score})`;
        gameSelect.appendChild(opt);
    });

    PBP_STATE.selectedGameId = 'season_all';
    gameSelect.value = 'season_all';

    populatePbpPlayerSelects();
    renderPbpTab();
}

function getActivePbpGameData() {
    if (!PBP_STATE.bundle) return null;
    if (PBP_STATE.selectedGameId === 'season_all') {
        return PBP_STATE.bundle.season;
    }
    return (PBP_STATE.bundle.games || []).find(g => g.game_id === PBP_STATE.selectedGameId) || PBP_STATE.bundle.season;
}

function populatePbpPlayerSelects() {
    const gData = getActivePbpGameData();
    if (!gData) return;

    const p1Select = document.getElementById('pbp-focus-p1');
    const p2Select = document.getElementById('pbp-focus-p2');
    const players = gData.players || [];

    p1Select.innerHTML = '';
    p2Select.innerHTML = '';
    players.forEach(p => {
        const rec = (gData.on_off || []).find(x => x.player === p);
        const label = rec ? `${p} (${rec.on_time_str} / +/- ${rec.on_pm > 0 ? '+' + rec.on_pm : rec.on_pm})` : p;
        const opt1 = document.createElement('option');
        opt1.value = p;
        opt1.textContent = label;
        p1Select.appendChild(opt1);

        const opt2 = document.createElement('option');
        opt2.value = p;
        opt2.textContent = label;
        p2Select.appendChild(opt2);
    });

    // デフォルトは総出場時間上位2名を自動選択
    const sortedByTime = [...(gData.on_off || [])]
        .sort((a, b) => (b.on_sec || 0) - (a.on_sec || 0))
        .map(x => x.player)
        .filter(p => players.includes(p));
    const defaultP1 = sortedByTime[0] || players[0] || '';
    const defaultP2 = sortedByTime[1] || players.find(p => p !== defaultP1) || defaultP1;

    if (!PBP_STATE.focusP1 || !players.includes(PBP_STATE.focusP1)) {
        PBP_STATE.focusP1 = defaultP1;
    }
    if (!PBP_STATE.focusP2 || !players.includes(PBP_STATE.focusP2) || PBP_STATE.focusP2 === PBP_STATE.focusP1) {
        PBP_STATE.focusP2 = defaultP2 === PBP_STATE.focusP1
            ? (players.find(p => p !== PBP_STATE.focusP1) || defaultP2)
            : defaultP2;
    }
    p1Select.value = PBP_STATE.focusP1;
    p2Select.value = PBP_STATE.focusP2;
}

function fmtSigned(num, decimals = 0) {
    const v = Number(num || 0);
    const s = decimals > 0 ? v.toFixed(decimals) : String(v);
    return v > 0 ? `+${s}` : s;
}

function renderPbpTab() {
    const gData = getActivePbpGameData();
    if (!gData) return;

    const p1 = PBP_STATE.focusP1;
    const p2 = PBP_STATE.focusP2;
    const teamName = PBP_STATE.bundle?.team_name || gData.team_name || gData.eneos_name || '';
    const teamNick = normalizeTeamDisplayText(PBP_STATE.bundle?.team_nickname || gData.team_nickname || getTeamNickname(teamName));
    const teamScore = gData.team_score ?? gData.eneos_score ?? 0;

    // 0. サマリーバー
    const summaryBar = document.getElementById('pbp-game-summary-bar');
    const bestOnOff = [...(gData.on_off || [])].filter(x => x.on_sec >= 180).sort((a, b) => b.net_per10 - a.net_per10)[0];
    const topCreator = [...(gData.player_creation || [])].sort((a, b) => b.total_pts_created - a.total_pts_created)[0];
    const topHotline = (gData.assist_network || [])[0];
    const totalToPts = (gData.to_summary || []).reduce((s, x) => s + x.pts_allowed, 0);
    const totalTos = (gData.to_summary || []).reduce((s, x) => s + x.total, 0);

    summaryBar.innerHTML = `
        <div class="kpi-card">
            <div class="kpi-label">対象試合・スコア</div>
            <div class="kpi-value">${teamNick} ${teamScore} - ${gData.opp_score}</div>
            <div class="kpi-sub">${gData.date} vs ${normalizeTeamDisplayText(gData.opponent)} (${gData.result})</div>
        </div>
        <div class="kpi-card accent-green">
            <div class="kpi-label">最高 Net On-Off (10分換算)</div>
            <div class="kpi-value">${bestOnOff ? fmtSigned(bestOnOff.net_per10, 2) : '-'}</div>
            <div class="kpi-sub">${bestOnOff ? `${bestOnOff.player} (On: ${fmtSigned(bestOnOff.on_pm)} / Off: ${fmtSigned(bestOnOff.off_pm)})` : '-'}</div>
        </div>
        <div class="kpi-card accent-red">
            <div class="kpi-label">最大得点関与 (Points Created)</div>
            <div class="kpi-value">${topCreator ? `${topCreator.total_pts_created}点 (${topCreator.team_pts_share}%)` : '-'}</div>
            <div class="kpi-sub">${topCreator ? `${topCreator.player} (得点${topCreator.own_pts} + AST創出${topCreator.ast_pts_created}点)` : '-'}</div>
        </div>
        <div class="kpi-card">
            <div class="kpi-label">No.1 ホットライン</div>
            <div class="kpi-value">${topHotline ? `${topHotline.pts}点 (${topHotline.count}AST)` : '-'}</div>
            <div class="kpi-sub">${topHotline ? `${topHotline.passer} → ${topHotline.scorer}` : '-'}</div>
        </div>
        <div class="kpi-card accent-amber">
            <div class="kpi-label">TO直後ポゼッションの相手得点</div>
            <div class="kpi-value">${totalToPts}点 <small>/ ${totalTos}TO</small></div>
            <div class="kpi-sub">1TOあたり平均 ${totalTos > 0 ? (totalToPts / totalTos).toFixed(2) : '0.00'} 点</div>
        </div>
    `;

    // 1. On/Off テーブル & チャート
    const onOffTbody = document.querySelector('#pbp-onoff-table tbody');
    onOffTbody.innerHTML = '';
    const sortedOnOff = [...(gData.on_off || [])].sort((a, b) => b.on_sec - a.on_sec);
    sortedOnOff.forEach(item => {
        const tr = document.createElement('tr');
        if (item.player === p1 || item.player === p2) {
            tr.style.backgroundColor = '#FAF5EB';
        }
        const onClass = item.on_pm >= 0 ? 'diff-pos' : 'diff-neg';
        const offClass = item.off_pm >= 0 ? 'diff-pos' : 'diff-neg';
        const netClass = item.net_per10 >= 0 ? 'diff-pos' : 'diff-neg';
        tr.innerHTML = `
            <td style="font-weight:700;">${item.player}</td>
            <td>${item.on_time_str}</td>
            <td>${item.on_gf} - ${item.on_ga} (<span class="${onClass}">${fmtSigned(item.on_pm)}</span>)</td>
            <td>${item.off_gf} - ${item.off_ga} (<span class="${offClass}">${fmtSigned(item.off_pm)}</span>)</td>
            <td class="${onClass}">${fmtSigned(item.on_per10, 2)}</td>
            <td class="${offClass}">${fmtSigned(item.off_per10, 2)}</td>
            <td class="${netClass}" style="font-weight:800;">${fmtSigned(item.net_per10, 2)}</td>
        `;
        onOffTbody.appendChild(tr);
    });

    const activeOnOff = sortedOnOff.filter(x => x.on_sec > 0);
    Plotly.newPlot('pbp-onoff-chart', [
        {
            x: activeOnOff.map(x => x.player),
            y: activeOnOff.map(x => x.on_per10),
            name: 'On-Court (10分換算 +/-)',
            type: 'bar',
            marker: { color: FC_CHART.navy }
        },
        {
            x: activeOnOff.map(x => x.player),
            y: activeOnOff.map(x => x.off_per10),
            name: 'Off-Court (10分換算 +/-)',
            type: 'bar',
            marker: { color: FC_CHART.muted }
        }
    ], fcLayout({
        title: { text: '<b>選手別 On-Court vs Off-Court 得失点差 (10分換算)</b>', font: { size: 14 } },
        barmode: 'group',
        yaxis: { title: '10分あたり得失点差', gridcolor: FC_CHART.grid, zeroline: true },
        legend: { orientation: 'h', y: -0.22, x: 0.5, xanchor: 'center' },
        margin: { t: 45, l: 50, r: 20, b: 75 }
    }), { responsive: true, displayModeBar: false });

    // 4象限テーブル
    document.getElementById('pbp-quad-title').textContent = `${p1} × ${p2} の4象限（同時出場 vs 別出場）`;
    const quadTbody = document.querySelector('#pbp-quad-table tbody');
    quadTbody.innerHTML = '';
    const pk1 = `${p1}__${p2}`;
    const pk2 = `${p2}__${p1}`;
    const qObj = gData.pair_matrix[pk1] || gData.pair_matrix[pk2];
    if (qObj) {
        const isFlipped = !gData.pair_matrix[pk1];
        const pA_short = p1.split(' ').slice(-1)[0];
        const pB_short = p2.split(' ').slice(-1)[0];
        const rows = [
            { label: `${pA_short} ON / ${pB_short} ON`, d: qObj.both_on },
            { label: `${pA_short} ON / ${pB_short} OFF`, d: isFlipped ? qObj.p1_off_p2_on : qObj.p1_on_p2_off },
            { label: `${pA_short} OFF / ${pB_short} ON`, d: isFlipped ? qObj.p1_on_p2_off : qObj.p1_off_p2_on },
            { label: `${pA_short} OFF / ${pB_short} OFF`, d: qObj.both_off }
        ];
        rows.forEach(r => {
            const cls = r.d.pm >= 0 ? 'diff-pos' : 'diff-neg';
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="font-weight:700;">${r.label}</td>
                <td>${r.d.time_str}</td>
                <td style="text-align:center;">${r.d.gf} - ${r.d.ga}</td>
                <td class="${cls}">${fmtSigned(r.d.pm)}</td>
                <td class="${cls}">${fmtSigned(r.d.per10, 2)}</td>
            `;
            quadTbody.appendChild(tr);
        });
    } else {
        quadTbody.innerHTML = `<tr><td colspan="5" style="text-align:center;">異なる2名の選手を選択してください</td></tr>`;
    }

    // 2-man 相性テーブル
    document.getElementById('pbp-partner-title').textContent = `${p1} とチームメイトの2-man同時出場スコア`;
    const twoManTbody = document.querySelector('#pbp-2man-table tbody');
    twoManTbody.innerHTML = '';
    const p1Pairs = (gData.two_man || [])
        .filter(x => x.p1 === p1 || x.p2 === p1)
        .sort((a, b) => b.pm - a.pm);
    p1Pairs.forEach(item => {
        const partner = item.p1 === p1 ? item.p2 : item.p1;
        const cls = item.pm >= 0 ? 'diff-pos' : 'diff-neg';
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="font-weight:700;">w/ ${partner}</td>
            <td>${item.time_str}</td>
            <td style="text-align:center;">${item.gf} - ${item.ga}</td>
            <td class="${cls}">${fmtSigned(item.pm)}</td>
            <td class="${cls}">${fmtSigned(item.per10, 2)}</td>
        `;
        twoManTbody.appendChild(tr);
    });

    // 5-man テーブル
    const fiveManTbody = document.querySelector('#pbp-5man-table tbody');
    fiveManTbody.innerHTML = '';
    (gData.lineups_5man || []).forEach(lu => {
        const cls = lu.pm >= 0 ? 'diff-pos' : 'diff-neg';
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="font-weight:600;">${lu.label}</td>
            <td>${lu.time_str}</td>
            <td style="text-align:center;">${lu.gf} - ${lu.ga}</td>
            <td class="${cls}">${fmtSigned(lu.pm)}</td>
            <td class="${cls}">${fmtSigned(lu.per10, 2)}</td>
        `;
        fiveManTbody.appendChild(tr);
    });

    // 2. アシストネットワーク＆得点関与率
    const creationTbody = document.querySelector('#pbp-creation-table tbody');
    creationTbody.innerHTML = '';
    const sortedCreation = [...(gData.player_creation || [])]
        .filter(x => x.total_pts_created > 0 || x.fga > 0)
        .sort((a, b) => b.total_pts_created - a.total_pts_created);

    sortedCreation.forEach(pc => {
        const tr = document.createElement('tr');
        if (pc.player === p1 || pc.player === p2) tr.style.backgroundColor = '#FAF5EB';
        tr.innerHTML = `
            <td style="font-weight:700;">${pc.player}</td>
            <td>${pc.own_pts}点</td>
            <td>${pc.ast_count}本</td>
            <td>${pc.ast_pts_created}点 <small>(2P×${pc.ast_2p} / 3P×${pc.ast_3p})</small></td>
            <td style="font-weight:800; color:#1B2742;">${pc.total_pts_created}点</td>
            <td class="highlight-col">${pc.team_pts_share.toFixed(1)}%</td>
            <td>FG ${pc.fgm}/${pc.fga} <small>(Ast: ${pc.assisted_fgm} / Unast: ${pc.unassisted_fgm})</small></td>
        `;
        creationTbody.appendChild(tr);
    });

    const topHotlines = (gData.assist_network || []).slice(0, 10).reverse();
    Plotly.newPlot('pbp-hotline-chart', [
        {
            y: topHotlines.map(h => `${h.passer} → ${h.scorer}`),
            x: topHotlines.map(h => h['2p'] * 2),
            name: '2Pアシスト創出得点',
            type: 'bar',
            orientation: 'h',
            marker: { color: FC_CHART.navy }
        },
        {
            y: topHotlines.map(h => `${h.passer} → ${h.scorer}`),
            x: topHotlines.map(h => h['3p'] * 3),
            name: '3Pアシスト創出得点',
            type: 'bar',
            orientation: 'h',
            marker: { color: FC_CHART.rouge }
        },
        {
            y: topHotlines.map(h => `${h.passer} → ${h.scorer}`),
            x: topHotlines.map(h => h.ft || 0),
            name: 'FTアシスト創出得点',
            type: 'bar',
            orientation: 'h',
            marker: { color: FC_CHART.gold }
        }
    ], fcLayout({
        title: { text: '<b>ホットライン TOP10 (パサー → スコアラー 創出得点内訳)</b>', font: { size: 14 } },
        barmode: 'stack',
        xaxis: { title: 'アシストによる創出得点 (点)', gridcolor: FC_CHART.grid },
        legend: { orientation: 'h', y: -0.2, x: 0.5, xanchor: 'center' },
        margin: { t: 45, l: 170, r: 20, b: 65 }
    }), { responsive: true, displayModeBar: false });

    // 3. クォーター別・スティント別推移 (選手A / 選手B)
    renderPlayerQuarterAndStints(gData, p1, 'p1');
    renderPlayerQuarterAndStints(gData, p2, 'p2');

    // 4. 被ファウル獲得
    const foulTbody = document.querySelector('#pbp-foul-summary-table tbody');
    foulTbody.innerHTML = '';
    (gData.fouls_drawn_summary || []).forEach(fd => {
        const opps = Object.entries(fd.from_opponents || {}).map(([k, v]) => `${k}×${v}`).join('、');
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="font-weight:700;">${fd.player}</td>
            <td style="font-weight:800;">${fd.total}回</td>
            <td>${fd.shooting}回</td>
            <td>${fd.non_shooting}回</td>
            <td>${fd.off_foul_drawn}回</td>
            <td class="diff-pos">+${fd.ft_pts}点</td>
            <td style="text-align:left;">${opps}</td>
        `;
        foulTbody.appendChild(tr);
    });

    const foulLogBox = document.getElementById('pbp-foul-log-list');
    const foulEvents = (gData.fouls_drawn_events || []).filter(e => e.ft_result !== '-' || e.foul_type.includes('オフェンスファウル'));
    foulLogBox.innerHTML = foulEvents.length > 0
        ? foulEvents.map(e => `<div class="stint-item"><b>${normalizeTeamDisplayText(e.q_label)} ${e.t_str}</b>: <strong>${e.drawn_by}</strong> ← ${e.fouler} (${e.foul_type} / FT: <b>${e.ft_result}</b>)</div>`).join('')
        : '<div class="stint-item">FT獲得ファウルの記録なし</div>';

    // 5. ターンオーバー種別と直後ポゼッションの攻防
    const toTbody = document.querySelector('#pbp-to-summary-table tbody');
    toTbody.innerHTML = '';
    (gData.to_summary || []).forEach(td => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="font-weight:700;">${td.player}</td>
            <td>${td.total}本</td>
            <td>${td.live_ball}本</td>
            <td>${td.dead_ball}本</td>
            <td style="font-weight:700;">${td.pts_allowed}点</td>
            <td>${td.pts_per_to.toFixed(2)}点</td>
        `;
        toTbody.appendChild(tr);
    });

    const toLogBox = document.getElementById('pbp-to-log-list');
    toLogBox.innerHTML = (gData.to_events || []).map(e => {
        const badge = e.pts_conceded > 0
            ? `<span class="wl-badge wl-neutral">${e.outcome_desc}</span>`
            : `<span class="wl-badge wl-w">${e.outcome_desc}</span>`;
        const stlInfo = e.stolen_by !== '-' ? ` (スティール: ${e.stolen_by})` : ' (Dead-ball)';
        return `<div class="stint-item"><b>${normalizeTeamDisplayText(e.q_label)} ${e.t_str}</b> <strong>${e.player}</strong>${stlInfo} ➔ ${badge}</div>`;
    }).join('');

    // 6. タイムアウト直後 (ATO) & ブザーショット
    const atoTbody = document.querySelector('#pbp-ato-table tbody');
    atoTbody.innerHTML = '';
    (gData.ato_events || []).forEach(ato => {
        const tr = document.createElement('tr');
        const cls = ato.pts_scored > 0 ? 'diff-pos' : '';
        tr.innerHTML = `
            <td>${normalizeTeamDisplayText(ato.q_label)} ${ato.timeout_time}</td>
            <td style="text-align:center;">${ato.score_at_to}</td>
            <td>${ato.action_time}</td>
            <td style="font-weight:700;">${ato.player}</td>
            <td style="text-align:left;">${ato.action_desc}</td>
            <td class="${cls}" style="font-weight:800;">+${ato.pts_scored}点</td>
        `;
        atoTbody.appendChild(tr);
    });

    const buzzerBox = document.getElementById('pbp-buzzer-box');
    const bzs = gData.buzzer_shots || [];
    buzzerBox.innerHTML = `<strong>⏱ クォーター終了間際（残り3秒以内）の3P試投（ヒーブ候補）:</strong><br>` + (
        bzs.length > 0
            ? bzs.map(b => `<div class="stint-item"><b>${normalizeTeamDisplayText(b.q_label)} 残り${b.t_str}</b> [${normalizeTeamDisplayText(b.team)}] <strong>${b.player}</strong>: ${b.event}</div>`).join('')
            : '<div class="stint-item">該当する終了間際3P試投はありません</div>'
    );

    // 7. 全試合平均・通算 5-man ラインナップテーブル & クォーター別勝率傾向
    renderSeason5ManTable();
    renderPbpQuarterWinRateSection();
    scheduleTableScrollHintsUpdate();
}

function renderPbpQuarterWinRateSection() {
    if (!PBP_STATE.bundle || !PBP_STATE.bundle.games) return;
    const cardsBox = document.getElementById('pbp-quarter-winrate-cards');
    const sitTbody = document.querySelector('#pbp-situation-winrate-table tbody');
    const gamesTbody = document.querySelector('#pbp-game-quarters-table tbody');
    if (!cardsBox || !sitTbody || !gamesTbody) return;

    const games = PBP_STATE.bundle.games;
    const totalG = games.length;
    if (totalG === 0) return;

    const teamName = PBP_STATE.bundle.team_name || games[0]?.team_name || games[0]?.eneos_name || '';
    const teamNick = normalizeTeamDisplayText(PBP_STATE.bundle.team_nickname || getTeamNickname(teamName));
    const teamBarColor = TEAM_COLORS[teamName] || '#9E7E45';

    // 各試合のQ1〜Q4得失点を算出
    const gameQuarterRows = games.map(g => {
        const qE = { Q1: 0, Q2: 0, Q3: 0, Q4: 0 };
        const qPmSum = { Q1: 0, Q2: 0, Q3: 0, Q4: 0 };
        Object.values(g.player_quarters || {}).forEach(qList => {
            (qList || []).forEach(qItem => {
                if (qE[qItem.q] !== undefined) {
                    qE[qItem.q] += (qItem.pts || 0);
                    qPmSum[qItem.q] += (qItem.pm || 0);
                }
            });
        });
        const qO = {};
        const qDiff = {};
        ['Q1', 'Q2', 'Q3', 'Q4'].forEach(qn => {
            const teamPm = Math.round(qPmSum[qn] / 5);
            qDiff[qn] = teamPm;
            qO[qn] = qE[qn] - teamPm;
        });

        const h1E = qE.Q1 + qE.Q2;
        const h1O = qO.Q1 + qO.Q2;
        const h1Diff = h1E - h1O;

        const q3CumE = h1E + qE.Q3;
        const q3CumO = h1O + qO.Q3;
        const q3CumDiff = q3CumE - q3CumO;

        const h2E = qE.Q3 + qE.Q4;
        const h2O = qO.Q3 + qO.Q4;
        const h2Diff = h2E - h2O;

        const isWin = g.result === 'W';
        return {
            game_id: g.game_id,
            date: g.date,
            opponent: g.opponent,
            result: g.result,
            isWin,
            team_score: g.team_score ?? g.eneos_score ?? 0,
            opp_score: g.opp_score,
            qE,
            qO,
            qDiff,
            h1E,
            h1O,
            h1Diff,
            q3CumE,
            q3CumO,
            q3CumDiff,
            h2E,
            h2O,
            h2Diff
        };
    });

    const calcSituation = (label, getE, getO, isCard = false, isHighlight = false) => {
        let leadW = 0, leadL = 0;
        let trailW = 0, trailL = 0;
        let tieW = 0, tieL = 0;
        let sumE = 0, sumO = 0;

        gameQuarterRows.forEach(r => {
            const eVal = getE(r);
            const oVal = getO(r);
            const d = eVal - oVal;
            sumE += eVal;
            sumO += oVal;
            if (d > 0) {
                if (r.isWin) leadW++; else leadL++;
            } else if (d < 0) {
                if (r.isWin) trailW++; else trailL++;
            } else {
                if (r.isWin) tieW++; else tieL++;
            }
        });

        const avgE = sumE / totalG;
        const avgO = sumO / totalG;
        const avgDiff = avgE - avgO;
        const leadTot = leadW + leadL;
        const trailTot = trailW + trailL;
        const tieTot = tieW + tieL;
        const leadPct = leadTot > 0 ? ((leadW / leadTot) * 100).toFixed(1) + '%' : '-';
        const trailPct = trailTot > 0 ? ((trailW / trailTot) * 100).toFixed(1) + '%' : '-';

        return {
            label,
            avgE,
            avgO,
            avgDiff,
            leadW, leadL, leadTot, leadPct,
            trailW, trailL, trailTot, trailPct,
            tieW, tieL, tieTot,
            isCard,
            isHighlight
        };
    };

    const situations = [
        calcSituation('1Q終了時 (10分経過)', r => r.qE.Q1, r => r.qO.Q1, true, false),
        calcSituation('前半折り返し (2Q終了時)', r => r.h1E, r => r.h1O, true, true),
        calcSituation('3Q終了時 (30分経過)', r => r.q3CumE, r => r.q3CumO, true, false),
        calcSituation('2Q単体 (10〜20分)', r => r.qE.Q2, r => r.qO.Q2, false, false),
        calcSituation('3Q単体 (20〜30分)', r => r.qE.Q3, r => r.qO.Q3, false, false),
        calcSituation('4Q単体 (30〜40分)', r => r.qE.Q4, r => r.qO.Q4, true, false),
        calcSituation('後半トータル (3Q+4Q)', r => r.h2E, r => r.h2O, true, false)
    ];

    // 1. 上部サマリーカード描画
    cardsBox.innerHTML = situations.filter(s => s.isCard).map(s => {
        const diffCls = s.avgDiff >= 0 ? 'diff-pos' : 'diff-neg';
        const leadColor = s.leadW > 0 ? '#2E5E4E' : '#64748b';
        const trailColor = s.trailL > 0 && s.trailW === 0 ? '#D63649' : '#334155';
        return `
            <div class="q-winrate-card ${s.isHighlight ? 'highlight-ht' : ''}">
                <div class="q-winrate-title">
                    <span>${s.isHighlight ? '🔥 ' : '⏱ '}${s.label}</span>
                    <span class="${diffCls} q-winrate-diff">平均 ${fmtSigned(s.avgDiff, 1)}点</span>
                </div>
                <div class="q-winrate-row">
                    <span>🟢 リード時:</span>
                    <strong style="color:${leadColor};">${s.leadW}勝${s.leadL}敗 (${s.leadPct})</strong>
                </div>
                <div class="q-winrate-row">
                    <span>🔴 ビハインド時:</span>
                    <strong style="color:${trailColor};">${s.trailW}勝${s.trailL}敗 (${s.trailPct})</strong>
                </div>
                <div class="q-winrate-row is-sub">
                    <span>平均スコア:</span>
                    <span>${teamNick} ${s.avgE.toFixed(1)} - ${s.avgO.toFixed(1)}</span>
                </div>
            </div>
        `;
    }).join('');

    // 2. 局面別勝率テーブル描画
    sitTbody.innerHTML = '';
    situations.forEach(s => {
        const diffCls = s.avgDiff >= 0 ? 'diff-pos' : 'diff-neg';
        const tr = document.createElement('tr');
        if (s.isHighlight) tr.style.backgroundColor = '#fffbeb';
        tr.innerHTML = `
            <td style="font-weight:800; text-align:left;">${s.isHighlight ? '🔥 ' : ''}${s.label}</td>
            <td style="text-align:center;"><b>${s.avgE.toFixed(1)}</b> - ${s.avgO.toFixed(1)}</td>
            <td class="${diffCls}" style="font-weight:800;">${fmtSigned(s.avgDiff, 1)}</td>
            <td style="text-align:center; font-weight:700; color:#2E5E4E;">
                ${s.leadTot > 0 ? `${s.leadW}勝${s.leadL}敗 (<b>${s.leadPct}</b>)` : '-'}
            </td>
            <td style="text-align:center; font-weight:700; color:${s.trailW === 0 && s.trailL > 0 ? '#D63649' : '#334155'};">
                ${s.trailTot > 0 ? `${s.trailW}勝${s.trailL}敗 (<b>${s.trailPct}</b>)` : '-'}
            </td>
            <td style="text-align:center; color:#64748b;">
                ${s.tieTot > 0 ? `${s.tieW}勝${s.tieL}敗` : '0試合'}
            </td>
        `;
        sitTbody.appendChild(tr);
    });

    // 3. クォーター別平均得失点チャート描画
    const qLabels = ['1Q', '2Q', '3Q', '4Q', '前半計(1H)', '後半計(2H)'];
    const eneosAvgs = [
        gameQuarterRows.reduce((s, r) => s + r.qE.Q1, 0) / totalG,
        gameQuarterRows.reduce((s, r) => s + r.qE.Q2, 0) / totalG,
        gameQuarterRows.reduce((s, r) => s + r.qE.Q3, 0) / totalG,
        gameQuarterRows.reduce((s, r) => s + r.qE.Q4, 0) / totalG,
        gameQuarterRows.reduce((s, r) => s + r.h1E, 0) / totalG,
        gameQuarterRows.reduce((s, r) => s + r.h2E, 0) / totalG
    ];
    const oppAvgs = [
        gameQuarterRows.reduce((s, r) => s + r.qO.Q1, 0) / totalG,
        gameQuarterRows.reduce((s, r) => s + r.qO.Q2, 0) / totalG,
        gameQuarterRows.reduce((s, r) => s + r.qO.Q3, 0) / totalG,
        gameQuarterRows.reduce((s, r) => s + r.qO.Q4, 0) / totalG,
        gameQuarterRows.reduce((s, r) => s + r.h1O, 0) / totalG,
        gameQuarterRows.reduce((s, r) => s + r.h2O, 0) / totalG
    ];

    Plotly.newPlot('pbp-quarter-avg-chart', [
        {
            x: qLabels,
            y: eneosAvgs.map(v => Number(v.toFixed(1))),
            name: `${teamNick} 平均得点`,
            type: 'bar',
            marker: { color: teamBarColor },
            text: eneosAvgs.map(v => v.toFixed(1)),
            textposition: 'auto'
        },
        {
            x: qLabels,
            y: oppAvgs.map(v => Number(v.toFixed(1))),
            name: '対戦相手 平均得点',
            type: 'bar',
            marker: { color: FC_CHART.mutedDark },
            text: oppAvgs.map(v => v.toFixed(1)),
            textposition: 'auto'
        }
    ], fcLayout({
        title: { text: `<b>クォーター別・前半/後半 平均得失点比較 (全${totalG}試合)</b>`, font: { size: 13.5 } },
        barmode: 'group',
        yaxis: { title: '平均得点 (PTS)', gridcolor: FC_CHART.grid },
        legend: { orientation: 'h', y: -0.2, x: 0.5, xanchor: 'center' },
        margin: { t: 42, l: 45, r: 16, b: 60 }
    }), { responsive: true, displayModeBar: false });

    // 4. 全試合のクォーター別スコア推移テーブル描画
    gamesTbody.innerHTML = '';
    const fmtQCell = (e, o) => {
        const d = e - o;
        const cls = d > 0 ? 'diff-pos' : (d < 0 ? 'diff-neg' : '');
        return `${e} - ${o} <small class="${cls}">(${fmtSigned(d)})</small>`;
    };

    gameQuarterRows.forEach(r => {
        const tr = document.createElement('tr');
        tr.style.cursor = 'pointer';
        if (PBP_STATE.selectedGameId === r.game_id) {
            tr.style.backgroundColor = '#FAF5EB';
        }
        const h1Cls = r.h1Diff > 0 ? 'diff-pos' : (r.h1Diff < 0 ? 'diff-neg' : '');
        const h2Cls = r.h2Diff > 0 ? 'diff-pos' : (r.h2Diff < 0 ? 'diff-neg' : '');
        const wlBadge = `<span class="wl-badge ${r.isWin ? 'wl-w' : 'wl-l'}">${r.isWin ? '○ W' : '● L'}</span>`;

        tr.innerHTML = `
            <td style="text-align:center; font-weight:700;">${r.date}</td>
            <td style="text-align:left; font-weight:800;">${r.opponent}</td>
            <td style="text-align:center;">${fmtQCell(r.qE.Q1, r.qO.Q1)}</td>
            <td style="text-align:center;">${fmtQCell(r.qE.Q2, r.qO.Q2)}</td>
            <td style="text-align:center; font-weight:800; background:#f8fafc;">
                ${r.h1E} - ${r.h1O} <span class="${h1Cls}">(${fmtSigned(r.h1Diff)})</span>
            </td>
            <td style="text-align:center;">${fmtQCell(r.qE.Q3, r.qO.Q3)}</td>
            <td style="text-align:center;">${fmtQCell(r.qE.Q4, r.qO.Q4)}</td>
            <td style="text-align:center; font-weight:700; background:#f8fafc;">
                ${r.h2E} - ${r.h2O} <span class="${h2Cls}">(${fmtSigned(r.h2Diff)})</span>
            </td>
            <td style="text-align:center; font-weight:800;">${r.team_score} - ${r.opp_score}</td>
            <td style="text-align:center;">${wlBadge}</td>
        `;
        tr.addEventListener('click', () => {
            const gameSelect = document.getElementById('pbp-game-select');
            if (gameSelect) {
                PBP_STATE.selectedGameId = r.game_id;
                gameSelect.value = r.game_id;
                populatePbpPlayerSelects();
                renderPbpTab();
            }
        });
        gamesTbody.appendChild(tr);
    });
}

function fmtSecToMinSec(sec) {
    const s = Math.round(sec);
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}分${String(rem).padStart(2, '0')}秒`;
}

function renderSeason5ManTable() {
    if (!PBP_STATE.bundle || !PBP_STATE.bundle.season) return;
    const tbody = document.querySelector('#pbp-season-5man-table tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    const games = PBP_STATE.bundle.games || [];
    const totalGames = Math.max(games.length, 1);
    const seasonLineups = PBP_STATE.bundle.season.lineups_5man || [];

    // 各5人組が何試合で起用されたかをカウント
    const gamesPlayedMap = {};
    games.forEach(g => {
        (g.lineups_5man || []).forEach(lu => {
            if (lu.sec > 0) {
                gamesPlayedMap[lu.label] = (gamesPlayedMap[lu.label] || 0) + 1;
            }
        });
    });

    const enriched = seasonLineups.map(lu => {
        const gp = gamesPlayedMap[lu.label] || 1;
        return {
            ...lu,
            games: gp,
            avg_sec: lu.sec / totalGames,
            avg_gf: lu.gf / totalGames,
            avg_ga: lu.ga / totalGames,
            avg_pm: lu.pm / totalGames
        };
    });

    const sortKey = PBP_STATE.season5ManSortKey || 'avg_sec';
    const asc = PBP_STATE.season5ManSortAsc;
    enriched.sort((a, b) => {
        if (sortKey === 'label') {
            return asc ? a.label.localeCompare(b.label, 'ja') : b.label.localeCompare(a.label, 'ja');
        }
        const va = Number(a[sortKey] || 0);
        const vb = Number(b[sortKey] || 0);
        if (va !== vb) return asc ? va - vb : vb - va;
        return b.sec - a.sec;
    });

    const cellClass = (k) => (sortKey === k ? ' class="highlight-col"' : '');

    enriched.forEach(lu => {
        const cls = lu.pm >= 0 ? 'diff-pos' : 'diff-neg';
        const pmHighlight = sortKey === 'avg_pm' ? ' highlight-col' : '';
        const p10Highlight = sortKey === 'per10' ? ' highlight-col' : '';
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="font-weight:600;"${cellClass('label')}>${lu.label}</td>
            <td style="text-align:center;"${cellClass('games')}>${lu.games}/${totalGames}試合</td>
            <td${cellClass('avg_sec')}><b>${fmtSecToMinSec(lu.avg_sec)}</b> <small style="color:#64748b;">(計${lu.time_str})</small></td>
            <td style="text-align:center;"${cellClass('avg_gf')}><b>${lu.avg_gf.toFixed(1)} - ${lu.avg_ga.toFixed(1)}</b> <small style="color:#64748b;">(${lu.gf}-${lu.ga})</small></td>
            <td class="${cls}${pmHighlight}"><b>${fmtSigned(lu.avg_pm, 1)}</b> <small>(${fmtSigned(lu.pm)})</small></td>
            <td class="${cls}${p10Highlight}">${fmtSigned(lu.per10, 2)}</td>
        `;
        tbody.appendChild(tr);
    });
}

function renderPlayerQuarterAndStints(gData, player, suffix) {
    document.getElementById(`pbp-q-title-${suffix}`).textContent = `${player} のクォーター別・スティント別推移`;
    const qTbody = document.querySelector(`#pbp-q-table-${suffix} tbody`);
    qTbody.innerHTML = '';

    const qList = (gData.player_quarters || {})[player] || [];
    qList.forEach(qd => {
        const cls = qd.pm >= 0 ? 'diff-pos' : 'diff-neg';
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="font-weight:700; text-align:center;">${qd.q}</td>
            <td>${qd.time_str}</td>
            <td style="font-weight:800;">${qd.pts}</td>
            <td style="text-align:center;">${qd['2p']}</td>
            <td style="text-align:center;">${qd['3p']}</td>
            <td style="text-align:center;">${qd.ft}</td>
            <td>${qd.reb}</td>
            <td>${qd.ast}</td>
            <td>${qd.to}</td>
            <td class="${cls}">${fmtSigned(qd.pm)}</td>
            <td style="text-align:left;">${qd.note}</td>
        `;
        qTbody.appendChild(tr);
    });

    const stintsBox = document.getElementById(`pbp-stints-${suffix}`);
    const stints = ((gData.player_stints || {})[player]) || [];
    if (stints.length === 0) {
        stintsBox.innerHTML = '<div class="stint-item">スティント記録なし</div>';
        return;
    }
    stintsBox.innerHTML = stints.map((st, idx) => {
        const pmStr = fmtSigned(st.plus_minus);
        const pmCls = st.plus_minus >= 0 ? 'diff-pos' : 'diff-neg';
        const evStr = (st.events && st.events.length > 0) ? st.events.join(' → ') : 'オフボール・守備中心の出場区間';
        return `
            <div class="stint-item">
                <b>スティント${idx + 1} (${st.q_start} ${st.start_time_str}〜${st.q_end} ${st.end_time_str} / ${st.duration_str} / ${st.gf}-${st.ga}, <span class="${pmCls}">${pmStr}</span>)</b><br>
                <span style="color:#475569;">${evStr}</span> ➔ <span class="stint-trigger-badge">${st.exit_trigger}</span>
            </div>
        `;
    }).join('');
}

// =========================================================================
// 12. ファン向けエンタメコンテンツ（称号バッジ・類似選手・同窓/同期・ファンゾーン）
// =========================================================================

function getPlayerStyleBadges(player) {
    const badges = [];
    const gp = player['出場試合数'] || 0;
    if (gp === 0) return '';

    const pts = player['ポイント'] || 0;
    const reb = player['トータルリバウンド数'] || 0;
    const or = player['オフェンスリバウンド数'] || 0;
    const ast = player['アシスト数'] || 0;
    const stl = player['スティール数'] || 0;
    const blk = player['ブロック数'] || 0;
    const min = player['出場時間_分'] || 0;
    const efg = player[getRuleKey('eFG%')] || 0;
    const p3 = player[getRuleKey('3P%')] || 0;
    const p3m = player['通算']?.['3P_成功'] || 0;
    const fga = player['通算']?.['FGA'] || 0;
    const rel = player['堅実性'] || 0;
    const def = player['守備的圧力'] || 0;
    const heaves = player['通算']?.['ヒーブ除外数'] || 0;

    if (pts >= 13.0) badges.push({ text: '🔥 エーススコアラー', cls: 'rose' });
    else if (pts >= 10.0) badges.push({ text: '⚔️ 二桁得点アタッカー', cls: 'rose' });

    if (p3m >= 8 && p3 >= 35.0) badges.push({ text: '🎯 3Pスナイパー', cls: 'gold' });
    if (fga >= 20 && efg >= 55.0) badges.push({ text: '👑 高効率フィニッシャー', cls: 'gold' });

    if (reb >= 8.0) badges.push({ text: '💪 リバウンドクイーン', cls: 'emerald' });
    if (or >= 2.2) badges.push({ text: '🔥 セカンドチャンス職人', cls: 'emerald' });

    if (ast >= 4.0) badges.push({ text: '🪄 コート上の司令塔', cls: 'gold' });
    else if (ast >= 2.8) badges.push({ text: '🎼 プレーメイカー', cls: '' });

    if (def >= 8.0 || stl >= 1.8 || blk >= 1.0) badges.push({ text: '🛡️ 鉄壁ディフェンダー', cls: 'emerald' });
    if (min >= 12.0 && rel >= 10.0) badges.push({ text: '💎 ミス知らずの仕事人', cls: '' });
    if (heaves > 0) badges.push({ text: '⚡ 勇敢なブザービーター', cls: 'gold' });
    if (min >= 28.0) badges.push({ text: '⏱ フル稼働の鉄人', cls: '' });

    if (badges.length === 0) {
        if (player['PTS_per40'] >= 15.0) badges.push({ text: '⚡ 短時間得点スパーク', cls: '' });
        else badges.push({ text: '🏀 チーム貢献ロールプレーヤー', cls: '' });
    }

    return `<div class="player-title-badges">` +
        badges.map(b => `<span class="title-badge ${b.cls}">${b.text}</span>`).join('') +
        `</div>`;
}

function normalizePosCode(raw) {
    return String(raw || '')
        .replace(/[Ａ-Ｚａ-ｚ／]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
        .trim()
        .toUpperCase();
}

function getPosNumericRank(raw) {
    const tokens = normalizePosCode(raw).split('/').filter(Boolean);
    const map = { PG: 1, G: 1.5, SG: 2, SF: 3, F: 3.5, PF: 4, C: 5 };
    const vals = tokens.map(t => map[t]).filter(v => v !== undefined);
    if (vals.length === 0) return null;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function isPositionCompatibleForSimilarity(posA, posB) {
    const tokensA = normalizePosCode(posA).split('/').filter(Boolean);
    const tokensB = normalizePosCode(posB).split('/').filter(Boolean);
    const isGuard = (ts) => ts.length > 0 && ts.every(t => t === 'PG' || t === 'SG' || t === 'G');
    const isCenter = (ts) => ts.length > 0 && ts.every(t => t === 'C');
    // PG/SG と C の選手同士は類似候補から完全除外
    if ((isGuard(tokensA) && isCenter(tokensB)) || (isCenter(tokensA) && isGuard(tokensB))) {
        return false;
    }
    return true;
}

function getSimilarPlayers(targetPlayer, topN = 3) {
    const pool = APP_STATE.players.filter(p =>
        p['出場時間_分'] >= 5
        && p['選手名'] !== targetPlayer['選手名']
        && isPositionCompatibleForSimilarity(targetPlayer['ポジション'], p['ポジション'])
    );
    if (pool.length === 0) return [];

    const efgKey = getRuleKey('eFG%');
    const maxV = {
        pts: Math.max(...APP_STATE.players.map(d => d['ポイント'] || 0), 1),
        efg: Math.max(...APP_STATE.players.filter(d => (d['通算']?.FGA || 0) >= 5).map(d => d[efgKey] || 0), 60),
        rel: Math.max(...APP_STATE.players.map(d => d['堅実性'] || 0), 1),
        extra: Math.max(...APP_STATE.players.map(d => d['攻撃権創出'] || 0), 1),
        def: Math.max(...APP_STATE.players.map(d => d['守備的圧力'] || 0), 1),
        ast: Math.max(...APP_STATE.players.map(d => d['アシスト数'] || 0), 1)
    };

    const toVec = (p) => [
        (p['ポイント'] || 0) / maxV.pts,
        Math.min((p[efgKey] || 0) / maxV.efg, 1.0),
        Math.min((p['堅実性'] || 0) / maxV.rel, 1.0),
        (p['攻撃権創出'] || 0) / maxV.extra,
        (p['守備的圧力'] || 0) / maxV.def,
        (p['アシスト数'] || 0) / maxV.ast
    ];

    const vTarget = toVec(targetPlayer);
    const targetPosRank = getPosNumericRank(targetPlayer['ポジション']);

    const scored = pool.map(p => {
        const vp = toVec(p);
        let sqDist = 0;
        for (let i = 0; i < vTarget.length; i++) {
            sqDist += Math.pow(vTarget[i] - vp[i], 2);
        }
        const candPosRank = getPosNumericRank(p['ポジション']);
        const posPenalty = (targetPosRank !== null && candPosRank !== null)
            ? Math.abs(targetPosRank - candPosRank) * 0.03
            : 0;
        const dist = Math.sqrt(sqDist / vTarget.length) + posPenalty;
        const simPct = Math.max(0, Math.min(99, Math.round((1 - dist * 1.15) * 100)));
        return { player: p, simPct, dist };
    });

    scored.sort((a, b) => a.dist - b.dist);
    return scored.slice(0, topN);
}

// -------------------------------------------------------------------------
// 出身校名の正規化（同窓判定の比較専用。表示テキストは元データのまま）
// -------------------------------------------------------------------------
// 校名変更・略称・異体字のうち「同一校」と確定できるものだけを明示マッピング（キー＝機械的正規化後）
const SCHOOL_ALIAS_MAP = {
    hs: {
        '柴田学園大付柴田学園': '柴田学園'   // 2022年 柴田学園高 → 柴田学園大学附属柴田学園高（校名変更・同一校）
    },
    univ: {
        '日本体育大': '日本体大',
        '大阪体育大': '大阪体大',
        '日本女子体育大': '日本女体大'
    }
};
const SCHOOL_INVALID_VALUES = new Set(['', '-', '－', 'ー', '―', '—', '不明', '不詳', '未定', '未登録', 'なし', '無し', 'null', 'undefined', 'n/a', 'na', 'unknown']);
const SCHOOL_PREF_PREFIX_RE = /^(?:北海|青森|岩手|宮城|秋田|山形|福島|茨城|栃木|群馬|埼玉|千葉|東京|神奈川|新潟|富山|石川|福井|山梨|長野|岐阜|静岡|愛知|三重|滋賀|京都|大阪|兵庫|奈良|和歌山|鳥取|島根|岡山|広島|山口|徳島|香川|愛媛|高知|福岡|佐賀|長崎|熊本|大分|宮崎|鹿児島|沖縄)?(?:県立|府立|都立|道立|市立)/;

// type: 'hs' | 'univ'。未登録値は null。戻り値は種別接頭辞付きキー（高校と大学は衝突しない）
function normalizeSchoolKey(raw, type) {
    if (raw === null || raw === undefined) return null;
    let s = String(raw).normalize('NFKC').replace(/[\s\u3000]+/g, '').trim();
    if (SCHOOL_INVALID_VALUES.has(s.toLowerCase())) return null;
    s = s.replace(/鷗/g, '鴎').replace(SCHOOL_PREF_PREFIX_RE, '');
    s = s.replace(/[・･·.,、，()（）「」『』"'“”]/g, '');
    s = s.replace(/大学(?=[附付])/g, '大').replace(/[附付]属?/g, '付');
    if (type === 'hs') {
        s = s.replace(/大学/g, '大').replace(/(?:高等学校|高校|高)$/, '');
    } else {
        s = s.replace(/女子大(?:学)?$/, '女大').replace(/大学$/, '大');
    }
    if (!s) return null;
    const canon = (SCHOOL_ALIAS_MAP[type] || {})[s];
    return `${type}:${canon || s}`;
}

// 同一キーに集約された元表記のうち最頻（同数は先着）を表示名に採用（比較には使わない）
function pickSchoolLabel(rawList) {
    const cnt = new Map();
    rawList.forEach(r => cnt.set(r, (cnt.get(r) || 0) + 1));
    let best = '', bestN = 0;
    cnt.forEach((n, r) => { if (n > bestN) { best = r; bestN = n; } });
    return best;
}

function renderPlayerConnectionsCard(player) {
    const container = document.getElementById('player-connections-card');
    if (!container) return;

    const isEeTarget = isEarlyEntryPlayer(player);
    const connectionPool = [...APP_STATE.players, ...getDivisionEarlyEntryPlayers()];

    // 1. 似ている選手 TOP3（Wリーグ公式戦出場スタッツがある通常選手のみ）
    const similars = isEeTarget ? [] : getSimilarPlayers(player, 3);
    const similarHtml = similars.length > 0
        ? similars.map(item => {
            const sp = item.player;
            return `
                <div class="similar-item" data-jump="${escapeHtmlStr(sp['選手名'])}">
                    <div class="table-player-cell">
                        ${getPlayerPhotoHtml(sp, 'table-avatar')}
                        <div>
                            <div class="similar-player-name">${escapeHtmlStr(sp['選手名'])}${getPlayerStatusBadgeHtml(sp, true)}</div>
                            <div class="similar-player-meta">
                                ${getTeamLogoHtml(sp, 'team-logo-inline')}${escapeHtmlStr(getTeamNickname(getPlayerDisplayTeam(sp)))} |
                                ${sp['ポイント'].toFixed(1)}P / ${sp['トータルリバウンド数'].toFixed(1)}R / ${sp['アシスト数'].toFixed(1)}A
                            </div>
                        </div>
                    </div>
                    <span class="sim-score-pill">類似度 ${item.simPct}%</span>
                </div>
            `;
        }).join('')
        : `<div class="conn-empty-note">出場データが蓄積されると類似タイプが表示されます</div>`;

    // 2. 同じ高校・大学出身の同窓選手（アーリーエントリー選手も合流）
    const hs = player['出身高校'];
    const univ = player['出身大学'];
    const hsKey = normalizeSchoolKey(hs, 'hs');
    const univKey = normalizeSchoolKey(univ, 'univ');
    const sameHs = hsKey
        ? connectionPool.filter(p => p['選手名'] !== player['選手名'] && normalizeSchoolKey(p['出身高校'], 'hs') === hsKey)
        : [];
    const sameUniv = univKey
        ? connectionPool.filter(p => p['選手名'] !== player['選手名'] && normalizeSchoolKey(p['出身大学'], 'univ') === univKey)
        : [];

    const makeChip = (p, isExtra = false) => {
        const safeNum = getSafePlayerNum(p);
        const eeTitle = isEarlyEntryPlayer(p) ? ' [EE]' : '';
        const chipTitle = `${p['チーム名']}${safeNum ? ` (#${safeNum})` : ''}${eeTitle}`;
        return `
        <span class="alumni-chip${isExtra ? ' is-alumni-extra' : ''}" data-jump="${escapeHtmlStr(p['選手名'])}" title="${escapeHtmlStr(chipTitle)}">
            ${getPlayerPhotoHtml(p, '')}
            <span>${escapeHtmlStr(p['選手名'])}${getEarlyEntryPillHtml(p, true)} <small style="color:#64748b;">(${escapeHtmlStr(getTeamNickname(p['チーム名']))})</small></span>
        </span>
    `;
    };

    const ALUMNI_PREVIEW_LIMIT = 5;
    const buildAlumniChipsBlock = (list) => {
        if (!list || list.length === 0) {
            return `<div class="conn-empty-note">プレミア他に該当なし</div>`;
        }
        const hasMore = list.length > ALUMNI_PREVIEW_LIMIT;
        const remaining = list.length - ALUMNI_PREVIEW_LIMIT;
        const chipsHtml = list.map((p, idx) => makeChip(p, hasMore && idx >= ALUMNI_PREVIEW_LIMIT)).join('');
        const toggleHtml = hasMore
            ? `<button type="button" class="alumni-toggle-btn" aria-expanded="false" data-remaining="${remaining}">すべて表示（残り${remaining}名）</button>`
            : '';
        return `<div class="alumni-chips${hasMore ? ' is-collapsed' : ''}">${chipsHtml}</div>${toggleHtml}`;
    };

    let schoolHtml = '';
    if (hsKey) {
        schoolHtml += `<div class="chip-group-label">🏫 ${escapeHtmlStr(hs)} 出身の同窓 (${sameHs.length}名)</div>`;
        schoolHtml += buildAlumniChipsBlock(sameHs);
    }
    if (univKey) {
        schoolHtml += `<div class="chip-group-label">🎓 ${escapeHtmlStr(univ)} 出身の同窓 (${sameUniv.length}名)</div>`;
        schoolHtml += buildAlumniChipsBlock(sameUniv);
    }
    if (!schoolHtml) {
        schoolHtml = `<div class="conn-empty-note">国内高校・大学データなし</div>`;
    }

    // 3. 同じ学年の同期 & 古巣チームメイト
    const cohortYr = getPlayerCohortYear(player);
    const sameCohort = cohortYr
        ? connectionPool.filter(p => p['選手名'] !== player['選手名'] && getPlayerCohortYear(p) === cohortYr)
        : [];
    const formerTeams = player['古巣チーム'] || [];

    let cohortHtml = '';
    if (cohortYr) {
        cohortHtml += `<div class="chip-group-label">🌸 ${cohortYr}年度世代の同期 (${sameCohort.length}名)</div>`;
        cohortHtml += sameCohort.length > 0
            ? `<div class="alumni-chips">${sameCohort.map(p => makeChip(p, false)).join('')}</div>`
            : `<div class="conn-empty-note">プレミア他に該当なし</div>`;
    }
    if (formerTeams.length > 0) {
        cohortHtml += `<div class="chip-group-label" style="margin-top:10px;">🔄 過去に所属した古巣チーム</div>`;
        cohortHtml += `<div class="conn-former-teams">${formerTeams.map(escapeHtmlStr).join(' → ')}</div>`;
    }

    container.classList.toggle('is-ee-connections', isEeTarget);
    container.innerHTML = `
        ${isEeTarget ? '' : `
        <div class="conn-card">
            <h3>🤝 プレースタイルが似ている選手 TOP3</h3>
            <div class="similar-list">${similarHtml}</div>
        </div>`}
        <div class="conn-card">
            <h3>🎓 同じ出身校（高校・大学）の同窓選手</h3>
            ${schoolHtml}
        </div>
        <div class="conn-card">
            <h3>🌸 同じ学年の同期ライバル &amp; 古巣</h3>
            ${cohortHtml}
        </div>
    `;

    container.querySelectorAll('[data-jump]').forEach(el => {
        el.addEventListener('click', () => {
            jumpToPlayerDetail(el.dataset.jump);
        });
    });

    container.querySelectorAll('.alumni-toggle-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const chipsWrap = btn.previousElementSibling;
            if (!chipsWrap || !chipsWrap.classList.contains('alumni-chips')) return;
            const nextExpanded = btn.getAttribute('aria-expanded') !== 'true';
            chipsWrap.classList.toggle('is-collapsed', !nextExpanded);
            btn.setAttribute('aria-expanded', String(nextExpanded));
            const rem = btn.dataset.remaining || '';
            const isEn = document.documentElement.lang === 'en' || document.body.classList.contains('lang-en');
            btn.textContent = nextExpanded
                ? (isEn ? 'Show less' : '折りたたむ')
                : (isEn ? `Show all (+${rem})` : `すべて表示（残り${rem}名）`);
        });
    });
}

// -------------------------------------------------------------------------
// TAB 4: ファンゾーン（ベスト5・急上昇・対戦カード予習・公式日程&会場・学閥ランキング）
// -------------------------------------------------------------------------
function initFanZoneSelects() {
    const dateSelect = document.getElementById('fanzone-date-select');
    if (dateSelect) {
        const dateMetaMap = {};
        APP_STATE.players.forEach(p => {
            (p['試合ログ'] || []).forEach(g => {
                const d = g['試合日'];
                if (!dateMetaMap[d]) {
                    dateMetaMap[d] = { week: g['週'] || '', dow: g['曜日'] || '', cities: new Set() };
                }
                if (g['週'] && !dateMetaMap[d].week) dateMetaMap[d].week = g['週'];
                if (g['曜日'] && !dateMetaMap[d].dow) dateMetaMap[d].dow = g['曜日'];
                if (g['開催都市']) dateMetaMap[d].cities.add(g['開催都市']);
            });
        });
        const sortedDates = Object.keys(dateMetaMap).sort().reverse();
        dateSelect.innerHTML = '';
        sortedDates.forEach(d => {
            const meta = dateMetaMap[d];
            let dow = meta.dow;
            if (!dow) {
                const parts = String(d).split('/');
                if (parts.length === 3) {
                    const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
                    if (!isNaN(dt.getTime())) {
                        dow = ['日', '月', '火', '水', '木', '金', '土'][dt.getDay()];
                    }
                }
            }
            const dotDate = String(d).replace(/\//g, '.');
            const dowPart = dow ? `(${dow})` : '';
            const weekPart = meta.week ? ` ${meta.week}` : '';
            const opt = document.createElement('option');
            opt.value = d;
            opt.textContent = `${dotDate}${dowPart}${weekPart}`;
            dateSelect.appendChild(opt);
        });
    }

    const teamA = document.getElementById('matchup-team-a');
    const teamB = document.getElementById('matchup-team-b');
    if (teamA && teamB) {
        const teams = APP_STATE.teams.map(t => t['チーム名']);
        teamA.innerHTML = '';
        teamB.innerHTML = '';
        teams.forEach((t) => {
            const opt1 = document.createElement('option');
            opt1.value = t;
            opt1.textContent = getTeamNickname(t);
            teamA.appendChild(opt1);

            const opt2 = document.createElement('option');
            opt2.value = t;
            opt2.textContent = getTeamNickname(t);
            teamB.appendChild(opt2);
        });
        if (teams.length >= 2) {
            teamA.value = teams[0];
            teamB.value = teams.includes('富士通 レッドウェーブ') ? '富士通 レッドウェーブ' : teams[1];
        }
    }

    // スケジュール表のフィルタセレクト初期化
    const schedWeekSel = document.getElementById('fanzone-sched-week');
    if (schedWeekSel && APP_STATE.schedule) {
        const weeks = [...new Set(APP_STATE.schedule.map(s => s['週']).filter(Boolean))];
        schedWeekSel.innerHTML = `<option value="all">すべての週 (全${weeks.length}節)</option>`;
        weeks.forEach(w => {
            const opt = document.createElement('option');
            opt.value = w;
            opt.textContent = w;
            schedWeekSel.appendChild(opt);
        });

        // データ更新時の次の日程（未実施で最も早い試合の週）をデフォルト選択
        const schedLeagueVal = document.getElementById('fanzone-sched-league')?.value || 'プレミア';
        const upcomingInLeague = APP_STATE.schedule
            .filter(s => !s['実施済'] && (schedLeagueVal === 'all' || s['リーグ'] === schedLeagueVal))
            .sort((a, b) => String(a['試合日'] || '').localeCompare(String(b['試合日'] || '')));
        const upcomingAny = upcomingInLeague.length > 0
            ? upcomingInLeague
            : APP_STATE.schedule
                .filter(s => !s['実施済'])
                .sort((a, b) => String(a['試合日'] || '').localeCompare(String(b['試合日'] || '')));
        const defaultWeek = upcomingAny[0]?.['週'] || weeks[weeks.length - 1] || 'all';
        if (defaultWeek && weeks.includes(defaultWeek)) {
            schedWeekSel.value = defaultWeek;
        }
    }
    populateFanZoneSchedTeamSelect();

    // デフォルトの対戦カード予習を、スケジュール一覧の1番上に表示される試合に合わせる
    if (teamA && teamB && Array.isArray(APP_STATE.schedule) && APP_STATE.schedule.length > 0) {
        const currentTeams = APP_STATE.teams.map(t => t['チーム名']);
        const leagueVal = document.getElementById('fanzone-sched-league')?.value || (APP_STATE.league === 'future' ? 'フューチャー' : 'プレミア');
        const weekVal = document.getElementById('fanzone-sched-week')?.value || 'all';
        const teamVal = document.getElementById('fanzone-sched-team')?.value || 'all';
        const statusVal = document.getElementById('fanzone-sched-status')?.value || 'all';

        const topRow = APP_STATE.schedule.find(s => {
            if (leagueVal !== 'all' && s['リーグ'] !== leagueVal) return false;
            if (weekVal !== 'all' && s['週'] !== weekVal) return false;
            if (teamVal !== 'all' && s['HOME正式名'] !== teamVal && s['AWAY正式名'] !== teamVal) return false;
            if (statusVal === 'upcoming' && s['実施済']) return false;
            if (statusVal === 'played' && !s['実施済']) return false;
            return currentTeams.includes(s['HOME正式名']) && currentTeams.includes(s['AWAY正式名']);
        });

        if (topRow) {
            teamA.value = topRow['HOME正式名'];
            teamB.value = topRow['AWAY正式名'];
        }
    }
}

function populateFanZoneSchedTeamSelect() {
    const schedTeamSel = document.getElementById('fanzone-sched-team');
    if (!schedTeamSel || !APP_STATE.schedule) return;

    const prevVal = schedTeamSel.value || 'all';
    const leagueVal = document.getElementById('fanzone-sched-league')?.value || 'プレミア';
    const premTeams = [...new Set(APP_STATE.schedule.filter(s => s['リーグ'] === 'プレミア').flatMap(s => [s['HOME正式名'], s['AWAY正式名']]).filter(Boolean))];
    const futTeams = [...new Set(APP_STATE.schedule.filter(s => s['リーグ'] !== 'プレミア').flatMap(s => [s['HOME正式名'], s['AWAY正式名']]).filter(Boolean))];

    schedTeamSel.innerHTML = `<option value="all">すべてのチーム</option>`;
    const validTeams = [];

    if (leagueVal === 'プレミア') {
        premTeams.forEach(t => {
            const opt = document.createElement('option');
            opt.value = t;
            opt.textContent = getTeamNickname(t);
            schedTeamSel.appendChild(opt);
            validTeams.push(t);
        });
    } else if (leagueVal === 'フューチャー') {
        futTeams.forEach(t => {
            const opt = document.createElement('option');
            opt.value = t;
            opt.textContent = getTeamNickname(t);
            schedTeamSel.appendChild(opt);
            validTeams.push(t);
        });
    } else {
        if (premTeams.length > 0) {
            const grpP = document.createElement('optgroup');
            grpP.label = 'Wリーグ プレミア';
            premTeams.forEach(t => {
                const opt = document.createElement('option');
                opt.value = t;
                opt.textContent = getTeamNickname(t);
                grpP.appendChild(opt);
                validTeams.push(t);
            });
            schedTeamSel.appendChild(grpP);
        }
        if (futTeams.length > 0) {
            const grpF = document.createElement('optgroup');
            grpF.label = 'Wリーグ フューチャー';
            futTeams.forEach(t => {
                const opt = document.createElement('option');
                opt.value = t;
                opt.textContent = getTeamNickname(t);
                grpF.appendChild(opt);
                validTeams.push(t);
            });
            schedTeamSel.appendChild(grpF);
        }
    }

    schedTeamSel.value = validTeams.includes(prevVal) ? prevVal : 'all';
}

function renderFanZoneTab() {
    renderFanZoneBest5AndHot();
    renderFanZoneMatchup();
    renderFanZoneSchedule();
    renderFanZoneSchoolRanking();
}

function renderFanZoneBest5AndHot() {
    const dateSelect = document.getElementById('fanzone-date-select');
    const best5Grid = document.getElementById('fanzone-best5-grid');
    const hotGrid = document.getElementById('fanzone-hot-grid');
    if (!dateSelect || !best5Grid || !hotGrid) return;

    const targetDate = dateSelect.value;
    const dayAll = [];
    APP_STATE.players.forEach(p => {
        const g = (p['試合ログ'] || []).find(log => log['試合日'] === targetDate && log['出場フラグ']);
        if (g) {
            dayAll.push({ player: p, game: g });
        }
    });
    const dayQual = dayAll.filter(x => Number(x.game['出場時間_分'] || 0) >= 10);
    const dayPerformances = dayQual.length >= 5 ? dayQual : dayAll;

    const fmtSignedWi = (v) => {
        if (v === null || v === undefined || Number.isNaN(Number(v))) return '-';
        return Number(v).toFixed(1);
    };

    dayPerformances.sort((a, b) => {
        const wa = Number(a.game['W_IMPACT'] ?? -999);
        const wb = Number(b.game['W_IMPACT'] ?? -999);
        if (wb !== wa) return wb - wa;
        return b.game['ポイント'] - a.game['ポイント'];
    });

    function buildBest5MvpMedalSvg(idPrefix, options = {}) {
        const safePrefix = String(idPrefix || 'best5').replace(/[^a-zA-Z0-9_-]/g, '') || 'best5';
        const gradId = `${safePrefix}MvpMedalGrad`;
        const a11yAttr = options.ariaHidden ? 'aria-hidden="true"' : 'role="img" aria-label="MVP"';
        return `
        <svg class="best5-mvp-medal" viewBox="0 0 64 70" ${a11yAttr}>
            <polygon points="18,40 12,68 25,60 32,68 32,40" fill="#dc2626"/>
            <polygon points="46,40 52,68 39,60 32,68 32,40" fill="#b91c1c"/>
            <defs>
                <linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stop-color="#fde047"/>
                    <stop offset="55%" stop-color="#f59e0b"/>
                    <stop offset="100%" stop-color="#b45309"/>
                </linearGradient>
            </defs>
            <circle cx="32" cy="26" r="22" fill="url(#${gradId})" stroke="#fffbeb" stroke-width="2.5"/>
            <circle cx="32" cy="26" r="17" fill="none" stroke="#fef08a" stroke-width="1.3" stroke-dasharray="2 2"/>
            <text x="32" y="21" text-anchor="middle" fill="#ffffff" font-size="11">👑</text>
            <text x="32" y="34" text-anchor="middle" fill="#78350f" font-size="12" font-weight="900">MVP</text>
        </svg>
    `;
    }
    window.buildBest5MvpMedalSvg = buildBest5MvpMedalSvg;
    const mvpMedalSvg = buildBest5MvpMedalSvg('best5');

    const top5 = dayPerformances.slice(0, 5);
    best5Grid.innerHTML = top5.map((item, idx) => {
        const p = item.player;
        const g = item.game;
        const wlBadge = `<span class="wl-badge ${g['勝敗'] === 'W' ? 'wl-w' : 'wl-l'}">${g['勝敗']} ${g['スコア']}</span>`;
        const isMvp = idx === 0;
        const badgeHtml = isMvp
            ? mvpMedalSvg
            : `<span class="best5-rank-ribbon">BEST #${idx + 1}</span>`;
        return `
            <div class="best5-card${isMvp ? ' is-mvp-rank' : ''}" data-jump="${p['選手名']}">
                ${badgeHtml}
                ${getPlayerPhotoHtml(p, 'best5-avatar')}
                <div class="best5-name">#${p['背番号']} ${p['選手名']}</div>
                <div class="best5-team">${getTeamLogoHtml(p, 'team-logo-inline')}${getTeamNickname(p['チーム名'])} | vs ${getTeamNickname(g['対戦相手'])} ${wlBadge}</div>
                <div class="best5-statline">
                    <span class="best5-pts" style="color:#D63649;">${g['ポイント']} PTS</span> /
                    ${g['トータルリバウンド数']} REB / ${g['アシスト数']} AST<br>
                    <span style="color:#9E7E45; font-weight:800;">WIA+: ${fmtSignedWi(g['W_IMPACT'])}</span> (${g['出場時間']})
                </div>
            </div>
        `;
    }).join('');

    // 直近2試合のブレイク選手 (Hot Players: 自チームの最新終了試合に出場した選手から WIA+ の上昇幅で選出)
    const teamLatestGameDate = {};
    const updateTeamLatestDate = (teamName, dateStr) => {
        if (!teamName || !dateStr) return;
        if (!teamLatestGameDate[teamName] || dateStr > teamLatestGameDate[teamName]) {
            teamLatestGameDate[teamName] = dateStr;
        }
    };
    (APP_STATE.schedule || []).forEach(g => {
        if (!g || !g['実施済'] || !g['試合日']) return;
        updateTeamLatestDate(g['HOME正式名'] || g['HOME'], g['試合日']);
        updateTeamLatestDate(g['AWAY正式名'] || g['AWAY'], g['試合日']);
    });
    APP_STATE.players.forEach(p => {
        if (isFreeAgentPlayer(p)) return;
        const logs = p['試合ログ'] || [];
        if (logs.length > 0) {
            updateTeamLatestDate(p['チーム名'], logs[logs.length - 1]['試合日']);
        }
    });

    const hotStrict = [];
    const hotFallback = [];
    APP_STATE.players.forEach(p => {
        if (isFreeAgentPlayer(p)) return;
        const playedLogs = (p['試合ログ'] || []).filter(g => g['出場フラグ']);
        if (playedLogs.length >= 3) {
            const latestTeamDate = teamLatestGameDate[p['チーム名']] || '';
            const playerLatestDate = playedLogs[playedLogs.length - 1]['試合日'] || '';
            if (latestTeamDate && playerLatestDate !== latestTeamDate) return;

            const last2 = playedLogs.slice(-2);
            const last2Min = (Number(last2[0]['出場時間_分'] || 0) + Number(last2[1]['出場時間_分'] || 0)) / 2.0;
            const last2Pts = (Number(last2[0]['ポイント'] || 0) + Number(last2[1]['ポイント'] || 0)) / 2.0;
            const last2Wi = (Number(last2[0]['W_IMPACT'] || 0) + Number(last2[1]['W_IMPACT'] || 0)) / 2.0;
            const seasonWi = Number(p['W_IMPACT'] || 0);
            const diffPts = last2Pts - Number(p['ポイント'] || 0);
            const diffWi = last2Wi - seasonWi;
            const rec = {
                player: p,
                last2Min,
                last2Pts,
                last2Wi,
                seasonWi,
                diffPts,
                diffWi
            };
            if (last2Wi >= 100 && diffWi > 3.0 && last2Min >= 8) {
                hotStrict.push(rec);
            } else if (diffWi > 3.0 && last2Min >= 8) {
                hotFallback.push(rec);
            }
        }
    });

    hotStrict.sort((a, b) => b.diffWi - a.diffWi || b.last2Wi - a.last2Wi);
    hotFallback.sort((a, b) => b.diffWi - a.diffWi || b.last2Wi - a.last2Wi);
    const hotCandidates = [...hotStrict, ...hotFallback];
    hotGrid.innerHTML = hotCandidates.slice(0, 6).map(item => {
        const p = item.player;
        return `
            <div class="hot-card" data-jump="${p['選手名']}">
                ${getPlayerPhotoHtml(p, 'hot-avatar')}
                <div class="hot-card-body">
                    <div class="hot-card-name">#${p['背番号']} ${p['選手名']} <small class="hot-card-team">(${getTeamNickname(p['チーム名'])})</small></div>
                    <div class="hot-card-stat">
                        直近2試合 WIA+: <b style="color:#9E7E45;">${fmtSignedWi(item.last2Wi)}</b>
                        <span class="diff-pos">(+${item.diffWi.toFixed(1)} UP!)</span>
                    </div>
                    <div class="hot-card-sub">
                        通算 WIA+: ${fmtSignedWi(item.seasonWi)} / 直近平均: ${item.last2Pts.toFixed(1)} PPG
                    </div>
                </div>
            </div>
        `;
    }).join('');

    best5Grid.querySelectorAll('[data-jump]').forEach(el => {
        el.addEventListener('click', () => jumpToPlayerDetail(el.dataset.jump));
    });
    hotGrid.querySelectorAll('[data-jump]').forEach(el => {
        el.addEventListener('click', () => jumpToPlayerDetail(el.dataset.jump));
    });
}

function injectOfficialLinksTeamLogos() {
    const cards = document.querySelectorAll('#tab-links .team-link-card');
    if (!cards || cards.length === 0) return;

    const allTeams = [
        ...(APP_STATE.bundle?.premier?.teams || []),
        ...(APP_STATE.bundle?.future?.teams || []),
        ...(APP_STATE.teams || [])
    ];
    const teamMap = {};
    allTeams.forEach(t => { if (t && t['チーム名']) teamMap[t['チーム名']] = t; });

    cards.forEach(card => {
        if (card.dataset.logoInjected === '1') return;
        const nickEl = card.querySelector('.team-link-nick');
        const fullEl = card.querySelector('.team-link-full');
        if (!nickEl || !fullEl) return;

        const fullName = fullEl.textContent.trim();
        const teamColor = getTeamUniformColors(fullName).main;
        if (teamColor) {
            nickEl.style.color = teamColor;
        }
        const logoHtml = getTeamLogoHtml(teamMap[fullName] || fullName, 'team-logo-inline team-link-logo');
        if (!logoHtml) return;

        const head = document.createElement('div');
        head.className = 'team-link-head';
        head.innerHTML = logoHtml;
        nickEl.parentNode.insertBefore(head, nickEl);
        head.appendChild(nickEl);
        card.dataset.logoInjected = '1';
    });
}

function renderFanZoneMatchup() {
    const selA = document.getElementById('matchup-team-a');
    const selB = document.getElementById('matchup-team-b');
    const overviewBox = document.getElementById('matchup-overview-box');
    const keyPlayersBox = document.getElementById('matchup-key-players');
    const storyBox = document.getElementById('matchup-storylines');
    if (!selA || !selB || !overviewBox || !keyPlayersBox || !storyBox) return;

    const teamAName = selA.value;
    const teamBName = selB.value;
    const teamA = APP_STATE.teams.find(t => t['チーム名'] === teamAName);
    const teamB = APP_STATE.teams.find(t => t['チーム名'] === teamBName);
    if (!teamA || !teamB) return;

    // 今後の対戦スケジュール（凱旋・地元選手ハイライト用にも使用）
    const upcomingH2H = (APP_STATE.schedule || [])
        .filter(s =>
            !s['実施済'] &&
            ((s['HOME正式名'] === teamAName && s['AWAY正式名'] === teamBName) ||
                (s['HOME正式名'] === teamBName && s['AWAY正式名'] === teamAName))
        )
        .sort((a, b) => String(a['試合日'] || '').localeCompare(String(b['試合日'] || '')));

    const visibleUpcoming = [];
    if (upcomingH2H.length > 0) {
        const firstWeek = upcomingH2H[0]['週'];
        visibleUpcoming.push(upcomingH2H[0]);
        if (upcomingH2H.length >= 2 && upcomingH2H[1]['週'] === firstWeek) {
            visibleUpcoming.push(upcomingH2H[1]);
        }
    }

    if (window.WLeagueMatchCenterPreview && typeof window.WLeagueMatchCenterPreview.renderMatchupOverviewHtml === 'function') {
        overviewBox.innerHTML = window.WLeagueMatchCenterPreview.renderMatchupOverviewHtml({
            teamAName,
            teamBName,
            divKey: APP_STATE.league || 'premier',
            teams: APP_STATE.teams,
            schedule: APP_STATE.schedule
        });
        window.WLeagueMatchCenterPreview.bindMatchupOverviewEvents(overviewBox, { teamAName, teamBName });
    } else {
        overviewBox.innerHTML = '';
    }

    // 両チーム主力TOP3マッチアップ（主力TOP3 Scorer・Hot Players には EE を混ぜない）
    const playersA = APP_STATE.players.filter(p => p['チーム名'] === teamAName).sort((a, b) => b['ポイント'] - a['ポイント']);
    const playersB = APP_STATE.players.filter(p => p['チーム名'] === teamBName).sort((a, b) => b['ポイント'] - a['ポイント']);
    const eeListDiv = getDivisionEarlyEntryPlayers();
    const storyPlayersA = [...playersA, ...eeListDiv.filter(p => p['チーム名'] === teamAName)];
    const storyPlayersB = [...playersB, ...eeListDiv.filter(p => p['チーム名'] === teamBName)];
    const storyCombinedPlayers = teamAName === teamBName ? storyPlayersA : [...storyPlayersA, ...storyPlayersB];

    // 今後の直接対決（デフォルト表示の最大2試合）会場都道府県出身の地元・凱旋選手
    const matchupHometownBox = document.getElementById('matchup-hometown-box');
    if (matchupHometownBox) {
        const extractPrefecture = (cityStr) => {
            const m = String(cityStr || '').trim().match(/^(北海道|東京都|京都府|大阪府|.+?県)/);
            return m ? m[1] : '';
        };
        const venuePrefs = [];
        visibleUpcoming.forEach(s => {
            const pref = extractPrefecture(s['開催都市']);
            if (pref && !venuePrefs.includes(pref)) venuePrefs.push(pref);
        });

        if (venuePrefs.length > 0) {
            const hometownPlayers = storyCombinedPlayers
                .filter(p => venuePrefs.includes(String(p['出身地'] || '').trim()))
                .sort((a, b) => {
                    const teamOrdA = a['チーム名'] === teamAName ? 0 : 1;
                    const teamOrdB = b['チーム名'] === teamAName ? 0 : 1;
                    if (teamOrdA !== teamOrdB) return teamOrdA - teamOrdB;
                    const eeA = isEarlyEntryPlayer(a) ? 1 : 0;
                    const eeB = isEarlyEntryPlayer(b) ? 1 : 0;
                    if (eeA !== eeB) return eeA - eeB;
                    return Number(b['ポイント'] || 0) - Number(a['ポイント'] || 0);
                });

            const prefLabel = venuePrefs.join('・');
            const chipsHtml = hometownPlayers.length > 0
                ? `<div class="bday-chips-row">${hometownPlayers.map(p => `
                    <button type="button" class="hometown-chip" data-hometown-player="${escapeHtmlStr(p['選手名'])}" title="${escapeHtmlStr(p['選手名'])} 選手のプロフィール＆成績を開く">
                        ${getPlayerPhotoHtml(p, 'table-avatar')}
                        <span class="bday-chip-name">${escapeHtmlStr(formatPlayerNumPrefix(p) + p['選手名'])}${getEarlyEntryPillHtml(p, true)}</span>
                        <span class="bday-chip-team">${getTeamLogoHtml(p, 'team-logo-inline')}${escapeHtmlStr(getTeamNickname(p['チーム名']))}</span>
                        <span class="hometown-pref-badge">${escapeHtmlStr(p['出身地'])}出身</span>
                    </button>
                `).join('')}</div>`
                : `<div class="hometown-empty">この対戦カードの両チームに ${escapeHtmlStr(prefLabel)} 出身の登録選手はいません</div>`;

            matchupHometownBox.hidden = false;
            matchupHometownBox.innerHTML = `
                <div class="bday-banner-head">
                    <h3 class="pbp-subtitle">📍 開催地（${escapeHtmlStr(prefLabel)}）出身の地元・凱旋選手</h3>
                    <span class="hometown-banner-sub">次回直接対決${visibleUpcoming.length}試合の開催地 (${hometownPlayers.length}名)</span>
                </div>
                ${chipsHtml}
            `;
            matchupHometownBox.querySelectorAll('[data-hometown-player]').forEach(btn => {
                btn.addEventListener('click', () => jumpToPlayerAcrossDivisions(btn.dataset.hometownPlayer));
            });
        } else {
            matchupHometownBox.hidden = true;
            matchupHometownBox.innerHTML = '';
        }
    }

    // 誕生日が近い両チーム選手 (アクセス日の前後7日)
    const matchupBdayBox = document.getElementById('matchup-birthday-box');
    if (matchupBdayBox) {
        const bdayItems = getNearbyBirthdayPlayers(storyCombinedPlayers, -7, 7);
        if (bdayItems.length > 0) {
            const hasToday = bdayItems.some(x => x.isToday);
            matchupBdayBox.hidden = false;
            matchupBdayBox.classList.toggle('has-today-celebration', hasToday);
            matchupBdayBox.innerHTML = `
                <div class="bday-banner-head">
                    <h3 class="pbp-subtitle">${hasToday ? '本日お誕生日 ＆ この対戦カードのバースデー選手' : 'この対戦カードのバースデー選手'}</h3>
                    <span class="bday-banner-sub">前後7日以内 (${bdayItems.length}名)</span>
                </div>
                <div class="bday-chips-row">
                    ${renderBirthdayChipsHtml(bdayItems)}
                </div>
            `;
            matchupBdayBox.querySelectorAll('[data-bday-player]').forEach(btn => {
                btn.addEventListener('click', () => jumpToPlayerAcrossDivisions(btn.dataset.bdayPlayer));
            });
        } else {
            matchupBdayBox.hidden = true;
            matchupBdayBox.classList.remove('has-today-celebration');
            matchupBdayBox.innerHTML = '';
        }
    }

    // 記録達成カウントダウン（この対戦カードの両チーム対象・公式戦通算）
    const matchupMsBox = document.getElementById('matchup-milestone-box');
    if (matchupMsBox) {
        const targetTeams = new Set([teamAName, teamBName].filter(Boolean));
        const msMatched = (APP_STATE.bundle?.milestones || [])
            .filter(item => targetTeams.has(item.team))
            .sort((a, b) => {
                const ta = a.team === teamAName ? 0 : 1;
                const tb = b.team === teamAName ? 0 : 1;
                if (ta !== tb) return ta - tb;
                return (a.est || 0) - (b.est || 0);
            });
        if (msMatched.length > 0) {
            matchupMsBox.hidden = false;
            matchupMsBox.innerHTML = `
                <div class="ms-banner-head">
                    <span class="ms-banner-title">この対戦カードの記録達成カウントダウン</span>
                    <span class="ms-banner-sub">公式戦通算 (${msMatched.length}名)</span>
                </div>
                <div class="ms-chips-row">
                    ${msMatched.map(renderMilestoneChipHtml).join('')}
                </div>
            `;
            matchupMsBox.querySelectorAll('[data-ms-player]').forEach(btn => {
                btn.addEventListener('click', () => jumpToPlayerAcrossDivisions(btn.dataset.msPlayer));
            });
        } else {
            matchupMsBox.hidden = true;
            matchupMsBox.innerHTML = '';
        }
    }

    const matchupHighlightsRow = document.getElementById('matchup-highlights-row');
    if (matchupHighlightsRow) {
        const hasHometown = matchupHometownBox && !matchupHometownBox.hidden;
        const hasBday = matchupBdayBox && !matchupBdayBox.hidden;
        const hasMs = matchupMsBox && !matchupMsBox.hidden;
        matchupHighlightsRow.hidden = !(hasHometown || hasBday || hasMs);
    }

    let pairsHtml = '';
    for (let i = 0; i < 3; i++) {
        const pa = playersA[i];
        const pb = playersB[i];
        if (!pa || !pb) continue;
        pairsHtml += `
            <div class="matchup-pair-row">
                <div class="table-player-cell" style="cursor:pointer;" data-jump="${pa['選手名']}">
                    ${getPlayerPhotoHtml(pa, 'table-avatar')}
                    <div>
                        <div class="matchup-player-name">#${pa['背番号']} ${pa['選手名']}</div>
                        <div class="matchup-player-stats"><b>${pa['ポイント'].toFixed(1)}P</b> / ${pa['トータルリバウンド数'].toFixed(1)}R / ${pa['アシスト数'].toFixed(1)}A</div>
                    </div>
                </div>
                <span class="matchup-pair-tag">#${i + 1} Scorer</span>
                <div class="table-player-cell" style="justify-content:flex-end; text-align:right; cursor:pointer;" data-jump="${pb['選手名']}">
                    <div>
                        <div class="matchup-player-name">#${pb['背番号']} ${pb['選手名']}</div>
                        <div class="matchup-player-stats"><b>${pb['ポイント'].toFixed(1)}P</b> / ${pb['トータルリバウンド数'].toFixed(1)}R / ${pb['アシスト数'].toFixed(1)}A</div>
                    </div>
                    ${getPlayerPhotoHtml(pb, 'table-avatar')}
                </div>
            </div>
        `;
    }
    keyPlayersBox.innerHTML = pairsHtml;
    keyPlayersBox.querySelectorAll('[data-jump]').forEach(el => {
        el.addEventListener('click', () => jumpToPlayerDetail(el.dataset.jump));
    });

    // 両チーム直近2試合 Hot Players (各チーム2名: WIA+ の上昇幅で選出)
    const hotPlayersBox = document.getElementById('matchup-hot-players');
    if (hotPlayersBox) {
        const getTeamHotPlayers = (teamPlayers, limit = 2) => {
            const scored = [];
            teamPlayers.forEach(p => {
                const playedLogs = (p['試合ログ'] || []).filter(g => g['出場フラグ']);
                if (playedLogs.length >= 2) {
                    const last2 = playedLogs.slice(-2);
                    const last2Min = (Number(last2[0]['出場時間_分'] || 0) + Number(last2[1]['出場時間_分'] || 0)) / 2.0;
                    const last2Pts = (Number(last2[0]['ポイント'] || 0) + Number(last2[1]['ポイント'] || 0)) / 2.0;
                    const last2Wi = (Number(last2[0]['W_IMPACT'] || 0) + Number(last2[1]['W_IMPACT'] || 0)) / 2.0;
                    const diffPts = last2Pts - Number(p['ポイント'] || 0);
                    const diffWi = last2Wi - Number(p['W_IMPACT'] || 0);
                    const isStrictHot = playedLogs.length >= 3 && last2Wi > 0 && diffWi > 0.3 && last2Min >= 8;
                    scored.push({ player: p, last2Min, last2Pts, last2Wi, diffPts, diffWi, isStrictHot });
                }
            });
            const strict = scored.filter(x => x.isStrictHot).sort((a, b) => b.diffWi - a.diffWi || b.last2Wi - a.last2Wi);
            if (strict.length >= limit) return strict.slice(0, limit);
            const used = new Set(strict.map(x => x.player['選手名']));
            const rest = scored.filter(x => !used.has(x.player['選手名'])).sort((a, b) => b.diffWi - a.diffWi || b.last2Wi - a.last2Wi);
            return [...strict, ...rest].slice(0, limit);
        };

        const hotA = getTeamHotPlayers(playersA, 2);
        const hotB = getTeamHotPlayers(playersB, 2);
        const fmtHotWi = (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
        const fmtHotDiff = (d) => {
            if (d >= 0.005) return `<span class="diff-pos">(+${d.toFixed(2)})</span>`;
            return `<span style="color:#64748b;">(${d.toFixed(2)})</span>`;
        };
        const renderHotCell = (item, alignRight) => {
            if (!item) return `<div class="matchup-empty-inline" ${alignRight ? 'style="text-align:right;"' : ''}>該当なし</div>`;
            const p = item.player;
            const metaHtml = `
                <div>
                    <div class="matchup-player-name">#${p['背番号']} ${p['選手名']}</div>
                    <div class="matchup-player-stats">直近WIA+ <b style="color:#9E7E45;">${fmtHotWi(item.last2Wi)}</b> ${fmtHotDiff(item.diffWi)}</div>
                </div>
            `;
            return alignRight
                ? `<div class="table-player-cell" style="justify-content:flex-end; text-align:right; cursor:pointer;" data-jump="${p['選手名']}">${metaHtml}${getPlayerPhotoHtml(p, 'table-avatar')}</div>`
                : `<div class="table-player-cell" style="cursor:pointer;" data-jump="${p['選手名']}">${getPlayerPhotoHtml(p, 'table-avatar')}${metaHtml}</div>`;
        };

        let hotPairsHtml = '';
        const rowsCount = Math.max(hotA.length, hotB.length);
        for (let i = 0; i < rowsCount; i++) {
            hotPairsHtml += `
                <div class="matchup-pair-row">
                    ${renderHotCell(hotA[i], false)}
                    <span class="matchup-pair-tag is-hot">🔥 Hot #${i + 1}</span>
                    ${renderHotCell(hotB[i], true)}
                </div>
            `;
        }
        hotPlayersBox.innerHTML = hotPairsHtml || `<div class="matchup-empty-inline">直近2試合のデータが不足しています</div>`;
        hotPlayersBox.querySelectorAll('[data-jump]').forEach(el => {
            el.addEventListener('click', () => jumpToPlayerDetail(el.dataset.jump));
        });
    }

    // 因縁・つながりストーリー自動抽出
    const stories = [];
    if (teamAName === teamBName) {
        stories.push(`<div class="story-item">異なる2つのチームを選択してください。</div>`);
    } else {
        // 1. 古巣対決
        playersA.forEach(p => {
            if ((p['古巣チーム'] || []).includes(teamBName)) {
                stories.push(`<div class="story-item">🔥 <b>古巣対決</b>: ${getTeamNickname(teamAName)}の <strong>${p['選手名']}</strong> 選手は、かつて <b>${getTeamNickname(teamBName)}</b> に所属していた古巣マッチアップです。</div>`);
            }
        });
        playersB.forEach(p => {
            if ((p['古巣チーム'] || []).includes(teamAName)) {
                stories.push(`<div class="story-item">🔥 <b>古巣対決</b>: ${getTeamNickname(teamBName)}の <strong>${p['選手名']}</strong> 選手は、かつて <b>${getTeamNickname(teamAName)}</b> に所属していた古巣マッチアップです。</div>`);
            }
        });

        // 2. 同じ高校出身の同窓対決（アーリーエントリー選手も合流）
        const formatStoryPlayerHtml = (p) => `${escapeHtmlStr(p['選手名'])}${getEarlyEntryPillHtml(p, true)}`;
        const buildSchoolMap = (list, field, type, toEntry) => {
            const m = {};
            list.forEach(p => {
                const k = normalizeSchoolKey(p[field], type);
                if (!k) return;
                (m[k] = m[k] || { raws: [], items: [] });
                m[k].raws.push(String(p[field]).trim());
                m[k].items.push(toEntry(p));
            });
            return m;
        };
        const hsMapA = buildSchoolMap(storyPlayersA, '出身高校', 'hs', formatStoryPlayerHtml);
        const hsMapB = buildSchoolMap(storyPlayersB, '出身高校', 'hs', formatStoryPlayerHtml);
        Object.keys(hsMapA).forEach(k => {
            if (hsMapB[k]) {
                const hs = pickSchoolLabel(hsMapA[k].raws);
                stories.push(`<div class="story-item">🏫 <b>${escapeHtmlStr(hs)} 同窓対決</b>: [${escapeHtmlStr(getTeamNickname(teamAName))}] ${hsMapA[k].items.join('・')} 🆚 [${escapeHtmlStr(getTeamNickname(teamBName))}] ${hsMapB[k].items.join('・')}</div>`);
            }
        });

        // 3. 同じ大学出身の同窓対決
        const univMapA = buildSchoolMap(playersA, '出身大学', 'univ', p => p['選手名']);
        const univMapB = buildSchoolMap(playersB, '出身大学', 'univ', p => p['選手名']);
        Object.keys(univMapA).forEach(k => {
            if (univMapB[k]) {
                const univ = pickSchoolLabel(univMapA[k].raws);
                stories.push(`<div class="story-item">🎓 <b>${univ} 同窓対決</b>: [${getTeamNickname(teamAName)}] ${univMapA[k].items.join('・')} 🆚 [${getTeamNickname(teamBName)}] ${univMapB[k].items.join('・')}</div>`);
            }
        });
    }

    storyBox.innerHTML = stories.length > 0
        ? stories.join('')
        : `<div class="story-item">特筆すべき古巣・同窓重複はありません。フレッシュな対決に注目</div>`;
}

const SCHEDULE_PAGE_SIZE = 40;
let _scheduleRenderState = { filtered: [], teamObjMap: {}, rendered: 0 };

function createScheduleRowElement(s, teamObjMap) {
    const homeTeamObj = teamObjMap[s['HOME正式名']];
    const awayTeamObj = teamObjMap[s['AWAY正式名']];
    const homeLogo = getTeamLogoHtml(homeTeamObj || s['HOME正式名'] || s['HOME'], 'team-logo-inline');
    const awayLogo = getTeamLogoHtml(awayTeamObj || s['AWAY正式名'] || s['AWAY'], 'team-logo-inline');

    let scoreHtml = `<span class="sched-upcoming-label">開催予定</span>`;
    if (s['実施済']) {
        const hWin = (s['HOME得点'] || 0) > (s['AWAY得点'] || 0);
        scoreHtml = `<span class="wl-badge ${hWin ? 'wl-w' : 'wl-l'}">${s['HOME得点']} - ${s['AWAY得点']}</span>`;
    }

    const canPreview = Boolean(homeTeamObj && awayTeamObj);
    const targetDiv = s['リーグ'] === 'プレミア' ? 'premier' : 'future';
    const homeKey = s['HOME正式名'] || s['HOME'] || '';
    const awayKey = s['AWAY正式名'] || s['AWAY'] || '';
    let previewBtnHtml = `<span class="sched-dash-placeholder">-</span>`;
    if (s['実施済'] && s['試合日'] && homeKey && awayKey) {
        previewBtnHtml = `<button type="button" class="btn-matchup-jump is-result" data-mc-detail-date="${escapeHtmlStr(s['試合日'])}" data-mc-detail-a="${escapeHtmlStr(homeKey)}" data-mc-detail-b="${escapeHtmlStr(awayKey)}">結果を見る</button>`;
    } else if (canPreview) {
        previewBtnHtml = `<button type="button" class="btn-matchup-jump" data-div="${targetDiv}" data-home="${escapeHtmlStr(s['HOME正式名'])}" data-away="${escapeHtmlStr(s['AWAY正式名'])}">⚔️ 対戦予習</button>`;
    }

    const shortDate = String(s['試合日'] || '').replace(/^\d{4}[\/\-]/, '');

    const extBtns = [];
    const schedTicketUrl = safeHttpUrl(s['チケットURL']);
    const schedLiveUrl = safeHttpUrl(s['ライブ配信URL']);
    const schedVodUrl = safeHttpUrl(s['見逃し配信URL']);
    if (!s['実施済']) {
        if (schedTicketUrl) {
            extBtns.push(`<a href="${escapeHtmlStr(schedTicketUrl)}" target="_blank" rel="noopener noreferrer" class="sched-ext-btn is-ticket">観戦チケットはこちら ↗</a>`);
        }
        if (schedLiveUrl) {
            extBtns.push(`<a href="${escapeHtmlStr(schedLiveUrl)}" target="_blank" rel="noopener noreferrer" class="sched-ext-btn is-live">バスケットLIVEで観る ↗</a>`);
        }
    } else if (schedVodUrl) {
        extBtns.push(`<a href="${escapeHtmlStr(schedVodUrl)}" target="_blank" rel="noopener noreferrer" class="sched-ext-btn is-vod">見逃し配信 ↗</a>`);
    }
    const watchCellHtml = extBtns.length > 0
        ? `<div class="sched-ext-wrap">${extBtns.join('')}</div>`
        : `<span class="sched-dash-placeholder">-</span>`;

    const tr = document.createElement('tr');
    tr.innerHTML = `
        <td style="text-align:center;">${previewBtnHtml}</td>
        <td style="text-align:center; font-weight:700;">${s['週']}</td>
        <td style="text-align:center;">
            <div class="sched-date-stack">
                <span class="sched-date-main">${shortDate} ${formatDowHtml(s['曜日'])}</span>
                <span class="tipoff-pill">🕒 ${s['開始時間']}</span>
            </div>
        </td>
        <td style="text-align:left; font-weight:800;">${homeLogo}${getTeamNickname(s['HOME正式名'] || s['HOME'])}</td>
        <td style="text-align:center;">${scoreHtml}</td>
        <td style="text-align:left; font-weight:800;">${awayLogo}${getTeamNickname(s['AWAY正式名'] || s['AWAY'])}</td>
        <td style="text-align:left;"><span class="venue-tag">📍 ${s['会場名']}</span></td>
        <td style="text-align:center;"><span class="city-pill">${s['開催都市']}</span></td>
        <td style="text-align:center;">${watchCellHtml}</td>
    `;
    return tr;
}

function appendScheduleBatch(tbody) {
    const existingMore = tbody.querySelector('.sched-load-more-row');
    if (existingMore) existingMore.remove();

    const { filtered, teamObjMap, rendered } = _scheduleRenderState;
    const nextEnd = Math.min(filtered.length, rendered + SCHEDULE_PAGE_SIZE);
    const frag = document.createDocumentFragment();

    for (let i = rendered; i < nextEnd; i++) {
        frag.appendChild(createScheduleRowElement(filtered[i], teamObjMap));
    }
    _scheduleRenderState.rendered = nextEnd;

    const remaining = filtered.length - nextEnd;
    if (remaining > 0) {
        const moreTr = document.createElement('tr');
        moreTr.className = 'sched-load-more-row';
        moreTr.innerHTML = `<td colspan="9" style="text-align:center; padding:12px;">
            <button type="button" class="btn-outline sched-load-more-btn">さらに表示（残り ${remaining} 試合）</button>
        </td>`;
        frag.appendChild(moreTr);
    }
    tbody.appendChild(frag);
}

function renderFanZoneSchedule() {
    const tbody = document.querySelector('#fanzone-schedule-table tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!tbody.dataset.delegated) {
        tbody.dataset.delegated = '1';
        tbody.addEventListener('click', (e) => {
            const moreBtn = e.target.closest('.sched-load-more-btn');
            if (moreBtn) {
                appendScheduleBatch(tbody);
                return;
            }
            const btn = e.target.closest('.btn-matchup-jump');
            if (!btn) return;
            e.preventDefault();

            if (typeof btn.blur === 'function') btn.blur();
            if (document.activeElement && typeof document.activeElement.blur === 'function') {
                document.activeElement.blur();
            }

            if (btn.classList.contains('is-result')) {
                const dateStr = btn.dataset.mcDetailDate;
                const tA = btn.dataset.mcDetailA;
                const tB = btn.dataset.mcDetailB;
                if (typeof window.openMatchCenterDetailByMatch === 'function') {
                    window.openMatchCenterDetailByMatch(dateStr, tA, tB);
                }
                return;
            }

            const targetDiv = btn.dataset.div;
            const homeTeam = btn.dataset.home;
            const awayTeam = btn.dataset.away;

            if (targetDiv && targetDiv !== APP_STATE.league) {
                applyLeagueDivision(targetDiv);
            }
            const selA = document.getElementById('matchup-team-a');
            const selB = document.getElementById('matchup-team-b');
            if (selA && selB) {
                selA.value = homeTeam;
                selB.value = awayTeam;
                renderFanZoneMatchup();
            }

            setTimeout(() => {
                requestAnimationFrame(() => {
                    const sec = document.getElementById('fanzone-matchup-section');
                    if (!sec) return;
                    const rect = sec.getBoundingClientRect();
                    const currentY = window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0;
                    const targetY = Math.max(0, Math.round(rect.top + currentY - 12));
                    try {
                        window.scrollTo({ top: targetY, behavior: 'smooth' });
                    } catch (_) {
                        window.scrollTo(0, targetY);
                    }
                });
            }, 60);
        });
    }

    const leagueVal = document.getElementById('fanzone-sched-league')?.value || 'プレミア';
    const weekVal = document.getElementById('fanzone-sched-week')?.value || 'all';
    const teamVal = document.getElementById('fanzone-sched-team')?.value || 'all';
    const statusVal = document.getElementById('fanzone-sched-status')?.value || 'all';

    const teamObjMap = {};
    const allTeamsList = [
        ...(APP_STATE.bundle?.premier?.teams || []),
        ...(APP_STATE.bundle?.future?.teams || []),
        ...APP_STATE.teams
    ];
    allTeamsList.forEach(t => { teamObjMap[t['チーム名']] = t; });

    const filtered = (APP_STATE.schedule || []).filter(s => {
        if (leagueVal !== 'all' && s['リーグ'] !== leagueVal) return false;
        if (weekVal !== 'all' && s['週'] !== weekVal) return false;
        if (teamVal !== 'all' && s['HOME正式名'] !== teamVal && s['AWAY正式名'] !== teamVal) return false;
        if (statusVal === 'upcoming' && s['実施済']) return false;
        if (statusVal === 'played' && !s['実施済']) return false;
        return true;
    });

    if (filtered.length === 0) {
        _scheduleRenderState = { filtered: [], teamObjMap: {}, rendered: 0 };
        tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:20px; color:#64748b;">条件に一致する試合スケジュールがありません。</td></tr>`;
        return;
    }

    _scheduleRenderState = { filtered, teamObjMap, rendered: 0 };
    appendScheduleBatch(tbody);
}

function renderFanZoneSchoolRanking() {
    const typeSelect = document.getElementById('fanzone-school-type');
    const tbody = document.querySelector('#fanzone-school-table tbody');
    if (!typeSelect || !tbody) return;
    tbody.innerHTML = '';

    const key = typeSelect.value; // '出身高校' | '出身大学'
    const schoolMap = {};

    APP_STATE.players.forEach(p => {
        const sKey = normalizeSchoolKey(p[key], key === '出身大学' ? 'univ' : 'hs');
        if (!sKey) return;
        const sName = sKey;
        if (!schoolMap[sName]) {
            schoolMap[sName] = { name: '', raws: [], players: [], totPts: 0, totReb: 0, totAst: 0, sumPpg: 0 };
        }
        schoolMap[sName].raws.push(String(p[key]).trim());
        schoolMap[sName].players.push(p);
        schoolMap[sName].totPts += (p['通算']?.['ポイント'] || 0);
        schoolMap[sName].totReb += (p['通算']?.['トータルリバウンド数'] || 0);
        schoolMap[sName].totAst += (p['通算']?.['アシスト数'] || 0);
        schoolMap[sName].sumPpg += (p['ポイント'] || 0);
    });

    Object.values(schoolMap).forEach(sc => { sc.name = pickSchoolLabel(sc.raws); });
    const list = Object.values(schoolMap).sort((a, b) => {
        if (b.totPts !== a.totPts) return b.totPts - a.totPts;
        return b.players.length - a.players.length;
    });

    list.forEach((sc, idx) => {
        sc.players.sort((a, b) => b['ポイント'] - a['ポイント']);
        const avgPpg = sc.sumPpg / sc.players.length;
        const chipsHtml = sc.players.map(p => `
            <span class="alumni-chip" data-jump="${p['選手名']}">
                ${getPlayerPhotoHtml(p, '')}
                <span>${p['選手名']} <small style="color:#64748b;">(${getTeamNickname(p['チーム名'])} / ${p['ポイント'].toFixed(1)}P)</small></span>
            </span>
        `).join('');

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="text-align:center; font-weight:800;">${idx + 1}</td>
            <td style="text-align:left; font-weight:800; color:#1e3a8a;">${sc.name}</td>
            <td style="text-align:left; white-space:normal; min-width:340px;">
                <div class="alumni-chips">${chipsHtml}</div>
            </td>
            <td style="text-align:center; font-weight:700;">${sc.players.length}名</td>
            <td style="font-weight:800; color:#D63649;">${sc.totPts}点</td>
            <td>${avgPpg.toFixed(1)} PPG</td>
            <td>${sc.totReb}本</td>
            <td>${sc.totAst}本</td>
        `;
        tr.querySelectorAll('[data-jump]').forEach(el => {
            el.addEventListener('click', () => jumpToPlayerDetail(el.dataset.jump));
        });
        tbody.appendChild(tr);
    });
}

// =========================================================================
// 13. 追加コンテンツ: ①クラッチタイム ②ゴールデン・ホットライン ④6thプレイヤー＆選手層 ⑤身長・年齢・ポジション別
// =========================================================================

function parseHeightCm(heightStr) {
    if (!heightStr || heightStr === '-') return null;
    const m = String(heightStr).match(/(\d+(?:\.\d+)?)/);
    return m ? parseFloat(m[1]) : null;
}

function parseAgeYears(bdayStr) {
    if (!bdayStr || bdayStr === '-' || !bdayStr.includes('/')) return null;
    const parts = bdayStr.split('/').map(Number);
    if (parts.length < 3 || !parts[0]) return null;
    const today = new Date();
    let age = today.getFullYear() - parts[0];
    const m = today.getMonth() + 1 - parts[1];
    if (m < 0 || (m === 0 && today.getDate() < parts[2])) {
        age--;
    }
    return age > 0 ? age : null;
}

function renderClutchSection() {
    const pTbody = document.querySelector('#clutch-player-table tbody');
    const tTbody = document.querySelector('#clutch-team-table tbody');
    const teamSel = document.getElementById('clutch-team-filter');
    if (!pTbody || !tTbody) return;

    const teamFilter = teamSel ? teamSel.value : 'all';
    const cPlayers = (APP_STATE.clutchPlayers || [])
        .filter(cp => (teamFilter === 'all' || cp['チーム名'] === teamFilter) && (cp['総得点'] > 0 || cp['クラッチ秒'] >= 60))
        .sort((a, b) => {
            if (b['総得点'] !== a['総得点']) return b['総得点'] - a['総得点'];
            if (b['plus_minus'] !== a['plus_minus']) return b['plus_minus'] - a['plus_minus'];
            return b['クラッチ秒'] - a['クラッチ秒'];
        });

    pTbody.innerHTML = '';
    if (cPlayers.length === 0) {
        pTbody.innerHTML = `<tr><td colspan="12" style="text-align:center; padding:18px; color:#64748b;">該当するクラッチタイム記録がありません</td></tr>`;
    } else {
        cPlayers.slice(0, 10).forEach((cp, idx) => {
            const pObj = APP_STATE.players.find(p => p['選手名'] === cp['選手名'] && p['チーム名'] === cp['チーム名']) || {
                '選手名': cp['選手名'],
                'チーム名': cp['チーム名'],
                '背番号': cp['背番号']
            };
            const pmCls = cp['plus_minus'] > 0 ? 'diff-pos' : '';
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="text-align:center; font-weight:800;">${idx + 1}</td>
                <td style="text-align:left;">
                    <div class="table-player-cell">
                        ${getPlayerPhotoHtml(pObj, 'table-avatar')}
                        <a class="player-link" data-jump="${cp['選手名']}">#${cp['背番号']} ${cp['選手名']}</a>
                    </div>
                </td>
                <td style="text-align:left;">${getTeamNickname(cp['チーム名'])}</td>
                <td style="text-align:center;">${cp['クラッチ出場試合']}</td>
                <td>${cp['クラッチ時間']}</td>
                <td style="font-weight:800; color:#D63649;">${cp['総得点']}点 <small style="color:#64748b;">(${cp['平均得点'].toFixed(1)})</small></td>
                <td style="text-align:center;">${cp['FGM']}-${cp['FGA']} (${cp['FG%'].toFixed(0)}%)</td>
                <td style="text-align:center;">${cp['3PM']}-${cp['3PA']}</td>
                <td style="text-align:center;">${cp['FTM']}-${cp['FTA']}</td>
                <td>${cp['REB']}</td>
                <td>${cp['AST']}</td>
                <td class="${pmCls}" style="font-weight:800;">${fmtSigned(cp['plus_minus'])}</td>
            `;
            tr.querySelectorAll('[data-jump]').forEach(el => {
                el.addEventListener('click', () => jumpToPlayerDetail(el.dataset.jump));
            });
            pTbody.appendChild(tr);
        });
    }

    // HOME ダイジェスト: クラッチタイム TOP5 (常にリーグ全体から上位5名)
    const homeClutchBox = document.getElementById('home-clutch-top5');
    if (homeClutchBox) {
        if (syncHomeLeadersPendingState()) {
            homeClutchBox.innerHTML = '';
        } else {
            const allClutch = (APP_STATE.clutchPlayers || [])
                .filter(cp => cp['総得点'] > 0 || cp['クラッチ秒'] >= 60)
                .sort((a, b) => {
                    if (b['総得点'] !== a['総得点']) return b['総得点'] - a['総得点'];
                    if (b['plus_minus'] !== a['plus_minus']) return b['plus_minus'] - a['plus_minus'];
                    return b['クラッチ秒'] - a['クラッチ秒'];
                })
                .slice(0, 5);

            if (allClutch.length === 0) {
                homeClutchBox.innerHTML = `<div class="home-top5-empty">クラッチタイム記録がありません</div>`;
            } else {
                homeClutchBox.innerHTML = allClutch.map((cp, idx) => {
                    const pObj = APP_STATE.players.find(p => p['選手名'] === cp['選手名'] && p['チーム名'] === cp['チーム名']) || {
                        '選手名': cp['選手名'], 'チーム名': cp['チーム名'], '背番号': cp['背番号']
                    };
                    const rankCls = idx < 3 ? `rank-${idx + 1}` : 'rank-other';
                    const pmCls = cp['plus_minus'] > 0 ? 'diff-pos' : (cp['plus_minus'] < 0 ? 'diff-neg' : '');
                    return `
                        <div class="home-top5-row" data-jump="${escapeHtmlStr(cp['選手名'])}">
                            <span class="top5-rank-badge ${rankCls}">${idx + 1}</span>
                            ${getPlayerPhotoHtml(pObj, 'table-avatar')}
                            <div class="home-top5-meta">
                                <div class="home-top5-name">${escapeHtmlStr(cp['選手名'])}</div>
                                <div class="home-top5-team">${escapeHtmlStr(getTeamNickname(cp['チーム名']))}・${cp['クラッチ出場試合']}試合</div>
                            </div>
                            <div class="home-top5-val">
                                <div class="home-top5-primary">${cp['総得点']}点</div>
                                <div class="home-top5-secondary ${pmCls}">+/- ${fmtSigned(cp['plus_minus'])}</div>
                            </div>
                        </div>
                    `;
                }).join('');
                homeClutchBox.querySelectorAll('[data-jump]').forEach(el => {
                    el.addEventListener('click', () => jumpToPlayerDetail(el.dataset.jump));
                });
            }
        }
    }

    // クラッチチーム表
    tTbody.innerHTML = '';
    const cTeams = APP_STATE.clutchTeams || [];
    if (cTeams.length === 0) {
        tTbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:18px; color:#64748b;">クラッチゲーム記録なし</td></tr>`;
    } else {
        cTeams.forEach((ct, idx) => {
            const diffCls = ct['得失点差'] > 0 ? 'diff-pos' : (ct['得失点差'] < 0 ? 'diff-neg' : '');
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="text-align:center; font-weight:800;">${idx + 1}</td>
                <td style="text-align:left; font-weight:800;">${getTeamLogoHtml(ct['チーム名'], 'team-logo-inline')}${getTeamNickname(ct['チーム名'])}</td>
                <td style="text-align:center;">${ct['クラッチ試合数']}試合</td>
                <td style="text-align:center; font-weight:700;">${ct['勝利']}勝${ct['敗戦']}敗 (<b>${ct['勝率'].toFixed(1)}%</b>)</td>
                <td>${ct['クラッチ時間']}</td>
                <td style="text-align:center;">${ct['クラッチ得点']} - ${ct['クラッチ失点']}</td>
                <td class="${diffCls}" style="font-weight:800;">${fmtSigned(ct['得失点差'])}</td>
            `;
            tTbody.appendChild(tr);
        });
    }
}

function renderLeagueHotlineSection() {
    const tbody = document.querySelector('#league-hotline-table tbody');
    const teamSel = document.getElementById('hotline-team-filter');
    if (!tbody) return;

    const teamFilter = teamSel ? teamSel.value : 'all';

    const hotlinePassSvg = `<span class="hotline-pass-icon" aria-label="パス" title="アシストパス"><svg viewBox="0 0 22 12" width="20" height="11" fill="none" aria-hidden="true"><path class="hp-c1" d="M2 2L6 6L2 10" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path class="hp-c2" d="M8.5 2L12.5 6L8.5 10" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path class="hp-c3" d="M15 2L19 6L15 10" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;

    // HOME ダイジェスト: ホットライン TOP5 (常にリーグ全体から上位5組)
    const homeHotlineBox = document.getElementById('home-hotline-top5');
    if (homeHotlineBox) {
        if (syncHomeLeadersPendingState()) {
            homeHotlineBox.innerHTML = '';
        } else {
            const allTop5 = (APP_STATE.hotlines || []).slice(0, 5);
            if (allTop5.length === 0) {
                homeHotlineBox.innerHTML = `<div class="home-top5-empty">ホットライン記録がありません</div>`;
            } else {
                homeHotlineBox.innerHTML = allTop5.map((h, idx) => {
                    const rankCls = idx < 3 ? `rank-${idx + 1}` : 'rank-other';
                    const passerShort = String(h['パサー'] || '').split(' ')[0];
                    const scorerShort = String(h['スコアラー'] || '').split(' ')[0];
                    return `
                        <div class="home-top5-row home-top5-hotline-row">
                            <span class="top5-rank-badge ${rankCls}">${idx + 1}</span>
                            ${getTeamLogoHtml(h['チーム名'], 'team-logo-inline')}
                            <div class="home-top5-meta">
                                <div class="home-top5-name home-top5-hotline-pair">
                                    <a class="player-link" data-jump="${escapeHtmlStr(h['パサー'])}">${escapeHtmlStr(passerShort)}</a>
                                    ${hotlinePassSvg}
                                    <a class="player-link" data-jump="${escapeHtmlStr(h['スコアラー'])}">${escapeHtmlStr(scorerShort)}</a>
                                </div>
                                <div class="home-top5-team">${escapeHtmlStr(getTeamNickname(h['チーム名']))}・2P×${h['2P_AST']} / 3P×${h['3P_AST']}</div>
                            </div>
                            <div class="home-top5-val">
                                <div class="home-top5-primary" style="color:#1B2742;">${h['創出得点']}点</div>
                                <div class="home-top5-secondary">${h['AST数']} AST</div>
                            </div>
                        </div>
                    `;
                }).join('');
                homeHotlineBox.querySelectorAll('[data-jump]').forEach(el => {
                    el.addEventListener('click', () => jumpToPlayerDetail(el.dataset.jump));
                });
            }
        }
    }

    const filtered = (APP_STATE.hotlines || [])
        .filter(h => teamFilter === 'all' || h['チーム名'] === teamFilter)
        .slice(0, 25);

    tbody.innerHTML = '';
    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:18px; color:#64748b;">該当するホットライン記録がありません</td></tr>`;
        return;
    }

    filtered.forEach((h, idx) => {
        const passerObj = APP_STATE.players.find(p => p['選手名'] === h['パサー'] && p['チーム名'] === h['チーム名']) || {
            '選手名': h['パサー'], 'チーム名': h['チーム名'], '背番号': h['パサー背番号']
        };
        const scorerObj = APP_STATE.players.find(p => p['選手名'] === h['スコアラー'] && p['チーム名'] === h['チーム名']) || {
            '選手名': h['スコアラー'], 'チーム名': h['チーム名'], '背番号': h['スコアラー背番号']
        };
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="text-align:center; font-weight:800;">${idx + 1}</td>
            <td style="text-align:left;">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <span class="table-player-cell">
                        ${getPlayerPhotoHtml(passerObj, 'table-avatar')}
                        <a class="player-link" data-jump="${h['パサー']}">#${h['パサー背番号']} ${h['パサー']}</a>
                    </span>
                    ${hotlinePassSvg}
                    <span class="table-player-cell">
                        ${getPlayerPhotoHtml(scorerObj, 'table-avatar')}
                        <a class="player-link" data-jump="${h['スコアラー']}">#${h['スコアラー背番号']} ${h['スコアラー']}</a>
                    </span>
                </div>
            </td>
            <td style="text-align:left; font-weight:700;">${getTeamNickname(h['チーム名'])}</td>
            <td style="font-weight:800;">${h['AST数']}本</td>
            <td style="font-weight:800; color:#1B2742;">${h['創出得点']}点</td>
            <td style="text-align:center;">2P×${h['2P_AST']} / 3P×${h['3P_AST']}${h['FT_AST'] > 0 ? ` / FT×${h['FT_AST']}` : ''}</td>
        `;
        tr.querySelectorAll('[data-jump]').forEach(el => {
            el.addEventListener('click', () => jumpToPlayerDetail(el.dataset.jump));
        });
        tbody.appendChild(tr);
    });

    const top12 = filtered.slice(0, 12).reverse();
    const yLabels = top12.map(h => `[${getTeamNickname(h['チーム名'])}] ${h['パサー'].split(' ')[0]} ➔ ${h['スコアラー'].split(' ')[0]}`);
    Plotly.newPlot('league-hotline-chart', [
        {
            y: yLabels,
            x: top12.map(h => h['2P_AST'] * 2),
            name: '2Pアシスト創出得点',
            type: 'bar',
            orientation: 'h',
            marker: { color: FC_CHART.navy }
        },
        {
            y: yLabels,
            x: top12.map(h => h['3P_AST'] * 3),
            name: '3Pアシスト創出得点',
            type: 'bar',
            orientation: 'h',
            marker: { color: FC_CHART.rouge }
        },
        {
            y: yLabels,
            x: top12.map(h => h['FT_AST'] || 0),
            name: 'FTアシスト創出得点',
            type: 'bar',
            orientation: 'h',
            marker: { color: FC_CHART.gold }
        }
    ], fcLayout({
        title: { text: '<b>ゴールデン・ホットライン TOP12 (創出得点内訳)</b>', font: { size: 14 } },
        barmode: 'stack',
        xaxis: { title: 'アシストによる創出総得点 (PTS)', gridcolor: FC_CHART.grid },
        legend: { orientation: 'h', y: -0.2, x: 0.5, xanchor: 'center' },
        margin: { t: 45, l: 195, r: 20, b: 65 }
    }), { responsive: true, displayModeBar: false });
}

function getTeamGamesForPlayer(p) {
    const team = (APP_STATE.teams || []).find(t => t['チーム名'] === p['チーム名']);
    const teamGames = Number(team?.['試合数'] || 0);
    if (teamGames > 0) return teamGames;
    const played = (p['試合ログ'] || []).filter(g => g['出場フラグ']).length;
    return Math.max(Number(p['出場試合数'] || played || 1), 1);
}

function getBenchStatsForPlayer(p) {
    const playedLogs = (p['試合ログ'] || []).filter(g => g['出場フラグ']);
    const benchLogs = playedLogs.filter(g => !g['先発']);
    const bGames = benchLogs.length;
    if (bGames === 0) return null;
    const playedGames = playedLogs.length;
    const startGames = playedGames - bGames;
    const teamGames = getTeamGamesForPlayer(p);
    const minBenchGames = Math.ceil(teamGames * 0.5);
    const totPts = benchLogs.reduce((s, g) => s + (g['ポイント'] || 0), 0);
    const totMin = benchLogs.reduce((s, g) => s + (g['出場時間_分'] || 0), 0);
    const hasBenchWImpact = p['W_IMPACT_BENCH'] !== null && p['W_IMPACT_BENCH'] !== undefined && !Number.isNaN(Number(p['W_IMPACT_BENCH']));
    const avgWImpact = hasBenchWImpact
        ? Number(p['W_IMPACT_BENCH'])
        : (benchLogs.reduce((s, g) => s + Number(g['W_IMPACT'] ?? p['W_IMPACT'] ?? 0), 0) / bGames);
    const efgKey = APP_STATE.rule === 'nba' ? 'eFG%_NBA' : 'eFG%';
    const avgEfg = benchLogs.reduce((s, g) => s + (g[efgKey] || 0), 0) / bGames;
    return {
        player: p,
        playedGames,
        startGames,
        benchGames: bGames,
        teamGames,
        minBenchGames,
        isSixthManQualified: bGames > startGames && bGames >= minBenchGames && totPts > 0,
        totPts,
        avgPts: totPts / bGames,
        avgMin: totMin / bGames,
        avgWImpact,
        avgEfg
    };
}

function renderSixthManSection() {
    const tbody = document.querySelector('#sixth-man-table tbody');
    if (!tbody) return;

    const benchList = [];
    APP_STATE.players.forEach(p => {
        const bs = getBenchStatsForPlayer(p);
        if (bs && bs.isSixthManQualified) {
            benchList.push(bs);
        }
    });

    benchList.sort((a, b) => {
        if (b.avgWImpact !== a.avgWImpact) return b.avgWImpact - a.avgWImpact;
        if (b.totPts !== a.totPts) return b.totPts - a.totPts;
        return b.avgPts - a.avgPts;
    });

    tbody.innerHTML = '';
    benchList.slice(0, 10).forEach((item, idx) => {
        const p = item.player;
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="text-align:center; font-weight:800;">${idx + 1}</td>
            <td style="text-align:left;">
                <div class="table-player-cell">
                    ${getPlayerPhotoHtml(p, 'table-avatar')}
                    <a class="player-link" data-jump="${p['選手名']}">#${p['背番号']} ${p['選手名']}</a>
                </div>
            </td>
            <td style="text-align:left;">${getTeamNickname(p['チーム名'])}</td>
            <td style="text-align:center;">${item.benchGames}試合</td>
            <td>${item.avgMin.toFixed(1)}分</td>
            <td style="font-weight:800; color:#D63649;">${item.avgPts.toFixed(1)} PPG</td>
            <td style="font-weight:800;">${item.totPts}点</td>
            <td style="font-weight:700; color:${item.avgWImpact >= 100 ? '#9E7E45' : '#64748b'};">${item.avgWImpact.toFixed(1)}</td>
            <td>${item.avgEfg.toFixed(1)}%</td>
        `;
        tr.querySelectorAll('[data-jump]').forEach(el => {
            el.addEventListener('click', () => jumpToPlayerDetail(el.dataset.jump));
        });
        tbody.appendChild(tr);
    });

    // HOME ダイジェスト: 6thプレイヤー ランキング TOP5
    const homeSixthBox = document.getElementById('home-sixth-top5');
    if (homeSixthBox) {
        const top5 = benchList.slice(0, 5);
        if (top5.length === 0) {
            homeSixthBox.innerHTML = `<div class="home-top5-empty">6thプレイヤー記録がありません</div>`;
        } else {
            homeSixthBox.innerHTML = top5.map((item, idx) => {
                const p = item.player;
                const rankCls = idx < 3 ? `rank-${idx + 1}` : 'rank-other';
                return `
                    <div class="home-top5-row" data-jump="${escapeHtmlStr(p['選手名'])}">
                        <span class="top5-rank-badge ${rankCls}">${idx + 1}</span>
                        ${getPlayerPhotoHtml(p, 'table-avatar')}
                        <div class="home-top5-meta">
                            <div class="home-top5-name">${escapeHtmlStr(p['選手名'])}</div>
                            <div class="home-top5-team">${escapeHtmlStr(getTeamNickname(p['チーム名']))}・ベンチ${item.benchGames}試合</div>
                        </div>
                        <div class="home-top5-val">
                            <div class="home-top5-primary">${item.avgWImpact.toFixed(1)} WIA+</div>
                        </div>
                    </div>
                `;
            }).join('');
            homeSixthBox.querySelectorAll('[data-jump]').forEach(el => {
                el.addEventListener('click', () => jumpToPlayerDetail(el.dataset.jump));
            });
        }
    }
}

function renderPositionAndSizeSection() {
    const sel = document.getElementById('pos-leader-select');
    const tbody = document.querySelector('#pos-leader-table tbody');
    if (!sel || !tbody) return;

    const mode = sel.value;
    let pool = APP_STATE.players.filter(p => p['出場試合数'] > 0);

    pool = pool.filter(p => {
        const pos = String(p['ポジション'] || '').replace(/Ｃ/g, 'C').toUpperCase();
        return pos === mode || pos.split('/').includes(mode);
    }).sort((a, b) => {
        const qa = a['W_IMPACT_対象'] ? 1 : 0;
        const qb = b['W_IMPACT_対象'] ? 1 : 0;
        if (qa !== qb) return qb - qa;
        const wa = Number(a['W_IMPACT'] ?? -999);
        const wb = Number(b['W_IMPACT'] ?? -999);
        if (wb !== wa) return wb - wa;
        return b['ポイント'] - a['ポイント'];
    });

    tbody.innerHTML = '';
    pool.slice(0, 8).forEach((p, idx) => {
        const age = parseAgeYears(p['生年月日']);
        const wiVal = p['W_IMPACT'];
        const hasWi = wiVal !== null && wiVal !== undefined && !Number.isNaN(Number(wiVal));
        const wiNum = hasWi ? Number(wiVal) : 0;
        const isQual = Boolean(p['W_IMPACT_対象']);
        const wiText = hasWi
            ? `${wiNum.toFixed(1)}${isQual ? '' : '<small style="font-size:0.8em; font-weight:700; color:var(--fc-ink-muted, #56637A); margin-left:2px;">※参考</small>'}`
            : '-';
        const wiColor = !hasWi ? '#94a3b8' : (!isQual ? '#64748b' : (wiNum >= 100 ? '#9E7E45' : '#475569'));
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="text-align:center; font-weight:800;">${idx + 1}</td>
            <td style="text-align:left;">
                <div class="table-player-cell">
                    ${getPlayerPhotoHtml(p, 'table-avatar')}
                    <a class="player-link" data-jump="${p['選手名']}">#${p['背番号']} ${p['選手名']}</a>
                </div>
            </td>
            <td style="text-align:left;">${getTeamNickname(p['チーム名'])}</td>
            <td style="text-align:center; font-weight:700;">${p['ポジション'] || '-'}</td>
            <td style="text-align:center;">${p['身長'] || '-'}</td>
            <td style="text-align:center;">${age ? `${age}歳` : '-'}</td>
            <td style="font-weight:800; color:#D63649;">${p['ポイント'].toFixed(1)}</td>
            <td style="font-weight:800; color:#151F33;">${p['トータルリバウンド数'].toFixed(1)}</td>
            <td>${p['アシスト数'].toFixed(1)}</td>
            <td style="font-weight:800; color:${wiColor};">${wiText}</td>
        `;
        tr.querySelectorAll('[data-jump]').forEach(el => {
            el.addEventListener('click', () => jumpToPlayerDetail(el.dataset.jump));
        });
        tbody.appendChild(tr);
    });
}

function buildTeamStarterBenchAndPhysicalSummaries() {
    const teamSummaries = APP_STATE.teams.map(t => {
        const tName = t['チーム名'];
        const tPlayers = APP_STATE.players.filter(p => p['チーム名'] === tName);
        const gamesCount = Math.max(t['試合数'] || 1, 1);

        let starterPts = 0;
        let benchPts = 0;
        let topSixthMan = null;

        let heights = [];
        let weightedHeightSum = 0;
        let weightedHeightMin = 0;
        let tallestPlayer = null;
        let maxH = 0;

        let ages = [];
        let weightedAgeSum = 0;
        let weightedAgeMin = 0;

        tPlayers.forEach(p => {
            const totMin = p['通算']?.['出場時間_分'] || 0;
            (p['試合ログ'] || []).forEach(g => {
                if (!g['出場フラグ']) return;
                if (g['先発']) starterPts += (g['ポイント'] || 0);
                else benchPts += (g['ポイント'] || 0);
            });

            const bs = getBenchStatsForPlayer(p);
            if (bs && (!topSixthMan || bs.totPts > topSixthMan.totPts)) {
                topSixthMan = bs;
            }

            const h = parseHeightCm(p['身長']);
            if (h) {
                heights.push(h);
                if (totMin > 0) {
                    weightedHeightSum += h * totMin;
                    weightedHeightMin += totMin;
                }
                if (h > maxH) {
                    maxH = h;
                    tallestPlayer = p;
                }
            }

            const age = parseAgeYears(p['生年月日']);
            if (age) {
                ages.push(age);
                if (totMin > 0) {
                    weightedAgeSum += age * totMin;
                    weightedAgeMin += totMin;
                }
            }
        });

        const avgH = heights.length > 0 ? heights.reduce((a, b) => a + b, 0) / heights.length : 0;
        const wAvgH = weightedHeightMin > 0 ? weightedHeightSum / weightedHeightMin : avgH;
        const avgAge = ages.length > 0 ? ages.reduce((a, b) => a + b, 0) / ages.length : 0;
        const wAvgAge = weightedAgeMin > 0 ? weightedAgeSum / weightedAgeMin : avgAge;

        const starterPpg = starterPts / gamesCount;
        const benchPpg = benchPts / gamesCount;
        const totTeamPts = Math.max(starterPts + benchPts, 1);
        const benchShare = (benchPts / totTeamPts) * 100.0;

        return {
            team: t,
            teamName: tName,
            nick: getTeamNickname(tName),
            rosterCount: tPlayers.length,
            avgH,
            wAvgH,
            tallestPlayer,
            maxH,
            avgAge,
            wAvgAge,
            starterPpg,
            benchPpg,
            benchShare,
            topSixthMan
        };
    });

    const sortedByBench = [...teamSummaries].sort((a, b) => b.benchPpg - a.benchPpg);
    return { teamSummaries, sortedByBench };
}

function renderTeamPhysicalBenchTable(precomputed) {
    const tbody = document.querySelector('#team-physical-bench-table tbody');
    if (!tbody) return;
    if (!precomputed && (!Array.isArray(APP_STATE.teams) || APP_STATE.teams.length === 0)) return;

    const { sortedByBench } = precomputed || buildTeamStarterBenchAndPhysicalSummaries();
    tbody.innerHTML = '';
    sortedByBench.forEach(s => {
        const tallestHtml = s.tallestPlayer
            ? `<a class="player-link" data-jump="${s.tallestPlayer['選手名']}">${s.tallestPlayer['選手名']}</a> (${s.maxH}cm)`
            : '-';
        const sixthHtml = s.topSixthMan
            ? `<div class="table-player-cell">
                   ${getPlayerPhotoHtml(s.topSixthMan.player, 'table-avatar')}
                   <a class="player-link" data-jump="${s.topSixthMan.player['選手名']}">${s.topSixthMan.player['選手名']}</a>
                   <small style="color:#64748b;">(計${s.topSixthMan.totPts}点 / ${s.topSixthMan.avgPts.toFixed(1)}PPG)</small>
               </div>`
            : '-';
        const teamLabel = normalizeTeamDisplayText(s.nick || getTeamNickname(s.teamName));
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="text-align:left; font-weight:800;">${getTeamLogoHtml(s.team || s.teamName, 'team-logo-inline')}${teamLabel}</td>
            <td style="text-align:center;"><b>${s.avgAge.toFixed(1)}歳</b> <small style="color:#64748b;">(主力 ${s.wAvgAge.toFixed(1)}歳)</small></td>
            <td style="text-align:center;"><b>${s.avgH.toFixed(1)}cm</b> <small style="color:#64748b;">(主力 ${s.wAvgH.toFixed(1)}cm)</small></td>
            <td style="text-align:left;">${tallestHtml}</td>
            <td>${s.starterPpg.toFixed(1)} PPG</td>
            <td style="font-weight:800; color:#9E7E45;">${s.benchPpg.toFixed(1)} PPG</td>
            <td class="highlight-col" style="font-weight:800;">${s.benchShare.toFixed(1)}%</td>
            <td style="text-align:left;">${sixthHtml}</td>
            <td style="text-align:center;">${s.rosterCount}名</td>
        `;
        tr.querySelectorAll('[data-jump]').forEach(el => {
            el.addEventListener('click', () => jumpToPlayerDetail(el.dataset.jump));
        });
        tbody.appendChild(tr);
    });
}

function renderTeamStarterBenchAndPhysicalSection() {
    const chartBenchDiv = document.getElementById('team-starter-bench-chart');
    const chartPhysDiv = document.getElementById('team-physical-age-chart');
    const tbody = document.querySelector('#team-physical-bench-table tbody');
    if (!chartBenchDiv && !chartPhysDiv && !tbody) return;

    const summaries = buildTeamStarterBenchAndPhysicalSummaries();
    const { teamSummaries, sortedByBench } = summaries;

    // 1. スタメン vs ベンチ得点グラフ
    if (chartBenchDiv) {
        Plotly.newPlot('team-starter-bench-chart', [
            {
                x: sortedByBench.map(s => normalizeTeamDisplayText(s.nick || getTeamNickname(s.teamName))),
                y: sortedByBench.map(s => Number(s.starterPpg.toFixed(1))),
                name: 'スタメン平均得点 (PPG)',
                type: 'bar',
                marker: { color: FC_CHART.navy },
                text: sortedByBench.map(s => `${s.starterPpg.toFixed(1)}点`),
                textposition: 'inside'
            },
            {
                x: sortedByBench.map(s => normalizeTeamDisplayText(s.nick || getTeamNickname(s.teamName))),
                y: sortedByBench.map(s => Number(s.benchPpg.toFixed(1))),
                name: 'ベンチメンバー平均得点 (PPG)',
                type: 'bar',
                marker: { color: FC_CHART.gold },
                text: sortedByBench.map(s => `${s.benchPpg.toFixed(1)}点 (${s.benchShare.toFixed(1)}%)`),
                textposition: 'inside'
            }
        ], fcLayout({
            title: { text: '<b>チーム別 スタメン得点 vs ベンチ得点（選手層の厚さ比較）</b>', font: { size: 14.5 } },
            barmode: 'stack',
            yaxis: { title: '1試合平均得点 (PPG)', gridcolor: FC_CHART.grid },
            legend: { orientation: 'h', y: -0.22, x: 0.5, xanchor: 'center' },
            margin: { t: 50, l: 50, r: 20, b: 70 }
        }), { responsive: true, displayModeBar: false });
    }

    // 2. 平均身長 × 平均年齢 マトリクス (バブルサイズ = ベンチ得点シェア)
    if (chartPhysDiv) {
        Plotly.newPlot('team-physical-age-chart', [{
            x: teamSummaries.map(s => Number(s.wAvgAge.toFixed(2))),
            y: teamSummaries.map(s => Number(s.wAvgH.toFixed(2))),
            text: teamSummaries.map(s => normalizeTeamDisplayText(s.nick || getTeamNickname(s.teamName))),
            mode: 'markers+text',
            textposition: 'top center',
            textfont: { size: 11, color: FC_CHART.ink },
            type: 'scatter',
            marker: {
                size: teamSummaries.map(s => Math.max(s.benchShare * 0.9, 14)),
                color: teamSummaries.map((s, i) => TEAM_COLORS[s.teamName] || PALETTE[i % PALETTE.length]),
                opacity: 0.88,
                line: { width: 2, color: '#ffffff' }
            },
            hovertemplate: '<b>%{text}</b><br>主力加重平均年齢: %{x}歳<br>主力加重平均身長: %{y}cm<extra></extra>'
        }], fcLayout({
            title: {
                text: '<b>チーム別 フィジカル＆世代マトリクス (出場時間加重 平均年齢 × 平均身長)</b>',
                font: { size: 14.5 }
            },
            xaxis: { title: '主力加重 平均年齢 (歳) → 右ほどベテラン層が厚い', gridcolor: FC_CHART.grid },
            yaxis: { title: '主力加重 平均身長 (cm) → 上ほど大型ラインナップ', gridcolor: FC_CHART.grid },
            margin: { t: 55, l: 55, r: 30, b: 55 }
        }), { responsive: true, displayModeBar: false });
    }

    // 3. テーブル描画（旧位置互換用。新位置では tab-player 表示時にも renderTeamPhysicalBenchTable() を呼ぶ）
    if (tbody) {
        renderTeamPhysicalBenchTable(summaries);
    }
}

if (typeof window !== 'undefined') {
    window.renderTeamPhysicalBenchTable = renderTeamPhysicalBenchTable;
}

// =========================================================================
// 14. 2026-27 アーリーエントリー 高卒加入選手 特別プロフィール＆グラフィカル比較 (案A)
// - APP_STATE.players / bundle.premier.players には一切混ぜず独立保持
// - 公式データに同一選手が入った場合は自動スキップ
// =========================================================================
let _earlyEntryLoadPromise = null;
const _eeActiveTournamentByPlayer = new Map();
let _eeActiveGroup = 'high_school';

function normalizeEeIdentityKey(str) {
    return String(str || '')
        .normalize('NFKC')
        .replace(/[\s\u3000・･\-_.]/g, '')
        .toLowerCase();
}

function hydrateEarlyEntryPlayer(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const nameJa = String(raw.name_ja || raw['選手名'] || '').trim();
    const teamName = String(raw.team_name || raw['チーム名'] || '').trim();
    if (!nameJa || !teamName) return null;
    const rawNum = raw['背番号'];
    const numStr = (rawNum === null || rawNum === undefined) ? '' : String(rawNum).trim();
    const heightCm = Number.isFinite(Number(raw.height_cm)) && Number(raw.height_cm) > 0
        ? Number(raw.height_cm)
        : null;
    const careerParts = [
        raw.junior_high,
        raw.high_school,
        raw.university,
        normalizeTeamDisplayText(teamName)
    ].filter(Boolean);

    return {
        ...raw,
        is_early_entry: true,
        division: raw.division === 'future' ? 'future' : 'premier',
        name_ja: nameJa,
        team_name: teamName,
        height_cm: heightCm,
        '選手名': nameJa,
        '英語名': String(raw.name_en || raw['英語名'] || '').trim(),
        'ふりがな': String(raw.kana || raw['ふりがな'] || '').trim(),
        'コートネーム': raw.court_name ? String(raw.court_name).trim() : '-',
        'チーム名': teamName,
        '背番号': numStr,
        'ポジション': raw.pos ? String(raw.pos).trim() : '-',
        '身長': heightCm ? `${heightCm}cm` : '-',
        '血液型': raw.blood_type ? String(raw.blood_type).trim() : '-',
        '生年月日': raw.birth_date ? String(raw.birth_date).trim() : '-',
        '出身地': raw.from_pref ? String(raw.from_pref).trim() : '-',
        '出身高校': raw.high_school ? String(raw.high_school).trim() : '-',
        '出身大学': String(raw.university || '').trim() || '-',
        'プレイ歴': careerParts.length > 0 ? careerParts.join(' → ') : '-',
        '古巣チーム': []
    };
}

function filterActiveEarlyEntryPlayers(rawList, bundle) {
    const list = Array.isArray(rawList) ? rawList : [];
    const officialPlayers = [
        ...(bundle?.premier?.players || []),
        ...(bundle?.future?.players || [])
    ];
    const officialTeamKeys = new Set();
    const officialBirthKeys = new Set();

    officialPlayers.forEach(op => {
        if (!op) return;
        const pKey = normalizeEeIdentityKey(op['選手名']);
        if (!pKey) return;
        const tKey = normalizeEeIdentityKey(op['チーム名'] || op['現所属'] || '');
        if (tKey) officialTeamKeys.add(`${pKey}||${tKey}`);
        const bday = String(op['生年月日'] || '').trim();
        if (bday && bday !== '-') officialBirthKeys.add(`${pKey}||${bday}`);
    });

    const result = [];
    list.forEach(item => {
        const hydrated = item && item['選手名'] && item.is_early_entry
            ? item
            : hydrateEarlyEntryPlayer(item);
        if (!hydrated) return;
        const pKey = normalizeEeIdentityKey(hydrated['選手名']);
        const tKey = normalizeEeIdentityKey(hydrated['チーム名']);
        const bday = String(hydrated['生年月日'] || '').trim();
        if (tKey && officialTeamKeys.has(`${pKey}||${tKey}`)) return;
        if (bday && bday !== '-' && officialBirthKeys.has(`${pKey}||${bday}`)) return;
        result.push(hydrated);
    });
    return result;
}

function syncEarlyEntryPlayersWithBundle() {
    APP_STATE.earlyEntryPlayers = filterActiveEarlyEntryPlayers(APP_STATE.earlyEntryRaw, APP_STATE.bundle);
    return APP_STATE.earlyEntryPlayers;
}

function getDivisionEarlyEntryPlayers(divKey = APP_STATE.league) {
    const targetDiv = divKey === 'future' ? 'future' : 'premier';
    return (APP_STATE.earlyEntryPlayers || []).filter(p => (p.division || 'premier') === targetDiv);
}

function getSelectableDivisionPlayers() {
    return [...(APP_STATE.players || []), ...getDivisionEarlyEntryPlayers()];
}

function findEarlyEntryPlayer(playerName) {
    if (!playerName) return null;
    const list = APP_STATE.earlyEntryPlayers || [];
    const exact = list.find(p => p['選手名'] === playerName);
    if (exact) return exact;
    const targetNorm = normalizeEeIdentityKey(playerName);
    if (!targetNorm) return null;
    return list.find(p => normalizeEeIdentityKey(p['選手名']) === targetNorm || normalizeEeIdentityKey(p['英語名']) === targetNorm) || null;
}

function findPlayerForDetail(playerName) {
    if (!playerName) return null;
    const activeHit = (APP_STATE.players || []).find(p => p['選手名'] === playerName);
    if (activeHit) return activeHit;
    return findEarlyEntryPlayer(playerName);
}

function loadEarlyEntryProfiles() {
    if (_earlyEntryLoadPromise) return _earlyEntryLoadPromise;
    if (typeof fetch !== 'function') return Promise.resolve([]);

    _earlyEntryLoadPromise = fetch('data/early_entry_profiles.json', { cache: 'no-cache' })
        .then(res => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        })
        .then(payload => {
            const rawArr = Array.isArray(payload)
                ? payload
                : (Array.isArray(payload?.players) ? payload.players : []);
            APP_STATE.earlyEntryRaw = rawArr;
            syncEarlyEntryPlayersWithBundle();

            if (window.W_LEAGUE_EN_I18N && typeof window.W_LEAGUE_EN_I18N.rebuildPlayerMaps === 'function') {
                window.W_LEAGUE_EN_I18N.rebuildPlayerMaps();
            }

            renderEarlyEntryQuickBanners();
            populateDetailPlayerSelect();

            const tpListbox = document.getElementById('tp-player-search-listbox');
            if (tpListbox && !tpListbox.hidden) {
                renderTpPlayerSearchResults();
            }
            if (typeof window.__refreshHomeQuickSearchIfOpen === 'function') {
                window.__refreshHomeQuickSearchIfOpen();
            }

            renderHomeBirthdayBanner();
            if (APP_STATE.activeTab === 'tab-fanzone') {
                renderFanZoneMatchup();
            } else {
                _dirtyTabs.add('tab-fanzone');
            }

            if (window.WLeagueTeamProfile && typeof window.WLeagueTeamProfile.refreshRosterIfOpen === 'function') {
                window.WLeagueTeamProfile.refreshRosterIfOpen();
            }

            // URL直リンク ?player= の再チェック（非同期読込完了後に該当EE選手を自動展開）
            try {
                const params = new URLSearchParams(location.search);
                const reqPlayer = (params.get('player') || '').trim();
                if (reqPlayer) {
                    const eeHit = findEarlyEntryPlayer(reqPlayer);
                    if (eeHit) {
                        jumpToPlayerAcrossDivisions(eeHit['選手名']);
                        return APP_STATE.earlyEntryPlayers;
                    }
                }
            } catch (_) { }

            if (APP_STATE.detailPlayerName && findEarlyEntryPlayer(APP_STATE.detailPlayerName)) {
                renderTab2PlayerDetail();
            }

            return APP_STATE.earlyEntryPlayers;
        })
        .catch(() => {
            _earlyEntryLoadPromise = null;
            return [];
        });

    return _earlyEntryLoadPromise;
}

function getEarlyEntryTeamAccent(teamName) {
    return TEAM_COLORS[teamName] || '#1B2742';
}

let _eeScrollResizeObserver = null;
let _eeScrollWindowResizeBound = false;

function ensureEarlyEntryScrollResizeObserver(bannerEl) {
    if (!bannerEl) return;
    if (typeof ResizeObserver !== 'undefined') {
        if (!_eeScrollResizeObserver) {
            _eeScrollResizeObserver = new ResizeObserver(() => {
                scheduleTableScrollHintsUpdate();
            });
        }
        if (bannerEl.dataset.eeResizeObserved !== '1') {
            _eeScrollResizeObserver.observe(bannerEl);
            bannerEl.dataset.eeResizeObserved = '1';
        }
    } else if (!_eeScrollWindowResizeBound) {
        _eeScrollWindowResizeBound = true;
        window.addEventListener('resize', () => scheduleTableScrollHintsUpdate(), { passive: true });
    }
}

function renderEarlyEntryQuickBanners() {
    const list = APP_STATE.earlyEntryPlayers || [];
    const univList = list.filter(p => p.entry_group === 'university');
    const hsList = list.filter(p => p.entry_group !== 'university');

    if (_eeActiveGroup === 'university' && univList.length === 0 && hsList.length > 0) {
        _eeActiveGroup = 'high_school';
    } else if (_eeActiveGroup === 'high_school' && hsList.length === 0 && univList.length > 0) {
        _eeActiveGroup = 'university';
    }
    const activeGroup = _eeActiveGroup === 'university' ? 'university' : 'high_school';
    const filteredList = activeGroup === 'university' ? univList : hsList;

    const targets = [
        { id: 'home-early-entry-banner', compact: false },
        { id: 'tp-early-entry-banner', compact: true }
    ];

    targets.forEach(({ id, compact }) => {
        const el = document.getElementById(id);
        if (!el) return;
        if (list.length === 0) {
            el.hidden = true;
            el.innerHTML = '';
            return;
        }

        const cardsHtml = filteredList.map(p => {
            const accent = getEarlyEntryTeamAccent(p.team_name);
            const safeNum = getSafePlayerNum(p);
            const numBadge = safeNum ? `<span class="ee-qc-num notranslate" translate="no">#${escapeHtmlStr(safeNum)}</span>` : '';
            const teamNick = getTeamNickname(p.team_name);
            const posHeight = [p.pos, p.height_cm ? `${p.height_cm}cm` : ''].filter(Boolean).join(' / ');
            const isActive = APP_STATE.activeTab === 'tab-player' && APP_STATE.detailPlayerName === p['選手名'];
            const schoolBadge = p.university || p.high_school || '';

            return `
                <button type="button" class="ee-quick-card${isActive ? ' is-current' : ''}" data-ee-jump="${escapeHtmlStr(p['選手名'])}" style="--ee-accent:${escapeHtmlStr(accent)};" title="${escapeHtmlStr(p['選手名'])} (${escapeHtmlStr(normalizeTeamDisplayText(p.team_name))}) の特別プロフィールを見る">
                    <div class="ee-qc-top">
                        <div class="ee-qc-badges">
                            ${numBadge}
                            ${getEarlyEntryPillHtml(p, true)}
                            <span class="ee-qc-team">${getTeamLogoHtml(p, 'team-logo-inline')}<span>${escapeHtmlStr(teamNick)}</span></span>
                        </div>
                        <span class="ee-qc-meta notranslate" translate="no">${escapeHtmlStr(posHeight)}</span>
                    </div>
                    <div class="ee-qc-mid">
                        <span class="ee-qc-name">${escapeHtmlStr(p['選手名'])}</span>
                        <span class="ee-qc-school">${escapeHtmlStr(schoolBadge)}</span>
                    </div>
                    <div class="ee-qc-bottom">
                        <span class="ee-qc-tagline">${escapeHtmlStr(p.tagline_ja || '')}</span>
                        <span class="ee-qc-arrow notranslate" translate="no" aria-hidden="true">→</span>
                    </div>
                </button>
            `;
        }).join('');

        const groupTabsHtml = (univList.length > 0 && hsList.length > 0) ? `
            <div class="ee-group-tabs" role="tablist" aria-label="アーリーエントリー区分">
                <button type="button" class="ee-group-tab${activeGroup === 'high_school' ? ' is-active' : ''}" role="tab" aria-selected="${activeGroup === 'high_school' ? 'true' : 'false'}" data-ee-group-tab="high_school">高卒 (${hsList.length})</button>
                <button type="button" class="ee-group-tab${activeGroup === 'university' ? ' is-active' : ''}" role="tab" aria-selected="${activeGroup === 'university' ? 'true' : 'false'}" data-ee-group-tab="university">大卒 (${univList.length})</button>
            </div>
        ` : '';

        el.hidden = false;
        el.innerHTML = `
            <div class="ee-qb-head">
                <div class="ee-qb-title-wrap">
                    <span class="ee-kicker-badge notranslate" translate="no">EARLY ENTRY 2026-27</span>
                    <h2 class="ee-qb-title">2026-27 アーリーエントリー 特別プロフィール</h2>
                </div>
                <div class="ee-qb-head-actions">
                    <span class="ee-qb-sub">${compact ? '高校・大学・世代別代表プロフィール＆在籍選手比較を先行公開' : '高校・大学・世代別代表プロフィール＆在籍選手比較を先行公開'}</span>
                    ${groupTabsHtml}
                </div>
            </div>
            <div class="ee-scroll-container">
                <button type="button" class="ee-nav-btn is-prev is-hidden" aria-label="前の選手カードへ" aria-hidden="true" disabled>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>
                </button>
                <div class="ee-quick-grid" data-ee-group="${escapeHtmlStr(activeGroup)}">${cardsHtml}</div>
                <button type="button" class="ee-nav-btn is-next is-hidden" aria-label="次の選手カードへ" aria-hidden="true" disabled>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>
                </button>
            </div>
        `;

        const gridEl = el.querySelector('.ee-quick-grid');
        const prevBtn = el.querySelector('.ee-nav-btn.is-prev');
        const nextBtn = el.querySelector('.ee-nav-btn.is-next');
        if (gridEl) {
            gridEl.scrollLeft = 0;
            let eeScrollRaf = 0;
            gridEl.addEventListener('scroll', () => {
                if (eeScrollRaf) return;
                eeScrollRaf = requestAnimationFrame(() => {
                    eeScrollRaf = 0;
                    updateEarlyEntryScrollArrows(gridEl);
                });
            }, { passive: true });
            if (prevBtn) {
                prevBtn.addEventListener('click', () => {
                    const step = Math.max(268, Math.round(gridEl.clientWidth * 0.75));
                    gridEl.scrollBy({ left: -step, behavior: 'smooth' });
                });
            }
            if (nextBtn) {
                nextBtn.addEventListener('click', () => {
                    const step = Math.max(268, Math.round(gridEl.clientWidth * 0.75));
                    gridEl.scrollBy({ left: step, behavior: 'smooth' });
                });
            }
        }
        ensureEarlyEntryScrollResizeObserver(el);

        el.querySelectorAll('[data-ee-group-tab]').forEach(tabBtn => {
            tabBtn.addEventListener('click', () => {
                const nextGroup = tabBtn.getAttribute('data-ee-group-tab');
                if (nextGroup && nextGroup !== _eeActiveGroup) {
                    _eeActiveGroup = nextGroup;
                    renderEarlyEntryQuickBanners();
                }
            });
        });

        el.querySelectorAll('[data-ee-jump]').forEach(btn => {
            btn.addEventListener('click', () => {
                const targetName = btn.getAttribute('data-ee-jump');
                if (targetName) jumpToPlayerAcrossDivisions(targetName);
            });
        });

        if (window.W_LEAGUE_EN_I18N && document.body && document.body.classList.contains('lang-en') && typeof window.W_LEAGUE_EN_I18N.applyToSubtree === 'function') {
            window.W_LEAGUE_EN_I18N.applyToSubtree(el);
        }

        if (gridEl) {
            updateEarlyEntryScrollArrows(gridEl);
            requestAnimationFrame(() => updateEarlyEntryScrollArrows(gridEl));
        }
    });
}

function toggleStandardPlayerDetailSections(showStandard) {
    const profileCard = document.getElementById('player-profile-card');
    const eeHost = document.getElementById('ee-special-detail-host');
    const gamelogTable = document.getElementById('player-gamelog-table');
    const gamelogSection = gamelogTable ? gamelogTable.closest('.card-section') : null;
    const chartsWrap = document.querySelector('#tp-hub-players-pane .charts-collapsible-wrap');
    const chartsBody = document.getElementById('player-charts-collapsible');
    const careerPair = document.getElementById('player-career-pair');

    if (profileCard) {
        profileCard.classList.toggle('is-early-entry-card', !showStandard);
    }
    if (eeHost) {
        eeHost.hidden = showStandard;
        if (showStandard) eeHost.innerHTML = '';
    }
    if (gamelogSection) gamelogSection.hidden = !showStandard;
    if (chartsWrap) chartsWrap.hidden = !showStandard;
    if (!showStandard && chartsBody) chartsBody.hidden = true;
    if (!showStandard && careerPair) careerPair.hidden = true;
}

function computeEeScoringShares(p2m, p3m, ftm) {
    const m2 = Number(p2m || 0);
    const m3 = Number(p3m || 0);
    const m1 = Number(ftm || 0);
    const pts2 = m2 * 2;
    const pts3 = m3 * 3;
    const pts1 = m1 * 1;
    const denom = pts2 + pts3 + pts1;
    if (!Number.isFinite(denom) || denom <= 0) {
        return { denom: 0, pts2: 0, pts3: 0, pts1: 0, p2Share: 0, p3Share: 0, ftShare: 0 };
    }
    const p2Share = Number(((pts2 / denom) * 100).toFixed(1));
    const p3Share = Number(((pts3 / denom) * 100).toFixed(1));
    const ftShare = Math.max(0, Number((100 - p2Share - p3Share).toFixed(1)));
    return { denom, pts2, pts3, pts1, p2Share, p3Share, ftShare };
}

function getEePositionGroupSpec(pos) {
    if (pos === 'PG') {
        return { positions: ['PG', 'SG'], labelJa: '同ポジション帯平均 (PG・SG)' };
    }
    if (pos === 'SG') {
        return { positions: ['SG', 'SF'], labelJa: '同ポジション帯平均 (SG・SF)' };
    }
    if (pos === 'SF') {
        return { positions: ['SG', 'SF', 'PF'], labelJa: '同ポジション帯平均 (SG・SF・PF)' };
    }
    if (pos === 'PF') {
        return { positions: ['SF', 'PF', 'C'], labelJa: '同ポジション帯平均 (SF・PF・C)' };
    }
    return { positions: ['PF', 'C'], labelJa: '同ポジション帯平均 (PF・C)' };
}

function parseRosterHeightCm(p) {
    const raw = String(p?.['身長'] || '').replace(/[^\d.]/g, '');
    const n = Number(raw);
    return Number.isFinite(n) && n >= 130 && n <= 230 ? n : null;
}

function aggregateWLeagueGroupStats(playersList) {
    const active = (playersList || []).filter(p => Number(p['出場試合数'] || 0) > 0);
    let p2m = 0, p2a = 0, p3m = 0, p3a = 0, ftm = 0, fta = 0, fgm = 0, fga = 0;
    let ast = 0, tov = 0, sumTrAvg = 0, sumOrbAvg = 0;

    active.forEach(p => {
        const tot = p['通算'] || {};
        p2m += Number(tot['2P_成功'] || 0);
        p2a += Number(tot['2P_試投'] || 0);
        p3m += Number(tot['3P_成功'] || 0);
        p3a += Number(tot['3P_試投'] || 0);
        ftm += Number(tot['FT_成功'] || 0);
        fta += Number(tot['FT_試投'] || 0);
        fgm += Number(tot['FGM'] || 0);
        fga += Number(tot['FGA'] || 0);
        ast += Number(tot['アシスト数'] || 0);
        tov += Number(tot['ターンオーバー数'] || 0);
        sumTrAvg += Number(p['トータルリバウンド数'] || 0);
        sumOrbAvg += Number(p['オフェンスリバウンド数'] || 0);
    });

    const cnt = active.length;
    return {
        count: cnt,
        shares: computeEeScoringShares(p2m, p3m, ftm),
        p3Rate: fga > 0 ? (p3a / fga) * 100 : 0,
        p3Pct: p3a > 0 ? (p3m / p3a) * 100 : 0,
        p2Pct: p2a > 0 ? (p2m / p2a) * 100 : 0,
        ftPct: fta > 0 ? (ftm / fta) * 100 : 0,
        astTo: tov > 0 ? (ast / tov) : 0,
        trAvg: cnt > 0 ? (sumTrAvg / cnt) : 0,
        orbAvg: cnt > 0 ? (sumOrbAvg / cnt) : 0
    };
}

function estimateEeSvgTextWidth(str, fontSize) {
    const s = String(str || '');
    let w = 0;
    for (let i = 0; i < s.length; i++) {
        const code = s.charCodeAt(i);
        if (code <= 0x7F) {
            w += fontSize * 0.62;
        } else if (code >= 0xFF61 && code <= 0xFF9F) {
            w += fontSize * 0.65;
        } else {
            w += fontSize * 1.08;
        }
    }
    return w + 5;
}

function makeEeSvgLabelRect(tx, baselineY, textW, fontSize, anchor) {
    const x1 = anchor === 'start' ? tx : (anchor === 'end' ? tx - textW : tx - textW / 2);
    const x2 = x1 + textW;
    const y1 = baselineY - fontSize * 0.88 - 1.2;
    const y2 = baselineY + fontSize * 0.22 + 1.2;
    return { x1, y1, x2, y2 };
}

function eeRectsOverlap(a, b, pad = 1.5) {
    return !(a.x2 + pad < b.x1 || a.x1 - pad > b.x2 || a.y2 + pad < b.y1 || a.y1 - pad > b.y2);
}

function eeRectOverlapsCircle(rect, cx, cy, r, pad = 1.2) {
    const nearX = Math.max(rect.x1, Math.min(cx, rect.x2));
    const nearY = Math.max(rect.y1, Math.min(cy, rect.y2));
    const dx = cx - nearX;
    const dy = cy - nearY;
    const rr = r + pad;
    return (dx * dx + dy * dy) < (rr * rr);
}

function computeEeLeaderSegment(cx, cy, dotR, rect) {
    const nearX = Math.max(rect.x1 + 2, Math.min(cx, rect.x2 - 2));
    const nearY = Math.max(rect.y1 + 1, Math.min(cy, rect.y2 - 1));
    const dx = nearX - cx;
    const dy = nearY - cy;
    const dist = Math.hypot(dx, dy);
    if (!Number.isFinite(dist) || dist <= dotR + 5.5) return null;
    const ux = dx / dist;
    const uy = dy / dist;
    return {
        x1: cx + ux * (dotR + 1.2),
        y1: cy + uy * (dotR + 1.2),
        x2: nearX - ux * 1.2,
        y2: nearY - uy * 1.2
    };
}

function computeEeHeightPlotLayout(player, teamRoster) {
    const posOrder = ['PG', 'SG', 'SF', 'PF', 'C'];
    const rosterPoints = [];
    (teamRoster || []).forEach((rp, origIdx) => {
        const h = parseRosterHeightCm(rp);
        const pos = posOrder.includes(rp['ポジション']) ? rp['ポジション'] : 'SF';
        if (h !== null) {
            const surname = String(rp['選手名'] || '').trim().split(/[\s\u3000]+/)[0] || rp['選手名'];
            rosterPoints.push({
                name: rp['選手名'],
                surname,
                num: getSafePlayerNum(rp),
                pos,
                height: h,
                origIdx
            });
        }
    });

    const eeHeight = Number(player.height_cm || 170);
    const rangeArr = Array.isArray(player.height_range_cm) && player.height_range_cm.length === 2
        ? [Number(player.height_range_cm[0]), Number(player.height_range_cm[1])]
        : [eeHeight, eeHeight];
    const minRange = Math.min(rangeArr[0], rangeArr[1], eeHeight);
    const maxRange = Math.max(rangeArr[0], rangeArr[1], eeHeight);

    const allHeights = [...rosterPoints.map(x => x.height), minRange, maxRange];
    const minH = Math.min(155, Math.floor((Math.min(...allHeights) - 3) / 5) * 5);
    const maxH = Math.max(195, Math.ceil((Math.max(...allHeights) + 3) / 5) * 5);
    const teamAvgH = rosterPoints.length > 0
        ? rosterPoints.reduce((s, x) => s + x.height, 0) / rosterPoints.length
        : eeHeight;

    const W = 680;
    const padL = 54;
    const padR = 32;
    const padT = 34;
    const padB = 36;
    const rowH = 62;
    const plotW = W - padL - padR;
    const plotH = rowH * posOrder.length;
    const H = padT + plotH + padB;

    const minBoundX = padL + 4;
    const maxBoundX = W - padR - 4;
    const minBoundY = padT - 4;
    const maxBoundY = H - padB - 4;

    const xOf = (cm) => padL + ((cm - minH) / Math.max(1, maxH - minH)) * plotW;
    const yOfPos = (pos) => {
        const idx = Math.max(0, posOrder.indexOf(pos));
        return padT + (idx + 0.5) * rowH;
    };

    const targetBaseY = yOfPos(player.pos);
    const hasCloseSamePosPeer = rosterPoints.some(pt => pt.pos === player.pos && Math.abs(pt.height - eeHeight) <= 3);
    const eeCx = xOf(eeHeight);
    const eeCy = hasCloseSamePosPeer ? (targetBaseY - 7.5) : (targetBaseY - 2.5);

    // ポジションごとの近接クラスタ検出とドット垂直/微小水平オフセット
    const byPos = {};
    rosterPoints.forEach(pt => {
        (byPos[pt.pos] = byPos[pt.pos] || []).push(pt);
    });

    const positionedRoster = [];
    posOrder.forEach(pos => {
        const rowPts = (byPos[pos] || []).slice().sort((a, b) => (a.height - b.height) || String(a.name).localeCompare(String(b.name), 'ja'));
        if (rowPts.length === 0) return;
        const baseY = yOfPos(pos);

        // 隣接身長差 <= 3cm でクラスタ分割
        const clusters = [];
        rowPts.forEach(pt => {
            const lastCluster = clusters[clusters.length - 1];
            if (!lastCluster || (pt.height - lastCluster[lastCluster.length - 1].height) > 3) {
                clusters.push([pt]);
            } else {
                lastCluster.push(pt);
            }
        });

        clusters.forEach(cluster => {
            const touchesEe = (pos === player.pos) && cluster.some(pt => Math.abs(pt.height - eeHeight) <= 3);
            if (touchesEe) {
                // EE本人が上レーンのため、近接する同行在籍選手は必ず下レーンへオフセット
                cluster.forEach((pt, idx) => {
                    const isCloseToEe = Math.abs(pt.height - eeHeight) <= 3;
                    const dy = isCloseToEe ? (8 + idx * 5.5) : (idx % 2 === 0 ? 5 : -5);
                    const sameHCount = cluster.filter(x => x.height === pt.height).length;
                    const sameHIdx = cluster.filter((x, k) => k < idx && x.height === pt.height).length;
                    const dx = sameHCount > 1 ? ((sameHIdx - (sameHCount - 1) / 2) * 6.5) : 0;
                    positionedRoster.push({
                        ...pt,
                        cx: Math.max(padL + 6, Math.min(W - padR - 6, xOf(pt.height) + dx)),
                        cy: baseY + dy,
                        preferSide: isCloseToEe ? 'below' : (dy >= 0 ? 'below' : 'above'),
                        isCloseToEe,
                        clusterSize: cluster.length
                    });
                });
            } else if (cluster.length === 1) {
                const pt = cluster[0];
                positionedRoster.push({
                    ...pt,
                    cx: xOf(pt.height),
                    cy: baseY,
                    preferSide: 'above',
                    isCloseToEe: false,
                    clusterSize: 1
                });
            } else {
                const dyPattern = cluster.length === 2
                    ? [-7, 7]
                    : (cluster.length === 3 ? [-9.5, 0, 9.5] : [-11, -3.8, 3.8, 11]);
                const sidePattern = cluster.length === 2
                    ? ['above', 'below']
                    : (cluster.length === 3 ? ['above', 'side', 'below'] : ['above', 'side', 'side', 'below']);

                cluster.forEach((pt, idx) => {
                    const dy = dyPattern[Math.min(idx, dyPattern.length - 1)];
                    const sameHGroup = cluster.filter(x => x.height === pt.height);
                    const sameHIdx = cluster.slice(0, idx).filter(x => x.height === pt.height).length;
                    const dx = sameHGroup.length > 1
                        ? ((sameHIdx - (sameHGroup.length - 1) / 2) * 6.5)
                        : 0;
                    positionedRoster.push({
                        ...pt,
                        cx: Math.max(padL + 6, Math.min(W - padR - 6, xOf(pt.height) + dx)),
                        cy: baseY + dy,
                        preferSide: sidePattern[Math.min(idx, sidePattern.length - 1)],
                        isCloseToEe: false,
                        clusterSize: cluster.length
                    });
                });
            }
        });
    });

    const dotCircles = [
        { cx: eeCx, cy: eeCy, r: 9.8, id: '__SELF__' },
        ...positionedRoster.map(pt => ({ cx: pt.cx, cy: pt.cy, r: 5.8, id: pt.name }))
    ];

    const placedRects = [];
    const avgX = xOf(teamAvgH);
    const avgText = `${teamAvgH.toFixed(1)}cm`;
    const avgW = estimateEeSvgTextWidth(avgText, 10.5);
    const avgRect = makeEeSvgLabelRect(avgX, padT - 10, avgW, 10.5, 'middle');
    placedRects.push({ ...avgRect, kind: 'avg', label: avgText });

    const clampAnchorTx = (rawTx, textW, anchor) => {
        if (anchor === 'start') {
            return Math.max(minBoundX, Math.min(maxBoundX - textW, rawTx));
        }
        if (anchor === 'end') {
            return Math.max(minBoundX + textW, Math.min(maxBoundX, rawTx));
        }
        return Math.max(minBoundX + textW / 2, Math.min(maxBoundX - textW / 2, rawTx));
    };

    // 1) EE本人ラベルを常に上レーン（上側テキスト）で最優先配置
    const safeNum = getSafePlayerNum(player);
    const eeSurname = String(player['選手名'] || '').split(/[\s\u3000]+/)[0] || player['選手名'];
    const eeMarkerLabel = `${safeNum ? `#${safeNum} ` : ''}${eeSurname} ${eeHeight}cm`;
    const eeFontSize = 11;
    const eeTextW = estimateEeSvgTextWidth(eeMarkerLabel, eeFontSize);

    const selfCandidates = [
        { dx: 0, dy: -13.5, anchor: 'middle' },
        { dx: -4, dy: -13.5, anchor: 'start' },
        { dx: 4, dy: -13.5, anchor: 'end' },
        { dx: 0, dy: -19, anchor: 'middle' },
        { dx: 11, dy: -11, anchor: 'start' },
        { dx: -11, dy: -11, anchor: 'end' },
        { dx: 0, dy: -24, anchor: 'middle' }
    ];

    let chosenSelf = null;
    for (let i = 0; i < selfCandidates.length; i++) {
        const c = selfCandidates[i];
        const tx = clampAnchorTx(eeCx + c.dx, eeTextW, c.anchor);
        const ty = Math.max(minBoundY + eeFontSize, eeCy + c.dy);
        const rect = makeEeSvgLabelRect(tx, ty, eeTextW, eeFontSize, c.anchor);
        const hitRect = placedRects.some(r => eeRectsOverlap(rect, r, 1.5));
        const hitDot = dotCircles.some(d => eeRectOverlapsCircle(rect, d.cx, d.cy, d.r, 1.0));
        if (!hitRect && !hitDot) {
            chosenSelf = { tx, ty, anchor: c.anchor, rect };
            break;
        }
    }
    if (!chosenSelf) {
        const tx = clampAnchorTx(eeCx, eeTextW, 'middle');
        const ty = Math.max(minBoundY + eeFontSize, eeCy - 14);
        chosenSelf = { tx, ty, anchor: 'middle', rect: makeEeSvgLabelRect(tx, ty, eeTextW, eeFontSize, 'middle') };
    }
    placedRects.push({ ...chosenSelf.rect, kind: 'self', label: eeMarkerLabel });
    const selfLeader = computeEeLeaderSegment(eeCx, eeCy, 9.6, chosenSelf.rect);

    // 2) 在籍選手ラベルの衝突自動回避配置（混雑ノード優先）
    const orderForLabels = positionedRoster.slice().sort((a, b) => {
        if (a.isCloseToEe !== b.isCloseToEe) return a.isCloseToEe ? -1 : 1;
        if (b.clusterSize !== a.clusterSize) return b.clusterSize - a.clusterSize;
        return a.height - b.height;
    });

    const buildCandidatesForNode = (pt) => {
        const above = [
            { dx: 0, dy: -9.5, anchor: 'middle' },
            { dx: 6, dy: -9.5, anchor: 'start' },
            { dx: -6, dy: -9.5, anchor: 'end' },
            { dx: 0, dy: -18.5, anchor: 'middle' },
            { dx: 8, dy: -17.5, anchor: 'start' },
            { dx: -8, dy: -17.5, anchor: 'end' }
        ];
        const below = [
            { dx: 0, dy: 16.5, anchor: 'middle' },
            { dx: 6, dy: 16.5, anchor: 'start' },
            { dx: -6, dy: 16.5, anchor: 'end' },
            { dx: 0, dy: 25.5, anchor: 'middle' },
            { dx: 8, dy: 24.5, anchor: 'start' },
            { dx: -8, dy: 24.5, anchor: 'end' }
        ];
        const side = [
            { dx: 9.5, dy: 3.5, anchor: 'start' },
            { dx: -9.5, dy: 3.5, anchor: 'end' },
            { dx: 11, dy: -5.5, anchor: 'start' },
            { dx: -11, dy: -5.5, anchor: 'end' },
            { dx: 11, dy: 12.5, anchor: 'start' },
            { dx: -11, dy: 12.5, anchor: 'end' }
        ];
        const far = [
            { dx: 16, dy: 3.5, anchor: 'start' },
            { dx: -16, dy: 3.5, anchor: 'end' },
            { dx: 0, dy: -27, anchor: 'middle' },
            { dx: 0, dy: 33, anchor: 'middle' },
            { dx: 14, dy: -20, anchor: 'start' },
            { dx: -14, dy: -20, anchor: 'end' },
            { dx: 14, dy: 26, anchor: 'start' },
            { dx: -14, dy: 26, anchor: 'end' }
        ];

        if (pt.isCloseToEe) {
            // EE本人と同行近接の在籍選手は必ず下レーン優先
            return [...below, ...side.filter(s => s.dy >= 0), ...far.filter(f => f.dy >= 0), ...above];
        }
        if (pt.preferSide === 'below') {
            return [...below, ...side, ...above, ...far];
        }
        if (pt.preferSide === 'side') {
            return [...side, ...above, ...below, ...far];
        }
        return [...above, ...below, ...side, ...far];
    };

    const labelByRosterName = new Map();
    const rosterFontSize = 10;

    orderForLabels.forEach(pt => {
        const textW = estimateEeSvgTextWidth(pt.surname, rosterFontSize);
        const candidates = buildCandidatesForNode(pt);
        let picked = null;
        let bestFallback = null;
        let bestPenalty = Infinity;

        for (let i = 0; i < candidates.length; i++) {
            const c = candidates[i];
            const tx = clampAnchorTx(pt.cx + c.dx, textW, c.anchor);
            const ty = Math.max(minBoundY + rosterFontSize, Math.min(maxBoundY, pt.cy + c.dy));
            const rect = makeEeSvgLabelRect(tx, ty, textW, rosterFontSize, c.anchor);

            let overlapCount = 0;
            for (let rIdx = 0; rIdx < placedRects.length; rIdx++) {
                if (eeRectsOverlap(rect, placedRects[rIdx], 1.5)) overlapCount += 10;
            }
            for (let dIdx = 0; dIdx < dotCircles.length; dIdx++) {
                if (eeRectOverlapsCircle(rect, dotCircles[dIdx].cx, dotCircles[dIdx].cy, dotCircles[dIdx].r, 1.0)) {
                    overlapCount += 6;
                }
            }

            if (overlapCount === 0) {
                picked = { tx, ty, anchor: c.anchor, rect };
                break;
            }
            const distPen = Math.hypot((rect.x1 + rect.x2) / 2 - pt.cx, (rect.y1 + rect.y2) / 2 - pt.cy) * 0.05;
            if (overlapCount + distPen < bestPenalty) {
                bestPenalty = overlapCount + distPen;
                bestFallback = { tx, ty, anchor: c.anchor, rect };
            }
        }

        const finalPlacement = picked || bestFallback;
        placedRects.push({ ...finalPlacement.rect, kind: 'roster', label: pt.surname, playerName: pt.name });
        const leader = computeEeLeaderSegment(pt.cx, pt.cy, 5.4, finalPlacement.rect);
        labelByRosterName.set(pt.name, { ...finalPlacement, leader });
    });

    const ticks = [];
    for (let cm = minH; cm <= maxH; cm += 5) {
        ticks.push(cm);
    }

    const rMinX = xOf(minRange);
    const rMaxX = xOf(maxRange);
    const rangeBarW = Math.max(10, rMaxX - rMinX + 8);
    const rangeBarX = ((rMinX + rMaxX) / 2) - (rangeBarW / 2);

    return {
        W, H, padL, padR, padT, padB, rowH, plotW, plotH,
        posOrder, minH, maxH, ticks, teamAvgH, avgX, avgText,
        eeHeight, minRange, maxRange, eeCx, eeCy,
        rangeBar: maxRange > minRange ? { x: rangeBarX, y: eeCy - 5, width: rangeBarW, height: 10, rx: 5 } : null,
        eeMarkerLabel,
        selfLabel: { ...chosenSelf, leader: selfLeader, text: eeMarkerLabel },
        rosterNodes: positionedRoster.map(pt => ({
            ...pt,
            label: labelByRosterName.get(pt.name)
        })),
        placedLabelRects: placedRects.filter(r => r.kind === 'self' || r.kind === 'roster'),
        xOf,
        yOfPos
    };
}

function buildEeHeightDotPlotSvgHtml(player, teamRoster) {
    const L = computeEeHeightPlotLayout(player, teamRoster);

    const gridLinesSvg = L.ticks.map(cm => {
        const x = L.xOf(cm).toFixed(1);
        return `
            <line x1="${x}" y1="${L.padT}" x2="${x}" y2="${L.H - L.padB}" class="ee-svg-grid-v" />
            <text x="${x}" y="${L.H - 12}" text-anchor="middle" class="ee-svg-tick">${cm}cm</text>
        `;
    }).join('');

    const posRowsSvg = L.posOrder.map(pos => {
        const y = L.yOfPos(pos);
        const isTargetRow = pos === player.pos;
        const bandH = L.rowH - 8;
        return `
            ${isTargetRow ? `<rect x="${L.padL}" y="${(y - bandH / 2).toFixed(1)}" width="${L.plotW}" height="${bandH.toFixed(1)}" rx="7" class="ee-svg-active-band" />` : ''}
            <line x1="${L.padL}" y1="${y.toFixed(1)}" x2="${L.W - L.padR}" y2="${y.toFixed(1)}" class="ee-svg-grid-h" />
            <text x="${L.padL - 12}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="ee-svg-pos-label${isTargetRow ? ' is-target' : ''}">${pos}</text>
        `;
    }).join('');

    const avgLineSvg = `
        <line x1="${L.avgX.toFixed(1)}" y1="${L.padT - 6}" x2="${L.avgX.toFixed(1)}" y2="${L.H - L.padB}" class="ee-svg-avg-line" />
        <text x="${L.avgX.toFixed(1)}" y="${L.padT - 10}" text-anchor="middle" class="ee-svg-avg-label">${escapeHtmlStr(L.avgText)}</text>
    `;

    // 最背面：高校・代表表記幅レンジバー（在籍選手ドットを絶対に隠さない）
    const rangeBarBackSvg = L.rangeBar
        ? `<rect x="${L.rangeBar.x.toFixed(1)}" y="${L.rangeBar.y.toFixed(1)}" width="${L.rangeBar.width.toFixed(1)}" height="${L.rangeBar.height}" rx="${L.rangeBar.rx}" class="ee-svg-range-bar" />`
        : '';

    const leaderLinesParts = [];
    if (L.selfLabel.leader) {
        const sl = L.selfLabel.leader;
        leaderLinesParts.push(`<line x1="${sl.x1.toFixed(1)}" y1="${sl.y1.toFixed(1)}" x2="${sl.x2.toFixed(1)}" y2="${sl.y2.toFixed(1)}" class="ee-svg-leader-line is-self" />`);
    }

    // 中間レイヤー：在籍選手ドット＆ラベル
    const dotsSvgParts = L.rosterNodes.map(pt => {
        const lb = pt.label;
        if (lb && lb.leader) {
            leaderLinesParts.push(`<line x1="${lb.leader.x1.toFixed(1)}" y1="${lb.leader.y1.toFixed(1)}" x2="${lb.leader.x2.toFixed(1)}" y2="${lb.leader.y2.toFixed(1)}" class="ee-svg-leader-line" />`);
        }
        const titleStr = `${pt.num ? `#${pt.num} ` : ''}${pt.name} (${pt.pos} / ${pt.height}cm)`;
        return `
            <g class="ee-svg-roster-node" data-ee-svg-jump="${escapeHtmlStr(pt.name)}">
                <title>${escapeHtmlStr(titleStr)}</title>
                <circle cx="${pt.cx.toFixed(1)}" cy="${pt.cy.toFixed(1)}" r="5.2" class="ee-svg-roster-dot" />
                <text x="${lb.tx.toFixed(1)}" y="${lb.ty.toFixed(1)}" text-anchor="${lb.anchor}" class="ee-svg-roster-name">${escapeHtmlStr(pt.surname)}</text>
            </g>
        `;
    });

    // 最前面レイヤー：EE本人ドット＆ラベル
    const eeMarkerSvg = `
        <g class="ee-svg-self-group">
            <title>${escapeHtmlStr(`${player['選手名']} (${player.pos} / ${L.eeHeight}cm | ${player.height_note_ja || ''})`)}</title>
            <circle cx="${L.eeCx.toFixed(1)}" cy="${L.eeCy.toFixed(1)}" r="9.5" class="ee-svg-self-halo" />
            <circle cx="${L.eeCx.toFixed(1)}" cy="${L.eeCy.toFixed(1)}" r="6.2" class="ee-svg-self-dot" />
            <text x="${L.selfLabel.tx.toFixed(1)}" y="${L.selfLabel.ty.toFixed(1)}" text-anchor="${L.selfLabel.anchor}" class="ee-svg-self-label">${escapeHtmlStr(L.eeMarkerLabel)}</text>
        </g>
    `;

    const rangeLabel = player.entry_group === 'university' ? '大学・代表表記幅' : '高校・代表表記幅';

    return `
        <div class="ee-height-plot-wrap">
            <div class="ee-chart-legend">
                <span class="ee-leg-item"><span class="ee-leg-dot is-self"></span><span>Wリーグ登録身長 (${L.eeHeight}cm)</span></span>
                ${L.rangeBar ? `<span class="ee-leg-item"><span class="ee-leg-range"></span><span>${rangeLabel} (${L.minRange}〜${L.maxRange}cm)</span></span>` : ''}
                <span class="ee-leg-item"><span class="ee-leg-dot is-roster"></span><span>加入先在籍選手 (${L.rosterNodes.length}名・平均${L.teamAvgH.toFixed(1)}cm)</span></span>
            </div>
            <div class="ee-height-svg-scroll">
                <svg viewBox="0 0 ${L.W} ${L.H}" class="ee-height-svg" role="img" aria-label="身長・ポジション帯分布プロット">
                    ${gridLinesSvg}
                    ${posRowsSvg}
                    ${avgLineSvg}
                    ${rangeBarBackSvg}
                    ${leaderLinesParts.join('')}
                    ${dotsSvgParts.join('')}
                    ${eeMarkerSvg}
                </svg>
            </div>
        </div>
    `;
}

function splitEeGameAxisLabel(rawLabel) {
    const s = String(rawLabel || '').trim();
    const m = s.match(/^(\d{1,2}\/\d{1,2})\s+(.+)$/);
    const datePart = m ? m[1] : '';
    let opp = m ? m[2].trim() : s;
    opp = opp.replace(/[（(]未確認[）)]/g, '').trim();
    opp = opp
        .replace(/^チャイニーズタイペイ$/, 'タイペイ')
        .replace(/^四日市メリノール(?:学院)?(※?)$/, 'メリノール$1')
        .replace(/^宇都宮文星女子$/, '宇都宮文星')
        .replace(/^大阪薫英女学院$/, '大阪薫英')
        .replace(/^京都精華学園$/, '京都精華')
        .replace(/^福井工大附福井$/, '福井工大福井')
        .replace(/^東海大付福岡$/, '東海大福岡')
        .replace(/^準々決勝\s+福井工大(?:附)?福井$/, '準々 福井工大')
        .replace(/^準々決勝\s+東海大(?:付)?福岡(※?)$/, '準々 東海大福$1')
        .replace(/^準々決勝\s+桜花学園$/, '準々 桜花学園')
        .replace(/^準々決勝\s+/, '準々 ')
        .replace(/^3回戦\s+八雲学園$/, '3回戦 八雲');
    return { datePart, oppPart: opp };
}

function buildEePtsBoxLogHtml(curTour) {
    const glog = curTour && curTour.game_log;
    if (!glog || !Array.isArray(glog.games) || glog.games.length === 0) return '';

    const games = glog.games;
    const numericPts = games.map(g => (g && g.pts !== null && g.pts !== undefined && Number.isFinite(Number(g.pts))) ? Number(g.pts) : null);
    const validPts = numericPts.filter(v => v !== null);
    const maxPts = validPts.length > 0 ? Math.max(...validPts) : 0;
    const yMax = Math.max(30, Math.ceil(maxPts / 5) * 5);

    // 初期選択：大会の最高得点試合（ハイライト試合）、すべて未確認なら先頭
    let defaultIdx = 0;
    let bestPts = -1;
    numericPts.forEach((v, idx) => {
        if (v !== null && v > bestPts) {
            bestPts = v;
            defaultIdx = idx;
        }
    });

    const W = 640;
    const H = 228;
    const padL = 38;
    const padR = 14;
    const padT = 24;
    const padB = 48;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const baseY = padT + plotH;

    const yTicks = [];
    for (let v = 0; v <= yMax; v += 10) {
        yTicks.push(v);
    }
    if (yTicks[yTicks.length - 1] !== yMax) {
        yTicks.push(yMax);
    }

    const yGridSvg = yTicks.map(v => {
        const y = (baseY - (v / yMax) * plotH).toFixed(1);
        const cls = v === 0 ? 'ee-pts-axis-line' : 'ee-pts-grid-line';
        return `
            <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" class="${cls}" />
            <text x="${padL - 7}" y="${(Number(y) + 3.5).toFixed(1)}" text-anchor="end" class="ee-pts-y-tick notranslate" translate="no">${v}</text>
        `;
    }).join('');

    const colW = plotW / games.length;
    const barW = Math.min(44, Math.max(22, colW * 0.46));

    const colsSvg = games.map((g, idx) => {
        const pts = numericPts[idx];
        const colX = padL + idx * colW;
        const cx = colX + colW / 2;
        const isSel = idx === defaultIdx;
        const { datePart, oppPart } = splitEeGameAxisLabel(g.label);
        const ptsDisp = pts !== null ? `得点: ${pts} PTS` : '得点: 未確認';
        const titleStr = `${g.label} | ${ptsDisp}${g.extra_ja ? ` | ${g.extra_ja}` : ''}`;

        let barVisualSvg = '';
        if (pts !== null) {
            const rawH = (pts / yMax) * plotH;
            const barH = pts === 0 ? 3 : Math.max(5, rawH);
            const barY = baseY - barH;
            barVisualSvg = `
                <rect x="${(cx - barW / 2).toFixed(1)}" y="${barY.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="${pts === 0 ? 1.5 : 5}" class="ee-pts-bar" />
                <text x="${cx.toFixed(1)}" y="${(barY - 6).toFixed(1)}" text-anchor="middle" class="ee-pts-val notranslate" translate="no">${pts}</text>
            `;
        } else {
            const phH = 38;
            const phY = baseY - phH;
            barVisualSvg = `
                <rect x="${(cx - barW / 2).toFixed(1)}" y="${phY.toFixed(1)}" width="${barW.toFixed(1)}" height="${phH}" rx="5" class="ee-pts-unverified-box" />
                <text x="${cx.toFixed(1)}" y="${(phY + phH / 2 + 3.5).toFixed(1)}" text-anchor="middle" class="ee-pts-unverified-label">未確認</text>
            `;
        }

        return `
            <g class="ee-pts-col${isSel ? ' is-selected' : ''}" tabindex="0" role="button" data-ee-gidx="${idx}" data-ee-label="${escapeHtmlStr(g.label)}" data-ee-pts="${pts !== null ? String(pts) : ''}" data-ee-extra="${escapeHtmlStr(g.extra_ja || '')}" aria-label="${escapeHtmlStr(titleStr)}">
                <title>${escapeHtmlStr(titleStr)}</title>
                <rect x="${(colX + 2).toFixed(1)}" y="${padT - 8}" width="${Math.max(12, colW - 4).toFixed(1)}" height="${plotH + padB + 4}" rx="6" class="ee-pts-col-bg" />
                ${barVisualSvg}
                ${datePart ? `<text x="${cx.toFixed(1)}" y="${(baseY + 16).toFixed(1)}" text-anchor="middle" class="ee-pts-x-date notranslate" translate="no">${escapeHtmlStr(datePart)}</text>` : ''}
                <text x="${cx.toFixed(1)}" y="${(baseY + (datePart ? 31 : 18)).toFixed(1)}" text-anchor="middle" class="ee-pts-x-opp">${escapeHtmlStr(oppPart)}</text>
            </g>
        `;
    }).join('');

    const initGame = games[defaultIdx] || games[0];
    const initPts = numericPts[defaultIdx];
    const initPtsText = initPts !== null ? `得点: ${initPts} PTS` : '得点: 未確認';
    const badgesHtml = Array.isArray(glog.badges_ja) && glog.badges_ja.length > 0
        ? `<div class="ee-ptslog-badges">${glog.badges_ja.map(b => `<span class="ee-ptslog-badge">${escapeHtmlStr(b)}</span>`).join('')}</div>`
        : '';

    return `
        <div class="ee-ptslog-box">
            <div class="ee-ptslog-head">
                <div class="ee-ptslog-title-wrap">
                    <span class="ee-subcard-kicker notranslate" translate="no">GAME-BY-GAME PTS LOG</span>
                    <h4 class="ee-subcard-title">インタラクティブ 試合別得点（PTS）ボックスログ</h4>
                </div>
                <span class="ee-ptslog-hint">バーをタップ／ホバーで各試合の詳細メモを表示</span>
            </div>
            ${glog.note_ja ? `<p class="ee-ptslog-note">${escapeHtmlStr(glog.note_ja)}</p>` : ''}
            <div class="ee-ptslog-svg-scroll">
                <svg viewBox="0 0 ${W} ${H}" class="ee-ptslog-svg" role="img" aria-label="試合別得点ボックスログ">
                    ${yGridSvg}
                    ${colsSvg}
                </svg>
            </div>
            <div class="ee-ptslog-detail" aria-live="polite">
                <span class="ee-ptslog-d-game">${escapeHtmlStr(initGame.label || '')}</span>
                <span class="ee-ptslog-d-pts${initPts === null ? ' is-null' : ''}">${escapeHtmlStr(initPtsText)}</span>
                <span class="ee-ptslog-d-extra">${escapeHtmlStr(initGame.extra_ja || '')}</span>
            </div>
            ${badgesHtml}
        </div>
    `;
}

function bindEePtsBoxLogEvents(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll('.ee-ptslog-box').forEach(box => {
        const cols = Array.from(box.querySelectorAll('.ee-pts-col'));
        const detailEl = box.querySelector('.ee-ptslog-detail');
        if (!cols.length || !detailEl) return;

        const selectCol = (col) => {
            cols.forEach(c => c.classList.toggle('is-selected', c === col));
            const label = col.getAttribute('data-ee-label') || '';
            const rawPts = col.getAttribute('data-ee-pts');
            const extra = col.getAttribute('data-ee-extra') || '';
            const hasPts = rawPts !== null && rawPts !== '';
            const ptsText = hasPts ? `得点: ${rawPts} PTS` : '得点: 未確認';

            detailEl.innerHTML = `
                <span class="ee-ptslog-d-game">${escapeHtmlStr(label)}</span>
                <span class="ee-ptslog-d-pts${hasPts ? '' : ' is-null'}">${escapeHtmlStr(ptsText)}</span>
                <span class="ee-ptslog-d-extra">${escapeHtmlStr(extra)}</span>
            `;
            if (window.W_LEAGUE_EN_I18N && document.body && document.body.classList.contains('lang-en') && typeof window.W_LEAGUE_EN_I18N.applyToSubtree === 'function') {
                window.W_LEAGUE_EN_I18N.applyToSubtree(detailEl);
            }
        };

        cols.forEach(col => {
            col.addEventListener('mouseenter', () => selectCol(col));
            col.addEventListener('click', () => selectCol(col));
            col.addEventListener('focus', () => selectCol(col));
            col.addEventListener('keydown', (ev) => {
                if (ev.key === 'Enter' || ev.key === ' ') {
                    ev.preventDefault();
                    selectCol(col);
                }
            });
        });
    });
}

function formatEeScoutingPointHtml(rawStr) {
    const str = String(rawStr || '');
    const highlightNums = (escapedText) => escapedText.replace(
        /(\+?\d+(?:\.\d+)?(?:%|pt|cm|得点(?:\d+(?:アシスト|AST|REB))?|REB|AST|アシスト|本)|(?:FG|2P|3P|FT)\s*\d+\/\d+|A\/TO比\d+(?:\.\d+)?|TOゼロ|\d{1,2}:\d{2})/g,
        '<strong class="ee-num-hl">$1</strong>'
    );
    const colonIdx = str.indexOf('：');
    if (colonIdx > 0 && colonIdx <= 22) {
        const lead = escapeHtmlStr(str.slice(0, colonIdx + 1));
        const body = highlightNums(escapeHtmlStr(str.slice(colonIdx + 1)));
        return `<span class="ee-scouting-lead">${lead}</span>${body}`;
    }
    return highlightNums(escapeHtmlStr(str));
}

function buildEeStyleSnapshotHtml(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return '';
    const titleJa = snapshot.title_ja || '';
    const noteJa = snapshot.note_ja || '';
    const legendArr = Array.isArray(snapshot.legend_ja) ? snapshot.legend_ja : [];
    const legendHtml = legendArr.length > 0
        ? `<div class="ee-snap-legend">${legendArr.map(lg => `<span class="ee-snap-legend-item is-${escapeHtmlStr(lg.group || 'dom')}"><span class="ee-snap-dot"></span><span class="ee-snap-legend-text">${escapeHtmlStr(lg.label_ja || '')}</span></span>`).join('')}</div>`
        : '';

    let bodyHtml = '';
    if (snapshot.type === 'vbars' && Array.isArray(snapshot.items) && snapshot.items.length > 0) {
        const maxVal = Number(snapshot.max_val) > 0 ? Number(snapshot.max_val) : Math.max(...snapshot.items.map(it => Number(it.val) || 0), 1);
        const barsHtml = snapshot.items.map(it => {
            const rawVal = Number(it.val);
            const safePct = Number.isFinite(rawVal) ? Math.max(0, Math.min(100, (rawVal / maxVal) * 100)).toFixed(1) : '0.0';
            const grp = it.group === 'intl' ? 'intl' : 'dom';
            const valText = it.val_text != null ? String(it.val_text) : (Number.isFinite(rawVal) ? String(rawVal) : '');
            return `
                <div class="ee-snap-vcol is-${grp}">
                    <span class="ee-snap-vval">${escapeHtmlStr(valText)}</span>
                    <div class="ee-snap-vtrack">
                        <div class="ee-snap-vfill is-${grp}" style="height: ${safePct}%"></div>
                    </div>
                    <span class="ee-snap-vlabel">${escapeHtmlStr(it.label_ja || '')}</span>
                    ${it.sub_ja ? `<span class="ee-snap-vsub">${escapeHtmlStr(it.sub_ja)}</span>` : ''}
                </div>
            `;
        }).join('');
        bodyHtml = `<div class="ee-snap-vbars">${barsHtml}</div>`;
    } else if (snapshot.type === 'pair_hbars' && Array.isArray(snapshot.rows) && snapshot.rows.length > 0) {
        const rowsHtml = snapshot.rows.map(row => {
            const aVal = row.a;
            const bVal = row.b;
            const aNum = aVal !== null && aVal !== undefined ? Number(aVal) : NaN;
            const bNum = bVal !== null && bVal !== undefined ? Number(bVal) : NaN;
            const aPct = Number.isFinite(aNum) ? Math.max(0, Math.min(100, aNum)).toFixed(1) : null;
            const bPct = Number.isFinite(bNum) ? Math.max(0, Math.min(100, bNum)).toFixed(1) : null;
            const aBar = aPct !== null
                ? `<div class="ee-snap-htrack"><div class="ee-snap-hfill is-ih" style="width: ${aPct}%"></div></div><span class="ee-snap-hval">${escapeHtmlStr(row.a_text || `${aNum}%`)}</span>`
                : `<span class="ee-snap-hmissing">${escapeHtmlStr(row.a_text || '未確認')}</span>`;
            const bBar = bPct !== null
                ? `<div class="ee-snap-htrack"><div class="ee-snap-hfill is-tl" style="width: ${bPct}%"></div></div><span class="ee-snap-hval">${escapeHtmlStr(row.b_text || `${bNum}%`)}</span>`
                : `<span class="ee-snap-hmissing">${escapeHtmlStr(row.b_text || '未確認')}</span>`;
            return `
                <div class="ee-snap-hrow">
                    <div class="ee-snap-hlabel">${escapeHtmlStr(row.label_ja || '')}</div>
                    <div class="ee-snap-hbars">
                        <div class="ee-snap-hline is-ih">${aBar}</div>
                        <div class="ee-snap-hline is-tl">${bBar}</div>
                    </div>
                </div>
            `;
        }).join('');
        bodyHtml = `<div class="ee-snap-pair-hbars">${rowsHtml}</div>`;
    } else {
        return '';
    }

    return `
        <div class="ee-style-snapshot">
            <div class="ee-snap-head">
                ${titleJa ? `<div class="ee-snap-title">${escapeHtmlStr(titleJa)}</div>` : ''}
                ${legendHtml}
            </div>
            ${bodyHtml}
            ${noteJa ? `<div class="ee-snap-note">${escapeHtmlStr(noteJa)}</div>` : ''}
        </div>
    `;
}

function buildEeScoutingCardHtml(opts) {
    const { labelJa, headlineJa, pointsJa, snapshot, sourceJa, fallbackTextJa, isFullWidth } = opts;
    const hasStructured = headlineJa || (Array.isArray(pointsJa) && pointsJa.length > 0);
    const fullCls = isFullWidth ? ' is-full-width' : '';
    const sourceHtml = sourceJa
        ? `<div class="ee-scouting-source">${escapeHtmlStr(sourceJa)}</div>`
        : '';
    if (!hasStructured) {
        return `
            <div class="ee-scouting-card${fullCls}">
                <div class="ee-scouting-label">${escapeHtmlStr(labelJa)}</div>
                <p class="ee-scouting-text">${escapeHtmlStr(fallbackTextJa || '')}</p>
                ${sourceHtml}
            </div>
        `;
    }

    const listHtml = Array.isArray(pointsJa) && pointsJa.length > 0
        ? `<ul class="ee-scouting-list">${pointsJa.map(pt => `<li class="ee-scouting-item ee-i18n-rich">${formatEeScoutingPointHtml(pt)}</li>`).join('')}</ul>`
        : '';
    const snapshotHtml = buildEeStyleSnapshotHtml(snapshot);

    return `
        <div class="ee-scouting-card${fullCls}">
            <div class="ee-scouting-label">${escapeHtmlStr(labelJa)}</div>
            ${headlineJa ? `<h3 class="ee-scouting-headline">${escapeHtmlStr(headlineJa)}</h3>` : ''}
            ${listHtml}
            ${snapshotHtml}
            ${sourceHtml}
        </div>
    `;
}

function buildEeCommentsCardHtml(comments) {
    if (!Array.isArray(comments) || comments.length === 0) return '';
    const hasCoach = comments.some(c => c && c.speaker_role === 'coach');
    const titleJa = hasCoach ? '本人・監督コメント集' : '本人コメント集';
    const itemsHtml = comments.map(c => {
        if (!c) return '';
        const role = c.speaker_role === 'coach' ? 'coach' : 'player';
        const speakerJa = c.speaker_ja || '';
        const contextJa = c.context_ja || '';
        const quoteJa = c.quote_ja || '';
        const sourceJa = c.source_ja || '';
        const safeUrl = c.source_url ? String(c.source_url).trim() : '';
        const isValidUrl = /^https?:\/\//i.test(safeUrl);
        const sourceInnerHtml = sourceJa
            ? `<div class="ee-comment-source"><span class="ee-comment-source-label">出典：</span>${isValidUrl ? `<a class="ee-comment-source-link" href="${escapeHtmlStr(safeUrl)}" target="_blank" rel="noopener">${escapeHtmlStr(sourceJa)}</a>` : `<span class="ee-comment-source-text">${escapeHtmlStr(sourceJa)}</span>`}</div>`
            : '';
        return `
            <div class="ee-comment-item is-${role}">
                <div class="ee-comment-head">
                    ${speakerJa ? `<span class="ee-comment-speaker is-${role}">${escapeHtmlStr(speakerJa)}</span>` : ''}
                    ${contextJa ? `<span class="ee-comment-context">${escapeHtmlStr(contextJa)}</span>` : ''}
                </div>
                ${quoteJa ? `<blockquote class="ee-comment-quote">${escapeHtmlStr(quoteJa)}</blockquote>` : ''}
                ${sourceInnerHtml}
            </div>
        `;
    }).join('');

    return `
        <div class="ee-scouting-card is-comments">
            <div class="ee-scouting-label">${escapeHtmlStr(titleJa)}</div>
            <div class="ee-comments-list">${itemsHtml}</div>
        </div>
    `;
}

function buildEeTournamentPanelHtml(player, activeTourId) {
    const tours = player.tournaments || {};
    const tourKeys = Object.keys(tours);
    if (tourKeys.length === 0) return '';
    const curId = tours[activeTourId] ? activeTourId : (tours[player.default_tournament_id] ? player.default_tournament_id : tourKeys[0]);
    const cur = tours[curId];
    const gamesCount = Number(cur.games_count || cur.summary?.games || 0);

    const tabsHtml = tourKeys.map(tid => {
        const tObj = tours[tid];
        const isAct = tid === curId;
        const isPrimary = tid === player.default_tournament_id;
        return `
            <button type="button" class="ee-tour-tab${isAct ? ' is-active' : ''}" role="tab" aria-selected="${isAct ? 'true' : 'false'}" data-ee-tour="${escapeHtmlStr(tid)}">
                <span>${escapeHtmlStr(tObj.label_ja || tid)}</span>
                ${isPrimary ? `<span class="ee-tour-primary-dot" title="比較基準大会">主軸</span>` : ''}
            </button>
        `;
    }).join('');

    let bodyHtml = '';
    if (cur.totals) {
        const t = cur.totals;
        const fmtPct = (m, a) => (Number.isFinite(Number(m)) && Number.isFinite(Number(a)) && Number(a) > 0)
            ? `${((Number(m) / Number(a)) * 100).toFixed(1)}%`
            : '-';
        const fmtMadeAtt = (m, a) => (m !== null && m !== undefined && a !== null && a !== undefined)
            ? `${m}/${a}`
            : '';
        const calcPerGame = (totVal, avgVal) => {
            if (avgVal !== null && avgVal !== undefined) return Number(avgVal).toFixed(1);
            if (totVal !== null && totVal !== undefined && gamesCount > 0) return (Number(totVal) / gamesCount).toFixed(1);
            return '-';
        };

        const trAvg = calcPerGame(t.trb, t.trb_avg);
        const trSub = (t.orb !== null && t.orb !== undefined && t.drb !== null && t.drb !== undefined)
            ? `計${t.trb}本 (OR ${t.orb} / DR ${t.drb})`
            : (t.trb !== null && t.trb !== undefined ? `計${t.trb}本` : '1試合平均');
        const astAvg = calcPerGame(t.ast, t.ast_avg);
        const astSub = (t.ast !== null && t.ast !== undefined && t.tov !== null && t.tov !== undefined && Number(t.tov) > 0)
            ? `計${t.ast} / TO ${t.tov} (A/TO ${(Number(t.ast) / Number(t.tov)).toFixed(2)})`
            : (t.ast !== null && t.ast !== undefined ? `計${t.ast}本` : '1試合平均');
        const stlAvg = calcPerGame(t.stl, t.stl_avg);
        const blkAvg = calcPerGame(t.blk, t.blk_avg);
        const stlBlkDisp = (stlAvg === '-' && blkAvg === '-') ? '-' : `${stlAvg} / ${blkAvg}`;
        const stlBlkSub = (t.stl !== null && t.stl !== undefined && t.blk !== null && t.blk !== undefined)
            ? `計 STL ${t.stl} / BLK ${t.blk}`
            : '1試合平均 (STL / BLK)';

        bodyHtml += `
            <div class="ee-kpi-grid">
                <div class="ee-kpi-card">
                    <div class="ee-kpi-label">出場試合 / 平均MIN</div>
                    <div class="ee-kpi-val">${gamesCount}<span class="ee-kpi-unit">試合</span> <span class="ee-kpi-sep">/</span> <span class="notranslate" translate="no">${escapeHtmlStr(t.min_avg || '-')}</span></div>
                    <div class="ee-kpi-sub">${t.min ? `合計 ${escapeHtmlStr(t.min)}` : '大会平均出場時間'}</div>
                </div>
                <div class="ee-kpi-card is-accent">
                    <div class="ee-kpi-label">平均得点 (PPG)</div>
                    <div class="ee-kpi-val">${Number(t.pts_avg || 0).toFixed(1)}<span class="ee-kpi-unit">点</span></div>
                    <div class="ee-kpi-sub">大会通算 ${t.pts}得点</div>
                </div>
                <div class="ee-kpi-card">
                    <div class="ee-kpi-label">2P成功率</div>
                    <div class="ee-kpi-val notranslate" translate="no">${fmtPct(t.p2m, t.p2a)}</div>
                    <div class="ee-kpi-sub notranslate" translate="no">2P ${fmtMadeAtt(t.p2m, t.p2a)}</div>
                </div>
                <div class="ee-kpi-card">
                    <div class="ee-kpi-label">3P成功率</div>
                    <div class="ee-kpi-val notranslate" translate="no">${fmtPct(t.p3m, t.p3a)}</div>
                    <div class="ee-kpi-sub notranslate" translate="no">3P ${fmtMadeAtt(t.p3m, t.p3a)}</div>
                </div>
                <div class="ee-kpi-card">
                    <div class="ee-kpi-label">FG% / FT%</div>
                    <div class="ee-kpi-val notranslate" translate="no">${fmtPct(t.fgm, t.fga)} <span class="ee-kpi-sep">/</span> ${fmtPct(t.ftm, t.fta)}</div>
                    <div class="ee-kpi-sub notranslate" translate="no">FG ${fmtMadeAtt(t.fgm, t.fga)} · FT ${fmtMadeAtt(t.ftm, t.fta)}</div>
                </div>
                <div class="ee-kpi-card">
                    <div class="ee-kpi-label">リバウンド (RPG)</div>
                    <div class="ee-kpi-val notranslate" translate="no">${trAvg}</div>
                    <div class="ee-kpi-sub">${escapeHtmlStr(trSub)}</div>
                </div>
                <div class="ee-kpi-card">
                    <div class="ee-kpi-label">アシスト (APG)</div>
                    <div class="ee-kpi-val notranslate" translate="no">${astAvg}</div>
                    <div class="ee-kpi-sub">${escapeHtmlStr(astSub)}</div>
                </div>
                <div class="ee-kpi-card">
                    <div class="ee-kpi-label">STL / BLK (平均)</div>
                    <div class="ee-kpi-val notranslate" translate="no">${stlBlkDisp}</div>
                    <div class="ee-kpi-sub">${escapeHtmlStr(stlBlkSub)}</div>
                </div>
            </div>
            ${t.note_ja ? `<p class="ee-inline-note">${escapeHtmlStr(t.note_ja)}</p>` : ''}
        `;
    } else if (cur.summary) {
        const s = cur.summary;
        const summaryChips = [];
        if (s.games != null) summaryChips.push({ label: '出場試合', val: `${s.games}試合` });
        if (s.min_avg != null) summaryChips.push({ label: '大会平均出場時間', val: `${s.min_avg}` });
        if (s.pts_avg != null) summaryChips.push({ label: '平均得点', val: `${Number(s.pts_avg).toFixed(1)}点` });
        else summaryChips.push({ label: '平均得点', val: '未確認' });
        if (s.pts != null) summaryChips.push({ label: '大会総得点', val: `${s.pts}点` });
        if (s.fg_pct != null) summaryChips.push({ label: 'FG成功率', val: `${Number(s.fg_pct).toFixed(1)}%` });
        if (s.p3_pct != null) {
            const p3Sub = (s.p3m != null && s.p3a != null) ? ` (${s.p3m}/${s.p3a})` : '';
            summaryChips.push({ label: '3P成功率', val: `${Number(s.p3_pct).toFixed(1)}%${p3Sub}` });
        }
        if (s.ft_pct != null) summaryChips.push({ label: 'FT成功率', val: `${Number(s.ft_pct).toFixed(1)}%` });
        if (s.trb_avg != null) summaryChips.push({ label: 'リバウンド (RPG)', val: `${Number(s.trb_avg).toFixed(1)}` });
        if (s.ast_avg != null) summaryChips.push({ label: '平均アシスト', val: `${Number(s.ast_avg).toFixed(1)}` });
        if (s.stl_avg != null) summaryChips.push({ label: '平均スティール', val: `${Number(s.stl_avg).toFixed(1)}` });

        bodyHtml += `
            <div class="ee-summary-box">
                <div class="ee-summary-chips">
                    ${summaryChips.map(c => `
                        <div class="ee-summary-chip">
                            <span class="ee-sc-label">${escapeHtmlStr(c.label)}</span>
                            <span class="ee-sc-val">${escapeHtmlStr(c.val)}</span>
                        </div>
                    `).join('')}
                </div>
                ${s.note_ja ? `<p class="ee-summary-note">${escapeHtmlStr(s.note_ja)}</p>` : ''}
            </div>
        `;
    }

    // 試合別得点（PTS）ボックスログ（試合日ごとのTableの直上に配置）
    bodyHtml += buildEePtsBoxLogHtml(cur);

    if (Array.isArray(cur.games) && cur.games.length > 0) {
        const rowsHtml = cur.games.map(g => {
            const isWin = g.result === 'W';
            return `
                <tr>
                    <td class="notranslate" translate="no">${escapeHtmlStr(g.date)}</td>
                    <td style="text-align:left;font-weight:700;">${escapeHtmlStr(g.opponent)}</td>
                    <td class="notranslate" translate="no"><span class="wl-badge ${isWin ? 'wl-w' : 'wl-l'}">${escapeHtmlStr(g.result)} ${escapeHtmlStr(g.score)}</span></td>
                    <td class="notranslate" translate="no">${escapeHtmlStr(g.min)}</td>
                    <td class="notranslate" translate="no" style="font-weight:800;color:#246A8A;">${g.pts}</td>
                    <td class="notranslate" translate="no">${g.p2m}/${g.p2a}</td>
                    <td class="notranslate" translate="no">${g.p3m}/${g.p3a}</td>
                    <td class="notranslate" translate="no">${g.ftm}/${g.fta}</td>
                    <td class="notranslate" translate="no">${g.orb}</td>
                    <td class="notranslate" translate="no">${g.drb}</td>
                    <td class="notranslate" translate="no" style="font-weight:700;">${g.trb}</td>
                    <td class="notranslate" translate="no">${g.ast}</td>
                    <td class="notranslate" translate="no">${g.stl}</td>
                    <td class="notranslate" translate="no">${g.blk}</td>
                    <td class="notranslate" translate="no">${g.tov}</td>
                </tr>
            `;
        }).join('');

        const tot = cur.totals;
        const totalRowHtml = tot ? `
            <tr class="ee-gamelog-total-row">
                <td colspan="3" style="text-align:left;font-weight:800;">大会合計 (${cur.games.length}試合)</td>
                <td class="notranslate" translate="no">${escapeHtmlStr(tot.min || '-')}</td>
                <td class="notranslate" translate="no" style="font-weight:800;color:#1B5570;">${tot.pts}</td>
                <td class="notranslate" translate="no">${tot.p2m}/${tot.p2a}</td>
                <td class="notranslate" translate="no">${tot.p3m}/${tot.p3a}</td>
                <td class="notranslate" translate="no">${tot.ftm}/${tot.fta}</td>
                <td class="notranslate" translate="no">${tot.orb}</td>
                <td class="notranslate" translate="no">${tot.drb}</td>
                <td class="notranslate" translate="no" style="font-weight:800;">${tot.trb}</td>
                <td class="notranslate" translate="no">${tot.ast}</td>
                <td class="notranslate" translate="no">${tot.stl}</td>
                <td class="notranslate" translate="no">${tot.blk}</td>
                <td class="notranslate" translate="no">${tot.tov}</td>
            </tr>
        ` : '';

        bodyHtml += `
            <div class="ee-gamelog-wrap">
                <div class="stats-table-container">
                    <table class="ee-gamelog-table">
                        <thead>
                            <tr>
                                <th>試合日</th>
                                <th>対戦校</th>
                                <th>結果</th>
                                <th>MIN</th>
                                <th>PTS</th>
                                <th>2P</th>
                                <th>3P</th>
                                <th>FT</th>
                                <th>OR</th>
                                <th>DR</th>
                                <th>TR</th>
                                <th>AST</th>
                                <th>STL</th>
                                <th>BLK</th>
                                <th>TO</th>
                            </tr>
                        </thead>
                        <tbody>${rowsHtml}${totalRowHtml}</tbody>
                    </table>
                </div>
                ${cur.opponent_note_ja ? `<p class="ee-inline-note">${escapeHtmlStr(cur.opponent_note_ja)}</p>` : ''}
            </div>
        `;
    }

    const p3EvoHtml = Array.isArray(player.p3_evolution) && player.p3_evolution.length > 0 ? `
        <div class="ee-p3-evo-box">
            <div class="ee-subcard-head">
                <span class="ee-subcard-kicker notranslate" translate="no">3PT EVOLUTION 2026</span>
                <h4 class="ee-subcard-title">2026シーズン 3P成功率の急伸推移（夏→冬）</h4>
            </div>
            <div class="ee-p3-evo-grid">
                ${player.p3_evolution.map((st, idx) => `
                    <div class="ee-p3-step">
                        <div class="ee-p3-step-top">
                            <span class="ee-p3-step-label notranslate" translate="no">${escapeHtmlStr(st.label)}</span>
                            <span class="ee-p3-step-pct notranslate" translate="no">${Number(st.pct).toFixed(1)}%</span>
                        </div>
                        <div class="ee-p3-bar-track">
                            <div class="ee-p3-bar-fill" style="width:${Math.min(100, (Number(st.pct) / 55) * 100).toFixed(1)}%;"></div>
                        </div>
                        <div class="ee-p3-step-sub notranslate" translate="no">${st.made}/${st.att}${idx < player.p3_evolution.length - 1 ? ' →' : ''}</div>
                    </div>
                `).join('')}
            </div>
        </div>
    ` : '';

    const intlArchiveHtml = Array.isArray(player.intl_archive) && player.intl_archive.length > 0 ? `
        <div class="ee-intl-archive-box">
            <div class="ee-subcard-head">
                <span class="ee-subcard-kicker notranslate" translate="no">FIBA YOUTH ARCHIVE</span>
                <h4 class="ee-subcard-title">U17 / U16 国際大会 補足アーカイブ</h4>
            </div>
            <div class="ee-intl-grid">
                ${player.intl_archive.map(item => `
                    <div class="ee-intl-item">
                        <div class="ee-intl-title">${escapeHtmlStr(item.title_ja)}</div>
                        <div class="ee-intl-stats">${escapeHtmlStr(item.stats_ja)}</div>
                    </div>
                `).join('')}
            </div>
        </div>
    ` : '';

    return `
        <div class="ee-tour-tabs" role="tablist" aria-label="大会スタッツ切替">${tabsHtml}</div>
        <div class="ee-tour-meta-bar">
            <span class="ee-tour-meta-title">${escapeHtmlStr(cur.label_ja || '')}</span>
            <span class="ee-tour-meta-sub">${escapeHtmlStr(cur.meta_ja || '')}</span>
        </div>
        ${bodyHtml}
        ${p3EvoHtml}
        ${intlArchiveHtml}
    `;
}

function buildEeGraphicalComparisonHtml(player) {
    const divKey = player.division === 'future' ? 'future' : 'premier';
    const teamRoster = (APP_STATE.bundle?.[divKey]?.players || []).filter(p => p['チーム名'] === player.team_name);
    const posGroupSpec = getEePositionGroupSpec(player.pos);
    const posPeers = teamRoster.filter(p => posGroupSpec.positions.includes(p['ポジション']));
    const peerAgg = aggregateWLeagueGroupStats(posPeers.length > 0 ? posPeers : teamRoster);
    const teamAgg = aggregateWLeagueGroupStats(teamRoster);

    const baseTour = player.default_tournament_id
        ? ((player.tournaments || {})[player.default_tournament_id] || null)
        : null;
    const hasTotals = Boolean(baseTour && baseTour.totals && typeof baseTour.totals === 'object');

    if (!hasTotals) {
        return `
        <section class="card-section ee-comp-section">
            <div class="section-header">
                <div>
                    <span class="french-kicker notranslate" translate="no">Roster Context &amp; Style Comparison</span>
                    <h2 class="section-title">${escapeHtmlStr(normalizeTeamDisplayText(player.team_name))} 在籍選手とのグラフィカル比較</h2>
                    <p class="section-desc">2026-27 在籍ロスター（${teamRoster.length}名）のサイズ分布とポジション帯の比較です。</p>
                </div>
            </div>

            <div class="ee-comp-block">
                <h3 class="ee-comp-subtitle">① 身長＆ポジション帯プロット（加入先ロスター分布）</h3>
                ${buildEeHeightDotPlotSvgHtml(player, teamRoster)}
            </div>
        </section>
    `;
    }

    const t = baseTour.totals || {};
    const gCnt = Math.max(1, Number(baseTour.games_count || player.sample_games || 1));
    const selfShares = computeEeScoringShares(t.p2m, t.p3m, t.ftm);

    const selfP3Rate = Number(t.fga) > 0 ? (Number(t.p3a) / Number(t.fga)) * 100 : 0;
    const selfP3Pct = Number(t.p3a) > 0 ? (Number(t.p3m) / Number(t.p3a)) * 100 : 0;
    const selfP2Pct = Number(t.p2a) > 0 ? (Number(t.p2m) / Number(t.p2a)) * 100 : 0;
    const selfFtPct = Number(t.fta) > 0 ? (Number(t.ftm) / Number(t.fta)) * 100 : 0;
    const selfAstTo = Number(t.tov) > 0 ? (Number(t.ast) / Number(t.tov)) : 0;
    const selfTrAvg = Number(t.trb || 0) / gCnt;
    const selfOrbAvg = Number(t.orb || 0) / gCnt;

    const isLimited = player.stats_tier === 'limited';
    const baseTourShort = baseTour.short_label_ja || baseTour.label_ja || '';
    const selfRowLabel = `${player['選手名']} (${baseTourShort}${isLimited ? '・参考' : ''})`;
    const teamNick = getTeamNickname(player.team_name);

    const shareRows = [
        { label: selfRowLabel, isSelf: true, shares: selfShares },
        { label: `${teamNick} ${posGroupSpec.labelJa}`, isSelf: false, shares: peerAgg.shares },
        { label: `${teamNick} チーム平均`, isSelf: false, shares: teamAgg.shares }
    ];

    const shareBarsHtml = shareRows.map(r => {
        const s = r.shares;
        return `
            <div class="ee-stack-row${r.isSelf ? ' is-self' : ''}">
                <div class="ee-stack-head">
                    <span class="ee-stack-label">${escapeHtmlStr(r.label)}</span>
                    <span class="ee-stack-vals notranslate" translate="no">2P ${s.p2Share.toFixed(1)}% · 3P ${s.p3Share.toFixed(1)}% · FT ${s.ftShare.toFixed(1)}%</span>
                </div>
                <div class="ee-stack-track" role="img" aria-label="2P ${s.p2Share.toFixed(1)}%, 3P ${s.p3Share.toFixed(1)}%, FT ${s.ftShare.toFixed(1)}%">
                    <div class="ee-stack-seg is-2p" style="width:${s.p2Share.toFixed(1)}%;" title="2P得点シェア: ${s.p2Share.toFixed(1)}% (${s.pts2}/${s.denom}点)">${s.p2Share >= 12 ? `<span class="notranslate" translate="no">${s.p2Share.toFixed(0)}%</span>` : ''}</div>
                    <div class="ee-stack-seg is-3p" style="width:${s.p3Share.toFixed(1)}%;" title="3P得点シェア: ${s.p3Share.toFixed(1)}% (${s.pts3}/${s.denom}点)">${s.p3Share >= 12 ? `<span class="notranslate" translate="no">${s.p3Share.toFixed(0)}%</span>` : ''}</div>
                    <div class="ee-stack-seg is-ft" style="width:${s.ftShare.toFixed(1)}%;" title="FT得点シェア: ${s.ftShare.toFixed(1)}% (${s.pts1}/${s.denom}点)">${s.ftShare >= 12 ? `<span class="notranslate" translate="no">${s.ftShare.toFixed(0)}%</span>` : ''}</div>
                </div>
            </div>
        `;
    }).join('');

    const styleMetrics = [
        { label: '3P試投比率 (3PA/FGA)', self: selfP3Rate, peer: peerAgg.p3Rate, team: teamAgg.p3Rate, max: 100, fmt: v => `${v.toFixed(1)}%` },
        { label: player.id === 'katsube_riko' ? '3P成功率 (3P%) [注目]' : '3P成功率 (3P%)', self: selfP3Pct, peer: peerAgg.p3Pct, team: teamAgg.p3Pct, max: 65, fmt: v => `${v.toFixed(1)}%`, highlight: player.id === 'katsube_riko' },
        { label: 'FT成功率 (FT%)', self: selfFtPct, peer: peerAgg.ftPct, team: teamAgg.ftPct, max: 100, fmt: v => `${v.toFixed(1)}%` }
    ];

    if (player.id === 'takeuchi_miya') {
        styleMetrics.push({
            label: 'AST / TO 比',
            self: selfAstTo,
            peer: peerAgg.astTo,
            team: teamAgg.astTo,
            max: Math.max(4.0, selfAstTo, peerAgg.astTo, teamAgg.astTo) * 1.12,
            fmt: v => v.toFixed(2),
            highlight: true
        });
    } else if (player.id === 'katsube_riko') {
        styleMetrics.push({
            label: '平均リバウンド (TR平均)',
            self: selfTrAvg,
            peer: peerAgg.trAvg,
            team: teamAgg.trAvg,
            max: Math.max(8.0, selfTrAvg, peerAgg.trAvg, teamAgg.trAvg) * 1.15,
            fmt: v => `${v.toFixed(1)}`,
            highlight: true
        });
    } else if (player.id === 'himeji_rio') {
        styleMetrics.push(
            {
                label: '2P成功率 (2P%・参考)',
                self: selfP2Pct,
                peer: peerAgg.p2Pct,
                team: teamAgg.p2Pct,
                max: 75,
                fmt: v => `${v.toFixed(1)}%`,
                highlight: true
            },
            {
                label: '平均オフェンスREB (ORB平均・参考)',
                self: selfOrbAvg,
                peer: peerAgg.orbAvg,
                team: teamAgg.orbAvg,
                max: Math.max(3.5, selfOrbAvg, peerAgg.orbAvg, teamAgg.orbAvg) * 1.15,
                fmt: v => `${v.toFixed(1)}`,
                highlight: true
            }
        );
    }

    const styleCardsHtml = styleMetrics.map(m => {
        const pct = (v) => Math.max(2, Math.min(100, (Number(v || 0) / Math.max(1, m.max)) * 100)).toFixed(1);
        return `
            <div class="ee-metric-card${m.highlight ? ' is-highlight' : ''}">
                <div class="ee-metric-title">${escapeHtmlStr(m.label)}</div>
                <div class="ee-metric-bars">
                    <div class="ee-mbar-row is-self">
                        <span class="ee-mbar-name">${escapeHtmlStr(player['選手名'])}</span>
                        <div class="ee-mbar-track"><div class="ee-mbar-fill is-self" style="width:${pct(m.self)}%;"></div></div>
                        <span class="ee-mbar-val notranslate" translate="no">${m.fmt(m.self)}</span>
                    </div>
                    <div class="ee-mbar-row">
                        <span class="ee-mbar-name">${escapeHtmlStr(posGroupSpec.labelJa.replace('同ポジション帯平均 ', '同ポジ帯 '))}</span>
                        <div class="ee-mbar-track"><div class="ee-mbar-fill is-peer" style="width:${pct(m.peer)}%;"></div></div>
                        <span class="ee-mbar-val notranslate" translate="no">${m.fmt(m.peer)}</span>
                    </div>
                    <div class="ee-mbar-row">
                        <span class="ee-mbar-name">チーム平均</span>
                        <div class="ee-mbar-track"><div class="ee-mbar-fill is-team" style="width:${pct(m.team)}%;"></div></div>
                        <span class="ee-mbar-val notranslate" translate="no">${m.fmt(m.team)}</span>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    return `
        <section class="card-section ee-comp-section">
            <div class="section-header">
                <div>
                    <span class="french-kicker notranslate" translate="no">Roster Context &amp; Style Comparison</span>
                    <h2 class="section-title">${escapeHtmlStr(normalizeTeamDisplayText(player.team_name))} 在籍選手とのグラフィカル比較</h2>
                    <p class="section-desc">2026-27 在籍ロスター（${teamRoster.length}名）のサイズ分布およびポジション帯・チーム平均との得点構造・傾向比較です。</p>
                </div>
            </div>

            <div class="ee-comp-block">
                <h3 class="ee-comp-subtitle">① 身長＆ポジション帯プロット（加入先ロスター分布）</h3>
                ${buildEeHeightDotPlotSvgHtml(player, teamRoster)}
            </div>

            <div class="ee-comp-two-col">
                <div class="ee-comp-block">
                    <h3 class="ee-comp-subtitle">② 得点構成比（2P / 3P / FT シェア）</h3>
                    <div class="ee-chart-legend">
                        <span class="ee-leg-item"><span class="ee-leg-swatch is-2p"></span><span class="notranslate" translate="no">2P</span></span>
                        <span class="ee-leg-item"><span class="ee-leg-swatch is-3p"></span><span class="notranslate" translate="no">3P</span></span>
                        <span class="ee-leg-item"><span class="ee-leg-swatch is-ft"></span><span class="notranslate" translate="no">FT</span></span>
                    </div>
                    <div class="ee-stack-list">${shareBarsHtml}</div>
                </div>

                <div class="ee-comp-block">
                    <h3 class="ee-comp-subtitle">③ プレースタイル傾向バー</h3>
                    <div class="ee-metric-grid">${styleCardsHtml}</div>
                </div>
            </div>

            <div class="ee-env-disclaimer">
                ※高校・世代別国際大会とWリーグ公式戦では競技レベル・ルール・出場時間・サンプル試合数が異なるため、加入前のプレースタイル傾向を掴むための参考比較としてご覧ください。
            </div>
        </section>
    `;
}

function renderEarlyEntryPlayerDetail(player) {
    const profileCard = document.getElementById('player-profile-card');
    const eeHost = document.getElementById('ee-special-detail-host');
    if (!profileCard || !eeHost) return;

    const safeNum = getSafePlayerNum(player);
    const numPrefix = safeNum ? `#${safeNum}` : '';
    const teamDisp = normalizeTeamDisplayText(player.team_name);
    const bday = player.birth_date || '-';
    const ageStr = calcAgeFromBirthday(bday);
    const cohortYr = getPlayerCohortYear(player);
    const cohortLabel = cohortYr ? ` / ${cohortYr}年度学年` : '';
    const bloodDisp = player.blood_type ? `${player.blood_type}型` : '未公表';
    const courtDisp = player.court_name ? player.court_name : '未発表';
    const isLimited = player.stats_tier === 'limited';
    const isUniv = player.entry_group === 'university';
    const accent = getEarlyEntryTeamAccent(player.team_name);
    if (player.entry_group === 'university' || player.entry_group === 'high_school') {
        _eeActiveGroup = player.entry_group;
    }

    const awardsHtml = Array.isArray(player.awards_ja) && player.awards_ja.length > 0
        ? `<div class="ee-awards-row">${player.awards_ja.map(a => `<span class="ee-award-chip">${escapeHtmlStr(a)}</span>`).join('')}</div>`
        : '';

    const hasComments = Array.isArray(player.comments) && player.comments.length > 0;
    const scoutingHtml = `
        <div class="ee-scouting-grid">
            ${buildEeScoutingCardHtml({
                labelJa: 'プレースタイル・強み',
                headlineJa: player.style_headline_ja,
                pointsJa: player.style_points_ja,
                snapshot: player.style_snapshot,
                sourceJa: player.scouting_source_ja,
                fallbackTextJa: player.style_summary_ja,
                isFullWidth: !hasComments
            })}
            ${hasComments ? buildEeCommentsCardHtml(player.comments) : ''}
        </div>
    `;

    profileCard.style.setProperty('--ee-team-accent', accent);
    profileCard.innerHTML = `
        <div class="ee-hero-banner">
            <div class="ee-hero-banner-left">
                <span class="ee-kicker-badge is-teal notranslate" translate="no">EARLY ENTRY 2026-27</span>
            </div>
            ${isLimited ? `<span class="ee-limited-pill is-header">参考データ（公式ボックス確認：${player.sample_games}試合）</span>` : `<span class="ee-hero-season-tag notranslate" translate="no">${isUniv ? 'UNIVERSITY → W LEAGUE' : 'HIGH SCHOOL → W LEAGUE'}</span>`}
        </div>

        <div class="profile-top ee-profile-top">
            <div class="profile-identity">
                <div class="profile-avatar-wrap">
                    ${getPlayerPhotoHtml(player, 'profile-photo')}
                </div>
                <div class="profile-info-col">
                    <div class="profile-head-info">
                        <div class="profile-name-row">
                            <div class="profile-name-primary">
                                ${numPrefix ? `<span class="ee-profile-num notranslate" translate="no">${escapeHtmlStr(numPrefix)}</span>` : ''}
                                <h2 class="profile-name">${escapeHtmlStr(player['選手名'])}</h2>
                                ${getEarlyEntryPillHtml(player, false)}
                                ${player.pos ? `<span class="profile-pos-badge notranslate" translate="no">${escapeHtmlStr(player.pos)}</span>` : ''}
                                ${player['英語名'] ? `<span class="profile-name-en notranslate" translate="no">${escapeHtmlStr(player['英語名'])}</span>` : ''}
                            </div>
                            <div class="profile-name-actions">
                                <button type="button" class="btn-copy-player-url" data-copy-player="${escapeHtmlStr(player['選手名'])}" title="この選手のプロフィールURLをコピー">
                                    <svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                                    <span>URLをコピー</span>
                                </button>
                            </div>
                        </div>
                        <div class="profile-team ee-profile-team-row">
                            ${getTeamLogoHtml(player, 'team-logo-profile')}
                            <span class="tp-team-trigger" data-tp-team="${escapeHtmlStr(player.team_name)}" data-tp-div="${escapeHtmlStr(player.division || 'premier')}" title="${escapeHtmlStr(teamDisp)} のチーム紹介を見る">${escapeHtmlStr(teamDisp)}</span>
                            <span class="ee-join-note">${escapeHtmlStr(player.join_note_ja || '')}</span>
                        </div>
                        ${awardsHtml}
                    </div>

                    <div class="ee-bio-and-diff-grid">
                        <div class="profile-bio-grid ee-bio-grid">
                            <div class="profile-bio-item">
                                <span class="profile-bio-label">背番号 / ポジション</span>
                                <span class="notranslate" translate="no">${escapeHtmlStr(numPrefix || '未定')} / ${escapeHtmlStr(player.pos || '-')}</span>
                            </div>
                            <div class="profile-bio-item">
                                <span class="profile-bio-label">身長</span>
                                <span class="notranslate" translate="no">${player.height_cm ? `${player.height_cm}cm` : '-'}</span>
                            </div>
                            <div class="profile-bio-item">
                                <span class="profile-bio-label">コートネーム</span>
                                <span>${escapeHtmlStr(courtDisp)}</span>
                            </div>
                            <div class="profile-bio-item">
                                <span class="profile-bio-label">血液型</span>
                                <span>${escapeHtmlStr(bloodDisp)}</span>
                            </div>
                            <div class="profile-bio-item">
                                <span class="profile-bio-label">生年月日</span>
                                <span>${escapeHtmlStr(bday)}${escapeHtmlStr(ageStr)}${escapeHtmlStr(cohortLabel)}</span>
                            </div>
                            <div class="profile-bio-item">
                                <span class="profile-bio-label">出身地</span>
                                <span>${escapeHtmlStr(player.from_pref || '-')}</span>
                            </div>
                            <div class="profile-bio-item" style="flex-basis:100%;">
                                <span class="profile-bio-label">経歴</span>
                                <span>${escapeHtmlStr(player['プレイ歴'])}</span>
                            </div>
                        </div>

                        <div class="ee-reg-diff-box">
                            <div class="ee-reg-diff-title">${isUniv ? '登録情報の推移・表記差分（大学 / 年代別代表 / Wリーグ）' : '登録情報の推移・表記差分（高校 / 年代別代表 / Wリーグ）'}</div>
                            <dl class="ee-reg-diff-list">
                                <div class="ee-reg-diff-row">
                                    <dt>身長表記</dt>
                                    <dd>${escapeHtmlStr(player.height_note_ja || '-')}</dd>
                                </div>
                                <div class="ee-reg-diff-row">
                                    <dt>ポジション変遷</dt>
                                    <dd>${escapeHtmlStr(player.pos_history_ja || '-')}</dd>
                                </div>
                                ${player.birth_date_note_ja ? `
                                <div class="ee-reg-diff-row is-subtle">
                                    <dt>生年月日注記</dt>
                                    <dd>${escapeHtmlStr(player.birth_date_note_ja)}</dd>
                                </div>` : ''}
                            </dl>
                        </div>
                    </div>

                    ${scoutingHtml}
                </div>
            </div>
        </div>
    `;

    const copyBtn = profileCard.querySelector('.btn-copy-player-url');
    if (copyBtn) {
        copyBtn.addEventListener('click', () => {
            const pName = copyBtn.dataset.copyPlayer || player['選手名'];
            const url = buildPlayerShareUrl(pName);
            const labelEl = copyBtn.querySelector('span');
            copyTextToClipboard(url).then(() => {
                copyBtn.classList.add('is-copied');
                if (labelEl) labelEl.textContent = 'コピーしました';
                if (typeof window.trackGaEvent === 'function') {
                    window.trackGaEvent('player_url_copy', { player_name: pName });
                }
                setTimeout(() => {
                    copyBtn.classList.remove('is-copied');
                    if (labelEl) labelEl.textContent = 'URLをコピー';
                }, 2000);
            }).catch(() => {
                window.prompt('こちらのURLをコピーしてください:', url);
            });
        });
    }

    const hasTournaments = Boolean(
        player.tournaments &&
        typeof player.tournaments === 'object' &&
        Object.keys(player.tournaments).length > 0
    );
    const activeTourId = _eeActiveTournamentByPlayer.get(player.id) || player.default_tournament_id;
    const limitedBannerHtml = isLimited && player.stats_disclaimer_ja ? `
        <div class="ee-limited-disclaimer-box">
            <span class="ee-limited-pill">参考データ</span>
            <p>${escapeHtmlStr(player.stats_disclaimer_ja)}</p>
        </div>
    ` : '';

    const statsArchiveSectionHtml = hasTournaments ? `
        <section class="card-section ee-stats-section">
            <div class="section-header">
                <div>
                    <span class="french-kicker notranslate" translate="no">High School &amp; Youth National Team Stats</span>
                    <h2 class="section-title">高校・世代別国際大会 スタッツアーカイブ</h2>
                    <p class="section-desc">公式ボックススコア・公式集計が確認された実データのみを大会別に掲載しています（大会間の合算・推測値は含みません）。</p>
                </div>
            </div>
            ${limitedBannerHtml}
            <div id="ee-tournament-panel-host">${buildEeTournamentPanelHtml(player, activeTourId)}</div>
        </section>
    ` : '';

    eeHost.hidden = false;
    eeHost.innerHTML = `
        ${statsArchiveSectionHtml}
        ${buildEeGraphicalComparisonHtml(player)}
    `;

    const bindTourTabs = () => {
        const panelHost = document.getElementById('ee-tournament-panel-host');
        if (!panelHost) return;
        bindEePtsBoxLogEvents(panelHost);
        panelHost.querySelectorAll('[data-ee-tour]').forEach(btn => {
            btn.addEventListener('click', () => {
                const nextId = btn.getAttribute('data-ee-tour');
                if (!nextId) return;
                _eeActiveTournamentByPlayer.set(player.id, nextId);
                panelHost.innerHTML = buildEeTournamentPanelHtml(player, nextId);
                bindTourTabs();
                scheduleTableScrollHintsUpdate();
                if (window.W_LEAGUE_EN_I18N && document.body && document.body.classList.contains('lang-en') && typeof window.W_LEAGUE_EN_I18N.applyToSubtree === 'function') {
                    window.W_LEAGUE_EN_I18N.applyToSubtree(panelHost);
                }
            });
        });
    };
    bindTourTabs();

    eeHost.querySelectorAll('[data-ee-svg-jump]').forEach(node => {
        node.addEventListener('click', () => {
            const pName = node.getAttribute('data-ee-svg-jump');
            if (pName) jumpToPlayerAcrossDivisions(pName);
        });
    });

    renderEarlyEntryQuickBanners();
    scheduleTableScrollHintsUpdate();

    if (window.W_LEAGUE_EN_I18N && document.body && document.body.classList.contains('lang-en') && typeof window.W_LEAGUE_EN_I18N.applyToSubtree === 'function') {
        window.W_LEAGUE_EN_I18N.applyToSubtree(profileCard);
        window.W_LEAGUE_EN_I18N.applyToSubtree(eeHost);
    }
}

if (typeof window !== 'undefined') {
    window.isEarlyEntryPlayer = isEarlyEntryPlayer;
    window.getSafePlayerNum = getSafePlayerNum;
    window.getEarlyEntryPillHtml = getEarlyEntryPillHtml;
    window.filterActiveEarlyEntryPlayers = filterActiveEarlyEntryPlayers;
    window.computeEeScoringShares = computeEeScoringShares;
    window.computeEeHeightPlotLayout = computeEeHeightPlotLayout;
    window.buildEeHeightDotPlotSvgHtml = buildEeHeightDotPlotSvgHtml;
    window.buildEePtsBoxLogHtml = buildEePtsBoxLogHtml;
    window.buildEeTournamentPanelHtml = buildEeTournamentPanelHtml;
    window.findEarlyEntryPlayer = findEarlyEntryPlayer;
    window.renderEarlyEntryQuickBanners = renderEarlyEntryQuickBanners;
}


