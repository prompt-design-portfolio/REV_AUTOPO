# Auto_POV3

Auto_POV3 (REV Job Pricer): a web tool for sales reps to price a job on a tablet, phone or computer. Built from the "PO for REV HOME SKUs and TC Sell" workbook.

## Files

- `index.html` is the whole tool.
- `prices.json` is the price list. It holds sell prices for reps in readable form. The price, market price and cost columns are inside it too, encrypted with the PO Summary password.
- `photos/` holds the catalog photos. `jspdf.umd.min.js` is the jsPDF library (MIT license) used for the PDFs.
- `version.json` names the current build. An open or cached copy of the page compares itself with it and reloads when the tool has been updated.
- `v2/index.html` only forwards the earlier v2 link to this page.

## What reps see

Quantities, photos, a Job price card showing the 30 day promotional price only, and a Financing card below it. The other offer prices are still calculated and appear in the PO Summary.

## PO Summary

The PO Summary button asks for the back office password and then shows price, market price, cost and sell for every line, with totals by catalog sheet. It can be copied or downloaded as a PDF.

A rep sends a job to ordering with **Copy job link**. Opening the link loads the customer and quantities; the PO Summary then opens with the password.

## Updating prices or changing the password

1. Open the tool and choose **Update price list**.
2. Enter the PO Summary password to use from now on, then choose the newest workbook (.xlsx).
3. Choose **Download prices.json**.
4. In this repository choose **Add file > Upload files**, drop in `prices.json`, and choose **Commit changes**.

To change the password, run the same steps with the current workbook and a new password.
