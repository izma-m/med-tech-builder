// simie sign-ups -> Google Sheet
// 1. Create a Google Sheet (any name). Open Extensions > Apps Script and paste this file.
// 2. Press Run once on setup() and approve the permissions.
// 3. Deploy > New deployment > type: Web app > Execute as: Me > Who has access: Anyone > Deploy.
// 4. Copy the Web app URL (ends in /exec) into SHEET_URL in js/main.js.
// After you edit this file, use Deploy > Manage deployments > edit > New version.
function setup(){
  const sh = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  if (sh.getLastRow() === 0) sh.appendRow(['Timestamp', 'Name', 'Email']);
}
function doPost(e){
  const p = (e && e.parameter) || {};
  const email = String(p.email || '').trim();
  if (!/^\S+@\S+\.\S+$/.test(email)) return ContentService.createTextOutput('invalid');
  const sh = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  sh.appendRow([new Date(), String(p.name || '').trim(), email]);
  return ContentService.createTextOutput('ok');
}
function doGet(){ return ContentService.createTextOutput('simie sign-up endpoint is live'); }
