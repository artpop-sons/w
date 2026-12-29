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
        'ENEOS': 'ENEOS',
        'ＥＮＥＯＳ': 'ENEOS',
        'サンフラワーズ': 'Sunflowers',
        'シャンソン化粧品 シャンソンVマジック': 'Chanson V-Magic',
        'シャンソン化粧品シャンソンVマジック': 'Chanson V-Magic',
        'シャンソン化粧品 シャンソンＶマジック': 'Chanson V-Magic',
        'シャンソン化粧品シャンソンＶマジック': 'Chanson V-Magic',
        'シャンソン化粧品': 'Chanson',
        'シャンソンVマジック': 'Chanson V-Magic',
        'シャンソンＶマジック': 'Chanson V-Magic',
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
        'ＳＭＢＣ ＴＯＫＹＯ ＳＯＬＵＡ': 'SMBC Tokyo Solua',
        'SMBCTOKYOSOLUA': 'SMBC Tokyo Solua',
        'TOKYO SOLUA': 'Tokyo Solua',
        'SMBC': 'SMBC',
        'ＳＭＢＣ': 'SMBC',
        'SOLUA': 'Solua',
        'ＳＯＬＵＡ': 'Solua',
        '東京羽田ヴィッキーズ': 'Tokyo Haneda Vickies',
        '東京羽田': 'Tokyo Haneda',
        'ヴィッキーズ': 'Vickies',
        '山梨クィーンビーズ': 'Yamanashi Queenbees',
        '山梨QB': 'Yamanashi QB',
        'クィーンビーズ': 'Queenbees',
        'プレステージインターナショナル アランマーレ': 'Aranmare Akita',
        'プレステージインターナショナルアランマーレ': 'Aranmare Akita',
        'プレステージ・インターナショナル アランマーレ': 'Aranmare Akita',
        'プレステージ・インターナショナルアランマーレ': 'Aranmare Akita',
        'アランマーレ秋田': 'Aranmare Akita',
        'アランマーレ': 'Aranmare',
        '広島イーグレッツ': 'Hiroshima Eaglets',
        'イーグレッツ': 'Eaglets',
        '三菱電機 コアラーズ': 'Mitsubishi Electric Koalas',
        '三菱電機コアラーズ': 'Mitsubishi Electric Koalas',
        '三菱電機': 'Mitsubishi Electric',
        'コアラーズ': 'Koalas',
        '新潟アルビレックスBBラビッツ': 'Niigata Albirex BB Rabbits',
        '新潟アルビレックスＢＢラビッツ': 'Niigata Albirex BB Rabbits',
        'アルビレックスBBラビッツ': 'Albirex BB Rabbits',
        'アルビレックスＢＢラビッツ': 'Albirex BB Rabbits',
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
        'W+(ダブリュー・プラス)について': 'About W+',
        '更新情報：': 'Updates: ',
        '試合データ：': 'Games: ',
        'ディビジョン:': 'Division:',
        'プレミア': 'Premier',
        'フューチャー': 'Future',
        '全リーグ': 'All Divisions',
        'チーム情報を見る': 'Team Profile',
        '※ 円ゲージはリーグ内相対評価（平均失点は少ないほど高評価）': '* Ring gauge shows relative league standing (lower OPPG ranks higher)',
        'Wリーグ フューチャー': 'W-League Future',
        'Wリーグ': 'W-League',
        'NBAルール': 'NBA Rules',
        '文字サイズ:': 'Text:',
        'フォント:': 'Font:',
        'ライト': 'Light',
        'ダーク': 'Dark',
        '☀️ ライト': '☀️ Light',
        '🌙 ダーク': '🌙 Dark',
        'メニュー': 'Menu',
        '🎯 NBAルール特化分析': 'Heave Rule Lab',
        '📖 EFF・TS％等の用語集はこちら': 'Stats Glossary (EFF / TS% / WIA+)',
        '📖 その他EFFなどの用語集はこちら': 'Stats Glossary (EFF / TS%)',
        '🏠 HOME': 'Home',
        '🌟 試合日程＆見どころ': 'Schedule & Previews',
        '🏆 チーム順位＆個人成績': 'Standings & Leaders',
        '⛹️‍♀️ チーム＆選手プロフィール': 'Teams & Players',
        '記録達成クラブ': 'Career Club',
        '🎬 動画シアター': 'Video Theater',
        '🔗 観戦・公式リンク': 'Watch & Official Links',
        '📘 今日のバスケ1分ルール': 'Daily 1-Min Rule',
        '今日のルールクイズ': 'Daily Rule Quiz',
        'クイズに挑戦': 'Take Quiz',
        '次のクイズを表示': 'Next Quiz',
        'スコアボードを見る→': 'View Scoreboard →',
        'スコア・スタッツを見る →': 'Score & Stats →',
        '詳細・TOP3 →': 'Details & Top 3 →',
        'プレビュー →': 'Preview →',
        '毎日更新': 'Updated Daily',
        'もうすぐ記録達成': 'Milestone Watch',
        'W+ハイライト新聞': 'W+ PRESS',
        'バックナンバー MVP': 'Back Issue MVP',
        'ただいま準備中です': 'Coming Soon',
        'サイトの更新履歴': 'Data Sync Log',
        'ご利用ガイド': 'User Guide',
        '閉じる': 'Close',
        '閉じる ∧': 'Collapse ∧',
        '分析グラフを閉じる': 'Hide Analytics Charts',

        // W+ PRESS（表紙・本紙 定型UI）
        '週末のWリーグ、やさしくおさらい。': 'Weekend W-League, Made Simple.',
        'W+ 貢献内訳データ': 'W+ Impact Breakdown',
        'WIA+ (総合貢献度)': 'WIA+ (Overall Impact)',
        '攻撃権創出 (OR+STL)': 'Extra Poss. (OR+STL)',
        '守備的圧力 (DR+2×Stocks)': 'Def. Stops (DR+2×Stocks)',
        '堅実性 ((P+R+A)/TO)': 'Reliability ((P+R+A)/TO)',
        '創出得点': 'PTS CREATED',
        '接戦決着': 'Close Finish',
        '注目記録': 'Featured Stat',
        '6TH PLAYER #1': 'TOP 6TH PLAYER',

        // HOME 主要セクション・SNS・バナー
        '部門リーダー': 'Category Leaders',
        '今週のバースデー': 'Birthdays This Week',
        '今週のバースデー選手一覧': 'Birthdays This Week',
        '誕生日が近い選手': 'Upcoming Birthdays',
        'おすすめの対戦カード': 'Featured Upcoming Matchups',
        '予習 →': 'Preview →',
        '全試合日程・会場を見る →': 'Full Schedule & Venues →',
        '記録達成カウントダウン': 'Milestone Watch',
        '記録達成おめでとう': 'Milestone Achieved',
        'まもなく達成': 'Upcoming Countdown',
        '記録達成クラブはこちら →': 'View Career Club →',
        'Wリーグ・女子バスケ 最新ニュース': 'Latest W-League & Women\'s Basketball News',
        'すべて': 'All',
        '全員': 'All',
        '🏀 Wリーグ': 'W-League',
        '🏛 Wリーグ公式': 'W-League Official',
        '🇯🇵 日本代表・FIBA': 'Japan NT / FIBA',
        '⭐ 選手関連': 'Players',
        'Wリーグ公式': 'W-League Official',
        '特集': 'Feature',
        'イベント': 'Event',
        'ニュース': 'News',
        'Wリーグ公式トピックス一覧 ↗': 'All W-League Official Topics ↗',
        '動画シアターですべて見る →': 'Watch All in Video Theater →',
        'Wリーグ 公式動画ピックアップ': 'Official Video Highlights',
        '✨ 独自指標 WIA+ (ウィア・プラス)の詳細はこちら': 'What is WIA+?',
        '6位以降のランキングはこちら →': 'View Full Rankings →',
        '一覧を見る →': 'View All →',
        'もっと見る': 'Load More',
        'チーム順位＆個人成績': 'Standings & Leaders',
        'さらに詳しいチーム順位表や全選手の成績はこちら →': 'Explore Full Standings, Rankings & Team Trends →',
        '対象Game': 'Game Date',
        '読込中': 'Loading...',
        '読込中...': 'Loading...',
        '該当なし': 'None',
        'データなし': 'No data',
        '記録なし': 'No records',
        '試合終了': 'Final',
        '試合結果': 'Final Score',
        '対戦プレビュー': 'Matchup Preview',
        '対戦カード予習': 'Matchup Preview',
        'ティップオフ': 'Tipoff',
        '今季直接対戦': 'Head-to-Head',
        'Head-to-Head · 試合タップで詳細へ': 'Head-to-Head · Tap a game for details',
        '今季の直接対戦はまだありません': 'No head-to-head games played this season yet',
        '今季チーム成績 比較': 'Season Team Stats Comparison',
        '今季成績': 'Season Record',
        '今後の直接対戦': 'Upcoming Head-to-Head',
        '観戦チケット ↗': 'Tickets ↗',
        'バスケットLIVE ↗': 'Basket LIVE ↗',
        '詳細 →': 'Details →',
        'ターンオーバーなし': '0 Turnovers',
        'チーム一覧': 'Teams',
        '選手検索': 'Players',
        '公式': 'Official',
        '公式HP ↗': 'Website ↗',
        '公式サイト ↗': 'Website ↗',
        '欠場・不帯同検索': 'Injury / Roster News',
        '入手': 'GET',
        'App Storeで見る': 'View on App Store',
        '今後は表示しない': "Don't show again",

        // 6th Player 用語統一
        'Sixth Player Impact': 'Sixth Player Impact',
        '⚡ 6thプレイヤー（ベンチ出場）活躍ランキング': '6th Player (Bench Impact) Rankings',
        'チームの6thプレイヤー筆頭': 'Top 6th Player',
        'ベンチ出場': 'Bench GP',
        '平均時間': 'MPG',
        'ベンチPPG': 'Bench PPG',
        'ベンチ総得点': 'Bench PTS',
        'ベンチWIA+': 'Bench WIA+',

        // 記録達成クラブ
        '公式戦通算 記録達成クラブ一覧': 'All-Time Career Club Roster',
        '公式戦通算 記録達成クラブ': 'All-Time Career Club',
        'プレーオフ含む': 'Incl. Playoffs',
        'シーズン登録': 'Season Status',
        '選択中ディビジョン': 'Selected Division',
        '全ディビジョン合算': 'All Divisions Combined',
        'レジェンド': 'Legend',
        'エリート': 'Elite',
        '主力': 'Core',
        '到達': 'Milestone',
        '得点': 'Points',
        'アシスト': 'Assists',
        'リバウンド': 'Rebounds',
        '出場試合': 'Games',
        '3P成功': '3PM',
        '3P成功数': '3PM',
        'スティール': 'Steals',
        'ブロック': 'Blocks',
        'FG成功率': 'FG%',
        '3P成功率': '3P%',
        'FT成功率': 'FT%',
        'チーム得点シェア': 'Team PTS Share',
        'チームREBシェア': 'Team REB Share',
        'チームASTシェア': 'Team AST Share',
        'OR割合': 'ORB Share',
        'ベンチ出場': 'Off the Bench',
        '少ないミスで攻撃を組み立て、チームオフェンスを牽引': 'Directed the offense cleanly with minimal turnovers',
        '的確なパスワークで味方の得点を次々と創出': 'Created scoring chances consistently with sharp passing',
        '粘り強いリバウンドでセカンドチャンスと守備を支えた': 'Anchored the glass to fuel second chances and defense',
        '得点とゲームメイクの両面でチームオフェンスを牽引': 'Led the offense as both scorer and playmaker',
        '得点とリバウンドの両輪で攻守に安定した存在感を発揮': 'Delivered two-way impact with scoring and rebounding',
        '勝負どころでの確実な得点力でチームの勝利に貢献': 'Delivered timely scoring to propel the win',
        '勝負どころでの得点力でチームオフェンスを牽引': 'Delivered timely scoring to power the offense',
        'ベンチからの出場で流れを変えチームの勝利に貢献': 'Provided a spark off the bench to propel the win',
        'ベンチからの出場で積極的なプレーを見せ流れを作った': 'Brought energy and momentum off the bench',
        'ミスの少ない堅実なプレーでチームの勝利に貢献': 'Delivered steady, low-turnover play to propel the win',
        'ミスの少ない堅実なプレーでチームを支えた': 'Anchored the team with steady, low-turnover play',
        '攻守にわたる積極的なプレーでチームの勝利に貢献': 'Made aggressive two-way plays to propel the win',
        '攻守にわたる積極的なプレーでチームを牽引': 'Led the team with aggressive two-way play',
        'TO 0（ミスなし）': '0 TO (Clean)',

        // 表ヘッダー・基本スタッツラベル
        '順位': 'Rank',
        'チーム名': 'Team',
        'チーム': 'Team',
        '選手名': 'Player',
        '選手': 'Player',
        '試合': 'GP',
        '試合数': 'GP',
        '勝-敗': 'W-L',
        '勝率': 'Win%',
        '失点': 'OPP PTS',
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
        '観戦・配信': 'Watch / Tickets',
        '開催予定': 'Upcoming',
        '結果集計中': 'Pending',
        '試合中': 'In Progress',
        '前半終了時点スコア': 'Halftime Score',
        '試合終了後に最終スコアへ更新': 'Final score updates after game',
        '平均得点': 'PPG',
        '平均失点': 'OPPG',
        'スターター': 'Starter',
        'ベンチ': 'Bench',
        'ベンチ比': 'Bench %',
        '平均リバウンド': 'RPG',
        '平均出場時間': 'MPG',
        '出場時間': 'MIN',
        '出場分': 'MPG',
        '身長': 'HT',
        '年齡': 'Age',
        '年齢': 'Age',
        'スティール / ブロック': 'STL / BLK',
        'URLをコピー': 'Copy Link',
        'コピーしました': 'Copied',
        'プロフィールを表示': 'Show profile',
        'プロフィールを閉じる': 'Hide profile',
        'Team Highlights': 'Team Highlights',
        'チームハイライト': 'Team Highlights',
        '最新2試合': 'Latest 2 Games',
        '公式YouTube': 'Official YouTube',
        '公式YouTube ↗': 'Official YouTube ↗',
        '全チーム': 'All Teams',
        '表示中': 'Current',
        '該当する選手が見つかりません': 'No matching players found',
        '点': 'pts',
        '分': 'min',
        '守備': 'DEF',
        '創出': 'OFF',
        '通算得点': 'Career PTS',
        '通算リバウンド': 'Career REB',
        '通算アシスト': 'Career AST',
        '通算出場試合': 'Career GP',
        '※ 色付き数値は所属ディビジョンのリーグ平均以上': 'Highlighted values are at or above the division average',
        '最新試合から順に表示しています。★印はスターター（先発出場）、⚡印はNBAルールでクォーター終了間際のヒーブ試投が除外された試合です。': 'Listed from most recent game. ★ = Starter, ⚡ = Heaves excluded under NBA rule.',
        'MATCHDAY LEADERS 受賞歴': 'MATCHDAY LEADERS Awards',
        'カードをタップで当日を表示': 'Tap a card to view that day',
        '暫定': 'Provisional',
        'W+ Original Picks': 'W+ Original Picks',
        '※ W+独自のスタッツ集計による自動選出': '※ Auto-selected via W+ custom stats',
        'W+独自のスタッツ集計による自動選出': 'Auto-selected via W+ custom stats',
        '得点': 'PTS',
        '得点王': 'Top Scorer',
        '3P王': '3PT Leader',
        '守備王': 'Best Defender',
        '6thプレイヤー': 'Best 6th Player',
        'アシスト': 'Playmaker',
        'OR王': 'Second Chance',
        '基本プロフィール・経歴': 'Basic Profile & Career',
        '折りたたむ': 'Show less',
        'ポジション': 'POS',
        'コートネーム': 'Court Name',
        '血液型': 'Blood Type',
        '生年月日': 'Birthdate',
        '出身地': 'Hometown',
        'プレイ歴': 'Career History',
        'ベンチ入り': 'On Bench',
        '途中出場': 'Off Bench',
        '先発': 'Starter',
        '守備': 'Defense',
        'オフェンス': 'Offense',
        'ディフェンス': 'Defense',
        'ベンチ得点': 'Bench PTS',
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
        '総アシスト': 'Total AST',
        '(暫定)': '(Provisional)',
        '公式記録の確定を待っています': 'Waiting for Official Results',
        '対象日の全試合の公式記録が確定次第、MATCHDAY LEADERS を公開します。': 'MATCHDAY LEADERS will be published once official results for all games that day are finalized.',
        '対象日の全試合の公式記録が確定次第、部門リーダー TOP 5 を公開します。': 'Category Leaders TOP 5 will be published once official results for all games that day are finalized.',
    };

    // 属性翻訳辞書（placeholder / aria-label / title / data-tooltip）
    const ATTR_EXACT_EN = {
        // placeholder
        '選手名・コートネーム・チーム名で検索（中黒なしOK）': 'Search players by name, court name, or team...',
        '選手名・背番号・チームで検索...': 'Search by player, #, or team...',
        '選手検索': 'Search players',
        '選手候補': 'Player suggestions',
        '選手名・チームで検索...': 'Search by player or team...',
        '選手名・チーム名・キーワードで検索（例：町田、ルーキー）': 'Search videos by player, team, or keyword...',
        'キーワードでルールを検索（例: トラベリング、8秒、ファウル）': 'Search rules by keyword (e.g. traveling, 8-sec, foul)...',
        'ニックネーム（任意）': 'Nickname (optional)',
        '返信希望の場合のみ入力（任意）': 'Email (optional, only if you want a reply)',
        'ご感想・ご要望・データの誤りなどがあればお気軽にお知らせください': 'Share feedback, requests, or data corrections...',

        // aria-label / title 共通UI
        'HOMEに戻る': 'Back to Home',
        '分析対象のディビジョン（Wリーグ プレミア / フューチャー）を切り替えます': 'Switch division (W-League Premier / Future)',
        '言語切替': 'Language switcher',
        '表示言語を切り替えます（JP：日本語 / EN：English）': 'Switch display language (JP / EN)',
        '日本語 (Japanese)': 'Japanese (日本語)',
        '文字サイズ切替': 'Font size switcher',
        'サイト全体の文字サイズを切り替えます（S：コンパクト / M：標準 / L：大きめ）': 'Adjust text size (S / M / L)',
        '文字サイズ：コンパクト（S）': 'Text size: Small (S)',
        '文字サイズ：標準（M）': 'Text size: Medium (M)',
        '文字サイズ：大きめ（L）': 'Text size: Large (L)',
        '表示テーマ切替': 'Theme switcher',
        'サイト全体の配色を切り替えます（ライト / ダーク）': 'Switch color theme (Light / Dark)',
        'ライトモード': 'Light mode',
        'ダークモード': 'Dark mode',
        '選手クイック検索': 'Player quick search',
        '選手名・コートネーム・チーム名で検索': 'Search by player, court name, or team',
        '検索をクリア': 'Clear search',
        '検索候補': 'Search suggestions',
        'パンくずリスト': 'Breadcrumb',
        '試合スコアボード': 'Game Scoreboard',
        'マッチデーリーダーズ': 'Matchday Leaders',
        'ディビジョン切替': 'Switch division',
        'ディビジョン切り替え': 'Switch division',
        'ディビジョン': 'Division',
        'ニュースカテゴリ': 'News categories',
        'ここだけのオリジナルLeaders': 'W+ Original Leaders',
        'ここだけのオリジナルRanking': 'W+ Original Ranking',
        'ここだけのオリジナル指標': 'W+ Original Metric',
        '第93回 皇后杯 トーナメント表': '93rd Empress\'s Cup Bracket',
        '表示対象ディビジョン': 'Division filter',
        '記録達成クラブ部門': 'Career Club categories',
        'クラブランク凡例': 'Club tier legend',
        'チーム＆選手表示切替': 'Switch Teams / Players view',
        '1分ルールクイズを開く': 'Open 1-Min Rule Quiz',
        '今日の3問': "Today's 3 Quizzes",
        '今日の3問切替': "Switch today's 3 quizzes",
        '今日のバスケ1分ルール 3問一覧': "Today's 3 Rule Quizzes",
        '全45問 攻略進捗': 'All 45 Quizzes Progress',
        'マスター特典切替': 'Switch Rule Master rewards',
        '特集切り替え': 'Switch featured playlist',
        '人気TOP10の種別': 'Top 10 video type',
        '動画カテゴリ': 'Video categories',
        '動画検索': 'Search videos',
        'チーム絞り込み': 'Filter by team',
        '公開年絞り込み': 'Filter by year',
        '並び替え': 'Sort order',
        '登場数が多い選手': 'Frequently featured players',
        '試合データの自動取得・公式訂正の更新履歴を開く': 'Open data sync & official revision log',
        'サイトの更新履歴を確認する': 'View data sync log',
        'ご利用ガイド・注意事項・免責事項を開く': 'Open user guide & disclaimer',
        '更新履歴の絞り込み': 'Filter sync log',
        '更新種別': 'Update type',
        'YouTube 動画プレーヤー': 'YouTube video player',
        '再生 / 一時停止': 'Play / Pause',
        'スロー再生': 'Slow motion (0.5x)',
        '最初から': 'Replay from start',
        '試合詳細サマリー': 'Game summary & box score',
        'ページトップへ戻る': 'Back to top',
        '閉じる': 'Close',
        'バナーを閉じる': 'Close banner',
        'W+ハイライト新聞': 'W+ PRESS',
        'W+ハイライト新聞 本紙': 'W+ PRESS Issue',
        'W+ハイライト新聞を閉じる': 'Close W+ PRESS',
        '今号の小見出し': 'In This Issue',
        'クォーター別ショットスタンプ': 'Shot stamps by quarter',
        '号の切り替え': 'Switch issue',
        '前の号': 'Previous issue',
        '次の号': 'Next issue',
        'チーム紹介を閉じる': 'Close team profile',
        'チームDNAレーダーチャート': 'Team DNA radar chart',
        'コート上の5人 指標切替': 'Switch lineup metric',
        '直近スターター': 'Recent starter',
        'このチームのURLをコピー': 'Copy link to this team',
        'この選手のプロフィールURLをコピー': 'Copy link to this player profile',
        '直近5試合成績': 'Last 5 games form',
        'カレンダーから試合日を選ぶ': 'Pick game date from calendar',
        '試合日切り替え': 'Switch game date',
        '前の試合カードへ': 'Previous games',
        '次の試合カードへ': 'Next games',
        '試合カード一覧': 'Games list',
        '主要部門切り替え': 'Switch stat category',
        'Boxスコア チーム切り替え': 'Switch box score team',
        '前の月': 'Previous month',
        '次の月': 'Next month',
        'カレンダーを閉じる': 'Close calendar',
        '星取表を閉じる': 'Close head-to-head matrix',
        'この試合のスコアボードを開く': 'Open scoreboard for this game',
        'この試合の注目選手': 'Player Spotlight',
        '本日のお誕生日選手': "Today's Birthdays",
        'スマホ用詳細メニュー': 'More daily widgets',
        'ウィジェット位置': 'Carousel slide',
        '暫定データ（公式確定後に更新されます）': 'Provisional data (updated once official stats are finalized)',
        '公式確定後に更新されます': 'Updated once official stats are finalized',

        // スタッツ表 <th> title ツールチップ
        '出場試合数': 'Games Played',
        '先発出場試合数': 'Games Started',
        '出場試合数 (先発数)': 'Games Played (Games Started)',
        '平均出場時間(分)': 'Minutes Per Game',
        '2ポイント成功率': '2-Point FG%',
        '3ポイント成功率': '3-Point FG%',
        'フリースロー成功率': 'Free Throw %',
        '有効フィールドゴール成功率': 'Effective Field Goal %',
        'トゥルーシューティング成功率': 'True Shooting %',
        'オフェンスリバウンド': 'Offensive Rebounds',
        'ディフェンスリバウンド': 'Defensive Rebounds',
        'トータルリバウンド': 'Total Rebounds',
        'ターンオーバー': 'Turnovers',
        '攻撃権創出 (OR + STL)': 'Extra Possessions (OR + STL)',
        '守備的圧力 (DR + 2×(STL+BLK))': 'Defensive Stops (DR + 2×(STL+BLK))',
        '堅実性 ((PTS+TR+AST)/TO)': 'Reliability ((PTS+TR+AST)/TO)',
        'W-League Impact Analytics（BPM 2.0 × PBP 融合スコア）': 'W-League Impact Analytics (BPM 2.0 × PBP Hybrid Score)',
        'ベンチ出場試合の合算スタッツから算出した WIA+（シーズン総合と同基準）': 'Bench WIA+ calculated from games played off the bench'
    };

    // 英語名欠損・語順例外選手の補完（初期フォールバック＋data/player_overrides.json から動的読込）
    const OVERRIDES_URL = 'data/player_overrides.json';
    const DEFAULT_PLAYER_EN = {
        'ブライディー・ケネディー ハポアーティ': 'Bride Kennedy-Hopoate',
        '吉田 眞子': 'Mako Yoshida',
        'サーシャ グッドレット': 'Sasha Goodlett',
        'エミリー マデリーン カタリナ ポッター': 'Emily Madeleine Catharina Potter',
        'オシュリン シャリー ブラウン': 'Oshlynn Sharee Brown',
        'ニコル マーガレット フランソン': 'Nicole Margaret Fransson',
        'プレッチェル レイン アシュテン': 'Ashten Layne Prechtel'
    };
    const DEFAULT_MATCHDAY_SHORT_NAMES = {
        'エミリー マデリーン カタリナ ポッター': 'エミリー・ポッター',
        'オモカロ マリアン アブドゥルカリーム': 'オモカロ・マリアン',
        'ンウォコ マーベラス アダク ビクター': 'ンウォコ マーベラス',
        'ジョシュア ンフォンノボン テミトペ': 'ジョシュア テミトペ',
        'シャノン・ティアラ・フルーカー': 'シャノン・フルーカー',
        'カースティ・マレー・ブラウン': 'カースティ・ブラウン',
        'ニコル マーガレット フランソン': 'ニコル・フランソン',
        'プレッチェル レイン アシュテン': 'プレッチェル レイン',
        'モハメド ファティマトゥ早野夏': 'モハメド 早野夏',
        'イシボ オサエルメ ディバイン': 'イシボ ディバイン',
        'オコンクウォ スーザン アマカ': 'オコンクウォ アマカ',
        'オシュリン シャリー ブラウン': 'オシュリン・ブラウン',
        'フーリング サマンサ ジェーン': 'フーリング サマンサ',
        'シラ ソハナ ファトー ジャ': 'シラ ソハナ',
        'ダラーメ マレム ドイ': 'ダラーメ ドイ',
        'ブライディー・ケネディー ハポアーティ': 'ブライディー・ケネディー'
    };

    function normalizeJpSpaces(s) {
        return String(s || '').trim().replace(/[\s\u3000]+/g, ' ');
    }

    function registerNameVariants(targetMap, jpKey, enVal) {
        const raw = String(jpKey || '').trim();
        const en = String(enVal || '').trim();
        if (!raw || !en) return;
        targetMap[raw] = en;
        const singleSpace = normalizeJpSpaces(raw);
        if (singleSpace) targetMap[singleSpace] = en;
        const noSpace = raw.replace(/[\s\u3000]+/g, '');
        if (noSpace) targetMap[noSpace] = en;
    }

    function buildOverrideMap(rawMap) {
        const next = {};
        Object.keys(DEFAULT_PLAYER_EN).forEach(k => registerNameVariants(next, k, DEFAULT_PLAYER_EN[k]));
        if (rawMap && typeof rawMap === 'object') {
            Object.keys(rawMap).forEach(k => registerNameVariants(next, k, rawMap[k]));
        }
        return next;
    }

    let EXTRA_PLAYER_EN = buildOverrideMap(null);
    let MATCHDAY_SHORT_LINKS = Object.assign({}, DEFAULT_MATCHDAY_SHORT_NAMES);
    let overridesPromise = null;

    // 3. 選手英語名フォーマッタ ('ONODERA YUUNA' -> 'Yuuna Onodera', 'OKOYE MONICA' -> 'Monica Okoye')
    function toTitleCaseWord(w) {
        if (!w) return '';
        if (/^[A-Z0-9]{1,2}\.?$/.test(w)) return w;
        if (w.includes('-')) {
            return w.split('-').map(toTitleCaseWord).join('-');
        }
        return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    }

    function formatPlayerEnName(jpName, rawEn) {
        const normJp = normalizeJpSpaces(jpName);
        if (normJp && EXTRA_PLAYER_EN[normJp]) {
            return EXTRA_PLAYER_EN[normJp];
        }
        const clean = String(rawEn || '').trim().replace(/\s+/g, ' ');
        if (!clean) return '';
        const parts = clean.split(' ').map(toTitleCaseWord);
        // 中黒（・/･）区切りの外国籍選手は元データが First [Middle] Last 順、
        // スペース区切り（日本人・ハーフ・外国籍の「姓 名」登録）は SURNAME GIVEN... 順のため First [Middle] Last へ変換
        const hasMiddleDot = /[・･]/.test(normJp);
        if (parts.length >= 2 && !hasMiddleDot) {
            return [...parts.slice(1), parts[0]].join(' ');
        }
        return parts.join(' ');
    }

    function toShortFirstLastEn(fullEn) {
        const words = String(fullEn || '').trim().split(/\s+/).filter(Boolean);
        if (words.length <= 2) return words.join(' ');
        return `${words[0]} ${words[words.length - 1]}`;
    }

    let PLAYER_MAP = null;
    let PLAYER_SURNAME_MAP = null;

    function buildPlayerMaps() {
        const map = {};
        const surnameCandidates = new Map();
        const addSurname = (jpSur, enLast) => {
            const k = String(jpSur || '').trim();
            const v = String(enLast || '').trim();
            if (!k || !v) return;
            if (!surnameCandidates.has(k)) {
                surnameCandidates.set(k, v);
            }
        };

        const bundle = (window.APP_STATE && window.APP_STATE.bundle) || window.W_LEAGUE_BUNDLE;
        if (bundle) {
            ['premier', 'future'].forEach(div => {
                const list = (bundle[div] && bundle[div].players) || [];
                list.forEach(p => {
                    const jp = String(p['選手名'] || '').trim();
                    const en = formatPlayerEnName(jp, p['英語名']);
                    if (jp && en) {
                        registerNameVariants(map, jp, en);
                        const enWords = en.split(/\s+/);
                        const enLast = enWords[enWords.length - 1] || '';
                        if (/[・･]/.test(jp)) {
                            const dotTail = jp.split(/[・･]/).pop();
                            addSurname(dotTail, enLast);
                        } else {
                            const firstTok = normalizeJpSpaces(jp).split(' ')[0];
                            addSurname(firstTok, enLast);
                        }
                    }
                });
            });
        }

        Object.assign(map, EXTRA_PLAYER_EN);

        // MATCHDAY LEADERS 等の短縮表記（例: 'フーリング サマンサ' -> 'Samantha Fuehring'）も登録
        Object.keys(MATCHDAY_SHORT_LINKS).forEach(fullJp => {
            const shortJp = MATCHDAY_SHORT_LINKS[fullJp];
            const normFull = normalizeJpSpaces(fullJp);
            const fullEn = map[normFull] || map[fullJp];
            if (shortJp && fullEn) {
                registerNameVariants(map, shortJp, toShortFirstLastEn(fullEn));
            }
        });

        const sMap = {};
        surnameCandidates.forEach((v, k) => { sMap[k] = v; });
        PLAYER_MAP = map;
        PLAYER_SURNAME_MAP = sMap;
    }

    function getPlayerEnMap() {
        if (!PLAYER_MAP) buildPlayerMaps();
        return PLAYER_MAP;
    }

    function getPlayerSurnameEnMap() {
        if (!PLAYER_SURNAME_MAP) buildPlayerMaps();
        return PLAYER_SURNAME_MAP;
    }

    function loadPlayerOverrides(forceReload = false) {
        if (!forceReload && overridesPromise) return overridesPromise;
        if (typeof fetch !== 'function') return Promise.resolve(EXTRA_PLAYER_EN);
        overridesPromise = fetch(OVERRIDES_URL, { cache: forceReload ? 'reload' : 'no-cache' })
            .then(res => (res && res.ok ? res.json() : null))
            .then(data => {
                if (!data || typeof data !== 'object' || Array.isArray(data)) return EXTRA_PLAYER_EN;
                const rawMap = (data.en_names && typeof data.en_names === 'object' && !Array.isArray(data.en_names))
                    ? data.en_names
                    : null;
                if (data.matchday_short_names && typeof data.matchday_short_names === 'object' && !Array.isArray(data.matchday_short_names)) {
                    MATCHDAY_SHORT_LINKS = Object.assign({}, DEFAULT_MATCHDAY_SHORT_NAMES, data.matchday_short_names);
                }
                EXTRA_PLAYER_EN = buildOverrideMap(rawMap);
                PLAYER_MAP = null;
                PLAYER_SURNAME_MAP = null;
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
        PLAYER_SURNAME_MAP = null;
        overridesPromise = null;
        if (typeof document !== 'undefined' && document.body && document.body.classList.contains('lang-en')) {
            return loadPlayerOverrides(true);
        }
        return Promise.resolve(EXTRA_PLAYER_EN);
    }
    window.resetI18nPlayerOverridesCache = resetPlayerOverridesCache;

    const DOW_EN_MAP = {
        '月': 'Mon', '火': 'Tue', '水': 'Wed', '木': 'Thu',
        '金': 'Fri', '土': 'Sat', '日': 'Sun'
    };

    function replaceDowParens(str) {
        return String(str || '').replace(/[（(]([月火水木金土日])[）)]/g, (_, d) => `(${DOW_EN_MAP[d] || d})`);
    }

    function formatManViewsEn(manNum) {
        const total = Number(manNum) * 10000;
        if (!Number.isFinite(total) || total < 0) return String(manNum);
        if (total >= 1000000) {
            return `${Number((total / 1000000).toFixed(1))}M`;
        }
        const k = total / 1000;
        return `${k >= 100 ? Math.round(k) : Number(k.toFixed(1))}K`;
    }

    function normalizeFullWidthAscii(s) {
        return String(s || '').replace(/[Ａ-Ｚａ-ｚ０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
    }

    function translateEntityName(raw, allowSurname = false) {
        const norm = normalizeJpSpaces(raw);
        if (!norm) return '';
        const normAscii = normalizeFullWidthAscii(norm);
        const pMap = getPlayerEnMap();
        if (pMap[norm]) return pMap[norm];
        if (TEAM_EXACT_EN[norm]) return TEAM_EXACT_EN[norm];
        if (TEAM_EXACT_EN[normAscii]) return TEAM_EXACT_EN[normAscii];
        if (allowSurname) {
            const sMap = getPlayerSurnameEnMap();
            if (sMap[norm]) return sMap[norm];
        }
        return norm;
    }

    // 4. パターン辞書（動的ラベル用）
    function translatePatternText(text) {
        let m;
        if ((m = text.match(/^[（(]([月火水木金土日])[）)]$/))) {
            return `(${DOW_EN_MAP[m[1]] || m[1]})`;
        }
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
            const span = replaceDowParens(m[3]).replace(/〜/g, '–');
            return `${divEn} Wk ${m[2]} · ${span} (${m[4]} matchups)`;
        }
        if ((m = text.match(/^一覧\((\d+)\)$/))) {
            return `All (${m[1]})`;
        }
        if ((m = text.match(/^全15チーム・前2日〜後7日\s*\((\d+)名\)$/))) {
            return `All 15 Teams · -2d to +7d (${m[1]})`;
        }
        if ((m = text.match(/^他(\d+)名を見る\s*→$/))) {
            return `See ${m[1]} more →`;
        }
        if ((m = text.match(/^(?:\+|ほか)(\d+)名$/))) {
            return `+${m[1]} more`;
        }
        if ((m = text.match(/^(\d+)点差$/))) {
            return `${m[1]}-pt margin`;
        }
        if ((m = text.match(/^⚔️\s*対戦予習$/))) {
            return 'Preview';
        }
        if ((m = text.match(/^最終更新[:：]\s*(.+)$/))) {
            return `Updated: ${replaceDowParens(m[1])}`;
        }
        if ((m = text.match(/^分析グラフを表示する[（(](\d+)[）)]$/))) {
            return `Show Analytics Charts (${m[1]})`;
        }
        if ((m = text.match(/^他(\d+)試合をすべて見る\s*∨$/))) {
            const n = Number(m[1]);
            return `Show all ${n} more ${n === 1 ? 'game' : 'games'} ∨`;
        }
        if ((m = text.match(/^(\d{4}\/\d{2}\/\d{2})\s*\|\s*(\d{1,2})時(\d{2})分開始予定$/))) {
            return `${m[1]} | ${m[2]}:${m[3]}`;
        }
        if ((m = text.match(/^(\d{4}\/\d{2}\/\d{2})\s*\|\s*(\d{1,2})時開始予定$/))) {
            return `${m[1]} | ${m[2]}:00`;
        }
        if ((m = text.match(/^(\d{1,2})時(\d{2})分開始予定$/))) {
            return `${m[1]}:${m[2]}`;
        }
        if ((m = text.match(/^(\d{1,2})時開始予定$/))) {
            return `${m[1]}:00`;
        }

        // 再生回数・経過年数
        if ((m = text.match(/^([\d.]+)\s*万回(?:再生)?$/))) {
            return `${formatManViewsEn(m[1])} views`;
        }
        if ((m = text.match(/^([\d,]+)\s*回(?:再生)?$/))) {
            return `${m[1]} views`;
        }
        if ((m = text.match(/^(\d+)\s*年前$/))) {
            return `${m[1]}y ago`;
        }
        if ((m = text.match(/^全\s*([\d,]+)\s*本$/))) {
            return `${m[1]} videos`;
        }
        if ((m = text.match(/^全期間[（(]([\d,]+)本[）)]$/))) {
            return `All Time (${m[1]})`;
        }
        if ((m = text.match(/^(\d{4})年[（(]([\d,]+)本[）)]$/))) {
            return `${m[1]} (${m[2]})`;
        }

        // 試合数・日付＋曜日
        if (text === '1試合') {
            return 'Single Game';
        }
        if ((m = text.match(/^全(\d+)試合$/))) {
            const n = Number(m[1]);
            return n === 1 ? '1 Game' : `${n} Games`;
        }
        if ((m = text.match(/^(\d+)試合$/))) {
            const n = Number(m[1]);
            return n === 1 ? '1 Game' : `${n} Games`;
        }
        if ((m = text.match(/^(\d{1,4}[./]\d{1,2}(?:[./]\d{1,2})?)\s*[（(]([月火水木金土日])[）)]$/))) {
            return `${m[1]} (${DOW_EN_MAP[m[2]] || m[2]})`;
        }
        if ((m = text.match(/^(\d{1,2}\/\d{1,2})\s*[（(]([月火水木金土日])[）)]\s*更新$/))) {
            return `Updated ${m[1]} (${DOW_EN_MAP[m[2]] || m[2]})`;
        }
        if ((m = text.match(/^(\d{1,2}\/\d{1,2})\s*(?:[（(]([月火水木金土日])[）)])?\s*迄$/))) {
            const dowPart = m[2] ? ` (${DOW_EN_MAP[m[2]] || m[2]})` : '';
            return `thru ${m[1]}${dowPart}`;
        }
        if ((m = text.match(/^\((\d+)\/(\d+)試合\)$/))) {
            return `(${m[1]}/${m[2]} Games)`;
        }
        if ((m = text.match(/^(\d{4}\/\d{1,2}\/\d{1,2})[（(]([月火水木金土日])[）)]\s+(.+)$/))) {
            return `${m[1]} (${DOW_EN_MAP[m[2]] || m[2]}) ${m[3]}`;
        }
        if ((m = text.match(/^(\d{4}\.\d{1,2}\.\d{1,2})[（(]([月火水木金土日])[）)]\s+第(\d+)週$/))) {
            return `${m[1]} (${DOW_EN_MAP[m[2]] || m[2]}) Wk ${m[3]}`;
        }
        if ((m = text.match(/^(\d{4}\.\d{1,2}\.\d{1,2})[（(]([月火水木金土日])[）)]\s+全(\d+)試合$/))) {
            const n = Number(m[3]);
            return `${m[1]} (${DOW_EN_MAP[m[2]] || m[2]}) · ${n === 1 ? '1 Game' : `${n} Games`}`;
        }
        if ((m = text.match(/^(?:第(\d+)週\s*·\s*)?(\d{1,2}\/\d{1,2})\s*(?:[（(]([月火水木金土日])[）)])?\s+(\d+)試合$/))) {
            const wk = m[1] ? `Wk ${m[1]} · ` : '';
            const dow = m[3] ? ` (${DOW_EN_MAP[m[3]] || m[3]})` : '';
            const n = Number(m[4]);
            return `${wk}${m[2]}${dow} · ${n === 1 ? '1 Game' : `${n} Games`}`;
        }

        // W+ PRESS 表紙・本紙 定型パターン
        if ((m = text.match(/^ISSUE\s*(\d+)\s*を読む$/i))) {
            return `READ ISSUE ${m[1]}`;
        }
        if ((m = text.match(/^(\d{4}\.\d{2}\.\d{2})\s+1試合(?:\s*\/\s*6thプレイヤー(?:(\d+)位)?)?$/))) {
            if (m[2]) return `${m[1]} · Single Game / #${m[2]} 6th Player`;
            if (text.includes('6thプレイヤー')) return `${m[1]} · Single Game / 6th Player`;
            return `${m[1]} · Single Game`;
        }
        if ((m = text.match(/^(\d{4}\.\d{2}\.\d{2})\s+延長戦$/))) {
            return `${m[1]} · Overtime`;
        }
        if ((m = text.match(/^([\d./-]+)\s+節集計$/))) {
            return `${m[1]} · Round Summary`;
        }
        if ((m = text.match(/^(\d{4}-\d{2})\s*シーズン累計[（(](.+?)時点[）)]$/))) {
            return `${m[1]} Season (thru ${m[2]})`;
        }
        if ((m = text.match(/^(\d{1,2}\/\d{1,2})\s*時点$/))) {
            return `As of ${m[1]}`;
        }
        if ((m = text.match(/^(\d{1,2}:\d{2})\s*記録$/))) {
            return `Recorded ${m[1]}`;
        }
        if ((m = text.match(/^(.+?)\s+主力5人$/))) {
            return `${translateEntityName(m[1])} Top-5 Rotation`;
        }
        if ((m = text.match(/^TOP5シェア\s*([\d.]+)%$/i))) {
            return `Top-5 Share ${m[1]}%`;
        }
        if ((m = text.match(/^最小点差\s*(\d+)点差$/))) {
            return `Smallest Margin: ${m[1]} PTS`;
        }
        if ((m = text.match(/^両軍計\s*(\d+(?:\.\d+)?)得点$/))) {
            return `Total ${m[1]} PTS`;
        }
        if ((m = text.match(/^延長計\s*(\d+(?:\.\d+)?)得点$/))) {
            return `OT Total ${m[1]} PTS`;
        }
        if ((m = text.match(/^5点差以内\s*(\d+)試合$/))) {
            const n = Number(m[1]);
            return `${n} Close ${n === 1 ? 'Game' : 'Games'} (≤5)`;
        }
        if ((m = text.match(/^延長戦\s*(\d+)試合$/))) {
            const n = Number(m[1]);
            return `${n} OT ${n === 1 ? 'Game' : 'Games'}`;
        }
        if ((m = text.match(/^公式戦\s*(\d+)試合$/))) {
            const n = Number(m[1]);
            return `${n} ${n === 1 ? 'Game' : 'Games'}`;
        }
        if ((m = text.match(/^創出\s*(\d+)得点\s*\((\d+)\s*AST\)$/))) {
            return `${m[1]} PTS Created (${m[2]} AST)`;
        }
        if ((m = text.match(/^途中出場\s*WIA\+\s*([\d.]+)\s*\((\d+)位\)$/))) {
            return `Bench WIA+ ${m[1]} (#${m[2]})`;
        }
        if ((m = text.match(/^創出得点の内訳\s*\((.+?)\)$/))) {
            return `Scoring Breakdown (${m[1].replace(/(\d+)PTS/i, '$1 PTS')})`;
        }
        if ((m = text.match(/^SHOT STAMP\s*\((\d+)\s*FGA\s*\/\s*●成功・⊘失敗\)$/))) {
            return `SHOT STAMP (${m[1]} FGA · ● Make / ⊘ Miss)`;
        }
        if ((m = text.match(/^(本人平均|時点平均)\s*([\d.]+)\s*\/\s*リーグ基準\s*([\d.]+)$/))) {
            const prefix = m[1] === '本人平均' ? 'Season Avg' : 'Avg to Date';
            return `${prefix} ${m[2]} / League Base ${m[3]}`;
        }
        if ((m = text.match(/^ベンチ平均\s*WIA\+\s*([\d.]+)\s*\((\d+)\/(\d+)試合\)$/))) {
            return `Bench Avg WIA+ ${m[1]} (${m[2]}/${m[3]} GP)`;
        }
        if ((m = text.match(/^ベンチ平均\s*WIA\+\s*\((プレミア|フューチャー)(?:(\d+)位)?\)$/))) {
            const divEn = m[1] === 'プレミア' ? 'Premier' : 'Future';
            return m[2] ? `Bench Avg WIA+ (${divEn} #${m[2]})` : `Bench Avg WIA+ (${divEn})`;
        }
        if ((m = text.match(/^(\d{1,2}\/\d{1,2})\s+この試合のWIA\+$/))) {
            return `${m[1]} Game WIA+`;
        }
        if ((m = text.match(/^(\d{1,2}\/\d{1,2})\s+守備的圧力$/))) {
            return `${m[1]} Def. Stops`;
        }
        if ((m = text.match(/^リーグ基準\s*([\d.]+)\s*の\s*([\d.]+)倍$/))) {
            return `${m[2]}x League Base (${m[1]})`;
        }
        if ((m = text.match(/^ベンチ出場\s*(\d+)\s*\/\s*(\d+)\s*試合[（(]平均([\d.]+)得点[）)]$/))) {
            return `Off Bench ${m[1]}/${m[2]} GP (${m[3]} PPG)`;
        }
        if ((m = text.match(/^リーグ平均\s*([\d.]+)%[（(]全(\d+)チーム最小[）)]$/))) {
            return `League Avg ${m[1]}% (Lowest of ${m[2]} Teams)`;
        }
        if ((m = text.match(/^(.+?)\s+vs\s+(.+)$/i))) {
            const a = translateEntityName(m[1]);
            const b = translateEntityName(m[2]);
            if (a !== normalizeJpSpaces(m[1]) || b !== normalizeJpSpaces(m[2])) {
                return `${a} vs ${b}`;
            }
        }
        if ((m = text.match(/^(.+?)\s*×\s*(.+?)$/))) {
            const rawA = normalizeJpSpaces(m[1]);
            const rawB = normalizeJpSpaces(m[2]);
            const a = translateEntityName(rawA, true);
            const b = translateEntityName(rawB, true);
            if (a !== rawA && b !== rawB) {
                return `${a} × ${b}`;
            }
        }

        // 「本」「点」「連続成功」などのスタッツ助数詞（"books" 誤訳防止）
        if ((m = text.match(/^(2P|3P|FT|FG)\s*(\d+)本\s*\((\d+)点\s*\/\s*([\d.]+)%\)$/))) {
            return `${m[1]}: ${m[2]} (${m[3]} PTS / ${m[4]}%)`;
        }
        if ((m = text.match(/^(2P|3P|FT|FG)\s*(\d+)本\s*\((\d+)点\)$/))) {
            return `${m[1]}: ${m[2]} (${m[3]} PTS)`;
        }
        if ((m = text.match(/^(\d+)分(?:(\d+)秒)?で(\d+)AST、40分換算([\d.]+)本$/))) {
            return `${m[3]} AST in ${m[1]}:${(m[2] || '00').padStart(2, '0')} (${m[4]} per 40)`;
        }
        if ((m = text.match(/^(\d+)分(?:(\d+)秒)?で(\d+)REB、40分換算([\d.]+)本$/))) {
            return `${m[3]} REB in ${m[1]}:${(m[2] || '00').padStart(2, '0')} (${m[4]} per 40)`;
        }
        if ((m = text.match(/^(\d+)得点・(\d+)アシストのダブルダブル$/))) {
            return `${m[1]} PTS & ${m[2]} AST Double-Double`;
        }
        if ((m = text.match(/^(\d+)得点・(\d+)リバウンドのダブルダブル$/))) {
            return `${m[1]} PTS & ${m[2]} REB Double-Double`;
        }
        if ((m = text.match(/^FG (\d+)\/(\d+)で(\d+)得点（チーム得点の(\d+)%）$/))) {
            return `${m[3]} PTS on ${m[1]}/${m[2]} FG (${m[4]}% of Team PTS)`;
        }
        if ((m = text.match(/^FG (\d+)\/(\d+)で(\d+)得点を記録$/))) {
            return `${m[3]} PTS on ${m[1]}/${m[2]} FG`;
        }
        if ((m = text.match(/^(\d+)得点（チーム得点の(\d+)%）$/))) {
            return `${m[1]} PTS (${m[2]}% of Team PTS)`;
        }
        if ((m = text.match(/^(\d+)得点・(\d+)スティールの攻守で躍動$/))) {
            return `${m[1]} PTS & ${m[2]} STL on both ends`;
        }
        if ((m = text.match(/^(\d+)得点・(\d+)スティールで攻守に存在感$/))) {
            return `${m[1]} PTS & ${m[2]} STL on both ends`;
        }
        if ((m = text.match(/^(\d+)得点でチームを牽引$/))) {
            return `Led the team with ${m[1]} PTS`;
        }
        if ((m = text.match(/^少ないミスと(\d+)分(強)?の出場で試合を支配$/))) {
            return `Controlled the game in ${m[1]}${m[2] ? '+' : ''} MIN with minimal turnovers`;
        }
        if ((m = text.match(/^オフェンスリバウンド(\d+)本を含む働きで流れを引き寄せた$/))) {
            return `Shifted momentum with ${m[1]} offensive rebounds`;
        }
        if ((m = text.match(/^(\d+)スティールの激しい守備からリズムを作り得点を量産$/))) {
            return `Turned ${m[1]} steals into scoring momentum`;
        }
        if ((m = text.match(/^(\d+)スティールの激しい守備と(\d+)ASTで試合を牽引$/))) {
            return `${m[1]} STL defense and ${m[2]} AST led the way`;
        }
        if ((m = text.match(/^(\d+)スティールの守備と(\d+)ASTで勝利に貢献$/))) {
            return `${m[1]} STL and ${m[2]} AST sparked the win`;
        }
        if ((m = text.match(/^(\d+)スティールの激しい守備と(\d+)REBで攻守に奮闘$/))) {
            return `${m[1]} STL defense and ${m[2]} REB on both ends`;
        }
        if ((m = text.match(/^(\d+)スティールの守備と(\d+)REBで勝利に貢献$/))) {
            return `${m[1]} STL and ${m[2]} REB sparked the win`;
        }
        if ((m = text.match(/^(\d+)スティール・(\d+)BLKの堅守で存在感を発揮$/))) {
            return `Anchored the defense with ${m[1]} STL and ${m[2]} BLK`;
        }
        if ((m = text.match(/^(\d+)スティールの激しい守備で流れを引き寄せた$/))) {
            return `Swung momentum with ${m[1]} steals on defense`;
        }
        if ((m = text.match(/^(\d+)スティールの守備から流れを引き寄せ勝利に貢献$/))) {
            return `${m[1]} steals shifted momentum to spark the win`;
        }
        if ((m = text.match(/^(\d+)スティールの激しい守備と(\d+)得点で試合を牽引$/))) {
            return `${m[1]} STL defense and ${m[2]} PTS led the way`;
        }
        if ((m = text.match(/^(\d+)スティールの守備と(\d+)得点で勝利に貢献$/))) {
            return `${m[1]} STL and ${m[2]} PTS sparked the win`;
        }
        if ((m = text.match(/^(\d+)アシストのゲームメイクでチームを牽引$/))) {
            return `Directed the offense with ${m[1]} AST`;
        }
        if ((m = text.match(/^(\d+)アシストのゲームメイクでチームの勝利に貢献$/))) {
            return `Directed the offense with ${m[1]} AST to propel the win`;
        }
        if ((m = text.match(/^(\d+)リバウンドの働きで攻守に粘り強く貢献$/))) {
            return `Contributed on both ends with ${m[1]} REB`;
        }
        if ((m = text.match(/^(\d+)リバウンドの働きで攻守にわたり勝利に貢献$/))) {
            return `Powered the win on both ends with ${m[1]} REB`;
        }
        if ((m = text.match(/^(\d+)ブロックの守備でも存在感を発揮し攻守で貢献$/))) {
            return `Made two-way impact with ${m[1]} blocks on defense`;
        }
        if ((m = text.match(/^(\d+)ブロックの守備の要としても機能し攻守で圧倒$/))) {
            return `Dominated both ends with ${m[1]} blocks and scoring`;
        }
        if ((m = text.match(/^高い決定力（FG (\d+)%）でチームオフェンスを牽引$/))) {
            return `Powered the offense with efficient shooting (${m[1]}% FG)`;
        }
        if ((m = text.match(/^TO (\d+)（A\/TO ([\d.]+)）$/))) {
            return `${m[1]} TO (A/TO ${m[2]})`;
        }
        if ((m = text.match(/^チーム得点シェア (\d+)%$/))) {
            return `Team PTS Share ${m[1]}%`;
        }
        if ((m = text.match(/^REBシェア (\d+)%$/))) {
            return `REB Share ${m[1]}%`;
        }
        if ((m = text.match(/^FG (\d+)\/(\d+)（(\d+)%）$/))) {
            return `FG ${m[1]}/${m[2]} (${m[3]}%)`;
        }
        if ((m = text.match(/^FG成功率 (\d+)%$/))) {
            return `FG% ${m[1]}%`;
        }
        if ((m = text.match(/^出場 (\d+)分(?:(\d+)秒)?$/))) {
            return `${m[1]}:${(m[2] || '00').padStart(2, '0')} MIN`;
        }
        if ((m = text.match(/^vs (.+?) (W|L) (\d+-\d+)$/))) {
            return `vs ${translateEntityName(m[1], true)} ${m[2]} ${m[3]}`;
        }
        if ((m = text.match(/^(\d+)アシストでチームASTの(\d+)%を記録$/))) {
            return `${m[1]} AST (${m[2]}% of Team AST)`;
        }
        if ((m = text.match(/^(\d+)アシスト・(\d+)リバウンドでゲームを牽引$/))) {
            return `${m[1]} AST & ${m[2]} REB`;
        }
        if ((m = text.match(/^(\d+)アシストでゲームを牽引$/))) {
            return `${m[1]} AST`;
        }
        if ((m = text.match(/^(\d+)リバウンド（うちOR (\d+)本）でゴール下を支配$/))) {
            return `${m[1]} REB (${m[2]} ORB)`;
        }
        if ((m = text.match(/^(\d+)リバウンド・(\d+)得点でゴール下を支配$/))) {
            return `${m[1]} REB & ${m[2]} PTS`;
        }
        if ((m = text.match(/^(\d+)得点・(\d+)アシストのダブルダブルを記録$/))) {
            return `${m[1]} PTS & ${m[2]} AST Double-Double`;
        }
        if ((m = text.match(/^(\d+)得点・(\d+)リバウンドのダブルダブルを記録$/))) {
            return `${m[1]} PTS & ${m[2]} REB Double-Double`;
        }
        if ((m = text.match(/^(\d+)得点・(\d+)アシストを記録$/))) {
            return `${m[1]} PTS & ${m[2]} AST`;
        }
        if ((m = text.match(/^(\d+)得点を記録$/))) {
            return `${m[1]} PTS`;
        }
        if ((m = text.match(/^(\d+)得点・(\d+)(REB|AST)$/))) {
            return `${m[1]} PTS · ${m[2]} ${m[3]}`;
        }
        if ((m = text.match(/^(\d+)REB・(\d+)AST$/))) {
            return `${m[1]} REB · ${m[2]} AST`;
        }
        if ((m = text.match(/^(\d+)得点$/))) {
            return `${m[1]} PTS`;
        }
        if ((m = text.match(/^(\d+)\s*\/\s*(\d+)本$/))) {
            return `${m[1]}/${m[2]}`;
        }
        if ((m = text.match(/^(\d+)\s*\/\s*(\d+)点$/))) {
            return `${m[1]}/${m[2]} PTS`;
        }
        if ((m = text.match(/^計(\d+)本$/))) {
            return `${m[1]} total`;
        }
        if ((m = text.match(/^(2P|3P|FT|FG|OR|ORB|DR|DRB|REB|TR|AST|STL|BLK)\s*(\d+)本$/))) {
            return `${m[1]} ${m[2]}`;
        }
        if ((m = text.match(/^(\d+)本目\s*\((.+?)\)$/))) {
            return `Shot #${m[1]} (${m[2]})`;
        }
        if ((m = text.match(/^ヒーブ除外\s*(\d+)本(.*)$/))) {
            return `${m[1]} heaves excluded${m[2]}`;
        }
        if ((m = text.match(/^(\d+)得点\s*\/\s*最長(\d+)(?:本)?連続成功$/))) {
            return `${m[1]} PTS / ${m[2]}-Make Streak`;
        }
        if ((m = text.match(/^最長(\d+)(?:本)?連続成功$/))) {
            return `${m[1]}-Make Streak`;
        }
        if ((m = text.match(/^(\d+(?:\.\d+)?)(?:得点|点)$/))) {
            return `${m[1]} PTS`;
        }
        if ((m = text.match(/^(\d+(?:\.\d+)?)分$/))) {
            return `${m[1]} MIN`;
        }
        if ((m = text.match(/^すべて表示（残り(\d+)名）$/))) {
            return `Show all (+${m[1]})`;
        }
        if ((m = text.match(/^リーグ(\d+)位$/))) {
            return `League #${m[1]}`;
        }
        if ((m = text.match(/^あと([\d,]+)(点|本|試合)$/))) {
            const unitEn = m[2] === '点' ? 'PTS' : (m[2] === '試合' ? 'GP' : '');
            return `${m[1]}${unitEn ? ' ' + unitEn : ''} left`;
        }
        if ((m = text.match(/^([\d,]+)\s*\/\s*([\d,]+)(点|本|試合)$/))) {
            const unitEn = m[3] === '点' ? 'PTS' : (m[3] === '試合' ? 'GP' : '');
            return `${m[1]} / ${m[2]}${unitEn ? ' ' + unitEn : ''}`;
        }
        if ((m = text.match(/^全(\d+)日$/))) {
            return `${m[1]} ${Number(m[1]) === 1 ? 'Day' : 'Days'}`;
        }
        if ((m = text.match(/^(\d+)日$/))) {
            return `${m[1]} ${Number(m[1]) === 1 ? 'Day' : 'Days'}`;
        }
        if ((m = text.match(/^(\d+)回$/))) {
            return `${m[1]}x`;
        }
        if ((m = text.match(/^(\d+)部門$/))) {
            return `${m[1]} ${Number(m[1]) === 1 ? 'Category' : 'Categories'}`;
        }
        if ((m = text.match(/^OR\s*(\d+)本$/))) {
            return `${m[1]} ORB`;
        }
        if ((m = text.match(/^全チーム\s*[（(](\d+)[）)]$/))) {
            return `All Teams (${m[1]})`;
        }
        if ((m = text.match(/^最新(\d+)試合$/))) {
            return `Latest ${m[1]} ${Number(m[1]) === 1 ? 'game' : 'games'}`;
        }

        return null;
    }

    // 5. 単一テキストを自前辞書で変換（ヒットしなければ null）
    function lookupExactOrPattern(rawText, allowSurname = false) {
        const trimmed = String(rawText || '').trim();
        if (!trimmed) return null;
        const norm = normalizeJpSpaces(trimmed);
        const normAscii = normalizeFullWidthAscii(norm);
        const pMap = getPlayerEnMap();
        if (pMap[trimmed]) return pMap[trimmed];
        if (pMap[norm]) return pMap[norm];
        if (TEAM_EXACT_EN[trimmed]) return TEAM_EXACT_EN[trimmed];
        if (TEAM_EXACT_EN[norm]) return TEAM_EXACT_EN[norm];
        if (TEAM_EXACT_EN[normAscii]) return TEAM_EXACT_EN[normAscii];
        if (UI_EXACT_EN[trimmed]) return UI_EXACT_EN[trimmed];
        if (UI_EXACT_EN[norm]) return UI_EXACT_EN[norm];
        const pat = translatePatternText(norm);
        if (pat) return pat;
        if (allowSurname) {
            const sMap = getPlayerSurnameEnMap();
            if (sMap[norm]) return sMap[norm];
        }
        return null;
    }

    function translateAttrValue(rawVal) {
        const trimmed = String(rawVal || '').trim();
        if (!trimmed) return null;
        const norm = normalizeJpSpaces(trimmed);
        if (ATTR_EXACT_EN[trimmed]) return ATTR_EXACT_EN[trimmed];
        if (ATTR_EXACT_EN[norm]) return ATTR_EXACT_EN[norm];

        let m;
        if ((m = norm.match(/^W\+ハイライト新聞\s+ISSUE\s*(\d+)\s*を読む$/))) {
            return `Read W+ PRESS ISSUE ${m[1]}`;
        }
        if ((m = norm.match(/^#([^\s]+)\s+(.+?)\s*\((.+?)\)\s*の選手詳細を見る$/))) {
            const metricEn = lookupExactOrPattern(m[3]) || m[3];
            return `View profile: #${m[1]} ${translateEntityName(m[2], true)} (${metricEn})`;
        }
        if ((m = norm.match(/^#([^\s]+)\s+(.+?)\s*の選手詳細を見る$/))) {
            return `View profile: #${m[1]} ${translateEntityName(m[2], true)}`;
        }
        if ((m = norm.match(/^(.+?)\s*[（(](.+?)[）)]\s*の(?:個人詳細|選手詳細)を見る$/))) {
            return `View profile: ${translateEntityName(m[1], true)} (${translateEntityName(m[2])})`;
        }
        if ((m = norm.match(/^(.+?)\s*の(?:選手詳細|個人詳細|選手プロフィール)を見る$/))) {
            return `View profile: ${translateEntityName(m[1], true)}`;
        }
        if ((m = norm.match(/^(.+?)選手のプロフィール＆成績を見る$/))) {
            return `View profile & stats: ${translateEntityName(m[1], true)}`;
        }
        if ((m = norm.match(/^(.+?)\s*選手の個人詳細スタッツを開く$/))) {
            return `View detailed stats: ${translateEntityName(m[1], true)}`;
        }
        if ((m = norm.match(/^(.+?)\s*の試合スコアボードを開く$/))) {
            return `Open game scoreboard: ${translateEntityName(m[1], true)}`;
        }
        if ((m = norm.match(/^(.+?)\s*のチーム(?:紹介を見る|情報＆選手名鑑を開く)$/))) {
            return `View team profile: ${translateEntityName(m[1])}`;
        }
        if ((m = norm.match(/^(.+?)\s*対\s*(.+?)\s*の試合詳細を開く$/))) {
            return `Open game details: ${translateEntityName(m[1])} vs ${translateEntityName(m[2])}`;
        }
        if ((m = norm.match(/^(.+?)\s*の動画で絞り込む$/))) {
            return `Filter videos by ${translateEntityName(m[1])}`;
        }
        if ((m = norm.match(/^(.+?)\s*を再生$/))) {
            return `Play: ${m[1]}`;
        }
        if ((m = norm.match(/^(.+?)\s+公式(X|Instagram|TikTok|サイト)$/))) {
            const kind = m[2] === 'サイト' ? 'Website' : m[2];
            return `${translateEntityName(m[1])} Official ${kind}`;
        }
        if ((m = norm.match(/^(.+?)\s*の欠場・不帯同情報をX最新順で検索$/))) {
            return `Search latest injury / roster updates on X for ${translateEntityName(m[1])}`;
        }

        return lookupExactOrPattern(norm);
    }

    const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'PATH', 'IFRAME']);
    const SPLIT_NAME_SELECTOR = '.hn-marker-hl, .hn-duo-player-name, .hn-on-subject-name, .ma-mvp-name, .ma-winner-name';
    const SURNAME_SCOPED_SELECTOR = '.hn-cover-index-player, .twp-mini-sp-surname, .twp-mvp-surname, .tp-chip-name, .tp-leader-name, .tp-leader-pair-btn';
    const TRANSLATABLE_ATTRS = [
        { attr: 'placeholder', origKey: 'i18nOrigPh', appliedKey: 'i18nAppliedPh' },
        { attr: 'aria-label', origKey: 'i18nOrigAria', appliedKey: 'i18nAppliedAria' },
        { attr: 'title', origKey: 'i18nOrigTitle', appliedKey: 'i18nAppliedTitle' },
        { attr: 'data-tooltip', origKey: 'i18nOrigTooltip', appliedKey: 'i18nAppliedTooltip' }
    ];

    function shouldSkipNode(el) {
        if (!el || el.nodeType !== 1) return true;
        if (SKIP_TAGS.has(String(el.tagName || '').toUpperCase())) return true;
        if (el.id === 'google_translate_element') return true;
        if (el.closest && el.closest('#google_translate_element')) return true;
        if (el.classList && (el.classList.contains('lang-toggle') || el.classList.contains('font-size-toggle'))) return true;
        return false;
    }

    function markNotranslate(el) {
        if (!el || !el.classList) return;
        if (!el.classList.contains('notranslate')) {
            el.dataset.i18nAddedNotranslate = '1';
            el.classList.add('notranslate');
        }
        if (el.getAttribute('translate') !== 'no') {
            el.dataset.i18nAddedTranslateAttr = '1';
            el.setAttribute('translate', 'no');
        }
    }

    function unmarkNotranslate(el) {
        if (!el || !el.classList) return;
        if (el.dataset.i18nAddedNotranslate === '1') {
            el.classList.remove('notranslate');
            delete el.dataset.i18nAddedNotranslate;
        }
        if (el.dataset.i18nAddedTranslateAttr === '1') {
            el.removeAttribute('translate');
            delete el.dataset.i18nAddedTranslateAttr;
        }
    }

    function isSplitTokenContainer(el) {
        if (!el || el.children.length === 0) return false;
        if (el.matches && el.matches(SPLIT_NAME_SELECTOR)) return true;
        for (let i = 0; i < el.children.length; i++) {
            const ch = el.children[i];
            if (!ch.classList || (!ch.classList.contains('hn-nowrap-chunk') && !ch.classList.contains('ma-name-tok'))) {
                return false;
            }
        }
        return true;
    }

    function applyAttributesToElement(el) {
        if (!el || !el.hasAttribute) return;
        if (el.id === 'home-quick-search-input') {
            const cur = el.getAttribute('placeholder') || '';
            const targetEn = 'Search players by name, team, or school... (e.g. Machida / Fujitsu)';
            if (cur && cur !== targetEn) {
                el.dataset.i18nOrigPh = cur;
                el.dataset.i18nAppliedPh = targetEn;
                el.setAttribute('placeholder', targetEn);
            }
        }
        for (let k = 0; k < TRANSLATABLE_ATTRS.length; k++) {
            const spec = TRANSLATABLE_ATTRS[k];
            if (el.id === 'home-quick-search-input' && spec.attr === 'placeholder') continue;
            if (!el.hasAttribute(spec.attr)) continue;
            const curVal = el.getAttribute(spec.attr);
            if (!curVal || curVal === el.dataset[spec.appliedKey]) continue;
            const hit = translateAttrValue(curVal);
            if (hit && hit !== curVal.trim()) {
                el.dataset[spec.origKey] = curVal;
                el.dataset[spec.appliedKey] = hit;
                el.setAttribute(spec.attr, hit);
            }
        }
    }

    let origDocTitle = null;
    function applyDocumentTitleEn() {
        if (typeof document === 'undefined' || !document.title) return;
        const hit = lookupExactOrPattern(document.title);
        if (hit && hit !== document.title.trim()) {
            if (origDocTitle === null) origDocTitle = document.title;
            document.title = hit;
        }
    }

    // 6. DOMへ自前辞書＋notranslateを適用
    function applyDictionaryToSubtree(root) {
        if (!root) return;

        const elements = root.nodeType === 1 ? [root, ...root.querySelectorAll('*')] : [];
        for (let i = 0; i < elements.length; i++) {
            const el = elements[i];
            applyAttributesToElement(el);
            if (shouldSkipNode(el)) continue;
            if (el.parentElement && el.parentElement.closest && el.parentElement.closest('[data-i18n-ja-html]')) {
                continue;
            }

            // W+ PRESS 表紙チケット CTA ('ISSUE' + '9' + 'を読む' -> 'READ ISSUE' + '9')
            if (el.classList && el.classList.contains('hn-zine-cta-left')) {
                const issueSpan = el.querySelector('.hn-zine-cta-issue');
                const readSpan = el.querySelector('.hn-zine-cta-read');
                if (issueSpan && readSpan && readSpan.textContent.trim() === 'を読む') {
                    issueSpan.dataset.i18nJa = issueSpan.textContent;
                    issueSpan.dataset.i18nJaApplied = 'READ ISSUE';
                    issueSpan.textContent = 'READ ISSUE';
                    readSpan.dataset.i18nJa = readSpan.textContent;
                    readSpan.dataset.i18nJaApplied = '';
                    readSpan.textContent = '';
                    markNotranslate(el);
                    continue;
                }
            }

            // <span>で姓名分割されているコンテナ（.hn-marker-hl / .hn-duo-player-name / .ma-mvp-name / .ma-winner-name 等）
            if (isSplitTokenContainer(el)) {
                const combined = normalizeJpSpaces(el.textContent);
                if (combined && combined !== el.dataset.i18nJaApplied) {
                    const hit = lookupExactOrPattern(combined, true);
                    if (hit && hit !== combined) {
                        el.dataset.i18nJaHtml = el.innerHTML;
                        el.dataset.i18nJaApplied = hit;
                        el.textContent = hit;
                        markNotranslate(el);
                        continue;
                    }
                }
            }

            const allowSurname = Boolean(el.matches && el.matches(SURNAME_SCOPED_SELECTOR));

            // 葉ノード（テキストのみの子ノードを持つ要素）
            if (el.children.length === 0) {
                const raw = el.textContent;
                if (!raw || raw === el.dataset.i18nJaApplied) continue;
                const tagLower = String(el.tagName || '').toLowerCase();
                let hit = (tagLower === 'textpath' && raw.trim() === '毎日更新')
                    ? 'DAILY'
                    : lookupExactOrPattern(raw, allowSurname);
                if (hit && hit !== raw.trim()) {
                    el.dataset.i18nJa = raw;
                    el.dataset.i18nJaApplied = hit;
                    el.textContent = hit;
                    markNotranslate(el);
                }
            } else {
                // 子要素とテキストノードが混在する場合（例: ロゴimg + 選手名テキストノード / ● + キャッチコピー）
                for (let j = 0; j < el.childNodes.length; j++) {
                    const child = el.childNodes[j];
                    if (child.nodeType !== 3) continue;
                    const txt = child.nodeValue;
                    const trimmed = txt.trim();
                    if (!trimmed) continue;
                    const hit = lookupExactOrPattern(trimmed, allowSurname);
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
            applyDocumentTitleEn();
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
        applyToSubtree: (root) => {
            if (!root) return;
            isApplying = true;
            try {
                applyDictionaryToSubtree(root);
            } finally {
                isApplying = false;
            }
        },
        formatPlayerEnName,
        lookupExactOrPattern,
        translatePatternText,
        translateAttrValue,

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
            if (origDocTitle !== null) {
                document.title = origDocTitle;
                origDocTitle = null;
            }
            document.querySelectorAll('[data-i18n-orig-ph], [data-i18n-orig-aria], [data-i18n-orig-title], [data-i18n-orig-tooltip]').forEach(el => {
                for (let k = 0; k < TRANSLATABLE_ATTRS.length; k++) {
                    const spec = TRANSLATABLE_ATTRS[k];
                    if (el.dataset[spec.origKey] !== undefined) {
                        el.setAttribute(spec.attr, el.dataset[spec.origKey]);
                        delete el.dataset[spec.origKey];
                        delete el.dataset[spec.appliedKey];
                    }
                }
            });
            document.querySelectorAll('[data-i18n-ja-html]').forEach(el => {
                el.innerHTML = el.dataset.i18nJaHtml;
                delete el.dataset.i18nJaHtml;
                delete el.dataset.i18nJaApplied;
                unmarkNotranslate(el);
            });
            document.querySelectorAll('[data-i18n-ja]').forEach(el => {
                const orig = el.dataset.i18nJa;
                if (el.classList.contains('i18n-inline-en') && el.parentNode) {
                    el.parentNode.replaceChild(document.createTextNode(orig), el);
                } else {
                    el.textContent = orig;
                    delete el.dataset.i18nJa;
                    delete el.dataset.i18nJaApplied;
                    unmarkNotranslate(el);
                }
            });
            document.querySelectorAll('.hn-zine-cta-left').forEach(el => unmarkNotranslate(el));
        }
    };
})();
