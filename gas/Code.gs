/**
 * ============================================================================
 * OUMate — Google Apps Script 24/7 Sync & Alert Engine
 * ============================================================================
 * Chạy trực tiếp trên tài khoản Google của bạn (VD: tài khoản Google trường hoặc Gmail)
 * tại https://script.google.com — Miễn phí 0đ, không bị hết hạn OAuth 7 ngày.
 *
 * CHỨC NĂNG:
 * 1. Quét LMS OU (.ics URL) mỗi 5 phút -> đồng bộ vào lịch riêng "LMS & Deadlines OU"
 *    trên Google Calendar + lưu vào Supabase + báo NGAY qua Gmail cá nhân & Push (chỉ gửi Email khi có bài mới / đổi hạn).
 * 2. Kiểm tra các mốc nhắc (7 ngày, 3 ngày, 24h, 6h, 2h, 30p) cho mọi task chưa "done" ->
 *    chỉ gửi Web Push thông minh theo khung giờ tới mọi tài khoản đã bật Push (KHÔNG spam Email).
 * 3. Đồng bộ TKB (từ file Excel đã import trong PWA) vào lịch riêng "TKB OU" trên Google Calendar.
 * 4. Báo cáo mỗi tối đúng giờ chọn (VD đúng 21:00:00 — có cơ chế đón giờ trước 4,5 phút để không bao giờ bị trễ 21:02).
 *
 * CẤU HÌNH SCRIPT PROPERTIES (Project Settings -> Script Properties):
 * - LMS_ICS_URL               : Link .ics từ lms.ou.edu.vn (GIỮ BÍ MẬT!)
 * - ALERT_EMAIL               : Địa chỉ Gmail cá nhân nhận thông báo (có thể nhiều mail cách nhau dấu phẩy)
 * - SUPABASE_URL              : https://<project-ref>.supabase.co
 * - SUPABASE_SERVICE_ROLE_KEY : Service Role Key trong Supabase Settings -> API
 * - SUPABASE_USER_ID          : UUID của tài khoản bạn tạo trong Supabase Auth -> Users
 * - PUSH_API_URL              : https://<app-cua-ban>.vercel.app/api/push-send
 * - PUSH_WEBHOOK_SECRET       : Chuỗi bí mật khớp với biến PUSH_WEBHOOK_SECRET trên Vercel
 * - APP_URL                   : https://<app-cua-ban>.vercel.app
 * - LMS_CALENDAR_NAME         : (Tùy chọn) mặc định "LMS & Deadlines OU"
 * - TKB_CALENDAR_NAME         : (Tùy chọn) mặc định "TKB OU"
 */

var DEFAULT_LMS_CALENDAR_NAME = 'LMS & Deadlines OU';
var DEFAULT_TKB_CALENDAR_NAME = 'TKB OU';
var DEFAULT_REMINDER_OFFSETS = [1440, 360, 120, 30]; // 24h, 6h, 2h, 30p
var TIMEZONE = 'Asia/Ho_Chi_Minh';
var TRIGGER_VERSION_PROP = 'OUMATE_TRIGGER_INTERVAL_V2';

/**
 * Chạy HÀM NÀY 1 LẦN DUY NHẤT sau khi điền Script Properties (hoặc khi nâng cấp từ 10 phút -> 5 phút)
 * để bật tự động hóa mỗi 5 phút + bắn Báo cáo tối chính xác từng giây (đúng 21:00).
 */
function setupTriggers() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'runScheduledSync') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('runScheduledSync')
    .timeBased()
    .everyMinutes(5)
    .create();

  try {
    if (typeof PropertiesService !== 'undefined') {
      var props = PropertiesService.getScriptProperties();
      if (props && typeof props.setProperty === 'function') {
        props.setProperty(TRIGGER_VERSION_PROP, '5m');
      }
    }
  } catch (err) {
    Logger.log('Save trigger version prop warning: ' + err.message);
  }

  Logger.log('Đã tạo trigger tự động chạy runScheduledSync() mỗi 5 phút (bắn Báo cáo tối đúng giờ chọn)!');
}

/**
 * Tự động chuyển trigger định kỳ cũ (10 phút) sang 5 phút ngay ở lượt chạy kế tiếp
 * sau khi chủ dự án dán bản Code.gs mới lên script.google.com và bấm Lưu (không lo quên chạy tay setupTriggers).
 */
function ensureFiveMinuteTrigger_() {
  if (typeof PropertiesService === 'undefined' || typeof ScriptApp === 'undefined') {
    return false;
  }
  if (typeof ScriptApp.getProjectTriggers !== 'function' || typeof ScriptApp.newTrigger !== 'function') {
    return false;
  }
  var props = PropertiesService.getScriptProperties();
  if (!props || typeof props.getProperty !== 'function' || typeof props.setProperty !== 'function') {
    return false;
  }
  if (props.getProperty(TRIGGER_VERSION_PROP) === '5m') {
    return false;
  }
  setupTriggers();
  props.setProperty(TRIGGER_VERSION_PROP, '5m');
  return true;
}

/**
 * Hàm chạy định kỳ mỗi 5 phút (cũng có thể bấm Run thủ công để test ngay).
 * Ưu tiên kiểm tra & gửi các Push đúng giờ (Báo cáo tối, Nhắc hạn, Thời tiết, Lời chúc lễ) TRƯỚC
 * để không bị độ trễ từ bước quét LMS / ghi Google Calendar đẩy lệch sang phút :01–:02.
 */
function runScheduledSync() {
  var cfg = loadConfig_();
  var summaryParts = [];
  var detailLines = [];
  var hasError = false;
  var eveningSleptMs = 0;

  try {
    if (ensureFiveMinuteTrigger_()) {
      summaryParts.push('Trigger: Nâng cấp 5 phút');
      detailLines.push('Đã tự động nâng cấp lịch quét Google Apps Script từ 10 phút lên 5 phút để gửi Báo cáo tối đúng giờ.');
    }
  } catch (err) {
    Logger.log('Auto-upgrade 5m trigger warning: ' + err.message);
  }

  try {
    var eveningStats = checkEveningBriefing_(cfg, false);
    eveningSleptMs = eveningStats.sleptMs || 0;
    if (eveningStats.sent) {
      summaryParts.push('Báo cáo tối: Đã gửi');
      detailLines.push(eveningStats.summary);
    }
  } catch (err) {
    hasError = true;
    detailLines.push('Lỗi Báo cáo tối: ' + err.message);
    Logger.log('Evening briefing error: ' + err.stack);
  }

  try {
    var remStats = checkDeadlineReminders_(cfg);
    if (remStats.notified > 0) {
      summaryParts.push('Nhắc hạn: ' + remStats.notified);
      detailLines.push('Đã nhắc ' + remStats.notified + ' mốc deadline sắp đến hạn.');
    }
  } catch (err) {
    hasError = true;
    detailLines.push('Lỗi Reminder: ' + err.message);
    Logger.log('Reminder error: ' + err.stack);
  }

  try {
    var weatherStats = checkPreClassWeatherAlerts_(cfg, false);
    if (weatherStats.sent > 0) {
      summaryParts.push('Thời tiết đi học: ' + weatherStats.sent);
      detailLines.push(weatherStats.summary);
    }
  } catch (err) {
    Logger.log('Pre-class weather alert warning: ' + err.message);
  }

  try {
    var holidayStats = checkSeasonalHolidayPush_(cfg, false);
    if (holidayStats.sent > 0) {
      summaryParts.push('Lời chúc lễ: ' + holidayStats.sent);
      detailLines.push(holidayStats.summary);
    }
  } catch (err) {
    Logger.log('Seasonal holiday push warning: ' + err.message);
  }

  // Nếu lượt này vừa phải chờ đón giờ chính xác (> 60s) cho Báo cáo tối, nhường bước quét LMS/TKB sang lượt 5 phút kế tiếp
  // để tuyệt đối không bao giờ chạm ngưỡng timeout 6 phút của Apps Script!
  if (eveningSleptMs <= 60000) {
    try {
      var lmsStats = syncLmsToGcalAndSupabase_(cfg);
      summaryParts.push(
        'LMS: ' + lmsStats.total + ' sk (+' + lmsStats.created + ' mới, ' + lmsStats.updated + ' đổi hạn)'
      );
      if (lmsStats.alerts > 0) {
        detailLines.push('Đã gửi ' + lmsStats.alerts + ' cảnh báo LMS mới/đổi hạn.');
      }
    } catch (err) {
      hasError = true;
      detailLines.push('Lỗi LMS sync: ' + err.message);
      Logger.log('LMS sync error: ' + err.stack);
    }

    try {
      var tkbStats = syncPendingTkbToGcal_(cfg);
      if (tkbStats.synced > 0 || tkbStats.deleted > 0) {
        summaryParts.push('TKB GCal: +' + tkbStats.synced + '/-' + tkbStats.deleted);
        detailLines.push('Đã cập nhật TKB OU trên Google Calendar (+' + tkbStats.synced + ', xóa ' + tkbStats.deleted + ').');
      }
    } catch (err) {
      hasError = true;
      detailLines.push('Lỗi TKB GCal: ' + err.message);
      Logger.log('TKB GCal error: ' + err.stack);
    }

    try {
      var lmsExpiryStats = checkLmsLinkExpiryPush_(cfg);
      if (lmsExpiryStats.sent > 0) {
        summaryParts.push('Nhắc hạn link LMS: ' + lmsExpiryStats.sent);
        detailLines.push(lmsExpiryStats.summary);
      }
    } catch (err) {
      Logger.log('LMS link expiry check warning: ' + err.message);
    }

    // Xả hàng đợi gộp thông báo thành viên đăng ký mới (mỗi 10 phút & 07:00 sáng sau khung giờ nghỉ đêm)
    try {
      flushPendingSignupBatch_(cfg);
    } catch (err) {
      Logger.log('Signup batch flush warning: ' + err.message);
    }
  }

  var summary = summaryParts.length > 0 ? summaryParts.join(' • ') : 'Đồng bộ hoàn tất (không có thay đổi)';
  writeSyncLog_(cfg, hasError ? 'error' : 'ok', summary, detailLines.join('\n'));
  Logger.log(summary + (detailLines.length ? '\n' + detailLines.join('\n') : ''));
}

/**
 * Test nhanh Email cá nhân + Web Push Notification (chạy thủ công để kiểm tra).
 */
function testAlertChannels() {
  var cfg = loadConfig_();
  notifyAllChannels_(cfg, {
    title: 'OUMate: Kiểm tra cảnh báo thành công!',
    body: 'Google Apps Script đã kết nối mượt với Gmail cá nhân và Push Notification Mac/iPhone/Android.',
    htmlBody:
      '<p>Xin chào,</p><p>Hệ thống tự động hóa <strong>OUMate (24/7)</strong> đã hoạt động ổn định. Mọi deadline mới từ LMS OU và lịch ĐRL sẽ được báo ngay tới Gmail này và thiết bị của bạn.</p>',
    url: cfg.appUrl,
    tag: 'gas-test-alert',
  });
  Logger.log('Đã gửi test Email & Push!');
}

/**
 * Chạy HÀM NÀY thủ công để gửi thử ngay Báo cáo mỗi tối (việc đã làm hôm nay + lịch học & thời tiết ngày mai) lên App!
 */
function testEveningReport() {
  var cfg = loadConfig_();
  var res = checkEveningBriefing_(cfg, true);
  Logger.log(res.summary || 'Đã gửi báo cáo tối thử nghiệm!');
}

/**
 * Chạy HÀM NÀY thủ công để gửi thử cảnh báo thời tiết đi học (Open-Meteo 0đ) lên App ngay lập tức!
 */
function testWeatherAlert() {
  var cfg = loadConfig_();
  var res = checkPreClassWeatherAlerts_(cfg, true);
  Logger.log(res.summary || 'Đã gửi thử cảnh báo thời tiết!');
}

/**
 * Chạy HÀM NÀY thủ công để gửi thử Thông báo chúc mừng mùa lễ lên App ngay lập tức!
 */
function testHolidayPush() {
  var cfg = loadConfig_();
  var res = checkSeasonalHolidayPush_(cfg, true);
  Logger.log(res.summary || 'Đã gửi thử lời chúc dịp lễ!');
}

/**
 * Web App endpoint (Deploy -> Web app -> Execute as: Me, Who has access: Anyone)
 * Cho phép nút "Quét LMS OU ngay lập tức" trên PWA gọi qua Vercel -> Apps Script
 * (vượt tường lửa LMS OU chặn IP AWS của Vercel), bảo vệ bằng PUSH_WEBHOOK_SECRET.
 */
function doPost(e) {
  try {
    var cfg = loadConfig_();
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = JSON.parse(raw);

    if (!cfg.pushWebhookSecret || !body.secret || body.secret !== cfg.pushWebhookSecret) {
      return jsonResponse_({ ok: false, error: 'Unauthorized secret' });
    }

    var reqUserId = body.userId ? String(body.userId).trim() : '';

    // Gửi thử Email Báo cáo tối (từ nút bấm trong Cài đặt App) — chỉ áp dụng cho chủ tài khoản Apps Script
    if (body.action === 'send_evening_email') {
      if (reqUserId && reqUserId !== cfg.supabaseUserId) {
        return jsonResponse_({
          ok: false,
          error: 'Tính năng gửi qua Gmail cá nhân chỉ hoạt động với tài khoản chủ sở hữu của Google Apps Script này.',
        });
      }
      if (!cfg.alertEmail) {
        return jsonResponse_({
          ok: false,
          error: 'Chưa cấu hình ALERT_EMAIL trong Script Properties trên script.google.com.',
        });
      }
      var subject = body.title ? String(body.title) : 'OUMate • Báo cáo mỗi tối';
      var plainBody = body.body ? String(body.body) : '';
      var htmlEmail = body.htmlBody ? String(body.htmlBody) : '';
      if (!plainBody && !htmlEmail) {
        var brief = checkEveningBriefing_(cfg, true, { skipPush: true, forceEmail: true });
        return jsonResponse_({ ok: true, message: brief.summary, recipient: cfg.alertEmail });
      }
      MailApp.sendEmail({
        to: cfg.alertEmail,
        subject: subject,
        body: plainBody + (cfg.appUrl ? '\n\nMở nhanh: ' + cfg.appUrl : ''),
        htmlBody: htmlEmail || '<pre style="font-family:sans-serif;white-space:pre-wrap;">' + escapeHtml_(plainBody) + '</pre>',
        name: 'OUMate',
      });
      writeSyncLog_(cfg, 'ok', 'Gửi thử Báo cáo tối tới Gmail: ' + cfg.alertEmail, null);
      return jsonResponse_({
        ok: true,
        message: 'Đã gửi báo cáo tối tới Gmail (' + cfg.alertEmail + ').',
        recipient: cfg.alertEmail,
      });
    }

    // Cách ly tuyệt đối cho tài khoản khác (bạn bè đăng ký dùng chung app):
    // Chỉ quét đúng link LMS của riêng họ và ghi vào tasks của chính họ, KHÔNG đụng tới Google Calendar / dữ liệu của chủ sở hữu!
    if (reqUserId && reqUserId !== cfg.supabaseUserId) {
      var guestStats = syncGuestUserLmsOnly_(cfg, reqUserId, body.lmsIcsUrl);
      var guestMsg =
        'Quét LMS thành công: ' +
        guestStats.total +
        ' sự kiện (+' +
        guestStats.created +
        ' mới, ' +
        guestStats.updated +
        ' cập nhật).';
      return jsonResponse_({
        ok: true,
        message: guestMsg,
        total: guestStats.total,
        created: guestStats.created,
        updated: guestStats.updated,
      });
    }

    var lmsStats = syncLmsToGcalAndSupabase_(cfg);
    var tkbStats = syncPendingTkbToGcal_(cfg);
    var msg =
      'Quét LMS thành công qua Apps Script: ' +
      lmsStats.total +
      ' sự kiện (+' +
      lmsStats.created +
      ' mới, ' +
      lmsStats.updated +
      ' cập nhật)' +
      (tkbStats.synced > 0 ? ' • TKB GCal +' + tkbStats.synced : '') +
      '.';

    writeSyncLog_(cfg, 'ok', 'Quét thủ công (App): ' + msg, null);

    return jsonResponse_({
      ok: true,
      message: msg,
      total: lmsStats.total,
      created: lmsStats.created,
      updated: lmsStats.updated,
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

/**
 * Isolated LMS relay for non-owner users (multi-user privacy protection):
 * Strictly validates that the URL points to https://lms.ou.edu.vn/ and writes ONLY to guestUserId's tasks.
 * Never accesses owner's LMS_ICS_URL, Google Calendar, Gmail, or tasks.
 */
function syncGuestUserLmsOnly_(cfg, guestUserId, rawLmsUrl) {
  var url = String(rawLmsUrl || '').trim();
  if (!url) {
    throw new Error('Bạn chưa lưu link lịch LMS OU (.ics) của riêng mình trong mục Cài đặt.');
  }
  if (!/^https:\/\/lms\.ou\.edu\.vn\//i.test(url)) {
    throw new Error('Link LMS phải bắt đầu bằng https://lms.ou.edu.vn/ để đảm bảo an toàn.');
  }

  var resp = UrlFetchApp.fetch(url, {
    muteHttpExceptions: true,
    followRedirects: true,
    headers: { Accept: 'text/calendar, text/plain, */*' },
  });
  var code = resp.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error('Không tải được lịch LMS OU (HTTP ' + code + ').');
  }

  var events = parseIcsEvents_(resp.getContentText());
  var existing = supabaseRequest_(
    cfg,
    'GET',
    '/rest/v1/tasks?select=id,external_id,title,due_at&user_id=eq.' +
      encodeURIComponent(guestUserId) +
      '&source=eq.lms'
  );
  var byExternal = {};
  for (var i = 0; i < existing.length; i++) {
    if (existing[i].external_id) byExternal[existing[i].external_id] = existing[i];
  }

  var created = 0;
  var updated = 0;
  var nowIso = new Date().toISOString();

  for (var j = 0; j < events.length; j++) {
    var ev = events[j];
    var externalId = 'lms:' + ev.uid;
    var prev = byExternal[externalId];

    if (!prev) {
      var isPast = new Date(ev.dueAt).getTime() < Date.now() - 3600000;
      supabaseRequest_(cfg, 'POST', '/rest/v1/tasks', {
        user_id: guestUserId,
        external_id: externalId,
        title: ev.summary,
        description: ev.description,
        course_code: ev.courseCode,
        source: 'lms',
        status: isPast ? 'done' : 'todo',
        progress: isPast ? 100 : 0,
        priority: 'high',
        due_at: ev.dueAt,
        source_url: ev.url || null,
        reminder_offsets: DEFAULT_REMINDER_OFFSETS,
        sent_reminders: [],
        updated_at: nowIso,
      });
      created++;
    } else if (prev.due_at !== ev.dueAt || prev.title !== ev.summary) {
      supabaseRequest_(
        cfg,
        'PATCH',
        '/rest/v1/tasks?id=eq.' + encodeURIComponent(prev.id) + '&user_id=eq.' + encodeURIComponent(guestUserId),
        {
          title: ev.summary,
          description: ev.description,
          course_code: ev.courseCode,
          due_at: ev.dueAt,
          source_url: ev.url || null,
          updated_at: nowIso,
        }
      );
      updated++;
    }
  }

  return { total: events.length, created: created, updated: updated };
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

// ============================================================================
// 1. LMS OU (.ics) -> Google Calendar ("LMS & Deadlines OU") + Supabase + Alert
// ============================================================================

function resolveLmsIcsUrl_(cfg) {
  // Ưu tiên lấy link LMS mới nhất bạn vừa dán trong mục Cài đặt của App (bảng user_settings)
  try {
    var rows = supabaseRequest_(
      cfg,
      'GET',
      '/rest/v1/user_settings?select=lms_ics_url&user_id=eq.' +
        encodeURIComponent(cfg.supabaseUserId) +
        '&limit=1'
    );
    if (rows && rows.length > 0 && rows[0].lms_ics_url && String(rows[0].lms_ics_url).trim()) {
      return String(rows[0].lms_ics_url).trim();
    }
  } catch (err) {
    Logger.log('user_settings fallback to Script Property LMS_ICS_URL: ' + err.message);
  }
  return cfg.lmsIcsUrl;
}

function syncLmsToGcalAndSupabase_(cfg) {
  var activeLmsUrl = resolveLmsIcsUrl_(cfg);
  if (!activeLmsUrl) {
    throw new Error('Chưa có link LMS .ics (hãy dán trong Cài đặt của App hoặc đặt LMS_ICS_URL trong Script Properties)');
  }

  var resp = UrlFetchApp.fetch(activeLmsUrl, { muteHttpExceptions: true });
  var statusCode = resp.getResponseCode();
  var bodyText = resp.getContentText('UTF-8') || '';
  if (statusCode === 401 || statusCode === 403 || statusCode === 404 || (statusCode === 200 && bodyText.indexOf('BEGIN:VCALENDAR') === -1)) {
    notifyDeadLmsLinkOnce_(cfg, cfg.supabaseUserId, activeLmsUrl, statusCode);
    throw new Error(
      'Link LMS .ics có vẻ đã hết hạn hoặc không trả về lịch hợp lệ (HTTP ' +
        statusCode +
        '). Vui lòng vào LMS OU copy lại URL lịch mới trong Cài đặt!'
    );
  }
  if (statusCode !== 200) {
    throw new Error('Không tải được LMS .ics (HTTP ' + statusCode + ')');
  }

  var events = parseIcsEvents_(bodyText);
  // Minimal Workspace Steel Slate (#262E36) — chỉ Kiểm tra/Thi mới tô màu Đỏ!
  var gcal = getOrCreateCalendar_(cfg.lmsCalendarName, '#262E36', 'Deadline bài tập & kiểm tra tự động từ LMS OU');
  if (gcal.getColor() !== '#262E36') {
    gcal.setColor('#262E36');
    Utilities.sleep(300);
  }

  // Index existing Google Calendar events by BOTH lms_uid tag AND (title + endTime) to prevent duplicates
  var windowStart = new Date(Date.now() - 60 * 86400000);
  var windowEnd = new Date(Date.now() + 240 * 86400000);
  var existingCalEvents = gcal.getEvents(windowStart, windowEnd);
  var gcalByUid = {};
  var gcalBySig = {};
  for (var i = 0; i < existingCalEvents.length; i++) {
    var evItem = existingCalEvents[i];
    var uidTag = evItem.getTag('lms_uid');
    if (uidTag) {
      gcalByUid[uidTag] = evItem;
    }
    var sig = normalizeCalendarKey_(evItem.getTitle()) + '|' + Math.round(evItem.getEndTime().getTime() / 60000);
    if (!gcalBySig[sig]) {
      gcalBySig[sig] = evItem;
    }
  }

  // Load existing LMS tasks from Supabase
  var supaRows = supabaseRequest_(
    cfg,
    'GET',
    '/rest/v1/tasks?select=id,external_id,title,due_at,status,progress,google_event_id&user_id=eq.' +
      encodeURIComponent(cfg.supabaseUserId) +
      '&source=eq.lms'
  );
  var supaByExtId = {};
  for (var j = 0; j < supaRows.length; j++) {
    if (supaRows[j].external_id) {
      supaByExtId[supaRows[j].external_id] = supaRows[j];
    }
  }

  var created = 0;
  var updated = 0;
  var alerts = 0;
  var pendingEmailAlerts = [];
  var nowIso = new Date().toISOString();

  for (var k = 0; k < events.length; k++) {
    var ev = events[k];
    var externalId = 'lms:' + ev.uid;
    var dueDate = new Date(ev.dueAt);
    var calStart = new Date(dueDate.getTime() - 30 * 60000); // Hiển thị block 30p kết thúc đúng hạn nộp
    var calTitle = (ev.courseCode ? '[' + ev.courseCode + '] ' : '[LMS] ') + ev.summary;
    var calDesc =
      (ev.description ? ev.description + '\n\n' : '') +
      'Nguồn: LMS OU\nHạn chót: ' +
      formatDateTimeVN_(dueDate) +
      (ev.url ? '\nLink: ' + ev.url : '');

    // 1A. Upsert into dedicated Google Calendar "LMS & Deadlines OU" (dedupe by tag OR title+endTime)
    // Minimal Workspace rule: CHỈ bài kiểm tra / Quiz / Thi mới tô màu Đỏ (RED); bài thường giữ màu #262E36 của lịch!
    var lmsSig = normalizeCalendarKey_(calTitle) + '|' + Math.round(dueDate.getTime() / 60000);
    var lmsColor = pickLmsEventColor_(ev.summary);
    var calEvent = gcalByUid[ev.uid] || gcalBySig[lmsSig];
    if (!calEvent) {
      calEvent = gcal.createEvent(calTitle, calStart, dueDate, { description: calDesc });
      calEvent.setTag('lms_uid', ev.uid);
      if (lmsColor) calEvent.setColor(lmsColor);
      calEvent.addPopupReminder(60);
      calEvent.addPopupReminder(15);
      Utilities.sleep(350);
      gcalByUid[ev.uid] = calEvent;
      gcalBySig[lmsSig] = calEvent;
    } else {
      if (!calEvent.getTag('lms_uid')) {
        calEvent.setTag('lms_uid', ev.uid);
      }
      var curColor = calEvent.getColor() || '';
      if (curColor !== lmsColor) {
        calEvent.setColor(lmsColor);
        Utilities.sleep(250);
      }
      var timeDiff = Math.abs(calEvent.getEndTime().getTime() - dueDate.getTime());
      if (calEvent.getTitle() !== calTitle || timeDiff > 60000) {
        calEvent.setTitle(calTitle);
        calEvent.setTime(calStart, dueDate);
        calEvent.setDescription(calDesc);
        Utilities.sleep(350);
      }
    }

    var gcalEventId = calEvent.getId();

    // 1B. Upsert into Supabase (preserving user's status & progress!)
    var existingTask = supaByExtId[externalId];
    if (!existingTask) {
      // Các bài cũ đã quá hạn > 1 giờ lúc đồng bộ lần đầu tự đánh dấu "done" để tránh báo rác
      var isHistoricalPast = dueDate.getTime() < Date.now() - 3600000;
      supabaseRequest_(cfg, 'POST', '/rest/v1/tasks', {
        user_id: cfg.supabaseUserId,
        external_id: externalId,
        title: ev.summary,
        description: ev.description,
        course_code: ev.courseCode,
        source: 'lms',
        status: isHistoricalPast ? 'done' : 'todo',
        progress: isHistoricalPast ? 100 : 0,
        priority: 'high',
        due_at: ev.dueAt,
        source_url: ev.url || null,
        reminder_offsets: DEFAULT_REMINDER_OFFSETS,
        sent_reminders: [],
        google_event_id: gcalEventId,
        updated_at: nowIso,
      });
      created++;

      // Chỉ bắn cảnh báo ngay cho deadline chưa quá hạn (Push gửi riêng từng bài; Email gom 1 thư cuối lượt quét!)
      if (!isHistoricalPast) {
        alerts++;
        var cleanLmsSummary = String(ev.summary || '').replace(/\s+tới hạn$/i, '').trim() || ev.summary;
        var dueShortLms = Utilities.formatDate(dueDate, TIMEZONE, 'HH:mm dd/MM');
        notifyAllChannels_(cfg, {
          skipEmail: true,
          title: ev.courseCode ? '📌 LMS mới • ' + ev.courseCode : '📌 LMS OU có bài mới',
          body: cleanLmsSummary + ' • Hạn: ' + dueShortLms,
          url: ev.url || cfg.appUrl,
          tag: 'lms-new-' + ev.uid,
          requireInteraction: true,
        });
        pendingEmailAlerts.push({
          kind: 'new',
          summary: cleanLmsSummary,
          courseCode: ev.courseCode || '',
          dueDate: dueDate,
          description: ev.description || '',
          url: ev.url || cfg.appUrl,
        });
      }
    } else {
      var prevDueMs = new Date(existingTask.due_at).getTime();
      var dueChanged = Math.abs(prevDueMs - dueDate.getTime()) > 60000;
      var titleChanged = existingTask.title !== ev.summary;

      if (dueChanged || titleChanged || existingTask.google_event_id !== gcalEventId) {
        supabaseRequest_(
          cfg,
          'PATCH',
          '/rest/v1/tasks?id=eq.' + encodeURIComponent(existingTask.id),
          {
            title: ev.summary,
            description: ev.description,
            course_code: ev.courseCode,
            due_at: ev.dueAt,
            source_url: ev.url || null,
            google_event_id: gcalEventId,
            updated_at: nowIso,
          }
        );

        if (dueChanged) {
          updated++;
          if (existingTask.status !== 'done' && dueDate.getTime() > Date.now()) {
            alerts++;
            var cleanChangedSummary = String(ev.summary || '').replace(/\s+tới hạn$/i, '').trim() || ev.summary;
            var dueShortChanged = Utilities.formatDate(dueDate, TIMEZONE, 'HH:mm dd/MM');
            notifyAllChannels_(cfg, {
              skipEmail: true,
              title: ev.courseCode ? '⚠️ Đổi hạn • ' + ev.courseCode : '⚠️ LMS OU đổi hạn',
              body: cleanChangedSummary + ' • Hạn mới: ' + dueShortChanged,
              url: ev.url || cfg.appUrl,
              tag: 'lms-changed-' + ev.uid,
              requireInteraction: true,
            });
            pendingEmailAlerts.push({
              kind: 'changed',
              summary: cleanChangedSummary,
              courseCode: ev.courseCode || '',
              dueDate: dueDate,
              prevDueDate: new Date(prevDueMs),
              description: ev.description || '',
              url: ev.url || cfg.appUrl,
            });
          }
        }
      }
    }
  }

  // Gộp thành 1 Email tổng hợp duy nhất nếu cùng lượt quét có >= 2 bài LMS mới/đổi hạn
  if (pendingEmailAlerts.length > 0) {
    dispatchLmsBatchEmail_(cfg, pendingEmailAlerts);
  }

  return { total: events.length, created: created, updated: updated, alerts: alerts };
}

function dispatchLmsBatchEmail_(cfg, items) {
  if (!cfg.alertEmail || !items || items.length === 0) return false;

  if (items.length === 1) {
    var one = items[0];
    var isChanged = one.kind === 'changed';
    var subject = isChanged
      ? (one.courseCode ? '⚠️ Đổi hạn • ' + one.courseCode : '⚠️ LMS OU đổi hạn')
      : (one.courseCode ? '📌 LMS mới • ' + one.courseCode : '📌 LMS OU có bài mới');
    var notes = isChanged && one.prevDueDate
      ? 'Hạn cũ: ' + formatDateTimeVN_(one.prevDueDate) + (one.description ? '\n' + one.description : '')
      : one.description;
    var plainBody = one.summary + ' • ' + (isChanged ? 'Hạn mới: ' : 'Hạn: ') + formatDateTimeVN_(one.dueDate);
    var htmlBody = buildAlertEmailHtml_(
      isChanged ? 'Giảng viên vừa cập nhật hạn nộp trên LMS' : 'Deadline mới trên LMS OU',
      one.summary,
      one.courseCode,
      one.dueDate,
      0,
      notes,
      one.url || cfg.appUrl,
      cfg.appUrl
    );
    try {
      MailApp.sendEmail({
        to: cfg.alertEmail,
        subject: subject,
        body: plainBody + (one.url ? '\n\nMở nhanh: ' + one.url : ''),
        htmlBody: htmlBody,
        name: 'OUMate',
      });
      return true;
    } catch (err) {
      Logger.log('MailApp single LMS error: ' + err.message);
      return false;
    }
  }

  // >= 2 bài trong cùng 1 lượt quét -> gom gọn vào 1 Email tổng hợp duy nhất!
  var newCount = 0;
  var changedCount = 0;
  var courseSet = {};
  var uniqueCourses = [];
  var plainLines = [];

  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (it.kind === 'changed') changedCount++;
    else newCount++;
    if (it.courseCode && !courseSet[it.courseCode]) {
      courseSet[it.courseCode] = true;
      uniqueCourses.push(it.courseCode);
    }
    var tagPrefix = it.kind === 'changed' ? '[ĐỔI HẠN]' : '[MỚI]';
    var cPrefix = it.courseCode ? '[' + it.courseCode + '] ' : '';
    plainLines.push(
      (i + 1) + '. ' + tagPrefix + ' ' + cPrefix + it.summary + ' • Hạn: ' + formatDateTimeVN_(it.dueDate)
    );
  }

  var courseLabel = uniqueCourses.length === 1 ? ' (' + uniqueCourses[0] + ')' : '';
  var batchSubject =
    changedCount === 0
      ? '📌 ' + newCount + ' bài LMS mới' + courseLabel
      : newCount === 0
        ? '⚠️ ' + changedCount + ' bài LMS đổi hạn' + courseLabel
        : '📌 LMS OU: ' + newCount + ' mới, ' + changedCount + ' đổi hạn' + courseLabel;

  var batchHtml = buildLmsBatchEmailHtml_(items, batchSubject, cfg.appUrl);
  try {
    MailApp.sendEmail({
      to: cfg.alertEmail,
      subject: batchSubject,
      body: plainLines.join('\n') + (cfg.appUrl ? '\n\nMở OUMate: ' + cfg.appUrl : ''),
      htmlBody: batchHtml,
      name: 'OUMate',
    });
    return true;
  } catch (err) {
    Logger.log('MailApp batch LMS error: ' + err.message);
    return false;
  }
}

function buildLmsBatchEmailHtml_(items, heading, appUrl) {
  var rowsHtml = '';
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    var isChanged = it.kind === 'changed';
    var badgeBg = isChanged ? '#fef3c7' : '#e0f2fe';
    var badgeFg = isChanged ? '#92400e' : '#0369a1';
    var badgeText = isChanged ? 'ĐỔI HẠN' : 'MỚI';
    var prevNote =
      isChanged && it.prevDueDate
        ? '<div style="font-size:12px;color:#b45309;margin-top:2px;">Hạn cũ: ' +
          escapeHtml_(formatDateTimeVN_(it.prevDueDate)) +
          '</div>'
        : '';
    var openLink = it.url
      ? '<div style="margin-top:6px;"><a href="' +
        escapeHtml_(it.url) +
        '" style="font-size:12px;font-weight:600;color:#0284c7;text-decoration:none;">Mở bài trên LMS →</a></div>'
      : '';

    rowsHtml +=
      '<div style="padding:12px 14px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:10px;">' +
      '<div style="margin-bottom:6px;">' +
      '<span style="display:inline-block;padding:2px 7px;background:' + badgeBg + ';color:' + badgeFg + ';border-radius:6px;font-size:11px;font-weight:700;margin-right:6px;">' + badgeText + '</span>' +
      (it.courseCode
        ? '<span style="display:inline-block;padding:2px 7px;background:#f1f5f9;color:#334155;border-radius:6px;font-size:11px;font-weight:700;font-family:monospace;">' +
          escapeHtml_(it.courseCode) +
          '</span>'
        : '') +
      '</div>' +
      '<div style="font-size:14px;font-weight:700;color:#0f172a;line-height:1.4;">' + escapeHtml_(it.summary) + '</div>' +
      '<div style="font-size:13px;color:#334155;margin-top:4px;"><strong>⏰ ' + (isChanged ? 'Hạn mới:' : 'Hạn chót:') + '</strong> ' + escapeHtml_(formatDateTimeVN_(it.dueDate)) + '</div>' +
      prevNote +
      openLink +
      '</div>';
  }

  return (
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#f8fafc;border-radius:16px;border:1px solid #e2e8f0;">' +
    '<div style="font-size:12px;font-weight:700;color:#0284c7;text-transform:uppercase;letter-spacing:0.05em;">OUMate • Tổng hợp cập nhật LMS OU</div>' +
    '<h2 style="margin:8px 0 14px;color:#0f172a;font-size:18px;">' + escapeHtml_(heading) + '</h2>' +
    rowsHtml +
    (appUrl
      ? '<div style="margin-top:14px;"><a href="' +
        escapeHtml_(appUrl) +
        '" style="display:inline-block;padding:10px 18px;background:#0284c7;color:#ffffff;text-decoration:none;border-radius:10px;font-size:13px;font-weight:600;">Mở OUMate xem tất cả</a></div>'
      : '') +
    '<p style="margin-top:14px;font-size:11px;color:#94a3b8;">Các bài mới trong cùng lượt quét được gộp chung 1 thư cho gọn hộp thư; Thông báo đẩy Push vẫn báo riêng từng bài trên điện thoại.</p>' +
    '</div>'
  );
}

// ============================================================================
// 2. Kiểm tra mốc nhắc deadline (7 ngày, 3 ngày, 24h, 6h, 2h, 30p) -> 100% Web Push thông minh (KHÔNG spam Email)
// ============================================================================

function getPushTargetUserIds_(cfg) {
  var set = {};
  var list = [];
  if (cfg.supabaseUserId) {
    set[cfg.supabaseUserId] = true;
    list.push(cfg.supabaseUserId);
  }
  try {
    var rows = supabaseRequest_(cfg, 'GET', '/rest/v1/push_subscriptions?select=user_id');
    if (rows && rows.length > 0) {
      for (var i = 0; i < rows.length; i++) {
        var uid = String(rows[i].user_id || '').trim();
        if (uid && !set[uid]) {
          set[uid] = true;
          list.push(uid);
        }
      }
    }
  } catch (err) {
    Logger.log('getPushTargetUserIds_ fallback to owner only: ' + err.message);
  }
  return list;
}

function normalizeVietnamese_(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ');
}

function classifyReminderMetaGas_(task, countdownText) {
  var rawTitle = String(task.title || '').trim();
  var cleanTitle = rawTitle
    .replace(/^\s*\[(THI CUỐI KỲ|THI|KIỂM TRA|THUYẾT TRÌNH|BÁO CÁO BTL|BÁO CÁO)\]\s*/i, '')
    .replace(/\s+tới hạn$/i, '')
    .trim() || rawTitle;
  var extId = String(task.external_id || '');
  var norm = normalizeVietnamese_(rawTitle);
  var courseCode = String(task.course_code || '').trim();
  var isPersonal =
    String(task.source || '') === 'manual' &&
    (courseCode.toUpperCase() === 'PERSONAL' || courseCode.toUpperCase().indexOf('PERSONAL:') === 0);
  var isDrl = String(task.source || '') === 'drl' || /\bcuoc thi\b/.test(norm);

  var courseSuffix = courseCode && !isPersonal ? ' • ' + courseCode : '';

  if (isPersonal) {
    var personalTag =
      courseCode.indexOf(':') !== -1 ? courseCode.slice(courseCode.indexOf(':') + 1).trim() : '';
    return {
      kind: 'personal',
      title: '✨ Việc cá nhân',
      heading: 'Nhắc việc cá nhân (' + countdownText + ')',
      timeLabel: 'Lúc',
      cleanTitle: personalTag ? cleanTitle + ' (' + personalTag + ')' : cleanTitle,
      courseDisplay: 'Cá nhân',
      courseSuffix: '',
    };
  }

  if (
    extId.indexOf('oumate-exam-') === 0 ||
    /^\[thi cuoi ky\]/.test(norm) ||
    (!isDrl && (/\b(thi ket thuc|thi cuoi ky|lich thi|final exam|cuoi ky)\b/.test(norm) || /^(\[thi\]|thi\s+)/.test(norm)))
  ) {
    return {
      kind: 'final_exam',
      title: '🎓 Thi' + (courseSuffix || ' cuối kỳ'),
      heading: 'Nhắc Lịch thi cuối kỳ (' + countdownText + ')',
      timeLabel: 'Giờ thi',
      cleanTitle: cleanTitle,
      courseDisplay: courseCode,
      courseSuffix: courseSuffix,
    };
  }
  if (/^\[kiem tra\]/.test(norm) || (!isDrl && /\b(kiem tra|giua ky|midterm|trac nghiem|van dap|test)\b/.test(norm))) {
    return {
      kind: 'midterm',
      title: '📝 Kiểm tra' + courseSuffix,
      heading: 'Nhắc Kiểm tra (' + countdownText + ')',
      timeLabel: 'Lúc',
      cleanTitle: cleanTitle,
      courseDisplay: courseCode,
      courseSuffix: courseSuffix,
    };
  }
  if (/^\[thuyet trinh\]/.test(norm) || /\b(thuyet trinh|presentation|bao ve do an|bao ve)\b/.test(norm)) {
    return {
      kind: 'presentation',
      title: '🎤 Thuyết trình',
      heading: 'Nhắc Thuyết trình (' + countdownText + ')',
      timeLabel: 'Lúc',
      cleanTitle: courseCode && cleanTitle.indexOf(courseCode) === -1 ? cleanTitle + ' (' + courseCode + ')' : cleanTitle,
      courseDisplay: courseCode,
      courseSuffix: courseSuffix,
    };
  }
  if (/^\[bao cao/.test(norm) || (!isDrl && /\b(bao cao|bai tap lon|btl|do an|tieu luan|project)\b/.test(norm))) {
    return {
      kind: 'report',
      title: '📑 Báo cáo' + courseSuffix,
      heading: 'Nhắc Báo cáo / BTL (' + countdownText + ')',
      timeLabel: 'Hạn nộp',
      cleanTitle: cleanTitle,
      courseDisplay: courseCode,
      courseSuffix: courseSuffix,
    };
  }

  return {
    kind: 'general',
    title: '⏰ Hạn nộp' + courseSuffix,
    heading: 'Nhắc deadline (' + countdownText + ')',
    timeLabel: 'Hạn',
    cleanTitle: cleanTitle,
    courseDisplay: courseCode,
    courseSuffix: courseSuffix,
  };
}

/**
 * Tạo nội dung Web Push tự nhiên, thân thiện theo:
 * (1) Loại sự kiện (Thi cuối kỳ / Kiểm tra / Thuyết trình / Báo cáo / Cá nhân / Bài tập)
 * (2) Mốc thời gian còn lại (7 ngày / 3 ngày / 24h / 2–6h / 30p)
 * (3) Khung giờ thực tế GMT+7 (Buổi sáng chào gọn, Buổi tối sau 21h nhắc ngủ sớm giữ sức)
 */
function buildSmartReminderCopyGas_(task, minutesLeft, urgentThreshold, nowHour, dueShort) {
  var countdownText = formatCountdownVN_(minutesLeft);
  var lowerCd = countdownText ? countdownText.charAt(0).toLowerCase() + countdownText.slice(1) : 'sắp tới';
  var meta = classifyReminderMetaGas_(task, countdownText);
  var name = meta.cleanTitle;
  var examSubject = name.replace(/^thi\s+/i, '').trim() || name;
  var midtermSubject = name.replace(/^kiểm\s+tra\s+/i, '').trim() || name;
  var presSubject = name.replace(/^thuyết\s+trình\s+/i, '').trim() || name;
  var title = meta.title;
  var body = '';

  var isLongHorizon = urgentThreshold >= 7200 || minutesLeft >= 5 * 1440;
  var isMidHorizon = !isLongHorizon && (urgentThreshold >= 2880 || minutesLeft >= 36 * 60);
  var isDayHorizon = !isLongHorizon && !isMidHorizon && (urgentThreshold >= 720 || minutesLeft >= 10 * 60);
  var isHourHorizon = !isLongHorizon && !isMidHorizon && !isDayHorizon && minutesLeft >= 60;

  if (meta.kind === 'final_exam') {
    if (minutesLeft <= 150) {
      title = '🚀 Sắp thi' + meta.courseSuffix;
    }
    if (isLongHorizon) {
      body = 'Môn ' + examSubject + ' (' + dueShort + '), chỉ ' + lowerCd + ' nữa thôi. Lên kế hoạch ôn dần từ hôm nay để nhắm điểm A nhé!';
    } else if (isMidHorizon) {
      body = 'Chỉ ' + lowerCd + ' nữa thi ' + examSubject + ' (' + dueShort + '), bạn đã ôn bài chưa? Nhớ hệ thống lại kiến thức để lấy điểm A nhé!';
    } else if (isDayHorizon) {
      body = 'Mai thi ' + examSubject + ' rồi (' + dueShort + ')! Ôn nhẹ lại các ý trọng tâm, kiểm tra thẻ SV và giữ tinh thần thoải mái nhé.';
    } else if (isHourHorizon) {
      body = 'Chỉ ' + lowerCd + ' nữa vào phòng thi ' + examSubject + ' (' + dueShort + '). Kiểm tra thẻ SV, giấy tờ và xuất phát sớm kẻo kẹt xe nhé. Chúc bạn làm bài thật tốt!';
    } else {
      body = 'Sắp tới giờ thi ' + examSubject + ' (' + dueShort + '), bình tĩnh, tự tin và làm bài thật xuất sắc nha!';
    }
  } else if (meta.kind === 'midterm') {
    if (isLongHorizon || isMidHorizon) {
      body = 'Chỉ ' + lowerCd + ' nữa kiểm tra ' + midtermSubject + ' (' + dueShort + '), tranh thủ xem lại slide dần để kiếm trọn điểm quá trình nhé!';
    } else if (isDayHorizon) {
      body = 'Chỉ ' + lowerCd + ' nữa kiểm tra ' + midtermSubject + ' (' + dueShort + '), bạn đã ôn bài chưa? Nhớ ôn kỹ để được điểm A nhé!';
    } else if (isHourHorizon) {
      body = 'Sắp tới giờ kiểm tra ' + midtermSubject + ' (' + lowerCd + ' • ' + dueShort + '), xem lướt lại ý chính lần cuối rồi tự tin chiến thôi!';
    } else {
      body = 'Chỉ ' + lowerCd + ' nữa vào bài kiểm tra ' + midtermSubject + ', hít thở sâu và làm thật chắc tay nhé!';
    }
  } else if (meta.kind === 'presentation') {
    if (isLongHorizon || isMidHorizon) {
      body = 'Chỉ ' + lowerCd + ' nữa thuyết trình ' + presSubject + ' (' + dueShort + '), kiểm tra lại slide và khớp phần nói với nhóm cho mượt nhé!';
    } else if (isDayHorizon) {
      body = 'Mai lên sóng thuyết trình ' + presSubject + ' rồi (' + dueShort + ')! Nhớ lưu dự phòng file PDF và tập nói thử 1 lượt cho tự tin nha.';
    } else if (isHourHorizon) {
      body = 'Chỉ ' + lowerCd + ' nữa tới lượt thuyết trình ' + presSubject + ' (' + dueShort + '), kiểm tra lại file chiếu và tự tin tỏa sáng nhé!';
    } else {
      body = 'Sắp lên thuyết trình ' + presSubject + ' (' + lowerCd + '), hít thở sâu, nói thật rõ ràng và tự tin nhé!';
    }
  } else if (meta.kind === 'report') {
    if (isLongHorizon || isMidHorizon) {
      body = 'Chỉ ' + lowerCd + ' tới hạn ' + name + ' (' + dueShort + '), hoàn thiện dần để khỏi chạy nước rút tối cuối nha!';
    } else if (isDayHorizon) {
      body = 'Chỉ ' + lowerCd + ' nữa chốt nộp ' + name + ' (' + dueShort + '), rà lại format, chính tả và đặt tên file đúng yêu cầu nhé!';
    } else if (isHourHorizon) {
      body = 'Sắp chốt hạn ' + name + ' (' + lowerCd + ' • ' + dueShort + '), nộp sớm trước 15–30 phút kẻo sát giờ web LMS lag nha!';
    } else {
      body = '🚨 Chỉ ' + lowerCd + ' cuối cho ' + name + ', chốt nộp liền tay kẻo trễ hạn nhé!';
    }
  } else if (meta.kind === 'personal') {
    if (isLongHorizon || isMidHorizon || isDayHorizon) {
      body = 'Nhớ lịch ' + name + ' (' + dueShort + ' • ' + lowerCd + '), sắp xếp thời gian cho thoải mái nha!';
    } else if (isHourHorizon) {
      body = 'Sắp tới giờ ' + name + ' (' + lowerCd + ' • ' + dueShort + '), đừng quên nhé!';
    } else {
      body = 'Chỉ ' + lowerCd + ' nữa tới lịch ' + name + ' (' + dueShort + ') rồi nè!';
    }
  } else {
    if (isLongHorizon || isMidHorizon) {
      body = 'Chỉ ' + lowerCd + ' tới hạn ' + name + ' (' + dueShort + '), làm dần từ sớm cho nhẹ đầu nhé!';
    } else if (isDayHorizon) {
      body = 'Chỉ ' + lowerCd + ' nữa hết hạn ' + name + ' (' + dueShort + '), tranh thủ hoàn thành sớm để đỡ cập rập nha!';
    } else if (isHourHorizon) {
      body = 'Sắp đóng cổng ' + name + ' (' + lowerCd + ' • ' + dueShort + '), nhớ kiểm tra lại và bấm nộp sớm nhé!';
    } else {
      body = '🚨 Chỉ ' + lowerCd + ' cuối cho ' + name + ', chốt nộp ngay kẻo quá giờ nha!';
    }
  }

  // Điều chỉnh nhẹ theo khung giờ thực tế GMT+7
  var isMorning = nowHour >= 5 && nowHour <= 10;
  var isLateNight = nowHour >= 21 || nowHour < 5;

  if (isMorning && minutesLeft >= 45) {
    body = 'Chào buổi sáng! ' + body;
  } else if (isLateNight && minutesLeft >= 60 && body.indexOf('ngủ sớm') === -1) {
    var studyEvent =
      meta.kind === 'final_exam' || meta.kind === 'midterm' || meta.kind === 'presentation';
    body = body + (studyEvent ? ' Ôn xong nhớ ngủ sớm giữ sức nhé!' : ' Làm sớm rồi đi ngủ giữ sức nhé!');
  }

  return {
    kind: meta.kind,
    title: title,
    body: body,
  };
}

/**
 * Tạo lời động viên / an ủi ấm áp sau khi sinh viên vừa thi cuối kỳ xong (~95–240 phút sau giờ thi).
 * Nội dung tự đổi theo từng môn học và có lời chúc riêng nếu đó là môn thi cuối cùng của kỳ!
 */
function buildPostExamComfortCopyGas_(task, remainingExamsCount) {
  var meta = classifyReminderMetaGas_(task, '');
  var subject = meta.cleanTitle
    .replace(/^thi\s+/i, '')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim() || meta.cleanTitle;
  var code = String(task.course_code || '').trim();

  if (remainingExamsCount === 0) {
    return {
      title: '🎊 Xong kỳ thi rồi!!',
      body:
        'Đã hoàn thành môn cuối (' +
        subject +
        ')! Dù kết quả thế nào thì cả kỳ vừa qua bạn đã nỗ lực rất nhiều, ăn thật ngon, ngủ thật đã nhé! Nếu còn hơi lo lắng về điểm, bấm mở Giả lập điểm để tính thử cho nhẹ lòng nha!',
    };
  }

  var pool = [
    'Xong môn ' + subject + ' rồi! Dù kết quả thế nào bạn cũng đã cố gắng hết mình, tối nay ăn ngon và ngủ bù lại sức nhé! Nếu còn hơi lo, bấm mở Giả lập điểm ước tính thử cho đỡ hồi hộp nha!',
    'Vượt ải ' + subject + ' rồi nhẹ cả người! Tự thưởng món bạn thích rồi nghỉ ngơi cho thoải mái nha. Nếu còn lăn tăn về điểm thì bấm vào đây mở Giả lập điểm tính thử cho yên tâm nhé!',
    'Bạn vừa hoàn thành xong môn ' + subject + ' rồi đó! Hôm nay nhớ ăn uống đầy đủ và ngủ thật sâu nhé. Còn hơi lo lắng về kết quả thì bấm mở Giả lập điểm xem thử cho nhẹ đầu nha!',
    'Khép lại môn ' + subject + ' thật gọn gàng! Thả lỏng nghe nhạc chill và nạp lại năng lượng nha. Nếu muốn ước tính trước điểm môn này cho đỡ lo, bấm mở Giả lập điểm ngay nhé!',
    'Chúc mừng bạn đã đi qua môn ' + subject + '! Tạm gác bài vở, ăn món ngon và ngủ bù cho đã tối nay nhé. Còn hồi hộp về điểm thì bấm mở Giả lập điểm tính thử cho yên tâm nha!',
    'Hoàn thành môn ' + subject + ' rồi nè! Cho phép bản thân xả hơi và nghỉ ngơi thật tốt nha. Nếu còn hơi lo về kết quả, bấm vào đây mở Giả lập điểm tính thử cho đỡ lo nhé!',
  ];
  var seed = (code + '|' + subject).toUpperCase();
  var hash = 0;
  for (var h = 0; h < seed.length; h++) {
    hash = (hash * 31 + seed.charCodeAt(h)) % 100000;
  }
  var picked = pool[Math.abs(hash) % pool.length];

  return {
    title: code ? '🎉 Xong • ' + code : '🎉 Thi xong rồi nè!',
    body: picked,
  };
}

var POST_EXAM_COMFORT_SENTINEL = -999;

function checkDeadlineReminders_(cfg) {
  var now = new Date();
  var nowIso = now.toISOString();
  var nowHour = Number(Utilities.formatDate(now, TIMEZONE, 'H'));
  // Lùi 4 giờ (240p) để bắt được các môn thi cuối kỳ vừa thi xong (~95–240p sau giờ bắt đầu) gửi lời động viên
  var windowStartIso = new Date(now.getTime() - 240 * 60000).toISOString();
  // Quét trước 8 ngày (193h) để hỗ trợ đủ mốc nhắc 7 ngày & 3 ngày cho Thi cuối kỳ, Báo cáo, Thuyết trình
  var windowEndIso = new Date(now.getTime() + 193 * 3600000).toISOString();
  var userIds = getPushTargetUserIds_(cfg);
  var notified = 0;

  for (var u = 0; u < userIds.length; u++) {
    var targetUserId = userIds[u];
    var tasks = [];
    try {
      tasks = supabaseRequest_(
        cfg,
        'GET',
        '/rest/v1/tasks?select=*&user_id=eq.' +
          encodeURIComponent(targetUserId) +
          '&status=neq.done&deleted_at=is.null&due_at=gte.' +
          encodeURIComponent(windowStartIso) +
          '&due_at=lte.' +
          encodeURIComponent(windowEndIso)
      );
    } catch (err) {
      Logger.log('checkDeadlineReminders_ user ' + targetUserId + ' error: ' + err.message);
      continue;
    }

    var remainingExamsCache = null;

    for (var i = 0; i < tasks.length; i++) {
      var task = tasks[i];
      var dueDate = new Date(task.due_at);
      var minutesLeft = (dueDate.getTime() - now.getTime()) / 60000;
      var sent = task.sent_reminders || [];

      // A. Lời động viên / an ủi ngay sau khi thi cuối kỳ xong (95–240 phút sau giờ bắt đầu thi)
      if (minutesLeft <= -95 && minutesLeft >= -240) {
        var postMeta = classifyReminderMetaGas_(task, '');
        if (postMeta.kind === 'final_exam' && sent.indexOf(POST_EXAM_COMFORT_SENTINEL) === -1) {
          if (remainingExamsCache === null) {
            remainingExamsCache = 0;
            try {
              var futureRows = supabaseRequest_(
                cfg,
                'GET',
                '/rest/v1/tasks?select=id,title,external_id,source,course_code&user_id=eq.' +
                  encodeURIComponent(targetUserId) +
                  '&status=neq.done&deleted_at=is.null&due_at=gt.' +
                  encodeURIComponent(nowIso)
              );
              for (var f = 0; f < futureRows.length; f++) {
                if (classifyReminderMetaGas_(futureRows[f], '').kind === 'final_exam') {
                  remainingExamsCache++;
                }
              }
            } catch (remErr) {
              remainingExamsCache = 1; // fallback an toàn nếu lỗi mạng
            }
          }

          var comfort = buildPostExamComfortCopyGas_(task, remainingExamsCache);
          notifyAllChannels_(cfg, {
            targetUserId: targetUserId,
            skipEmail: true,
            title: comfort.title,
            body: comfort.body,
            url: cfg.appUrl ? cfg.appUrl + '/?tab=grades&sub=simulator' : '',
            tag: 'post-exam-' + task.id,
            requireInteraction: false,
          });

          supabaseRequest_(
            cfg,
            'PATCH',
            '/rest/v1/tasks?id=eq.' + encodeURIComponent(task.id),
            {
              sent_reminders: sent.concat([POST_EXAM_COMFORT_SENTINEL]),
              updated_at: new Date().toISOString(),
            }
          );
          notified++;
        }
        continue;
      }

      if (minutesLeft < -60) continue;

      var offsets = (task.reminder_offsets && task.reminder_offsets.length)
        ? task.reminder_offsets
        : DEFAULT_REMINDER_OFFSETS;

      var newlyTriggered = [];
      for (var j = 0; j < offsets.length; j++) {
        var offset = Number(offsets[j]);
        // Cho phép dung sai +0.5 phút (30 giây) để mốc nhắc (VD 15:20) không bị bỏ qua sang lượt sau nếu chạy lúc 15:19:40
        if (minutesLeft <= offset + 0.5 && sent.indexOf(offset) === -1) {
          newlyTriggered.push(offset);
        }
      }

      if (newlyTriggered.length === 0) continue;

      newlyTriggered.sort(function (a, b) { return a - b; });
      var urgentThreshold = newlyTriggered[0];
      var dueShort = Utilities.formatDate(dueDate, TIMEZONE, 'HH:mm dd/MM');
      var copy = buildSmartReminderCopyGas_(task, minutesLeft, urgentThreshold, nowHour, dueShort);

      // Tắt hẳn gửi Email cho các mốc nhắc hạn (chỉ gửi Web Push thông minh để Gmail luôn sạch;
      // Email chỉ dành riêng cho LMS có bài mới / đổi hạn nộp).
      notifyAllChannels_(cfg, {
        targetUserId: targetUserId,
        skipEmail: true,
        title: copy.title,
        body: copy.body,
        url: task.source_url || cfg.appUrl,
        tag: 'rem-' + task.id + '-' + urgentThreshold,
        requireInteraction: urgentThreshold <= 120,
      });

      var updatedSent = sent.concat(newlyTriggered);
      supabaseRequest_(
        cfg,
        'PATCH',
        '/rest/v1/tasks?id=eq.' + encodeURIComponent(task.id),
        {
          sent_reminders: updatedSent,
          updated_at: new Date().toISOString(),
        }
      );
      notified++;
    }
  }

  return { notified: notified };
}

// ============================================================================
// 3. Đồng bộ TKB từ Supabase -> Google Calendar riêng ("TKB OU") — CHỐNG TRÙNG TUYỆT ĐỐI
// ============================================================================

function syncPendingTkbToGcal_(cfg) {
  // Kiểm tra công tắc bật/tắt đồng bộ TKB lên Google Calendar (mặc định bật; đặt ENABLE_TKB_GCAL_SYNC = false nếu kỳ này bạn đã tự nhập tay lịch xám)
  if (cfg.enableTkbGcalSync === false) {
    return { synced: 0, deleted: 0 };
  }

  var rows = supabaseRequest_(
    cfg,
    'GET',
    '/rest/v1/class_sessions?select=*&user_id=eq.' +
      encodeURIComponent(cfg.supabaseUserId) +
      '&gcal_sync_status=in.(pending,deleted)&order=start_at.asc&limit=25'
  );

  if (!rows || rows.length === 0) {
    return { synced: 0, deleted: 0 };
  }

  // Dùng 4 lịch con Minimal Workspace theo mã Hex chính xác (cấp lịch hỗ trợ mã Hex tùy chỉnh!)
  var subCalCache = {};
  var getMinimalTkbCalendar_ = function (courseCode, room, isOnline) {
    var bucket = pickMinimalTkbBucket_(cfg.tkbCalendarName, courseCode, room, isOnline);
    if (!subCalCache[bucket.name]) {
      var c = getOrCreateCalendar_(bucket.name, bucket.hex, 'OUMate • Minimal Workspace');
      if (c.getColor().toLowerCase() !== bucket.hex.toLowerCase()) {
        c.setColor(bucket.hex);
        Utilities.sleep(250);
      }
      subCalCache[bucket.name] = c;
    }
    return subCalCache[bucket.name];
  };

  // Preload all existing TKB OU events across the range of pending sessions to prevent ANY duplicates
  var minMs = Date.now() - 90 * 86400000;
  var maxMs = Date.now() + 240 * 86400000;
  for (var r = 0; r < rows.length; r++) {
    var stMs = new Date(rows[r].start_at).getTime();
    var enMs = new Date(rows[r].end_at).getTime();
    if (stMs < minMs) minMs = stMs - 86400000;
    if (enMs > maxMs) maxMs = enMs + 86400000;
  }

  var allTkbCals = getAllMinimalTkbCalendars_(cfg.tkbCalendarName);
  var bySessionId = {};
  var bySlotKey = {};
  var eventCalName = {};
  for (var cIdx = 0; cIdx < allTkbCals.length; cIdx++) {
    var calObj = allTkbCals[cIdx];
    var calObjName = calObj.getName();
    var calEvs = calObj.getEvents(new Date(minMs), new Date(maxMs));
    for (var eIdx = 0; eIdx < calEvs.length; eIdx++) {
      var ex = calEvs[eIdx];
      var sidTag = ex.getTag('tkb_session_id');
      if (sidTag && !bySessionId[sidTag]) {
        bySessionId[sidTag] = ex;
        eventCalName['sid:' + sidTag] = calObjName;
      }
      var exKey = buildTkbSlotKey_(ex.getStartTime(), ex.getEndTime(), ex.getTitle());
      if (!bySlotKey[exKey]) {
        bySlotKey[exKey] = ex;
        eventCalName['slot:' + exKey] = calObjName;
      }
    }
  }

  var findEventByIdAcrossTkbCals_ = function (eventId) {
    if (!eventId) return null;
    for (var idx = 0; idx < allTkbCals.length; idx++) {
      try {
        var found = allTkbCals[idx].getEventById(eventId);
        if (found) return { ev: found, calName: allTkbCals[idx].getName() };
      } catch (e) {
        // ignore
      }
    }
    return null;
  };

  // Tùy chọn bỏ qua trùng với lịch tự tạo tay (mặc định TẮT để không vô tình bỏ sót khi bạn đã tắt tick lịch cũ!)
  var otherCalEvents = cfg.skipManualOverlap
    ? loadOtherCalendarEvents_(cfg.tkbCalendarName, cfg.lmsCalendarName, new Date(minMs), new Date(maxMs))
    : [];

  var synced = 0;
  var deleted = 0;
  var usedCalendars = {};

  for (var i = 0; i < rows.length; i++) {
    var s = rows[i];

    if (s.gcal_sync_status === 'deleted' || s.deleted_at) {
      var toRemove = bySessionId[s.id] || null;
      if (!toRemove && s.google_event_id) {
        var foundDel = findEventByIdAcrossTkbCals_(s.google_event_id);
        toRemove = foundDel ? foundDel.ev : null;
      }
      if (toRemove) {
        try {
          toRemove.deleteEvent();
        } catch (e) {
          // ignore
        }
      }
      supabaseRequest_(
        cfg,
        'PATCH',
        '/rest/v1/class_sessions?id=eq.' + encodeURIComponent(s.id),
        {
          google_event_id: null,
          gcal_sync_status: 'synced',
          updated_at: new Date().toISOString(),
        }
      );
      deleted++;
      continue;
    }

    var start = new Date(s.start_at);
    var end = new Date(s.end_at);
    var title = (s.is_online ? '[ONLINE] ' : '') + s.course_name + ' (' + s.course_code + ')';
    var desc =
      'Mã môn: ' + s.course_code + (s.group_code ? ' • Nhóm: ' + s.group_code : '') +
      '\nLớp: ' + (s.class_name || '') + ' (' + (s.credits || 0) + ' TC)' +
      '\nTiết: ' + s.start_period + ' – ' + (s.start_period + s.period_count - 1) +
      '\nGiảng viên: ' + (s.lecturer || 'Đang cập nhật') +
      '\nPhòng: ' + (s.room || '');

    var slotKey = buildTkbSlotKey_(start, end, title);

    // Chỉ bỏ qua nếu người dùng CHỦ ĐỘNG bật SKIP_MANUAL_OVERLAP = true trong Script Properties
    if (
      cfg.skipManualOverlap &&
      hasManualDuplicateInOtherCalendars_(otherCalEvents, start, end, s.course_name, s.course_code)
    ) {
      var dupInTkb = bySessionId[s.id] || bySlotKey[slotKey];
      if (dupInTkb) {
        try { dupInTkb.deleteEvent(); } catch (e) {}
      }
      supabaseRequest_(
        cfg,
        'PATCH',
        '/rest/v1/class_sessions?id=eq.' + encodeURIComponent(s.id),
        {
          google_event_id: null,
          gcal_sync_status: 'synced',
          updated_at: new Date().toISOString(),
        }
      );
      continue;
    }

    var gcalEv = null;
    var currentCalName = '';
    if (bySessionId[s.id]) {
      gcalEv = bySessionId[s.id];
      currentCalName = eventCalName['sid:' + s.id] || '';
    } else if (bySlotKey[slotKey]) {
      gcalEv = bySlotKey[slotKey];
      currentCalName = eventCalName['slot:' + slotKey] || '';
    } else if (s.google_event_id) {
      var foundEv = findEventByIdAcrossTkbCals_(s.google_event_id);
      if (foundEv) {
        gcalEv = foundEv.ev;
        currentCalName = foundEv.calName;
      }
    }

    var targetCal = getMinimalTkbCalendar_(s.course_code, s.room, Boolean(s.is_online));

    // Nếu sự kiện đang nằm ở lịch cũ (ví dụ "TKB OU") khác lịch Minimal Workspace mục tiêu -> chuyển sang lịch mới
    if (gcalEv && currentCalName && currentCalName !== targetCal.getName()) {
      try {
        gcalEv.deleteEvent();
        Utilities.sleep(300);
      } catch (e) {
        // ignore
      }
      gcalEv = null;
    }

    if (gcalEv) {
      if (
        gcalEv.getTitle() !== title ||
        Math.abs(gcalEv.getStartTime().getTime() - start.getTime()) > 60000 ||
        Math.abs(gcalEv.getEndTime().getTime() - end.getTime()) > 60000
      ) {
        gcalEv.setTitle(title);
        gcalEv.setTime(start, end);
        gcalEv.setLocation(s.room || '');
        gcalEv.setDescription(desc);
        Utilities.sleep(350);
      }
      // Xóa override màu sặc sỡ để sự kiện tự nhận mã Hex Minimal Workspace của lịch chứa nó
      if (gcalEv.getColor()) {
        gcalEv.setColor('');
        Utilities.sleep(250);
      }
      if (!gcalEv.getTag('tkb_session_id')) {
        gcalEv.setTag('tkb_session_id', s.id);
      }
    } else {
      gcalEv = targetCal.createEvent(title, start, end, {
        location: s.room || '',
        description: desc,
      });
      gcalEv.setTag('tkb_session_id', s.id);
      gcalEv.addPopupReminder(30);
      Utilities.sleep(350);
      bySessionId[s.id] = gcalEv;
      bySlotKey[slotKey] = gcalEv;
    }

    usedCalendars[targetCal.getName()] = true;
    supabaseRequest_(
      cfg,
      'PATCH',
      '/rest/v1/class_sessions?id=eq.' + encodeURIComponent(s.id),
      {
        google_event_id: gcalEv.getId(),
        gcal_sync_status: 'synced',
        updated_at: new Date().toISOString(),
      }
    );
    synced++;
  }

  return { synced: synced, deleted: deleted, calendars: Object.keys(usedCalendars) };
}

/**
 * CHẠY HÀM NÀY 1 LẦN để dọn sạch ngay các sự kiện bị trùng lặp trong "TKB OU" & "LMS & Deadlines OU",
 * đồng thời xóa các buổi xanh lá trùng giờ với lịch màu xám bạn đã tự tạo tay trước đó!
 */
function cleanupDuplicateCalendarEvents() {
  var cfg = loadConfig_();
  var windowStart = new Date(Date.now() - 180 * 86400000);
  var windowEnd = new Date(Date.now() + 365 * 86400000);
  var maxDel = 25;
  var totalDel = 0;
  var remaining = 0;
  var removedTkb = 0;
  var removedManualOverlap = 0;
  var removedLms = 0;

  try {
    // 1. Dọn trùng trong toàn bộ lịch "TKB OU" & các lịch con Minimal Workspace
    var tkbCals = getAllMinimalTkbCalendars_(cfg.tkbCalendarName);
    if (tkbCals.length > 0) {
      var otherEvents = loadOtherCalendarEvents_(cfg.tkbCalendarName, cfg.lmsCalendarName, windowStart, windowEnd);
      var seenTkb = {};

      for (var c = 0; c < tkbCals.length; c++) {
        var tkbEvents = tkbCals[c].getEvents(windowStart, windowEnd);
        for (var i = 0; i < tkbEvents.length; i++) {
          var ev = tkbEvents[i];
          var key = buildTkbSlotKey_(ev.getStartTime(), ev.getEndTime(), ev.getTitle());

          // Xóa nếu bị nhân đôi ngay trong TKB OU
          if (seenTkb[key]) {
            if (totalDel >= maxDel) {
              remaining++;
              continue;
            }
            ev.deleteEvent();
            removedTkb++;
            totalDel++;
            Utilities.sleep(350);
            continue;
          }

          // Xóa nếu trùng giờ với lịch màu xám bạn đã tự tạo tay ở lịch khác
          var cleanCourse = ev.getTitle().replace(/^\[ONLINE\]\s*/i, '').replace(/\s*\([A-Z]{3,5}\d{4}\)\s*$/i, '');
          var codeMatch = ev.getTitle().match(/\(([A-Z]{3,5}\d{4})\)/i);
          if (hasManualDuplicateInOtherCalendars_(otherEvents, ev.getStartTime(), ev.getEndTime(), cleanCourse, codeMatch ? codeMatch[1] : '')) {
            if (totalDel >= maxDel) {
              remaining++;
              continue;
            }
            ev.deleteEvent();
            removedManualOverlap++;
            totalDel++;
            Utilities.sleep(350);
            continue;
          }

          seenTkb[key] = true;
        }
      }
    }

    // 2. Dọn trùng trong "LMS & Deadlines OU"
    var lmsCals = CalendarApp.getCalendarsByName(cfg.lmsCalendarName);
    if (lmsCals && lmsCals.length > 0) {
      var lmsEvents = lmsCals[0].getEvents(windowStart, windowEnd);
      var seenLms = {};
      for (var j = 0; j < lmsEvents.length; j++) {
        var lev = lmsEvents[j];
        var lkey = normalizeCalendarKey_(lev.getTitle()) + '|' + Math.round(lev.getEndTime().getTime() / 60000);
        if (seenLms[lkey]) {
          if (totalDel >= maxDel) {
            remaining++;
            continue;
          }
          lev.deleteEvent();
          removedLms++;
          totalDel++;
          Utilities.sleep(350);
        } else {
          seenLms[lkey] = true;
        }
      }
    }
  } catch (err) {
    Logger.log(
      'Tạm dừng do giới hạn tốc độ Google Calendar (đã xóa ' + totalDel + ' sự kiện). Đợi 2–3 phút rồi chạy lại. Chi tiết: ' + err.message
    );
    return;
  }

  Logger.log(
    'Đã dọn xong! Xóa ' +
      removedTkb +
      ' sự kiện trùng trong TKB OU, ' +
      removedManualOverlap +
      ' sự kiện trùng với lịch bạn đã tạo tay, và ' +
      removedLms +
      ' sự kiện trùng trong LMS OU.' +
      (remaining > 0 ? ' Còn ' + remaining + ' sự kiện trùng, đợi 1 phút rồi chạy lại để xóa nốt.' : '')
  );
}

function loadOtherCalendarEvents_(tkbCalName, lmsCalName, startDate, endDate) {
  var allCals = CalendarApp.getAllCalendars();
  var list = [];
  for (var i = 0; i < allCals.length; i++) {
    var c = allCals[i];
    var cname = c.getName();
    if (cname === tkbCalName || cname.indexOf(tkbCalName + ' •') === 0 || cname === lmsCalName) continue;
    // Bỏ qua các lịch đang bị ẩn hoặc tắt tick trên Google Calendar
    if (c.isHidden() || !c.isSelected()) continue;
    try {
      var evs = c.getEvents(startDate, endDate);
      for (var j = 0; j < evs.length; j++) {
        list.push({
          startMs: evs[j].getStartTime().getTime(),
          endMs: evs[j].getEndTime().getTime(),
          normTitle: normalizeCalendarKey_(evs[j].getTitle()),
        });
      }
    } catch (e) {
      // Skip read-only holiday calendars if inaccessible
    }
  }
  return list;
}

function hasManualDuplicateInOtherCalendars_(otherEvents, start, end, courseName, courseCode) {
  var sMs = start.getTime();
  var eMs = end.getTime();
  var normCourse = normalizeCalendarKey_(courseName);
  var normCode = normalizeCalendarKey_(courseCode || '');

  for (var i = 0; i < otherEvents.length; i++) {
    var o = otherEvents[i];
    // Overlap >= 2 hours on the same class slot (handles slight start/end diff like 07:00 vs 07:30)
    var overlapMs = Math.min(eMs, o.endMs) - Math.max(sMs, o.startMs);
    if (overlapMs < 2 * 3600000) continue;

    // Match if titles share course code, full name, or first 2 meaningful words (e.g. "quan tri", "phan tich", "phap luat")
    if (normCode && o.normTitle.indexOf(normCode) !== -1) return true;
    if (normCourse && (o.normTitle.indexOf(normCourse) !== -1 || normCourse.indexOf(o.normTitle) !== -1)) return true;

    var words = normCourse.split(' ').filter(function (w) { return w.length >= 2; });
    if (words.length >= 2) {
      var firstTwo = words[0] + ' ' + words[1];
      if (o.normTitle.indexOf(firstTwo) !== -1) return true;
    }
  }
  return false;
}

function normalizeCalendarKey_(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function buildTkbSlotKey_(start, end, title) {
  var cleanTitle = String(title || '').replace(/^\[ONLINE\]\s*/i, '');
  var codeMatch = cleanTitle.match(/\(([A-Z]{3,5}\d{4})\)/i);
  var idPart = codeMatch ? codeMatch[1].toLowerCase() : normalizeCalendarKey_(cleanTitle);
  return Math.round(start.getTime() / 60000) + '|' + Math.round(end.getTime() / 60000) + '|' + idPart;
}

/**
 * Phân nhóm lịch con Minimal Workspace (Hex chính xác từ bảng mã @mikelikedesign):
 * - Phòng máy / Lab (PM*): #1F2328 (Đen than)
 * - Môn lý thuyết chuyên ngành: #4A4E52 (Xám chì)
 * - Môn đại cương (GLAW/POLI/MATH/GENG/ECON/SEAS): #6C6D74 (Xám đá)
 * - Tiết học Online: #9DA3A7 (Xám bạc)
 */
function pickMinimalTkbBucket_(baseName, courseCode, room, isOnline) {
  var r = String(room || '').toUpperCase();
  var c = String(courseCode || '').toUpperCase();
  if (isOnline || r.indexOf('ONLINE') !== -1) {
    return { name: baseName + ' • Online', hex: '#9DA3A7' };
  }
  if (/\.?PM[A-Z0-9]*/i.test(r) || r.indexOf('LAB') !== -1) {
    return { name: baseName + ' • Lab', hex: '#1F2328' };
  }
  if (/^(GLAW|POLI|MATH|GENG|ECON|SEAS|PEDU|DEDU)/.test(c)) {
    return { name: baseName + ' • Đại cương', hex: '#6C6D74' };
  }
  return { name: baseName + ' • Lý thuyết', hex: '#4A4E52' };
}

function getAllMinimalTkbCalendars_(baseName) {
  var all = CalendarApp.getAllCalendars();
  var res = [];
  for (var i = 0; i < all.length; i++) {
    var name = all[i].getName();
    if (name === baseName || name.indexOf(baseName + ' •') === 0) {
      res.push(all[i]);
    }
  }
  return res;
}

/**
 * Quy tắc màu Minimal Workspace cho "LMS & Deadlines OU":
 * - CHỈ bài kiểm tra / Quiz / Thi -> Đỏ (CalendarApp.EventColor.RED)
 * - Tất cả bài tập / sự kiện còn lại -> '' (thừa hưởng màu #262E36 xám thép tối giản của lịch)
 */
function pickLmsEventColor_(title) {
  var norm = normalizeCalendarKey_(title);
  if (/\b(quiz|kiem tra|thi|midterm|final|test|trac nghiem)\b/.test(norm)) {
    return CalendarApp.EventColor.RED;
  }
  return '';
}

/**
 * CHẠY HÀM NÀY nếu kỳ này bạn đã có sẵn lịch màu xám tự tạo và muốn xóa sạch tạm lịch "TKB OU"
 * (chỉ xóa tối đa 30 sự kiện/lượt kèm nghỉ 350ms để không dính rate limit Google Calendar).
 */
function clearTkbCalendar() {
  var cfg = loadConfig_();
  var cals = getAllMinimalTkbCalendars_(cfg.tkbCalendarName);
  if (cals.length === 0) {
    Logger.log('Không tìm thấy lịch ' + cfg.tkbCalendarName);
    return;
  }
  var maxDel = 30;
  var deleted = 0;
  var remaining = 0;
  for (var c = 0; c < cals.length; c++) {
    var events = cals[c].getEvents(
      new Date(Date.now() - 180 * 86400000),
      new Date(Date.now() + 365 * 86400000)
    );
    for (var i = 0; i < events.length; i++) {
      if (deleted >= maxDel) {
        remaining++;
        continue;
      }
      events[i].deleteEvent();
      deleted++;
      Utilities.sleep(350);
    }
  }
  Logger.log(
    'Đã xóa ' + deleted + ' buổi trong ' + cfg.tkbCalendarName +
      (remaining > 0 ? '. Còn ' + remaining + ' buổi, đợi 1 phút rồi chạy lại để xóa nốt.' : '. Đã sạch hoàn toàn!')
  );
}

/**
 * CHẠY HÀM NÀY để ĐỒNG BỘ LẠI toàn bộ TKB từ Supabase lên 4 lịch Google Calendar Minimal Workspace
 * (TKB OU • Lab / Lý thuyết / Đại cương / Online).
 * An toàn với giới hạn Google Calendar: đẩy 25 buổi/lượt, các buổi còn lại tự động đẩy hết mỗi 10 phút
 * (hoặc đợi 1 phút rồi bấm Chạy `runScheduledSync` để đẩy ngay lập tức).
 */
function resyncTkbToGoogleCalendar() {
  PropertiesService.getScriptProperties().setProperty('ENABLE_TKB_GCAL_SYNC', 'true');
  var cfg = loadConfig_();
  var nowIso = new Date().toISOString();

  // 1. Đặt lại toàn bộ buổi học chưa xóa về trạng thái pending trên Supabase
  supabaseRequest_(
    cfg,
    'PATCH',
    '/rest/v1/class_sessions?user_id=eq.' +
      encodeURIComponent(cfg.supabaseUserId) +
      '&deleted_at=is.null',
    {
      gcal_sync_status: 'pending',
      google_event_id: null,
      updated_at: nowIso,
    }
  );

  // 2. Đồng bộ ngay lượt đầu tiên (tối đa 25 buổi, có nghỉ 350ms giữa mỗi buổi)
  var res = syncPendingTkbToGcal_(cfg);

  // 3. Kiểm tra còn bao nhiêu buổi đang chờ đẩy tiếp
  var stillPending = supabaseRequest_(
    cfg,
    'GET',
    '/rest/v1/class_sessions?select=id&user_id=eq.' +
      encodeURIComponent(cfg.supabaseUserId) +
      '&deleted_at=is.null&gcal_sync_status=eq.pending'
  );
  var remainCount = stillPending ? stillPending.length : 0;

  var accountEmail = '';
  try {
    accountEmail = Session.getActiveUser().getEmail() || '';
  } catch (e) {
    accountEmail = '';
  }
  var calList = res.calendars && res.calendars.length > 0 ? res.calendars.join(', ') : 'TKB OU • ...';

  Logger.log(
    'Đã bật lại đồng bộ TKB' +
      (accountEmail ? ' trên tài khoản ' + accountEmail : '') +
      ' & đẩy lượt đầu ' +
      res.synced +
      ' buổi vào [' +
      calList +
      ']!' +
      (remainCount > 0
        ? ' Còn ' +
          remainCount +
          ' buổi đang chờ: Hệ thống sẽ tự đẩy nốt sau mỗi 10 phút (hoặc đợi 1 phút rồi chọn chạy hàm `runScheduledSync` để đẩy ngay).'
        : ' Đã đồng bộ đủ 100% buổi học!')
  );
}

/**
 * CHẠY HÀM NÀY để áp dụng bảng màu Minimal Workspace (#1F2328 / #262E36 / #4A4E52 / #6C6D74 / #9DA3A7)
 * cho toàn bộ lịch hiện có — CHỈ giữ màu Đỏ cho bài kiểm tra / Quiz / Thi!
 * Giới hạn 25 thao tác/lượt kèm nghỉ 400ms để không dính giới hạn tốc độ Google Calendar.
 */
function recolorExistingCalendarEvents() {
  var cfg = loadConfig_();
  var windowStart = new Date(Date.now() - 180 * 86400000);
  var windowEnd = new Date(Date.now() + 365 * 86400000);
  var maxWritesPerRun = 25;
  var writes = 0;
  var remaining = 0;
  var tkbCount = 0;
  var lmsCount = 0;

  try {
    // 1. Áp dụng tông xám chì Minimal Workspace (#4A4E52) cho lịch TKB OU & gỡ màu sặc sỡ cũ của từng buổi
    var tkbCals = getAllMinimalTkbCalendars_(cfg.tkbCalendarName);
    for (var c = 0; c < tkbCals.length; c++) {
      var cal = tkbCals[c];
      var cname = cal.getName();
      var desiredCalHex =
        cname.indexOf('Lab') !== -1
          ? '#1F2328'
          : cname.indexOf('Đại cương') !== -1
            ? '#6C6D74'
            : cname.indexOf('Online') !== -1
              ? '#9DA3A7'
              : '#4A4E52';
      if (cal.getColor().toLowerCase() !== desiredCalHex.toLowerCase()) {
        cal.setColor(desiredCalHex);
        Utilities.sleep(400);
      }

      var tkbEvents = cal.getEvents(windowStart, windowEnd);
      for (var i = 0; i < tkbEvents.length; i++) {
        var ev = tkbEvents[i];
        var cur = ev.getColor() || '';
        if (cur === '') continue; // Đã dùng đúng màu Hex Minimal Workspace của lịch
        if (writes >= maxWritesPerRun) {
          remaining++;
          continue;
        }
        ev.setColor('');
        writes++;
        tkbCount++;
        Utilities.sleep(400);
      }
    }

    // 2. LMS & Deadlines OU: nền #262E36, CHỈ bài kiểm tra / Quiz / Thi giữ màu Đỏ (RED)
    var lmsCals = CalendarApp.getCalendarsByName(cfg.lmsCalendarName);
    if (lmsCals && lmsCals.length > 0) {
      if (lmsCals[0].getColor().toLowerCase() !== '#262e36') {
        lmsCals[0].setColor('#262E36');
        Utilities.sleep(400);
      }
      var lmsEvents = lmsCals[0].getEvents(windowStart, windowEnd);
      for (var j = 0; j < lmsEvents.length; j++) {
        var lev = lmsEvents[j];
        var lTarget = pickLmsEventColor_(lev.getTitle());
        var lCur = lev.getColor() || '';
        if (lCur === lTarget) continue;
        if (writes >= maxWritesPerRun) {
          remaining++;
          continue;
        }
        lev.setColor(lTarget);
        writes++;
        lmsCount++;
        Utilities.sleep(400);
      }
    }
  } catch (err) {
    Logger.log(
      'Tạm dừng do giới hạn tốc độ Google Calendar (đã cập nhật ' +
        tkbCount +
        ' TKB + ' +
        lmsCount +
        ' LMS). Đợi 2–3 phút rồi chạy lại để xong nốt. Chi tiết: ' +
        err.message
    );
    return;
  }

  Logger.log(
    'Đã chuyển sang Minimal Workspace: ' +
      tkbCount +
      ' buổi TKB OU và ' +
      lmsCount +
      ' sự kiện LMS OU!' +
      (remaining > 0
        ? ' Còn ' + remaining + ' sự kiện, đợi 1 phút rồi bấm Chạy lại để hoàn tất.'
        : ' Đã hoàn tất 100%!')
  );
}

// ============================================================================
// 4. Báo cáo mỗi tối (Việc đã làm hôm nay nếu có + Lịch học & Hạn nộp ngày mai)
//    Cơ chế Precision Pre-Wait (5 phút 15 giây) + Nạp hàng loạt 1 lượt + Bắn song song fetchAll
//    -> phủ 100% chu kỳ trigger 5 phút (kể cả jitter Google +-45s), nổ chuẩn giây HH:mm:00!
// ============================================================================

var EVENING_PREWAIT_WINDOW_MS_ = 315000; // 5 phút 15 giây (phủ trọn jitter của trigger 5 phút)
var EVENING_MAX_CUMULATIVE_SLEEP_MS_ = 320000; // Trần an toàn dưới giới hạn 6 phút/lượt của Apps Script

/**
 * Đánh giá thời điểm gửi Báo cáo tối theo giờ GMT+7:
 * - 'send_now' : Đã tới hoặc vừa qua giờ hẹn (trong cửa sổ 90 phút) -> gửi ngay lập tức.
 * - 'prewait'  : Sắp tới giờ hẹn trong vòng <= 5p15s -> nạp trước dữ liệu rồi chờ đúng HH:mm:00 mới bắn!
 * - 'skip'     : Chưa tới cửa sổ gửi.
 */
function evaluateEveningTimingGas_(nowMs, todayYmd, targetTime) {
  var tParts = String(targetTime || '21:00').trim().split(':');
  var hhNum = tParts.length >= 1 ? Number(tParts[0]) : 21;
  var mmNum = tParts.length >= 2 ? Number(tParts[1]) : 0;
  if (isNaN(hhNum) || hhNum < 0 || hhNum > 23) hhNum = 21;
  if (isNaN(mmNum) || mmNum < 0 || mmNum > 59) mmNum = 0;
  var hhStr = (hhNum < 10 ? '0' : '') + hhNum;
  var mmStr = (mmNum < 10 ? '0' : '') + mmNum;
  var targetEpochMs = new Date(todayYmd + 'T' + hhStr + ':' + mmStr + ':00+07:00').getTime();
  var diffMs = targetEpochMs - nowMs;

  if (diffMs <= 0 && diffMs >= -90 * 60000) {
    return { mode: 'send_now', waitMs: 0, targetEpochMs: targetEpochMs, targetHm: hhStr + ':' + mmStr };
  }
  if (diffMs > 0 && diffMs <= EVENING_PREWAIT_WINDOW_MS_) {
    return { mode: 'prewait', waitMs: diffMs, targetEpochMs: targetEpochMs, targetHm: hhStr + ':' + mmStr };
  }
  return { mode: 'skip', waitMs: 0, targetEpochMs: targetEpochMs, targetHm: hhStr + ':' + mmStr };
}

/**
 * Nạp hàng loạt dữ liệu báo cáo tối cho toàn bộ userIds chỉ trong ~4–5 request (thay vì 5*N request tuần tự),
 * giúp cắt thời gian chuẩn bị từ 60–120 giây xuống ~1.5 giây để Push nổ đúng phút :00!
 */
function bulkLoadEveningData_(cfg, userIds, todayYmd, tomorrowYmd) {
  if (!userIds || userIds.length === 0) return null;

  var settingsByUser = {};
  var doneTodayByUser = {};
  var tomorrowClassesByUser = {};
  var tomorrowDeadlinesByUser = {};
  var hasAnySessionByUser = {};

  var todayStartIso = new Date(todayYmd + 'T00:00:00+07:00').toISOString();
  var todayEndIso = new Date(todayYmd + 'T23:59:59+07:00').toISOString();
  var tomorrowStartIso = new Date(tomorrowYmd + 'T00:00:00+07:00').toISOString();
  var tomorrowEndIso = new Date(tomorrowYmd + 'T23:59:59+07:00').toISOString();

  var chunkSize = 80;
  for (var start = 0; start < userIds.length; start += chunkSize) {
    var chunk = userIds.slice(start, start + chunkSize);
    var inList = '(' + chunk.join(',') + ')';
    var encodedIn = encodeURIComponent(inList);

    try {
      var sRows = supabaseRequest_(
        cfg,
        'GET',
        '/rest/v1/user_settings?select=user_id,evening_report_enabled,evening_report_time,evening_report_email,campus_preset&user_id=in.' +
          encodedIn
      );
      if (Array.isArray(sRows)) {
        for (var i = 0; i < sRows.length; i++) {
          if (sRows[i] && sRows[i].user_id) settingsByUser[sRows[i].user_id] = sRows[i];
        }
      }
    } catch (e) {
      // Fallback êm nếu chưa thêm cột evening_report_*
    }

    try {
      var dRows = supabaseRequest_(
        cfg,
        'GET',
        '/rest/v1/tasks?select=user_id,title,course_code,updated_at&user_id=in.' +
          encodedIn +
          '&status=eq.done&deleted_at=is.null&updated_at=gte.' +
          encodeURIComponent(todayStartIso) +
          '&updated_at=lte.' +
          encodeURIComponent(todayEndIso) +
          '&order=updated_at.desc'
      );
      if (Array.isArray(dRows)) {
        for (var j = 0; j < dRows.length; j++) {
          var dr = dRows[j];
          if (!dr || !dr.user_id) continue;
          if (!doneTodayByUser[dr.user_id]) doneTodayByUser[dr.user_id] = [];
          doneTodayByUser[dr.user_id].push(dr);
        }
      }
    } catch (e) {}

    try {
      var cRows = supabaseRequest_(
        cfg,
        'GET',
        '/rest/v1/class_sessions?select=user_id,course_code,course_name,start_at,end_at,room,is_online,lecturer,start_period&user_id=in.' +
          encodedIn +
          '&deleted_at=is.null&date=eq.' +
          encodeURIComponent(tomorrowYmd) +
          '&order=start_period.asc'
      );
      if (Array.isArray(cRows)) {
        for (var k = 0; k < cRows.length; k++) {
          var cr = cRows[k];
          if (!cr || !cr.user_id) continue;
          if (!tomorrowClassesByUser[cr.user_id]) tomorrowClassesByUser[cr.user_id] = [];
          tomorrowClassesByUser[cr.user_id].push(cr);
          hasAnySessionByUser[cr.user_id] = true;
        }
      }
    } catch (e) {}

    try {
      var dlRows = supabaseRequest_(
        cfg,
        'GET',
        '/rest/v1/tasks?select=user_id,title,course_code,due_at,source,external_id&user_id=in.' +
          encodedIn +
          '&status=neq.done&deleted_at=is.null&due_at=gte.' +
          encodeURIComponent(tomorrowStartIso) +
          '&due_at=lte.' +
          encodeURIComponent(tomorrowEndIso) +
          '&order=due_at.asc'
      );
      if (Array.isArray(dlRows)) {
        for (var m = 0; m < dlRows.length; m++) {
          var dlr = dlRows[m];
          if (!dlr || !dlr.user_id) continue;
          if (!tomorrowDeadlinesByUser[dlr.user_id]) tomorrowDeadlinesByUser[dlr.user_id] = [];
          tomorrowDeadlinesByUser[dlr.user_id].push(dlr);
        }
      }
    } catch (e) {}

    // Chỉ kiểm tra xem đã từng nhập TKB hay chưa cho các user ngày mai không có tiết
    var missingSchedUsers = [];
    for (var cIdx = 0; cIdx < chunk.length; cIdx++) {
      if (!hasAnySessionByUser[chunk[cIdx]]) missingSchedUsers.push(chunk[cIdx]);
    }
    if (missingSchedUsers.length > 0) {
      try {
        var anyRows = supabaseRequest_(
          cfg,
          'GET',
          '/rest/v1/class_sessions?select=user_id&user_id=in.' +
            encodeURIComponent('(' + missingSchedUsers.join(',') + ')') +
            '&deleted_at=is.null&limit=2000'
        );
        if (Array.isArray(anyRows)) {
          for (var a = 0; a < anyRows.length; a++) {
            if (anyRows[a] && anyRows[a].user_id) hasAnySessionByUser[anyRows[a].user_id] = true;
          }
        }
      } catch (e) {}
    }
  }

  return {
    settingsByUser: settingsByUser,
    doneTodayByUser: doneTodayByUser,
    tomorrowClassesByUser: tomorrowClassesByUser,
    tomorrowDeadlinesByUser: tomorrowDeadlinesByUser,
    hasAnySessionByUser: hasAnySessionByUser,
  };
}

/**
 * Bắn đồng loạt nhóm Push đến cùng một mốc giờ (VD cùng 21:00:00) qua UrlFetchApp.fetchAll
 * thay vì gọi tuần tự từng tài khoản (tránh tài khoản sau bị trễ 30–60 giây).
 */
function dispatchEveningGroupParallel_(cfg, items, props) {
  var ready = [];
  for (var i = 0; i < items.length; i++) {
    var item = items[i];
    if (!item.forceSend && props.getProperty(item.dedupPropKey) === item.todayYmd) {
      continue;
    }
    ready.push(item);
  }
  if (ready.length === 0) return { sentCount: 0, lastSummary: '' };

  var canFetchAll =
    ready.length > 1 &&
    cfg.pushApiUrl &&
    cfg.pushWebhookSecret &&
    typeof UrlFetchApp !== 'undefined' &&
    typeof UrlFetchApp.fetchAll === 'function';

  var sentCount = 0;
  var lastSummary = '';

  if (canFetchAll) {
    var pushItems = [];
    for (var r = 0; r < ready.length; r++) {
      var it = ready[r];
      var msg = it.payload;
      var targetUserId = msg.targetUserId || cfg.supabaseUserId;
      var isOwner = targetUserId === cfg.supabaseUserId;
      // Email (nếu bật cho chủ tài khoản) gửi nhanh trước/cùng lượt
      if (isOwner && cfg.alertEmail && !msg.skipEmail) {
        try {
          MailApp.sendEmail({
            to: cfg.alertEmail,
            subject: msg.title,
            body: msg.body + (msg.url ? '\n\nMở nhanh: ' + msg.url : ''),
            htmlBody: msg.htmlBody || '<p>' + msg.body + '</p>',
            name: 'OUMate',
          });
        } catch (mailErr) {
          Logger.log('MailApp error: ' + mailErr.message);
        }
      }
      if (!msg.skipPush && targetUserId) {
        pushItems.push(it);
      } else {
        if (!it.forceSend) props.setProperty(it.dedupPropKey, it.todayYmd);
        sentCount++;
        lastSummary = it.summary || lastSummary;
      }
    }

    var batchSize = 25;
    for (var b = 0; b < pushItems.length; b += batchSize) {
      var slice = pushItems.slice(b, b + batchSize);
      var reqs = [];
      for (var s = 0; s < slice.length; s++) {
        var m = slice[s].payload;
        reqs.push({
          url: cfg.pushApiUrl,
          method: 'post',
          contentType: 'application/json',
          headers: { Authorization: 'Bearer ' + cfg.pushWebhookSecret },
          payload: JSON.stringify({
            userId: m.targetUserId || cfg.supabaseUserId,
            title: m.title,
            body: m.body,
            url: m.url || cfg.appUrl,
            tag: m.tag,
            requireInteraction: Boolean(m.requireInteraction),
          }),
          muteHttpExceptions: true,
        });
      }
      try {
        UrlFetchApp.fetchAll(reqs);
      } catch (batchErr) {
        Logger.log('Evening parallel push batch error: ' + batchErr.message);
      }
      for (var d = 0; d < slice.length; d++) {
        if (!slice[d].forceSend) props.setProperty(slice[d].dedupPropKey, slice[d].todayYmd);
        sentCount++;
        lastSummary = slice[d].summary || lastSummary;
      }
    }
    return { sentCount: sentCount, lastSummary: lastSummary };
  }

  for (var k = 0; k < ready.length; k++) {
    var one = ready[k];
    try {
      notifyAllChannels_(cfg, one.payload);
      if (!one.forceSend) {
        props.setProperty(one.dedupPropKey, one.todayYmd);
      }
      sentCount++;
      lastSummary = one.summary || lastSummary;
    } catch (err) {
      Logger.log('Evening dispatch error: ' + err.message);
    }
  }
  return { sentCount: sentCount, lastSummary: lastSummary };
}

function checkEveningBriefing_(cfg, forceSend, opts) {
  var options = opts || {};
  var props = PropertiesService.getScriptProperties();
  var userIds = forceSend ? [cfg.supabaseUserId] : getPushTargetUserIds_(cfg);
  var weatherCache = {};
  var sendNowQueue = [];
  var prewaitQueue = [];
  var sentCount = 0;
  var lastSummary = '';
  var totalSleptMs = 0;

  // Nạp hàng loạt dữ liệu trước khi lặp (giảm từ 5*N request tuần tự xuống ~5 request tổng)
  var nowBulk = new Date();
  var todayYmdBulk = Utilities.formatDate(nowBulk, TIMEZONE, 'yyyy-MM-dd');
  var tomorrowYmdBulk = Utilities.formatDate(new Date(nowBulk.getTime() + 86400000), TIMEZONE, 'yyyy-MM-dd');
  var bulkData = !forceSend && userIds.length > 1
    ? bulkLoadEveningData_(cfg, userIds, todayYmdBulk, tomorrowYmdBulk)
    : null;

  // Bước 1: Chuẩn bị payload cho mọi user sắp/đã đến giờ
  for (var u = 0; u < userIds.length; u++) {
    try {
      var prep = prepareEveningBriefingForUser_(
        cfg,
        userIds[u],
        Boolean(forceSend),
        weatherCache,
        options,
        bulkData
      );
      if (!prep || prep.mode === 'skip') continue;
      if (prep.mode === 'prewait') {
        prewaitQueue.push(prep);
      } else {
        sendNowQueue.push(prep);
      }
    } catch (err) {
      Logger.log('Evening briefing user ' + userIds[u] + ' error: ' + err.message);
    }
  }

  // Bước 2: Gửi ngay song song những tài khoản đã tới giờ (0ms chờ)
  if (sendNowQueue.length > 0) {
    var nowRes = dispatchEveningGroupParallel_(cfg, sendNowQueue, props);
    sentCount += nowRes.sentCount;
    if (nowRes.lastSummary) lastSummary = nowRes.lastSummary;
  }

  // Bước 3: Gom theo đúng mốc giây HH:mm:00, chờ 1 lần (trừ 1500ms bù mạng Vercel -> APNs/FCM) rồi bắn song song cả nhóm!
  if (prewaitQueue.length > 0) {
    prewaitQueue.sort(function (a, b) {
      return a.targetEpochMs - b.targetEpochMs;
    });

    var p = 0;
    while (p < prewaitQueue.length) {
      var bucketEpoch = prewaitQueue[p].targetEpochMs;
      var bucket = [prewaitQueue[p]];
      p++;
      while (p < prewaitQueue.length && prewaitQueue[p].targetEpochMs === bucketEpoch) {
        bucket.push(prewaitQueue[p]);
        p++;
      }

      var remainingMs = bucketEpoch - Date.now() - 1500;
      if (remainingMs > 0) {
        if (totalSleptMs + remainingMs > EVENING_MAX_CUMULATIVE_SLEEP_MS_) {
          continue;
        }
        Utilities.sleep(remainingMs);
        totalSleptMs += remainingMs;
      }
      var bucketRes = dispatchEveningGroupParallel_(cfg, bucket, props);
      sentCount += bucketRes.sentCount;
      if (bucketRes.lastSummary) lastSummary = bucketRes.lastSummary;
    }
  }

  return {
    sent: sentCount > 0,
    sleptMs: totalSleptMs,
    summary:
      sentCount > 1
        ? 'Đã gửi báo cáo tối cho ' + sentCount + ' tài khoản.'
        : lastSummary || 'Chưa tới giờ gửi báo cáo tối.',
  };
}

function prepareEveningBriefingForUser_(cfg, targetUserId, forceSend, weatherCache, opts, bulkData) {
  var options = opts || {};
  var props = PropertiesService.getScriptProperties();
  var now = new Date();
  var todayYmd = Utilities.formatDate(now, TIMEZONE, 'yyyy-MM-dd');
  var isOwner = targetUserId === cfg.supabaseUserId;

  // Đọc cấu hình báo cáo tối từ Supabase user_settings (mặc định: Bật, 21:00, chỉ Push trên App)
  var enabled = true;
  var targetTime = isOwner ? (props.getProperty('EVENING_REPORT_TIME') || '21:00').trim() : '21:00';
  var sendEmail = isOwner
    ? (props.getProperty('EVENING_REPORT_EMAIL') || 'false').trim().toLowerCase() === 'true'
    : false;

  var defaultCampusPreset = 'nha_be';
  var userSettingsRow = null;
  if (bulkData && bulkData.settingsByUser) {
    userSettingsRow = bulkData.settingsByUser[targetUserId] || null;
  } else {
    try {
      var sRows = supabaseRequest_(
        cfg,
        'GET',
        '/rest/v1/user_settings?select=evening_report_enabled,evening_report_time,evening_report_email,campus_preset&user_id=eq.' +
          encodeURIComponent(targetUserId) +
          '&limit=1'
      );
      if (sRows && sRows.length > 0) userSettingsRow = sRows[0];
    } catch (err) {
      // Fallback êm nếu chưa thêm cột evening_report_* trên Supabase
    }
  }

  if (userSettingsRow) {
    if (typeof userSettingsRow.evening_report_enabled === 'boolean') {
      enabled = userSettingsRow.evening_report_enabled;
    }
    if (userSettingsRow.evening_report_time) {
      targetTime = String(userSettingsRow.evening_report_time).trim();
    }
    if (isOwner && typeof userSettingsRow.evening_report_email === 'boolean') {
      sendEmail = userSettingsRow.evening_report_email;
    }
    if (userSettingsRow.campus_preset) {
      defaultCampusPreset = String(userSettingsRow.campus_preset).trim();
    }
  }

  var dedupPropKey = isOwner
    ? 'LAST_EVENING_REPORT_DATE'
    : 'LAST_EVENING_REPORT_' + targetUserId.slice(0, 12);

  var timing = { mode: 'send_now', waitMs: 0, targetEpochMs: now.getTime(), targetHm: targetTime };
  if (!forceSend) {
    if (!enabled) return { mode: 'skip', summary: 'Báo cáo tối đang tắt.' };
    var lastSentDate = props.getProperty(dedupPropKey) || '';
    if (lastSentDate === todayYmd) {
      return { mode: 'skip', summary: 'Hôm nay đã gửi báo cáo tối rồi.' };
    }
    timing = evaluateEveningTimingGas_(now.getTime(), todayYmd, targetTime);
    if (timing.mode === 'skip') {
      return { mode: 'skip', summary: 'Chưa đến giờ gửi báo cáo tối (' + timing.targetHm + ').' };
    }
  }

  // Tính mốc hôm nay & ngày mai theo GMT+7
  var tomorrow = new Date(now.getTime() + 86400000);
  var tomorrowYmd = Utilities.formatDate(tomorrow, TIMEZONE, 'yyyy-MM-dd');
  var tomorrowShort = Utilities.formatDate(tomorrow, TIMEZONE, 'dd/MM');
  var weekdayMap = {
    '1': 'Thứ 2',
    '2': 'Thứ 3',
    '3': 'Thứ 4',
    '4': 'Thứ 5',
    '5': 'Thứ 6',
    '6': 'Thứ 7',
    '7': 'Chủ Nhật',
  };
  var tomorrowWeekday = weekdayMap[Utilities.formatDate(tomorrow, TIMEZONE, 'u')] || 'Ngày mai';

  var todayStartIso = new Date(todayYmd + 'T00:00:00+07:00').toISOString();
  var todayEndIso = new Date(todayYmd + 'T23:59:59+07:00').toISOString();
  var tomorrowStartIso = new Date(tomorrowYmd + 'T00:00:00+07:00').toISOString();
  var tomorrowEndIso = new Date(tomorrowYmd + 'T23:59:59+07:00').toISOString();

  // 1. Lấy các việc đã hoàn thành hôm nay (dùng dữ liệu đã nạp hàng loạt nếu có)
  var doneToday = bulkData && bulkData.doneTodayByUser
    ? bulkData.doneTodayByUser[targetUserId] || []
    : supabaseRequest_(
        cfg,
        'GET',
        '/rest/v1/tasks?select=title,course_code,updated_at&user_id=eq.' +
          encodeURIComponent(targetUserId) +
          '&status=eq.done&deleted_at=is.null&updated_at=gte.' +
          encodeURIComponent(todayStartIso) +
          '&updated_at=lte.' +
          encodeURIComponent(todayEndIso) +
          '&order=updated_at.desc'
      );

  // 2. Lấy lịch học ngày mai
  var tomorrowClasses = bulkData && bulkData.tomorrowClassesByUser
    ? bulkData.tomorrowClassesByUser[targetUserId] || []
    : supabaseRequest_(
        cfg,
        'GET',
        '/rest/v1/class_sessions?select=course_code,course_name,start_at,end_at,room,is_online,lecturer,start_period&user_id=eq.' +
          encodeURIComponent(targetUserId) +
          '&deleted_at=is.null&date=eq.' +
          encodeURIComponent(tomorrowYmd) +
          '&order=start_period.asc'
      );

  // Kiểm tra người dùng đã từng nạp TKB hay chưa (tránh báo nhầm "Trống lịch học" cho người mới!)
  var hasImportedSchedule = tomorrowClasses.length > 0;
  if (!hasImportedSchedule) {
    if (bulkData && bulkData.hasAnySessionByUser) {
      hasImportedSchedule = Boolean(bulkData.hasAnySessionByUser[targetUserId]);
    } else {
      var anySessions = supabaseRequest_(
        cfg,
        'GET',
        '/rest/v1/class_sessions?select=id&user_id=eq.' +
          encodeURIComponent(targetUserId) +
          '&deleted_at=is.null&limit=1'
      );
      hasImportedSchedule = Array.isArray(anySessions) && anySessions.length > 0;
    }
  }

  // 3. Lấy deadline / lịch thi chưa xong vào ngày mai (kèm source, external_id để nhận diện chuẩn Lịch thi)
  var tomorrowDeadlines = bulkData && bulkData.tomorrowDeadlinesByUser
    ? bulkData.tomorrowDeadlinesByUser[targetUserId] || []
    : supabaseRequest_(
        cfg,
        'GET',
        '/rest/v1/tasks?select=title,course_code,due_at,source,external_id&user_id=eq.' +
          encodeURIComponent(targetUserId) +
          '&status=neq.done&deleted_at=is.null&due_at=gte.' +
          encodeURIComponent(tomorrowStartIso) +
          '&due_at=lte.' +
          encodeURIComponent(tomorrowEndIso) +
          '&order=due_at.asc'
      );

  var tomorrowFinalExams = [];
  var tomorrowMajorEvents = [];
  var tomorrowOtherDeadlines = [];
  for (var td = 0; td < tomorrowDeadlines.length; td++) {
    var dTask = tomorrowDeadlines[td];
    var dMeta = classifyReminderMetaGas_(dTask, '');
    if (dMeta.kind === 'final_exam') {
      tomorrowFinalExams.push({ task: dTask, meta: dMeta });
    } else if (dMeta.kind === 'midterm' || dMeta.kind === 'presentation') {
      tomorrowMajorEvents.push({ task: dTask, meta: dMeta });
    } else {
      tomorrowOtherDeadlines.push(dTask);
    }
  }

  // Nếu người dùng mới chưa nạp TKB, không có việc xong hôm nay và cũng không có lịch nhắc/thi ngày mai
  // -> bỏ qua Push tự động lúc 21:00 để không gửi thông báo "Trống lịch học" gây hiểu lầm!
  if (!forceSend && !hasImportedSchedule && doneToday.length === 0 && tomorrowDeadlines.length === 0) {
    return {
      mode: 'skip',
      summary: 'Bỏ qua báo cáo tối (người dùng chưa nạp TKB & chưa có lịch nhắc ngày mai).',
    };
  }

  var hasImportantTomorrow = tomorrowFinalExams.length > 0 || tomorrowMajorEvents.length > 0;
  var todayIsoDow = Utilities.formatDate(now, TIMEZONE, 'u'); // '5'=Fri, '6'=Sat, '7'=Sun
  // KHÔNG bao giờ chúc "chill cuối tuần" hay báo "Trống lịch học" nếu chưa nhập TKB hoặc ngày mai có Lịch thi!
  var isFridayNightFree = hasImportedSchedule && todayIsoDow === '5' && tomorrowClasses.length === 0 && !hasImportantTomorrow;
  var isSaturdayNightFree = hasImportedSchedule && todayIsoDow === '6' && tomorrowClasses.length === 0 && !hasImportantTomorrow;
  var isSundayNight = hasImportedSchedule && todayIsoDow === '7' && !hasImportantTomorrow;

  var title = '';
  if (tomorrowFinalExams.length === 1) {
    var exCode = String(tomorrowFinalExams[0].task.course_code || '').trim();
    title = exCode ? '🎓 Mai thi • ' + exCode : '🎓 Ngày mai có lịch thi!';
  } else if (tomorrowFinalExams.length > 1) {
    title = '🎓 Mai có ' + tomorrowFinalExams.length + ' môn thi!';
  } else if (tomorrowMajorEvents.length > 0) {
    var firstMajor = tomorrowMajorEvents[0];
    var majCode = String(firstMajor.task.course_code || '').trim();
    if (firstMajor.meta.kind === 'presentation') {
      title = '🎤 Mai có thuyết trình!';
    } else {
      title = majCode ? '📝 Mai k.tra • ' + majCode : '📝 Mai có bài kiểm tra';
    }
  } else if (isFridayNightFree) {
    title = '🎉 Chúc cuối tuần vui!';
  } else if (isSaturdayNightFree) {
    title = '✨ Chúc Chủ Nhật chill!';
  } else if (tomorrowClasses.length > 0) {
    title = '🌙 ' + tomorrowWeekday + ': ' + tomorrowClasses.length + ' buổi học';
  } else if (!hasImportedSchedule) {
    if (tomorrowOtherDeadlines.length > 0) {
      title = '🌙 ' + tomorrowWeekday + ': ' + tomorrowOtherDeadlines.length + ' hạn nộp';
    } else if (doneToday.length > 0) {
      title = '🌙 Tổng kết hôm nay (' + doneToday.length + ' việc xong)';
    } else {
      title = '📋 Chưa nhập thời khóa biểu';
    }
  } else {
    title = '🌙 ' + tomorrowWeekday + ': Trống lịch học';
  }

  var lines = [];
  // Nếu ngày mai có Thi cuối kỳ -> đặt LÊN ĐẦU TIÊN để nổi bật tuyệt đối!
  if (tomorrowFinalExams.length > 0) {
    var exParts = [];
    for (var eIdx = 0; eIdx < tomorrowFinalExams.length; eIdx++) {
      var exItem = tomorrowFinalExams[eIdx];
      var exHm = Utilities.formatDate(new Date(exItem.task.due_at), TIMEZONE, 'HH:mm');
      var exName = exItem.meta.cleanTitle.replace(/^thi\s+/i, '').trim() || exItem.meta.cleanTitle;
      exParts.push(exHm + ' ' + exName);
    }
    lines.push('🎓 Lịch thi ngày mai (' + tomorrowShort + '): ' + exParts.join(' • '));
  }

  if (tomorrowMajorEvents.length > 0) {
    var majParts = [];
    for (var mIdx = 0; mIdx < tomorrowMajorEvents.length; mIdx++) {
      var mItem = tomorrowMajorEvents[mIdx];
      var mHm = Utilities.formatDate(new Date(mItem.task.due_at), TIMEZONE, 'HH:mm');
      majParts.push(mHm + ' ' + mItem.meta.cleanTitle);
    }
    lines.push('📌 Sự kiện quan trọng (' + tomorrowShort + '): ' + majParts.join(' • '));
  }

  if (doneToday.length > 0) {
    var doneNames = [];
    for (var i = 0; i < Math.min(2, doneToday.length); i++) {
      doneNames.push(doneToday[i].title);
    }
    var moreDone = doneToday.length > 2 ? ' (+' + (doneToday.length - 2) + ')' : '';
    lines.push('✅ Hôm nay đã xong ' + doneToday.length + ' việc: ' + doneNames.join(', ') + moreDone);
  }

  if (tomorrowClasses.length > 0) {
    var clsParts = [];
    for (var j = 0; j < tomorrowClasses.length; j++) {
      var c = tomorrowClasses[j];
      var stHm = Utilities.formatDate(new Date(c.start_at), TIMEZONE, 'HH:mm');
      var loc = c.is_online ? 'Online' : c.room || 'Tại trường';
      clsParts.push(stHm + ' ' + c.course_name + ' (' + loc + ')');
    }
    lines.push('📅 Lịch học (' + tomorrowShort + '): ' + clsParts.join(' • '));
  } else if (!hasImportantTomorrow) {
    if (hasImportedSchedule) {
      lines.push('📅 Lịch ngày mai (' + tomorrowShort + '): Không có tiết học.');
    } else {
      lines.push(
        '📅 Bạn chưa nhập thời khóa biểu nên OUMate chưa có lịch học ' +
          tomorrowWeekday +
          ' (' +
          tomorrowShort +
          '). Vào Import TKB để nạp lịch nhé!'
      );
    }
  }

  if (tomorrowOtherDeadlines.length > 0) {
    var firstDue = tomorrowOtherDeadlines[0];
    var dueHm = Utilities.formatDate(new Date(firstDue.due_at), TIMEZONE, 'HH:mm');
    lines.push(
      '⏰ Hạn nộp ngày mai (' + tomorrowOtherDeadlines.length + '): ' + firstDue.title + ' (' + dueHm + ')'
    );
  }

  // 4. Chỉ gửi dự báo thời tiết ngày mai (mưa / áo khoác) khi ngày mai có buổi học tại phòng hoặc lịch thi
  var hasTomorrowInPerson = false;
  for (var tcIdx = 0; tcIdx < tomorrowClasses.length; tcIdx++) {
    if (!tomorrowClasses[tcIdx].is_online) {
      hasTomorrowInPerson = true;
      break;
    }
  }
  var hasTomorrowCampusTrip = hasTomorrowInPerson || tomorrowFinalExams.length > 0;
  var tomorrowWeatherLine = '';
  if (hasTomorrowCampusTrip) {
    try {
      var tomGeo = resolveCampusGeoForSessions_(tomorrowClasses, defaultCampusPreset);
      var cacheKey = tomGeo.lat + ',' + tomGeo.lon;
      var tomMeteo = weatherCache[cacheKey];
      if (!tomMeteo) {
        tomMeteo = fetchCampusWeatherOpenMeteo_(tomGeo.lat, tomGeo.lon);
        if (tomMeteo) weatherCache[cacheKey] = tomMeteo;
      }
      if (tomMeteo) {
        tomorrowWeatherLine = buildTomorrowWeatherSummaryGas_(tomMeteo, tomGeo.shortName, tomorrowYmd);
      }
    } catch (wErr) {
      Logger.log('Evening weather fetch skipped: ' + wErr.message);
    }
  }

  if (tomorrowWeatherLine) {
    lines.push('🌦️ Thời tiết ngày mai: ' + tomorrowWeatherLine);
  }

  if (tomorrowFinalExams.length > 0) {
    lines.push('💪 Tối nay ôn nhẹ lại ý trọng tâm, chuẩn bị thẻ SV và ngủ sớm giữ sức. Chúc bạn mai thi thật tốt nhé!');
  } else if (tomorrowMajorEvents.length > 0) {
    lines.push('💪 Chuẩn bị sẵn sàng rồi ngủ sớm giữ sức nhé. Chúc bạn ngày mai thật tự tin!');
  } else if (isFridayNightFree) {
    lines.push('✨ Cuối tuần rồi, nghỉ ngơi, thư giãn và nạp lại năng lượng thật thoải mái nhé!');
  } else if (isSaturdayNightFree) {
    lines.push('✨ Chúc bạn ngày Chủ Nhật thật bình yên và vui vẻ nhé!');
  } else if (isSundayNight) {
    lines.push('✨ Ngủ sớm nhé, chúc bạn tuần mới học tập thật hiệu quả!');
  }

  var shouldEmail = isOwner && (Boolean(options.forceEmail) || sendEmail);
  var bodyText = lines.join('\n');
  var htmlBody = shouldEmail
    ? buildEveningReportEmailHtml_(
        tomorrowWeekday,
        tomorrowShort,
        doneToday,
        tomorrowClasses,
        tomorrowDeadlines,
        cfg.appUrl,
        tomorrowWeatherLine,
        hasImportedSchedule
      )
    : '';

  return {
    mode: forceSend ? 'send_now' : timing.mode,
    targetEpochMs: timing.targetEpochMs,
    dedupPropKey: dedupPropKey,
    todayYmd: todayYmd,
    forceSend: Boolean(forceSend),
    payload: {
      targetUserId: targetUserId,
      title: title,
      body: bodyText,
      htmlBody: htmlBody,
      url: cfg.appUrl,
      tag: 'evening-report-' + todayYmd,
      skipEmail: !shouldEmail,
      skipPush: Boolean(options.skipPush),
    },
    summary:
      'Đã gửi báo cáo tối (' +
      doneToday.length +
      ' việc xong hôm nay, ' +
      tomorrowClasses.length +
      ' buổi học ngày mai' +
      (tomorrowDeadlines.length > 0 ? ', ' + tomorrowDeadlines.length + ' lịch nhắc ngày mai' : '') +
      ').',
  };
}

function buildEveningReportEmailHtml_(
  weekday,
  shortDate,
  doneToday,
  tomorrowClasses,
  tomorrowDeadlines,
  appUrl,
  tomorrowWeatherLine,
  hasImportedSchedule
) {
  var scheduleImported = hasImportedSchedule !== false;
  var html =
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#f8fafc;border-radius:16px;border:1px solid #e2e8f0;">' +
    '<div style="font-size:12px;font-weight:700;color:#0284c7;text-transform:uppercase;">OUMate • Báo cáo mỗi tối</div>' +
    '<h2 style="margin:8px 0 12px;color:#0f172a;font-size:18px;">Tổng kết hôm nay &amp; Lịch ' + escapeHtml_(weekday) + ' (' + escapeHtml_(shortDate) + ')</h2>';

  if (doneToday.length > 0) {
    html += '<div style="padding:12px 14px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;margin-bottom:12px;">';
    html += '<div style="font-size:13px;font-weight:700;color:#065f46;margin-bottom:6px;">✅ Việc đã hoàn thành hôm nay (' + doneToday.length + ')</div><ul style="margin:0;padding-left:18px;font-size:13px;color:#064e3b;">';
    for (var i = 0; i < doneToday.length; i++) {
      var rawCode = String(doneToday[i].course_code || '').trim();
      var ctxLabel =
        rawCode.toUpperCase() === 'PERSONAL'
          ? 'Cá nhân'
          : rawCode.toUpperCase().indexOf('PERSONAL:') === 0
            ? 'Cá nhân • ' + rawCode.slice(9).trim()
            : rawCode;
      html += '<li>' + escapeHtml_(doneToday[i].title) + (ctxLabel ? ' (' + escapeHtml_(ctxLabel) + ')' : '') + '</li>';
    }
    html += '</ul></div>';
  }

  html += '<div style="padding:12px 14px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:12px;">';
  html += '<div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:6px;">📅 Lịch học ' + escapeHtml_(weekday) + ' (' + escapeHtml_(shortDate) + ')</div>';
  if (tomorrowClasses.length === 0) {
    html += scheduleImported
      ? '<p style="margin:0;font-size:13px;color:#64748b;">Ngày mai trống lịch học, nghỉ ngơi hoặc ôn bài nhé!</p>'
      : '<p style="margin:0;font-size:13px;color:#64748b;">Bạn chưa nhập thời khóa biểu học kỳ này. Vào OUMate → Import TKB để nhận báo lịch học tự động mỗi tối nhé!</p>';
  } else {
    html += '<ul style="margin:0;padding-left:18px;font-size:13px;color:#1e293b;">';
    for (var j = 0; j < tomorrowClasses.length; j++) {
      var c = tomorrowClasses[j];
      var sHm = Utilities.formatDate(new Date(c.start_at), TIMEZONE, 'HH:mm');
      var eHm = Utilities.formatDate(new Date(c.end_at), TIMEZONE, 'HH:mm');
      html +=
        '<li style="margin-bottom:4px;"><strong>' + sHm + '–' + eHm + '</strong>: ' +
        escapeHtml_(c.course_name) + ' • ' +
        escapeHtml_(c.is_online ? 'Online (' + (c.room || 'LMS') + ')' : c.room || 'Tại phòng') +
        '</li>';
    }
    html += '</ul>';
  }
  html += '</div>';

  if (tomorrowDeadlines.length > 0) {
    html += '<div style="padding:12px 14px;background:#fffbeb;border:1px solid #fde68a;border-radius:12px;margin-bottom:12px;">';
    html += '<div style="font-size:13px;font-weight:700;color:#92400e;margin-bottom:6px;">⏰ Deadline cần lưu ý ngày mai (' + tomorrowDeadlines.length + ')</div><ul style="margin:0;padding-left:18px;font-size:13px;color:#78350f;">';
    for (var k = 0; k < tomorrowDeadlines.length; k++) {
      var dHm = Utilities.formatDate(new Date(tomorrowDeadlines[k].due_at), TIMEZONE, 'HH:mm');
      html += '<li><strong>' + dHm + '</strong> • ' + escapeHtml_(tomorrowDeadlines[k].title) + '</li>';
    }
    html += '</ul></div>';
  }

  if (tomorrowWeatherLine) {
    html +=
      '<div style="padding:12px 14px;background:#f0f9ff;border:1px solid #bae6fd;border-radius:12px;margin-bottom:12px;">' +
      '<div style="font-size:13px;font-weight:700;color:#0369a1;margin-bottom:4px;">🌦️ Thời tiết ngày mai</div>' +
      '<p style="margin:0;font-size:13px;color:#0c4a6e;">' + escapeHtml_(tomorrowWeatherLine) + '</p></div>';
  }

  if (appUrl) {
    html += '<a href="' + escapeHtml_(appUrl) + '" style="display:inline-block;padding:10px 16px;background:#0284c7;color:#ffffff;text-decoration:none;border-radius:10px;font-size:13px;font-weight:600;">Mở OUMate</a>';
  }
  html += '</div>';
  return html;
}

// ============================================================================
// 5. Cảnh báo thời tiết & giờ đi học (~60 phút trước tiết tại phòng — Open-Meteo 0đ)
// ============================================================================

function resolveCampusGeoForSessions_(sessions, defaultPreset) {
  var presets = {
    nha_be: { shortName: 'CS Nhà Bè', lat: 10.6752, lon: 106.7049 },
    ly_thuong_kiet: { shortName: '283 Lý Thường Kiệt', lat: 10.772, lon: 106.6581 },
    vtt: { shortName: '97 Võ Văn Tần', lat: 10.7764, lon: 106.6901 },
    hh: { shortName: '35–37 Hồ Hảo Hớn', lat: 10.7615, lon: 106.6914 },
    ml: { shortName: '02 Mai Thị Lựu', lat: 10.7905, lon: 106.6975 },
    lbt: { shortName: 'CS Long Bình Tân', lat: 10.9036, lon: 106.8427 },
  };
  if (sessions && sessions.length > 0) {
    for (var i = 0; i < sessions.length; i++) {
      var s = sessions[i];
      if (s.is_online) continue;
      var rm = String(s.room || '').toUpperCase().trim();
      if (rm.indexOf('NB') === 0) return presets.nha_be;
      if (rm.indexOf('VTT') === 0) return presets.vtt;
      if (rm.indexOf('HH') === 0) return presets.hh;
      if (rm.indexOf('ML') === 0) return presets.ml;
      if (rm.indexOf('LBT') === 0 || rm.indexOf('DN') === 0) return presets.lbt;
      if (rm.indexOf('LTK') === 0) return presets.ly_thuong_kiet;
    }
  }
  if (defaultPreset === 'ly_thuong_kiet') return presets.ly_thuong_kiet;
  return presets.nha_be;
}

function fetchCampusWeatherOpenMeteo_(lat, lon) {
  var url =
    'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
    '&current=temperature_2m,apparent_temperature,weather_code,precipitation,wind_speed_10m' +
    '&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,uv_index,wind_speed_10m' +
    '&timezone=Asia%2FHo_Chi_Minh&forecast_days=2';
  var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (res.getResponseCode() < 200 || res.getResponseCode() >= 300) return null;
  return JSON.parse(res.getContentText());
}

function buildTomorrowWeatherSummaryGas_(meteo, campusShortName, tomorrowYmd) {
  if (!meteo || !meteo.hourly || !meteo.hourly.time) return '';
  var times = meteo.hourly.time;
  var temps = meteo.hourly.temperature_2m || [];
  var rainProbs = meteo.hourly.precipitation_probability || [];
  var precips = meteo.hourly.precipitation || [];
  var uvs = meteo.hourly.uv_index || [];

  var minT = 99;
  var maxT = -99;
  var peakRainProb = 0;
  var peakRainHour = -1;
  var peakPrecip = 0;
  var maxUv = 0;
  var found = 0;

  for (var i = 0; i < times.length; i++) {
    var tStr = String(times[i] || '');
    if (tStr.indexOf(tomorrowYmd + 'T') !== 0) continue;
    var hr = Number(tStr.slice(11, 13));
    if (hr < 6 || hr > 20) continue;
    found++;
    var t = Number(temps[i] || 30);
    var rp = Number(rainProbs[i] || 0);
    var pr = Number(precips[i] || 0);
    var uv = Number(uvs[i] || 0);
    if (t < minT) minT = t;
    if (t > maxT) maxT = t;
    if (uv > maxUv) maxUv = uv;
    if (rp > peakRainProb || (rp === peakRainProb && pr > peakPrecip)) {
      peakRainProb = rp;
      peakPrecip = pr;
      peakRainHour = hr;
    }
  }
  if (found === 0) return '';

  var tip = 'Thời tiết dễ chịu.';
  if (peakPrecip >= 0.8 || (peakRainProb >= 65 && peakPrecip >= 0.2)) {
    var hh = (peakRainHour < 10 ? '0' : '') + peakRainHour + ':00';
    tip = 'Có khả năng mưa ' + Math.round(peakRainProb) + '% lúc ' + hh + ', nhớ để sẵn áo mưa!';
  } else if (maxUv >= 9 || maxT >= 36) {
    tip = 'Nắng khá gắt, nhớ mang áo khoác chống nắng & nước uống.';
  } else if (minT <= 23) {
    tip = 'Sáng sớm hơi mát, nên mang thêm áo khoác nhẹ.';
  }
  return campusShortName + ' (' + Math.round(minT) + '–' + Math.round(maxT) + '°C): ' + tip;
}

function checkPreClassWeatherAlerts_(cfg, forceSend) {
  var userIds = forceSend ? [cfg.supabaseUserId] : getPushTargetUserIds_(cfg);
  var weatherCache = {};
  var totalSent = 0;
  var summaries = [];

  for (var u = 0; u < userIds.length; u++) {
    try {
      var res = checkPreClassWeatherAlertsForUser_(cfg, userIds[u], Boolean(forceSend), weatherCache);
      if (res && res.sent > 0) {
        totalSent += res.sent;
        if (res.summary) summaries.push(res.summary);
      }
    } catch (err) {
      Logger.log('Weather alert user ' + userIds[u] + ' error: ' + err.message);
    }
  }

  return { sent: totalSent, summary: summaries.join(' | ') };
}

// ============================================================================
// 5B. Theo dõi & cảnh báo Link LMS OU (.ics) sắp hết hạn (< 60 ngày / lệch kỳ / lỗi token)
// ============================================================================

function hashShortKey_(str) {
  var s = String(str || '');
  var h = 0;
  for (var i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return String(Math.abs(h));
}

function notifyDeadLmsLinkOnce_(cfg, targetUserId, lmsUrl, statusCode) {
  try {
    var props = PropertiesService.getScriptProperties();
    var dedupKey = 'LMS_DEAD_' + String(targetUserId || '').slice(0, 10) + '_' + hashShortKey_(lmsUrl);
    var lastSentMs = Number(props.getProperty(dedupKey) || '0');
    // Tối đa nhắc 1 lần mỗi 3 ngày cho cùng 1 link bị lỗi để không spam
    if (Date.now() - lastSentMs < 3 * 86400000) return;

    notifyAllChannels_(cfg, {
      targetUserId: targetUserId,
      skipEmail: true,
      title: '⚠️ Link LMS đã hết hạn!',
      body:
        'Hệ thống không đọc được lịch từ LMS OU nữa (HTTP ' +
        statusCode +
        '). Vui lòng vào LMS copy lại URL lịch mới và dán vào Cài đặt → Cloud Sync & LMS OU nhé!',
      url: cfg.appUrl ? cfg.appUrl + '/?tab=settings' : '',
      tag: 'lms-link-dead',
      requireInteraction: true,
    });
    props.setProperty(dedupKey, String(Date.now()));
  } catch (err) {
    Logger.log('notifyDeadLmsLinkOnce_ error: ' + err.message);
  }
}

function evaluateLmsLinkExpiryGas_(lmsUrl, updatedAtIso, semesterKey, now) {
  var url = String(lmsUrl || '').trim();
  if (!url) return null;

  var presetMatch = url.match(/[?&]preset_time=([^&#]+)/i);
  var preset = presetMatch ? String(presetMatch[1]).toLowerCase() : 'recentupcoming';
  var maxDays =
    preset === 'weeknow'
      ? 7
      : preset === 'monthnow'
        ? 30
        : preset === 'custom'
          ? 365
          : 60;
  var warnDays =
    preset === 'weeknow'
      ? 2
      : preset === 'monthnow'
        ? 5
        : preset === 'custom'
          ? 14
          : 7;

  // Kiểm tra lệch học kỳ (VD link /261/ trong khi TKB đang kỳ 20262 -> 262)
  var urlSemMatch = url.match(/lms\.ou\.edu\.vn\/(20\d{3}|\d{3})\//i);
  var urlSemShort = urlSemMatch
    ? (urlSemMatch[1].length === 5 ? urlSemMatch[1].slice(2) : urlSemMatch[1])
    : '';
  var activeDigits = String(semesterKey || '').replace(/\D/g, '');
  var activeSemShort =
    activeDigits.length === 5 && activeDigits.indexOf('20') === 0
      ? activeDigits.slice(2)
      : activeDigits.length === 3
        ? activeDigits
        : '';

  if (urlSemShort && activeSemShort && urlSemShort !== activeSemShort) {
    return {
      stage: 'mismatch_' + urlSemShort + '_' + activeSemShort,
      title: '⚠️ Đổi link LMS kỳ mới!',
      body:
        'Link LMS hiện đang ở kỳ /' +
        urlSemShort +
        '/ trong khi TKB của bạn là kỳ ' +
        activeSemShort +
        '. Vào LMS kỳ mới lấy URL lịch rồi dán lại trong Cài đặt nhé!',
    };
  }

  var updatedMs = updatedAtIso ? Date.parse(updatedAtIso) : NaN;
  if (isNaN(updatedMs)) {
    if (preset === 'weeknow') {
      return {
        stage: 'short_weeknow',
        title: '🔗 Link LMS chỉ 7 ngày',
        body:
          'Link LMS bạn dán đang chọn "Tuần này" nên sẽ nhanh hết hạn. Hãy vào LMS xuất lại theo "Sắp tới và gần đây (60 ngày)" rồi dán vào Cài đặt nhé!',
      };
    }
    return null;
  }

  var daysUsed = Math.max(0, Math.floor((now.getTime() - updatedMs) / 86400000));
  var daysLeft = maxDays - daysUsed;

  if (daysLeft <= 0) {
    return {
      stage: 'expired',
      title: '⚠️ Link LMS đã hết hạn!',
      body:
        'Link lịch LMS OU đã dùng ' +
        daysUsed +
        ' ngày (quá mốc ' +
        maxDays +
        ' ngày). Vui lòng vào LMS lấy lại URL lịch mới và dán trong Cài đặt → Cloud Sync & LMS OU kẻo lỡ deadline nhé!',
    };
  }
  if (daysLeft <= 2) {
    return {
      stage: 'warn_2d',
      title: '🔗 Link LMS sắp hết hạn',
      body:
        'Link lịch LMS OU chỉ còn ' +
        daysLeft +
        ' ngày nữa là chạm mốc ' +
        maxDays +
        ' ngày. Vào LMS copy cập nhật lại link mới trong Cài đặt ngay để không bị gián đoạn nhắc bài nhé!',
    };
  }
  if (daysLeft <= warnDays) {
    return {
      stage: 'warn_7d',
      title: '🔗 Link LMS sắp hết hạn',
      body:
        'Link lịch LMS OU đã dùng ' +
        daysUsed +
        '/' +
        maxDays +
        ' ngày (còn ' +
        daysLeft +
        ' ngày). Nhớ vào LMS lấy lại URL lịch mới rồi cập nhật trong Cài đặt nhé!',
    };
  }
  if (preset === 'weeknow') {
    return {
      stage: 'short_weeknow',
      title: '🔗 Link LMS chỉ 7 ngày',
      body:
        'Link LMS bạn dán đang chọn "Tuần này" (còn ' +
        daysLeft +
        ' ngày). Hãy xuất lại theo "Sắp tới và gần đây (60 ngày)" rồi dán vào Cài đặt để đỡ phải đổi thường xuyên nhé!',
    };
  }
  return null;
}

function checkLmsLinkExpiryPush_(cfg) {
  var props = PropertiesService.getScriptProperties();
  var now = new Date();
  var userIds = getPushTargetUserIds_(cfg);
  var sent = 0;

  for (var u = 0; u < userIds.length; u++) {
    var targetUserId = userIds[u];
    try {
      var rows = supabaseRequest_(
        cfg,
        'GET',
        '/rest/v1/user_settings?select=lms_ics_url,semester_key,course_links,updated_at&user_id=eq.' +
          encodeURIComponent(targetUserId) +
          '&limit=1'
      );
      if (!rows || rows.length === 0) continue;
      var row = rows[0];
      var lmsUrl = String(row.lms_ics_url || '').trim();
      if (!lmsUrl) continue;

      var extras =
        row.course_links &&
        typeof row.course_links === 'object' &&
        row.course_links.__oumate_extras_v1__
          ? row.course_links.__oumate_extras_v1__
          : null;
      var updatedAtIso =
        extras && typeof extras.lmsUrlUpdatedAt === 'string' && extras.lmsUrlUpdatedAt
          ? extras.lmsUrlUpdatedAt
          : String(row.updated_at || '');

      var alert = evaluateLmsLinkExpiryGas_(lmsUrl, updatedAtIso, row.semester_key || '', now);
      if (!alert) continue;

      var stampDay = updatedAtIso ? updatedAtIso.slice(0, 10) : 'na';
      var dedupKey =
        'LMS_EXP_' +
        String(targetUserId).slice(0, 10) +
        '_' +
        alert.stage +
        '_' +
        hashShortKey_(lmsUrl + '|' + stampDay);
      if (props.getProperty(dedupKey)) continue;

      notifyAllChannels_(cfg, {
        targetUserId: targetUserId,
        skipEmail: true,
        title: alert.title,
        body: alert.body,
        url: cfg.appUrl ? cfg.appUrl + '/?tab=settings' : '',
        tag: 'lms-expiry-' + alert.stage,
        requireInteraction: alert.stage === 'expired' || alert.stage.indexOf('mismatch') === 0,
      });
      props.setProperty(dedupKey, now.toISOString());
      sent++;
    } catch (err) {
      Logger.log('checkLmsLinkExpiryPush_ user ' + targetUserId + ' error: ' + err.message);
    }
  }

  return {
    sent: sent,
    summary: sent > 0 ? 'Đã nhắc cập nhật link LMS cho ' + sent + ' tài khoản.' : '',
  };
}

// ============================================================================
// Seasonal Holiday Push Greetings (8 dịp lễ lớn tại VN, chuẩn Âm lịch GMT+7)
// ============================================================================

var VN_TET_DATES_GAS_ = {
  2025: '2025-01-29',
  2026: '2026-02-17',
  2027: '2027-02-06',
  2028: '2028-01-26',
  2029: '2029-02-13',
  2030: '2030-02-02',
  2031: '2031-01-23',
  2032: '2032-02-11',
  2033: '2033-01-31',
  2034: '2034-02-19',
  2035: '2035-02-08',
};

var VN_MID_AUTUMN_DATES_GAS_ = {
  2025: '2025-10-06',
  2026: '2026-09-25',
  2027: '2027-09-15',
  2028: '2028-10-03',
  2029: '2029-09-22',
  2030: '2030-09-12',
  2031: '2031-10-01',
  2032: '2032-09-19',
  2033: '2033-09-08',
  2034: '2034-09-27',
  2035: '2035-09-16',
};

/**
 * Xác định lời chúc Push đúng ngày lễ (tiêu đề <= 24 ký tự để không bị cụt trên iPhone).
 * Lễ ban ngày gửi từ 08:00+; Đêm Noel (24/12) & Rằm Trung Thu gửi từ 18:00+.
 */
function getHolidayPushForDateGas_(ymd, nowHour) {
  var parts = String(ymd || '').split('-');
  if (parts.length !== 3) return null;
  var year = Number(parts[0]);
  var month = Number(parts[1]);
  var day = Number(parts[2]);

  if (VN_TET_DATES_GAS_[year] === ymd && nowHour >= 8) {
    return {
      id: 'tet',
      year: year,
      title: '🌼 Chúc Mừng Tết ' + year,
      body: 'Chúc mừng năm mới! OUMate chúc bạn cùng gia đình năm mới an khang, lì xì rủng rỉnh, sang kỳ mới học nhẹ nhàng mà bảng điểm vẫn toàn A nhé!',
    };
  }

  if (VN_MID_AUTUMN_DATES_GAS_[year] === ymd && nowHour >= 18) {
    return {
      id: 'mid_autumn',
      year: year,
      title: '🏮 Trung Thu ấm áp nhé!',
      body: 'Đêm Rằm tháng 8 thật vui nhé! Nhớ thưởng thức bánh ngon, dạo phố xả hơi cùng bạn bè sau những ngày chạy deadline căng thẳng nha!',
    };
  }

  if (month === 1 && day === 1 && nowHour >= 8) {
    return {
      id: 'new_year',
      year: year,
      title: '🎆 Năm mới ' + year + '!',
      body: 'Chúc mừng năm mới ' + year + '! Chúc bạn một năm thật rực rỡ tại OU: GPA tăng vù vù, ĐRL tròn đầy và mọi dự định đều thành công nhé!',
    };
  }

  if (month === 3 && day === 8 && nowHour >= 8) {
    return {
      id: 'womens_day_0308',
      year: year,
      title: '🌸 Chúc mừng ngày 8/3!',
      body: 'Chúc một nửa thế giới tại OU một ngày Quốc tế Phụ nữ thật rạng rỡ, tự tin, nhiều niềm vui và luôn đạt kết quả học tập thật xuất sắc nhé!',
    };
  }

  if (month === 4 && day === 30 && nowHour >= 8) {
    return {
      id: 'reunification',
      year: year,
      title: '🇻🇳 Nghỉ lễ 30/4 - 1/5!',
      body: 'Chúc bạn kỳ nghỉ lễ 30/4 – 1/5 thật vui vẻ! Tranh thủ nạp lại năng lượng, đi chơi thoải mái hoặc ngủ bù cho thật đã nhé!',
    };
  }

  if (month === 9 && day === 2 && nowHour >= 8) {
    return {
      id: 'national_day',
      year: year,
      title: '⭐ Quốc khánh 2/9 vui!',
      body: 'Chúc mừng lễ Quốc khánh 2/9! Chúc bạn có kỳ nghỉ lễ thật trọn vẹn và khởi đầu năm học mới tại OU thật nhiều năng lượng nhé!',
    };
  }

  if (month === 10 && day === 20 && nowHour >= 8) {
    return {
      id: 'womens_day_1020',
      year: year,
      title: '🌸 Chúc mừng 20/10 nhé!',
      body: 'Chúc các bạn nữ OU ngày Phụ nữ Việt Nam 20/10 luôn xinh tươi, hạnh phúc, học tốt và gặp thật nhiều điều may mắn nhé!',
    };
  }

  if (month === 11 && day === 20 && nowHour >= 8) {
    return {
      id: 'teachers_day',
      year: year,
      title: '💐 Tri ân 20/11!',
      body: 'Chúc mừng Ngày Nhà giáo Việt Nam 20/11! Kính chúc quý Thầy Cô OU luôn mạnh khỏe và chúc bạn có một ngày tri ân thật ý nghĩa nhé!',
    };
  }

  if (month === 12 && day === 24 && nowHour >= 18) {
    return {
      id: 'christmas',
      year: year,
      title: '🎄 Giáng Sinh an lành!',
      body: 'Merry Christmas! Chúc bạn một đêm Noel thật ấm áp bên người thương & bạn bè, giữ gìn sức khỏe và vượt qua mùa thi cuối kỳ thật nhẹ nhàng nhé!',
    };
  }

  return null;
}

function checkSeasonalHolidayPush_(cfg, forceTest) {
  var props = PropertiesService.getScriptProperties();
  var now = new Date();
  var todayYmd = Utilities.formatDate(now, TIMEZONE, 'yyyy-MM-dd');
  var nowHour = Number(Utilities.formatDate(now, TIMEZONE, 'H'));
  var holiday = getHolidayPushForDateGas_(todayYmd, forceTest ? 18 : nowHour);

  if (forceTest && !holiday) {
    var nextYear = Number(todayYmd.slice(0, 4)) + (todayYmd.slice(5, 7) === '12' ? 1 : 0);
    holiday = {
      id: 'new_year_preview',
      year: nextYear,
      title: '🎆 Năm mới ' + nextYear + '!',
      body: 'Thử nghiệm lời chúc mùa lễ từ OUMate! Đúng dịp Tết, Trung Thu, Giáng Sinh, 8/3, 30/4, 2/9, 20/10, 20/11 & Năm mới, hệ thống sẽ tự gửi lời chúc lên App cho mọi người dùng.',
    };
  }

  if (!holiday) {
    return { sent: 0, summary: '' };
  }

  var userIds = forceTest ? [cfg.supabaseUserId] : getPushTargetUserIds_(cfg);
  var sent = 0;

  for (var u = 0; u < userIds.length; u++) {
    var targetUserId = userIds[u];
    var dedupKey =
      'HOLIDAY_PUSH_' +
      String(targetUserId).slice(0, 10) +
      '_' +
      holiday.year +
      '_' +
      holiday.id;
    if (!forceTest && props.getProperty(dedupKey)) continue;

    try {
      notifyAllChannels_(cfg, {
        targetUserId: targetUserId,
        skipEmail: true,
        title: holiday.title,
        body: holiday.body,
        url: cfg.appUrl || '',
        tag: 'holiday-' + holiday.year + '-' + holiday.id,
      });
      if (!forceTest) {
        props.setProperty(dedupKey, now.toISOString());
      }
      sent++;
    } catch (err) {
      Logger.log('checkSeasonalHolidayPush_ user ' + targetUserId + ' error: ' + err.message);
    }
  }

  return {
    sent: sent,
    summary:
      sent > 0
        ? 'Đã gửi lời chúc "' + holiday.title + '" cho ' + sent + ' tài khoản.'
        : '',
  };
}

function checkPreClassWeatherAlertsForUser_(cfg, targetUserId, forceSend, weatherCache) {
  var props = PropertiesService.getScriptProperties();
  var now = new Date();
  var todayYmd = Utilities.formatDate(now, TIMEZONE, 'yyyy-MM-dd');

  var defaultPreset = 'nha_be';
  try {
    var sRows = supabaseRequest_(
      cfg,
      'GET',
      '/rest/v1/user_settings?select=campus_preset&user_id=eq.' +
        encodeURIComponent(targetUserId) +
        '&limit=1'
    );
    if (sRows && sRows.length > 0 && sRows[0].campus_preset) {
      defaultPreset = String(sRows[0].campus_preset).trim();
    }
  } catch (e) {}

  var todaySessions = supabaseRequest_(
    cfg,
    'GET',
    '/rest/v1/class_sessions?select=id,course_code,course_name,start_at,end_at,room,is_online&user_id=eq.' +
      encodeURIComponent(targetUserId) +
      '&deleted_at=is.null&is_online=eq.false&date=eq.' +
      encodeURIComponent(todayYmd) +
      '&order=start_at.asc'
  );

  // Chế độ test thủ công: gửi luôn thời tiết cơ sở hiện tại
  if (forceSend) {
    var testGeo = resolveCampusGeoForSessions_(todaySessions, defaultPreset);
    var testMeteo = fetchCampusWeatherOpenMeteo_(testGeo.lat, testGeo.lon);
    if (!testMeteo || !testMeteo.current) {
      return { sent: 0, summary: 'Không lấy được dữ liệu Open-Meteo.' };
    }
    var curTemp = Math.round(Number(testMeteo.current.temperature_2m || 30));
    notifyAllChannels_(cfg, {
      targetUserId: targetUserId,
      title: '🌦️ Thời tiết ' + testGeo.shortName + ' (' + curTemp + '°C)',
      body: 'Kiểm tra cảnh báo thời tiết trước giờ đi học thành công! App sẽ tự nhắc mang áo mưa / áo khoác chống nắng trước 60 phút mỗi buổi học tại phòng.',
      url: cfg.appUrl,
      tag: 'weather-test-' + todayYmd,
      skipEmail: true,
    });
    return { sent: 1, summary: 'Đã gửi thử cảnh báo thời tiết tại ' + testGeo.shortName + ' (' + curTemp + '°C).' };
  }

  if (!todaySessions || todaySessions.length === 0) {
    return { sent: 0, summary: '' };
  }

  // Tìm buổi học tại phòng sắp bắt đầu trong vòng 35..75 phút tới
  var targetSession = null;
  for (var i = 0; i < todaySessions.length; i++) {
    var s = todaySessions[i];
    var minsUntil = (new Date(s.start_at).getTime() - now.getTime()) / 60000;
    if (minsUntil >= 35 && minsUntil <= 75) {
      targetSession = s;
      break;
    }
  }
  if (!targetSession) return { sent: 0, summary: '' };

  var dedupKey = 'WEATHER_ALERT_SENT_' + todayYmd;
  var sentIdsRaw = props.getProperty(dedupKey) || '';
  if (sentIdsRaw.indexOf(targetSession.id) !== -1) {
    return { sent: 0, summary: '' };
  }

  var geo = resolveCampusGeoForSessions_([targetSession], defaultPreset);
  var cacheKey = geo.lat + ',' + geo.lon;
  var meteo = weatherCache[cacheKey];
  if (!meteo) {
    meteo = fetchCampusWeatherOpenMeteo_(geo.lat, geo.lon);
    if (meteo) weatherCache[cacheKey] = meteo;
  }
  if (!meteo || !meteo.hourly || !meteo.hourly.time) {
    return { sent: 0, summary: '' };
  }

  var startHour = Number(Utilities.formatDate(new Date(targetSession.start_at), TIMEZONE, 'H'));
  var endHour = Number(Utilities.formatDate(new Date(targetSession.end_at), TIMEZONE, 'H'));
  var times = meteo.hourly.time;
  var temps = meteo.hourly.temperature_2m || [];
  var appTemps = meteo.hourly.apparent_temperature || [];
  var rainProbs = meteo.hourly.precipitation_probability || [];
  var precips = meteo.hourly.precipitation || [];
  var uvs = meteo.hourly.uv_index || [];

  var maxRainProb = 0;
  var maxRainHour = startHour;
  var maxPrecip = 0;
  var maxAppTemp = 0;
  var maxUv = 0;
  var minTemp = 99;

  for (var j = 0; j < times.length; j++) {
    var tStr = String(times[j] || '');
    if (tStr.indexOf(todayYmd + 'T') !== 0) continue;
    var hr = Number(tStr.slice(11, 13));
    var inWindow =
      (hr >= Math.max(0, startHour - 1) && hr <= startHour) ||
      (hr >= endHour && hr <= Math.min(23, endHour + 1));
    if (!inWindow) continue;

    var rp = Number(rainProbs[j] || 0);
    var pr = Number(precips[j] || 0);
    var at = Number(appTemps[j] || temps[j] || 30);
    var uv = Number(uvs[j] || 0);
    var tp = Number(temps[j] || 30);

    if (rp > maxRainProb || (rp === maxRainProb && pr > maxPrecip)) {
      maxRainProb = rp;
      maxPrecip = pr;
      maxRainHour = hr;
    }
    if (at > maxAppTemp) maxAppTemp = at;
    if (uv > maxUv) maxUv = uv;
    if (tp < minTemp) minTemp = tp;
  }

  var tips = [];
  if (maxPrecip >= 0.8 || (maxRainProb >= 65 && maxPrecip >= 0.2)) {
    var rHr = (maxRainHour < 10 ? '0' : '') + maxRainHour + ':00';
    tips.push('☔ Mưa ' + Math.round(maxRainProb) + '% lúc ' + rHr + ', nhớ mang áo mưa!');
  }
  if (maxUv >= 9 || maxAppTemp >= 37) {
    tips.push('☀️ Nắng gắt (' + Math.round(maxAppTemp) + '°C, UV ' + Math.round(maxUv) + '), mang áo khoác chống nắng & nước!');
  }
  if (minTemp <= 23) {
    tips.push('🧥 Trời mát (~' + Math.round(minTemp) + '°C), nên mang áo khoác nhẹ!');
  }

  // Chỉ bắn Push nếu thật sự có cảnh báo mưa / nắng gắt / lạnh để tránh làm phiền
  if (tips.length === 0) return { sent: 0, summary: '' };

  var startHm = Utilities.formatDate(new Date(targetSession.start_at), TIMEZONE, 'HH:mm');
  notifyAllChannels_(cfg, {
    targetUserId: targetUserId,
    title: '🌦️ ' + startHm + ' • ' + geo.shortName,
    body:
      targetSession.course_name +
      ' (' + (targetSession.room || 'Tại phòng') + ')\n' +
      tips.join('\n') +
      '\nMở app để bấm xem kẹt xe Google Maps trước khi đi nhé!',
    url: cfg.appUrl,
    tag: 'weather-preclass-' + targetSession.id,
    skipEmail: true,
  });

  props.setProperty(dedupKey, sentIdsRaw ? sentIdsRaw + ',' + targetSession.id : targetSession.id);
  return {
    sent: 1,
    summary: 'Đã nhắc thời tiết trước giờ học ' + targetSession.course_name + ' (' + geo.shortName + ').',
  };
}

/**
 * Xả hàng đợi gộp 10 phút thông báo thành viên đăng ký mới trên Vercel /api/usage
 * (giúp thông báo gom đúng hạn kể cả khi ít người mở app và xả đúng 07:00 sau khung giờ nghỉ đêm).
 */
function flushPendingSignupBatch_(cfg) {
  if (!cfg.pushWebhookSecret) return;
  var usageUrl = '';
  if (cfg.pushApiUrl && cfg.pushApiUrl.indexOf('/api/push-send') !== -1) {
    usageUrl = cfg.pushApiUrl.replace(/\/api\/push-send\/?$/i, '/api/usage');
  } else if (cfg.appUrl) {
    usageUrl = cfg.appUrl.replace(/\/+$/, '') + '/api/usage';
  }
  if (!usageUrl) return;
  UrlFetchApp.fetch(usageUrl, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      event: 'flush_signups',
      secret: cfg.pushWebhookSecret,
    }),
    muteHttpExceptions: true,
  });
}

// ============================================================================
// Notification Dispatch: Gmail cá nhân + Web Push (Mac & iPhone qua Vercel API)
// ============================================================================

function notifyAllChannels_(cfg, msg) {
  var targetUserId = msg.targetUserId || cfg.supabaseUserId;
  var isOwner = targetUserId === cfg.supabaseUserId;

  // 1. Gửi Email tới Gmail cá nhân (chỉ áp dụng cho chủ tài khoản Apps Script để tránh tốn quota Mail)
  if (isOwner && cfg.alertEmail && !msg.skipEmail) {
    try {
      MailApp.sendEmail({
        to: cfg.alertEmail,
        subject: msg.title,
        body: msg.body + (msg.url ? '\n\nMở nhanh: ' + msg.url : ''),
        htmlBody: msg.htmlBody || '<p>' + msg.body + '</p>',
        name: 'OUMate',
      });
    } catch (err) {
      Logger.log('MailApp error: ' + err.message);
    }
  }

  // 2. Gửi Push Notification tới mọi thiết bị đã bật Push của đúng targetUserId qua Vercel /api/push-send
  if (!msg.skipPush && cfg.pushApiUrl && cfg.pushWebhookSecret && targetUserId) {
    try {
      UrlFetchApp.fetch(cfg.pushApiUrl, {
        method: 'post',
        contentType: 'application/json',
        headers: {
          Authorization: 'Bearer ' + cfg.pushWebhookSecret,
        },
        payload: JSON.stringify({
          userId: targetUserId,
          title: msg.title,
          body: msg.body,
          url: msg.url || cfg.appUrl,
          tag: msg.tag,
          requireInteraction: Boolean(msg.requireInteraction),
        }),
        muteHttpExceptions: true,
      });
    } catch (err) {
      Logger.log('Push webhook error: ' + err.message);
    }
  }
}

function buildAlertEmailHtml_(heading, title, courseCode, dueDate, _progress, notes, actionUrl, appUrl) {
  var safeNotes = notes ? '<p style="color:#475569;font-size:13px;white-space:pre-line;">' + escapeHtml_(notes) + '</p>' : '';
  return (
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#f8fafc;border-radius:16px;border:1px solid #e2e8f0;">' +
    '<div style="font-size:12px;font-weight:700;color:#0284c7;text-transform:uppercase;letter-spacing:0.05em;">OUMate • ' + escapeHtml_(heading) + '</div>' +
    '<h2 style="margin:8px 0 6px;color:#0f172a;font-size:18px;">' + escapeHtml_(title) + '</h2>' +
    (courseCode ? '<div style="display:inline-block;padding:2px 8px;background:#e0f2fe;color:#0369a1;border-radius:6px;font-size:12px;font-weight:600;margin-bottom:10px;">' + escapeHtml_(courseCode) + '</div>' : '') +
    '<div style="padding:12px 14px;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;margin:10px 0;">' +
    '<div style="font-size:14px;color:#0f172a;"><strong>⏰ Thời gian:</strong> ' + formatDateTimeVN_(dueDate) + '</div>' +
    '</div>' +
    safeNotes +
    '<div style="margin-top:16px;">' +
    '<a href="' + escapeHtml_(actionUrl || appUrl) + '" style="display:inline-block;padding:10px 18px;background:#0284c7;color:#ffffff;text-decoration:none;border-radius:10px;font-size:13px;font-weight:600;">Mở OUMate ngay</a> ' +
    (appUrl && actionUrl !== appUrl
      ? '<a href="' + escapeHtml_(appUrl) + '" style="display:inline-block;padding:10px 14px;background:#e2e8f0;color:#0f172a;text-decoration:none;border-radius:10px;font-size:13px;font-weight:600;margin-left:6px;">Xem lịch học</a>'
      : '') +
    '</div>' +
    '<p style="margin-top:16px;font-size:11px;color:#94a3b8;">Khi bạn đánh dấu Hoàn thành (hoặc sau khi sự kiện kết thúc) trong OUMate, hệ thống sẽ tự ngừng nhắc.</p>' +
    '</div>'
  );
}

// ============================================================================
// Helpers: Config, Calendar, Supabase REST, ICS Parser
// ============================================================================

function loadConfig_() {
  var p = PropertiesService.getScriptProperties();
  var cfg = {
    lmsIcsUrl: (p.getProperty('LMS_ICS_URL') || '').trim(),
    alertEmail: (p.getProperty('ALERT_EMAIL') || '').trim(),
    supabaseUrl: (p.getProperty('SUPABASE_URL') || '').trim().replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, ''),
    supabaseKey: (p.getProperty('SUPABASE_SERVICE_ROLE_KEY') || '').trim(),
    supabaseUserId: (p.getProperty('SUPABASE_USER_ID') || '').trim(),
    pushApiUrl: (p.getProperty('PUSH_API_URL') || '').trim(),
    pushWebhookSecret: (p.getProperty('PUSH_WEBHOOK_SECRET') || '').trim(),
    appUrl: (p.getProperty('APP_URL') || '').trim(),
    lmsCalendarName: (p.getProperty('LMS_CALENDAR_NAME') || DEFAULT_LMS_CALENDAR_NAME).trim(),
    tkbCalendarName: (p.getProperty('TKB_CALENDAR_NAME') || DEFAULT_TKB_CALENDAR_NAME).trim(),
    enableTkbGcalSync: (p.getProperty('ENABLE_TKB_GCAL_SYNC') || 'true').trim().toLowerCase() !== 'false',
    skipManualOverlap: (p.getProperty('SKIP_MANUAL_OVERLAP') || 'false').trim().toLowerCase() === 'true',
  };

  if (!cfg.supabaseUrl || !cfg.supabaseKey || !cfg.supabaseUserId) {
    throw new Error('Thiếu SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY hoặc SUPABASE_USER_ID trong Script Properties.');
  }
  return cfg;
}

function getOrCreateCalendar_(name, color, summary) {
  var cals = CalendarApp.getCalendarsByName(name);
  if (cals && cals.length > 0) {
    try {
      cals[0].setHidden(false);
      cals[0].setSelected(true);
    } catch (e) {}
    return cals[0];
  }
  var created = CalendarApp.createCalendar(name, {
    color: color,
    summary: summary,
    timeZone: TIMEZONE,
  });
  try {
    created.setHidden(false);
    created.setSelected(true);
  } catch (e) {}
  return created;
}

function supabaseRequest_(cfg, method, path, payload) {
  var headers = {
    apikey: cfg.supabaseKey,
    Prefer: 'return=representation',
  };
  // Legacy JWT service_role keys need Authorization Bearer; new sb_secret_* keys must only use apikey
  if (cfg.supabaseKey.indexOf('sb_secret_') !== 0) {
    headers.Authorization = 'Bearer ' + cfg.supabaseKey;
  }

  var options = {
    method: method.toLowerCase(),
    contentType: 'application/json',
    headers: headers,
    muteHttpExceptions: true,
  };

  if (payload !== undefined) {
    options.payload = JSON.stringify(payload);
  }

  var resp = UrlFetchApp.fetch(cfg.supabaseUrl + path, options);
  var code = resp.getResponseCode();
  var text = resp.getContentText();
  if (code < 200 || code >= 300) {
    throw new Error('Supabase ' + method + ' ' + path + ' failed (' + code + '): ' + text);
  }
  return text ? JSON.parse(text) : [];
}

function writeSyncLog_(cfg, status, summary, details) {
  try {
    supabaseRequest_(cfg, 'POST', '/rest/v1/sync_logs', {
      user_id: cfg.supabaseUserId,
      source: 'gas',
      status: status,
      summary: summary,
      details: details || null,
    });
  } catch (err) {
    Logger.log('writeSyncLog error: ' + err.message);
  }
}

function parseIcsEvents_(icsText) {
  var lines = icsText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');

  var events = [];
  var inEvent = false;
  var fields = {};

  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (line === 'BEGIN:VEVENT') {
      inEvent = true;
      fields = {};
      continue;
    }
    if (line === 'END:VEVENT') {
      inEvent = false;
      var uid = (fields.UID || '').trim();
      var summary = unescapeIcs_(fields.SUMMARY || '');
      var startAt = fields.DTSTART ? parseIcsDate_(fields.DTSTART) : null;
      var endAt = fields.DTEND ? parseIcsDate_(fields.DTEND) : startAt;

      if (uid && summary && (endAt || startAt)) {
        var categories = unescapeIcs_(fields.CATEGORIES || '');
        var codeMatch = (categories + ' ' + summary).match(/(?:^|[^A-Z0-9])([A-Z]{3,5}\d{4})(?:$|[^A-Z0-9])/);
        events.push({
          uid: uid,
          summary: summary,
          description: unescapeIcs_(fields.DESCRIPTION || ''),
          courseCode: codeMatch ? codeMatch[1] : (categories.split(',')[0] || '').trim(),
          dueAt: endAt || startAt,
          url: fields.URL ? unescapeIcs_(fields.URL) : '',
        });
      }
      continue;
    }
    if (!inEvent) continue;
    var idx = line.indexOf(':');
    if (idx === -1) continue;
    var prop = line.slice(0, idx).split(';')[0].toUpperCase();
    fields[prop] = line.slice(idx + 1);
  }
  return events;
}

function parseIcsDate_(raw) {
  var v = raw.trim();
  var utc = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (utc) {
    return new Date(utc[1] + '-' + utc[2] + '-' + utc[3] + 'T' + utc[4] + ':' + utc[5] + ':' + utc[6] + 'Z').toISOString();
  }
  var local = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/);
  if (local) {
    return new Date(local[1] + '-' + local[2] + '-' + local[3] + 'T' + local[4] + ':' + local[5] + ':' + local[6] + '+07:00').toISOString();
  }
  var dateOnly = v.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnly) {
    return new Date(dateOnly[1] + '-' + dateOnly[2] + '-' + dateOnly[3] + 'T23:59:00+07:00').toISOString();
  }
  return null;
}

function unescapeIcs_(v) {
  return v
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function formatDateTimeVN_(date) {
  return Utilities.formatDate(date, TIMEZONE, 'HH:mm dd/MM/yyyy');
}

function formatCountdownVN_(minutesLeft) {
  if (minutesLeft <= 0) return 'Đã quá hạn';
  if (minutesLeft < 60) return 'Còn ' + Math.round(minutesLeft) + ' phút';
  var hours = Math.floor(minutesLeft / 60);
  var mins = Math.round(minutesLeft % 60);
  if (hours < 24) return mins > 0 ? 'Còn ' + hours + 'g ' + mins + 'p' : 'Còn ' + hours + ' giờ';
  var days = Math.floor(hours / 24);
  return 'Còn ' + days + ' ngày';
}

function escapeHtml_(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
