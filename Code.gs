// ตั้งค่า ID ต่างๆ (แก้ให้ตรงกับของคุณ)
var SHEET_ID = '1wBbN1127iViI_0pXZU2RUoVeuSxQfZsI0qoIgxaaO4s'; // ไอดีของ Google Sheet (PM All)
var SPREADSHEET_NAME = 'PM All'; // ชื่อไฟล์ Google Sheet
var SHEET_NAME = 'CM Record'; // ชื่อแท็บของ Sheet

// โฟลเดอร์ Google Drive สำหรับเก็บรูปภาพ (SmartService_Images)
var MAIN_FOLDER_ID = '1D63gZYe2e5NYI1JkXLZcOq9b97LPyRVF';
var MAIN_FOLDER_NAME = 'SmartService_Images';

// ตั้งค่าสำหรับ LINE OA (Messaging API)
var LINE_CHANNEL_ACCESS_TOKEN = '2tNJ9uonYekriWaowXc3gv+mSEER3DJYSxvyuS9/tRnWYTmM7heSy8f1z/uL+07nu1wyf0P1afLoIx2NsOimbfcKnUDyfe43BeqWkLJpYAsWTydXxgWcas0rYtuDZDp3d9TO4b2buN79Xldf9wQCMAdB04t89/1O/w1cDnyilFU='; // ใส่ Channel Access Token ของคุณ
var LINE_GROUP_ID = 'U6299f07e82be6a58c5d5342d281bf156'; // ใส่ Group ID ที่ต้องการให้บอทส่งข้อความไป

// ตั้งค่าสำหรับ Telegram Bot
var TELEGRAM_BOT_TOKEN = '9053573002:AAHZovzwSjReuDpAiZ7eeBoaHetwWFZqSkk'; 
var TELEGRAM_CHAT_ID = '-1004379656642'; // ถ้าเป็นกลุ่ม ID มักจะติดลบ เช่น -123456789

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Smart Service - ระบบแจ้งซ่อมออนไลน์')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// รองรับการส่งข้อมูลจากหน้าเว็บที่โฮสต์บน Vercel
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error('ไม่พบข้อมูลที่ส่งมา');
    }

    var obj = JSON.parse(e.postData.contents);
    var result = saveData(obj);

    return ContentService
      .createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// ฟังก์ชันสำหรับเปิดโฟลเดอร์เป้าหมายตาม ID (และค้นหา/สร้างตามชื่อเป็นตัวสำรอง)
function getOrCreateFolder(folderName, folderId) {
  if (folderId) {
    try {
      var targetFolder = DriveApp.getFolderById(folderId);
      if (targetFolder) {
        return targetFolder;
      }
    } catch (err) {
      Logger.log('getFolderById failed: ' + err.message);
    }
  }

  var folders = DriveApp.getFoldersByName(folderName);
  if (folders.hasNext()) {
    return folders.next(); // ถ้ามีโฟลเดอร์ชื่อนี้อยู่แล้ว ให้ใช้งานต่อได้เลย
  } else {
    return DriveApp.createFolder(folderName); // ถ้ายังไม่มี ให้สร้างขึ้นมาใหม่ใน My Drive
  }
}

// ค้นหาไฟล์ Google Sheet เป้าหมาย (ใช้ SHEET_ID เป็นหลัก และค้นหาไฟล์ชื่อ PM All หากชื่อไฟล์ไม่ตรงหรือเปิดไม่ได้)
function getTargetSpreadsheet() {
  var ss = null;
  if (SHEET_ID) {
    try {
      ss = SpreadsheetApp.openById(SHEET_ID);
      if (ss && ss.getName().trim().toLowerCase() === SPREADSHEET_NAME.trim().toLowerCase()) {
        return ss;
      }
    } catch (err) {
      Logger.log('openById failed: ' + err.message);
    }
  }

  if (SPREADSHEET_NAME) {
    var files = DriveApp.getFilesByName(SPREADSHEET_NAME);
    while (files.hasNext()) {
      var file = files.next();
      if (file.getMimeType() === MimeType.GOOGLE_SHEETS) {
        return SpreadsheetApp.openById(file.getId());
      }
    }
  }

  return ss;
}

// ค้นหาแท็บชีตที่ต้องการ (รองรับการเผลอใส่เว้นวรรค/ตัวพิมพ์เล็กใหญ่ และสร้างใหม่อัตโนมัติถ้ายังไม่มี)
function getTargetSheet(ss, targetName) {
  var sheet = ss.getSheetByName(targetName);
  if (sheet) return sheet;

  var normalizedTarget = String(targetName || '').trim().toLowerCase();
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    if (sheets[i].getName().trim().toLowerCase() === normalizedTarget) {
      return sheets[i];
    }
  }

  var newSheet = ss.insertSheet(targetName);
  newSheet.appendRow([
    'Hospital',
    'Contact Name',
    'Contact Phone',
    'Equipment',
    'Problem',
    'Image URL',
    '',
    '',
    'Report Date',
    'Engineer',
    'Serial Number',
    'IB Date',
    'Expiry Date'
  ]);
  return newSheet;
}

function saveData(obj) {
  try {
    var imageUrl = "-";
    
    // จัดการอัปโหลดไฟล์รูปลง Google Drive ตาม Folder ID ที่กำหนด
    if (obj.imageFile && obj.imageFile.data) {
      var folder = getOrCreateFolder(MAIN_FOLDER_NAME, MAIN_FOLDER_ID);

      var contentType = obj.imageFile.type || 'image/jpeg';
      var base64String = String(obj.imageFile.data).replace(/^data:[^;]+;base64,/, '');
      var bytes = Utilities.base64Decode(base64String);

      var fileName = obj.imageFile.name || ('repair_' + new Date().getTime() + '.jpg');
      var blob = Utilities.newBlob(bytes, contentType, fileName);

      var file = folder.createFile(blob);
      try {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (shareErr) {
        Logger.log('setSharing warning: ' + shareErr.message);
      }
      imageUrl = file.getUrl();
    }

    var ss = getTargetSpreadsheet();
    if (!ss) {
      throw new Error('ไม่พบไฟล์ Google Sheet "' + SPREADSHEET_NAME + '" หรือ SHEET_ID ไม่ถูกต้อง');
    }
    var sheet = getTargetSheet(ss, SHEET_NAME);
    
    // จัดเรียงข้อมูลตามคอลัมน์ที่กำหนด
    var rowData = [
      obj.hospital || "",       // A: Hospital
      obj.contactName || "",    // B: Contact Name
      obj.contactPhone || "",   // C: Contact Phone
      obj.equipment || "",      // D: Equipment (ชื่อรุ่น)
      obj.problem || "",        // E: Problem (อาการเสีย)
      imageUrl,                 // F: Image URL
      "",                       // G: (เว้นว่าง)
      "",                       // H: (เว้นว่าง)
      obj.reportDate || "",     // I: Report Date
      obj.engineer || "",       // J: Engineer
      obj.serialNumber || "",   // K: Serial Number
      obj.ibdate || "",         // L: IB Date
      obj.expirydate || ""      // M: Expiry Date
    ];
    
    sheet.appendRow(rowData);

    // ส่งแจ้งเตือนเข้า LINE OA Group
    sendLineOAMessage(obj, imageUrl);
    // ส่งแจ้งเตือนเข้า Telegram
    sendTelegramNotification(obj, imageUrl);

    return { status: 'success', message: 'บันทึกข้อมูลและแจ้งเตือนเรียบร้อยแล้ว' };
  } catch (e) {
    return { status: 'error', message: e.toString() };
  }
}

// ฟังก์ชันส่ง LINE
function sendLineOAMessage(obj, imageUrl) {
  if (!LINE_CHANNEL_ACCESS_TOKEN || !LINE_GROUP_ID) return;

  var messageText = "📢 แจ้งซ่อมใหม่ (Smart Service)\n" +
                    "🏥 โรงพยาบาล: " + (obj.hospital || "-") + "\n" +
                    "👤 ผู้แจ้ง: " + (obj.contactName || "-") + "\n" +
                    "📞 เบอร์โทร: " + (obj.contactPhone || "-") + "\n" +
                    "🛠 อุปกรณ์/รุ่น: " + (obj.equipment || "-") + "\n" +
                    "🔢 Serial Number: " + (obj.serialNumber || "-") + "\n" +
                    "⚠️ อาการเสีย: " + (obj.problem || "-") + "\n" +
                    "📅 วันที่แจ้ง: " + (obj.reportDate || "-") + "\n" +
                    "👨‍🔧 วิศวกรรับผิดชอบ: " + (obj.engineer ? obj.engineer : "-") + "\n" +
                    "🖼 ดูรูปภาพ: " + imageUrl;
  
  var url = "https://api.line.me/v2/bot/message/push";
  var payload = {
    "to": LINE_GROUP_ID,
    "messages": [{
      "type": "text",
      "text": messageText
    }]
  };
  var options = {
    "method": "post",
    "headers": {
      "Content-Type": "application/json",
      "Authorization": "Bearer " + LINE_CHANNEL_ACCESS_TOKEN
    },
    "payload": JSON.stringify(payload)
  };

  try {
    UrlFetchApp.fetch(url, options);
  } catch (e) {
    Logger.log("LINE OA Error: " + e.message);
  }
}

// ฟังก์ชันส่ง Telegram
function sendTelegramNotification(obj, imageUrl) {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) return;

  // จัดข้อความ Telegram (ใช้ <b> เพื่อทำตัวหนา)
  var messageText = "📢 <b>แจ้งซ่อมใหม่ (Smart Service)</b>\n" +
                    "🏥 <b>โรงพยาบาล:</b> " + (obj.hospital || "-") + "\n" +
                    "👤 <b>ผู้แจ้ง:</b> " + (obj.contactName || "-") + "\n" +
                    "📞 <b>เบอร์โทร:</b> " + (obj.contactPhone || "-") + "\n" +
                    "🛠 <b>อุปกรณ์/รุ่น:</b> " + (obj.equipment || "-") + "\n" +
                    "🔢 <b>Serial Number:</b> " + (obj.serialNumber || "-") + "\n" +
                    "⚠️ <b>อาการเสีย:</b> " + (obj.problem || "-") + "\n" +
                    "📅 <b>วันที่แจ้ง:</b> " + (obj.reportDate || "-") + "\n" +
                    "👨‍🔧 <b>วิศวกรรับผิดชอบ:</b> " + (obj.engineer ? obj.engineer : "-") + "\n" +
                    "🖼 <a href='" + imageUrl + "'>ดูรูปภาพประกอบคลิก</a>";

  var url = "https://api.telegram.org/bot" + TELEGRAM_BOT_TOKEN + "/sendMessage";
  var payload = {
    "chat_id": TELEGRAM_CHAT_ID,
    "text": messageText,
    "parse_mode": "HTML"
  };
  var options = {
    "method": "post",
    "contentType": "application/json",
    "payload": JSON.stringify(payload)
  };

  try {
    UrlFetchApp.fetch(url, options);
  } catch (error) {
    Logger.log("Telegram Error: " + error.message);
  }
}

function testTelegram() {
  var mockObj = {
    hospital: "รพ.ทดสอบ",
    contactName: "นายทดสอบระบบ",
    contactPhone: "0801234567",
    equipment: "เครื่องทดสอบ",
    serialNumber: "SN-99999",
    problem: "ทดสอบการแจ้งเตือน",
    reportDate: "10/11/2026",
    engineer: "ช่าง A"
  };
  sendTelegramNotification(mockObj, "https://script.google.com/macros/s/AKfycbxsUAaSO-aeaLWJRYLCUVziQuuhVZCi95l-EJUUulbNoxE5kq8f2Q6EgK1vDePYfKe-pQ/exec");
}
