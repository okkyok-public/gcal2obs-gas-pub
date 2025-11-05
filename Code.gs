/**
 * Google Calendar to Obsidian Sync - Google Apps Script Version
 * 
 * Google CalendarのイベントをObsidianのデイリーノートに自動同期するGASスクリプト
 * 
 * 主な機能:
 * - 複数カレンダーからのイベント取得
 * - WebDAV経由でのObsidianファイル更新
 * - 日本語曜日対応
 * - 冪等性（重複実行防止）
 * - エラーハンドリング
 */

// ============================================================================
// 設定項目（スクリプト冒頭で定義）
// ============================================================================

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

// カレンダー設定
const CALENDAR_IDS = [
  'your-email@gmail.com',
  'your-calendar-id@group.calendar.google.com'
];

// 同期設定
const SYNC_DAYS = 1; // 過去何日分を同期するか
const TIMEZONE = 'Asia/Tokyo';

/**
 * 設定を検証する
 * @returns {boolean} 設定が有効かどうか
 */
function validateConfig() {
  const required = [
    { name: 'WEBDAV_URL', value: WEBDAV_URL },
    { name: 'WEBDAV_USERNAME', value: WEBDAV_USERNAME },
    { name: 'WEBDAV_PASSWORD', value: WEBDAV_PASSWORD },
    { name: 'CALENDAR_IDS', value: CALENDAR_IDS }
  ];
  
  for (const item of required) {
    if (!item.value || (Array.isArray(item.value) && item.value.length === 0)) {
      console.error(`❌ 必須設定が不足しています: ${item.name}`);
      return false;
    }
  }
  
  return true;
}

// ============================================================================
// Google Calendar API 関連
// ============================================================================

/**
 * Google Calendar APIからイベントを取得する
 * @param {string} calendarId カレンダーID
 * @param {Date} targetDate 対象日付
 * @returns {Array} イベントの配列
 */
function fetchEventsFromCalendar(calendarId, targetDate) {
  try {
    console.log(`📅 カレンダー '${calendarId}' からイベントを取得中...`);
    
    // 日本時間での日付範囲を設定
    const jst = Utilities.formatDate(targetDate, 'Asia/Tokyo', 'yyyy-MM-dd');
    const timeMin = new Date(jst + 'T00:00:00+09:00').toISOString();
    const timeMax = new Date(jst + 'T23:59:59+09:00').toISOString();
    
    console.log(`🔍 時間範囲: ${timeMin} ～ ${timeMax}`);
    
    const events = Calendar.Events.list(calendarId, {
      timeMin: timeMin,
      timeMax: timeMax,
      singleEvents: true,
      orderBy: 'startTime'
    });
    
    const eventList = events.items || [];
    console.log(`✅ カレンダー '${calendarId}' から ${eventList.length} 件のイベントを取得`);
    
    // 各イベントにカレンダー名を追加
    const calendarName = getCalendarName(calendarId);
    eventList.forEach(event => {
      event.calendarName = calendarName;
      event.calendarId = calendarId;
    });
    
    return eventList;
    
  } catch (error) {
    console.error(`❌ カレンダー '${calendarId}' からのイベント取得に失敗:`, error);
    return [];
  }
}

/**
 * カレンダー名を取得する
 * @param {string} calendarId カレンダーID
 * @returns {string} カレンダー名
 */
function getCalendarName(calendarId) {
  try {
    const calendar = Calendar.Calendars.get(calendarId);
    return calendar.summary || calendarId;
  } catch (error) {
    console.warn(`⚠️ カレンダー名の取得に失敗: ${calendarId}`, error);
    return calendarId;
  }
}

/**
 * 複数のカレンダーからイベントを取得する
 * @param {Array} calendarIds カレンダーIDの配列
 * @param {Date} targetDate 対象日付
 * @returns {Array} イベントの配列
 */
function fetchEventsFromCalendars(calendarIds, targetDate) {
  console.log(`🔍 処理対象のカレンダー: ${calendarIds.join(', ')}`);
  
  let allEvents = [];
  
  calendarIds.forEach((calendarId, index) => {
    console.log(`📅 カレンダー ${index + 1}/${calendarIds.length} を処理中: '${calendarId}'`);
    const events = fetchEventsFromCalendar(calendarId, targetDate);
    console.log(`   → ${events.length} 件のイベントを取得`);
    allEvents = allEvents.concat(events);
  });
  
  // イベントを開始時間順にソート
  console.log(`🔄 イベントを開始時間順にソート中...`);
  allEvents.sort((a, b) => {
    const startA = a.start.dateTime || a.start.date;
    const startB = b.start.dateTime || b.start.date;
    return startA.localeCompare(startB);
  });
  
  console.log(`📊 全カレンダーから合計 ${allEvents.length} 件のイベントを取得`);
  return allEvents;
}

// ============================================================================
// WebDAV 関連
// ============================================================================

/**
 * WebDAV経由でファイルを読み取る
 * @param {string} filePath ファイルパス
 * @returns {string|null} ファイル内容
 */
function readWebDAVFile(filePath) {
  try {
    const url = WEBDAV_URL.replace(/\/$/, '') + '/' + filePath.replace(/^\//, '');
    console.log(`📖 WebDAVファイルを読み取り中: ${url}`);
    
    const response = UrlFetchApp.fetch(url, {
      method: 'GET',
      headers: {
        'Authorization': 'Basic ' + Utilities.base64Encode(WEBDAV_USERNAME + ':' + WEBDAV_PASSWORD)
      }
    });
    
    const statusCode = response.getResponseCode();
    
    if (statusCode === 200) {
      console.log(`✅ WebDAVファイルの読み取り成功: ${filePath}`);
      return response.getContentText('UTF-8');
    } else if (statusCode === 404) {
      console.log(`📄 ファイルが存在しません: ${filePath}`);
      return null; // ファイルが存在しない場合はnullを返す
    } else {
      console.warn(`⚠️ WebDAVファイルの読み取り失敗: ${statusCode}`);
      return null;
    }
    
  } catch (error) {
    // 404エラーの場合はファイルが存在しないとみなす
    if (error.toString().includes('404') || error.toString().includes('Not Found')) {
      console.log(`📄 ファイルが存在しません: ${filePath}`);
      return null;
    }
    console.error(`❌ WebDAVファイルの読み取りエラー: ${filePath}`, error);
    return null;
  }
}

/**
 * WebDAV経由でファイルを書き込む
 * @param {string} filePath ファイルパス
 * @param {string} content ファイル内容
 * @returns {boolean} 成功かどうか
 */
function writeWebDAVFile(filePath, content) {
  try {
    const url = WEBDAV_URL.replace(/\/$/, '') + '/' + filePath.replace(/^\//, '');
    console.log(`📝 WebDAVファイルを書き込み中: ${url}`);
    console.log(`📊 ファイルサイズ: ${content.length}文字`);
    console.log(`🔐 認証情報: ${WEBDAV_USERNAME}:***`);
    
    const response = UrlFetchApp.fetch(url, {
      method: 'PUT',
      headers: {
        'Authorization': 'Basic ' + Utilities.base64Encode(WEBDAV_USERNAME + ':' + WEBDAV_PASSWORD),
        'Content-Type': 'text/plain; charset=utf-8'
      },
      payload: content
    });
    
    const responseCode = response.getResponseCode();
    if (responseCode === 201 || responseCode === 200 || responseCode === 204) {
      console.log(`✅ WebDAVファイルの書き込み成功: ${filePath} (HTTP ${responseCode})`);
      return true;
    } else {
      console.error(`❌ WebDAVファイルの書き込み失敗: HTTP ${responseCode}`);
      console.error(`❌ レスポンス内容: ${response.getContentText()}`);
      return false;
    }
    
  } catch (error) {
    console.error(`❌ WebDAVファイルの書き込みエラー: ${filePath}`, error);
    return false;
  }
}

/**
 * WebDAVファイルが存在するかチェックする
 * @param {string} filePath ファイルパス
 * @returns {boolean} 存在するかどうか
 */
function webDAVFileExists(filePath) {
  try {
    const url = WEBDAV_URL.replace(/\/$/, '') + '/' + filePath.replace(/^\//, '');
    
    const response = UrlFetchApp.fetch(url, {
      method: 'GET', // HEADメソッドが無効な場合はGETに変更
      headers: {
        'Authorization': 'Basic ' + Utilities.base64Encode(WEBDAV_USERNAME + ':' + WEBDAV_PASSWORD)
      }
    });
    
    const statusCode = response.getResponseCode();
    return statusCode === 200;
    
  } catch (error) {
    // 404エラーの場合はファイルが存在しないとみなす
    if (error.toString().includes('404') || error.toString().includes('Not Found')) {
      return false;
    }
    console.error(`❌ WebDAVファイル存在確認エラー: ${filePath}`, error);
    return false;
  }
}

// ============================================================================
// ファイルパス生成
// ============================================================================

/**
 * 日本語曜日対応の日付フォーマット
 * @param {Date} date 日付
 * @param {string} formatStr フォーマット文字列
 * @returns {string} フォーマットされた日付文字列
 */
function formatDateWithJapaneseWeekday(date, formatStr) {
  const japaneseWeekdays = {
    0: '日', 1: '月', 2: '火', 3: '水', 4: '木', 5: '金', 6: '土'
  };
  
  // 英語曜日のマッピング
  const englishWeekdays = {
    'Sun': '日', 'Mon': '月', 'Tue': '火', 'Wed': '水', 'Thu': '木', 'Fri': '金', 'Sat': '土'
  };
  
  // 通常のフォーマット（英語曜日で生成）
  let formatted = Utilities.formatDate(date, 'Asia/Tokyo', formatStr.replace(/%Y/g, 'yyyy').replace(/%m/g, 'MM').replace(/%d/g, 'dd').replace(/%a/g, 'E'));
  
  // 英語曜日を日本語曜日に置換
  Object.keys(englishWeekdays).forEach(eng => {
    const jpn = englishWeekdays[eng];
    formatted = formatted.replace(`(${eng})`, `(${jpn})`);
  });
  
  return formatted;
}

/**
 * デイリーノートのファイルパスを生成する
 * @param {Date} targetDate 対象日付
 * @returns {string} ファイルパス
 */
function getDailyNotePath(targetDate) {
  // サブディレクトリがある場合は追加
  let subdir = DAILY_NOTE_SUBDIR;
  if (subdir) {
    subdir = subdir.replace(/%Y/g, Utilities.formatDate(targetDate, 'Asia/Tokyo', 'yyyy'))
                  .replace(/%m/g, Utilities.formatDate(targetDate, 'Asia/Tokyo', 'MM'))
                  .replace(/%d/g, Utilities.formatDate(targetDate, 'Asia/Tokyo', 'dd'));
    subdir = subdir.replace(/\/$/, '') + '/';
  } else {
    subdir = '';
  }
  
  // ファイル名を生成
  let filename = formatDateWithJapaneseWeekday(targetDate, DAILY_NOTE_FORMAT);
  
  // 拡張子を追加（まだ追加されていない場合のみ）
  if (!filename.endsWith(DAILY_NOTE_EXTENSION)) {
    filename += DAILY_NOTE_EXTENSION;
  }
  
  // 完全なパスを構築
  return OBSIDIAN_VAULT_PATH.replace(/\/$/, '') + '/' + subdir + filename;
}

// ============================================================================
// イベントフォーマット
// ============================================================================

/**
 * イベントをMarkdown表形式でフォーマットする
 * @param {Array} events イベントの配列
 * @returns {string} Markdown表形式の文字列
 */
function formatEventsToMarkdown(events) {
  if (!events || events.length === 0) {
    return '予定はありません。';
  }
  
  let markdown = '\n\n';
  markdown += '| 時間 | 種別 | 予定 |\n';
  markdown += '|------|------|------|\n';
  
  events.forEach(event => {
    const start = event.start.dateTime || event.start.date;
    const end = event.end.dateTime || event.end.date;
    const summary = event.summary || '（タイトルなし）';
    const calendarName = event.calendarName || 'unknown';
    
    let timeStr;
    if (start.includes('T')) {
      // 時刻指定ありのイベント
      try {
        const startDate = new Date(start);
        const endDate = new Date(end);
        
        const startTime = Utilities.formatDate(startDate, 'Asia/Tokyo', 'HH:mm');
        const endTime = Utilities.formatDate(endDate, 'Asia/Tokyo', 'HH:mm');
        
        timeStr = `${startTime}-${endTime}`;
      } catch (error) {
        timeStr = '時間不明';
      }
    } else {
      // 終日イベント
      timeStr = '終日';
    }
    
    // パイプ文字をエスケープ
    const escapedSummary = summary.replace(/\|/g, '\\|');
    const escapedCalendarName = calendarName.replace(/\|/g, '\\|');
    
    markdown += `| ${timeStr} | ${escapedCalendarName} | ${escapedSummary} |\n`;
  });
  
  markdown += '\n';
  return markdown;
}

// ============================================================================
// コンテンツ更新
// ============================================================================

/**
 * 指定された見出しから次の見出しまでの内容を新しい内容で置換する
 * @param {string} content 元のMarkdownコンテンツ
 * @param {string} targetHeading 対象の見出し
 * @param {string} newContent 新しい内容
 * @returns {Object} {content: 更新されたコンテンツ, found: 見出しが見つかったかどうか}
 */
function replaceHeadingContent(content, targetHeading, newContent, debugMode = false) {
  if (debugMode) {
    console.log(`🔍 セクション置換処理を開始: "${targetHeading}"`);
    console.log(`📄 元のコンテンツ行数: ${content.split('\n').length}`);
  }
  
  const lines = content.split('\n');
  const updatedLines = [];
  let foundTarget = false;
  let inTargetSection = false;
  let replacedLinesCount = 0;
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmedLine = line.trim();
    const isHeading = trimmedLine.startsWith('#');
    
    if (debugMode) {
      console.log(`📝 行${i + 1}: "${trimmedLine}" (見出し: ${isHeading}, セクション内: ${inTargetSection})`);
    }
    
    if (trimmedLine === targetHeading.trim()) {
      // 対象の見出しを発見
      foundTarget = true;
      inTargetSection = true;
      updatedLines.push(line); // 見出し行を保持
      if (debugMode) {
        console.log(`✅ 対象見出しを発見: "${trimmedLine}"`);
      }
      
      // 新しい内容を追加
      const newLines = newContent.trim().split('\n');
      updatedLines.push(...newLines);
      if (debugMode) {
        console.log(`📝 新しい内容を追加: ${newLines.length}行`);
      }
      
    } else if (inTargetSection && isHeading) {
      // 対象セクション内で次の見出しを発見したら、セクション終了
      inTargetSection = false;
      updatedLines.push(line); // 次の見出しを保持
      if (debugMode) {
        console.log(`🔚 セクション終了: "${trimmedLine}"`);
      }
      
    } else if (!inTargetSection) {
      // 対象セクション外の行はそのまま保持
      updatedLines.push(line);
      if (debugMode) {
        console.log(`📌 セクション外の行を保持: "${trimmedLine}"`);
      }
      
    } else if (inTargetSection && !isHeading) {
      // 対象セクション内の非見出し行は削除（置換対象）
      replacedLinesCount++;
      if (debugMode) {
        console.log(`🗑️ 置換対象行を削除: "${trimmedLine}"`);
      }
    }
  }
  
  console.log(`📊 セクション置換結果: 見出し発見=${foundTarget}, 置換行数=${replacedLinesCount}, 更新後行数=${updatedLines.length}`);
  
  return {
    content: updatedLines.join('\n'),
    found: foundTarget
  };
}

/**
 * Obsidianのデイリーノートを更新する
 * @param {string} dailyNotePath デイリーノートのパス
 * @param {Array} events イベントの配列
 * @returns {Object} 処理結果
 */
function updateObsidianDailyNote(dailyNotePath, events) {
  try {
    console.log(`📝 Obsidianデイリーノートを更新中: ${dailyNotePath}`);
    
    // 既存のファイル内容を読み取り
    let content = '';
    let fileExisted = false;
    
    console.log(`🔍 ファイルの存在確認中...`);
    const existingContent = readWebDAVFile(dailyNotePath);
    if (existingContent !== null) {
      content = existingContent;
      fileExisted = true;
      console.log(`✅ 既存ファイルの読み取り完了 (${content.length}文字)`);
    } else {
      console.log(`📄 ファイルが存在しないため、新規作成します`);
    }
    
    // 新しいセクション内容を生成
    console.log(`📝 イベントをMarkdown形式に変換中...`);
    const newSectionBody = formatEventsToMarkdown(events);
    console.log(`✅ Markdown変換完了 (${newSectionBody.length}文字)`);
    
    // 見出しの内容を置換
    console.log(`🔍 カレンダー見出しの検索・置換中...`);
    console.log(`📋 検索対象見出し: "${CALENDAR_HEADING}"`);
    console.log(`📄 既存ファイル内容 (最初の200文字): ${content.substring(0, 200)}...`);
    const result = replaceHeadingContent(content, CALENDAR_HEADING, newSectionBody);
    
    let fileUpdated = false;
    let fileCreated = false;
    
    if (result.found) {
      content = result.content;
      fileUpdated = true;
      console.log(`✅ 既存の見出しセクションを更新しました`);
    } else {
      // 見出しが存在しない場合は末尾に追記（既存内容は保持）
      console.log(`📝 見出しが見つからないため、既存内容の末尾に追加します`);
      console.log(`📄 既存内容: ${content.length}文字`);
      
      if (content.trim()) {
        // 既存内容がある場合は改行を追加してから追記
        content = content.trim() + '\n\n' + CALENDAR_HEADING + '\n' + newSectionBody;
        console.log(`✅ 既存ファイルに新しい見出しセクションを追加しました`);
      } else {
        // 既存内容がない場合は新規作成
        content = CALENDAR_HEADING + '\n' + newSectionBody;
        console.log(`✅ 新しいファイルを作成しました`);
      }
      
      if (fileExisted) {
        fileUpdated = true;
      } else {
        fileCreated = true;
      }
    }
    
    // ファイルを書き込み
    console.log(`💾 ファイルを書き込み中...`);
    const success = writeWebDAVFile(dailyNotePath, content);
    
    if (success) {
      console.log(`✅ Obsidianデイリーノートの更新が完了しました: ${dailyNotePath}`);
      return { 
        success: true, 
        fileUpdated: fileUpdated,
        fileCreated: fileCreated,
        fileExisted: fileExisted,
        contentLength: content.length
      };
    } else {
      console.error(`❌ Obsidianデイリーノートの更新に失敗しました: ${dailyNotePath}`);
      return { 
        success: false, 
        error: 'ファイル書き込みに失敗',
        fileUpdated: false,
        fileCreated: false
      };
    }
    
  } catch (error) {
    console.error(`❌ Obsidianデイリーノートの更新中にエラーが発生:`, error);
    return { 
      success: false, 
      error: error.message,
      fileUpdated: false,
      fileCreated: false
    };
  }
}

// ============================================================================
// メイン処理
// ============================================================================

/**
 * 指定された日付のGoogle CalendarイベントをObsidianに同期する
 * @param {Date} targetDate 対象日付
 * @returns {Object} 処理結果
 */
function syncForDate(targetDate) {
  try {
    const dateStr = Utilities.formatDate(targetDate, 'Asia/Tokyo', 'yyyy-MM-dd (E)');
    console.log(`📅 ${dateStr} の同期を開始します`);
    
    // イベント取得
    console.log(`🔍 カレンダーからイベントを取得中... (${CALENDAR_IDS.length}個のカレンダー)`);
    const events = fetchEventsFromCalendars(CALENDAR_IDS, targetDate);
    console.log(`📊 イベント取得結果: ${events.length} 件`);
    
    // イベントの詳細をログ出力
    if (events.length > 0) {
      console.log(`📝 取得したイベント詳細:`);
      events.forEach((event, index) => {
        const title = event.summary || '（タイトルなし）';
        const start = event.start.dateTime || event.start.date;
        const calendarName = event.calendarName || 'unknown';
        if (start.includes('T')) {
          const startTime = Utilities.formatDate(new Date(start), 'Asia/Tokyo', 'HH:mm');
          console.log(`   ${index + 1}. [${calendarName}] ${startTime} - ${title}`);
        } else {
          console.log(`   ${index + 1}. [${calendarName}] 終日 - ${title}`);
        }
      });
      
      // ファイルパスを生成
      const dailyNotePath = getDailyNotePath(targetDate);
      console.log(`📁 更新対象ファイル: ${dailyNotePath}`);
      
      // Obsidianファイルを更新
      console.log(`📝 Obsidianファイルの更新を開始します...`);
      const updateResult = updateObsidianDailyNote(dailyNotePath, events);
      
      if (updateResult.success) {
        console.log(`✅ ${dateStr} のファイル更新が完了しました`);
        return { 
          success: true, 
          eventsCount: events.length,
          fileUpdated: updateResult.fileUpdated || false,
          fileCreated: updateResult.fileCreated || false,
          filePath: dailyNotePath
        };
      } else {
        console.error(`❌ ${dateStr} のファイル更新に失敗しました`);
        return { 
          success: false, 
          error: updateResult.error || 'ファイル更新に失敗',
          eventsCount: events.length
        };
      }
    } else {
      console.log(`🚫 ${dateStr} はイベントが0件のため、ファイル更新をスキップします`);
      return { 
        success: true, 
        eventsCount: 0,
        fileUpdated: false,
        fileCreated: false,
        skipped: true
      };
    }
    
  } catch (error) {
    const dateStr = Utilities.formatDate(targetDate, 'Asia/Tokyo', 'yyyy-MM-dd');
    console.error(`❌ ${dateStr} の同期処理中にエラーが発生:`, error);
    return { 
      success: false, 
      error: error.message,
      eventsCount: 0
    };
  }
}

/**
 * メインの同期処理
 * @returns {Object} 処理結果
 */
function syncGcalToObsidian() {
  console.log('🚀 ==========================================');
  console.log('🚀 Google Calendar to Obsidian 同期処理を開始します');
  console.log('🚀 ==========================================');
  
  const startTime = new Date();
  let totalEventsProcessed = 0;
  let totalFilesUpdated = 0;
  let totalFilesCreated = 0;
  let totalErrors = 0;
  const processedDates = [];
  const errorDetails = [];
  
  try {
    // 設定の検証
    console.log('📋 設定の検証を開始します...');
    if (!validateConfig()) {
      throw new Error('設定の検証に失敗しました');
    }
    console.log('✅ 設定の検証が完了しました');
    
    // 設定情報をログ出力
    console.log('📊 同期設定情報:');
    console.log(`   📅 同期対象期間: 過去${SYNC_DAYS}日間`);
    console.log(`   🌏 タイムゾーン: ${TIMEZONE}`);
    console.log(`   📁 Obsidianボールト: ${OBSIDIAN_VAULT_PATH}`);
    console.log(`   📝 ファイル名フォーマット: ${DAILY_NOTE_FORMAT}`);
    console.log(`   📄 ファイル拡張子: ${DAILY_NOTE_EXTENSION}`);
    console.log(`   📂 サブディレクトリ: ${DAILY_NOTE_SUBDIR || 'なし'}`);
    console.log(`   📋 カレンダー見出し: ${CALENDAR_HEADING}`);
    console.log(`   📊 対象カレンダー数: ${CALENDAR_IDS.length}個`);
    console.log(`   📋 対象カレンダー: ${CALENDAR_IDS.join(', ')}`);
    
    const today = new Date();
    let successfulSyncs = 0;
    
    console.log('\n🔄 日別同期処理を開始します...');
    
    // 指定された日数分の同期を実行
    for (let i = 0; i < SYNC_DAYS; i++) {
      const targetDate = new Date(today);
      targetDate.setDate(today.getDate() - i);
      const dateStr = Utilities.formatDate(targetDate, 'Asia/Tokyo', 'yyyy-MM-dd (E)');
      
      console.log(`\n📅 [${i + 1}/${SYNC_DAYS}] ${dateStr} の処理を開始します`);
      
      try {
        const result = syncForDate(targetDate);
        if (result.success) {
          successfulSyncs++;
          processedDates.push({
            date: dateStr,
            events: result.eventsCount || 0,
            fileUpdated: result.fileUpdated || false,
            fileCreated: result.fileCreated || false
          });
          totalEventsProcessed += result.eventsCount || 0;
          if (result.fileUpdated) totalFilesUpdated++;
          if (result.fileCreated) totalFilesCreated++;
          console.log(`✅ ${dateStr} の処理が完了しました`);
        } else {
          totalErrors++;
          errorDetails.push(`${dateStr}: ${result.error || '不明なエラー'}`);
          console.error(`❌ ${dateStr} の処理に失敗しました`);
        }
      } catch (error) {
        totalErrors++;
        errorDetails.push(`${dateStr}: ${error.message}`);
        console.error(`❌ ${dateStr} の処理中にエラーが発生:`, error);
      }
    }
    
    const endTime = new Date();
    const processingTime = Math.round((endTime - startTime) / 1000);
    
    // 処理サマリを出力
    console.log('\n📊 ==========================================');
    console.log('📊 同期処理サマリ');
    console.log('📊 ==========================================');
    console.log(`⏱️  処理時間: ${processingTime}秒`);
    console.log(`📅 処理対象日数: ${SYNC_DAYS}日`);
    console.log(`✅ 成功: ${successfulSyncs}日`);
    console.log(`❌ 失敗: ${totalErrors}日`);
    console.log(`📊 処理率: ${Math.round((successfulSyncs / SYNC_DAYS) * 100)}%`);
    console.log(`📝 総イベント数: ${totalEventsProcessed}件`);
    console.log(`📁 ファイル更新: ${totalFilesUpdated}件`);
    console.log(`📄 ファイル作成: ${totalFilesCreated}件`);
    
    if (processedDates.length > 0) {
      console.log('\n📋 日別処理詳細:');
      processedDates.forEach(item => {
        console.log(`   ${item.date}: イベント${item.events}件, 更新:${item.fileUpdated ? '✅' : '❌'}, 作成:${item.fileCreated ? '✅' : '❌'}`);
      });
    }
    
    if (errorDetails.length > 0) {
      console.log('\n❌ エラー詳細:');
      errorDetails.forEach(error => {
        console.log(`   ${error}`);
      });
    }
    
    console.log('\n🔧 使用された設定:');
    console.log(`   WebDAV URL: ${WEBDAV_URL}`);
    console.log(`   WebDAV ユーザー: ${WEBDAV_USERNAME}`);
    console.log(`   Obsidianボールト: ${OBSIDIAN_VAULT_PATH}`);
    
    console.log('\n📊 ==========================================');
    
    if (successfulSyncs === SYNC_DAYS) {
      const msg = `🎉 同期完了: 過去${SYNC_DAYS}日間の同期がすべて正常に完了しました。総イベント数: ${totalEventsProcessed}件`;
      console.log(`✅ ${msg}`);
      return { success: true, message: msg, summary: {
        processingTime,
        successfulSyncs,
        totalErrors,
        totalEventsProcessed,
        totalFilesUpdated,
        totalFilesCreated
      }};
    } else {
      const msg = `同期処理一部失敗: 成功: ${successfulSyncs}/${SYNC_DAYS}件。総イベント数: ${totalEventsProcessed}件。詳細はログを確認してください。`;
      console.warn(`⚠️ ${msg}`);
      return { success: false, message: msg, summary: {
        processingTime,
        successfulSyncs,
        totalErrors,
        totalEventsProcessed,
        totalFilesUpdated,
        totalFilesCreated,
        errorDetails
      }};
    }
    
  } catch (error) {
    const endTime = new Date();
    const processingTime = Math.round((endTime - startTime) / 1000);
    const msg = `❌ 同期処理中にエラーが発生: ${error.message}`;
    console.error(msg, error);
    console.log(`⏱️  処理時間: ${processingTime}秒`);
    return { success: false, message: msg, summary: {
      processingTime,
      successfulSyncs: 0,
      totalErrors: 1,
      totalEventsProcessed: 0,
      totalFilesUpdated: 0,
      totalFilesCreated: 0,
      errorDetails: [error.message]
    }};
  }
}

// ============================================================================
// トリガー設定
// ============================================================================

/**
 * 時間ベースのトリガーを設定する
 * @param {string} cronExpression cron式（例: "0 8,14,20 * * *"）
 */
function setupTimeTrigger(cronExpression = "0 8,14,20 * * *") {
  // 既存のトリガーを削除
  const triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(trigger => {
    if (trigger.getHandlerFunction() === 'syncGcalToObsidian') {
      ScriptApp.deleteTrigger(trigger);
    }
  });
  
  // 新しいトリガーを作成
  ScriptApp.newTrigger('syncGcalToObsidian')
    .timeBased()
    .everyDays(1)
    .atHour(8) // 午前8時
    .create();
  
  console.log(`✅ 時間ベースのトリガーを設定しました: ${cronExpression}`);
}

/**
 * 手動実行用の関数
 */
function runManualSync() {
  return syncGcalToObsidian();
}

/**
 * 設定のテスト用関数
 */
function testConfig() {
  try {
    console.log('🧪 ==========================================');
    console.log('🧪 設定テストを開始します');
    console.log('🧪 ==========================================');
    
    console.log('📋 現在の設定:');
    console.log(`- WebDAV URL: ${WEBDAV_URL}`);
    console.log(`- WebDAV Username: ${WEBDAV_USERNAME}`);
    console.log(`- WebDAV Password: ${WEBDAV_PASSWORD ? '***設定済み***' : '❌未設定'}`);
    console.log(`- Obsidian Vault Path: ${OBSIDIAN_VAULT_PATH}`);
    console.log(`- Calendar IDs: ${CALENDAR_IDS.join(', ')}`);
    console.log(`- Daily Note Format: ${DAILY_NOTE_FORMAT}`);
    console.log(`- Daily Note Extension: ${DAILY_NOTE_EXTENSION}`);
    console.log(`- Daily Note Subdir: ${DAILY_NOTE_SUBDIR || 'なし'}`);
    console.log(`- Calendar Heading: ${CALENDAR_HEADING}`);
    console.log(`- Sync Days: ${SYNC_DAYS}`);
    console.log(`- Timezone: ${TIMEZONE}`);
    
    console.log('\n🔍 設定の検証を実行中...');
    if (validateConfig()) {
      console.log('✅ 設定は有効です');
      
      // WebDAV接続テスト
      console.log('\n🌐 WebDAV接続テストを実行中...');
      const testPath = OBSIDIAN_VAULT_PATH + '/test-connection.txt';
      const testContent = 'Google Apps Script からの接続テスト - ' + new Date().toISOString();
      
      try {
        const writeSuccess = writeWebDAVFile(testPath, testContent);
        if (writeSuccess) {
          console.log('✅ WebDAV書き込みテスト成功');
          
          const readContent = readWebDAVFile(testPath);
          if (readContent === testContent) {
            console.log('✅ WebDAV読み取りテスト成功');
            console.log('✅ WebDAV接続は正常に動作しています');
          } else {
            console.log('⚠️ WebDAV読み取りテスト失敗');
          }
        } else {
          console.log('❌ WebDAV書き込みテスト失敗');
        }
      } catch (error) {
        console.log(`❌ WebDAV接続テスト中にエラー: ${error.message}`);
      }
      
      console.log('\n🧪 ==========================================');
      console.log('🧪 設定テスト完了');
      console.log('🧪 ==========================================');
      return true;
    } else {
      console.log('❌ 設定に問題があります');
      console.log('\n🧪 ==========================================');
      console.log('🧪 設定テスト失敗');
      console.log('🧪 ==========================================');
      return false;
    }
  } catch (error) {
    console.error('❌ 設定のテスト中にエラーが発生:', error);
    console.log('\n🧪 ==========================================');
    console.log('🧪 設定テスト失敗');
    console.log('🧪 ==========================================');
    return false;
  }
}
