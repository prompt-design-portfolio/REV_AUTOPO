# REV Job Pricer v2

Built from the "PO for REV HOME SKUs and TC Sell" workbook. The original pricer in the folder above is unchanged.

## Files

- `index.html` is the whole tool.
- `prices.json` is the price list. It holds sell prices for reps in readable form. The price, market price and cost columns are inside it too, encrypted with the PO Summary password.
- `photos/` holds the catalog photos. `jspdf.umd.min.js` is the jsPDF library (MIT license) used for the PDFs.

## PO Summary

The PO Summary button asks for the back office password and then shows price, market price, cost and sell for every line, with totals by catalog sheet. It can be copied or downloaded as a PDF.

A rep sends a job to ordering with **Copy job link**. Opening the link loads the customer and quantities; the PO Summary then opens with the password.

## Updating prices or changing the password

1. Open the tool and choose **Update price list**.
2. Enter the PO Summary password to use from now on, then choose the newest workbook (.xlsx).
3. Choose **Download prices.json**.
4. In this `v2` folder on GitHub choose **Add file > Upload files**, drop in `prices.json`, and choose **Commit changes**.

To change the password, run the same steps with the current workbook and a new password.
