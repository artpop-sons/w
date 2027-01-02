/**
 * W+ハイライト新聞（W+ 独自データ × 選手名主役 × 大小ユニフォーム × スイス・グリッド女性誌）
 * スコープ: #home-todays-wplus[data-fun-layout="bento"] / #wplus-newspaper-modal
 */
(function (globalScope) {
    'use strict';

    const DATA_URL = 'data/highlight_newspaper.json';
    const FALLBACK_DATA_URL = 'data/highlight_newspaper_preview.json';

    const STATE = {
        issues: null,
        fetchPromise: null,
        currentIssueIdx: 0,
        isOpen: false,
        lastTriggerEl: null,
        prevBodyOverflow: '',
        keydownBound: false
    };

    function escapeHtml(str) {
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

    function padTwo(num) {
        const n = Number(num);
        if (!Number.isFinite(n)) return String(num == null ? '' : num);
        const absInt = Math.trunc(Math.abs(n));
        if (absInt < 10) return (n < 0 ? '-' : '') + '0' + absInt;
        return String(n);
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

    function resolveUniformColors(teamName) {
        if (typeof globalScope.getTeamUniformColors === 'function') {
            return globalScope.getTeamUniformColors(teamName);
        }
        const t = String(teamName || '').replace(/[\s\u3000]+/g, '');
        if (t.includes('トヨタ自動車') || t.includes('アンテロープス')) {
            return { main: '#2A7B50', sub: '#FFFFFF', text: '#FFFFFF' };
        }
        if (t.includes('富士通') || t.includes('レッドウェーブ')) {
            return { main: '#C8283B', sub: '#FFFFFF', text: '#FFFFFF' };
        }
        if (t.includes('ENEOS') || t.includes('ＥＮＥＯＳ') || t.includes('サンフラワーズ')) {
            return { main: '#F5E03B', sub: '#1F2937', text: '#1F2937' };
        }
        if (t.includes('デンソー') || t.includes('アイリス')) {
            return { main: '#DE172C', sub: '#FFFFFF', text: '#FFFFFF' };
        }
        if (t.includes('シャンソン') || t.includes('Vマジック') || t.includes('Ｖマジック')) {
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
        if (t.includes('三菱電機') || t.includes('コアラーズ') || t.includes('コアラ－ズ')) {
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

    function normalizeJerseyNumber(obj) {
        if (!obj) return '';
        const raw = obj.jersey != null ? obj.jersey : obj.number;
        return String(raw || '').replace(/^#+/, '').trim();
    }

    /**
     * 既存 W+ 準拠のユニフォーム SVG バッジ描画ラッパー（<defs>/重複idなし）
     * @param {Object} cardOrPlayer
     * @param {'tank'|'round'} variant
     * @param {number} sizePx
     */
    function renderCardUniform(cardOrPlayer, variant, sizePx) {
        if (!cardOrPlayer) return '';
        const pName = cardOrPlayer.playerName || cardOrPlayer.name;
        if (!pName) return '';
        const num = normalizeJerseyNumber(cardOrPlayer);
        if (!num) return '';
        const teamName = cardOrPlayer.teamName || cardOrPlayer.team || '';
        const c = resolveUniformColors(teamName);
        const size = Number(sizePx) || (variant === 'tank' ? 48 : 26);
        const isWhiteText = String(c.text || '').toUpperCase() === '#FFFFFF';
        const pipeColor = c.pipe || (isWhiteText ? '#000000' : '#FFFFFF');

        if (variant === 'tank') {
            const fs = num.length >= 2 ? 25 : 29;
            const outerRing = (String(c.sub || '').toUpperCase() === '#FFFFFF' || String(c.sub || '').toUpperCase() === String(c.main || '').toUpperCase())
                ? `<path d="M18 8 L24 8 C25 14 39 14 40 8 L46 8 L50 22 C44 24 44 30 50 32 L50 55 C50 57 48 58 46 58 L18 58 C16 58 14 57 14 55 L14 32 C20 30 20 24 14 22 Z" fill="none" stroke="rgba(15,23,42,0.22)" stroke-width="4.2" stroke-linejoin="round"/>`
                : '';
            const numSvg = `<text x="32" y="44" text-anchor="middle" fill="${escapeHtml(c.text)}" stroke="${escapeHtml(pipeColor)}" stroke-width="2.6" stroke-linejoin="round" paint-order="stroke fill" font-family="Impact, 'Arial Black', sans-serif" font-weight="900" font-size="${fs}" letter-spacing="-0.5">${escapeHtml(num)}</text>`;
            return `<span class="uniform-badge uniform-tank hn-uniform-tank" aria-hidden="true" style="width:${size}px;height:${size}px;">
                <svg viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                    ${outerRing}
                    <path d="M18 8 L24 8 C25 14 39 14 40 8 L46 8 L50 22 C44 24 44 30 50 32 L50 55 C50 57 48 58 46 58 L18 58 C16 58 14 57 14 55 L14 32 C20 30 20 24 14 22 Z"
                          fill="${escapeHtml(c.main)}" stroke="${escapeHtml(c.sub)}" stroke-width="3" stroke-linejoin="round"/>
                    <line x1="17" y1="31" x2="17" y2="57" stroke="${escapeHtml(c.sub)}" stroke-width="2.2"/>
                    <line x1="47" y1="31" x2="47" y2="57" stroke="${escapeHtml(c.sub)}" stroke-width="2.2"/>
                    <path d="M23.5 8.5 C25 15 39 15 40.5 8.5" stroke="${escapeHtml(c.sub)}" stroke-width="3.2" fill="none" stroke-linecap="round"/>
                    ${numSvg}
                </svg>
            </span>`;
        }

        const fs = num.length >= 2 ? 27 : 31;
        const outerCircle = (String(c.sub || '').toUpperCase() === '#FFFFFF' || String(c.sub || '').toUpperCase() === String(c.main || '').toUpperCase())
            ? `<circle cx="32" cy="32" r="31" fill="none" stroke="rgba(15,23,42,0.25)" stroke-width="1.5"/>`
            : '';
        const numSvg = `<text x="32" y="44" text-anchor="middle" fill="${escapeHtml(c.text)}" stroke="${escapeHtml(pipeColor)}" stroke-width="3.0" stroke-linejoin="round" paint-order="stroke fill" font-family="Impact, 'Arial Black', sans-serif" font-weight="900" font-size="${fs}">${escapeHtml(num)}</text>`;
        return `<span class="uniform-badge uniform-circle hn-uniform-round" aria-hidden="true" style="width:${size}px;height:${size}px;">
            <svg viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                ${outerCircle}
                <circle cx="32" cy="32" r="29.5" fill="${escapeHtml(c.main)}" stroke="${escapeHtml(c.sub)}" stroke-width="4"/>
                <path d="M20 6.5 L32 17 L44 6.5" stroke="${escapeHtml(c.sub)}" stroke-width="4" fill="none" stroke-linejoin="round"/>
                <path d="M9 20 L9 44" stroke="${escapeHtml(c.sub)}" stroke-width="3" stroke-linecap="round" opacity="0.78"/>
                <path d="M55 20 L55 44" stroke="${escapeHtml(c.sub)}" stroke-width="3" stroke-linecap="round" opacity="0.78"/>
                ${numSvg}
            </svg>
        </span>`;
    }

    function isInternalSourceToken(token) {
        const t = String(token || '').trim();
        if (!t) return true;
        if (/^(?:w_premire_full_data|w_premier_full_data|match_spotlight|match_highlights|matchday_awards|team_profiles|w_game_details|hotlines|pbp_data)$/i.test(t)) {
            return true;
        }
        if (/\.(?:json|csv|py|js)$/i.test(t)) {
            return true;
        }
        if (/(?:^|[\s/])(?:w_premire_full_data|w_premier_full_data|pbp_data)(?:[\s/]|$)/i.test(t)) {
            return true;
        }
        return false;
    }

    function sanitizeSourceText(rawSource) {
        const str = String(rawSource || '').trim();
        if (!str) return '';
        const pipeIdx = str.indexOf('|');
        const head = pipeIdx >= 0 ? str.slice(0, pipeIdx).trim() : str;
        const tail = pipeIdx >= 0 ? str.slice(pipeIdx + 1).trim() : '';

        const cleanedHead = head
            .replace(/\(([^)]*)\)/g, (_, inner) => {
                const kept = inner
                    .split(/[\/・,]/)
                    .map(s => s.trim())
                    .filter(s => s && !isInternalSourceToken(s));
                return kept.length > 0 ? `(${kept.join(' / ')})` : '';
            })
            .replace(/\s{2,}/g, ' ')
            .trim();

        return tail ? `${cleanedHead} | ${tail}` : cleanedHead;
    }

    function formatInlineChunks(text) {
        const str = String(text || '');
        const parts = str.split(/([A-Za-zァ-ヶー一-龠]+(?:\s+)?\d{1,3}-\d{1,3}(?:\s+)?[A-Za-zァ-ヶー一-龠]+(?:\([^)]+\))?)/g);
        return parts.map(part => {
            if (!part) return '';
            if (/\d{1,3}-\d{1,3}/.test(part)) {
                return `<span class="hn-nowrap-chunk">${escapeHtml(part)}</span>`;
            }
            return escapeHtml(part);
        }).join('');
    }

    /**
     * 選手名の自然な区切り位置（中黒「・」直後 / 半角・全角スペース）でチャンク保護
     */
    function formatPlayerNameChunks(name) {
        const s = String(name || '').trim();
        if (!s) return '';
        if (s.includes('・')) {
            const tokens = s.split(/(?<=・)/g).filter(Boolean);
            return tokens.map(t => `<span class="hn-nowrap-chunk">${escapeHtml(t)}</span>`).join('');
        }
        if (/[\s\u3000]+/.test(s)) {
            const words = s.split(/[\s\u3000]+/).filter(Boolean);
            return words.map(w => `<span class="hn-nowrap-chunk">${escapeHtml(w)}</span>`).join(' ');
        }
        return escapeHtml(s);
    }

    function renderFallbackTile(tileEl) {
        if (!tileEl) return;
        tileEl.classList.remove('hn-cover-ready');
        tileEl.removeAttribute('role');
        tileEl.removeAttribute('tabindex');
        tileEl.setAttribute('aria-label', 'W+ハイライト新聞');
        tileEl.innerHTML = `
            <h3 class="twp-col-title"><span class="twp-col-title-text">W+ハイライト新聞</span></h3>
            <p class="twp-bento-newspaper-body">ただいま準備中です</p>
        `;
    }

    function mapTemplateCategory(template) {
        switch (template) {
            case 'wia_spotlight':
                return { label: 'WIA+', cls: 'is-cat-wia' };
            case 'hotline':
                return { label: 'DUO', cls: 'is-cat-duo' };
            case 'hothand':
                return { label: 'SHOT', cls: 'is-cat-hot' };
            case 'sixth_man':
                return { label: '6TH', cls: 'is-cat-wia' };
            case 'one_number':
                return { label: 'DATA', cls: 'is-cat-data' };
            default:
                return { label: 'NOTE', cls: 'is-cat-data' };
        }
    }

    function shortSurname(fullName) {
        const s = String(fullName || '').trim();
        if (!s) return '';
        if (s.includes('・')) {
            return s.split('・').pop() || s;
        }
        return s.split(/[\s\u3000]+/)[0] || s;
    }

    function buildCoverTocItems(issue) {
        const cards = Array.isArray(issue && issue.cards) ? issue.cards : [];
        if (cards.length <= 1) return [];
        return cards.slice(1, 3).map((c, idx) => {
            const cat = mapTemplateCategory(c.template);
            const issueIdxStr = padTwo(idx + 2);
            if (c.template === 'hotline' && c.passer && c.scorer) {
                const pObj = { name: c.passer.name, team: c.team, number: c.passer.number };
                const sObj = { name: c.scorer.name, team: c.team, number: c.scorer.number };
                const duoRoundHtml = `<span class="hn-cover-duo-badges">${renderCardUniform(pObj, 'round', 22)}${renderCardUniform(sObj, 'round', 22)}</span>`;
                const duoTankHtml = `<span class="hn-cover-duo-badges">${renderCardUniform(pObj, 'tank', 44)}${renderCardUniform(sObj, 'tank', 44)}</span>`;
                return {
                    num: issueIdxStr,
                    catLabel: cat.label,
                    catCls: cat.cls,
                    badgeHtml: duoRoundHtml,
                    badgeTankHtml: duoTankHtml,
                    titleMain: `${shortSurname(c.passer.name)} × ${shortSurname(c.scorer.name)}`,
                    subLine: `創出 ${Number(c.createdPts) || 0}得点 (${Number(c.astCount) || 0} AST)`
                };
            }
            const hasPlayer = Boolean(c.playerName && normalizeJerseyNumber(c));
            let titleMain = c.playerName || '';
            let subLine = '';
            if (c.template === 'wia_spotlight') {
                subLine = `WIA+ ${Number(c.wiaScore || 0).toFixed(1)}・${c.periodLabel || ''}`.replace(/・$/, '');
            } else if (c.template === 'sixth_man') {
                subLine = `途中出場 WIA+ ${Number(c.gameWia || 0).toFixed(1)} (1位)`;
            } else if (c.template === 'hothand') {
                subLine = `FG ${c.heroFraction || ''}・${String(c.pctLabel || '').replace(/^FG\s*/i, '')}`.replace(/・$/, '');
            } else if (c.template === 'one_number') {
                if (c.subjectType === 'team' || c.teamName) {
                    titleMain = normalizeTeamDisplay(c.teamName || c.team || '').split(/[\s\u3000]+/)[0] + ' 主力5人';
                    subLine = `TOP5シェア ${c.heroNumber || ''}%`;
                } else {
                    const unit = String(c.heroUnit || '').trim().toUpperCase();
                    const num = c.heroNumber ?? '';
                    titleMain = c.matchup || (unit === 'PTS DIFF' || unit === 'CLOSE GAMES' ? '接戦決着' : '注目記録');
                    if (unit === 'PTS DIFF') {
                        subLine = `最小点差 ${num}点差`;
                    } else if (unit === 'TOTAL PTS') {
                        subLine = `両軍計 ${num}得点`;
                    } else if (unit === 'OT TOTAL PTS') {
                        subLine = `延長計 ${num}得点`;
                    } else if (unit === 'CLOSE GAMES') {
                        subLine = `5点差以内 ${num}試合`;
                    } else if (unit === 'OT GAMES') {
                        subLine = `延長戦 ${num}試合`;
                    } else if (unit === 'GAMES') {
                        subLine = `公式戦 ${num}試合`;
                    } else {
                        subLine = `${num}${unit ? ' ' + unit : ''}`;
                    }
                }
            }
            return {
                num: issueIdxStr,
                catLabel: cat.label,
                catCls: cat.cls,
                badgeHtml: hasPlayer
                    ? renderCardUniform(c, 'round', 26)
                    : '<span class="hn-cover-data-mark" aria-hidden="true">#</span>',
                badgeTankHtml: hasPlayer
                    ? renderCardUniform(c, 'tank', 50)
                    : '<span class="hn-cover-data-mark" aria-hidden="true">#</span>',
                titleMain,
                subLine
            };
        });
    }

    function getHeroHookInfo(card) {
        if (!card) return { statText: '', text: '' };
        if (card.template === 'wia_spotlight') {
            return {
                statText: `WIA+ ${Number(card.wiaScore || 0).toFixed(1)}`,
                text: card.headline || ''
            };
        }
        if (card.template === 'sixth_man') {
            return {
                statText: `WIA+ ${Number(card.gameWia || 0).toFixed(1)}`,
                text: card.headline || ''
            };
        }
        if (card.template === 'hothand') {
            return {
                statText: card.heroFraction || '',
                text: card.headline || ''
            };
        }
        return { statText: '', text: card.headline || '' };
    }

    function buildCoverIpadDetailHtml(card) {
        if (!card) return '';
        const metaParts = [];
        if (card.kicker) metaParts.push(String(card.kicker).trim());
        if (card.periodLabel) metaParts.push(String(card.periodLabel).trim());
        const metaHtml = metaParts.length > 0
            ? `<div class="hn-zine-ipad-meta">${escapeHtml(metaParts.join(' · '))}</div>`
            : '';

        const summaryText = card.summaryLine ? String(card.summaryLine).trim() : '';
        const summaryHtml = summaryText
            ? `<div class="hn-zine-ipad-summary">${formatInlineChunks(summaryText)}</div>`
            : '';

        const rawMetrics = Array.isArray(card.metrics) ? card.metrics.slice(0, 4) : [];
        const metricCards = rawMetrics
            .filter(m => m && (m.label || m.value))
            .map(m => `
                <div class="hn-zine-ipad-metric-card">
                    <div class="hn-zine-ipad-metric-lbl">${escapeHtml(m.label || '')}</div>
                    <div class="hn-zine-ipad-metric-val">${escapeHtml(m.value || '')}</div>
                    ${m.sub ? `<div class="hn-zine-ipad-metric-sub">${escapeHtml(m.sub)}</div>` : ''}
                </div>
            `).join('');
        const metricsHtml = metricCards
            ? `<div class="hn-zine-ipad-metrics">${metricCards}</div>`
            : '';

        const cleanSource = sanitizeSourceText(card.source || '');
        const sourceHtml = cleanSource
            ? `<div class="hn-zine-ipad-source">${escapeHtml(cleanSource)}</div>`
            : '';

        if (!metaHtml && !summaryHtml && !metricsHtml && !sourceHtml) return '';
        return `
            <div class="hn-zine-ipad-detail">
                ${metaHtml}
                ${summaryHtml}
                ${metricsHtml}
                ${sourceHtml}
            </div>
        `;
    }

    function renderCoverHtml(issue) {
        if (!issue) return '';
        const cards = Array.isArray(issue.cards) ? issue.cards : [];
        const heroCard = cards[0] || null;
        const issueNum = Number(issue.issueNumber) || 1;
        const dateLabel = escapeHtml(issue.dateLabel || '');
        const heroUniformHtml = heroCard ? renderCardUniform(heroCard, 'tank', 88) : '';
        const heroPlayerName = formatPlayerNameChunks((heroCard && heroCard.playerName) || '');
        const heroMeta = heroCard
            ? `${escapeHtml('#' + normalizeJerseyNumber(heroCard))} / ${escapeHtml(normalizeTeamDisplay(heroCard.team || ''))}`
            : '';
        const hook = getHeroHookInfo(heroCard);
        const ipadDetailHtml = buildCoverIpadDetailHtml(heroCard);
        const tocItems = buildCoverTocItems(issue);

        const tocListHtml = tocItems.length > 0
            ? `<ul class="hn-zine-index-list" aria-label="今号の小見出し">${tocItems.map((item) => `
                <li class="hn-cover-index-item">
                    <span class="hn-cover-index-num">${escapeHtml(item.num)}</span>
                    <span class="hn-cover-index-badge">
                        <span class="hn-cover-badge-round">${item.badgeHtml}</span>
                        <span class="hn-cover-badge-tank">${item.badgeTankHtml || item.badgeHtml}</span>
                    </span>
                    <div class="hn-cover-index-content">
                        <div class="hn-cover-index-player">${escapeHtml(item.titleMain)}</div>
                        <div class="hn-cover-index-sub-row">
                            <span class="hn-cover-cat-pill ${escapeHtml(item.catCls)}">${escapeHtml(item.catLabel)}</span>
                            <span class="hn-cover-index-sub">${escapeHtml(item.subLine)}</span>
                        </div>
                    </div>
                    <span class="hn-cover-index-arrow" aria-hidden="true">→</span>
                </li>
            `).join('')}</ul>`
            : '';

        return `
            <div class="hn-zine-sheet">
                <div class="hn-zine-catch-row">
                    <span class="hn-zine-catch-copy"><span class="hn-zine-dot" aria-hidden="true">●</span> 週末のWリーグ、やさしくおさらい。</span>
                </div>
                <header class="hn-zine-masthead">
                    <div class="hn-zine-brand-wrap">
                        <div class="hn-zine-brand-row">
                            <span class="hn-zine-brand">W+ PRESS</span>
                            <span class="hn-zine-weekend-pill">MAGAZINE</span>
                        </div>
                        <span class="hn-zine-vol-sub">${dateLabel}</span>
                    </div>
                    <div class="hn-zine-masthead-right">
                        <span class="hn-zine-vol-sub hn-zine-vol-sub-spread">${dateLabel}</span>
                        <div class="hn-zine-sticker" aria-label="VOL.${issueNum}">
                            <span class="hn-zine-sticker-top">VOL.${issueNum}</span>
                            <span class="hn-zine-sticker-sub">NEW</span>
                        </div>
                    </div>
                </header>
                <div class="hn-zine-body">
                    <div class="hn-zine-collage">
                        <div class="hn-zine-hero-player-row">
                            <div class="hn-zine-hero-uni-slot">${heroUniformHtml}</div>
                            <div class="hn-zine-hero-player-info">
                                <div class="hn-zine-hero-player-name"><span class="hn-marker-hl">${heroPlayerName}</span></div>
                                <div class="hn-zine-hero-player-meta">${heroMeta}</div>
                            </div>
                        </div>
                        <div class="hn-zine-hook-line">
                            ${hook.statText ? `<span class="hn-zine-hook-stat">${escapeHtml(hook.statText)}</span>` : ''}
                            <span class="hn-zine-hook-text">${escapeHtml(hook.text)}</span>
                        </div>
                        ${ipadDetailHtml}
                    </div>
                    <div class="hn-zine-index-col${tocItems.length === 0 ? ' is-no-toc' : ''}">
                        ${tocListHtml}
                        <div class="hn-zine-cta-row">
                            <span class="hn-zine-cta-ticket">
                                <span class="hn-zine-cta-left">
                                    <span class="hn-zine-cta-issue">ISSUE</span>
                                    <span class="hn-zine-cta-num">${issueNum}</span>
                                    <span class="hn-zine-cta-read">を読む</span>
                                </span>
                                <span class="hn-zine-cta-arrow" aria-hidden="true">
                                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>
                                </span>
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    function isMultiGameOneNumber(card) {
        if (!card || card.template !== 'one_number') return false;
        if (card.multiGame === true) return true;
        const text = `${card.captionLine1 || ''} ${card.source || ''}`;
        return /接戦が\d+試合|全\d+試合のうち|全15チーム/.test(text);
    }

    function renderGameLinkBtn(card) {
        if (!card || card.multiGame === true || isMultiGameOneNumber(card)) return '';
        const gk = card.gameKey;
        if (!gk || !gk.date || !gk.teamA || !gk.teamB) return '';
        return `<button type="button" class="hn-score-pill"
            data-hn-mc-date="${escapeHtml(gk.date)}"
            data-hn-mc-a="${escapeHtml(gk.teamA)}"
            data-hn-mc-b="${escapeHtml(gk.teamB)}">SCOREBOARD ↗</button>`;
    }

    function renderIndexRail(numStr, label) {
        return `<aside class="hn-index-rail" aria-hidden="true"><span class="hn-index-rail-text">${escapeHtml(numStr)} — ${escapeHtml(label)}</span></aside>`;
    }

    function renderSparkleSvg(className) {
        return `<svg class="${escapeHtml(className)}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M12 2 L14.2 9.8 L22 12 L14.2 14.2 L12 22 L9.8 14.2 L2 12 L9.8 9.8 Z" fill="currentColor"/>
        </svg>`;
    }

    function isLargeArticle(card, totalCards) {
        if (!card) return false;
        if (card.span === 'hero' || card.span === 'tall') return true;
        if (Number(totalCards) <= 2 && card.template !== 'one_number') return true;
        return false;
    }

    /**
     * テンプレート 1 & 5: WIA+ SPOTLIGHT / 6TH PLAYER（左右2カラム・貢献内訳横バー）
     */
    function renderWiaOrSixthCard(card, indexNum, totalCards) {
        const isSixth = card.template === 'sixth_man';
        const uniformVariant = isLargeArticle(card, totalCards) ? 'tank' : 'round';
        const uniformHtml = renderCardUniform(card, uniformVariant, 56);
        const metrics = Array.isArray(card.metrics) ? card.metrics : [];

        const mainNum = isSixth
            ? `WIA+ ${Number(card.gameWia || 0).toFixed(1)}`
            : `WIA+ ${Number(card.wiaScore || 0).toFixed(1)}`;
        const subNote = isSixth
            ? `ベンチ平均 WIA+ ${Number(card.benchAvgWia || 0).toFixed(1)} (${Number(card.benchGames) || 0}/${Number(card.playedGames) || 0}試合)`
            : `本人平均 ${Number(card.seasonWia || 0).toFixed(1)} / リーグ基準 ${Number(card.leagueAvgWia || 100).toFixed(1)}`;

        const metricsHtml = metrics.map((m, idx) => {
            const pct = Math.max(4, Math.min(100, Number(m.pct) || 50));
            return `
                <div class="hn-metric-row${idx === 0 ? ' is-primary' : ''}">
                    <div class="hn-metric-head">
                        <span class="hn-metric-label">${escapeHtml(m.label || '')}</span>
                        <span class="hn-metric-val">${escapeHtml(m.value || '')}</span>
                    </div>
                    <div class="hn-metric-track" aria-hidden="true">
                        <div class="hn-metric-fill" style="width:${pct}%;"></div>
                    </div>
                    <div class="hn-metric-sub">${escapeHtml(m.sub || '')}</div>
                </div>
            `;
        }).join('');

        return `
            <article class="hn-pane hn-pane-wia">
                ${renderIndexRail(padTwo(indexNum), card.kicker || 'WIA+ SPOTLIGHT')}
                <div class="hn-pane-main hn-wia-grid">
                    <div class="hn-wia-left">
                        <div class="hn-wia-top-pills">
                            <span class="hn-tilt-pill">${isSixth ? '6TH PLAYER #1' : 'PICK UP'}</span>
                            <span class="hn-period-pill">${escapeHtml(card.periodLabel || card.date || '')}</span>
                        </div>
                        <div class="hn-hero-player-lockup">
                            ${uniformHtml}
                            <div class="hn-hero-player-text">
                                <h3 class="hn-hero-player-name"><span class="hn-marker-hl">${formatPlayerNameChunks(card.playerName || '')}</span></h3>
                                <div class="hn-hero-player-meta">${escapeHtml('#' + normalizeJerseyNumber(card))} · ${escapeHtml(normalizeTeamDisplay(card.team || ''))}</div>
                            </div>
                        </div>
                        <div class="hn-sub-stat-block">
                            <span class="hn-sub-stat-num">${escapeHtml(mainNum)}</span>
                            <span class="hn-sub-stat-sub">${escapeHtml(subNote)}</span>
                        </div>
                        <p class="hn-editorial-headline">${escapeHtml(card.headline || '')}</p>
                        <p class="hn-editorial-lead">${formatInlineChunks(card.summaryLine || '')}</p>
                        <div class="hn-pane-foot">
                            <p class="hn-source-note">${formatInlineChunks(sanitizeSourceText(card.source || ''))}</p>
                            ${renderGameLinkBtn(card)}
                        </div>
                    </div>
                    <div class="hn-wia-right">
                        <div class="hn-wia-panel-head">
                            <span>W+ 貢献内訳データ</span>
                            <span>${escapeHtml(card.date || '')}</span>
                        </div>
                        <div class="hn-metrics-list">
                            ${metricsHtml}
                        </div>
                    </div>
                </div>
            </article>
        `;
    }

    /**
     * テンプレート 2: HOTLINE（THE DUO / 背番号ユニフォーム2着・2P/3P/FTセグメントバー）
     */
    function renderHotlineCard(card, indexNum, totalCards) {
        const passer = card.passer || {};
        const scorer = card.scorer || {};
        const uniformVariant = isLargeArticle(card, totalCards) ? 'tank' : 'round';
        const pUniform = renderCardUniform({ name: passer.name, team: card.team, number: passer.number }, uniformVariant, 48);
        const sUniform = renderCardUniform({ name: scorer.name, team: card.team, number: scorer.number }, uniformVariant, 48);

        const createdPts = Number(card.createdPts) || 0;
        const astCount = Number(card.astCount) || 0;
        const ast2p = Number(card.ast2p) || 0;
        const ast3p = Number(card.ast3p) || 0;
        const astFt = Number(card.astFt) || 0;

        const pts2 = ast2p * 2;
        const pts3 = ast3p * 3;
        const ptsFt = astFt * 1;
        const totalPtsSum = Math.max(1, pts2 + pts3 + ptsFt);
        const pct2 = ((pts2 / totalPtsSum) * 100).toFixed(1);
        const pct3 = ((pts3 / totalPtsSum) * 100).toFixed(1);
        const pctFt = Math.max(0, 100 - Number(pct2) - Number(pct3)).toFixed(1);

        return `
            <article class="hn-pane hn-pane-hotline">
                ${renderIndexRail(padTwo(indexNum), card.kicker || 'THE DUO')}
                <div class="hn-pane-main hn-duo-main">
                    <div class="hn-micro-meta">
                        <span class="hn-mimosa-pill">HOTLINE ✦</span>
                        <span class="hn-period-pill">${escapeHtml(card.periodLabel || card.date || '')}</span>
                    </div>
                    <div class="hn-duo-team-line">${escapeHtml(normalizeTeamDisplay(card.team || ''))}</div>
                    <div class="hn-duo-lockup">
                        <div class="hn-duo-member">
                            ${pUniform}
                            <div class="hn-duo-member-info">
                                <span class="hn-duo-role">${escapeHtml(passer.role || 'PASSER')} · ${escapeHtml('#' + normalizeJerseyNumber(passer))}</span>
                                <h3 class="hn-duo-player-name">${formatPlayerNameChunks(passer.name || '')}</h3>
                            </div>
                        </div>
                        <span class="hn-duo-connector" aria-hidden="true"><svg viewBox="0 0 28 16" width="24" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 8h22"/><path d="M18 3l6 5-6 5"/></svg></span>
                        <div class="hn-duo-member">
                            ${sUniform}
                            <div class="hn-duo-member-info">
                                <span class="hn-duo-role">${escapeHtml(scorer.role || 'SCORER')} · ${escapeHtml('#' + normalizeJerseyNumber(scorer))}</span>
                                <h3 class="hn-duo-player-name">${formatPlayerNameChunks(scorer.name || '')}</h3>
                            </div>
                        </div>
                    </div>
                    <div class="hn-duo-sub-band">
                        <div class="hn-duo-kpi-pair">
                            <span class="hn-duo-kpi-num">${createdPts}</span>
                            <span class="hn-duo-kpi-unit">創出得点</span>
                        </div>
                        <span class="hn-duo-kpi-sep" aria-hidden="true">/</span>
                        <div class="hn-duo-kpi-pair">
                            <span class="hn-duo-kpi-num">${astCount}</span>
                            <span class="hn-duo-kpi-unit">AST</span>
                        </div>
                        ${renderSparkleSvg('hn-duo-sparkle')}
                    </div>
                    <p class="hn-editorial-lead">${escapeHtml(card.headline || '')}</p>
                    <div class="hn-duo-seg-block">
                        <div class="hn-duo-seg-caption">創出得点の内訳 (${pts2} + ${pts3} + ${ptsFt} = ${createdPts}PTS)</div>
                        <div class="hn-duo-seg-bar" role="img" aria-label="2P ${pct2}%, 3P ${pct3}%, FT ${pctFt}%">
                            <span class="hn-seg-2p" style="width:${pct2}%;"></span>
                            <span class="hn-seg-3p" style="width:${pct3}%;"></span>
                            ${ptsFt > 0 ? `<span class="hn-seg-ft" style="width:${pctFt}%;"></span>` : ''}
                        </div>
                        <div class="hn-duo-legend">
                            <span class="hn-duo-leg-pill is-2p">2P ${ast2p}本 (${pts2}点 / ${pct2}%)</span>
                            <span class="hn-duo-leg-pill is-3p">3P ${ast3p}本 (${pts3}点 / ${pct3}%)</span>
                            ${ptsFt > 0 ? `<span class="hn-duo-leg-pill is-ft">FT ${astFt}本 (${ptsFt}点)</span>` : ''}
                        </div>
                    </div>
                    <div class="hn-pane-foot">
                        <p class="hn-source-note">${formatInlineChunks(sanitizeSourceText(card.source || ''))}</p>
                        ${renderGameLinkBtn(card)}
                    </div>
                </div>
            </article>
        `;
    }

    /**
     * テンプレート 3: HOT HAND（正円スタンプシート）
     */
    function renderHothandCard(card, indexNum, totalCards) {
        const shots = Array.isArray(card.shots) ? card.shots : [];
        const fracRaw = String(card.heroFraction || '');
        const fracParts = fracRaw.split('/');
        const fracHtml = fracParts.length === 2
            ? `${escapeHtml(fracParts[0].trim())}<span class="hn-hh-slash">/</span>${escapeHtml(fracParts[1].trim())}`
            : escapeHtml(fracRaw);

        const large = isLargeArticle(card, totalCards);
        // 本紙モーダル内の hothand は常にフルサイズ背番号ユニフォーム ('tank')
        const uniformVariant = 'tank';
        const uniformSize = large ? 54 : 50;
        const uniformHtml = renderCardUniform(card, uniformVariant, uniformSize);

        const subParts = String(card.subStatLabel || '').split('/').map(s => s.trim()).filter(Boolean);
        const subPillsHtml = subParts.map((part, idx) => {
            const cls = idx === 1 ? 'hn-hh-pill is-mimosa' : 'hn-hh-pill';
            return `<span class="${cls}">${escapeHtml(part)}</span>`;
        }).join('');

        let stampHtml = '';
        if (shots.length > 0) {
            const groups = [];
            let currentQ = null;
            shots.forEach((s, idx) => {
                const q = Number(s.q) || 1;
                const qLbl = q > 4 ? `OT${q - 4}` : `Q${q}`;
                if (qLbl !== currentQ) {
                    currentQ = qLbl;
                    groups.push({ qLbl, items: [] });
                }
                groups[groups.length - 1].items.push({ made: Number(s.m) === 1, idx: idx + 1, qLbl });
            });

            stampHtml = `
                <div class="hn-stamp-wrap">
                    <div class="hn-stamp-caption">SHOT STAMP (${shots.length} FGA / ●成功・⊘失敗)</div>
                    <div class="hn-stamp-groups" aria-label="クォーター別ショットスタンプ">
                        ${groups.map(g => `
                            <div class="hn-stamp-q-group">
                                <span class="hn-stamp-q-pill">${escapeHtml(g.qLbl)}</span>
                                <div class="hn-stamp-dots">
                                    ${g.items.map(it => {
                                        const missSvg = it.made
                                            ? ''
                                            : `<svg class="hn-stamp-miss-svg" viewBox="0 0 20 20" aria-hidden="true"><line x1="3" y1="17" x2="17" y2="3" stroke="currentColor" stroke-width="1.4"/></svg>`;
                                        return `<span class="hn-stamp-dot ${it.made ? 'is-made' : 'is-miss'}" title="${it.idx}本目 (${escapeHtml(it.qLbl)})">${missSvg}</span>`;
                                    }).join('')}
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }

        return `
            <article class="hn-pane hn-pane-hothand">
                ${renderIndexRail(padTwo(indexNum), card.kicker || 'HOT HAND')}
                <div class="hn-pane-main hn-hh-main">
                    <div class="hn-micro-meta">
                        <span class="hn-sage-pill">${escapeHtml(card.kicker || 'HOT HAND')}</span>
                        <span class="hn-period-pill">${escapeHtml(card.periodLabel || card.date || '')}</span>
                    </div>
                    <div class="hn-hero-player-lockup">
                        ${uniformHtml}
                        <div class="hn-hero-player-text">
                            <h3 class="hn-hero-player-name is-hh-name">${escapeHtml(card.playerName || '')}</h3>
                            <div class="hn-hero-player-meta">${escapeHtml('#' + normalizeJerseyNumber(card))} · ${escapeHtml(normalizeTeamDisplay(card.team || ''))}</div>
                        </div>
                    </div>
                    <div class="hn-hh-sub-row">
                        <div class="hn-hh-sub-frac">${fracHtml}</div>
                        <div class="hn-hh-pills-wrap">
                            <span class="hn-hh-pill is-rose">${escapeHtml(card.pctLabel || '')}</span>
                            ${subPillsHtml}
                        </div>
                    </div>
                    <p class="hn-editorial-lead">${escapeHtml(card.headline || '')}</p>
                    ${stampHtml}
                    <div class="hn-pane-foot">
                        <p class="hn-source-note">${formatInlineChunks(sanitizeSourceText(card.source || ''))}</p>
                        ${renderGameLinkBtn(card)}
                    </div>
                </div>
            </article>
        `;
    }

    function renderOneNumberSubjectHtml(card) {
        if (!card) return '';
        if (card.playerName) {
            const uHtml = renderCardUniform(card, 'tank', 44);
            return `<div class="hn-on-subject is-player">
                <span class="hn-on-subject-kind">PLAYER DATA</span>
                <div class="hn-on-subject-main">${uHtml}<span class="hn-on-subject-name">${formatPlayerNameChunks(card.playerName)}</span></div>
            </div>`;
        }
        const tName = card.teamName || card.team || '';
        if (card.subjectType === 'team' || tName) {
            const uc = resolveUniformColors(tName);
            const swatchColor = uc && uc.main ? uc.main : '#2A7B50';
            return `<div class="hn-on-subject is-team">
                <span class="hn-on-subject-kind">TEAM DATA</span>
                <div class="hn-on-subject-main">
                    <span class="hn-on-team-swatch" style="background-color:${escapeHtml(swatchColor)};" aria-hidden="true"></span>
                    <span class="hn-on-subject-name">${escapeHtml(normalizeTeamDisplay(tName))}</span>
                </div>
            </div>`;
        }
        if (card.subjectType === 'game' || card.matchup) {
            return `<div class="hn-on-subject is-game">
                <span class="hn-on-subject-kind">GAME DATA</span>
                <div class="hn-on-subject-main">
                    <span class="hn-on-subject-name">${escapeHtml(card.matchup || '')}</span>
                </div>
            </div>`;
        }
        return '';
    }

    /**
     * テンプレート 4: ONE NUMBER（反転ベリーローズ面）
     */
    function renderOneNumberCard(card, indexNum) {
        const rawNum = String(card.heroNumber || '').trim();
        const displayNum = /^\d+$/.test(rawNum) ? padTwo(Number(rawNum)) : rawNum;
        const subjectHtml = renderOneNumberSubjectHtml(card);
        const compareHtml = card.compareNote
            ? `<div class="hn-on-compare-pill">${escapeHtml(card.compareNote)}</div>`
            : '';

        return `
            <article class="hn-pane hn-pane-onenumber">
                ${renderIndexRail(padTwo(indexNum), card.kicker || 'ONE NUMBER')}
                <div class="hn-pane-main hn-on-main">
                    <div class="hn-micro-meta">
                        <span class="hn-mimosa-pill">${escapeHtml(card.badgeText || 'THIS WEEKEND ✦')}</span>
                        <span class="hn-period-pill is-inverted">${escapeHtml(card.periodLabel || card.date || '')}</span>
                    </div>
                    <div class="hn-on-center">
                        ${subjectHtml}
                        <div class="hn-on-num-row">
                            <span class="hn-on-big-num">${escapeHtml(displayNum)}</span>
                            <span class="hn-on-unit">${escapeHtml(card.heroUnit || '')}</span>
                        </div>
                        ${compareHtml}
                        <div class="hn-on-mimosa-rule" aria-hidden="true"></div>
                        <p class="hn-on-cap1">${formatInlineChunks(card.captionLine1 || '')}</p>
                        <p class="hn-on-cap2">${formatInlineChunks(card.captionLine2 || '')}</p>
                    </div>
                    <div class="hn-pane-foot">
                        <p class="hn-source-note">${formatInlineChunks(sanitizeSourceText(card.source || ''))}</p>
                        ${renderGameLinkBtn(card)}
                    </div>
                </div>
            </article>
        `;
    }

    function renderCardHtml(card, indexNum, totalCards) {
        if (!card || !card.template) return '';
        const idx = Number(indexNum) || 1;
        const total = Number(totalCards) || 4;
        switch (card.template) {
            case 'wia_spotlight':
            case 'sixth_man':
                return renderWiaOrSixthCard(card, idx, total);
            case 'hotline':
                return renderHotlineCard(card, idx, total);
            case 'hothand':
                return renderHothandCard(card, idx, total);
            case 'one_number':
                return renderOneNumberCard(card, idx);
            default:
                return '';
        }
    }

    function renderChevronSvg(dir) {
        const d = dir === 'prev' ? 'M15 18L9 12L15 6' : 'M9 18L15 12L9 6';
        return `<svg class="hn-nav-chevron" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
    }

    function renderIssueSpreadHtml(issue, idx, totalIssues) {
        if (!issue) return '';
        const issueNum = Number(issue.issueNumber) || 1;
        const cards = Array.isArray(issue.cards) ? issue.cards : [];
        const hasPrev = idx < totalIssues - 1;
        const hasNext = idx > 0;
        const gridModifier = cards.length <= 2 ? ' is-two-cards' : '';

        return `
            <div class="hn-spread-sheet">
                <header class="hn-spread-masthead">
                    <div class="hn-spread-left">
                        <span class="hn-spread-issue-pill">ISSUE ${padTwo(issueNum)}</span>
                        <span class="hn-spread-date">${escapeHtml(issue.dateLabel || '')}</span>
                    </div>
                    <div class="hn-spread-brand">W+ PRESS</div>
                    <div class="hn-spread-controls">
                        <div class="hn-spread-nav" role="group" aria-label="号の切り替え">
                            <button type="button" class="hn-nav-btn" data-hn-nav="prev" aria-label="前の号" ${hasPrev ? '' : 'disabled'}>${renderChevronSvg('prev')}</button>
                            <button type="button" class="hn-nav-btn" data-hn-nav="next" aria-label="次の号" ${hasNext ? '' : 'disabled'}>${renderChevronSvg('next')}</button>
                        </div>
                        <button type="button" id="hn-modal-close-btn" class="hn-close-btn" aria-label="W+ハイライト新聞を閉じる">×</button>
                    </div>
                </header>
                <div class="hn-spread-scroll">
                    <div class="hn-swiss-grid${gridModifier}">
                        ${cards.map((c, i) => renderCardHtml(c, i + 1, cards.length)).join('')}
                    </div>
                </div>
            </div>
        `;
    }

    function ensureModalEl() {
        let modal = document.getElementById('wplus-newspaper-modal');
        if (modal) return modal;
        modal = document.createElement('div');
        modal.id = 'wplus-newspaper-modal';
        modal.className = 'hn-modal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', 'W+ハイライト新聞 本紙');
        modal.hidden = true;
        document.body.appendChild(modal);

        let startedOnBackdrop = false;
        const markBackdropStart = (e) => {
            if (e && e.button != null && e.button !== 0) {
                startedOnBackdrop = false;
                return;
            }
            startedOnBackdrop = Boolean(e && e.target === modal);
        };
        modal.addEventListener('pointerdown', markBackdropStart);
        modal.addEventListener('mousedown', markBackdropStart);
        modal.addEventListener('pointercancel', () => {
            startedOnBackdrop = false;
        });

        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                const shouldClose = startedOnBackdrop;
                startedOnBackdrop = false;
                if (shouldClose) closeModal();
                return;
            }
            startedOnBackdrop = false;
            if (e.target.closest('#hn-modal-close-btn')) {
                closeModal();
                return;
            }
            const navBtn = e.target.closest('[data-hn-nav]');
            if (navBtn && !navBtn.disabled) {
                const dir = navBtn.dataset.hnNav;
                const issues = STATE.issues || [];
                if (dir === 'prev' && STATE.currentIssueIdx < issues.length - 1) {
                    STATE.currentIssueIdx += 1;
                    renderCurrentModalIssue();
                } else if (dir === 'next' && STATE.currentIssueIdx > 0) {
                    STATE.currentIssueIdx -= 1;
                    renderCurrentModalIssue();
                }
                return;
            }
            const mcBtn = e.target.closest('[data-hn-mc-date]');
            if (mcBtn) {
                const d = mcBtn.dataset.hnMcDate;
                const a = mcBtn.dataset.hnMcA;
                const b = mcBtn.dataset.hnMcB;
                closeModal();
                if (globalScope.WLeagueTodaysWPlus && typeof globalScope.WLeagueTodaysWPlus.closeModal === 'function') {
                    globalScope.WLeagueTodaysWPlus.closeModal();
                }
                if (typeof globalScope.openMatchCenterDetailByMatch === 'function') {
                    globalScope.openMatchCenterDetailByMatch(d, a, b);
                }
            }
        });

        if (!STATE.keydownBound) {
            STATE.keydownBound = true;
            document.addEventListener('keydown', (e) => {
                if (STATE.isOpen && e.key === 'Escape') {
                    e.preventDefault();
                    if (typeof e.stopImmediatePropagation === 'function') {
                        e.stopImmediatePropagation();
                    }
                    closeModal();
                }
            });
        }
        return modal;
    }

    function renderCurrentModalIssue() {
        const modal = ensureModalEl();
        const issues = STATE.issues || [];
        const issue = issues[STATE.currentIssueIdx];
        if (!issue) return;
        modal.innerHTML = renderIssueSpreadHtml(issue, STATE.currentIssueIdx, issues.length);
    }

    function openModal(issueIdx, triggerEl) {
        const issues = STATE.issues || [];
        if (issues.length === 0) return;
        STATE.currentIssueIdx = Math.max(0, Math.min(Number(issueIdx) || 0, issues.length - 1));
        STATE.lastTriggerEl = triggerEl || document.activeElement;
        if (!STATE.isOpen) {
            STATE.prevBodyOverflow = document.body.style.overflow || '';
            document.body.style.overflow = 'hidden';
            document.documentElement.classList.add('hn-modal-open');
            document.body.classList.add('hn-modal-open');
        }
        STATE.isOpen = true;
        const modal = ensureModalEl();
        renderCurrentModalIssue();
        modal.hidden = false;
        const closeBtn = document.getElementById('hn-modal-close-btn');
        if (closeBtn && typeof closeBtn.focus === 'function') {
            closeBtn.focus();
        }
    }

    function closeModal() {
        const modal = document.getElementById('wplus-newspaper-modal');
        if (modal) {
            modal.hidden = true;
        }
        if (STATE.isOpen) {
            document.body.style.overflow = STATE.prevBodyOverflow;
            document.documentElement.classList.remove('hn-modal-open');
            document.body.classList.remove('hn-modal-open');
            STATE.isOpen = false;
        }
        if (STATE.lastTriggerEl && typeof STATE.lastTriggerEl.focus === 'function') {
            STATE.lastTriggerEl.focus();
        }
        STATE.lastTriggerEl = null;
    }

    async function fetchIssueListFrom(url) {
        const res = await fetch(url, { cache: 'no-cache' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const json = await res.json();
        return (json && Array.isArray(json.issues)) ? json.issues : [];
    }

    async function fetchIssues() {
        if (Array.isArray(STATE.issues)) {
            return STATE.issues;
        }
        if (STATE.fetchPromise) {
            return STATE.fetchPromise;
        }
        if (typeof fetch !== 'function') {
            STATE.issues = [];
            return STATE.issues;
        }
        STATE.fetchPromise = (async () => {
            for (const url of [DATA_URL, FALLBACK_DATA_URL]) {
                try {
                    const list = await fetchIssueListFrom(url);
                    if (list.length > 0) {
                        STATE.issues = list;
                        return list;
                    }
                } catch (_err) {
                    // 取得失敗または空配列時はフォールバックへ進む
                }
            }
            STATE.issues = [];
            return [];
        })().finally(() => {
            STATE.fetchPromise = null;
        });
        return STATE.fetchPromise;
    }

    function applyCoverToTile(tileEl, issues) {
        if (!tileEl) return;
        const list = Array.isArray(issues) ? issues : [];
        if (list.length === 0) {
            renderFallbackTile(tileEl);
            return;
        }
        STATE.issues = list;
        tileEl.classList.add('hn-cover-ready');
        tileEl.setAttribute('role', 'button');
        tileEl.setAttribute('tabindex', '0');
        tileEl.setAttribute('aria-label', `W+ハイライト新聞 ISSUE ${Number(list[0].issueNumber) || 1} を読む`);
        tileEl.innerHTML = renderCoverHtml(list[0]);

        if (tileEl.dataset.hnBound !== '1') {
            tileEl.dataset.hnBound = '1';
            tileEl.addEventListener('click', () => {
                openModal(0, tileEl);
            });
            tileEl.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openModal(0, tileEl);
                }
            });
        }
    }

    async function mountCover(tileEl, preloadedIssues) {
        if (!tileEl) return;
        if (Array.isArray(preloadedIssues)) {
            applyCoverToTile(tileEl, preloadedIssues);
            return;
        }
        const issues = await fetchIssues();
        applyCoverToTile(tileEl, issues);
    }

    const api = {
        fetchIssues,
        mountCover,
        openModal,
        closeModal,
        escapeHtml,
        renderCardUniform,
        resolveUniformColors,
        renderCoverHtml,
        buildCoverIpadDetailHtml,
        sanitizeSourceText,
        renderIssueSpreadHtml,
        renderCardHtml,
        renderFallbackTile
    };

    globalScope.WPlusHighlightNewspaper = api;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
})(typeof window !== 'undefined' ? window : globalThis);
