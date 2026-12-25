#!/usr/bin/env python3
"""
YouTube Data API v3 のみを使用して Wリーグ公式チャンネル (@WLEAGUE_official) の動画一覧を取得し、
既存の選手データJSON (data/w_premire_player_data.json) と連携させて
独自コンテンツ用JSON (data/w_league_videos.json) を生成・差分更新するスクリプト。

使い方:
  export YOUTUBE_API_KEY="YOUR_API_KEY"
  python3 fetch_youtube_videos.py
"""

import argparse
from datetime import datetime, timedelta, timezone
import json
import os
import re
import sys

import requests


# =============================================================================
# 定数設定
# =============================================================================
CHANNEL_HANDLE = "@WLEAGUE_official"
YOUTUBE_API_BASE = "https://www.googleapis.com/youtube/v3"
REQUEST_TIMEOUT = 20
MAX_RESULTS_PER_PAGE = 50
DEFAULT_RECENT_REFRESH_LIMIT = 100

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
PLAYER_DATA_PATH = os.path.join(BASE_DIR, "data", "w_premire_player_data.json")
FALLBACK_FULL_DATA_PATH = os.path.join(BASE_DIR, "data", "w_premire_full_data.json")
OUTPUT_JSON_PATH = os.path.join(BASE_DIR, "data", "w_league_videos.json")
HOME_OUTPUT_JSON_PATH = os.path.join(BASE_DIR, "data", "w_league_videos_home.json")

JST = timezone(timedelta(hours=9))

# チーム名マスターの表記ゆれ・略称マッピング
TEAM_ALIAS_MAP = {
    "ENEOSサンフラワーズ": [
        "ENEOSサンフラワーズ",
        "ENEOS",
        "エネオス",
        "サンフラワーズ",
    ],
    "富士通 レッドウェーブ": [
        "富士通 レッドウェーブ",
        "富士通レッドウェーブ",
        "富士通",
        "レッドウェーブ",
    ],
    "デンソー アイリス": [
        "デンソー アイリス",
        "デンソーアイリス",
        "デンソー",
        "アイリス",
    ],
    "トヨタ自動車 アンテロープス": [
        "トヨタ自動車 アンテロープス",
        "トヨタ自動車アンテロープス",
        "トヨタ自動車",
        "アンテロープス",
    ],
    "シャンソン化粧品 シャンソンVマジック": [
        "シャンソン化粧品 シャンソンVマジック",
        "シャンソン化粧品",
        "シャンソンVマジック",
        "シャンソン",
        "Vマジック",
    ],
    "トヨタ紡織 サンシャインラビッツ": [
        "トヨタ紡織 サンシャインラビッツ",
        "トヨタ紡織サンシャインラビッツ",
        "トヨタ紡織",
        "サンシャインラビッツ",
    ],
    "アイシン ウィングス": [
        "アイシン ウィングス",
        "アイシンウィングス",
        "アイシン",
        "ウィングス",
    ],
    "日立ハイテク クーガーズ": [
        "日立ハイテク クーガーズ",
        "日立ハイテククーガーズ",
        "日立ハイテク",
        "クーガーズ",
    ],
    # フューチャー所属チーム（公式チャンネルに混在する動画向け）
    "三菱電機 コアラーズ": [
        "三菱電機 コアラーズ",
        "三菱電機コアラーズ",
        "三菱電機",
        "コアラーズ",
    ],
    "東京羽田ヴィッキーズ": [
        "東京羽田ヴィッキーズ",
        "東京羽田",
        "羽田ヴィッキーズ",
        "ヴィッキーズ",
    ],
    "山梨クィーンビーズ": [
        "山梨クィーンビーズ",
        "山梨QB",
        "クィーンビーズ",
    ],
    "プレステージインターナショナル アランマーレ": [
        "プレステージインターナショナル アランマーレ",
        "アランマーレ秋田",
        "アランマーレ",
    ],
    "新潟アルビレックスBBラビッツ": [
        "新潟アルビレックスBBラビッツ",
        "新潟アルビレックス",
        "BBラビッツ",
    ],
    "姫路イーグレッツ": [
        "姫路イーグレッツ",
        "イーグレッツ",
    ],
    "SMBC TOKYO SOLUA": [
        "SMBC TOKYO SOLUA",
        "TOKYO SOLUA",
        "SMBC",
    ],
}

# カテゴリ判定キーワード（上から順に優先評価）
CATEGORY_RULES = [
    (
        "highlight",
        re.compile(
            r"ハイライト|ダイジェスト|highlight|recap|digest",
            re.IGNORECASE,
        ),
    ),
    (
        "full_game",
        re.compile(
            r"フル試合|フルマッチ|見逃し|全編|試合映像|full\s*game|full\s*match|アーカイブ",
            re.IGNORECASE,
        ),
    ),
    (
        "interview",
        re.compile(
            r"インタビュー|記者会見|会見|interview|コメント|対談|トーク",
            re.IGNORECASE,
        ),
    ),
    (
        "play_pickup",
        re.compile(
            r"好プレー|好プレイ|スーパープレー|ビッグプレー|ベストプレー|"
            r"プレー集|プレイ集|ピックアップ|pick\s*up|"
            r"top\s*\d+|トップ\s*\d+|best\s*play|ブザービーター集",
            re.IGNORECASE,
        ),
    ),
]

# 接戦判定キーワード
CLOSE_GAME_KEYWORD_RE = re.compile(
    r"接戦|ブザービーター|逆転|延長|(?<![A-Za-z])OT(?:\d+)?(?![A-Za-z])",
    re.IGNORECASE,
)

# ISO 8601 duration パース用 (例: PT1H5M42S, PT5M42S, PT45S)
ISO_DURATION_RE = re.compile(
    r"^P(?:(?P<days>\d+)D)?T(?:(?P<hours>\d+)H)?(?:(?P<minutes>\d+)M)?(?:(?P<seconds>\d+)S)?$"
)

# スコア抽出用パターン（例: 78-76, 82対80, 78－76, 78–76）
SCORE_PATTERN_RE = re.compile(
    r"(?<![0-9/年:])(\d{2,3})\s*(?:[-－ー–—]|対)\s*(\d{2,3})(?![0-9/月日:])"
)


# =============================================================================
# ユーティリティ関数
# =============================================================================
def normalize_text(text):
    """比較用に空白・中黒・異体字を正規化する"""
    if not text:
        return ""
    s = re.sub(r"[\s\u3000・]+", "", str(text))
    return s.replace("髙", "高").replace("﨑", "崎")


def parse_iso8601_duration(duration_str):
    """
    ISO 8601 形式の再生時間 (例: PT5M42S, PT1H02M15S) を
    MM:SS (1時間以上は H:MM:SS) 形式に変換する。
    """
    if not duration_str:
        return ""
    m = ISO_DURATION_RE.match(duration_str.strip())
    if not m:
        return ""
    days = int(m.group("days") or 0)
    hours = int(m.group("hours") or 0) + days * 24
    minutes = int(m.group("minutes") or 0)
    seconds = int(m.group("seconds") or 0)
    if hours > 0:
        return f"{hours}:{minutes:02d}:{seconds:02d}"
    return f"{minutes:02d}:{seconds:02d}"


def build_player_id(player_obj, index):
    """選手オブジェクトから一意なIDを生成する"""
    for key in ("id", "player_id"):
        if player_obj.get(key):
            return str(player_obj[key])
    team = normalize_text(player_obj.get("チーム名", ""))
    number = str(player_obj.get("背番号", "")).strip()
    name = normalize_text(player_obj.get("選手名", ""))
    if team and number:
        return f"{team}_{number}"
    if name:
        return name
    return f"player_{index}"


def load_player_and_team_masters():
    """
    data/w_premire_player_data.json から選手マスターとチームマスターを読み込む。
    ファイルが存在しない場合は data/w_premire_full_data.json にフォールバックする。
    """
    raw_players = []

    if os.path.isfile(PLAYER_DATA_PATH):
        with open(PLAYER_DATA_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, list):
            raw_players = data
        elif isinstance(data, dict) and isinstance(data.get("players"), list):
            raw_players = data["players"]
    elif os.path.isfile(FALLBACK_FULL_DATA_PATH):
        print(
            f"[INFO] {PLAYER_DATA_PATH} が見つからないため "
            f"{FALLBACK_FULL_DATA_PATH} から選手マスターを読み込みます。"
        )
        with open(FALLBACK_FULL_DATA_PATH, "r", encoding="utf-8") as f:
            full_data = json.load(f)
        for league_key in ("premier", "future"):
            league_block = full_data.get(league_key, {})
            if isinstance(league_block, dict) and isinstance(league_block.get("players"), list):
                raw_players.extend(league_block["players"])
    else:
        print(
            f"[WARN] 選手データファイルが見つかりません: {PLAYER_DATA_PATH}\n"
            "       選手タグ付けなしで処理を続行します。",
            file=sys.stderr,
        )

    player_master = []
    seen_player_keys = set()
    team_aliases = {k: list(v) for k, v in TEAM_ALIAS_MAP.items()}

    for idx, p in enumerate(raw_players):
        name = str(p.get("選手名", "")).strip()
        team = str(p.get("チーム名", "")).strip()

        if team and team not in team_aliases:
            team_aliases[team] = [team, team.replace(" ", "")]

        if not name:
            continue

        norm_name = normalize_text(name)
        if len(norm_name) < 2:
            continue

        pid = build_player_id(p, idx)
        dedup_key = (pid, norm_name)
        if dedup_key in seen_player_keys:
            continue
        seen_player_keys.add(dedup_key)

        player_master.append(
            {
                "id": pid,
                "name": name,
                "norm_name": norm_name,
            }
        )

    # 長い名前から優先照合（部分一致の誤爆抑制）
    player_master.sort(key=lambda x: len(x["norm_name"]), reverse=True)
    return player_master, team_aliases


def load_existing_videos():
    """既存の data/w_league_videos.json を読み込み、(既存動画リスト, video_idセット, views_updated_at) を返す"""
    if not os.path.isfile(OUTPUT_JSON_PATH):
        return [], set(), ""

    try:
        with open(OUTPUT_JSON_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, json.JSONDecodeError) as exc:
        print(
            f"[WARN] 既存JSONの読み込みに失敗したため新規作成扱いにします: {exc}",
            file=sys.stderr,
        )
        return [], set(), ""

    videos = data.get("videos", []) if isinstance(data, dict) else []
    if not isinstance(videos, list):
        videos = []

    views_updated_at = (
        str(data.get("views_updated_at", "") or "") if isinstance(data, dict) else ""
    )

    existing_ids = {
        str(v["video_id"]) for v in videos if isinstance(v, dict) and v.get("video_id")
    }
    return videos, existing_ids, views_updated_at


# =============================================================================
# コンテンツ解析・タグ付けロジック
# =============================================================================
def classify_category(title):
    """動画タイトルからカテゴリを自動判定する"""
    text = title or ""
    for category, pattern in CATEGORY_RULES:
        if pattern.search(text):
            return category
    return "other"


def extract_teams(title, description, team_aliases):
    """タイトルおよび概要欄から登場チームを抽出する（出現順・重複なし）"""
    combined = f"{title or ''}\n{description or ''}"
    combined_lower = combined.lower()
    matched = []

    for canonical_team, aliases in team_aliases.items():
        first_pos = None
        for alias in aliases:
            if not alias:
                continue
            pos = combined_lower.find(alias.lower())
            if pos != -1 and (first_pos is None or pos < first_pos):
                first_pos = pos
        if first_pos is not None:
            matched.append((first_pos, canonical_team))

    matched.sort(key=lambda x: x[0])
    return [team for _, team in matched]


def extract_scores(title, description):
    """
    タイトル・概要欄から試合スコア（例: 78-76, 82対80）を抽出する。
    シーズン表記 (26-27 等) や日付 (12-06 等) を誤検出しないよう範囲フィルタをかける。
    """
    # タイトルを優先して検索し、見つからなければ概要欄を検索
    for text in (title or "", description or ""):
        for m in SCORE_PATTERN_RE.finditer(text):
            raw = m.group(0)
            s1 = int(m.group(1))
            s2 = int(m.group(2))

            # シーズン表記 (例: 24-25, 25-26, 26-27) を除外
            if "対" not in raw and 20 <= s1 <= 35 and s2 == s1 + 1:
                continue

            # バスケットボールの試合スコアとして妥当な範囲 (30〜160点)
            if 30 <= s1 <= 160 and 30 <= s2 <= 160:
                return {
                    "score_a": s1,
                    "score_b": s2,
                    "point_diff": abs(s1 - s2),
                }
    return None


def judge_close_game(title, description, scores):
    """接戦フラグを判定する"""
    if scores is not None and scores.get("point_diff", 999) <= 5:
        return True
    combined = f"{title or ''}\n{description or ''}"
    return bool(CLOSE_GAME_KEYWORD_RE.search(combined))


def extract_featured_players(title, description, player_master):
    """タイトルおよび概要欄に登場する選手をマスターと照合して抽出する"""
    norm_text = normalize_text(f"{title or ''}\n{description or ''}")
    if not norm_text:
        return []

    featured = []
    seen_ids = set()
    for p in player_master:
        if p["norm_name"] in norm_text and p["id"] not in seen_ids:
            seen_ids.add(p["id"])
            featured.append(
                {
                    "id": p["id"],
                    "name": p["name"],
                }
            )
    return featured


# =============================================================================
# YouTube Data API v3 クライアント
# =============================================================================
class YouTubeAPIError(RuntimeError):
    """YouTube Data API 呼び出し時の例外"""


class YouTubeClient:
    def __init__(self, api_key):
        self.api_key = api_key
        self.session = requests.Session()
        self.quota_used = 0

    def _get(self, endpoint, params, quota_cost=1):
        url = f"{YOUTUBE_API_BASE}/{endpoint}"
        req_params = dict(params)
        req_params["key"] = self.api_key

        try:
            resp = self.session.get(url, params=req_params, timeout=REQUEST_TIMEOUT)
        except requests.RequestException as exc:
            raise YouTubeAPIError(
                f"ネットワークエラーが発生しました ({endpoint}): {exc}"
            ) from exc

        self.quota_used += quota_cost

        if resp.status_code != 200:
            detail = ""
            try:
                err_json = resp.json()
                err_obj = err_json.get("error", {})
                reason = ""
                errors = err_obj.get("errors", [])
                if errors and isinstance(errors, list):
                    reason = errors[0].get("reason", "")
                msg = err_obj.get("message", "")
                detail = f"reason={reason}, message={msg}" if reason else msg
            except ValueError:
                detail = resp.text[:300]
            raise YouTubeAPIError(
                f"YouTube API エラー (HTTP {resp.status_code}, {endpoint}): {detail}"
            )

        try:
            return resp.json()
        except ValueError as exc:
            raise YouTubeAPIError(
                f"YouTube API レスポンスのJSON解析に失敗しました ({endpoint}): {exc}"
            ) from exc

    def fetch_uploads_playlist_id(self, handle):
        """
        channels.list (part=contentDetails, forHandle=...) で
        アップロード済み動画のプレイリストIDを取得する (1 unit)。
        """
        data = self._get(
            "channels",
            {
                "part": "contentDetails",
                "forHandle": handle,
            },
            quota_cost=1,
        )
        items = data.get("items", [])
        if not items:
            raise YouTubeAPIError(
                f"チャンネルが見つかりませんでした (forHandle={handle})。"
            )
        uploads_id = (
            items[0]
            .get("contentDetails", {})
            .get("relatedPlaylists", {})
            .get("uploads")
        )
        if not uploads_id:
            raise YouTubeAPIError(
                f"uploads プレイリストIDを取得できませんでした (forHandle={handle})。"
            )
        return uploads_id

    def fetch_new_playlist_items(self, playlist_id, existing_ids):
        """
        playlistItems.list を新着順に辿り、existing_ids に含まれる動画に
        到達した時点で即座にページネーションを終了して新規動画リストを返す (1 unit/page)。
        """
        new_items = []
        seen_new_ids = set()
        page_token = None

        while True:
            params = {
                "part": "snippet,contentDetails",
                "playlistId": playlist_id,
                "maxResults": MAX_RESULTS_PER_PAGE,
            }
            if page_token:
                params["pageToken"] = page_token

            data = self._get("playlistItems", params, quota_cost=1)
            items = data.get("items", [])
            if not items:
                break

            reached_existing = False
            for item in items:
                snippet = item.get("snippet", {})
                content_details = item.get("contentDetails", {})
                video_id = content_details.get("videoId") or snippet.get(
                    "resourceId", {}
                ).get("videoId")

                if not video_id:
                    continue

                # すでに取得済みの動画に到達したらページネーション打ち切り
                if video_id in existing_ids:
                    reached_existing = True
                    break

                if video_id in seen_new_ids:
                    continue
                seen_new_ids.add(video_id)

                published_at = content_details.get("videoPublishedAt") or snippet.get(
                    "publishedAt", ""
                )
                new_items.append(
                    {
                        "video_id": video_id,
                        "title": snippet.get("title", ""),
                        "description": snippet.get("description", ""),
                        "published_at": published_at,
                    }
                )

            if reached_existing:
                break

            page_token = data.get("nextPageToken")
            if not page_token:
                break

        return new_items

    def fetch_video_details(self, video_ids):
        """
        videos.list (part=contentDetails,statistics) を最大50件ずつバッチ取得し、
        {video_id: {"duration": "MM:SS", "view_count": int | None}} を返す (1 unit / 50件)。
        """
        details_map = {}
        for i in range(0, len(video_ids), MAX_RESULTS_PER_PAGE):
            chunk = video_ids[i : i + MAX_RESULTS_PER_PAGE]
            data = self._get(
                "videos",
                {
                    "part": "contentDetails,statistics",
                    "id": ",".join(chunk),
                },
                quota_cost=1,
            )
            for item in data.get("items", []):
                vid = item.get("id")
                if not vid:
                    continue
                iso_dur = item.get("contentDetails", {}).get("duration", "")
                raw_views = item.get("statistics", {}).get("viewCount")
                try:
                    view_count = int(raw_views) if raw_views is not None else None
                except (TypeError, ValueError):
                    view_count = None

                details_map[vid] = {
                    "duration": parse_iso8601_duration(iso_dur),
                    "view_count": view_count,
                }
        return details_map


# =============================================================================
# メイン処理
# =============================================================================
def build_video_record(raw_item, detail_info, player_master, team_aliases):
    """APIから取得した生データとマスターを結合して出力用動画オブジェクトを構築する"""
    vid = raw_item["video_id"]
    title = raw_item["title"]
    description = raw_item["description"]

    scores = extract_scores(title, description)
    teams = extract_teams(title, description, team_aliases)
    is_close = judge_close_game(title, description, scores)
    featured_players = extract_featured_players(title, description, player_master)

    return {
        "video_id": vid,
        "url": f"https://www.youtube.com/watch?v={vid}",
        "embed_url": f"https://www.youtube.com/embed/{vid}",
        "published_at": raw_item["published_at"],
        "duration": detail_info.get("duration", ""),
        "view_count": detail_info.get("view_count"),
        "title": title,
        "category": classify_category(title),
        "teams": teams,
        "scores": scores,
        "is_close_game": is_close,
        "featured_players": featured_players,
    }


def save_videos_json(videos, views_updated_at=""):
    """data/w_league_videos.json と HOME表示用の超軽量JSONを保存する"""
    os.makedirs(os.path.dirname(OUTPUT_JSON_PATH), exist_ok=True)
    updated_at = datetime.now(JST).isoformat(timespec="seconds")
    payload = {
        "updated_at": updated_at,
        "views_updated_at": views_updated_at or "",
        "total_count": len(videos),
        "videos": videos,
    }
    with open(OUTPUT_JSON_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))

    # HOMEタブ用：最新動画を中心に上位12本だけを抽出した超軽量JSON（数KB）
    home_payload = {
        "updated_at": updated_at,
        "total_count": len(videos),
        "videos": videos[:12],
    }
    with open(HOME_OUTPUT_JSON_PATH, "w", encoding="utf-8") as f:
        json.dump(home_payload, f, ensure_ascii=False, separators=(",", ":"))


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Wリーグ公式YouTube動画一覧の差分取得および再生回数更新スクリプト"
    )
    parser.add_argument(
        "--refresh-views",
        choices=("auto", "all", "recent", "none"),
        default="auto",
        help=(
            "既存動画の再生回数更新モード: "
            "auto=1日1回全件＋同日2回目以降は直近N件 (デフォルト), "
            "all=全件更新, recent=直近N件のみ更新, none=既存動画は更新しない"
        ),
    )
    parser.add_argument(
        "--recent-limit",
        type=int,
        default=DEFAULT_RECENT_REFRESH_LIMIT,
        help=f"recentモード時に再生回数を更新する直近動画件数 (デフォルト: {DEFAULT_RECENT_REFRESH_LIMIT})",
    )
    return parser.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)
    api_key = os.environ.get("YOUTUBE_API_KEY", "").strip()
    if not api_key:
        print(
            "[ERROR] 環境変数 YOUTUBE_API_KEY が設定されていません。\n"
            "        実行前に以下のように設定してください:\n"
            '        export YOUTUBE_API_KEY="あなたのYouTube Data API v3キー"',
            file=sys.stderr,
        )
        return 1

    print(f"=== Wリーグ公式YouTube動画取得 ({CHANNEL_HANDLE}) ===")

    # 1. マスターデータおよび既存JSONの読み込み
    player_master, team_aliases = load_player_and_team_masters()
    existing_videos, existing_ids, prev_views_updated_at = load_existing_videos()
    print(
        f"[INFO] 選手マスター: {len(player_master)}名 / "
        f"チームマスター: {len(team_aliases)}チーム / "
        f"既存動画: {len(existing_videos)}件"
    )

    now_jst = datetime.now(JST)
    today_jst = now_jst.strftime("%Y-%m-%d")
    last_full_refresh_date = prev_views_updated_at[:10]

    # 既存動画の再生回数更新対象を決定
    refresh_mode = args.refresh_views
    did_full_refresh = False
    if refresh_mode == "all":
        refresh_targets = existing_videos
        did_full_refresh = bool(existing_videos)
    elif refresh_mode == "recent":
        limit = max(0, args.recent_limit)
        refresh_targets = existing_videos[:limit]
    elif refresh_mode == "none":
        refresh_targets = []
    else:
        # auto: 当日初回は全件、当日2回目以降は直近N件を更新
        if existing_videos and last_full_refresh_date != today_jst:
            refresh_targets = existing_videos
            did_full_refresh = True
        else:
            limit = max(0, args.recent_limit)
            refresh_targets = existing_videos[:limit]

    client = YouTubeClient(api_key)

    try:
        # 2. uploads プレイリストID取得 (1 unit)
        uploads_playlist_id = client.fetch_uploads_playlist_id(CHANNEL_HANDLE)
        print(f"[INFO] uploads プレイリストID取得完了: {uploads_playlist_id}")

        # 3. 差分のみ新着動画を取得 (1 unit / 50件)
        new_raw_items = client.fetch_new_playlist_items(
            uploads_playlist_id, existing_ids
        )

        # 4. 新規動画の詳細（再生時間・再生回数）をバッチ補完 (1 unit / 50件)
        details_map = {}
        if new_raw_items:
            new_video_ids = [item["video_id"] for item in new_raw_items]
            details_map = client.fetch_video_details(new_video_ids)

        # 5. 既存動画の再生回数をバッチ更新 (1 unit / 50件)
        updated_existing_count = 0
        if refresh_targets:
            target_ids = [
                v["video_id"]
                for v in refresh_targets
                if isinstance(v, dict) and v.get("video_id")
            ]
            refreshed_map = client.fetch_video_details(target_ids)
            for v in refresh_targets:
                if not isinstance(v, dict):
                    continue
                vid = v.get("video_id")
                info = refreshed_map.get(vid)
                if not info:
                    continue
                changed = False
                new_vc = info.get("view_count")
                if new_vc is not None and v.get("view_count") != new_vc:
                    v["view_count"] = new_vc
                    changed = True
                if not v.get("duration") and info.get("duration"):
                    v["duration"] = info["duration"]
                    changed = True
                if changed:
                    updated_existing_count += 1

    except YouTubeAPIError as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        print(
            f"[INFO] 中断までの推定消費クォータ: {client.quota_used} units",
            file=sys.stderr,
        )
        return 1

    if not new_raw_items and updated_existing_count == 0 and not did_full_refresh:
        print(
            f"[INFO] 新規動画・再生回数の変更はありませんでした。"
            f"（既存: {len(existing_videos)}件 / 推定消費クォータ: {client.quota_used} units）"
        )
        # 初回で既存ファイルが未作成の場合のみ空ファイルを作成
        if not os.path.isfile(OUTPUT_JSON_PATH):
            save_videos_json([], views_updated_at="")
        return 0

    # 6. 新規動画を自動解析・タグ付けして先頭に追加
    new_records = [
        build_video_record(
            item,
            details_map.get(item["video_id"], {}),
            player_master,
            team_aliases,
        )
        for item in new_raw_items
    ]
    merged_videos = new_records + existing_videos

    views_updated_at = (
        now_jst.isoformat(timespec="seconds")
        if did_full_refresh
        else prev_views_updated_at
    )

    # 7. JSON保存
    save_videos_json(merged_videos, views_updated_at=views_updated_at)

    refresh_scope = (
        f"全件 ({len(refresh_targets)}件)"
        if did_full_refresh
        else f"直近 ({len(refresh_targets)}件)"
    )
    print("--------------------------------------------------")
    print(f"[DONE] 保存先: {OUTPUT_JSON_PATH}")
    print(f"[DONE] 新規追加件数: {len(new_records)}件")
    print(
        f"[DONE] 既存再生回数更新: {updated_existing_count}件 "
        f"(対象: {refresh_scope})"
    )
    print(f"[DONE] 合計保存件数: {len(merged_videos)}件")
    print(f"[DONE] 推定消費クォータ: {client.quota_used} units")
    print("--------------------------------------------------")
    return 0


if __name__ == "__main__":
    sys.exit(main())
