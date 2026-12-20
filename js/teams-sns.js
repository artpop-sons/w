/**
 * W+ | チームマスタ（teams.json）連携・公式SNS＆欠場/不帯同X検索ヘルパー (js/teams-sns.js)
 */
(function initWLeagueTeamSns(global) {
    'use strict';

    // 欠場・不帯同キーワード検索（X最新順）用キーワード定数（後から増減可能）
    const ABSENCE_SEARCH_KEYWORDS = [
        '欠場', '不帯同', '帯同', 'コンディション', 'インジュアリーリスト',
        '負傷', '傷病名', '復帰', '診断', '全治'
    ];

    let TEAMS_MASTER_CACHE = null;
    let TEAMS_MASTER_PROMISE = null;
    let NORMALIZED_INDEX = null;

    function normalizeTeamKey(name) {
        return String(name || '')
            .normalize('NFKC')
            .replace(/[\s\u3000・･\-_.]/g, '')
            .toLowerCase();
    }

    function escapeAttr(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function buildNormalizedIndex(data) {
        const map = new Map();
        if (!data || typeof data !== 'object') return map;

        Object.entries(data).forEach(([teamId, entry]) => {
            if (!entry || typeof entry !== 'object') return;
            const record = Object.assign({ team_id: teamId }, entry);
            const candidates = [entry.name, entry.short_name];
            if (Array.isArray(entry.aliases)) {
                candidates.push(...entry.aliases);
            }
            candidates.forEach(c => {
                const key = normalizeTeamKey(c);
                if (key && !map.has(key)) {
                    map.set(key, record);
                }
            });
        });
        return map;
    }

    function loadTeamsMaster() {
        if (TEAMS_MASTER_CACHE) return Promise.resolve(TEAMS_MASTER_CACHE);
        if (TEAMS_MASTER_PROMISE) return TEAMS_MASTER_PROMISE;

        const ver = (typeof global.__WLEAGUE_DATA_VERSION__ === 'string' && global.__WLEAGUE_DATA_VERSION__)
            ? global.__WLEAGUE_DATA_VERSION__
            : '';
        const baseUrl = ver
            ? `data/teams.json?v=${encodeURIComponent(ver)}`
            : 'data/teams.json';
        const url = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}t=${Date.now()}`;

        TEAMS_MASTER_PROMISE = fetch(url, { cache: 'no-store' })
            .then(resp => {
                if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                return resp.json();
            })
            .then(data => {
                TEAMS_MASTER_CACHE = data && typeof data === 'object' ? data : {};
                NORMALIZED_INDEX = buildNormalizedIndex(TEAMS_MASTER_CACHE);
                return TEAMS_MASTER_CACHE;
            })
            .catch(() => {
                TEAMS_MASTER_PROMISE = null;
                return {};
            });

        return TEAMS_MASTER_PROMISE;
    }

    function getTeamMaster(teamName) {
        if (!NORMALIZED_INDEX) return null;
        const key = normalizeTeamKey(teamName);
        if (!key) return null;
        return NORMALIZED_INDEX.get(key) || null;
    }

    function buildAbsenceSearchUrl(teamMaster, fallbackTeamName) {
        const keywords = Array.isArray(ABSENCE_SEARCH_KEYWORDS)
            ? ABSENCE_SEARCH_KEYWORDS.map(k => String(k || '').trim()).filter(Boolean)
            : [];
        if (keywords.length === 0) return null;

        const orQuery = `(${keywords.join(' OR ')})`;
        const xHandle = teamMaster && teamMaster.sns && teamMaster.sns.x_handle
            ? String(teamMaster.sns.x_handle).replace(/^@/, '').trim()
            : '';

        let query = '';
        if (xHandle) {
            query = `from:${xHandle} ${orQuery}`;
        } else {
            const rawName = (teamMaster && (teamMaster.short_name || teamMaster.name)) || fallbackTeamName || '';
            const cleanName = String(rawName).trim();
            if (!cleanName) return null;
            query = `${cleanName} ${orQuery}`;
        }

        return `https://x.com/search?q=${encodeURIComponent(query)}&f=live`;
    }

    function renderTeamSnsLinksHtml(teamName, options) {
        const opts = options || {};
        const master = getTeamMaster(teamName);
        const sns = (master && master.sns) ? master.sns : {};
        const nick = typeof global.getTeamNickname === 'function'
            ? global.getTeamNickname(teamName)
            : teamName;

        const links = [];

        if (sns.x) {
            links.push(
                `<a href="${escapeAttr(sns.x)}" target="_blank" rel="noopener noreferrer" class="team-sns-pill is-x" title="${escapeAttr(nick)} 公式X">`
                + `<span class="team-sns-glyph" aria-hidden="true">𝕏</span><span>公式</span></a>`
            );
        }
        if (sns.instagram) {
            links.push(
                `<a href="${escapeAttr(sns.instagram)}" target="_blank" rel="noopener noreferrer" class="team-sns-pill is-ig" title="${escapeAttr(nick)} 公式Instagram">`
                + `<span>IG</span></a>`
            );
        }
        if (sns.tiktok) {
            links.push(
                `<a href="${escapeAttr(sns.tiktok)}" target="_blank" rel="noopener noreferrer" class="team-sns-pill is-tt" title="${escapeAttr(nick)} 公式TikTok">`
                + `<span>TikTok</span></a>`
            );
        }
        if (sns.official_site) {
            links.push(
                `<a href="${escapeAttr(sns.official_site)}" target="_blank" rel="noopener noreferrer" class="team-sns-pill is-web" title="${escapeAttr(nick)} 公式サイト">`
                + `<span>公式HP ↗</span></a>`
            );
        }

        const absenceUrl = buildAbsenceSearchUrl(master, nick);
        if (absenceUrl) {
            links.push(
                `<a href="${escapeAttr(absenceUrl)}" target="_blank" rel="noopener noreferrer" class="team-sns-pill is-absence" title="${escapeAttr(nick)} の欠場・不帯同情報をX最新順で検索">`
                + `<span class="team-sns-glyph" aria-hidden="true">𝕏</span><span>欠場・不帯同検索</span></a>`
            );
        }

        if (links.length === 0) return '';
        const extraCls = opts.compact ? ' is-compact' : '';
        return `<div class="team-sns-actions${extraCls}">${links.join('')}</div>`;
    }

    // 初期ロード時にバックグラウンドでteams.jsonをプリフェッチ
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => { loadTeamsMaster(); }, { once: true });
    } else {
        loadTeamsMaster();
    }

    function resetTeamsMasterCache() {
        TEAMS_MASTER_CACHE = null;
        TEAMS_MASTER_PROMISE = null;
        NORMALIZED_INDEX = null;
    }

    global.ABSENCE_SEARCH_KEYWORDS = ABSENCE_SEARCH_KEYWORDS;
    global.resetTeamsMasterCache = resetTeamsMasterCache;
    global.WLeagueTeamSns = {
        ABSENCE_SEARCH_KEYWORDS,
        loadTeamsMaster,
        getTeamMaster,
        buildAbsenceSearchUrl,
        renderTeamSnsLinksHtml,
        resetCache: resetTeamsMasterCache
    };
})(window);
