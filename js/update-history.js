/**
 * W+ サイトの更新履歴モーダル (update-history.js)
 * - サイト初期アクセス時は一切データを読み込まない（完全遅延読込）
 * - モーダルを開いた瞬間に page_1.json（最新5件）のみ読み込み
 * - 「次の5件を表示」押下時に page_2.json, page_3.json ... を5件ずつ追加読込
 */
(function () {
    'use strict';

    const HISTORY_DIR = 'data/update_history';
    const HISTORY_VER = '202612170955';
    const PER_PAGE = 5;

    // file:// 直開き時でも5件ずつのページング動作を確認できるフォールバック
    const FALLBACK_PAGES = {
        1: {
            schema_version: 1,
            page: 1,
            per_page: 5,
            total_entries: 10,
            total_pages: 2,
            has_next: true,
            generated_at: '2026-12-16T08:29:30+09:00',
            latest_game_date: '2026/12/13',
            latest_game_dow: '日',
            summary_totals: { new_games: 28, revised_games: 7 },
            entries: [
                {
                    id: '20261216-0829',
                    updated_at: '2026-12-16T08:29:30+09:00',
                    updated_at_label: '2026/12/16(水) 08:29 JST',
                    trigger_label: '翌朝チェック・公式訂正確認 (07:12)',
                    summary: '公式記録の訂正を5試合に反映し、配信・チケットリンクを同期しました。',
                    counts: { new_games: 0, revised_games: 5, links_updated: true },
                    artifacts: ['試合スコア・PBP', '順位・個人成績', '配信・チケットリンク'],
                    games: [
                        { action: 'revised', division: 'future', division_label: 'フューチャー', date: '2026/12/13', dow: '日', home: '広島', away: '新潟', home_score: 73, away_score: 60, venue: 'エフピコアリーナふくやま', revision_note: 'リバウンド・ブロック記録の公式訂正を反映（4選手）' },
                        { action: 'revised', division: 'premier', division_label: 'プレミア', date: '2026/12/13', dow: '日', home: 'デンソー', away: 'トヨタ自動車', home_score: 61, away_score: 91, venue: 'ダイハツ九州アリーナ', revision_note: 'アシスト・リバウンド集計の公式訂正を反映（2選手）' },
                        { action: 'revised', division: 'future', division_label: 'フューチャー', date: '2026/12/12', dow: '土', home: '広島', away: '新潟', home_score: 87, away_score: 76, venue: 'エフピコアリーナふくやま', revision_note: '2P試投数・リバウンドの公式訂正を反映（4選手）' },
                        { action: 'revised', division: 'premier', division_label: 'プレミア', date: '2026/12/12', dow: '土', home: 'デンソー', away: 'トヨタ自動車', home_score: 58, away_score: 65, venue: 'ダイハツ九州アリーナ', revision_note: 'スティール・ターンオーバー記録の公式訂正を反映（3選手）' },
                        { action: 'revised', division: 'future', division_label: 'フューチャー', date: '2026/12/12', dow: '土', home: '三菱電機', away: '東京羽田', home_score: 69, away_score: 63, venue: 'IGアリーナ', revision_note: 'リバウンド集計の公式訂正を反映（2選手）' }
                    ],
                    link_note: '今後の開催カードにおけるバスケットLIVE配信URL・チケット購入リンクを最新化'
                },
                {
                    id: '20261213-2002',
                    updated_at: '2026-12-13T20:02:15+09:00',
                    updated_at_label: '2026/12/13(日) 20:02 JST',
                    trigger_label: '試合日 定期自動取得 (30分間隔)',
                    summary: '12/13(日)開催の6試合（プレミア3・フューチャー3）を新規取り込みしました。',
                    counts: { new_games: 6, revised_games: 0, links_updated: true },
                    artifacts: ['試合スコア・PBP', '順位・個人成績', '試合詳細サマリー'],
                    games: [
                        { action: 'new', division: 'premier', division_label: 'プレミア', date: '2026/12/13', dow: '日', home: 'アイシン', away: 'ENEOS', home_score: 78, away_score: 88, venue: '東山総合体育館' },
                        { action: 'new', division: 'premier', division_label: 'プレミア', date: '2026/12/13', dow: '日', home: '富士通', away: 'シャンソン', home_score: 82, away_score: 72, venue: 'ほねごりスカイアリーナ' },
                        { action: 'new', division: 'premier', division_label: 'プレミア', date: '2026/12/13', dow: '日', home: 'デンソー', away: 'トヨタ自動車', home_score: 61, away_score: 91, venue: 'ダイハツ九州アリーナ' },
                        { action: 'new', division: 'future', division_label: 'フューチャー', date: '2026/12/13', dow: '日', home: '広島', away: '新潟', home_score: 73, away_score: 60, venue: 'エフピコアリーナふくやま' },
                        { action: 'new', division: 'future', division_label: 'フューチャー', date: '2026/12/13', dow: '日', home: '山梨QB', away: 'SMBC', home_score: 89, away_score: 97, venue: '東京エレクトロン 韮崎アリーナ' },
                        { action: 'new', division: 'future', division_label: 'フューチャー', date: '2026/12/13', dow: '日', home: '三菱電機', away: '東京羽田', home_score: 49, away_score: 47, venue: 'IGアリーナ' }
                    ]
                },
                {
                    id: '20261212-2142',
                    updated_at: '2026-12-12T21:42:18+09:00',
                    updated_at_label: '2026/12/12(土) 21:42 JST',
                    trigger_label: 'ナイター回収 定期実行 (21:42)',
                    summary: '12/12(土)の夕方・ナイター終了分2試合を新規取り込みしました。',
                    counts: { new_games: 2, revised_games: 0, links_updated: false },
                    artifacts: ['試合スコア・PBP', '順位・個人成績', '試合詳細サマリー'],
                    games: [
                        { action: 'new', division: 'premier', division_label: 'プレミア', date: '2026/12/12', dow: '土', home: '日立ハイテク', away: 'トヨタ紡織', home_score: 58, away_score: 67, venue: 'ほねごりスカイアリーナ' },
                        { action: 'new', division: 'future', division_label: 'フューチャー', date: '2026/12/12', dow: '土', home: '三菱電機', away: '東京羽田', home_score: 69, away_score: 63, venue: 'IGアリーナ' }
                    ]
                },
                {
                    id: '20261212-1812',
                    updated_at: '2026-12-12T18:12:44+09:00',
                    updated_at_label: '2026/12/12(土) 18:12 JST',
                    trigger_label: '試合日 定期自動取得 (30分間隔)',
                    summary: '12/12(土)のデーゲーム5試合（プレミア3・フューチャー2）を新規取り込みしました。',
                    counts: { new_games: 5, revised_games: 0, links_updated: false },
                    artifacts: ['試合スコア・PBP', '順位・個人成績', '試合詳細サマリー'],
                    games: [
                        { action: 'new', division: 'premier', division_label: 'プレミア', date: '2026/12/12', dow: '土', home: 'デンソー', away: 'トヨタ自動車', home_score: 58, away_score: 65, venue: 'ダイハツ九州アリーナ' },
                        { action: 'new', division: 'premier', division_label: 'プレミア', date: '2026/12/12', dow: '土', home: 'アイシン', away: 'ENEOS', home_score: 69, away_score: 83, venue: '東山総合体育館' },
                        { action: 'new', division: 'premier', division_label: 'プレミア', date: '2026/12/12', dow: '土', home: '富士通', away: 'シャンソン', home_score: 74, away_score: 62, venue: 'ほねごりスカイアリーナ' },
                        { action: 'new', division: 'future', division_label: 'フューチャー', date: '2026/12/12', dow: '土', home: '広島', away: '新潟', home_score: 87, away_score: 76, venue: 'エフピコアリーナふくやま' },
                        { action: 'new', division: 'future', division_label: 'フューチャー', date: '2026/12/12', dow: '土', home: '山梨QB', away: 'SMBC', home_score: 92, away_score: 96, venue: '東京エレクトロン 韮崎アリーナ' }
                    ]
                },
                {
                    id: '20261211-2142',
                    updated_at: '2026-12-11T21:42:09+09:00',
                    updated_at_label: '2026/12/11(金) 21:42 JST',
                    trigger_label: 'ナイター回収 定期実行 (21:42)',
                    summary: '12/11(金)開催のナイトゲーム1試合を新規取り込みしました。',
                    counts: { new_games: 1, revised_games: 0, links_updated: false },
                    artifacts: ['試合スコア・PBP', '順位・個人成績', '試合詳細サマリー'],
                    games: [
                        { action: 'new', division: 'premier', division_label: 'プレミア', date: '2026/12/11', dow: '金', home: '日立ハイテク', away: 'トヨタ紡織', home_score: 63, away_score: 80, venue: 'ほねごりスカイアリーナ' }
                    ]
                }
            ]
        },
        2: {
            schema_version: 1,
            page: 2,
            per_page: 5,
            total_entries: 10,
            total_pages: 2,
            has_next: false,
            generated_at: '2026-12-16T08:29:30+09:00',
            entries: [
                {
                    id: '20261209-0718',
                    updated_at: '2026-12-09T07:18:12+09:00',
                    updated_at_label: '2026/12/09(水) 07:18 JST',
                    trigger_label: '水曜チェック・30日公式訂正確認 (07:12)',
                    summary: '12/6(日)開催2試合の公式記録訂正を反映し、配信・チケットリンクを同期しました。',
                    counts: { new_games: 0, revised_games: 2, links_updated: true },
                    artifacts: ['試合スコア・PBP', '順位・個人成績', '配信・チケットリンク'],
                    games: [
                        { action: 'revised', division: 'premier', division_label: 'プレミア', date: '2026/12/06', dow: '日', home: 'トヨタ自動車', away: '富士通', home_score: 78, away_score: 73, venue: '名古屋金城ふ頭アリーナ', revision_note: 'アシスト・リバウンド記録の公式訂正を反映（2選手）' },
                        { action: 'revised', division: 'future', division_label: 'フューチャー', date: '2026/12/06', dow: '日', home: 'アランマーレ秋田', away: 'SMBC', home_score: 92, away_score: 62, venue: '由利本荘総合防災公園 ナイスアリーナ', revision_note: 'ターンオーバー集計の公式訂正を反映（1選手）' }
                    ],
                    link_note: '12月中旬開催カードのチケット・バスケットLIVE配信URLを最新化'
                },
                {
                    id: '20261206-1942',
                    updated_at: '2026-12-06T19:42:11+09:00',
                    updated_at_label: '2026/12/06(日) 19:42 JST',
                    trigger_label: '試合日 定期自動取得 (30分間隔)',
                    summary: '12/6(日)の後半3試合（プレミア2・フューチャー1）を新規取り込みしました。',
                    counts: { new_games: 3, revised_games: 0, links_updated: false },
                    artifacts: ['試合スコア・PBP', '順位・個人成績', '試合詳細サマリー'],
                    games: [
                        { action: 'new', division: 'premier', division_label: 'プレミア', date: '2026/12/06', dow: '日', home: 'ENEOS', away: 'トヨタ紡織', home_score: 85, away_score: 89, venue: 'よつ葉アリーナ十勝' },
                        { action: 'new', division: 'premier', division_label: 'プレミア', date: '2026/12/06', dow: '日', home: 'シャンソン', away: 'アイシン', home_score: 86, away_score: 73, venue: '照葉積水ハウスアリーナ' },
                        { action: 'new', division: 'future', division_label: 'フューチャー', date: '2026/12/06', dow: '日', home: 'アランマーレ秋田', away: 'SMBC', home_score: 92, away_score: 62, venue: '由利本荘総合防災公園 ナイスアリーナ' }
                    ]
                },
                {
                    id: '20261206-1642',
                    updated_at: '2026-12-06T16:42:29+09:00',
                    updated_at_label: '2026/12/06(日) 16:42 JST',
                    trigger_label: '試合日 定期自動取得 (30分間隔)',
                    summary: '12/6(日)のデーゲーム4試合（プレミア2・フューチャー2）を新規取り込みしました。',
                    counts: { new_games: 4, revised_games: 0, links_updated: false },
                    artifacts: ['試合スコア・PBP', '順位・個人成績', '試合詳細サマリー'],
                    games: [
                        { action: 'new', division: 'premier', division_label: 'プレミア', date: '2026/12/06', dow: '日', home: 'トヨタ自動車', away: '富士通', home_score: 78, away_score: 73, venue: '名古屋金城ふ頭アリーナ' },
                        { action: 'new', division: 'premier', division_label: 'プレミア', date: '2026/12/06', dow: '日', home: 'デンソー', away: '日立ハイテク', home_score: 65, away_score: 76, venue: '名古屋金城ふ頭アリーナ' },
                        { action: 'new', division: 'future', division_label: 'フューチャー', date: '2026/12/06', dow: '日', home: '新潟', away: '東京羽田', home_score: 53, away_score: 93, venue: '阿賀野市水原総合体育館' },
                        { action: 'new', division: 'future', division_label: 'フューチャー', date: '2026/12/06', dow: '日', home: '山梨QB', away: '三菱電機', home_score: 52, away_score: 88, venue: '小瀬スポーツ公園体育館' }
                    ]
                },
                {
                    id: '20261205-2142',
                    updated_at: '2026-12-05T21:42:05+09:00',
                    updated_at_label: '2026/12/05(土) 21:42 JST',
                    trigger_label: 'ナイター回収 定期実行 (21:42)',
                    summary: '12/5(土)の後半3試合（プレミア2・フューチャー1）を新規取り込みしました。',
                    counts: { new_games: 3, revised_games: 0, links_updated: false },
                    artifacts: ['試合スコア・PBP', '順位・個人成績', '試合詳細サマリー'],
                    games: [
                        { action: 'new', division: 'premier', division_label: 'プレミア', date: '2026/12/05', dow: '土', home: 'ENEOS', away: 'トヨタ紡織', home_score: 62, away_score: 72, venue: 'よつ葉アリーナ十勝' },
                        { action: 'new', division: 'premier', division_label: 'プレミア', date: '2026/12/05', dow: '土', home: 'シャンソン', away: 'アイシン', home_score: 64, away_score: 67, venue: '北九州市立総合体育館' },
                        { action: 'new', division: 'future', division_label: 'フューチャー', date: '2026/12/05', dow: '土', home: '新潟', away: '東京羽田', home_score: 61, away_score: 76, venue: '阿賀野市水原総合体育館' }
                    ]
                },
                {
                    id: '20261205-1712',
                    updated_at: '2026-12-05T17:12:36+09:00',
                    updated_at_label: '2026/12/05(土) 17:12 JST',
                    trigger_label: '試合日 定期自動取得 (30分間隔)',
                    summary: '12/5(土)のデーゲーム4試合（プレミア2・フューチャー2）を新規取り込みしました。',
                    counts: { new_games: 4, revised_games: 0, links_updated: false },
                    artifacts: ['試合スコア・PBP', '順位・個人成績', '試合詳細サマリー'],
                    games: [
                        { action: 'new', division: 'premier', division_label: 'プレミア', date: '2026/12/05', dow: '土', home: 'トヨタ自動車', away: '富士通', home_score: 60, away_score: 72, venue: '名古屋金城ふ頭アリーナ' },
                        { action: 'new', division: 'premier', division_label: 'プレミア', date: '2026/12/05', dow: '土', home: 'デンソー', away: '日立ハイテク', home_score: 50, away_score: 65, venue: '名古屋金城ふ頭アリーナ' },
                        { action: 'new', division: 'future', division_label: 'フューチャー', date: '2026/12/05', dow: '土', home: '山梨QB', away: '三菱電機', home_score: 62, away_score: 80, venue: '小瀬スポーツ公園体育館' },
                        { action: 'new', division: 'future', division_label: 'フューチャー', date: '2026/12/05', dow: '土', home: 'アランマーレ秋田', away: 'SMBC', home_score: 95, away_score: 71, venue: '由利本荘総合防災公園 ナイスアリーナ' }
                    ]
                }
            ]
        }
    };

    const state = {
        entries: [],
        loadedPage: 0,
        totalEntries: 0,
        totalPages: 0,
        hasNext: false,
        loading: false,
        latestGameDate: '',
        latestGameDow: '',
        summaryTotals: null,
        typeFilter: 'all', // all | new | revised | links
        divFilter: 'all'   // all | premier | future
    };

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatShortDate(ymd, dow) {
        if (!ymd) return '';
        const parts = ymd.split('/');
        const md = parts.length === 3 ? (parseInt(parts[1], 10) + '/' + parseInt(parts[2], 10)) : ymd;
        return dow ? (md + '(' + dow + ')') : md;
    }

    function getHistoryCacheKey() {
        try {
            const raw = (window.W_LEAGUE_DATA && window.W_LEAGUE_DATA.updated_at) || '';
            const digits = String(raw).replace(/\D/g, '');
            if (digits.length >= 12) return digits.slice(0, 12);
        } catch (_) { }
        return HISTORY_VER;
    }

    async function fetchPageData(pageNum) {
        const url = HISTORY_DIR + '/page_' + pageNum + '.json?v=' + getHistoryCacheKey() + '&t=' + Date.now();
        try {
            if (window.location.protocol !== 'file:') {
                const res = await fetch(url, { cache: 'no-store' });
                if (res.ok) {
                    const json = await res.json();
                    if (json && Array.isArray(json.entries)) {
                        return json;
                    }
                }
            }
        } catch (_) {
            // file:// 環境やオフライン時はフォールバックを使用
        }
        return FALLBACK_PAGES[pageNum] || null;
    }

    async function loadNextPage() {
        if (state.loading) return;
        if (state.loadedPage > 0 && !state.hasNext) return;

        const nextPage = state.loadedPage + 1;
        state.loading = true;
        renderPagination();

        if (state.loadedPage === 0) {
            const timelineEl = document.getElementById('uh-timeline');
            if (timelineEl) {
                timelineEl.innerHTML = '<div class="uh-loading">更新履歴を読み込み中...</div>';
            }
        }

        const pageData = await fetchPageData(nextPage);
        state.loading = false;

        if (!pageData || !Array.isArray(pageData.entries)) {
            state.hasNext = false;
            if (state.loadedPage === 0) {
                const timelineEl = document.getElementById('uh-timeline');
                if (timelineEl) {
                    timelineEl.innerHTML = '<div class="uh-empty">更新履歴を読み込めませんでした。</div>';
                }
            }
            renderPagination();
            return;
        }

        // 重複IDを防ぎつつ5件を追記
        const existingIds = new Set(state.entries.map(function (e) { return e.id; }));
        pageData.entries.forEach(function (entry) {
            if (entry && !existingIds.has(entry.id)) {
                state.entries.push(entry);
            }
        });

        state.loadedPage = nextPage;
        if (typeof pageData.total_entries === 'number') {
            state.totalEntries = pageData.total_entries;
        } else {
            state.totalEntries = Math.max(state.totalEntries, state.entries.length);
        }
        if (typeof pageData.total_pages === 'number') {
            state.totalPages = pageData.total_pages;
        }
        state.hasNext = Boolean(pageData.has_next);

        if (pageData.latest_game_date) {
            state.latestGameDate = pageData.latest_game_date;
            state.latestGameDow = pageData.latest_game_dow || '';
        }
        if (pageData.summary_totals) {
            state.summaryTotals = pageData.summary_totals;
        }

        renderSummary();
        renderTimeline();
        renderPagination();
    }

    function renderSummary() {
        const container = document.getElementById('uh-summary-grid');
        if (!container) return;

        const latest = state.entries[0] || null;
        let totalNew = 0;
        let totalRevised = 0;

        if (state.summaryTotals) {
            totalNew = Number(state.summaryTotals.new_games || 0);
            totalRevised = Number(state.summaryTotals.revised_games || 0);
        } else {
            state.entries.forEach(function (e) {
                totalNew += (e.counts && e.counts.new_games) ? e.counts.new_games : 0;
                totalRevised += (e.counts && e.counts.revised_games) ? e.counts.revised_games : 0;
            });
        }

        const latestTime = latest ? latest.updated_at_label.replace(' JST', '') : '-';
        const latestSubHtml = latest ? '' : '<span class="uh-kpi-sub">更新記録なし</span>';
        const coveredGameText = state.latestGameDate
            ? (formatShortDate(state.latestGameDate, state.latestGameDow) + ' 迄')
            : '-';
        const totalCountLabel = state.totalEntries > 0 ? state.totalEntries : state.entries.length;

        container.innerHTML =
            '<div class="uh-kpi-card">' +
                '<span class="uh-kpi-label">Latest Sync</span>' +
                '<span class="uh-kpi-value">' + escapeHtml(latestTime) + '</span>' +
                latestSubHtml +
            '</div>' +
            '<div class="uh-kpi-card uh-kpi-card--accent">' +
                '<span class="uh-kpi-label">Covered Games</span>' +
                '<span class="uh-kpi-value">' + escapeHtml(coveredGameText) + '</span>' +
                '<span class="uh-kpi-sub">プレミア・フューチャー収録済み最新試合日</span>' +
            '</div>' +
            '<div class="uh-kpi-card uh-kpi-card--gold">' +
                '<span class="uh-kpi-label">Recent Updates</span>' +
                '<span class="uh-kpi-value">新規 +' + totalNew + ' / 訂正 ' + totalRevised + '</span>' +
                '<span class="uh-kpi-sub">記録済み ' + totalCountLabel + ' 回の合計試合数</span>' +
            '</div>';
    }

    function renderTimeline() {
        const container = document.getElementById('uh-timeline');
        if (!container) return;

        const filteredHtml = [];

        state.entries.forEach(function (entry) {
            const counts = entry.counts || {};
            const allGames = Array.isArray(entry.games) ? entry.games : [];

            // 種別フィルタ
            if (state.typeFilter === 'new' && !(counts.new_games > 0)) return;
            if (state.typeFilter === 'revised' && !(counts.revised_games > 0)) return;
            if (state.typeFilter === 'links' && !counts.links_updated) return;

            // 試合行のディビジョン・種別絞り込み
            const visibleGames = allGames.filter(function (g) {
                if (state.divFilter !== 'all' && g.division !== state.divFilter) return false;
                if (state.typeFilter === 'new' && g.action !== 'new') return false;
                if (state.typeFilter === 'revised' && g.action !== 'revised') return false;
                return true;
            });

            if (state.divFilter !== 'all' && visibleGames.length === 0) return;

            const isRevisionOnly = !(counts.new_games > 0) && (counts.revised_games > 0);
            const badges = [];
            if (counts.new_games > 0) {
                badges.push('<span class="uh-badge uh-badge--new">新規試合 +' + counts.new_games + '</span>');
            }
            if (counts.revised_games > 0) {
                badges.push('<span class="uh-badge uh-badge--revised">公式訂正 ' + counts.revised_games + '試合</span>');
            }
            if (counts.links_updated) {
                badges.push('<span class="uh-badge uh-badge--links">リンク同期</span>');
            }

            const gamesHtml = visibleGames.map(function (g) {
                const divClass = g.division === 'future' ? 'uh-div-tag--future' : 'uh-div-tag--premier';
                const homeWin = Number(g.home_score) > Number(g.away_score);
                const awayWin = Number(g.away_score) > Number(g.home_score);
                const actionClass = g.action === 'revised' ? 'uh-action-tag--revised' : 'uh-action-tag--new';
                const actionLabel = g.action === 'revised' ? '公式訂正' : '新規取得';

                let subHtml = '';
                if (g.venue || g.revision_note) {
                    subHtml = '<div class="uh-game-sub">' +
                        (g.venue ? '<span>会場: ' + escapeHtml(g.venue) + '</span>' : '<span></span>') +
                        (g.revision_note ? '<span class="uh-revision-note">' + escapeHtml(g.revision_note) + '</span>' : '') +
                    '</div>';
                }

                return (
                    '<li class="uh-game-row">' +
                        '<div class="uh-game-main">' +
                            '<span class="uh-div-tag ' + divClass + '">' + escapeHtml(g.division_label || '') + '</span>' +
                            '<span class="uh-game-date">' + escapeHtml(formatShortDate(g.date, g.dow)) + '</span>' +
                            '<div class="uh-game-matchup">' +
                                '<span class="uh-team-name ' + (homeWin ? 'is-winner' : (awayWin ? 'is-loser' : '')) + '">' + escapeHtml(g.home) + '</span>' +
                                '<span class="uh-score-box">' + escapeHtml(g.home_score) + ' - ' + escapeHtml(g.away_score) + '</span>' +
                                '<span class="uh-team-name ' + (awayWin ? 'is-winner' : (homeWin ? 'is-loser' : '')) + '">' + escapeHtml(g.away) + '</span>' +
                            '</div>' +
                            '<span class="uh-action-tag ' + actionClass + '">' + actionLabel + '</span>' +
                        '</div>' +
                        subHtml +
                    '</li>'
                );
            }).join('');

            const linkNoteHtml = entry.link_note
                ? '<div class="uh-link-note">' + escapeHtml(entry.link_note) + '</div>'
                : '';

            const artifacts = Array.isArray(entry.artifacts) ? entry.artifacts : [];
            const footHtml = artifacts.length
                ? '<div class="uh-entry-foot">' +
                    '<span class="uh-foot-label">反映データ:</span>' +
                    artifacts.map(function (a) {
                        return '<span class="uh-artifact-chip">' + escapeHtml(a) + '</span>';
                    }).join('') +
                  '</div>'
                : '';

            filteredHtml.push(
                '<article class="uh-entry-card' + (isRevisionOnly ? ' is-revision-only' : '') + '">' +
                    '<div class="uh-entry-head">' +
                        '<div class="uh-entry-meta">' +
                            '<time class="uh-entry-time" datetime="' + escapeHtml(entry.updated_at || '') + '">' + escapeHtml(entry.updated_at_label || '') + '</time>' +
                        '</div>' +
                        '<div class="uh-entry-badges">' + badges.join('') + '</div>' +
                    '</div>' +
                    '<p class="uh-entry-summary">' + escapeHtml(entry.summary || '') + '</p>' +
                    (gamesHtml ? '<ul class="uh-game-list">' + gamesHtml + '</ul>' : '') +
                    linkNoteHtml +
                    footHtml +
                '</article>'
            );
        });

        if (filteredHtml.length === 0) {
            container.innerHTML = '<div class="uh-empty">現在読み込み済みの履歴に該当する項目はありません。</div>';
            return;
        }

        container.innerHTML = filteredHtml.join('');
    }

    function renderPagination() {
        const wrap = document.getElementById('uh-pagination');
        if (!wrap) return;

        if (state.loadedPage === 0 && state.loading) {
            wrap.innerHTML = '';
            return;
        }

        const loadedCount = state.entries.length;
        const totalCount = state.totalEntries > 0 ? state.totalEntries : loadedCount;
        const remaining = Math.max(0, totalCount - loadedCount);

        if (state.hasNext) {
            const nextBatch = remaining > 0 ? Math.min(PER_PAGE, remaining) : PER_PAGE;
            const btnLabel = state.loading
                ? '読み込み中...'
                : '次の' + nextBatch + '件を表示';
            const statusText = totalCount > 0
                ? ('全' + totalCount + '件中 ' + loadedCount + '件を表示中')
                : (loadedCount + '件を表示中');

            wrap.innerHTML =
                '<div class="uh-pagination-status">' + escapeHtml(statusText) + '</div>' +
                '<button type="button" id="uh-load-more-btn" class="uh-load-more-btn"' + (state.loading ? ' disabled' : '') + '>' +
                    escapeHtml(btnLabel) +
                '</button>';

            const btn = document.getElementById('uh-load-more-btn');
            if (btn && !state.loading) {
                btn.addEventListener('click', loadNextPage);
            }
        } else if (loadedCount > 0) {
            wrap.innerHTML =
                '<div class="uh-pagination-end">すべての更新履歴（全' + totalCount + '件）を表示しました</div>';
        } else {
            wrap.innerHTML = '';
        }
    }

    function openModal() {
        const modal = document.getElementById('update-history-modal');
        if (!modal) return;
        modal.classList.add('open');
        modal.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';

        // 初回オープン時のみ page_1.json（最新5件）を遅延読込
        if (state.loadedPage === 0) {
            loadNextPage();
        }
    }

    function closeModal() {
        const modal = document.getElementById('update-history-modal');
        if (!modal || !modal.classList.contains('open')) return;
        modal.classList.remove('open');
        modal.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
    }

    function bindEvents() {
        const modal = document.getElementById('update-history-modal');
        if (!modal) return;

        // 1. フッターボタン
        const footerBtn = document.getElementById('open-update-history-btn');
        if (footerBtn) {
            footerBtn.addEventListener('click', openModal);
        }

        // 2. ヘッダー「更新情報：... ⓘ」バッジをクリック導線化（ここではJSONを一切読み込まない）
        const headerBadge = document.getElementById('header-last-updated');
        if (headerBadge) {
            headerBadge.classList.add('is-history-trigger');
            headerBadge.setAttribute('role', 'button');
            headerBadge.setAttribute('tabindex', '0');
            headerBadge.setAttribute('aria-haspopup', 'dialog');
            headerBadge.setAttribute('aria-controls', 'update-history-modal');
            headerBadge.setAttribute('title', 'サイトの更新履歴を確認する');
            headerBadge.addEventListener('click', openModal);
            headerBadge.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openModal();
                }
            });
        }

        // 3. 閉じるボタン・背景クリック・ESCキー
        const closeBtn = document.getElementById('close-update-history-btn');
        if (closeBtn) {
            closeBtn.addEventListener('click', closeModal);
        }
        modal.addEventListener('click', function (e) {
            if (e.target === modal) closeModal();
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && modal.classList.contains('open')) {
                closeModal();
            }
        });

        // 4. 種別フィルタ
        modal.querySelectorAll('.uh-filter-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                state.typeFilter = btn.getAttribute('data-filter') || 'all';
                modal.querySelectorAll('.uh-filter-btn').forEach(function (b) {
                    const active = b === btn;
                    b.classList.toggle('is-active', active);
                    b.setAttribute('aria-pressed', active ? 'true' : 'false');
                });
                if (state.loadedPage > 0) renderTimeline();
            });
        });

        // 5. ディビジョンフィルタ
        modal.querySelectorAll('.uh-div-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                state.divFilter = btn.getAttribute('data-div') || 'all';
                modal.querySelectorAll('.uh-div-btn').forEach(function (b) {
                    const active = b === btn;
                    b.classList.toggle('is-active', active);
                    b.setAttribute('aria-pressed', active ? 'true' : 'false');
                });
                if (state.loadedPage > 0) renderTimeline();
            });
        });
    }

    function resetHistoryState() {
        state.entries = [];
        state.loadedPage = 0;
        state.totalEntries = 0;
        state.totalPages = 0;
        state.hasNext = false;
        state.loading = false;
        state.latestGameDate = '';
        state.latestGameDow = '';
        state.summaryTotals = null;

        const modal = document.getElementById('update-history-modal');
        if (modal && modal.classList.contains('open')) {
            loadNextPage();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindEvents);
    } else {
        bindEvents();
    }

    window.openUpdateHistoryModal = openModal;
    window.resetUpdateHistoryCache = resetHistoryState;
})();
