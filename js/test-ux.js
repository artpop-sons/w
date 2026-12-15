/**
 * モバイルUX・レイアウト改善コントローラ (js/test-ux.js)
 * 1. アコーディオンメニュー上の「管理人からのメッセージ」ボタンを既存モーダルへ連携
 * 2. HOMEタブなどから選手名をタップして選手詳細へ遷移した際、
 *    #player-profile-card が画面最上部（上23px余白）に来るようスクロール位置を制御
 */
(function initTestUx() {
    'use strict';

    // -------------------------------------------------------------------------
    // 1. アコーディオンメニュー内（用語集の下）の「管理人からのメッセージ」ボタン連携
    // -------------------------------------------------------------------------
    const mobileAdminBtn = document.getElementById('open-admin-msg-btn-mobile');
    if (mobileAdminBtn) {
        mobileAdminBtn.addEventListener('click', () => {
            if (typeof window.closeMobileNavAccordion === 'function') {
                window.closeMobileNavAccordion();
            }
            const origBtn = document.getElementById('open-admin-msg-btn');
            if (origBtn) origBtn.click();
        });
    }

    // -------------------------------------------------------------------------
    // 1b. スマホ幅（<= 640px）では Quick Search をメニュー上のスロットへ移動、
    //     641px 以上（iPad mini / PC）では元の HOME 上部へ戻す
    // -------------------------------------------------------------------------
    const quickSearchEl = document.getElementById('home-quick-search');
    const homeUtilityRow = document.getElementById('home-top-utility-row');
    const mobileSearchSlot = document.getElementById('mobile-nav-search-slot');

    if (quickSearchEl && homeUtilityRow && mobileSearchSlot) {
        const mobileMq = window.matchMedia('(max-width: 640px)');
        const syncQuickSearchPlacement = () => {
            const isMobile = typeof window.isMobileLayout === 'function'
                ? window.isMobileLayout(640)
                : mobileMq.matches;
            if (isMobile) {
                if (quickSearchEl.parentElement !== mobileSearchSlot) {
                    mobileSearchSlot.appendChild(quickSearchEl);
                }
            } else {
                if (quickSearchEl.parentElement !== homeUtilityRow) {
                    homeUtilityRow.appendChild(quickSearchEl);
                }
            }
        };
        syncQuickSearchPlacement();
        if (typeof mobileMq.addEventListener === 'function') {
            mobileMq.addEventListener('change', syncQuickSearchPlacement);
        } else if (typeof mobileMq.addListener === 'function') {
            mobileMq.addListener(syncQuickSearchPlacement);
        }
        window.addEventListener('resize', syncQuickSearchPlacement, { passive: true });
        window.addEventListener('load', syncQuickSearchPlacement);
        window.addEventListener('pageshow', syncQuickSearchPlacement);
    }

    // -------------------------------------------------------------------------
    // 2. 選手名タップ時に #player-profile-card が画面最上部（上22px余白）に来るよう制御
    // -------------------------------------------------------------------------
    const PROFILE_SCROLL_OFFSET_PX = 22;

    function scrollProfileCardToTop() {
        const card = document.getElementById('player-profile-card');
        if (!card) return;
        const rect = card.getBoundingClientRect();
        const currentY = window.pageYOffset || document.documentElement.scrollTop || 0;
        const targetY = Math.max(0, Math.round(currentY + rect.top - PROFILE_SCROLL_OFFSET_PX));
        window.scrollTo(0, targetY);
    }

    if (typeof window.jumpToPlayerDetail === 'function' && !window.jumpToPlayerDetail.__profileTopWrapped) {
        const origJumpToPlayerDetail = window.jumpToPlayerDetail;
        const wrappedJump = function jumpToPlayerDetailWithProfileTop(playerName) {
            // main.js 内の window.scrollTo({ top: 0 }) との競合を防ぐため一時的に抑制
            const origScrollTo = window.scrollTo;
            window.scrollTo = function suppressedScrollTo() { };
            try {
                origJumpToPlayerDetail.call(this, playerName);
            } finally {
                window.scrollTo = origScrollTo;
            }

            // タブ切替・プロフィール描画後のレイアウト確定を待って正確な位置へ即時スクロール
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    scrollProfileCardToTop();
                });
            });
        };
        wrappedJump.__profileTopWrapped = true;
        window.jumpToPlayerDetail = wrappedJump;
    }
})();
