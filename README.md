# gcal2obs-gas - Google Calendar to Obsidian Sync

Google CalendarのイベントをObsidianのデイリーノートに自動同期するGoogle Apps Script (GAS) プロジェクトです。

## 🎯 概要

このプロジェクトは、Google Cloud Functions版 `gcal2obsidian` をGoogle Apps Scriptで完全に再現したものです。GAS版を使用することで、**月額 $2-5 のコストを $0 に削減**できます。

## 📁 プロジェクト構成

```
gcal2obs-gas-pub/
├── Code.gs              # メインのGASスクリプト
└── README.md            # このファイル
```

## ✨ 主な機能

- **複数カレンダー対応**: 複数のGoogleカレンダーからイベントを取得
- **WebDAV統合**: WebDAV経由でObsidianファイルを直接更新
- **日本語曜日対応**: 日本語の曜日表示に対応（例：📅2025-10-26(日).md）
- **冪等性**: 重複実行しても同じイベントが複数回追記されない
- **柔軟な設定**: ファイル名フォーマット、見出し、サブディレクトリなどをカスタマイズ可能
- **エラーハンドリング**: 堅牢なエラー処理とログ出力
- **自動実行**: 時間ベースのトリガーで自動実行
- **セクション置換**: 既存ファイルの内容を保持しつつ、カレンダーセクションのみを更新

## 🚀 セットアップ手順

### 1. Google Apps Scriptプロジェクトの作成

1. [Google Apps Script](https://script.google.com/) にアクセス
2. 「新しいプロジェクト」をクリック
3. プロジェクト名を `gcal2obsidian-gas` に変更

### 2. スクリプトの配置

1. `Code.gs` ファイルの内容を削除
2. このリポジトリの `Code.gs` の内容をコピー&ペースト

### 3. 設定の変更

`Code.gs`の冒頭で以下を設定（定数として直接定義）：

```javascript
// WebDAV設定
const WEBDAV_URL = 'https://your-webdav-server.com/dav/';
const WEBDAV_USERNAME = 'your-username';
const WEBDAV_PASSWORD = 'your-password';

// Obsidian設定
const OBSIDIAN_VAULT_PATH = 'your-obsidian-vault';
const DAILY_NOTE_FORMAT = '📅%Y-%m-%d(%a)';
const DAILY_NOTE_EXTENSION = '.md';
const DAILY_NOTE_SUBDIR = '🔒️Private/📅Daily Note/';
const CALENDAR_HEADING = '### 🔵予定（Google カレンダー）';

// カレンダー設定（配列形式）
const CALENDAR_IDS = [
  'your-email@gmail.com',
  'calendar-id@group.calendar.google.com'
];

// 同期設定
const SYNC_DAYS = 1; // 過去何日分を同期するか（1なら本日分のみ）
const TIMEZONE = 'Asia/Tokyo';
```

### 4. Google Calendar APIの有効化

1. スクリプトエディタで「サービス」をクリック
2. 「サービスを追加」をクリック
3. 「Google Calendar API」を検索して追加
4. 識別子を `Calendar` に設定

### 5. Googleカレンダーの権限設定

1. 同期したいカレンダーを開く
2. カレンダー設定 → 「カレンダーへのアクセス権限」
3. 「特定のユーザーと共有」で、GASスクリプトを実行するGoogleアカウントを追加
4. 権限を「変更イベントの表示」に設定

### 6. 初回テスト実行

1. スクリプトエディタで `testConfig()` 関数を実行
2. 設定が正しく読み込まれることを確認
3. `testFileNameAndExistence()` 関数でファイル名生成と存在確認をテスト
4. `runManualSync()` 関数を実行して手動同期をテスト

### 7. 自動実行の設定

1. スクリプトエディタで「トリガー」をクリック
2. 「トリガーを追加」をクリック
3. 以下の設定を行う：
   - **実行する関数**: `syncGcalToObsidian`
   - **イベントソース**: `時間主導型`
   - **時間ベースのトリガーのタイプ**: `日タイマー`
   - **時刻を選択**: `午前8時〜9時` (任意の時刻)

## 📝 出力形式

デイリーノートは以下の形式で作成・更新されます：

**ファイル名:** `📅2025-10-26(日).md`

**内容:**
```markdown
### 🔵予定（Google カレンダー）

| 時間 | 種別 | 予定 |
|------|------|------|
| 09:00-10:00 | Private | 会議タイトル |
| 12:00-13:00 | Work | ランチミーティング |
| 14:30-16:00 | Private | プレゼンテーション準備 |
| 終日 | Private | 有給休暇 |
```

## 🔧 カスタマイズ

### ファイル名フォーマットの変更

`DAILY_NOTE_FORMAT` でファイル名をカスタマイズできます：

```javascript
// 例: 2025-10-26-daily.md
const DAILY_NOTE_FORMAT = '%Y-%m-%d-daily';

// 例: 2025年10月26日_日曜日.md
const DAILY_NOTE_FORMAT = '%Y年%m月%d日_%a曜日';
```

### サブディレクトリの使用

`DAILY_NOTE_SUBDIR` でサブディレクトリを指定：

```javascript
// 例: Daily Notes/2025-10-26.md
const DAILY_NOTE_SUBDIR = 'Daily Notes/';

// 例: 2025/10/2025-10-26.md
const DAILY_NOTE_SUBDIR = '%Y/%m/';
```

### 見出しの変更

`CALENDAR_HEADING` でカレンダーセクションの見出しを変更：

```javascript
// 例: ### 📅 今日の予定
const CALENDAR_HEADING = '### 📅 今日の予定';

// 例: ### 🗓️ Google Calendar
const CALENDAR_HEADING = '### 🗓️ Google Calendar';
```

## 🛠️ 使用方法

### 手動実行

スクリプトエディタで `runManualSync()` 関数を実行：

```javascript
function runManualSync() {
  return syncGcalToObsidian();
}
```

### 自動実行

設定したトリガーにより、指定した時刻に自動実行されます。

### 設定の確認

`testConfig()` 関数で現在の設定を確認できます：

```javascript
function testConfig() {
  // 設定の検証と表示
}
```

### ファイル名生成と存在確認のテスト

`testFileNameAndExistence()` 関数でファイル名生成と存在確認をテスト：

```javascript
function testFileNameAndExistence() {
  // ファイル名生成と存在確認のテスト
}
```

### 本日のファイルでのテスト

`testTodaySync()` 関数で本日のファイルでの同期をテスト：

```javascript
function testTodaySync() {
  // 本日のファイルでの同期テスト
}
```

## 📊 コスト比較

| 項目 | Google Cloud Functions | Google Apps Script |
|------|----------------------|-------------------|
| **月額コスト** | $2-5 | **$0** |
| **年間コスト** | $24-60 | **$0** |
| **削減効果** | - | **100%削減** |

## 🔍 トラブルシューティング

### よくある問題

#### 1. 認証エラー
- Googleカレンダーの共有設定を確認
- GASスクリプトを実行するアカウントにカレンダーアクセス権限があるか確認

#### 2. WebDAV接続エラー
- WebDAVのURL、ユーザー名、パスワードを確認
- WebDAVサーバーがアクセス可能か確認
- ネットワーク接続を確認

#### 3. ファイルが作成されない
- `OBSIDIAN_VAULT_PATH` が正しいか確認
- WebDAVサーバー上でディレクトリが存在するか確認
- 書き込み権限があるか確認

#### 4. イベントが取得されない
- `CALENDAR_IDS` の形式が正しいか確認（配列形式）
- カレンダーIDが正しいか確認
- カレンダーの共有設定を確認

#### 5. 既存ファイルが置換される
- `replaceHeadingContent` 関数が正しく動作しているか確認
- ファイル存在確認が正しく動作しているか確認

### ログの確認

GASの実行ログは以下の手順で確認できます：

1. スクリプトエディタで「実行」をクリック
2. 「表示」→「ログ」をクリック
3. 実行ログを確認

### デバッグ方法

1. `testConfig()` 関数で設定を確認
2. `testFileNameAndExistence()` 関数でファイル名生成と存在確認をテスト
3. `runManualSync()` 関数で手動実行
4. ログでエラーの詳細を確認

## 🔒 セキュリティ考慮事項

- WebDAVパスワードは強力なものを使用
- 設定はコード内で直接管理（スクリプトプロパティは使用しない）
- 必要に応じてGASスクリプトの実行権限を制限

## 📈 パフォーマンス

- **実行時間**: 通常1-3分以内
- **メモリ使用量**: 最小限
- **API制限**: Google Calendar APIの制限内で動作
- **WebDAV制限**: WebDAVサーバーの制限内で動作

## 🆚 Cloud Functions版との比較

| 機能 | Cloud Functions版 | GAS版 |
|------|------------------|-------|
| **コスト** | 月額 $2-5 | **$0** |
| **セットアップ** | 複雑（GCP設定必要） | **簡単（GASのみ）** |
| **認証** | サービスアカウント | **Googleアカウント** |
| **スケジューリング** | Cloud Scheduler | **GASトリガー** |
| **ログ** | Cloud Logging | **GASログ** |
| **メンテナンス** | GCP管理 | **GAS管理** |
| **設定管理** | 環境変数 | **コード内定数** |

## 📞 サポート

問題が発生した場合は、以下の情報を含めて報告してください：

- 実行した関数名
- エラーメッセージ
- 設定した定数（パスワード以外）
- 実行日時

## 📄 ライセンス

このプロジェクトはMITライセンスの下で公開されています。

## 🔄 更新履歴

- **v1.0.0** (2025-10-26): 初回リリース
  - Google Cloud Functions版の完全再現
  - WebDAV統合
  - 複数カレンダー対応
  - 日本語曜日対応
  - 自動実行機能
  - セクション置換機能
  - 堅牢なエラーハンドリング

---

**注意**: このGAS版は元のCloud Functions版と同等の機能を提供し、コストを大幅に削減できます。移行を検討する際は、まず手動実行でテストを行い、問題がないことを確認してから自動実行を設定してください。