// =========================================================================
// W+ | いつもの女子バスケ観戦に、ささやかなワクワクを+ — オンデマンド英語切替モジュール (EN押下時のみ読込)
// 仕組み: 選手公式英語名・全15チーム名・主要UI/バスケ用語を自前辞書＋notranslateで
//         正確に英語化し、残りのニュース・長文解説はGoogle翻訳へ委ねるハイブリッド構成
// =========================================================================
(function () {
    'use strict';

    // 1. 全15チーム 公式英語表記（正式名・略称・愛称）
    const TEAM_EXACT_EN = {
        'トヨタ自動車 アンテロープス': 'Toyota Antelopes',
        'トヨタ自動車アンテロープス': 'Toyota Antelopes',
        'トヨタ自動車': 'Toyota',
        'アンテロープス': 'Antelopes',
        'トヨタ紡織 サンシャインラビッツ': 'Toyota Boshoku Sunshine Rabbits',
        'トヨタ紡織サンシャインラビッツ': 'Toyota Boshoku Sunshine Rabbits',
        'トヨタ紡織': 'Toyota Boshoku',
        'サンシャインラビッツ': 'Sunshine Rabbits',
        'ENEOSサンフラワーズ': 'ENEOS Sunflowers',
        'ＥＮＥＯＳサンフラワーズ': 'ENEOS Sunflowers',
        'サンフラワーズ': 'Sunflowers',
        'シャンソン化粧品 シャンソンVマジック': 'Chanson V-Magic',
        'シャンソン化粧品シャンソンVマジック': 'Chanson V-Magic',
        'シャンソン化粧品': 'Chanson',
        'シャンソンVマジック': 'Chanson V-Magic',
        'シャンソン': 'Chanson',
        'Vマジック': 'V-Magic',
        'Ｖマジック': 'V-Magic',
        '富士通 レッドウェーブ': 'Fujitsu Red Wave',
        '富士通レッドウェーブ': 'Fujitsu Red Wave',
        '富士通': 'Fujitsu',
        'レッドウェーブ': 'Red Wave',
        'デンソー アイリス': 'Denso Iris',
        'デンソーアイリス': 'Denso Iris',
        'デンソー': 'Denso',
        'アイリス': 'Iris',
        '日立ハイテク クーガーズ': 'Hitachi High-Tech Cougars',
        '日立ハイテククーガーズ': 'Hitachi High-Tech Cougars',
        '日立ハイテク': 'Hitachi High-Tech',
        'クーガーズ': 'Cougars',
        'アイシン ウィングス': 'Aisin Wings',
        'アイシンウィングス': 'Aisin Wings',
        'アイシン': 'Aisin',
        'ウィングス': 'Wings',
        'SMBC TOKYO SOLUA': 'SMBC Tokyo Solua',
        '東京羽田ヴィッキーズ': 'Tokyo Haneda Vickies',
        '東京羽田': 'Tokyo Haneda',
        'ヴィッキーズ': 'Vickies',
        '山梨クィーンビーズ': 'Yamanashi Queenbees',
        '山梨QB': 'Yamanashi QB',
        'クィーンビーズ': 'Queenbees',
        'プレステージインターナショナル アランマーレ': 'Aranmare Akita',
        'アランマーレ秋田': 'Aranmare Akita',
        'アランマーレ': 'Aranmare',
        '広島イーグレッツ': 'Hiroshima Eaglets',
        'イーグレッツ': 'Eaglets',
        '三菱電機 コアラーズ': 'Mitsubishi Electric Koalas',
        '三菱電機コアラーズ': 'Mitsubishi Electric Koalas',
        '三菱電機': 'Mitsubishi Electric',
        'コアラーズ': 'Koalas',
        '新潟アルビレックスBBラビッツ': 'Niigata Albirex BB Rabbits',
        'アルビレックスBBラビッツ': 'Albirex BB Rabbits',
        'ＢＢラビッツ': 'BB Rabbits',
        'BBラビッツ': 'BB Rabbits',
        '新潟': 'Niigata',
        '広島': 'Hiroshima',
        '山梨': 'Yamanashi'
    };

    // 2. 主要UI・ナビゲーション・見出し・表ヘッダー・バスケ用語の自前辞書
    const UI_EXACT_EN = {
        // ヘッダー・ナビ
        'いつもの女子バスケ観戦に、ささやかなワクワクを': "A Little Extra Spark for Every Women's Basketball Game",
        'いつもの女子バスケ観戦に、ささやかなワクワクを+': "A Little Extra Spark for Every Women's Basketball Game+",
        'W+ | いつもの女子バスケ観戦に、ささやかなワクワクを': "W+ | A Little Extra Spark for Every Women's Basketball Game",
        'W+ | いつもの女子バスケ観戦に、ささやかなワクワクを+': "W+ | A Little Extra Spark for Every Women's Basketball Game+",
        'W+ | いつもの女子バスケ観戦に、': "W+ | A Little Extra Spark ",
        'ささやかなワクワクを': "for Every Women's Basketball Game",
        'ささやかなワクワクを+': "for Every Women's Basketball Game+",
        'ファンサイト': 'Fan Site',
        '管理人からのメッセージ': 'Note from Admin',
        '最終更新：': 'Updated: ',
        'ディビジョン:': 'Division:',
        '🏆 プレミア': 'Premier',
        'プレミア': 'Premier',
        '🌱 フューチャー': 'Future',
        'フューチャー': 'Future',
        'Wリーグ プレミア': 'W-League Premier',
        'Wリーグ フューチャー': 'W-League Future',
        '集計ルール:': 'Rules:',
        'Wリーグ': 'W-League',
        'NBAルール': 'NBA Rules',
        '文字サイズ:': 'Text:',
        'フォント:': 'Font:',
        'メニュー': 'Menu',
        '🎯 NBAルール特化分析': 'NBA Heave Rule Analysis',
        '📖 EFF・TS％等の用語集はこちら': 'Stats Glossary (EFF / TS% / WIA+)',
        '🏠 HOME': 'HOME',
        '🌟 試合日程＆見どころ': 'Schedule & Previews',
        '📘 今日のバスケ1分ルール': 'Daily 1-Min Rule',
        '今日のルールクイズ': 'Daily Rule Quiz',
        'クイズに挑戦': 'Take Quiz',
        'スコアボードを見る→': 'View Scoreboard →',
        'スコアボードを見る →': 'View Scoreboard →',
        '毎日更新': 'Updated Daily',
        'もうすぐ記録達成': 'Milestone Watch',
        'W+ハイライト新聞': 'W+ Highlight Paper',
        'ランダム・MVP': 'Random MVP',
        'ただいま準備中です': 'Coming soon',
        '🏆 チーム順位＆個人成績': 'Standings & Leaders',
        '⛹️‍♀️ 選手プロフィール＆成績': 'Player Profiles',
        '記録達成クラブ': 'Career Club',
        'ご利用ガイド': 'User Guide',
        'W+ | いつもの女子バスケ観戦に、ささやかなワクワクを+｜ファンサイト': "W+ | A Little Extra Spark for Every Women's Basketball Game+",

        // HOME 主要セクション
        '今週のバースデー': 'Birthdays This Week',
        '本日お誕生日 ＆ 今週のバースデー': 'Happy Birthday Today & This Week',
        'おすすめの対戦カード': 'Featured Upcoming Matchups',
        '予習 →': 'Preview →',
        '全試合日程・会場を見る →': 'Full Schedule & Venues →',
        'まもなく節目の記録': 'Milestone Watch',
        '記録達成カウントダウン': 'Milestone Watch',
        '記録達成おめでとう': 'Milestone Achieved',
        'まもなく達成': 'Upcoming Countdown',
        '記録達成クラブはこちら →': 'View Career Club →',
        'Wリーグ・女子バスケ 最新ニュース': 'Latest W-League & Women\'s Basketball News',
        'すべて': 'All',
        '🏀 Wリーグ': 'W-League',
        '🏛 Wリーグ公式': 'W-League Official',
        '🇯🇵 日本代表・FIBA': 'Japan NT / FIBA',
        '⭐ 選手関連': 'Players',
        'Wリーグ公式': 'W-League Official',
        'プレスリリース': 'Press Release',
        '試合・チケット情報': 'Games & Tickets',
        '特集': 'Feature',
        'イベント': 'Event',
        'ニュース': 'News',
        'Wリーグ公式トピックス一覧 ↗': 'All W-League Official Topics ↗',
        '✨ 独自指標 WIA+ (ウィア・プラス)の詳細はこちら': 'About Original Metric WIA+',
        '6位以降のランキングはこちら →': 'View Full Rankings →',
        '一覧を見る →': 'View All →',
        'チーム順位＆個人成績': 'Standings & Leaders',
        'さらに詳しいチーム順位表や全選手の成績はこちら →': 'Explore Full Standings, Rankings & Team Trends →',

        // 記録達成クラブ
        '公式戦通算 記録達成クラブ一覧': 'All-Time Career Club Roster',
        '公式戦通算 記録達成クラブ': 'All-Time Career Club',
        'プレーオフ含む': 'Incl. Playoffs',
        'シーズン登録': 'Season Status',
        '選択中ディビジョン': 'Selected Division',
        '全ディビジョン合算': 'All Divisions Combined',
        'レジェンド': 'Legend',
        'エリート': 'Elite',
        '主力': 'Major',
        '到達': 'Achieved',
        '得点': 'Points',
        'アシスト': 'Assists',
        'リバウンド': 'Rebounds',
        '出場試合': 'Games',
        '3P成功': '3PM',
        'スティール': 'Steals',
        'ブロック': 'Blocks',

        // 表ヘッダー・基本スタッツラベル
        '順位': 'Rank',
        'チーム名': 'Team',
        '選手名': 'Player',
        '選手': 'Player',
        '試合': 'GP',
        '試合数': 'GP',
        '勝-敗': 'W-L',
        '勝率': 'Win%',
        '失点': 'OPP',
        '得失点差': 'Diff',
        '攻撃権創出': 'Extra Poss.',
        '守備的圧力': 'Def. Stops',
        '堅実性': 'Reliability',
        '対戦予習': 'Preview',
        '週': 'Week',
        '試合日時': 'Date / Tipoff',
        'スコア / 状態': 'Score / Status',
        '会場名': 'Venue',
        '開催都市': 'City',
        '開催予定': 'Upcoming',
        '結果集計中': 'Pending',
        '平均得点': 'PPG',
        '平均リバウンド': 'RPG',
        '平均アシスト': 'APG',
        '平均出場時間': 'MPG',
        '出場時間': 'MIN',
        'スティール / ブロック': 'STL / BLK',
        'URLをコピー': 'Copy Link',
        'コピーしました': 'Copied',
        'ベンチ入り': 'On Bench',
        '途中出場': 'Off Bench',
        '先発': 'Starter',
        'すべてのチーム': 'All Teams',
        'すべての週 (全節)': 'All Weeks',
        '全試合 (結果＋今後の予定)': 'All Games',
        '今後の開催予定のみ': 'Upcoming Only',
        '試合終了 (結果あり) のみ': 'Completed Only',
        'すべて (プレミア＋フューチャー)': 'All (Premier + Future)',
        '出身校名': 'School',
        '現役人数': 'Active Players',
        '総得点 (通算)': 'Total PTS',
        '1人あたり平均PPG': 'Avg PPG',
        '総リバウンド': 'Total REB',
        '総アシスト': 'Total AST'
    };

    // 英語名欠損・表記補正選手の補完（data/player_overrides.json から動的読込）
    const OVERRIDES_URL = 'data/player_overrides.json';
    let EXTRA_PLAYER_EN = {};
    let overridesPromise = null;

    // 3. 選手英語名フォーマッタ ('ONODERA YUUNA' -> 'Yuuna Onodera')
    function toTitleCaseWord(w) {
        if (!w) return '';
        if (/^[A-Z0-9]{1,2}\.?$/.test(w)) return w;
        if (w.includes('-')) {
            return w.split('-').map(toTitleCaseWord).join('-');
        }
        return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    }

    function formatPlayerEnName(jpName, rawEn) {
        const clean = String(rawEn || '').trim().replace(/\s+/g, ' ');
        if (!clean) return '';
        const parts = clean.split(' ').map(toTitleCaseWord);
        // カタカナ姓（外国籍・ハーフ表記）または3語以上は元の語順を維持、一般的な2語日本人名は First Last へ
        const isKatakanaStart = /^[ァ-ヶー]/.test(String(jpName || '').trim());
        if (parts.length === 2 && !isKatakanaStart) {
            return `${parts[1]} ${parts[0]}`;
        }
        return parts.join(' ');
    }

    let PLAYER_MAP = null;
    function getPlayerEnMap() {
        if (PLAYER_MAP) return PLAYER_MAP;
        const map = {};
        const bundle = (window.APP_STATE && window.APP_STATE.bundle) || window.W_LEAGUE_BUNDLE;
        if (bundle) {
            ['premier', 'future'].forEach(div => {
                const list = (bundle[div] && bundle[div].players) || [];
                list.forEach(p => {
                    const jp = String(p['選手名'] || '').trim();
                    const en = formatPlayerEnName(jp, p['英語名']);
                    if (jp && en) {
                        map[jp] = en;
                        const noSpace = jp.replace(/[\s\u3000]+/g, '');
                        if (noSpace !== jp) map[noSpace] = en;
                    }
                });
            });
        }
        Object.assign(map, EXTRA_PLAYER_EN);
        PLAYER_MAP = map;
        return map;
    }

    function loadPlayerOverrides(forceReload = false) {
        if (!forceReload && overridesPromise) return overridesPromise;
        if (typeof fetch !== 'function') return Promise.resolve(EXTRA_PLAYER_EN);
        overridesPromise = fetch(OVERRIDES_URL, { cache: forceReload ? 'reload' : 'no-cache' })
            .then(res => (res && res.ok ? res.json() : null))
            .then(data => {
                const rawMap = (data && typeof data === 'object' && !Array.isArray(data)
                    && data.en_names && typeof data.en_names === 'object' && !Array.isArray(data.en_names))
                    ? data.en_names
                    : null;
                if (!rawMap) return EXTRA_PLAYER_EN;
                const next = {};
                Object.keys(rawMap).forEach(k => {
                    const jp = String(k || '').trim();
                    const en = String(rawMap[k] || '').trim();
                    if (!jp || !en) return;
                    next[jp] = en;
                    const noSpace = jp.replace(/[\s\u3000]+/g, '');
                    if (noSpace && noSpace !== jp) next[noSpace] = en;
                });
                EXTRA_PLAYER_EN = next;
                PLAYER_MAP = null;
                if (typeof document !== 'undefined' && document.body && document.body.classList.contains('lang-en') && !isApplying) {
                    isApplying = true;
                    try {
                        applyDictionaryToSubtree(document.body);
                    } finally {
                        isApplying = false;
                    }
                }
                return EXTRA_PLAYER_EN;
            })
            .catch(() => EXTRA_PLAYER_EN);
        return overridesPromise;
    }

    function resetPlayerOverridesCache() {
        PLAYER_MAP = null;
        overridesPromise = null;
        if (typeof document !== 'undefined' && document.body && document.body.classList.contains('lang-en')) {
            return loadPlayerOverrides(true);
        }
        return Promise.resolve(EXTRA_PLAYER_EN);
    }
    window.resetI18nPlayerOverridesCache = resetPlayerOverridesCache;

    // 4. パターン辞書（動的ラベル用）
    function translatePatternText(text) {
        let m;
        if ((m = text.match(/^Wリーグ\s*(\d+)年目$/))) {
            return `W-League Yr ${m[1]}`;
        }
        if ((m = text.match(/^(\d+)位$/))) {
            return `#${m[1]}`;
        }
        if ((m = text.match(/^第(\d+)週$/))) {
            return `Week ${m[1]}`;
        }
        if ((m = text.match(/^(プレミア|フューチャー|全15チーム)\s+第(\d+)週・(.+?)\s*\((\d+)カード\)$/))) {
            const divEn = m[1] === 'プレミア' ? 'Premier' : (m[1] === 'フューチャー' ? 'Future' : 'All 15 Teams');
            const span = m[3]
                .replace(/\(月\)/g, '(Mon)').replace(/\(火\)/g, '(Tue)').replace(/\(水\)/g, '(Wed)')
                .replace(/\(木\)/g, '(Thu)').replace(/\(金\)/g, '(Fri)').replace(/\(土\)/g, '(Sat)')
                .replace(/\(日\)/g, '(Sun)').replace(/〜/g, '–');
            return `${divEn} Wk ${m[2]} · ${span} (${m[4]} matchups)`;
        }
        if ((m = text.match(/^一覧\((\d+)\)$/))) {
            return `All (${m[1]})`;
        }
        if ((m = text.match(/^ランダム・MVP\((\d{1,2}\/\d{1,2})のゲーム\)$/))) {
            return `Random MVP (${m[1]} Game)`;
        }
        if ((m = text.match(/^全15チーム・前2日〜後7日\s*\((\d+)名\)$/))) {
            return `All 15 Teams · -2d to +7d (${m[1]})`;
        }
        if ((m = text.match(/^他(\d+)名を見る\s*→$/))) {
            return `See ${m[1]} more →`;
        }
        if ((m = text.match(/^(\d+)点差$/))) {
            return `${m[1]}-pt margin`;
        }
        if ((m = text.match(/^⚔️\s*対戦予習$/))) {
            return 'Preview';
        }
        return null;
    }

    // 5. 単一テキストを自前辞書で変換（ヒットしなければ null）
    function lookupExactOrPattern(rawText) {
        const trimmed = String(rawText || '').trim();
        if (!trimmed) return null;
        const pMap = getPlayerEnMap();
        if (pMap[trimmed]) return pMap[trimmed];
        if (TEAM_EXACT_EN[trimmed]) return TEAM_EXACT_EN[trimmed];
        if (UI_EXACT_EN[trimmed]) return UI_EXACT_EN[trimmed];
        return translatePatternText(trimmed);
    }

    const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'PATH', 'IFRAME']);

    function shouldSkipNode(el) {
        if (!el || el.nodeType !== 1) return true;
        if (SKIP_TAGS.has(el.tagName)) return true;
        if (el.id === 'google_translate_element') return true;
        if (el.closest && el.closest('#google_translate_element')) return true;
        if (el.classList && (el.classList.contains('lang-toggle') || el.classList.contains('font-size-toggle'))) return true;
        return false;
    }

    // 6. DOMへ自前辞書＋notranslateを適用
    function applyDictionaryToSubtree(root) {
        if (!root) return;

        // プレースホルダー（検索バー）
        const searchInput = document.getElementById('home-quick-search-input');
        if (searchInput && !searchInput.dataset.i18nJaPh) {
            searchInput.dataset.i18nJaPh = searchInput.getAttribute('placeholder') || '';
            searchInput.setAttribute('placeholder', 'Search players by name, team, or school... (e.g. Machida / Fujitsu)');
        }

        // 要素単位の完全一致（テキストのみの子ノードを持つ要素を優先して綺麗に置換）
        const elements = root.nodeType === 1 ? [root, ...root.querySelectorAll('*')] : [];
        for (let i = 0; i < elements.length; i++) {
            const el = elements[i];
            if (shouldSkipNode(el)) continue;

            // すでに自前辞書を当てた要素は再チェック不要（ただしテキストが別日本語に書き換わった場合は再適用）
            if (el.children.length === 0) {
                const raw = el.textContent;
                const hit = lookupExactOrPattern(raw);
                if (hit && hit !== raw.trim()) {
                    if (!el.dataset.i18nJa) el.dataset.i18nJa = raw;
                    el.textContent = hit;
                    el.classList.add('notranslate');
                    el.setAttribute('translate', 'no');
                }
            } else {
                // 子要素とテキストノードが混在する場合（例: ロゴimg + 選手名テキストノード）
                for (let j = 0; j < el.childNodes.length; j++) {
                    const child = el.childNodes[j];
                    if (child.nodeType !== 3) continue;
                    const txt = child.nodeValue;
                    const trimmed = txt.trim();
                    if (!trimmed) continue;
                    const hit = lookupExactOrPattern(trimmed);
                    if (hit && hit !== trimmed) {
                        const span = document.createElement('span');
                        span.className = 'notranslate i18n-inline-en';
                        span.setAttribute('translate', 'no');
                        span.dataset.i18nJa = trimmed;
                        span.textContent = hit;
                        const lead = txt.match(/^\s*/)[0];
                        const trail = txt.match(/\s*$/)[0];
                        const frag = document.createDocumentFragment();
                        if (lead) frag.appendChild(document.createTextNode(lead));
                        frag.appendChild(span);
                        if (trail) frag.appendChild(document.createTextNode(trail));
                        el.replaceChild(frag, child);
                    }
                }
            }
        }
    }

    // 7. Google翻訳ウィジェットの遅延ロード＆自動EN切替
    function setGoogTransCookie(val) {
        try {
            const basePath = location.pathname.replace(/\/[^/]*$/, '/') || '/';
            document.cookie = `googtrans=${val}; path=/; SameSite=Lax`;
            if (basePath !== '/') {
                document.cookie = `googtrans=${val}; path=${basePath}; SameSite=Lax`;
            }
        } catch (_) { }
    }

    function clearGoogTransCookie() {
        try {
            const host = location.hostname;
            const basePath = location.pathname.replace(/\/[^/]*$/, '/') || '/';
            const expire = 'expires=Thu, 01 Jan 1970 00:00:00 GMT';
            document.cookie = `googtrans=; ${expire}; path=/`;
            if (basePath !== '/') {
                document.cookie = `googtrans=; ${expire}; path=${basePath}`;
            }
            if (host && host.includes('.')) {
                document.cookie = `googtrans=; ${expire}; path=/; domain=.${host}`;
                document.cookie = `googtrans=; ${expire}; path=/; domain=${host}`;
            }
        } catch (_) { }
    }

    function triggerGoogleTranslateCombo(lang) {
        let attempts = 0;
        const timer = setInterval(() => {
            attempts++;
            const combo = document.querySelector('.goog-te-combo');
            if (combo) {
                if (combo.value !== lang) {
                    combo.value = lang;
                    combo.dispatchEvent(new Event('change'));
                }
                clearInterval(timer);
            } else if (attempts >= 40) {
                clearInterval(timer);
            }
        }, 120);
    }

    function activateGoogleTranslate() {
        if (location.protocol !== 'http:' && location.protocol !== 'https:') {
            return; // file:// では自前辞書のみ適用
        }
        setGoogTransCookie('/ja/en');
        window.__wGtLoaded = true;

        if (document.querySelector('.goog-te-combo')) {
            triggerGoogleTranslateCombo('en');
            return;
        }
        if (document.getElementById('w-google-translate-script')) {
            triggerGoogleTranslateCombo('en');
            return;
        }

        window.__wGoogleTranslateInit = function () {
            try {
                if (window.google && window.google.translate && window.google.translate.TranslateElement) {
                    new window.google.translate.TranslateElement({
                        pageLanguage: 'ja',
                        includedLanguages: 'en,ja',
                        autoDisplay: false
                    }, 'google_translate_element');
                    triggerGoogleTranslateCombo('en');
                }
            } catch (_) { }
        };

        const sc = document.createElement('script');
        sc.id = 'w-google-translate-script';
        sc.src = 'https://translate.google.com/translate_a/element.js?cb=__wGoogleTranslateInit';
        sc.async = true;
        document.head.appendChild(sc);
    }

    // 8. 動的再描画（タブ切替・選手切替・ディビジョン切替）に追従するオブザーバー
    let observer = null;
    let pendingTimer = null;
    let isApplying = false;

    function startObserver() {
        if (observer) return;
        observer = new MutationObserver(() => {
            if (isApplying || !document.body.classList.contains('lang-en')) return;
            if (pendingTimer) clearTimeout(pendingTimer);
            pendingTimer = setTimeout(() => {
                isApplying = true;
                try {
                    applyDictionaryToSubtree(document.body);
                } finally {
                    isApplying = false;
                }
            }, 60);
        });
        observer.observe(document.body, { childList: true, subtree: true });
    }

    function stopObserver() {
        if (pendingTimer) {
            clearTimeout(pendingTimer);
            pendingTimer = null;
        }
        if (observer) {
            observer.disconnect();
            observer = null;
        }
    }

    // 9. 公開API
    window.W_LEAGUE_EN_I18N = {
        enable() {
            document.documentElement.lang = 'en';
            document.body.classList.add('lang-en');
            loadPlayerOverrides();
            isApplying = true;
            try {
                applyDictionaryToSubtree(document.body);
            } finally {
                isApplying = false;
            }
            startObserver();
            // 自前辞書＋notranslateを先に当ててからGoogle翻訳を起動
            setTimeout(() => activateGoogleTranslate(), 40);
        },
        resetPlayerOverridesCache,

        disable() {
            stopObserver();
            document.documentElement.lang = 'ja';
            document.body.classList.remove('lang-en');
            clearGoogTransCookie();

            if (window.__wGtLoaded) {
                // Google翻訳がDOMへ挿入した<font>タグを完全にクリーンにするため再読込
                location.reload();
                return;
            }

            // ローカル(file://)等でGoogle翻訳未使用時はその場で日本語へ即時復元
            const searchInput = document.getElementById('home-quick-search-input');
            if (searchInput && searchInput.dataset.i18nJaPh) {
                searchInput.setAttribute('placeholder', searchInput.dataset.i18nJaPh);
                delete searchInput.dataset.i18nJaPh;
            }
            document.querySelectorAll('[data-i18n-ja]').forEach(el => {
                const orig = el.dataset.i18nJa;
                if (el.classList.contains('i18n-inline-en') && el.parentNode) {
                    el.parentNode.replaceChild(document.createTextNode(orig), el);
                } else {
                    el.textContent = orig;
                    delete el.dataset.i18nJa;
                    el.classList.remove('notranslate');
                    el.removeAttribute('translate');
                }
            });
        }
    };
})();
