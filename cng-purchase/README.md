# Mofat CNG Purchase

Mofat CNG Purchase is a phone app for pump attendants: for each bus they record the date, bus number, driver's name, route, filling station (VICTORIA or LAKE ENERGIES), odometer reading and kg filled, and the app works out the purchase amount at TSh 1,550 per kg. They then send the report to the office as Excel on WhatsApp.

**Open it:** https://aman-moody.github.io/dispatch-report-app/cng-purchase/

- Works offline after the first open. Data stays on each phone.
- Android: open in Chrome, tap **Install app** (or ⋮ → **Add to Home screen**).
- iPhone: open in Safari, tap **Share** → **Add to Home Screen**, then open **CNG Purchase** from the home screen.

## What's in it

- **Fill**: Date, Bus No., Driver's name, Route, Filling station, Odometer reading and Kg filled. The purchase amount (Kg × price) shows as you type. The driver and route are filled in from the bus's last fill, the station from the last one used on the phone, and the app warns when an odometer reading is lower than the bus's last one. There's a built-in calculator for the kg.
- **Report**: a table with SN, Date, Bus No., Driver's name, Route, Filling station, Odometer reading, Kg filled and Purchase (TSh), with totals and a total for each filling station, for one date or the whole month. Tap a row to edit or delete it.
- **Send**: an Excel file for the date or the whole month with the same nine columns and a total for each filling station (one sheet per date, plus a whole-month sheet), a WhatsApp text summary, the price per kg (1,550 by default), adding another phone's Excel file, backup, and removing old months.
- English and Kiswahili. Mofat colours.

Each fill keeps the price it was saved with, so changing the price later does not change fills already saved.

## Updating

Replace `index.html`, and change the version in `sw.js` (`CACHE`) and in `index.html` (`BUILD`) to the same new value, so installed phones fetch the new version and show the **Update** button.
