# Leads by email and step counts, to start with

The gift page cannot send email by itself. This small script does it: it lives in a Google Sheet, writes every request into the sheet, and emails it to one person. It is free, and about five minutes of work. For a real mailing, the receiver in [`docs/lead-receiver.md`](../lead-receiver.md) is still the goal.

## Setting it up

1. Sign in to the Google account that should own the leads. Make a new Google Sheet and call it `Gift page leads`.
2. In the sheet, choose **Extensions**, then **Apps Script**. Delete what is there and paste all of `receiver.gs`.
3. At the top, put the address that gets the leads between the quote marks after `SEND_TO`. Do this **only in Google**. The copy on GitHub is public and stays empty.
4. Press **Save**. Choose `tryIt` in the bar at the top and press **Run**. Google asks for permission the first time. It also warns that the app is not verified, because you made it yourself: choose **Advanced**, then the link that goes on to the project.
5. A sample request arrives by email. If it is in the junk folder, mark it as safe, or real leads will go there too.
6. Choose **Deploy**, **New deployment**, and the type **Web app**. Set **Execute as** to `Me` and **Who has access** to `Anyone`. Press **Deploy** and copy the web app address. It starts with `https://script.google.com/`.
7. Put that address in `leadEndpoint` in `js/config.js`. The form goes live once the other four settings are filled in as well.
8. For step counts, put the same address in `eventsEndpoint`. They go to a sheet called `Steps`, and `Numbers` adds them up each time you open the sheet. What they mean is in [`docs/measurement.md`](../measurement.md).

If you change the script later, choose **Deploy**, **Manage deployments**, the pencil, and **New version**. The address stays the same.

## What to know

- **Turn on phone alerts for these emails.** The page promises a call within 10 minutes while the phones are open, and one inbox is one person: agree who looks when that person is away.
- **The page says thank you only when the row is in the sheet and the email is out.** Otherwise it asks the customer to try again and shows the phone number. A row that says `not yet` under `Emailed` is a request whose email failed: call that person too.
- **Google limits how many emails an account can send in a day**: 100 for an ordinary account when this was written. After that the page asks people to call.
- **Trying it out:** open the page with `?c=TEST` on the end. The email's subject starts with `TEST`, and `Numbers` leaves the visit out.
- **The sheet holds names and phone numbers.** Share it only with the people who call.
- **Anyone who finds the web app address can send it a made-up request.** Requests that look like a robot start with `Check first`.
