/**
 * awesome 강의수첩 — 구글 드라이브 업로드 백엔드 (Google Apps Script)
 *
 * 설치: README.md 참고. 처음 한 번 setup()을 실행해 PIN을 정하고 권한을 승인하세요.
 * 배포: 배포 > 새 배포 > 웹 앱 > 실행: 나 / 액세스: 모든 사용자
 */

function setup() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('PIN')) props.setProperty('PIN', '1234');   // ← 꼭 바꾸세요
  if (!props.getProperty('ROOT_ID')) {
    var root = DriveApp.createFolder('강의수첩');
    props.setProperty('ROOT_ID', root.getId());
  }
  // 승인 창을 띄우기 위해 Drive/외부요청 권한을 한 번 사용
  UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/about?fields=user',
    { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
  Logger.log('루트 폴더: ' + DriveApp.getFolderById(props.getProperty('ROOT_ID')).getUrl());
}

function doGet() { return json_({ ok: true, app: 'awesome' }); }

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var props = PropertiesService.getScriptProperties();
    if (String(req.pin || '') !== String(props.getProperty('PIN') || '')) return json_({ ok: false, error: 'PIN이 맞지 않아요' });
    var root = DriveApp.getFolderById(props.getProperty('ROOT_ID'));
    switch (req.action) {
      case 'list':   return json_({ ok: true, folders: listRecent_(root, Number(req.days) || 7) });
      case 'create': return json_(createFolder_(root, String(req.name || '')));
      case 'init':   return json_(initUpload_(root, req));
      case 'put':    return json_(putSmall_(root, req));
      default:       return json_({ ok: false, error: '알 수 없는 요청' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** 폴더 이름이 yyyymmdd_로 시작하고, 오늘~N일 전인 것만 (최신순) */
function listRecent_(root, days) {
  var tz = Session.getScriptTimeZone();
  var from = Number(Utilities.formatDate(new Date(Date.now() - days * 86400000), tz, 'yyyyMMdd'));
  var to = Number(Utilities.formatDate(new Date(), tz, 'yyyyMMdd'));
  var out = [], it = root.getFolders();
  while (it.hasNext()) {
    var f = it.next(), m = /^(\d{8})_/.exec(f.getName());
    if (m && Number(m[1]) >= from && Number(m[1]) <= to) out.push({ id: f.getId(), name: f.getName() });
  }
  out.sort(function (a, b) { return a.name < b.name ? 1 : -1; });
  return out;
}

function createFolder_(root, name) {
  name = name.replace(/[\\\/:*?"<>|]/g, '').trim();
  if (!/^\d{8}_.+/.test(name)) return { ok: false, error: '폴더 이름은 20261128_기관_주제 형식이어야 해요' };
  var it = root.getFoldersByName(name);
  var f = it.hasNext() ? it.next() : root.createFolder(name);
  return { ok: true, folder: { id: f.getId(), name: f.getName() } };
}

function inRoot_(root, folderId) {
  var f = DriveApp.getFolderById(folderId), p = f.getParents();
  while (p.hasNext()) if (p.next().getId() === root.getId()) return f;
  throw new Error('허용되지 않은 폴더');
}

function uniqueName_(folder, name) {
  var base = name.replace(/[\\\/:*?"<>|]/g, '_'), ext = '', i = base.lastIndexOf('.');
  if (i > 0) { ext = base.slice(i); base = base.slice(0, i); }
  var n = base + ext, k = 1;
  while (folder.getFilesByName(n).hasNext()) n = base + '_' + (k++) + ext;
  return n;
}

/** 드라이브 이어올리기(resumable) 세션을 열고, 브라우저가 직접 파일을 보낼 주소를 돌려준다 */
function initUpload_(root, req) {
  var folder = inRoot_(root, req.folderId);
  var name = uniqueName_(folder, String(req.name));
  var res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name', {
    method: 'post', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true,
    headers: {
      Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
      'X-Upload-Content-Type': req.mime || 'application/octet-stream',
      'X-Upload-Content-Length': String(req.size || 0),
      Origin: String(req.origin || '')            // 브라우저에서 직접 올릴 수 있게(CORS)
    },
    payload: JSON.stringify({ name: name, parents: [folder.getId()] })
  });
  var url = res.getHeaders()['Location'] || res.getHeaders()['location'];
  if (res.getResponseCode() >= 300 || !url) return { ok: false, error: '업로드 세션 실패 ' + res.getResponseCode() };
  return { ok: true, uploadUrl: url, name: name };
}

/** 예비 경로: 작은 파일(약 20MB 이하)을 base64로 직접 저장 */
function putSmall_(root, req) {
  var folder = inRoot_(root, req.folderId);
  var blob = Utilities.newBlob(Utilities.base64Decode(req.data), req.mime || 'application/octet-stream', uniqueName_(folder, String(req.name)));
  var f = folder.createFile(blob);
  return { ok: true, id: f.getId(), name: f.getName() };
}
