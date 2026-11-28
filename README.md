# Dispatch Report App (offline)

Dispatchers fill in one daily report per day on their own phone or computer. The app needs no internet and no sign-in: reports are kept on that device. To send a report, the dispatcher exports it to Word and shares the file (WhatsApp, email, USB). The Head of Dispatch imports those Word files into their own copy of the app, which then builds the weekly dispatch review and the monthly report.

## Getting the app onto a device

Copy `Dispatch-Reports-Offline.html` to the phone or computer (from the latest build, or build it yourself below) and open it in Chrome, Edge or Safari. That one file is the whole app. Open the same file each time, because reports are saved for that file in that browser.

## Daily use

- **Dispatcher:** New daily entry, then Save daily report. On the Daily report page tap **Share** (phones) or **Export to Word**, and send the file to the Head of Dispatch.
- **Head of Dispatch:** Open **Import reports** and choose the Word files received (many at once is fine). Approve days, then open Weekly review and Monthly report and export them.
- Each exported daily Word file carries the report's figures inside it. A file that was opened and re-saved in Word can no longer be imported, so ask for a fresh export.
- **Backup:** Import reports, then Save a backup. Restore it on a new phone or after clearing the browser.

## Building

```bash
npm install
npm run build:offline   # writes dist/Dispatch-Reports-Offline.html
```

`public/vendor` holds SheetJS 0.18.5 (Excel/CSV reading) and html-docx-js 0.3.1 (Word export), so nothing loads from the internet.

## How the numbers are worked out

- Load factor = ridership ÷ buses dispatched (morning dispatch).
- Fleet availability = buses available ÷ planned fleet.
- Dispatch punctuality = on-time morning buses ÷ morning buses dispatched.
- Weeks run 1–7, 8–14, 15–21 and 22 to the end of the month, as in the Word reports.
