/**
 * W+ App Promotion UI Controller
 * - 初回アクセス時のアプリ紹介モーダル（localStorage による「今後は表示しない」制御）
 * - 画面下部の常設 App Store 誘導バナー（localStorage による×押下後の永続非表示制御）
 * - iOSネイティブアプリ内（body.capacitor-ios-app 等）では自動的に無効化
 */
(function () {
    'use strict';

    /* ======================================================================
       App Store URL 設定（正式リリース時にここを差し替えるだけで全ボタンへ反映）
       ====================================================================== */
    var APP_STORE_URLS = {
        wplus: 'https://apps.apple.com/jp/app/id6846984143',
        kuu: 'https://apps.apple.com/jp/app/id6846969262',
        avant: 'https://apps.apple.com/jp/app/id6846962344'
    };

    var APP_LABELS = {
        wplus: 'W+',
        kuu: 'Kuu',
        avant: 'avant -アヴァン'
    };

    var STORAGE_KEY_MODAL_HIDE = 'wplus_hide_app_modal';
    var STORAGE_KEY_BANNER_HIDE = 'wplus_hide_bottom_banner';

    function isNativeAppContext() {
        try {
            if (document.body && document.body.classList.contains('capacitor-ios-app')) {
                return true;
            }
            if (window.Capacitor) {
                return true;
            }
            if (window.location && window.location.protocol === 'wleague-app:') {
                return true;
            }
            if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.wleagueNative) {
                return true;
            }
        } catch (_) {
            // ignore
        }
        return false;
    }

    function safeGetStorage(storage, key) {
        try {
            return storage.getItem(key);
        } catch (_) {
            return null;
        }
    }

    function safeSetStorage(storage, key, value) {
        try {
            storage.setItem(key, value);
        } catch (_) {
            // プライベートブラウズ等で保存不可の場合は無視
        }
    }

    function safeRemoveStorage(storage, key) {
        try {
            storage.removeItem(key);
        } catch (_) {
            // ignore
        }
    }

    var toastTimer = null;
    function showToast(message) {
        var toastEl = document.getElementById('app-promo-toast');
        if (!toastEl) return;
        toastEl.textContent = message;
        toastEl.classList.add('is-visible');
        if (toastTimer) {
            clearTimeout(toastTimer);
        }
        toastTimer = setTimeout(function () {
            toastEl.classList.remove('is-visible');
        }, 2600);
    }

    function bindStoreLinks() {
        var links = document.querySelectorAll('[data-store-app]');
        links.forEach(function (link) {
            var appKey = link.getAttribute('data-store-app');
            var configuredUrl = (APP_STORE_URLS[appKey] || '').trim();
            var fallbackUrl = (link.getAttribute('data-store-url') || '').trim();
            var finalUrl = (configuredUrl && configuredUrl !== '#')
                ? configuredUrl
                : (fallbackUrl && fallbackUrl !== '#' ? fallbackUrl : '#');

            link.setAttribute('href', finalUrl);
            if (finalUrl !== '#') {
                link.setAttribute('target', '_blank');
                link.setAttribute('rel', 'noopener noreferrer');
            } else {
                link.removeAttribute('target');
                link.removeAttribute('rel');
            }

            link.addEventListener('click', function (e) {
                var currentHref = link.getAttribute('href');
                if (!currentHref || currentHref === '#') {
                    e.preventDefault();
                    var label = APP_LABELS[appKey] || 'アプリ';
                    showToast(label + ' の App Store ページは現在準備中です');
                }
            });
        });
    }

    function initAppPromo() {
        var backdrop = document.getElementById('app-promo-modal-backdrop');
        var banner = document.getElementById('app-promo-bottom-banner');
        var footerBadgeWrap = document.getElementById('app-promo-footer-badge-wrap');
        if (!backdrop && !banner && !footerBadgeWrap) return;

        // iOSアプリ内ではモーダル・バナー・フッターのApp Storeバッジをすべて非表示のまま終了
        if (isNativeAppContext()) {
            if (backdrop) backdrop.hidden = true;
            if (banner) banner.hidden = true;
            if (footerBadgeWrap) footerBadgeWrap.hidden = true;
            document.body.classList.remove('has-app-promo-banner');
            return;
        }

        bindStoreLinks();

        var checkbox = document.getElementById('app-promo-dont-show');
        var closeIconBtn = document.getElementById('app-promo-modal-close-icon');
        var closeFooterBtn = document.getElementById('app-promo-modal-close-btn');
        var bannerCloseBtn = document.getElementById('app-promo-banner-close');
        var desktopVideo = document.getElementById('app-promo-quiz-video-desktop');
        var mobileVideo = document.getElementById('app-promo-quiz-video-mobile');

        var isModalOpen = false;
        var modalCloseTimer = null;

        function isSmallViewport() {
            if (typeof window.isMobileLayout === 'function') {
                return window.isMobileLayout(560);
            }
            return window.matchMedia && window.matchMedia('(max-width: 560px)').matches;
        }

        function syncVideoPlayback(shouldPlay) {
            var useMobile = isSmallViewport();
            var activeVideo = useMobile ? mobileVideo : desktopVideo;
            var inactiveVideo = useMobile ? desktopVideo : mobileVideo;

            try {
                if (inactiveVideo) {
                    inactiveVideo.pause();
                }
                if (activeVideo) {
                    if (shouldPlay && activeVideo.offsetParent !== null) {
                        var p = activeVideo.play();
                        if (p && typeof p.catch === 'function') {
                            p.catch(function () { /* autoplay blocked */ });
                        }
                    } else {
                        activeVideo.pause();
                    }
                }
            } catch (_) {
                // ignore
            }
        }

        function openModal() {
            if (!backdrop || isNativeAppContext()) return;
            if (modalCloseTimer) {
                clearTimeout(modalCloseTimer);
                modalCloseTimer = null;
            }
            backdrop.hidden = false;
            backdrop.setAttribute('aria-hidden', 'false');
            document.body.classList.add('app-promo-modal-open');
            isModalOpen = true;
            requestAnimationFrame(function () {
                requestAnimationFrame(function () {
                    backdrop.classList.add('is-open');
                    syncVideoPlayback(true);
                });
            });
        }

        function closeModal() {
            if (!backdrop || !isModalOpen) return;
            if (checkbox && checkbox.checked) {
                safeSetStorage(window.localStorage, STORAGE_KEY_MODAL_HIDE, 'true');
            }
            isModalOpen = false;
            syncVideoPlayback(false);
            backdrop.classList.remove('is-open');
            backdrop.setAttribute('aria-hidden', 'true');
            document.body.classList.remove('app-promo-modal-open');

            modalCloseTimer = setTimeout(function () {
                if (!isModalOpen) {
                    backdrop.hidden = true;
                }
            }, 280);
        }

        function showBanner() {
            if (!banner || isNativeAppContext()) return;
            banner.hidden = false;
            banner.classList.remove('is-closing');
            document.body.classList.add('has-app-promo-banner');
            if (footerBadgeWrap) {
                footerBadgeWrap.hidden = true;
            }
        }

        function hideBannerPermanently() {
            if (!banner) return;
            safeSetStorage(window.localStorage, STORAGE_KEY_BANNER_HIDE, 'true');
            banner.classList.add('is-closing');
            document.body.classList.remove('has-app-promo-banner');
            if (footerBadgeWrap && !isNativeAppContext()) {
                footerBadgeWrap.hidden = false;
            }
            setTimeout(function () {
                banner.hidden = true;
                banner.classList.remove('is-closing');
            }, 260);
        }

        // モーダル閉じるイベント
        if (closeIconBtn) {
            closeIconBtn.addEventListener('click', closeModal);
        }
        if (closeFooterBtn) {
            closeFooterBtn.addEventListener('click', closeModal);
        }
        if (backdrop) {
            backdrop.addEventListener('click', function (e) {
                if (e.target === backdrop) {
                    closeModal();
                }
            });
        }
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && isModalOpen) {
                closeModal();
            }
        });

        window.addEventListener('resize', function () {
            if (isModalOpen) {
                syncVideoPlayback(true);
            }
        }, { passive: true });

        // バナー閉じるイベント（×押下で以降は非表示）
        if (bannerCloseBtn) {
            bannerCloseBtn.addEventListener('click', hideBannerPermanently);
        }

        // 初期表示判定：×押下で閉じ済みなら非表示を維持し、フッターバッジを表示
        var hideBannerFlag = safeGetStorage(window.localStorage, STORAGE_KEY_BANNER_HIDE) === 'true';
        if (hideBannerFlag) {
            if (banner) banner.hidden = true;
            document.body.classList.remove('has-app-promo-banner');
            if (footerBadgeWrap) {
                footerBadgeWrap.hidden = false;
            }
        } else {
            showBanner();
        }

        // 初期表示判定：初回アクセス時モーダル
        var hideModal = safeGetStorage(window.localStorage, STORAGE_KEY_MODAL_HIDE) === 'true';
        if (!hideModal && backdrop) {
            setTimeout(function () {
                // 遅延発火時点でも念のためネイティブ判定を再チェック
                if (!isNativeAppContext()) {
                    openModal();
                }
            }, 300);
        }

        // 検証・再表示用API
        window.WPlusAppPromo = {
            urls: APP_STORE_URLS,
            openModal: openModal,
            closeModal: closeModal,
            showBanner: showBanner,
            resetStorage: function () {
                safeRemoveStorage(window.localStorage, STORAGE_KEY_MODAL_HIDE);
                safeRemoveStorage(window.localStorage, STORAGE_KEY_BANNER_HIDE);
                safeRemoveStorage(window.sessionStorage, STORAGE_KEY_BANNER_HIDE);
            }
        };
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initAppPromo);
    } else {
        initAppPromo();
    }
})();
