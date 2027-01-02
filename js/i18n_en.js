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
        'いつもの女子バスケ観戦に、ささやかなワクワクを+': "Extra Spark for Every Women's Basketball Game",
        'W+ | いつもの女子バスケ観戦に、ささやかなワクワクを': "W+ | A Little Extra Spark for Every Women's Basketball Game",
        'W+ | いつもの女子バスケ観戦に、ささやかなワクワクを+': "W+ | A Little Extra Spark for Every Women's Basketball Game+",
        'W+ | いつもの女子バスケ観戦に、': "W+ | A Little Extra Spark ",
        'ささやかなワクワクを': "for Every Women's Basketball Game",
        'ささやかなワクワクを+': "for Every Women's Basketball Game+",
        'ファンサイト': 'Fan Site',
        '管理人からのメッセージ': 'Note from Admin',
        'W+(ダブリュー・プラス)について': 'About W+',
        'W+(ダブリュー・プラス)はニュース・日程＆見どころから、順位・選手プロフィール＆通算記録達成クラブまでをまとめた Wリーグ 応援ファンサイト': 'W+ is a W-League fan site featuring news, schedules & previews, standings, player profiles & the All-Time Milestone Club',
        'W+(ダブリュー・プラス)は対戦の見どころやハイライト動画等で楽しむWリーグ応援サイト': 'W+ is a W-League fan site featuring matchup previews, video highlights & more',
        '更新情報：': 'Updates: ',
        '試合データ：': 'Games: ',
        'ディビジョン:': 'Division:',
        'プレミア': 'Premier',
        'フューチャー': 'Future',
        '全リーグ': 'All Divisions',
        'チーム情報を見る': 'Team Profile',
        '※ 円ゲージはリーグ内相対評価（平均失点は少ないほど高評価）': '* Ring gauge shows relative league standing (lower OPP PPG ranks higher)',
        'Wリーグ プレミア': 'W-League Premier',
        'Wリーグ フューチャー': 'W-League Future',
        'Wリーグ': 'W-League',
        'NBAルール': 'NBA Rules',
        '文字サイズ:': 'Text Size:',
        'フォント:': 'Font:',
        '文字:': 'Size:',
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
        '記録達成クラブ': 'Milestone Club',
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
        '攻撃権創出 (OR+STL)': 'Extra Poss. (ORB+STL)',
        '守備的圧力 (DR+2×Stocks)': 'Def. Pressure (DRB+2×Stocks)',
        '堅実性 ((P+R+A)/TO)': 'Reliability ((P+R+A)/TOV)',
        '創出得点': 'PTS Created',
        '接戦決着': 'Close Finish',
        '注目記録': 'Featured Stat',
        '6TH PLAYER #1': 'Top 6th Player',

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
        'まもなく達成': 'Approaching Milestone',
        '記録達成クラブはこちら →': 'View Milestone Club →',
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
        '平均時間': 'MPG',
        'ベンチPPG': 'Bench PPG',
        'ベンチ総得点': 'Bench PTS',
        'ベンチWIA+': 'Bench WIA+',

        // 記録達成クラブ
        '公式戦通算 記録達成クラブ一覧': 'All-Time Milestone Club Roster',
        '公式戦通算 記録達成クラブ': 'All-Time Milestone Club',
        'プレーオフ含む': 'Incl. Playoffs',
        'シーズン登録': 'Season Status',
        '選択中ディビジョン': 'Selected Division',
        '全ディビジョン合算': 'All Divisions Combined',
        'レジェンド': 'Legend',
        'エリート': 'Elite',
        '主力': 'Core',
        '到達': 'Milestone',
        'リバウンド': 'Rebounds',
        '3P成功': '3PM',
        '3P成功数': '3PM',
        'スティール': 'Steals',
        'ブロック': 'Blocks',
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
        'TO 0（ミスなし）': '0 TOV (Clean)',

        // 表ヘッダー・基本スタッツラベル
        '順位': 'Rank',
        'チーム名': 'Team',
        'チーム': 'Team',
        '選手名': 'Player',
        '選手': 'Player',
        '試合': 'GP',
        '試合数': 'GP',
        '勝-敗': 'W-L',
        '勝率': 'WIN%',
        '失点': 'OPP PTS',
        '得失点差': 'DIFF',
        '攻撃権創出': 'Extra Poss.',
        '守備的圧力': 'Def. Pressure',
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
        '平均失点': 'OPP PPG',
        'スターター': 'Starter',
        'ベンチ': 'Bench',
        'ベンチ比': 'Bench %',
        '平均リバウンド': 'RPG',
        '平均出場時間': 'MPG',
        '出場時間': 'MIN',
        '出場分': 'MIN',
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
        '条件をリセット': 'Reset Filters',
        'リセット': 'Reset',
        '全チーム': 'All Teams',
        '表示中': 'Current',
        '該当する選手が見つかりません': 'No matching players found',
        '点': 'pts',
        '分': 'min',
        '創出': 'Extra Poss.',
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
        '※ W+独自のスタッツ集計による自動選出': '* Auto-selected via W+ custom stats',
        'W+独自のスタッツ集計による自動選出': 'Auto-selected via W+ custom stats',
        '得点': 'PTS',
        '得点王': 'Top Scorer',
        '3P王': '3P Leader',
        '守備王': 'Best Defender',
        '6thプレイヤー': '6th Player',
        'アシスト王': 'Assists Leader',
        'アシスト': 'Assists',
        'OR王': 'ORB Leader',
        '基本プロフィール・経歴': 'Basic Profile & Career',
        '折りたたむ': 'Show less',
        'ポジション': 'POS',
        'コートネーム': 'Court Name',
        '血液型': 'Blood Type',
        '生年月日': 'Birthdate',
        '出身地': 'Hometown',
        'プレイ歴': 'Career History',
        'ベンチ入り': 'Active',
        '途中出場': 'Off the Bench',
        '先発出場': 'GS',
        '先発数': 'GS',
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

        // 2026-27 アーリーエントリー 特別プロフィール＆グラフィカル比較
        'EARLY ENTRY 2026-27': 'EARLY ENTRY 2026-27',
        '2026-27 アーリーエントリー 特別プロフィール': '2026-27 Early Entry: Special Profiles',
        '2026-27 アーリーエントリー 高卒3選手 特別プロフィール': '2026-27 Early Entry: Special Profiles (3 High School Signees)',
        '高卒アーリーエントリー3選手 特別プロフィール': '2026-27 Early Entry: 3 High School Signees',
        '高校・大学・世代別代表プロフィール＆在籍選手比較を先行公開': 'Early Entry Profiles & Roster Context Preview',
        '高校・世代別代表スタッツ＆在籍選手比較を先行公開': 'High School / Youth NT Stats & Roster Context Preview',
        '大卒 (4)': 'University (4)',
        '大卒 (8)': 'University (8)',
        '大卒 (12)': 'University (12)',
        '大卒 (16)': 'University (16)',
        '大卒 (19)': 'University (19)',
        '大卒 (23)': 'University (23)',
        '大卒 (27)': 'University (27)',
        '大卒 (31)': 'University (31)',
        '高卒 (3)': 'High School (3)',
        '東京医療保健大学': 'Tokyo Healthcare Univ.',
        '筑波大学': 'University of Tsukuba',
        '白鷗大学': 'Hakuoh University',
        '大阪人間科学大学': 'Osaka Univ. of Human Sciences',
        '拓殖大学': 'Takushoku University',
        '早稲田大学': 'Waseda University',
        '日本体育大学': 'Nippon Sport Science University',
        '日本経済大学': 'Japan University of Economics',
        '日本女子体育大学': 'Japan Women\'s College of Physical Education',
        '江戸川大学': 'Edogawa University',
        '福岡大学': 'Fukuoka University',
        '大阪体育大学': 'Osaka University of Health and Sport Sciences',
        '武庫川女子大学': "Mukogawa Women's University",
        '松蔭大学': 'Shoin University',
        '登録情報の推移・表記差分（大学 / 年代別代表 / Wリーグ）': 'Registration & Measurement Notes (Univ. / Youth NT / W-League)',
        '大学・代表表記幅': 'Univ. / NT Range',
        '大会別平均得点（PTS）': 'Tournament Avg PTS',
        '大会別平均得点（PTS・3×3）': 'Tournament Avg PTS (3×3)',
        '主要国際大会・インカレ 平均得点（PTS）': 'Major Youth NT & Intercollegiate Avg PTS',
        '主要全国大会・皇后杯 平均得点（PTS）': 'Major National Collegiate & Empress\'s Cup Avg PTS',
        '主要全国大会 平均得点（PTS）': 'Major National Collegiate Tournaments Avg PTS',
        '主要全国大会 平均得点（PTS）推移': 'Major National Collegiate Tournaments Avg PTS Trend',
        '主要大会・国際大会 平均得点（PTS）': 'Major Domestic & Youth NT Avg PTS',
        '主要全国大会・国際大会 平均得点（PTS）': 'Major National & Youth NT Avg PTS',
        'JUBF主要全国大会 平均得点（PTS）': 'Major JUBF National Tournaments Avg PTS',
        '公式確認済み主要大会 平均得点（PTS）': 'Verified Major Tournaments Avg PTS',
        '公式確認済み主要大会・国際大会 平均得点（PTS）': 'Verified Major Domestic & Youth NT Avg PTS',
        '公式主要大会・皇后杯 平均得点（PTS）': "Major Official Tournaments & Empress's Cup Avg PTS",
        '公式主要大会 平均得点（PTS）': 'Major Official Tournaments Avg PTS',
        '全国大学公式戦 平均得点推移（PTS）': 'National Collegiate Avg PTS Trend',
        'インカレ公式戦 平均得点推移（PTS）': 'Intercollegiate Avg PTS Trend',
        'インカレ 平均得点（PTS）推移': 'Intercollegiate Avg PTS Trend',
        '皇后杯・インカレ公式戦 平均得点推移（PTS）': 'Empress\'s Cup & Intercollegiate Avg PTS Trend',
        '全国大会（WC・インカレ）平均得点推移（PTS）': 'National Tournaments (WC & Intercol.) Avg PTS Trend',
        '国内大会': 'Domestic',
        '3×3国際大会': '3×3 Intl.',
        '第92回皇后杯': '92nd Empress\'s Cup',
        '第91回皇后杯 2024-25': '91st Empress\'s Cup \'24-25',
        '第92回皇后杯 2025-26': '92nd Empress\'s Cup \'25-26',
        '第77回インカレ 2025': '77th Intercol. 2025',
        '第78回インカレ 2026': '78th Intercol. 2026',
        'FIBA U18アジア杯 2022': 'FIBA U18 Asia 2022',
        'FIBA U19W杯 2023': 'FIBA U19 WC 2023',
        'FIBA U17女子W杯2022': 'FIBA U17 WC 2022',
        'FIBA 3x3 U18 W杯2022': 'FIBA 3x3 U18 WC 2022',
        '3×3 U21アジア2': '3×3 U21 Asia 2',
        'U16アジア2021': 'U16 Asia 2021',
        'U17W杯2022': 'U17 WC 2022',
        '2022 U16アジア': 'U16 Asia 2022',
        '2022 U17W杯': 'U17 WC 2022',
        '新人インカレ2023': 'Rookie Intercol. \'23',
        '新人インカレ2024': 'Rookie Intercol. \'24',
        'インカレ2023': 'Intercol. 2023',
        'インカレ2024': 'Intercol. 2024',
        'インカレ2025': 'Intercol. 2025',
        'インカレ2026': 'Intercol. 2026',
        '皇后杯2023-24': 'Empress\'s Cup \'23-24',
        '皇后杯2024-25': 'Empress\'s Cup \'24-25',
        'ウインターカップ2022': 'Winter Cup 2022',
        'U18トップリーグ2022': 'U18 Top League 2022',
        'ハードな守備とリムラン、主将の統率力が光る169cmガード': '169cm guard bringing tenacious defense, relentless rim runs & captain\'s leadership',
        'ハードな守備と献身的なリムラン、主将の統率力が持ち味の169cmガード': '169cm guard known for tenacious defense, relentless rim runs & captain\'s leadership',
        '第78回インカレMIP賞・皇后杯でも先発起用された166cmガード': '78th Intercollegiate MIP — 166cm guard who started vs. W-League opposition at the Empress\'s Cup',
        '第78回インカレMIP賞、皇后杯でもWリーグ勢相手に先発起用された166cmガード': '78th Intercollegiate MIP — 166cm guard who started against W-League teams at the Empress\'s Cup',
        '174cmのサイズにハンドリングとシュート力を兼備するGF': '174cm guard-forward combining size, ball-handling & shooting touch',
        '174cmのサイズにハンドリングとシュート力を兼備するガード・フォワード': '174cm guard-forward combining size with strong ball-handling and shooting touch',
        '3Pシュートと国際舞台で示したフィジカル・勝負強さが武器のPF': '176cm forward armed with 3-point range, international physicality & clutch shot-making',
        '3Pシュートと国際舞台で示したフィジカル・勝負強さを併せ持つ176cmフォワード': '176cm forward combining 3-point range with physicality and clutch play proven on the international stage',
        '177cmのサイズと力強い1対1・5人制＆3x3兼用の大型SG': '177cm big guard with physical 1-on-1 drives across 5x5 & 3x3',
        '177cmのサイズと力強い1対1のドライブで局面を打開する、5人制・3x3兼用の大型スコアラーSG': '177cm scoring guard who breaks defenses open with physical 1-on-1 drives across 5x5 & 3x3',
        '関東新人戦3P王のシュート力と脚力が光るクラッチSG': 'Kanto Rookie 3P Leader — clutch shooting guard with tireless legs',
        '関東新人戦3P王のシュート力と抜群の脚力で勝負どころを射抜く、クラッチ性能の高いシューターSG': 'Clutch shooting guard pairing Kanto Rookie 3P-leading accuracy with relentless leg strength',
        '178cmの強度と3Pレンジ・泥臭く戦うストレッチC/PF': '178cm stretch big combining inside toughness, 3-point range & hustle',
        '178cmのインサイド強度と3Pレンジを兼備し、リバウンド・ルーズボールで流れを生むストレッチ型C/PF': '178cm stretch C/PF combining interior physicality and 3P range with momentum-shifting hustle on rebounds & loose balls',
        '3度のACL断裂を越えた不屈の筑波大主将・内外兼用のSF': 'Resilient Tsukuba captain overcoming 3 ACL tears — inside-out SF',
        '3度のACL断裂を乗り越えた不屈の筑波大主将、内外で得点・リバウンドに絡むオールラウンダーSF': 'Indomitable Tsukuba captain who overcame three ACL tears — an all-around SF contributing inside and out in scoring & rebounding',
        '177cmのサイズと3x3仕込みの万能性で流れを変える大型PG': '177cm tall point guard shifting momentum with size & 3x3-honed versatility',
        '177cmのサイズと3x3仕込みの万能性で攻守の流れを変える大型ポイントガード': '177cm tall point guard who shifts two-way momentum with size and 3x3-honed versatility',
        '思い切りの良い3Pと鋭いドライブで流れを引き寄せるSF': 'Aggressive SF sparking runs with decisive 3-point shooting & sharp drives',
        '思い切りの良い3Pシュートと鋭いドライブで流れを引き寄せるアグレッシブなSF': 'Aggressive small forward who swings momentum with decisive 3-point shooting and slashing drives',
        '195cmの高さで大学リバウンド王を総なめにしたインサイドC': '195cm interior center who swept collegiate rebounding titles',
        '195cmの圧倒的高さで大学界のリバウンドタイトルを総なめにしたインサイドの支配者': '195cm paint presence whose towering size swept collegiate rebounding titles',
        '卓越したスピードと勝負強さで白鷗大を牽引した司令塔PG': 'Floor general PG who led Hakuoh Univ. with elite speed & clutch play',
        '卓越したスピードと勝負強さで白鷗大を牽引した大学屈指の司令塔': 'Premier collegiate floor general who led Hakuoh University with elite speed and clutch shot-making',
        '勝負所の3Pと冷静な配球で関西王者を牽引した159cmPG': '159cm scoring PG who led Kansai champions with clutch 3s & poised playmaking',
        '勝負所の3Pと冷静なゲームメイクで関西王者を牽引した159cmのスコアリングPG': '159cm scoring PG who led the Kansai champions with clutch 3-pointers and poised game management',
        '強靭なフィジカルと鋭いドライブが武器の西日本得点王SF': 'West Japan scoring champ SF slicing defenses with power & sharp drives',
        '強靭なフィジカルと鋭いドライブで守備を切り裂く、西日本得点王の万能SF': 'Versatile SF and West Japan scoring champion who slashes through defenses with physicality and sharp drives',
        '機動力と3P、身体を張るリバウンドが武器の177cmPF': '177cm stretch PF pairing mobility & 3P range with gritty rebounding',
        '機動力と3Pシュート、身体を張るリバウンドを兼ね備えた177cmのストレッチPF': '177cm stretch PF combining mobility, 3-point shooting, and gritty interior rebounding',
        '内外をこなす多彩な得点力と攻め気が光る172cm大型SG': '172cm big SG flashing inside-out scoring versatility & aggressive mentality',
        '内外をこなす多彩な得点パターンと攻め気を持つ、172cmの大型SG': '172cm big SG armed with inside-out scoring versatility and an aggressive attacking mindset',
        '178cmのサイズと高精度ミドル＆外角が武器のインカレ優秀選手': '178cm Intercollegiate Best Player PF with sharp midrange & outside touch',
        '178cmのサイズに高精度ミドル＆外角シュートを兼備するインカレ優秀選手賞フォワード': '178cm Intercollegiate Best Player forward pairing size with accurate midrange & outside shooting',
        'エース封じの守備と内外の得点力が光る3x3世界銅メダルPF': '3x3 World Cup bronze-medalist PF with lockdown defense & inside-out scoring',
        'エース封じの守備力と内外の得点力・リバウンドを兼備する3x3世界銅メダルの万能PF': 'Versatile 3x3 World Cup bronze-medalist PF combining lockdown defense, inside-out scoring & rebounding',
        '声出しと泥くさい守備・速攻の走力で勢いづけるエナジー系SF': 'High-energy SF sparking momentum with vocal hustle, gritty defense & transition speed',
        '声出しと泥くさい守備・リバウンド、速攻の走力でチームを勢いづけるエナジー系SF': 'High-energy SF lifting her team with vocal leadership, gritty defense, rebounding & fast-break speed',
        '正確な3Pと強靭なドライブで内外から量産する万能スコアラー': 'Versatile inside-out scorer with accurate 3s & physical drives',
        '正確な3Pと強靭なフィジカルのドライブで内外から量産する大学女子界屈指の万能スコアラー': 'Premier collegiate versatile scorer producing inside and out with accurate 3s & physical drives',
        '鋭いドライブと体を張るリバウンド・繋ぎが光る機動力型PF': 'Mobile PF shining with sharp drives, gritty rebounding & connective play',
        'フィジカルを活かした鋭いドライブと体を張ったリバウンド・繋ぎで貢献する機動力型PF': 'Mobile PF contributing through physical drives, gritty rebounding & selfless connective play',
        '卓越した空間把握と得点力・タフさを兼備する司令塔PG': 'Floor general PG combining elite court vision, scoring & toughness',
        '卓越した空間把握とゲームメイクに高い得点力・タフさを兼備する九州最強の司令塔PG': 'Kyushu\'s premier floor general PG blending elite spatial vision, playmaking, scoring & toughness',
        '内外不問の得点力と鋭いスティールが光る機動型万能SF': 'Mobile all-around SF flashing inside-out scoring & sharp steals',
        '内外どこからでも得点できる攻撃力と鋭いスティールを併せ持つ機動型オールラウンドフォワード': 'Mobile all-around forward combining inside-out scoring versatility with sharp steal instincts',
        '綺麗なシュートフォームと3PでSFへ挑む175cmウイング': '175cm wing stepping into SF with textbook form & 3P range',
        '綺麗なシュートフォームと3Pを備え、C/PF経験からSFへ挑む175cmウイング': '175cm wing bringing textbook shooting form, 3-point range & C/PF experience to the SF spot',
        '鋭いドライブとアシストで攻撃を牽引する九州屈指の司令塔': 'Premier Kyushu floor general driving offense with sharp slashes & assists',
        '鋭いドライブとアシストで攻撃を牽引する、九州屈指の積極果敢な司令塔': 'Aggressive premier Kyushu floor general leading the offense with sharp drives and playmaking',
        '3×3世界銅＆関西3P王、ドライブと外角砲の万能SF': '3×3 World bronze medalist & Kansai 3P leader — versatile slashing SF',
        '3×3世界銅メダル優秀選手＆関西3P王の実績を誇る、スピードドライブと外角砲の万能SF': 'Versatile SF pairing 3×3 World bronze All-Tournament honors & Kansai 3P title with speed drives and outside shooting',
        '関東春＆インカレ得点王、多彩な得点力とタフな万能SG': 'Kanto Spring & Intercollegiate scoring champ — versatile, tireless SG',
        '関東春＆インカレ2冠の得点王、多彩な得点力と40分間のタフネスを誇る万能SG': 'Two-time scoring champion (Kanto Spring & Intercollegiate) — versatile SG with 40-minute toughness',
        '177cmで内外をこなす、リバウンド力に長けたストレッチPF': '177cm inside-out stretch PF with strong rebounding',
        '177cmのサイズと身体能力で内外をこなす、リバウンド力に長けたストレッチPF': '177cm stretch PF combining athleticism, inside-out scoring & strong rebounding',
        '体勢不問のジャンプシュートと攻守の推進力が光る得点型SG': 'Scoring SG with off-balance jump shots & two-way tempo',
        '体勢を問わず決め切るジャンプシュートと攻守の推進力を兼備した得点型SG': 'Scoring SG combining off-balance jump shooting with two-way driving energy',
        '関東1部3P王の柔らかいタッチと万能な繋ぎの大型シューター': 'Kanto Div. 1 3P leader — tall shooter with soft touch & connective play',
        '関東1部3P王の柔らかいシュートタッチとオールラウンドな繋ぎが光る大型シューター': 'Tall shooter combining Kanto Div. 1 3P-leading soft touch with all-around connective play',
        'スピードドライブと高確率3Pで流れを変える地元出身PG': 'Hometown PG shifting momentum with speed drives & crisp 3s',
        'スピードを活かしたドライブインと高確率の3Pで流れを変える地元出身PG': 'Hometown PG who shifts momentum with speedy drives and high-percentage 3-point shooting',
        '第77回全日本大学バスケットボール選手権大会（2025年インカレ） MIP賞': '77th All-Japan Intercollegiate Championship (2025) MIP',
        '第78回全日本大学バスケットボール選手権大会（2026年インカレ） MIP賞': '78th All-Japan Intercollegiate Championship (2026) MIP',
        '参考データ': 'Reference Data',
        '参考データ（公式公開ボックススコア確認：3試合）': 'Reference Data (3 verified official box scores)',
        '主軸': 'Primary',
        '未公表': 'Unlisted',
        '未発表': 'TBA',
        '未定': 'TBD',
        '未確認': 'Unverified',
        '桜花学園高': 'Oka Gakuen HS',
        '福井工大附福井高': 'Fukui Tech Fukui HS',
        '背番号 / ポジション': '# / POS',
        '経歴': 'Career Path',
        '登録情報の推移・表記差分（高校 / 年代別代表 / Wリーグ）': 'Registration & Measurement Notes (HS / Youth NT / W-League)',
        '身長表記': 'Listed Height',
        'ポジション変遷': 'Position History',
        '生年月日注記': 'Birthdate Note',
        'プレースタイル・強み': 'Playing Style & Strengths',
        '本人コメント集': 'Player Quotes',
        '本人・監督コメント集': 'Player & Coach Quotes',
        '本人': 'Player',
        '林慎一郎監督': 'HC Shinichiro Hayashi',
        '出典：': 'Source: ',
        '高校・世代別国際大会 スタッツアーカイブ': 'High School & Youth National Team Stats Archive',
        '公式ボックススコア・公式集計が確認された実データのみを大会別に掲載しています（大会間の合算・推測値は含みません）。': 'Verified official box scores and tournament totals only, separated by competition (no cross-event totals or estimates).',
        '高校大会で公式に公開確認できた完全ボックススコアが限られているため、インターハイ2026（全3試合）を参考データとして掲載しています。U18トップリーグ2026は全7試合の得点（計31点・平均4.4点）のみ確定合算しています。': 'Because full official high school box scores publicly available are limited, Inter-High 2026 (all 3 games) is shown as reference data. For U18 Top League 2026, only verified scoring across all 7 games (31 PTS, 4.4 PPG) is totaled.',
        'U18トップリーグ2026': 'U18 Top League 2026',
        'インターハイ2026': 'Inter-High 2026',
        'ウインターカップ2026': 'Winter Cup 2026',
        'FIBA U18アジア杯2026': 'FIBA U18 Women\'s Asia Cup 2026',
        'FIBA U17 W杯2026': 'FIBA U17 Women\'s World Cup 2026',
        'インタラクティブ 試合別得点（PTS）ボックスログ': 'Interactive Game-by-Game Scoring (PTS) Log',
        'バーをタップ／ホバーで各試合の詳細メモを表示': 'Tap or hover a bar to view game details',
        '得点: 未確認': 'PTS: Unverified',
        '大会ベスト5': 'All-Tournament Team',
        '出場試合': 'GP',
        '平均得点': 'PPG',
        'FG成功率': 'FG%',
        'FT成功率': 'FT%',
        '3P成功率': '3P%',
        '出場試合 / 平均MIN': 'GP / MPG',
        '大会平均出場時間': 'Tournament MPG',
        '平均得点 (PPG)': 'PPG',
        'リバウンド (RPG)': 'RPG',
        'アシスト (APG)': 'APG',
        '2P成功率': '2P%',
        'FG% / FT%': 'FG% / FT%',
        'STL / BLK (平均)': 'STL/BLK (PG)',
        '1試合平均': 'Per Game',
        '1試合平均 (STL / BLK)': 'Per Game (STL/BLK)',
        '大会総得点': 'Total PTS',
        '平均アシスト': 'APG',
        '平均スティール': 'SPG',
        '試合日': 'Date',
        '対戦校': 'Opponent',
        '結果': 'Result',
        '2026シーズン 3P成功率の急伸推移（夏→冬）': '2026 3-Point Accuracy Surge (Summer → Winter)',
        'U17 / U16 国際大会 補足アーカイブ': 'FIBA U17 / U16 International Archive',
        '① 身長＆ポジション帯プロット（加入先ロスター分布）': '1. Height & Position Distribution vs. Current Roster',
        '② 得点構成比（2P / 3P / FT シェア）': '2. Scoring Breakdown (2P / 3P / FT Point Share)',
        '③ プレースタイル傾向バー': '3. Style & Efficiency Tendencies',
        '3P試投比率 (3PA/FGA)': '3PA Rate (3PA/FGA)',
        '3P成功率 (3P%)': '3-Point % (3P%)',
        '3P成功率 (3P%) [注目]': '3-Point % (3P%) [Key]',
        'FT成功率 (FT%)': 'Free Throw % (FT%)',
        'AST / TO 比': 'AST/TO Ratio',
        '平均リバウンド (TR平均)': 'Rebounds Per Game (RPG)',
        '2P成功率 (2P%・参考)': '2-Point % (2P%, Ref.)',
        '平均オフェンスREB (ORB平均・参考)': 'Offensive Rebounds (ORPG, Ref.)',
        'チーム平均': 'Team Avg',
        '※高校・世代別国際大会とWリーグ公式戦では競技レベル・ルール・出場時間・サンプル試合数が異なるため、加入前のプレースタイル傾向を掴むための参考比較としてご覧ください。': '* Competition level, rules, minutes, and sample sizes differ between high school / youth tournaments and official W-League games; shown as a pre-debut style reference.',
        '世代別代表MVP多数・創造的配球と勝負強さが光る司令塔': 'Multi-time Youth NT MVP floor general with creative passing & clutch scoring',
        '179cmのサイズと高確率3Pを兼ね備える万能大型SG': '179cm versatile wing scorer combining size with elite 3-point shooting',
        '強靭なフィジカルとペイントアタックで流れを変える攻守の起点': 'Physical two-way wing energizing games with paint attacks & defense',
        '高校・富士通161cm / FIBA 2026は163cm': 'HS & Fujitsu: 161cm / FIBA 2026: 163cm',
        '高校177cm / トヨタ公式179cm / JBA合宿180〜182cm / FIBA 182cm': 'HS: 177cm / Toyota: 179cm / JBA Camp: 180–182cm / FIBA: 182cm',
        '高校・シャンソン169cm / 2026年6月JBA合宿172cm': 'HS & Chanson: 169cm / JBA Camp (Jun 2026): 172cm',
        '高校:PG / U16:G / U17・U18:PG → Wリーグ:PG': 'HS: PG / U16: G / U17 & U18: PG → W-League: PG',
        '高校:PF / U18代表:C → Wリーグ:SG': 'HS: PF / U18 NT: C → W-League: SG',
        '高校配信:PF / U18候補:F → Wリーグ:SF': 'HS Broadcast: PF / U18 Pool: F → W-League: SF',
        '※一部公式選手頁は2008/07/31表記（加入記事・JBA・FIBA等を正本採用）': '* Listed as 2008/07/31 on some pages (2008/08/01 adopted per signing release, JBA & FIBA)',
        '2027年2月上旬チーム合流予定（要件整備次第、1/29〜UCファイナル以降の公式戦出場可能）': 'Joining team early Feb 2027 (eligible from Jan 29 / UC Finals onward once registered)',
        '要件整備次第、1/29〜UCファイナル以降の公式戦出場可能': 'Eligible for official games from Jan 29 / UC Finals onward once registered',
        '要件整備次第、1/29以降の公式戦出場可能（シャンソンはUCファイナル対象外のためRS以降）': 'Eligible from Jan 29 onward once registered (from Regular Season resume for Chanson)',

        // スカウティングレポート（3選手のキャッチ見出し・箇条書き・コメント集・受賞）
        '世界5大会連続MVP・ベスト5──161cmの壁を破るクラッチ司令塔': '5 Straight Global MVP / All-Star Honors — 161cm Clutch Floor General',
        '国際舞台での圧倒的決定力：U17 W杯準々決勝・豪州戦で32得点（FG 14/25・大会歴代単試合TOP10）、U18アジア杯決勝・豪州戦は第4Qだけで18得点・逆転3Pを含む25得点6アシスト': 'Elite International Scoring: 32 PTS (14/25 FG, all-time U17 WC top-10 single game) in U17 WC QF vs. Australia; 25 PTS & 6 AST (18 PTS & go-ahead 3PT in Q4) in U18 Asia Cup Final vs. Australia',
        '高効率スコアラーと配球の両立：国際大会ではFT 93.9%（U17）／95.0%（U18・19/20）、高校ではIH2026 A/TO比3.75・TL2026 A/TO比2.75・WC準決勝TOゼロ（5AST）': 'High-Efficiency Scoring & Playmaking: 93.9% FT (U17) & 95.0% FT (U18, 19/20) internationally; 3.75 A/TO at IH 2026, 2.75 A/TO in U18 TL 2026, and 5 AST / 0 TO in WC Semifinal',
        '鋭いドライブ・フローター・予測のスティール（U18アジア杯平均2.8本・マレーシア戦8本）で流れを引き寄せる': 'Momentum-Shifting Drives, Floaters & Anticipation Steals (2.8 SPG at U18 Asia Cup, 8 STL vs. Malaysia)',

        '半年で3P成功率+24.6pt急伸──179cm×高確率3Pの希少な大型SG': '+24.6pt 3P% Surge in 6 Months — Rare 179cm Sharpshooting Wing',
        '直近3大会連続42%超の外角覚醒：IH2026 23.5%（4/17）→ FIBA U18 42.9%（9/21）→ U18 TL 43.6%（17/39・大会1位）→ WC2026 48.1%（13/27・準決勝は3P 7/11の27得点）': '42%+ Perimeter Breakout Across 3 Straight Events: IH 2026 23.5% (4/17) → FIBA U18 42.9% (9/21) → U18 TL 43.6% (17/39, #1 in league) → WC 2026 48.1% (13/27; 27 PTS on 7/11 3P in Semifinal)',
        'サイズとリバウンド献身性：Wリーグ登録179cm（FIBA公式182cm）でTL大阪薫英戦13REB・WC決勝9REBとインサイドでも体を張る': 'Size & Interior Rebounding Grit: Listed 179cm in W-League (182cm FIBA), battling inside for 13 REB vs. Osaka Kun\'ei (TL) and 9 REB in WC Final',
        '安定したFT精度（U18アジア杯90.0%・TL 83.3%）と桜花学園主将としてチームを束ねた精神的成熟': 'Reliable Free-Throw Touch (90.0% at U18 Asia Cup, 83.3% in TL) paired with leadership poise as Oka Gakuen captain',

        '創部1期生で全国8強──流れを一変させる守備＆エナジー源': 'Founding Class to National Top-8 — Defensive & Energy Spark Plug',
        '全試合シックスマン起用で圧巻の数字：IH2026は平均24:57で14.0得点・2P 52.9%（18/34）・OR 2.3本。準々決勝・桜花学園戦は34:38出場で2P 9/16の19得点6REB': 'Standout Sixth-Player Production: Averaged 14.0 PTS, 52.9% 2P (18/34), and 2.3 ORB in 24:57 MPG at IH 2026 — posting 19 PTS (9/16 2P) & 6 REB in 34:38 vs. Oka Gakuen in QF',
        '「超速バスケ」を支える強固なフィジカル守備・フットワーク・ルーズボールへの執着心（北信越では大学生相手にも通用すると林監督も評価）': 'Physical Defense, Footwork & Relentless Loose-Ball Hustle driving Fukui\'s up-tempo style (praised by Coach Hayashi as college-ready in Hokushin\'etsu)',
        '創部1期生として福井工大附福井を北信越優勝・IH/WCベスト8へ導いた声出しと献身性': 'Vocal Leadership & Selflessness that guided first-generation Fukui Tech Fukui to the Hokushin\'etsu title and back-to-back IH / WC Quarterfinals',

        // 本人・監督コメント集（背景・引用・出典）
        'ウインターカップ2026前': 'Before Winter Cup 2026',
        '「自分はゲームメークです。ガードが最高のゲームメークをすれば、絶対勝てると思っていて、すごく良いメンバーが揃っていてたくさんの選択肢があるので、良いゲームメークをして勝利に導けるように頑張りたい」': '"My identity is playmaking. I believe that if a guard delivers the best game management, we can always win. We have such a great roster with so many options, so I want to do my best to lead the team to victory with great playmaking."',
        'BASKET COUNT 大会前対談記事': 'BASKET COUNT Pre-Tournament Interview',
        'ウインターカップ2026 初戦後': 'After Winter Cup 2026 Opener',
        '「自分が得点を取るよりも、みんなに得点を取ってもらって、チームを引き上げる感じを意識してやりました」': '"Rather than scoring myself, I focused on getting everyone else scoring and lifting the whole team up."',
        'Jbasket': 'Jbasket',
        'U18トップリーグ2026 最終戦後': 'After U18 Top League 2026 Finale',
        '「ファウルコントロールの面は反省すべきところ」': '"Foul control is an area I need to reflect on and improve."',
        'U18日清食品リーグ公式': 'U18 Nissin Foods League Official',
        'ウインターカップ2026 準決勝後': 'After Winter Cup 2026 Semifinal',
        '「流れが悪くなった時にゲームをコントロールできなかったのは自分の責任」': '"When momentum swung against us, not being able to control the game was my responsibility."',

        '3P成功率上昇の背景について': 'On her 3P% improvement',
        '「最初はシュートを外してしまったんですけど、メンタル面ですごく成長できたと思います。外しても打ち続けるという気持ちを持てるようになりました」': '"At first I missed shots, but I feel I grew a lot mentally. I developed the mindset to keep shooting even after a miss."',
        'BASKET COUNT / Jbasket': 'BASKET COUNT / Jbasket',
        '3年時・主将としての変化': 'Growth as a senior & captain',
        '「去年はエースという役割だけで、正直なところ自分のプレーが良ければいいという気持ちがありました。でも今年はラストイヤーですし、点差を離されたときでも自分が沈んでいたらダメだと思います」': '"Last year I was just in the ace role, and honestly I felt that as long as I played well it was fine. But this is my final year, and I know I can\'t let my head drop even when we fall behind."',
        'リーダーシップについて': 'On her leadership style',
        '「どちらかといえば静かめに、一人一人に寄り添って声を掛けることが自分らしさ」': '"My style is a bit quieter — staying close to each teammate and speaking to them individually."',

        '福井工大附福井高での役割': 'On her role at Fukui Tech Fukui HS',
        '「フットワークでついていく、当たる体の強さを意識している。ディフェンスやルーズボールなど影でチームを支えるようなプレー、コートで声を出すなどの部分が期待されてると思う」': '"I focus on staying in front with footwork and playing with physical strength on contact. I think the team expects me to support them behind the scenes with defense, loose balls, and vocal leadership on the court."',
        'FNNプライムオンライン': 'FNN Prime Online',
        'U18ブロックリーグ2025取材': 'U18 Block League 2025 Interview',
        '「彼女にはフィジカルの強さとゴールにアタックできる魅力があります。北信越だと大学生相手でも平気でプレーできます」': '"Her appeal lies in her physical strength and ability to attack the rim. In the Hokushin\'etsu region, she can already compete comfortably against college players."',
        'スポーツナビ / JBA公式記事': 'Sports Navi / JBA Official Feature',
        '今後の課題について': 'On areas for future growth',
        '「あとはシュート力が伸びれば、素晴らしい選手になれます」': '"Once her shooting develops further, she can become a wonderful player."',
        '自身の課題について': 'On her own area to improve',
        '「アウトサイドシュートをもっと伸ばしていけば、ゴールへのアタックもしやすくなります」': '"If I develop my outside shot more, it will also make attacking the rim easier."',
        'アーリーエントリー加入発表': 'Early Entry Signing Announcement',
        '「ルーキーとして日々感謝を忘れずエネルギー全開で頑張ります！」': '"As a rookie, I\'ll stay grateful every single day and give it my all with full energy!"',
        'シャンソン化粧品公式': 'Chanson Cosmetics Official',

        '出典': 'Source',
        '出典：FIBA公式 / JBA公式 / BaskePlus / 各種専門メディア報道': 'Source: FIBA / JBA / BaskePlus / Press Reports',
        '出典：JBA公式 / BaskePlus / 各種専門メディア報道': 'Source: JBA / BaskePlus / Press Reports',

        // 左カード追加分（4点目箇条書き・ミニ比較バー）
        '代表と高校の役割スイッチ：年代別代表ではエース兼司令塔（U16 19.4点 / U17 18.1点 / U18 14.8点）、3年時の桜花学園（副主将）では配球最優先の司令塔（TL 10.3点 / IH 9.8点 / WC 8.6点）として機能。ビハインドパスやファウルドローン、U18決勝残り4秒のステップバック逆転3Pなど状況に応じた決定力を発揮': 'Role Switch (Youth NT vs. HS): Serves as ace & floor general for Japan youth teams (19.4 PPG U16 / 18.1 U17 / 14.8 U18) and pass-first conductor as Oka Gakuen vice-captain (10.3 PPG TL / 9.8 IH / 8.6 WC), delivering behind-the-back passes, foul drawing, and the go-ahead step-back 3P with 4s left in the U18 Final',
        '1年時から主力・下級生期からの勝負強さ：WC2024は4試合37点（平均9.3点）、2年時のIH2025優勝（決勝19点）・WC2025準優勝（3回戦残り52秒逆転シュート・準決勝20点9R・決勝14点12Rのダブルダブル）を経て、3年時は主将兼エースとして牽引': 'Clutch Production From Freshman Year: Posted 37 PTS in 4 games (9.3 PPG) at WC 2024, won IH 2025 (19 PTS in Final) and finished runner-up at WC 2025 (go-ahead shot with 52s left in R3; 20 PTS / 9 REB in SF; 14 PTS / 12 REB in Final) before leading as senior captain & ace',
        '創部1期生として全国8強へ躍進：2024年創部の福井工大附福井高1期生。2年時IH1回戦15点・WC1回戦11点で全国ベスト16、3年時は北信越優勝・U18 TL Div.1昇格・IH/WCベスト8（WC2回戦慶誠戦は11点・3P1/1・5R・3A）と着実に階段を駆け上がった': 'Founding-Class Rise to National Top 8: Member of Fukui Tech Fukui HS\'s inaugural 2024 squad — reaching Top 16 at IH & WC as a sophomore (15 PTS in IH R1, 11 PTS in WC R1), then capturing Hokushin\'etsu, earning U18 TL Div.1 promotion, and hitting consecutive IH/WC Quarterfinals (11 PTS, 1/1 3P, 5 REB, 3 AST vs. Keisei in WC R2)',

        '国際大会 vs 国内高校大会 平均PTS（役割差）': 'Youth NT vs. Domestic HS Avg PTS (Role Difference)',
        '代表はエース兼司令塔、高校はゲームメーク優先（大会別分離）': 'Ace & floor general with Japan; playmaking-first in HS (by tournament)',
        '2026年 4主要大会 平均PTS（全大会で13点台以上）': '2026 Major Tournaments Avg PTS (13+ PPG in all 4)',
        '※IH2026は準決勝の公表PTS(10)とシュート内訳和(9)に1点差あり': '* 1-pt discrepancy between published SF PTS (10) and shot breakdown sum (9) at IH 2026',
        'ショット成功率スナップショット（参考・大会別）': 'Shooting % Snapshot (Reference, by Tournament)',
        'TL2026の2P・FG全体値は公式PDF段ずれのため未確認（合算なし）': 'TL 2026 overall 2P/FG% unverified due to official PDF alignment issues (not combined)',
        '国際大会': 'Intl. Events',
        '国内高校大会': 'Domestic HS',
        'IH2026 完全3G': 'IH 2026 (3 Full GP)',
        'TL2026 確認4G部分': 'TL 2026 (4 Verified GP)',
        'U16アジア': 'U16 Asia',
        'U17 W杯': 'U17 WC',
        'U18アジア': 'U18 Asia',
        'U18 TL': 'U18 TL',

        // 受賞・大会ノート行
        'WC2026 ベスト5': 'WC 2026 All-Tournament Team',
        'FIBA U18アジア杯2026 MVP・ベスト5': 'FIBA U18 Asia Cup 2026 MVP & All-Star Five',
        '2026 Women\'s BWB Next Up MVP': '2026 Women\'s BWB Next Up MVP',
        'FIBA U17 W杯2026 ベスト5': 'FIBA U17 World Cup 2026 All-Star Five',
        '第31回アルベルト・シュヴァイツァー2026 MVP': '31st Albert Schweitzer Tournament 2026 MVP',
        'FIBA U16アジア杯2025 MVP・得点王・アシスト王': 'FIBA U16 Asia Cup 2025 MVP, Scoring & Assists Leader',
        'U18日清食品トップリーグ2026 BEST5・3P成功率1位(43.6%)': 'U18 Top League 2026 Best 5 & #1 in 3P% (43.6%)',
        'FIBA U18アジア杯2026 準優勝': 'FIBA U18 Asia Cup 2026 Silver Medalist',
        '2026 女子U18日本代表強化合宿選出（4月・6月）': '2026 Japan Women\'s U18 NT Training Camp Selectee (Apr & Jun)',
        'WC2026・IH2026 ベスト8': 'WC 2026 & IH 2026 Quarterfinalist (Top 8)',
        '全7試合出場（4勝3敗・5位）／通算72得点（平均10.3点）・33AST（A/TO 2.75）。※9/19・9/20相手校名はJBA公式日程順対応': '7 GP (4-3, 5th) / 72 PTS (10.3 PPG) & 33 AST (2.75 A/TO). *9/19 & 9/20 opponents matched via official JBA schedule order.',
        '全4試合出場（3勝1敗・3位）／通算39得点（平均9.8点）・15AST・4TO（A/TO 3.75）。準々決勝・福井工大福井戦で21得点6AST': '4 GP (3-1, 3rd) / 39 PTS (9.8 PPG), 15 AST, 4 TO (3.75 A/TO). Scored 21 PTS & 6 AST in QF vs. Fukui Tech Fukui.',
        '全5試合出場（4勝1敗・準優勝・大会ベスト5）／通算43得点（平均8.6点）。準決勝TOゼロ（5AST）、決勝FT 5/5': '5 GP (4-1, Runner-up, All-Tournament Team) / 43 PTS (8.6 PPG). 5 AST / 0 TO in Semifinal, 5/5 FT in Final.',
        '全5試合出場（準優勝・大会MVP＆ベスト5）／通算74得点（平均14.8点）・FT 19/20（95.0%）。決勝・豪州戦は第4Q 18得点を含む25得点6AST': '5 GP (Silver, MVP & All-Star Five) / 74 PTS (14.8 PPG), 19/20 FT (95.0%). 25 PTS & 6 AST (18 PTS in Q4) in Final vs. Australia.',
        '全7試合出場（7位・大会ベスト5）／通算127得点（平均18.1点）・FT 93.9%。準々決勝・豪州戦で32得点（※7/18 NZ・7/19 スロベニアは試合別PTS未確認）': '7 GP (7th, All-Star Five) / 127 PTS (18.1 PPG), 93.9% FT. 32 PTS in QF vs. Australia (*7/18 NZ & 7/19 Slovenia individual game PTS unverified).',
        '全7試合出場（4勝3敗・5位・大会BEST5）／通算118得点（平均16.9点）・3P 17/39（43.6%・大会1位）。※9/19・9/20相手校名はJBA公式日程順対応': '7 GP (4-3, 5th, Best 5) / 118 PTS (16.9 PPG), 17/39 3P (43.6%, #1 in league). *9/19 & 9/20 opponents matched via official JBA schedule order.',
        '全4試合出場（3勝1敗・3位）／通算63得点（平均15.8点※）・24REB。準々決勝・福井工大福井戦で29得点7REB（※準決勝は公表10点と内訳和9点に1点差）': '4 GP (3-1, 3rd) / 63 PTS (15.8 PPG*) & 24 REB. 29 PTS & 7 REB in QF vs. Fukui Tech Fukui (*1-pt discrepancy in SF published PTS vs. shot sum).',
        '全5試合出場（4勝1敗・準優勝・大会ベスト5）／通算73得点（平均14.6点）・3P 13/27（48.1%）。準決勝・京都精華戦で3P 7/11の27得点': '5 GP (4-1, Runner-up, All-Tournament Team) / 73 PTS (14.6 PPG), 13/27 3P (48.1%). 27 PTS on 7/11 3P in Semifinal vs. Kyoto Seika.',
        '全5試合出場（準優勝・C登録）／通算67得点（平均13.4点）・3P 9/21（42.9%）・FT 18/20（90.0%）。決勝・豪州戦で3P 4/8の21得点': '5 GP (Silver, listed at C) / 67 PTS (13.4 PPG), 9/21 3P (42.9%), 18/20 FT (90.0%). 21 PTS (4/8 3P) in Final vs. Australia.',
        '全3試合シックスマン出場（2勝1敗・ベスト8）／通算42得点（平均14.0点）・2P 18/34（52.9%）。準々決勝・桜花学園戦で19得点6REB': '3 GP off the bench (2-1, Top 8) / 42 PTS (14.0 PPG), 18/34 2P (52.9%). 19 PTS & 6 REB in QF vs. Oka Gakuen.',
        '全7試合出場（6位）／通算31得点（平均4.4点）。※JBA公式PDF段ずれにより全項目完全記録は3試合のみ': '7 GP (6th) / 31 PTS (4.4 PPG). *Full box score columns verified for 3 games due to official JBA PDF row-alignment issues.',
        '全4試合（ベスト8）／1回戦・倉吉北戦の個人得点未確認、準々決勝・東海大福岡戦の2点は※非公式ブログ値のため大会平均算出保留': '4 GP (Top 8) / R1 vs. Kurayoshi Kita individual PTS unverified; QF vs. Tokai Univ. Fukuoka (2 PTS*) is from an unofficial blog tally (PPG omitted).',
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
        '文字サイズ切替': 'Text size switcher',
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
        '⇄ 横にスクロールできます': '⇄ Scroll horizontally',
        '横にスクロールできます': 'Scroll horizontally',
        '試合別得点ボックスログ': 'Game-by-game scoring log',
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
        '記録達成クラブ部門': 'Milestone Club categories',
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
        '前の選手カードへ': 'Previous player cards',
        '次の選手カードへ': 'Next player cards',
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
        '攻撃権創出 (OR + STL)': 'Extra Possessions (ORB + STL)',
        '守備的圧力 (DR + 2×(STL+BLK))': 'Defensive Pressure (DRB + 2×(STL+BLK))',
        '堅実性 ((PTS+TR+AST)/TO)': 'Reliability ((PTS+REB+AST)/TOV)',
        'W-League Impact Analytics（BPM 2.0 × PBP 融合スコア）': 'W-League Impact Analytics (BPM 2.0 × PBP Hybrid Score)',
        'ベンチ出場試合の合算スタッツから算出した WIA+（シーズン総合と同基準）': 'Bench WIA+ calculated from games played off the bench',
        '2026-27 アーリーエントリー': '2026-27 Early Entry',
        '比較基準大会': 'Baseline Tournament',
        '大会スタッツ切替': 'Switch tournament stats',
        '身長・ポジション帯分布プロット': 'Height & position distribution plot'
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
        'プレッチェル レイン アシュテン': 'Ashten Layne Prechtel',
        '佐々木 凜': 'Rin Sasaki',
        '高木 美波': 'Minami Takaki',
        '池田 凜': 'Rin Ikeda',
        '仲江 穂果': 'Honoka Nakae',
        '細川 未菜弥': 'Minami Hosokawa',
        '佐々木 杏花': 'Kyoka Sasaki',
        '菊地 実蘭': 'Miran Kikuchi',
        '原 英未': 'Emi Hara',
        '梶西 未知': 'Michi Kajinishi',
        '岡井 遥香': 'Haruka Okai',
        '上岡 こころ': 'Kokoro Kamioka',
        '三次 真歩': 'Maho Mitsugi',
        '衣川 璃来': 'Rico Kinugawa',
        '美浪 ひかる': 'Hikaru Minami',
        '梅村 成理': 'Nari Umemura'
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
        // スペース区切り（日本人・ハーフ・外国籍の「姓 名」登録）は SURNAME GIVEN... 順のため First [Middle] Last へ変換（既に小文字混じりの First Last 登録は順序維持）
        const hasMiddleDot = /[・･]/.test(normJp);
        const isAllCaps = !/[a-z]/.test(clean);
        if (parts.length >= 2 && !hasMiddleDot && isAllCaps) {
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

        const registerPlayerEntry = (p) => {
            if (!p) return;
            const jp = String(p['選手名'] || p.name_ja || '').trim();
            const en = formatPlayerEnName(jp, p['英語名'] || p.name_en);
            if (jp && en) {
                registerNameVariants(map, jp, en);
                const enWords = en.split(/\s+/);
                const enLast = enWords[enWords.length - 1] || '';
                if (/[・･]/.test(jp)) {
                    const dotParts = jp.split(/[・･]/).map(s => s.trim()).filter(Boolean);
                    const dotHead = dotParts[0];
                    const dotTail = dotParts[dotParts.length - 1];
                    addSurname(dotTail, enLast);
                    if (dotHead && enWords[0]) addSurname(dotHead, enWords[0]);
                } else {
                    const firstTok = normalizeJpSpaces(jp).split(' ')[0];
                    addSurname(firstTok, enLast);
                }
            }
        };

        const bundle = (window.APP_STATE && window.APP_STATE.bundle) || window.W_LEAGUE_BUNDLE;
        if (bundle) {
            ['premier', 'future'].forEach(div => {
                const list = (bundle[div] && bundle[div].players) || [];
                list.forEach(registerPlayerEntry);
            });
        }

        const eePlayers = (window.APP_STATE && Array.isArray(window.APP_STATE.earlyEntryPlayers))
            ? window.APP_STATE.earlyEntryPlayers
            : [];
        eePlayers.forEach(registerPlayerEntry);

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
            return `${prefix} ${m[2]} / League Avg ${m[3]}`;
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
            return `${m[1]} Def. Pressure`;
        }
        if ((m = text.match(/^リーグ基準\s*([\d.]+)\s*の\s*([\d.]+)倍$/))) {
            return `${m[2]}x League Avg (${m[1]})`;
        }
        if ((m = text.match(/^ベンチ出場\s*(\d+)\s*\/\s*(\d+)\s*試合[（(]平均([\d.]+)得点[）)]$/))) {
            return `Off the Bench ${m[1]}/${m[2]} GP (${m[3]} PPG)`;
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
            return `${m[1]} TO (AST/TO ${m[2]})`;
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
        if ((m = text.match(/^各(\d+)得点$/))) {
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
        if ((m = text.match(/^シェア\s*(\d+)%$/))) {
            return `${m[1]}% of Team PTS`;
        }
        if ((m = text.match(/^(?:(.+?)\s+)?チーム得点の\s*(\d+)%$/))) {
            return m[1] ? `${translateEntityName(m[1], true)} · ${m[2]}% of Team PTS` : `${m[2]}% of Team PTS`;
        }
        if ((m = text.match(/^(?:(.+?)\s+)?チームASTの\s*(\d+)%$/))) {
            return m[1] ? `${translateEntityName(m[1], true)} · ${m[2]}% of Team AST` : `${m[2]}% of Team AST`;
        }
        if ((m = text.match(/^(.+?)\s+3P成功率$/))) {
            return `${translateEntityName(m[1], true)} 3P%`;
        }
        if ((m = text.match(/^(.+?)\s+((?:STL|BLK|ORB|DRB|2P|3P|FT)\s+\d+(?:・(?:STL|BLK|ORB|DRB|2P|3P|FT)\s+\d+)*)$/))) {
            return `${translateEntityName(m[1], true)} ${m[2]}`;
        }
        if ((m = text.match(/^3P\s*(?:各)?(\d+)本$/))) {
            return `${m[1]} 3PM`;
        }
        if ((m = text.match(/^OR\s*(?:各)?(\d+)本$/))) {
            return `${m[1]} ORB`;
        }
        if ((m = text.match(/^(?:各)?(\d+)アシスト$/))) {
            return `${m[1]} AST`;
        }
        if ((m = text.match(/^(2P|FT|FG|ORB|DR|DRB|REB|TR|AST|STL|BLK)\s*(\d+)本$/))) {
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
        if ((m = text.match(/^全チーム\s*[（(](\d+)[）)]$/))) {
            return `All Teams (${m[1]})`;
        }
        if ((m = text.match(/^最新(\d+)試合$/))) {
            return `Latest ${m[1]} ${Number(m[1]) === 1 ? 'game' : 'games'}`;
        }
        if ((m = text.match(/^参考データ（公式(?:公開)?ボックス(?:スコア)?確認：(\d+)試合）$/))) {
            return `Reference Data (${m[1]} verified box scores)`;
        }
        if ((m = text.match(/^(.+?) 在籍選手とのグラフィカル比較$/))) {
            return `${translateEntityName(m[1])}: Visual Roster Comparison`;
        }
        if ((m = text.match(/^2026-27 在籍ロスター（(\d+)名）のサイズ分布およびポジション帯・チーム平均との得点構造・傾向比較です。$/))) {
            return `Height distribution and scoring/style tendencies vs. the 2026-27 active roster (${m[1]} players).`;
        }
        if ((m = text.match(/^2026-27 在籍ロスター（(\d+)名）のサイズ分布とポジション帯の比較です。$/))) {
            return `Height & position distribution vs. the 2026-27 active roster (${m[1]} players).`;
        }
        if ((m = text.match(/^大卒 \((\d+)\)$/))) {
            return `University (${m[1]})`;
        }
        if ((m = text.match(/^高卒 \((\d+)\)$/))) {
            return `High School (${m[1]})`;
        }
        if ((m = text.match(/^Wリーグ登録身長 \((\d+)cm\)$/))) {
            return `W-League Listed (${m[1]}cm)`;
        }
        if ((m = text.match(/^高校・代表表記幅 \((\d+)〜(\d+)cm\)$/))) {
            return `HS / FIBA Range (${m[1]}–${m[2]}cm)`;
        }
        if ((m = text.match(/^大学・代表表記幅 \((\d+)〜(\d+)cm\)$/))) {
            return `Univ. / NT Range (${m[1]}–${m[2]}cm)`;
        }
        if ((m = text.match(/^加入先在籍選手 \((\d+)名・平均([\d.]+)cm\)$/))) {
            return `Current Roster (${m[1]} players, avg ${m[2]}cm)`;
        }
        if ((m = text.match(/^大会合計 \((\d+)試合\)$/))) {
            return `Total (${m[1]} GP)`;
        }
        if ((m = text.match(/^大会通算 (\d+)得点$/))) {
            return `Total ${m[1]} PTS`;
        }
        if ((m = text.match(/^合計 (\d+:\d+)$/))) {
            return `Total ${m[1]}`;
        }
        if ((m = text.match(/^計(\d+)本 \(OR (\d+) \/ DR (\d+)\)$/))) {
            return `Total ${m[1]} (ORB ${m[2]} / DRB ${m[3]})`;
        }
        if ((m = text.match(/^計(\d+) \/ TO (\d+) \(A\/TO ([\d.]+)\)$/))) {
            return `Total ${m[1]} / TO ${m[2]} (AST/TO ${m[3]})`;
        }
        if ((m = text.match(/^計 STL (\d+) \/ BLK (\d+)$/))) {
            return `Total STL ${m[1]} / BLK ${m[2]}`;
        }
        if ((m = text.match(/^同ポジ帯 \((.+?)\)$/))) {
            return `Pos Group (${m[1].replace(/・/g, '/')})`;
        }
        if ((m = text.match(/^(.+?) 同ポジション帯平均 \((.+?)\)$/))) {
            return `${translateEntityName(m[1])} Pos Group (${m[2].replace(/・/g, '/')})`;
        }
        if ((m = text.match(/^(.+?) チーム平均$/))) {
            return `${translateEntityName(m[1])} Team Avg`;
        }
        if ((m = text.match(/^(.+?) \((U18 TL 2026|IH 2026)(・参考)?\)$/))) {
            return `${translateEntityName(m[1], true)} (${m[2]}${m[3] ? ', Ref.' : ''})`;
        }
        if ((m = text.match(/^#(\d+)\s+(.+?)\s+(\d+)cm$/))) {
            return `#${m[1]} ${translateEntityName(m[2], true)} ${m[3]}cm`;
        }
        if ((m = text.match(/^得点:\s*(\d+)\s*PTS$/))) {
            return `PTS: ${m[1]}`;
        }
        if ((m = text.match(/^注目KPI[:：]\s*(.+)$/))) {
            return `Key KPIs: ${m[1]}`;
        }

        // EE PTSボックスログ ハイライトチップ (badges_ja) ＆ 試合名・補足メモの単位誤訳防止
        if ((m = text.match(/^平均PTS:\s*([\d.]+)(※?)$/))) {
            return `PPG: ${m[1]}${m[2] ? '*' : ''}`;
        }
        if ((m = text.match(/^(\d+)試合平均PTS:\s*([\d.]+)$/))) {
            return `${m[1]}G PPG: ${m[2]}`;
        }
        if ((m = text.match(/^(\d+)試合計:\s*(\d+)点$/))) {
            return `${m[1]}G Total: ${m[2]} PTS`;
        }
        if ((m = text.match(/^平均(AST|STL|TR|OR):\s*([\d.]+)$/))) {
            const kMap = { AST: 'APG', STL: 'SPG', TR: 'RPG', OR: 'ORPG' };
            return `${kMap[m[1]] || m[1]}: ${m[2]}`;
        }
        if ((m = text.match(/^A\/TO:\s*([\d.]+)$/))) {
            return `AST/TO: ${m[1]}`;
        }
        if ((m = text.match(/^(FG%|3P%|2P%|FT%):\s*([\d.]+%)(?:\s*\((\d+)位\))?$/))) {
            return `${m[1]}: ${m[2]}${m[3] ? ` (#${m[3]})` : ''}`;
        }
        if ((m = text.match(/^3P:\s*(\d+\/\d+\s*\([\d.]+%\))$/))) {
            return `3P: ${m[1]}`;
        }
        if ((m = text.match(/^準決勝TO:\s*(\d+)$/))) {
            return `SF TO: ${m[1]}`;
        }
        if ((m = text.match(/^決勝(FT|TR):\s*(.+)$/))) {
            return `Final ${m[1]}: ${m[2]}`;
        }
        if ((m = text.match(/^準決勝:\s*(\d+)(?:得点|点)$/))) {
            return `SF: ${m[1]} PTS`;
        }
        if ((m = text.match(/^(決勝)?豪州戦:\s*(\d+)(?:得点|点)$/))) {
            return `${m[1] ? 'Final ' : ''}vs AUS: ${m[2]} PTS`;
        }
        if ((m = text.match(/^桜花戦:\s*(\d+)(?:得点|点)$/))) {
            return `vs Oka: ${m[1]} PTS`;
        }
        if ((m = text.match(/^チーム順位:\s*(\d+)位$/))) {
            return `Team Finish: #${m[1]}`;
        }
        if ((m = text.match(/^詳細完全:\s*(\d+)試合$/))) {
            return `Full Box: ${m[1]}G`;
        }
        if ((m = text.match(/^確認(\d+)G\s+3P:\s*(\d+\/\d+)$/))) {
            return `Verified ${m[1]}G 3P: ${m[2]}`;
        }
        if (text === '1回戦個人値: 未確認') return 'R1 Box: Unverified';
        if ((m = text.match(/^2回戦慶誠:\s*(\d+)点$/))) return `R2 vs Keisei: ${m[1]} PTS`;
        if ((m = text.match(/^3回戦八雲:\s*(\d+)点$/))) return `R3 vs Yakumo: ${m[1]} PTS`;
        if (text === '大会平均: 算出保留') return 'PPG: N/A';

        // EE 試合ラベル・X軸対戦校・補足メモ
        const eeOppMap = {
            '岐阜女子': 'Gifu Joshi',
            '精華女子': 'Seika Joshi',
            '四日市メリノール': 'Yokkaichi Maryknoll',
            '四日市メリノール学院': 'Yokkaichi Maryknoll',
            'メリノール': 'Maryknoll',
            '京都精華学園': 'Kyoto Seika',
            '京都精華': 'Kyoto Seika',
            '福井工大附福井': 'Fukui Tech Fukui',
            '福井工大福井': 'Fukui Tech Fukui',
            '福井工大': 'Fukui Tech',
            '東海大付福岡': 'Tokai Univ. Fukuoka',
            '東海大福岡': 'Tokai Univ. Fukuoka',
            '東海大福': 'Tokai Fukuoka',
            '大阪薫英女学院': 'Osaka Kun\'ei',
            '大阪薫英': 'Osaka Kun\'ei',
            '松江商業': 'Matsue Shogyo',
            '作新学院': 'Sakushin Gakuin',
            '福大若葉': 'Fukudai Wakaba',
            '宇都宮文星女子': 'Utsunomiya Bunsei',
            '宇都宮文星': 'Utsunomiya Bunsei',
            'チャイニーズタイペイ': 'Chinese Taipei',
            'タイペイ': 'TPE',
            'マレーシア': 'Malaysia',
            '中国': 'China',
            '韓国': 'Korea',
            '豪州': 'Australia',
            'コロンビア': 'Colombia',
            'スロベニア': 'Slovenia',
            'チェコ': 'Czechia',
            'エジプト': 'Egypt',
            'NZ': 'NZ',
            '大阪桐蔭': 'Osaka Toin',
            '富岡東': 'Tomioka Higashi',
            '桜花学園': 'Oka Gakuen',
            '倉吉北': 'Kurayoshi Kita',
            '慶誠': 'Keisei',
            '八雲学園': 'Yakumo Gakuen',
            '八雲': 'Yakumo'
        };
        const eeRoundMap = {
            '1回戦': 'R1',
            '2回戦': 'R2',
            '3回戦': 'R3',
            '準々決勝': 'QF',
            '準々': 'QF',
            '準決勝': 'SF',
            '決勝': 'Final'
        };
        if ((m = text.match(/^(?:(\d{1,2}\/\d{1,2})\s+)?(?:(1回戦|2回戦|3回戦|準々決勝|準々|準決勝|決勝)\s+)?([^\s※（(]+)(※?)(?:\s*[（(](未確認)[）)])?$/))) {
            const dt = m[1] ? `${m[1]} ` : '';
            const rd = m[2] ? `${eeRoundMap[m[2]] || m[2]} ` : '';
            const oppEn = eeOppMap[m[3]];
            if (oppEn) {
                const star = m[4] ? '*' : '';
                const unv = m[5] ? ' (Unverified)' : '';
                return `${dt}${rd}${oppEn}${star}${unv}`;
            }
        }
        if (/^(控\s*\/\s*|MIN\s+|TR\s+\d+|約\d+分|先発（|得点のみ|PDF得点のみ|全選手得点報道|※非公式ブログ値|試合別PTS未確認)/.test(text) || (text.includes(' / ') && /\b(MIN|AST|STL|BLK|TR|TO|FG|2P|3P|FT|EFF)\b/.test(text))) {
            return text
                .replace(/^控\s*\/\s*/, 'Bench / ')
                .replace(/MIN\s*(\d+)分/g, 'MIN $1m')
                .replace(/約(\d+)分/g, '~$1m')
                .replace(/先発（(\d+)分以下）/g, 'Starter (≤$1m)')
                .replace(/得点のみ報道確認/g, 'PTS verified via media report')
                .replace(/得点のみメディア報道確認/g, 'PTS verified via media report')
                .replace(/PDF得点のみ確認/g, 'PTS only verified in PDF')
                .replace(/全選手得点報道・個人数値未確認/g, 'Team-wide scoring reported; individual PTS unverified')
                .replace(/試合別PTS未確認（EFF\s*(\d+)）/g, 'Game PTS unverified (EFF $1)')
                .replace(/試合別PTS未確認（7位確定）/g, 'Game PTS unverified (7th place)')
                .replace(/（非公式EFF\s*(\d+)）/g, ' (unofficial EFF $1)')
                .replace(/（※内訳和(\d+)点）/g, ' (*shot sum $1 PTS)')
                .replace(/重要勝戦/g, 'Key win')
                .replace(/PBP前半DR1・AST1経過確認/g, '1H PBP: 1 DR, 1 AST')
                .replace(/※非公式ブログ値（([^）]+)）/g, '*Unofficial blog tally ($1)');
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
        if ((m = norm.match(/^(.+?)\s*[（(](.+?)[）)]\s*の(?:個人詳細|選手詳細|特別プロフィール)を見る$/))) {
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
    const SPLIT_NAME_SELECTOR = '.hn-marker-hl, .hn-duo-player-name, .hn-on-subject-name, .ma-mvp-name, .ma-winner-name, .ma-row-val, .ma-row-cat, .ee-i18n-rich';
    const MA_CAT_EN_MAP = {
        'TOP SCORER': [{ text: 'Top ', accent: false }, { text: 'Scorer', accent: true }],
        '3PT LEADER': [{ text: '3P', accent: true }, { text: ' Leader', accent: false }],
        'PLAYMAKER': [{ text: 'Assists', accent: true }, { text: ' Leader', accent: false }],
        'SECOND CHANCE': [{ text: 'ORB', accent: true }, { text: ' Leader', accent: false }],
        'BEST DEFENDER': [{ text: 'Best ', accent: false }, { text: 'Defender', accent: true }],
        'BEST SIXTH PLAYER': [{ text: 'Top ', accent: false }, { text: '6th Player', accent: true }]
    };
    const SURNAME_SCOPED_SELECTOR = '.hn-cover-index-player, .twp-mini-sp-surname, .twp-mvp-surname, .tp-chip-name, .tp-leader-name, .tp-leader-pair-btn, .ee-svg-roster-name';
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

            // Matchday Leaders カテゴリ見出し（ツートン構造を保ちつつ i18n 方針に統一）
            if (el.classList && el.classList.contains('ma-row-cat')) {
                const combined = normalizeJpSpaces(el.textContent).toUpperCase();
                const segs = MA_CAT_EN_MAP[combined];
                if (segs && combined !== el.dataset.i18nJaApplied) {
                    el.dataset.i18nJaHtml = el.innerHTML;
                    el.dataset.i18nJaApplied = combined;
                    el.innerHTML = segs.map(seg => `<span class="${seg.accent ? 'ma-row-cat-accent' : 'ma-row-cat-base'}">${seg.text}</span>`).join('');
                    markNotranslate(el);
                    continue;
                }
            }

            // Matchday Leaders 数値＋単位（ma-val-num / ma-val-unit のスタイルを保ちつつ誤訳防止）
            if (el.classList && el.classList.contains('ma-row-val')) {
                const combined = normalizeJpSpaces(el.textContent);
                if (combined && combined !== el.dataset.i18nJaApplied) {
                    const catEl = el.closest && el.closest('.ma-duo-top-cell') && el.closest('.ma-duo-top-cell').querySelector('.ma-row-cat');
                    const isDef = Boolean(catEl && String(catEl.textContent || '').toUpperCase().includes('DEFENDER'));
                    const defMatch = isDef ? combined.match(/^(?:各)?(\d+)本$/) : null;
                    const hit = defMatch ? `${defMatch[1]} STOCKS` : lookupExactOrPattern(combined);
                    if (hit && hit !== combined) {
                        const pm = hit.match(/^([+-]?\d+(?:\.\d+)?)(.*)$/);
                        el.dataset.i18nJaHtml = el.innerHTML;
                        el.dataset.i18nJaApplied = hit;
                        if (pm) {
                            const suf = pm[2] ? `<span class="ma-val-unit">${pm[2]}</span>` : '';
                            el.innerHTML = `<span class="ma-val-num">${pm[1]}</span>${suf}`;
                        } else {
                            el.textContent = hit;
                        }
                        markNotranslate(el);
                        continue;
                    }
                }
            }

            // <span>で姓名分割されているコンテナ（.hn-marker-hl / .hn-duo-player-name / .ma-mvp-name / .ma-winner-name 等）
            if (isSplitTokenContainer(el)) {
                const combined = normalizeJpSpaces(el.textContent).replace(/([・･])\s+/g, '$1');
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
        rebuildPlayerMaps() {
            PLAYER_MAP = null;
            PLAYER_SURNAME_MAP = null;
            buildPlayerMaps();
            if (typeof document !== 'undefined' && document.body && document.body.classList.contains('lang-en') && !isApplying) {
                isApplying = true;
                try {
                    applyDictionaryToSubtree(document.body);
                } finally {
                    isApplying = false;
                }
            }
        },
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
