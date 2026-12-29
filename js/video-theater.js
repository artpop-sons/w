/* =========================================================================
   Wリーグ 公式動画シアター (js/video-theater.js)
   - タブ表示時に初めて data/w_league_videos.json を遅延フェッチ (初期ロード0KB)
   - 特集ピックアップ棚 / マルチ検索・フィルター / サイト内モーダル再生 / 選手タブ連携
   ========================================================================= */
(function () {
    'use strict';

    const JSON_URL = 'data/w_league_videos.json';
    const HOME_JSON_URL = 'data/w_league_videos_home.json';
    const PAGE_SIZE = 24;

    const CATEGORY_META = {
        highlight: { label: 'ハイライト', cls: 'is-highlight' },
        interview: { label: 'インタビュー', cls: 'is-interview' },
        play_pickup: { label: '好プレー', cls: 'is-pickup' },
        full_game: { label: 'フル試合', cls: 'is-fullgame' },
        short: { label: '1分ショート', cls: 'is-short' },
        other: { label: '企画・その他', cls: 'is-other' }
    };

    const STATE = {
        loaded: false,
        loading: false,
        homeEventsBound: false,
        updatedAt: '',
        homeUpdatedAt: '',
        allVideos: [],
        homeVideos: [],
        filtered: [],
        renderedCount: 0,
        spotMode: 'latest_highlights',
        popularType: 'regular',
        category: 'all',
        team: 'all',
        year: 'all',
        defaultYear: 'all',
        sort: 'newest',
        query: '',
        closeOnly: false,
        playerOnly: false
    };

    const PLAY_SVG = '<svg class="vt-play-svg" viewBox="0 0 24 24" aria-hidden="true"><polygon points="8,5 20,12 8,19" fill="currentColor"></polygon></svg>';

    function getHourlyCacheKey() {
        return String(Math.floor(Date.now() / 3600000));
    }

    function getFullVideoCacheKey() {
        if (STATE.homeUpdatedAt) {
            const norm = String(STATE.homeUpdatedAt).replace(/[^0-9A-Za-z]/g, '');
            if (norm) return norm;
        }
        return getHourlyCacheKey();
    }

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function normalizeSearchText(str) {
        return String(str || '')
            .toLowerCase()
            .replace(/[\s\u3000・]+/g, '')
            .replace(/髙/g, '高')
            .replace(/﨑/g, '崎');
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
        const m = String(isoStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (m) return `${m[1]}/${m[2]}/${m[3]}`;
        return String(isoStr).slice(0, 10);
    }

    function formatUpdatedAt(isoStr) {
        if (!isoStr) return '';
        const m = String(isoStr).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
        if (m) return `最終更新: ${parseInt(m[2], 10)}/${parseInt(m[3], 10)} ${m[4]}:${m[5]}`;
        return `最終更新: ${formatDateJP(isoStr)}`;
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

    function getShortTeamName(fullName) {
        if (typeof window.getTeamNickname === 'function') {
            return normalizeTeamDisplay(window.getTeamNickname(fullName));
        }
        const norm = normalizeTeamDisplay(fullName);
        const map = {
            'ENEOSサンフラワーズ': 'サンフラワーズ',
            '富士通 レッドウェーブ': 'レッドウェーブ',
            'デンソー アイリス': 'アイリス',
            'トヨタ自動車 アンテロープス': 'アンテロープス',
            'シャンソン化粧品 シャンソンVマジック': 'Vマジック',
            'トヨタ紡織 サンシャインラビッツ': 'サンシャインラビッツ',
            'アイシン ウィングス': 'ウィングス',
            '日立ハイテク クーガーズ': 'クーガーズ',
            '三菱電機 コアラーズ': 'コアラーズ',
            '東京羽田ヴィッキーズ': 'ヴィッキーズ',
            '山梨クィーンビーズ': 'クィーンビーズ',
            'プレステージインターナショナル アランマーレ': 'アランマーレ',
            '新潟アルビレックスBBラビッツ': 'BBラビッツ',
            '広島イーグレッツ': 'イーグレッツ',
            '姫路イーグレッツ': 'イーグレッツ',
            'SMBC TOKYO SOLUA': 'SOLUA'
        };
        return map[norm] || norm;
    }

    function getThumbUrl(videoId) {
        return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
    }

    function getDisplayCategory(v) {
        if (v.category && v.category !== 'other') {
            return CATEGORY_META[v.category] || CATEGORY_META.other;
        }
        if (v._isShort) return CATEGORY_META.short;
        return CATEGORY_META.other;
    }

    function enrichVideo(v) {
        const durSec = parseDurationSec(v.duration);
        const year = v.published_at ? String(v.published_at).slice(0, 4) : '';
        const teams = Array.isArray(v.teams) ? v.teams : [];
        const players = Array.isArray(v.featured_players) ? v.featured_players : [];
        const searchBlob = normalizeSearchText(
            [
                v.title || '',
                teams.join(' '),
                teams.map(getShortTeamName).join(' '),
                players.map(p => p.name || '').join(' ')
            ].join(' ')
        );
        return Object.assign({}, v, {
            _durSec: durSec,
            _isShort: durSec > 0 && durSec <= 60,
            _year: year,
            _views: v.view_count != null ? Number(v.view_count) : 0,
            _ts: v.published_at ? Date.parse(v.published_at) || 0 : 0,
            _searchBlob: searchBlob
        });
    }

    function showStateBox(html, isError) {
        const box = document.getElementById('vt-state-box');
        if (!box) return;
        box.innerHTML = html;
        box.classList.toggle('is-error', Boolean(isError));
        box.hidden = false;
    }

    function hideStateBox() {
        const box = document.getElementById('vt-state-box');
        if (!box) return;
        box.hidden = true;
        box.innerHTML = '';
    }

    function getHomeSourceVideos() {
        return STATE.allVideos.length > 0 ? STATE.allVideos : STATE.homeVideos;
    }

    function renderHomeFromState() {
        const section = document.getElementById('home-video-section');
        const grid = document.getElementById('home-video-feature-grid');
        if (!section || !grid) return;

        const source = getHomeSourceVideos();
        if (!source || source.length === 0) {
            section.hidden = true;
            return;
        }

        section.hidden = false;
        const { featured, subs } = selectHomePickupVideos(source);
        if (featured) {
            renderHomeFeatureGrid(grid, featured, subs);
        }
    }

    function applyFullVideosData(data) {
        if (!data || !Array.isArray(data.videos)) return false;

        const rawList = data.videos;
        STATE.updatedAt = data.updated_at || '';
        if (STATE.updatedAt) {
            STATE.homeUpdatedAt = STATE.updatedAt;
        }
        STATE.allVideos = rawList.map(enrichVideo);
        STATE.homeVideos = STATE.allVideos.slice(0, 12);
        STATE.loaded = true;
        STATE.loading = false;

        initFilterOptions();
        updateHeaderBadges();
        renderSpotlight();
        applyFiltersAndRender();
        hideStateBox();
        renderHomeFromState();
        return true;
    }

    function applyHomeVideosData(data) {
        if (!data || !Array.isArray(data.videos)) return false;

        const incoming = data.videos.map(enrichVideo);
        if (data.updated_at) {
            STATE.homeUpdatedAt = data.updated_at;
        }

        if (STATE.allVideos.length > 0) {
            const incomingMap = new Map(incoming.map(v => [v.video_id, v]));
            const merged = STATE.allVideos.map(v => incomingMap.get(v.video_id) || v);
            const existingIds = new Set(STATE.allVideos.map(v => v.video_id));
            const newItems = incoming.filter(v => !existingIds.has(v.video_id));
            STATE.allVideos = newItems.concat(merged);
            STATE.homeVideos = STATE.allVideos.slice(0, 12);
            if (data.updated_at && (!STATE.updatedAt || data.updated_at > STATE.updatedAt)) {
                STATE.updatedAt = data.updated_at;
            }
            initFilterOptions();
            updateHeaderBadges();
            renderSpotlight();
            applyFiltersAndRender();
        } else {
            STATE.homeVideos = incoming;
            updateHeaderBadges();
        }

        renderHomeFromState();
        return true;
    }

    async function loadVideosIfNeeded(options) {
        const force = Boolean(options && options.force);
        if (!force && (STATE.loaded || STATE.loading)) return;
        if (STATE.loading) return;
        STATE.loading = true;

        if (!STATE.loaded) {
            showStateBox('<div class="vt-spinner" aria-hidden="true"></div><p>Wリーグ公式動画データを読み込んでいます...</p>', false);
        }

        try {
            let data = !force ? (window.W_LEAGUE_VIDEOS_DATA || null) : null;
            if (!data) {
                const queryParam = force ? `t=${Date.now()}` : `v=${getFullVideoCacheKey()}`;
                const resp = await fetch(`${JSON_URL}?${queryParam}`, {
                    cache: force ? 'no-store' : 'default'
                });
                if (!resp.ok) {
                    throw new Error(`HTTP ${resp.status}`);
                }
                data = await resp.json();
            }

            applyFullVideosData(data);
        } catch (err) {
            STATE.loading = false;
            console.error('[VideoTheater] データ読込エラー:', err);
            if (!STATE.loaded) {
                showStateBox(
                    `<p><strong>動画データの読み込みに失敗しました</strong> (${escapeHtml(err.message || 'Fetch Error')})</p>
                     <p class="vt-state-sub">ローカルファイル直開き（file://）ではブラウザ制限によりJSONを読み込めない場合があります。ローカルサーバーまたは公開URLからご覧ください。</p>
                     <button type="button" class="vt-retry-btn" id="vt-retry-fetch-btn">再読み込み</button>`,
                    true
                );
                const retryBtn = document.getElementById('vt-retry-fetch-btn');
                if (retryBtn) {
                    retryBtn.addEventListener('click', () => loadVideosIfNeeded({ force: true }));
                }
            }
        }
    }

    function updateHeaderBadges() {
        const totalBadge = document.getElementById('vt-total-badge');
        if (totalBadge) {
            totalBadge.textContent = `全 ${STATE.allVideos.length.toLocaleString('ja-JP')} 本`;
        }
        const updSource = STATE.updatedAt || STATE.homeUpdatedAt;
        const updBadge = document.getElementById('vt-updated-badge');
        if (updBadge && updSource) {
            updBadge.textContent = formatUpdatedAt(updSource);
            updBadge.hidden = false;
        }
        const homeUpdSource = STATE.homeUpdatedAt || STATE.updatedAt;
        const homeUpdBadge = document.getElementById('home-video-updated');
        if (homeUpdBadge && homeUpdSource) {
            homeUpdBadge.textContent = formatUpdatedAt(homeUpdSource);
            homeUpdBadge.hidden = false;
        }
    }

    function initFilterOptions() {
        // チーム選択肢（登場本数順）
        const teamCounts = new Map();
        const yearCounts = new Map();
        const playerCounts = new Map();

        STATE.allVideos.forEach(v => {
            (v.teams || []).forEach(t => {
                teamCounts.set(t, (teamCounts.get(t) || 0) + 1);
            });
            if (v._year) {
                yearCounts.set(v._year, (yearCounts.get(v._year) || 0) + 1);
            }
            (v.featured_players || []).forEach(p => {
                if (p && p.name) {
                    playerCounts.set(p.name, (playerCounts.get(p.name) || 0) + 1);
                }
            });
        });

        const teamSel = document.getElementById('vt-team-select');
        if (teamSel) {
            const sortedTeams = Array.from(teamCounts.entries()).sort((a, b) => b[1] - a[1]);
            teamSel.innerHTML =
                '<option value="all">すべてのチーム</option>' +
                sortedTeams
                    .map(([t, c]) => `<option value="${escapeHtml(t)}">${escapeHtml(getShortTeamName(t))}（${c}）</option>`)
                    .join('');
        }

        const yearSel = document.getElementById('vt-year-select');
        if (yearSel) {
            const sortedYears = Array.from(yearCounts.entries()).sort((a, b) => b[0].localeCompare(a[0]));
            yearSel.innerHTML =
                `<option value="all">全期間（${STATE.allVideos.length}本）</option>` +
                sortedYears
                    .map(([y, c]) => `<option value="${escapeHtml(y)}">${escapeHtml(y)}年（${c}本）</option>`)
                    .join('');

            // デフォルトは最新年（最新シーズンの動画を見やすく）
            if (sortedYears.length > 0) {
                STATE.defaultYear = sortedYears[0][0];
                STATE.year = STATE.defaultYear;
                yearSel.value = STATE.year;
            }
        }

        // よく登場する選手ショートカット TOP8
        const hotWrap = document.getElementById('vt-hot-players');
        if (hotWrap) {
            const topPlayers = Array.from(playerCounts.entries())
                .sort((a, b) => b[1] - a[1])
                .slice(0, 8);
            if (topPlayers.length > 0) {
                hotWrap.innerHTML =
                    '<span class="vt-hot-label">人気選手で絞る:</span>' +
                    topPlayers
                        .map(
                            ([name, cnt]) =>
                                `<button type="button" class="vt-hot-player-btn" data-vt-search-player="${escapeHtml(name)}">${escapeHtml(name)} <span class="vt-hot-cnt">${cnt}</span></button>`
                        )
                        .join('');
            }
        }

        // 特集棚を表示
        const spotWrap = document.getElementById('vt-spotlight-wrap');
        if (spotWrap && STATE.allVideos.length > 0) {
            spotWrap.hidden = false;
        }
    }

    function renderSpotlight() {
        const rail = document.getElementById('vt-spotlight-rail');
        const popSubtabs = document.getElementById('vt-popular-subtabs');
        if (!rail) return;

        if (popSubtabs) {
            popSubtabs.hidden = STATE.spotMode !== 'popular';
        }

        let list = [];
        if (STATE.spotMode === 'latest_highlights') {
            list = STATE.allVideos.filter(v => v.category === 'highlight').slice(0, 10);
        } else if (STATE.spotMode === 'close_games') {
            list = STATE.allVideos.filter(v => v.is_close_game).slice(0, 10);
        } else if (STATE.spotMode === 'popular') {
            const pool = STATE.popularType === 'short'
                ? STATE.allVideos.filter(v => v._isShort)
                : STATE.allVideos.filter(v => !v._isShort);
            list = pool.slice().sort((a, b) => b._views - a._views).slice(0, 10);
        } else if (STATE.spotMode === 'shorts') {
            list = STATE.allVideos.filter(v => v._isShort).slice(0, 10);
        }

        rail.scrollLeft = 0;

        if (list.length === 0) {
            rail.innerHTML = '<div class="vt-spot-empty">該当する特集動画がありません。</div>';
            return;
        }

        rail.innerHTML = list
            .map((v, idx) => {
                const cat = getDisplayCategory(v);
                const rankBadge = STATE.spotMode === 'popular'
                    ? `<span class="vt-spot-rank">#${idx + 1}</span>`
                    : '';
                const closeBadge = v.is_close_game
                    ? `<span class="vt-badge-close">接戦</span>`
                    : '';
                const scoreBadge = v.scores
                    ? `<span class="vt-badge-score">${v.scores.score_a}-${v.scores.score_b}</span>`
                    : '';
                const viewsStr = formatViews(v.view_count);

                return `
                    <article class="vt-spot-card" data-vt-play="${escapeHtml(v.video_id)}" tabindex="0" role="button" aria-label="${escapeHtml(v.title)}を再生">
                        <div class="vt-thumb-wrap">
                            <img src="${getThumbUrl(v.video_id)}" alt="${escapeHtml(v.title)}" loading="lazy" decoding="async" class="vt-thumb-img">
                            <div class="vt-thumb-top-left">
                                ${rankBadge}
                                <span class="vt-badge-cat ${cat.cls}">${escapeHtml(cat.label)}</span>
                                ${closeBadge}
                                ${scoreBadge}
                            </div>
                            ${v.duration ? `<span class="vt-thumb-dur">${escapeHtml(v.duration)}</span>` : ''}
                            <span class="vt-play-overlay" aria-hidden="true">${PLAY_SVG}</span>
                        </div>
                        <div class="vt-spot-body">
                            <h3 class="vt-spot-title">${escapeHtml(v.title)}</h3>
                            <div class="vt-spot-meta">
                                <span>${escapeHtml(formatDateJP(v.published_at))}</span>
                                ${viewsStr ? `<span>${escapeHtml(viewsStr)}</span>` : ''}
                            </div>
                        </div>
                    </article>
                `;
            })
            .join('');
    }

    function matchesCategory(v, cat) {
        if (cat === 'all') return true;
        if (cat === 'short') return v._isShort;
        if (cat === 'other') return v.category === 'other' && !v._isShort;
        return v.category === cat;
    }

    function updateCategoryPillCounts(baseList) {
        const counts = {
            all: baseList.length,
            highlight: 0,
            interview: 0,
            play_pickup: 0,
            short: 0,
            other: 0
        };
        baseList.forEach(v => {
            if (v.category === 'highlight') counts.highlight += 1;
            else if (v.category === 'interview') counts.interview += 1;
            else if (v.category === 'play_pickup') counts.play_pickup += 1;
            if (v._isShort) counts.short += 1;
            else if (v.category === 'other') counts.other += 1;
        });

        const labelMap = {
            all: 'すべて',
            highlight: 'ハイライト',
            interview: 'インタビュー',
            play_pickup: '好プレー',
            short: '1分ショート',
            other: '企画・その他'
        };

        document.querySelectorAll('#vt-category-pills .vt-cat-pill').forEach(btn => {
            const cat = btn.dataset.cat;
            const c = counts[cat] != null ? counts[cat] : 0;
            btn.innerHTML = `${labelMap[cat] || cat} <span class="vt-pill-cnt">${c}</span>`;
        });
    }

    function applyFiltersAndRender() {
        const qNorm = normalizeSearchText(STATE.query);

        // カテゴリ以外の条件でベース絞り込み（カテゴリピル件数表示用）
        const baseFiltered = STATE.allVideos.filter(v => {
            if (STATE.team !== 'all' && !(v.teams || []).includes(STATE.team)) return false;
            if (STATE.year !== 'all' && v._year !== STATE.year) return false;
            if (STATE.closeOnly && !v.is_close_game) return false;
            if (STATE.playerOnly && !(v.featured_players && v.featured_players.length > 0)) return false;
            if (qNorm && !v._searchBlob.includes(qNorm)) return false;
            return true;
        });

        updateCategoryPillCounts(baseFiltered);

        const list = baseFiltered.filter(v => matchesCategory(v, STATE.category));

        // 並び替え
        if (STATE.sort === 'views') {
            list.sort((a, b) => b._views - a._views || b._ts - a._ts);
        } else if (STATE.sort === 'shortest') {
            list.sort((a, b) => (a._durSec || 999999) - (b._durSec || 999999) || b._ts - a._ts);
        } else if (STATE.sort === 'longest') {
            list.sort((a, b) => b._durSec - a._durSec || b._ts - a._ts);
        } else {
            list.sort((a, b) => b._ts - a._ts);
        }

        STATE.filtered = list;
        STATE.renderedCount = 0;

        const grid = document.getElementById('vt-video-grid');
        if (grid) grid.innerHTML = '';

        updateStatusBar();
        renderNextPage();
    }

    function updateStatusBar() {
        const countEl = document.getElementById('vt-result-count');
        const resetBtn = document.getElementById('vt-reset-btn');
        const isModified =
            STATE.category !== 'all' ||
            STATE.team !== 'all' ||
            STATE.year !== STATE.defaultYear ||
            STATE.sort !== 'newest' ||
            STATE.query.trim() !== '' ||
            STATE.closeOnly ||
            STATE.playerOnly;

        if (countEl) {
            const yearNote = STATE.year === 'all' ? '全期間' : `${STATE.year}年`;
            countEl.innerHTML = `<strong>${STATE.filtered.length.toLocaleString('ja-JP')}</strong> 件の動画が見つかりました <span class="vt-count-sub">（対象: ${escapeHtml(yearNote)}）</span>`;
        }
        if (resetBtn) {
            resetBtn.hidden = !isModified;
        }
    }

    function buildCardHtml(v) {
        const cat = getDisplayCategory(v);
        const closeBadge = v.is_close_game
            ? `<span class="vt-badge-close">${v.scores ? `${v.scores.point_diff}点差・接戦` : '接戦'}</span>`
            : '';
        const scoreBadge = v.scores
            ? `<span class="vt-badge-score">${v.scores.score_a}-${v.scores.score_b}</span>`
            : '';
        const viewsStr = formatViews(v.view_count);

        const teamChips = (v.teams || [])
            .slice(0, 3)
            .map(
                t =>
                    `<button type="button" class="vt-chip-team" data-vt-filter-team="${escapeHtml(t)}" title="${escapeHtml(normalizeTeamDisplay(t))}の動画で絞り込む">${escapeHtml(getShortTeamName(t))}</button>`
            )
            .join('');

        const players = v.featured_players || [];
        const playerChips = players
            .slice(0, 3)
            .map(
                p =>
                    `<button type="button" class="vt-chip-player" data-vt-jump-player="${escapeHtml(p.name)}" title="${escapeHtml(p.name)}選手のプロフィール＆成績を見る">${escapeHtml(p.name)} ↗</button>`
            )
            .join('');
        const extraPlayers =
            players.length > 3 ? `<span class="vt-chip-more">+${players.length - 3}名</span>` : '';

        return `
            <article class="vt-card" data-vt-play="${escapeHtml(v.video_id)}">
                <div class="vt-thumb-wrap" tabindex="0" role="button" aria-label="${escapeHtml(v.title)}を再生">
                    <img src="${getThumbUrl(v.video_id)}" alt="${escapeHtml(v.title)}" loading="lazy" decoding="async" class="vt-thumb-img">
                    <div class="vt-thumb-top-left">
                        <span class="vt-badge-cat ${cat.cls}">${escapeHtml(cat.label)}</span>
                        ${closeBadge}
                        ${scoreBadge}
                    </div>
                    ${v.duration ? `<span class="vt-thumb-dur">${escapeHtml(v.duration)}</span>` : ''}
                    <span class="vt-play-overlay" aria-hidden="true">${PLAY_SVG}</span>
                </div>
                <div class="vt-card-body">
                    <h3 class="vt-card-title" data-vt-play="${escapeHtml(v.video_id)}">${escapeHtml(v.title)}</h3>
                    <div class="vt-card-meta">
                        <span>${escapeHtml(formatDateJP(v.published_at))}</span>
                        ${viewsStr ? `<span>${escapeHtml(viewsStr)}</span>` : ''}
                    </div>
                    ${(teamChips || playerChips)
                        ? `<div class="vt-card-tags">${teamChips}${playerChips}${extraPlayers}</div>`
                        : ''}
                </div>
            </article>
        `;
    }

    function renderNextPage() {
        const grid = document.getElementById('vt-video-grid');
        const moreWrap = document.getElementById('vt-more-wrap');
        const moreBtn = document.getElementById('vt-more-btn');
        if (!grid) return;

        if (STATE.filtered.length === 0) {
            const switchAllBtn =
                STATE.year !== 'all'
                    ? `<button type="button" class="vt-retry-btn" id="vt-expand-all-years">全期間（2017〜${escapeHtml(STATE.defaultYear)}年）から探す</button>`
                    : '';
            grid.innerHTML = `
                <div class="vt-empty-state">
                    <p>条件に一致する動画が見つかりませんでした。</p>
                    ${switchAllBtn}
                </div>
            `;
            const expandBtn = document.getElementById('vt-expand-all-years');
            if (expandBtn) {
                expandBtn.addEventListener('click', () => {
                    STATE.year = 'all';
                    const ySel = document.getElementById('vt-year-select');
                    if (ySel) ySel.value = 'all';
                    applyFiltersAndRender();
                });
            }
            if (moreWrap) moreWrap.hidden = true;
            return;
        }

        const nextSlice = STATE.filtered.slice(STATE.renderedCount, STATE.renderedCount + PAGE_SIZE);
        const html = nextSlice.map(buildCardHtml).join('');
        grid.insertAdjacentHTML('beforeend', html);
        STATE.renderedCount += nextSlice.length;

        const remaining = STATE.filtered.length - STATE.renderedCount;
        if (moreWrap && moreBtn) {
            if (remaining > 0) {
                moreWrap.hidden = false;
                moreBtn.textContent = `もっと見る（残り ${remaining.toLocaleString('ja-JP')} 件）`;
            } else {
                moreWrap.hidden = true;
            }
        }
    }

    function openVideoModal(videoId) {
        const v = STATE.allVideos.find(item => item.video_id === videoId)
            || STATE.homeVideos.find(item => item.video_id === videoId);
        if (!v) return;

        const modal = document.getElementById('vt-player-modal');
        const iframe = document.getElementById('vt-modal-iframe');
        const titleEl = document.getElementById('vt-modal-title');
        const metaEl = document.getElementById('vt-modal-meta');
        const badgesEl = document.getElementById('vt-modal-badges');
        const tagsEl = document.getElementById('vt-modal-tags');
        const ytLink = document.getElementById('vt-modal-yt-link');

        if (!modal || !iframe) return;

        const cat = getDisplayCategory(v);
        if (badgesEl) {
            badgesEl.innerHTML =
                `<span class="vt-badge-cat ${cat.cls}">${escapeHtml(cat.label)}</span>` +
                (v.is_close_game ? '<span class="vt-badge-close">劇的シーン＆名勝負</span>' : '') +
                (v.scores ? `<span class="vt-badge-score">スコア ${v.scores.score_a}-${v.scores.score_b}</span>` : '');
        }
        if (titleEl) titleEl.textContent = v.title || '';
        if (metaEl) {
            const parts = [formatDateJP(v.published_at)];
            if (v.duration) parts.push(`再生時間 ${v.duration}`);
            if (v.view_count != null) parts.push(`${formatViews(v.view_count)}再生`);
            metaEl.textContent = parts.filter(Boolean).join(' ・ ');
        }
        if (tagsEl) {
            const tHtml = (v.teams || [])
                .map(t => `<button type="button" class="vt-chip-team" data-vt-filter-team="${escapeHtml(t)}">${escapeHtml(getShortTeamName(t))}</button>`)
                .join('');
            const pHtml = (v.featured_players || [])
                .map(p => `<button type="button" class="vt-chip-player" data-vt-jump-player="${escapeHtml(p.name)}">${escapeHtml(p.name)} の成績を見る ↗</button>`)
                .join('');
            tagsEl.innerHTML = tHtml + pHtml;
        }
        if (ytLink) {
            ytLink.href = v.url || `https://www.youtube.com/watch?v=${encodeURIComponent(v.video_id)}`;
        }

        const embedBase = v.embed_url || `https://www.youtube.com/embed/${encodeURIComponent(v.video_id)}`;
        iframe.src = `${embedBase}?autoplay=1&rel=0&cc_load_policy=0&hl=ja&enablejsapi=1`;
        modal.hidden = false;
        document.body.classList.add('vt-modal-open');
    }

    function sendIframePauseCommand(iframe) {
        if (!iframe || !iframe.contentWindow) return;
        try {
            iframe.contentWindow.postMessage(
                JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
                '*'
            );
        } catch (_) {}
    }

    function closeVideoModal() {
        const modal = document.getElementById('vt-player-modal');
        const iframe = document.getElementById('vt-modal-iframe');
        if (iframe) {
            sendIframePauseCommand(iframe);
            iframe.src = '';
        }
        if (modal) modal.hidden = true;
        document.body.classList.remove('vt-modal-open');
    }

    function stopActiveVideoPlayback() {
        const modal = document.getElementById('vt-player-modal');
        const iframe = document.getElementById('vt-modal-iframe');
        if (modal && !modal.hidden) {
            closeVideoModal();
        } else if (iframe && iframe.getAttribute('src')) {
            sendIframePauseCommand(iframe);
            iframe.src = '';
        }
    }

    function navigateToPlayerProfile(playerName) {
        if (!playerName) return;
        closeVideoModal();
        if (typeof window.jumpToPlayerDetail === 'function') {
            window.jumpToPlayerDetail(playerName);
        }
    }

    function filterByTeam(teamName) {
        if (!teamName) return;
        closeVideoModal();
        if (typeof window.switchTab === 'function') {
            const videosPanel = document.getElementById('tab-videos');
            if (videosPanel && !videosPanel.classList.contains('active')) {
                window.switchTab('tab-videos');
            }
        }
        STATE.team = teamName;
        const teamSel = document.getElementById('vt-team-select');
        if (teamSel) teamSel.value = teamName;
        if (STATE.loaded) {
            applyFiltersAndRender();
            const controls = document.querySelector('#tab-videos .vt-library-section');
            if (controls) controls.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
            loadVideosIfNeeded().then(() => {
                STATE.team = teamName;
                const sel = document.getElementById('vt-team-select');
                if (sel) sel.value = teamName;
                applyFiltersAndRender();
            });
        }
    }

    function resetAllFilters() {
        STATE.category = 'all';
        STATE.team = 'all';
        STATE.year = STATE.defaultYear;
        STATE.sort = 'newest';
        STATE.query = '';
        STATE.closeOnly = false;
        STATE.playerOnly = false;

        document.querySelectorAll('#vt-category-pills .vt-cat-pill').forEach(b => {
            b.classList.toggle('active', b.dataset.cat === 'all');
        });
        const searchInput = document.getElementById('vt-search-input');
        const searchClear = document.getElementById('vt-search-clear');
        const teamSel = document.getElementById('vt-team-select');
        const yearSel = document.getElementById('vt-year-select');
        const sortSel = document.getElementById('vt-sort-select');
        const closeChk = document.getElementById('vt-close-only');
        const playerChk = document.getElementById('vt-player-only');

        if (searchInput) searchInput.value = '';
        if (searchClear) searchClear.hidden = true;
        if (teamSel) teamSel.value = 'all';
        if (yearSel) yearSel.value = STATE.year;
        if (sortSel) sortSel.value = 'newest';
        if (closeChk) closeChk.checked = false;
        if (playerChk) playerChk.checked = false;

        applyFiltersAndRender();
    }

    function bindEvents() {
        const panel = document.getElementById('tab-videos');
        if (!panel) return;

        // 特集タブ切替
        const spotTabs = document.getElementById('vt-spotlight-tabs');
        if (spotTabs) {
            spotTabs.addEventListener('click', e => {
                const btn = e.target.closest('.vt-spot-tab');
                if (!btn) return;
                STATE.spotMode = btn.dataset.spot || 'latest_highlights';
                spotTabs.querySelectorAll('.vt-spot-tab').forEach(b => {
                    b.classList.toggle('active', b === btn);
                });
                renderSpotlight();
            });
        }

        // 殿堂入り人気TOP10のサブタブ切替（本編動画 / ショート）
        const popSubtabs = document.getElementById('vt-popular-subtabs');
        if (popSubtabs) {
            popSubtabs.addEventListener('click', e => {
                const btn = e.target.closest('.vt-pop-subtab');
                if (!btn) return;
                STATE.popularType = btn.dataset.popType || 'regular';
                popSubtabs.querySelectorAll('.vt-pop-subtab').forEach(b => {
                    b.classList.toggle('active', b === btn);
                });
                renderSpotlight();
            });
        }

        // カテゴリピル切替
        const catPills = document.getElementById('vt-category-pills');
        if (catPills) {
            catPills.addEventListener('click', e => {
                const btn = e.target.closest('.vt-cat-pill');
                if (!btn) return;
                STATE.category = btn.dataset.cat || 'all';
                catPills.querySelectorAll('.vt-cat-pill').forEach(b => {
                    b.classList.toggle('active', b === btn);
                });
                applyFiltersAndRender();
            });
        }

        // 検索入力（デバウンス）
        const searchInput = document.getElementById('vt-search-input');
        const searchClear = document.getElementById('vt-search-clear');
        let searchTimer = null;
        if (searchInput) {
            searchInput.addEventListener('input', () => {
                STATE.query = searchInput.value || '';
                if (searchClear) searchClear.hidden = !STATE.query;
                clearTimeout(searchTimer);
                searchTimer = setTimeout(() => applyFiltersAndRender(), 140);
            });
        }
        if (searchClear) {
            searchClear.addEventListener('click', () => {
                STATE.query = '';
                if (searchInput) {
                    searchInput.value = '';
                    searchInput.focus();
                }
                searchClear.hidden = true;
                applyFiltersAndRender();
            });
        }

        // セレクト変更
        const teamSel = document.getElementById('vt-team-select');
        if (teamSel) {
            teamSel.addEventListener('change', () => {
                STATE.team = teamSel.value;
                applyFiltersAndRender();
            });
        }
        const yearSel = document.getElementById('vt-year-select');
        if (yearSel) {
            yearSel.addEventListener('change', () => {
                STATE.year = yearSel.value;
                applyFiltersAndRender();
            });
        }
        const sortSel = document.getElementById('vt-sort-select');
        if (sortSel) {
            sortSel.addEventListener('change', () => {
                STATE.sort = sortSel.value;
                applyFiltersAndRender();
            });
        }

        // チェックボックス
        const closeChk = document.getElementById('vt-close-only');
        if (closeChk) {
            closeChk.addEventListener('change', () => {
                STATE.closeOnly = closeChk.checked;
                // 接戦は全期間で28本なので、オン時は全期間にして見つけやすく
                if (STATE.closeOnly && STATE.year !== 'all') {
                    STATE.year = 'all';
                    if (yearSel) yearSel.value = 'all';
                }
                applyFiltersAndRender();
            });
        }
        const playerChk = document.getElementById('vt-player-only');
        if (playerChk) {
            playerChk.addEventListener('change', () => {
                STATE.playerOnly = playerChk.checked;
                applyFiltersAndRender();
            });
        }

        // リセット・もっと見る
        const resetBtn = document.getElementById('vt-reset-btn');
        if (resetBtn) resetBtn.addEventListener('click', resetAllFilters);

        const moreBtn = document.getElementById('vt-more-btn');
        if (moreBtn) moreBtn.addEventListener('click', renderNextPage);

        // パネル内のクリック委譲（再生・チーム絞り込み・選手ジャンプ・人気選手検索）
        panel.addEventListener('click', e => {
            const hotBtn = e.target.closest('[data-vt-search-player]');
            if (hotBtn) {
                const name = hotBtn.getAttribute('data-vt-search-player') || '';
                STATE.query = name;
                STATE.year = 'all';
                if (searchInput) searchInput.value = name;
                if (searchClear) searchClear.hidden = false;
                if (yearSel) yearSel.value = 'all';
                applyFiltersAndRender();
                return;
            }

            const playerBtn = e.target.closest('[data-vt-jump-player]');
            if (playerBtn) {
                e.stopPropagation();
                navigateToPlayerProfile(playerBtn.getAttribute('data-vt-jump-player'));
                return;
            }

            const teamBtn = e.target.closest('[data-vt-filter-team]');
            if (teamBtn) {
                e.stopPropagation();
                filterByTeam(teamBtn.getAttribute('data-vt-filter-team'));
                return;
            }

            const playTarget = e.target.closest('[data-vt-play]');
            if (playTarget) {
                openVideoModal(playTarget.getAttribute('data-vt-play'));
            }
        });

        // キーボード Enter / Space での再生対応
        panel.addEventListener('keydown', e => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            const thumb = e.target.closest('.vt-thumb-wrap, .vt-spot-card');
            if (!thumb) return;
            const playHost = thumb.closest('[data-vt-play]');
            if (playHost) {
                e.preventDefault();
                openVideoModal(playHost.getAttribute('data-vt-play'));
            }
        });

        // モーダル内イベント
        const modal = document.getElementById('vt-player-modal');
        if (modal) {
            modal.addEventListener('click', e => {
                if (e.target.closest('[data-vt-close="true"]') || e.target.closest('#vt-modal-close')) {
                    closeVideoModal();
                    return;
                }
                const playerBtn = e.target.closest('[data-vt-jump-player]');
                if (playerBtn) {
                    navigateToPlayerProfile(playerBtn.getAttribute('data-vt-jump-player'));
                    return;
                }
                const teamBtn = e.target.closest('[data-vt-filter-team]');
                if (teamBtn) {
                    filterByTeam(teamBtn.getAttribute('data-vt-filter-team'));
                }
            });
        }

        document.addEventListener('keydown', e => {
            if (e.key === 'Escape') {
                const m = document.getElementById('vt-player-modal');
                if (m && !m.hidden) closeVideoModal();
            }
        });

        // タブが表示されたタイミングを検知して遅延ロード
        document.querySelectorAll('.tab-btn[data-tab="tab-videos"]').forEach(btn => {
            btn.addEventListener('click', () => loadVideosIfNeeded());
        });

        if (typeof MutationObserver !== 'undefined') {
            const obs = new MutationObserver(() => {
                if (panel.classList.contains('active')) {
                    loadVideosIfNeeded();
                }
            });
            obs.observe(panel, { attributes: true, attributeFilter: ['class'] });
        }

        // 初期表示で既に動画タブが開いている場合
        if (panel.classList.contains('active')) {
            loadVideosIfNeeded();
        }
    }

    function bindHomeEvents(section) {
        if (STATE.homeEventsBound || !section) return;
        STATE.homeEventsBound = true;

        const moreBtn = document.getElementById('home-video-more-btn');
        if (moreBtn) {
            moreBtn.addEventListener('click', () => {
                if (typeof window.switchTab === 'function') {
                    window.switchTab('tab-videos');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                }
            });
        }

        // クリック委譲（モーダル再生・選手ジャンプ・チーム絞り込み）
        section.addEventListener('click', e => {
            const playerBtn = e.target.closest('[data-vt-jump-player]');
            if (playerBtn) {
                e.stopPropagation();
                navigateToPlayerProfile(playerBtn.getAttribute('data-vt-jump-player'));
                return;
            }
            const teamBtn = e.target.closest('[data-vt-filter-team]');
            if (teamBtn) {
                e.stopPropagation();
                filterByTeam(teamBtn.getAttribute('data-vt-filter-team'));
                return;
            }
            const playTarget = e.target.closest('[data-vt-play]');
            if (playTarget) {
                openVideoModal(playTarget.getAttribute('data-vt-play'));
            }
        });

        section.addEventListener('keydown', e => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            const host = e.target.closest('[data-vt-play]');
            if (host) {
                e.preventDefault();
                openVideoModal(host.getAttribute('data-vt-play'));
            }
        });
    }

    async function initHomeMiniTheater(options) {
        const force = Boolean(options && options.force);
        const section = document.getElementById('home-video-section');
        const grid = document.getElementById('home-video-feature-grid');
        if (!section || !grid) return;

        bindHomeEvents(section);

        try {
            let data = null;
            let isFull = false;
            const queryParam = force ? `t=${Date.now()}` : `v=${getHourlyCacheKey()}`;
            const fetchOpts = { cache: force ? 'no-store' : 'default' };

            // 既に全件データがロード済みかつ通常描画なら単一ストアから直接描画
            if (!force && STATE.allVideos.length > 0) {
                renderHomeFromState();
                return;
            }

            // 強制更新時は動画シアターと同一の最新全件JSONを優先取得して完全統一する
            if (force) {
                const fullResp = await fetch(`${JSON_URL}?${queryParam}`, fetchOpts);
                if (fullResp.ok) {
                    data = await fullResp.json();
                    isFull = true;
                }
            }

            if (!data) {
                const resp = await fetch(`${HOME_JSON_URL}?${queryParam}`, fetchOpts);
                if (resp.ok) {
                    data = await resp.json();
                } else {
                    const fallbackResp = await fetch(`${JSON_URL}?${queryParam}`, fetchOpts);
                    if (fallbackResp.ok) {
                        data = await fallbackResp.json();
                        isFull = true;
                    }
                }
            }

            const raw = Array.isArray(data && data.videos) ? data.videos : [];
            if (raw.length === 0) {
                section.hidden = true;
                return;
            }

            if (isFull) {
                applyFullVideosData(data);
            } else {
                applyHomeVideosData(data);
            }
        } catch (err) {
            console.warn('[VideoTheater] HOMEミニ動画の読み込みをスキップしました:', err);
            if (getHomeSourceVideos().length === 0) {
                section.hidden = true;
            }
        }
    }

    // 案2拡張：注目1本＋サブ6本（2×3・計7本）スロット制＋選手/チーム/同一カード被り回避＋日替わり枠
    function selectHomePickupVideos(videos) {
        const usedIds = new Set();
        const usedTeams = new Set();
        const usedPlayers = new Set();
        const usedMatchups = new Set();

        const getMatchupKey = v => {
            if (!Array.isArray(v.teams) || v.teams.length < 2) return '';
            return v.teams.slice().sort().join('__');
        };

        const getPlayerNames = v =>
            Array.isArray(v.featured_players)
                ? v.featured_players.map(p => (p && p.name ? String(p.name).trim() : '')).filter(Boolean)
                : [];

        const hasPlayerOverlap = v =>
            getPlayerNames(v).some(name => usedPlayers.has(name));

        const hasTeamOverlap = v =>
            Array.isArray(v.teams) && v.teams.length > 0 && v.teams.some(t => usedTeams.has(t));

        const hasMatchupOverlap = v => {
            const key = getMatchupKey(v);
            return Boolean(key && usedMatchups.has(key));
        };

        const register = v => {
            if (!v) return;
            usedIds.add(v.video_id);
            (v.teams || []).forEach(t => usedTeams.add(t));
            getPlayerNames(v).forEach(name => usedPlayers.add(name));
            const mKey = getMatchupKey(v);
            if (mKey) usedMatchups.add(mKey);
        };

        // 優先度：①選手・チーム・同一カードすべて未出 → ②選手・同一カード未出 → ③選手未出 → ④残り
        const filterByDiversity = candidates => {
            const t1 = candidates.filter(v => !hasPlayerOverlap(v) && !hasTeamOverlap(v) && !hasMatchupOverlap(v));
            if (t1.length > 0) return t1;
            const t2 = candidates.filter(v => !hasPlayerOverlap(v) && !hasMatchupOverlap(v));
            if (t2.length > 0) return t2;
            const t3 = candidates.filter(v => !hasPlayerOverlap(v));
            if (t3.length > 0) return t3;
            return candidates;
        };

        const pickFrom = (predicate, sortFn) => {
            let candidates = videos.filter(v => !usedIds.has(v.video_id) && predicate(v));
            if (sortFn) candidates = candidates.slice().sort(sortFn);
            const ranked = filterByDiversity(candidates);
            return ranked[0] || null;
        };

        // 枠1（注目）：最新ハイライト（本編）→ 最新本編 → 先頭
        const featured =
            videos.find(v => v.category === 'highlight' && !v._isShort) ||
            videos.find(v => !v._isShort) ||
            videos[0];
        register(featured);

        const subs = [];
        const addSub = (v, slotLabel) => {
            if (!v || usedIds.has(v.video_id)) return false;
            register(v);
            subs.push({ video: v, slotLabel: slotLabel || '' });
            return true;
        };

        // 枠2（別カードの試合動画）：別チーム・別選手優先でハイライト or 好プレー
        addSub(
            pickFrom(v => (v.category === 'highlight' || v.category === 'play_pickup') && !v._isShort),
            ''
        );

        // 枠3（選手・企画枠）：インタビュー or 企画・その他（本編）
        addSub(
            pickFrom(v => (v.category === 'interview' || v.category === 'other') && !v._isShort),
            ''
        );

        // 枠4（話題・再生数トップ枠）：直近30日以内の再生数トップ（なければ全体から再生数トップ）
        const nowMs = Date.now();
        const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
        const byViewsDesc = (a, b) => (b.view_count || 0) - (a.view_count || 0);
        const popularRecent = pickFrom(
            v => (v.view_count || 0) > 0 && v._ts && (nowMs - v._ts) <= THIRTY_DAYS_MS,
            byViewsDesc
        );
        const popularAny = popularRecent || pickFrom(v => (v.view_count || 0) > 0, byViewsDesc);
        addSub(popularAny, popularAny && (popularAny.view_count || 0) >= 1000 ? '話題' : '');

        // 枠5（追加ハイライト・好プレー）：未出のカード・選手優先
        addSub(
            pickFrom(v => (v.category === 'highlight' || v.category === 'play_pickup') && !v._isShort),
            ''
        );

        // 枠6（ショート or 企画・インタビュー枠）：未出の選手優先
        addSub(
            pickFrom(v => v._isShort || v.category === 'interview' || v.category === 'other'),
            ''
        );

        // 枠7（日替わりおすすめ枠）：既出の選手・同一対戦カードを除外した候補から日付シードで毎日ランダム1本
        const remaining = videos.filter(v => !usedIds.has(v.video_id));
        if (remaining.length > 0) {
            const pool = filterByDiversity(remaining);
            const d = new Date();
            const seed = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
            const dailyPick = pool[seed % pool.length];
            addSub(dailyPick, '今日のおすすめ');
        }

        // 不足分があれば未出選手・未出チーム優先で6本まで自動補完
        while (subs.length < 6) {
            const next = pickFrom(() => true);
            if (!next) break;
            addSub(next, '');
        }

        return { featured, subs };
    }

    function renderHomeFeatureGrid(grid, featured, subs) {
        const fCat = getDisplayCategory(featured);
        const fViews = formatViews(featured.view_count);
        const fTeams = (featured.teams || [])
            .slice(0, 2)
            .map(t => `<button type="button" class="vt-chip-team" data-vt-filter-team="${escapeHtml(t)}">${escapeHtml(getShortTeamName(t))}</button>`)
            .join('');
        const fPlayers = (featured.featured_players || [])
            .slice(0, 3)
            .map(p => `<button type="button" class="vt-chip-player" data-vt-jump-player="${escapeHtml(p.name)}">${escapeHtml(p.name)} ↗</button>`)
            .join('');

        const mainHtml = `
            <article class="hv-main-card" data-vt-play="${escapeHtml(featured.video_id)}" tabindex="0" role="button" aria-label="${escapeHtml(featured.title)}を再生">
                <div class="vt-thumb-wrap hv-main-thumb">
                    <img src="${getThumbUrl(featured.video_id)}" alt="${escapeHtml(featured.title)}" loading="lazy" decoding="async" class="vt-thumb-img">
                    <div class="vt-thumb-top-left">
                        <span class="hv-pick-badge">PICK UP</span>
                        <span class="vt-badge-cat ${fCat.cls}">${escapeHtml(fCat.label)}</span>
                    </div>
                    ${featured.duration ? `<span class="vt-thumb-dur">${escapeHtml(featured.duration)}</span>` : ''}
                    <span class="vt-play-overlay" aria-hidden="true">${PLAY_SVG}</span>
                </div>
                <div class="hv-main-body">
                    <h3 class="hv-main-title">${escapeHtml(featured.title)}</h3>
                    <div class="hv-main-meta">
                        <span>${escapeHtml(formatDateJP(featured.published_at))}</span>
                        ${fViews ? `<span>${escapeHtml(fViews)}再生</span>` : ''}
                    </div>
                    ${(fTeams || fPlayers) ? `<div class="vt-card-tags">${fTeams}${fPlayers}</div>` : ''}
                </div>
            </article>
        `;

        const subHtml = subs
            .map(entry => {
                const v = entry.video || entry;
                const slotLabel = entry.slotLabel || '';
                const cat = getDisplayCategory(v);
                const viewsStr = formatViews(v.view_count);
                return `
                    <article class="hv-sub-card" data-vt-play="${escapeHtml(v.video_id)}" tabindex="0" role="button" aria-label="${escapeHtml(v.title)}を再生">
                        <div class="vt-thumb-wrap hv-sub-thumb">
                            <img src="${getThumbUrl(v.video_id)}" alt="${escapeHtml(v.title)}" loading="lazy" decoding="async" class="vt-thumb-img">
                            ${v.duration ? `<span class="vt-thumb-dur">${escapeHtml(v.duration)}</span>` : ''}
                            <span class="vt-play-overlay" aria-hidden="true">${PLAY_SVG}</span>
                        </div>
                        <div class="hv-sub-body">
                            <div class="hv-sub-badges">
                                <span class="vt-badge-cat ${cat.cls}">${escapeHtml(cat.label)}</span>
                                ${slotLabel ? `<span class="hv-slot-pill">${escapeHtml(slotLabel)}</span>` : ''}
                                ${v.is_close_game ? '<span class="vt-badge-close">劇的</span>' : ''}
                            </div>
                            <h3 class="hv-sub-title">${escapeHtml(v.title)}</h3>
                            <div class="hv-sub-meta">
                                <span>${escapeHtml(formatDateJP(v.published_at))}</span>
                                ${viewsStr ? `<span>${escapeHtml(viewsStr)}</span>` : ''}
                            </div>
                        </div>
                    </article>
                `;
            })
            .join('');

        grid.innerHTML = `${mainHtml}<div class="hv-sub-list">${subHtml}</div>`;
    }

    async function reloadAll(options) {
        const force = options ? options.force !== false : true;
        if (STATE.loaded) {
            await loadVideosIfNeeded({ force });
        } else {
            await initHomeMiniTheater({ force });
        }
    }

    let _fullVideosPromise = null;

    function ensureAllVideosLoaded() {
        if (STATE.loaded && STATE.allVideos.length > 0) {
            return Promise.resolve(STATE.allVideos);
        }
        if (_fullVideosPromise) return _fullVideosPromise;
        _fullVideosPromise = loadVideosIfNeeded({ force: false })
            .then(() => STATE.allVideos)
            .catch(() => STATE.allVideos)
            .finally(() => {
                _fullVideosPromise = null;
            });
        return _fullVideosPromise;
    }

    window.WLeagueVideoTheater = {
        ensureAllVideosLoaded,
        getThumbUrl,
        applyVideosData: (data, options) => {
            const isFull = Boolean(options && options.isFull);
            return isFull ? applyFullVideosData(data) : applyHomeVideosData(data);
        },
        openVideo: (videoId, fallbackVideo) => {
            if (!videoId) return;
            if (fallbackVideo && !STATE.allVideos.some(item => item.video_id === videoId) && !STATE.homeVideos.some(item => item.video_id === videoId)) {
                STATE.homeVideos = STATE.homeVideos.concat([enrichVideo(fallbackVideo)]);
            }
            openVideoModal(videoId);
        },
        reloadAll,
        renderHome: renderHomeFromState,
        stopPlayback: stopActiveVideoPlayback,
        formatViews
    };

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) stopActiveVideoPlayback();
    });
    window.addEventListener('wleague:appStateChange', (ev) => {
        if (ev && ev.detail && ev.detail.isActive === false) {
            stopActiveVideoPlayback();
        }
    });
    window.addEventListener('wleague:tabChange', () => {
        stopActiveVideoPlayback();
    });
    window.addEventListener('pagehide', () => {
        stopActiveVideoPlayback();
    });

    document.addEventListener('DOMContentLoaded', () => {
        bindEvents();
        initHomeMiniTheater();
    });
})();
